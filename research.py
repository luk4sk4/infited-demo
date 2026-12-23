"""Find and extract sources for one research question."""

from concurrent.futures import ThreadPoolExecutor
import http.client
from html.parser import HTMLParser
from ipaddress import ip_address
import json
import os
import re
import socket
from time import monotonic
from urllib.parse import parse_qsl, quote, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from xml.etree import ElementTree

from trafilatura import extract

USER_AGENT = "Infited/1.0 (local research assistant)"
TIMEOUT = 7
MAX_BYTES = 2_000_000
QUESTION_WORDS = set(
    "why what which where when how who does do did is are was were the a an during look looks "
    "of in on for to from and or about can could would should will please explain tell me "
    "study studies scientific research paper papers show say find evidence "
    "qué cuál cuáles cómo cuándo dónde quién por porque qué es son el la los las un una "
    "de del en al para durante que y o sobre puede puedes explica dime "
    "estudio estudios investigación científico científicos evidencia".split()
)


def search_terms(question):
    words = re.findall(r"[^\W_]+(?:[-'][^\W_]+)*", question, re.UNICODE)
    terms = list(dict.fromkeys(word.lower() for word in words if word.lower() not in QUESTION_WORDS))
    return " ".join(terms[:14]) if len(terms) >= 2 else question


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def public_fetch(url, content_types):
    deadline = monotonic() + TIMEOUT
    for _ in range(4):
        target = urlsplit(url)
        port = {"http": 80, "https": 443}.get(target.scheme)
        if not port or not target.hostname or target.username is not None or target.port not in (None, port):
            raise ValueError("URL pública no válida")
        addresses = socket.getaddrinfo(target.hostname, port, type=socket.SOCK_STREAM)
        public_addresses = []
        for _, _, _, _, address in addresses:
            ip = ip_address(address[0])
            if ip.version == 6 and ip.ipv4_mapped:
                ip = ip.ipv4_mapped
            if not ip.is_global or ip.is_multicast or ip.is_reserved or getattr(ip, "is_site_local", False):
                raise ValueError("Dirección IP no pública")
            public_addresses.append(address[0])

        def connect_public(_address, timeout, source_address):
            for address in public_addresses:
                remaining = deadline - monotonic()
                if remaining <= 0:
                    raise TimeoutError("Tiempo de conexión agotado")
                try:
                    return socket.create_connection((address, port), min(timeout, remaining), source_address)
                except OSError as error:
                    last_error = error
            raise last_error

        connection_type = http.client.HTTPSConnection if port == 443 else http.client.HTTPConnection
        connection = connection_type(target.hostname, port, timeout=TIMEOUT)
        # Pin the socket to a validated address while retaining the original TLS hostname.
        connection._create_connection = connect_public
        path = urlunsplit(("", "", quote(target.path or "/", safe="/%:@!$&'()*+,;=-._~"), quote(target.query, safe="/%?:@!$&'()*+,;=-._~[]"), ""))
        try:
            connection.request("GET", path, headers={"User-Agent": USER_AGENT})
            with connection.getresponse() as response:
                if response.status in (301, 302, 303, 307, 308) and response.headers.get("Location"):
                    url = urljoin(url, response.headers["Location"])
                    continue
                if response.status != 200 or response.headers.get_content_type() not in content_types:
                    raise OSError(f"Respuesta HTTP {response.status} ({response.headers.get_content_type()})")
                data = bytearray()
                while monotonic() < deadline:
                    chunk = response.read1(64 * 1024)
                    if not chunk:
                        return url, bytes(data)
                    data.extend(chunk)
                    if len(data) > MAX_BYTES:
                        raise OSError("Respuesta demasiado grande")
                raise TimeoutError("Tiempo de descarga agotado")
        finally:
            connection.close()
    raise OSError("Demasiadas redirecciones")


def api(url, params):
    _, data = public_fetch(f"{url}?{urlencode(params)}", {"application/json"})
    return json.loads(data)


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def plain(text):
    parser = PlainText()
    parser.feed(text or "")
    return " ".join(" ".join(parser.parts).split())


def source(title, url, text, kind, evidence):
    return {
        "title": plain(title)[:300],
        "url": url,
        "text": text.strip()[:4500],
        "kind": kind,
        "evidence": evidence,
    }


def searx_results(base, query):
    base = base.rstrip("/")
    url = f"{base}/search?{urlencode({'q': query, 'format': 'json'})}"
    opener = build_opener(ProxyHandler({}), NoRedirect())
    with opener.open(Request(url, headers={"User-Agent": USER_AGENT}), timeout=TIMEOUT) as response:
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise OSError("Respuesta de SearXNG demasiado grande")
    data = json.loads(payload)
    results = data["results"]
    if not results and data.get("unresponsive_engines"):
        raise OSError("Search engines returned no results and reported failures")
    return results


def bing_results(query):
    url = "https://www.bing.com/search?" + urlencode({"q": query, "format": "rss"})
    _, data = public_fetch(url, {"application/rss+xml", "text/xml", "application/xml"})
    feed = ElementTree.fromstring(data)
    return [
        {"url": row.findtext("link"), "title": row.findtext("title"), "content": row.findtext("description")}
        for row in feed.findall("./channel/item")[:8]
    ]


def web_search(question, domain=None):
    queries = [
        f"site:{domain} {terms}" if domain else terms
        for terms in dict.fromkeys((question.rstrip("?"), search_terms(question)))
    ]
    base = os.environ.get("SEARXNG_URL")
    results = []
    last_error = None
    if base:
        try:
            results = searx_results(base, queries[0])
        except (OSError, ValueError, KeyError) as error:
            last_error = error
    if not results:
        from ddgs import DDGS
        from ddgs.exceptions import DDGSException

        search_client = DDGS(timeout=TIMEOUT)
        attempts = [(query, "yahoo") for query in queries]
        attempts.append((queries[-1], "mojeek,brave,duckduckgo"))
        for query, backend in attempts:
            try:
                results = [
                    {"url": row["href"], "title": row["title"], "content": row["body"]}
                    for row in search_client.text(query, max_results=5, backend=backend)
                ]
                if results:
                    break
            except DDGSException as error:
                if str(error).rstrip(".").lower() != "no results found":
                    last_error = error
    if not results:
        try:
            terms = set(search_terms(question).split())
            results = [
                row for row in bing_results(queries[-1])
                if matches_domain(row.get("url"), domain)
                and len(terms.intersection(re.findall(r"\w+", f"{row['title']} {row['content']}".lower()))) >= min(2, len(terms))
            ]
        except (OSError, ValueError, ElementTree.ParseError, http.client.HTTPException) as error:
            last_error = error
    if not results and last_error:
        raise OSError("Web search engines unavailable") from last_error
    kind = "Encyclopedia" if domain else "Web"
    candidates = []
    for row in results:
        if not matches_domain(row.get("url"), domain):
            continue
        candidates.append(source(row.get("title"), row["url"], plain(row.get("content")), kind, "Search snippet"))
        if len(candidates) == (2 if domain else 5):
            break
    return candidates


def matches_domain(url, domain):
    host = urlsplit(url or "").hostname
    return bool(host and (not domain or host == domain or host.endswith("." + domain)))


def wikipedia(question, language):
    data = api(f"https://{language}.wikipedia.org/w/api.php", {
        "action": "query", "generator": "search", "gsrsearch": question, "gsrnamespace": 0,
        "gsrlimit": 2, "prop": "extracts|info", "inprop": "url", "exintro": 1,
        "explaintext": 1, "exlimit": 2, "format": "json", "formatversion": 2,
    })
    if "error" in data:
        raise OSError("La API de Wikipedia rechazó la consulta")
    pages = sorted(data.get("query", {}).get("pages", []), key=lambda page: page.get("index", 0))
    return [
        source(page["title"], page["fullurl"], page["extract"], "Wikipedia", "Introduction")
        for page in pages if page.get("extract") and page.get("fullurl")
    ]


def crossref(question):
    data = api("https://api.crossref.org/works", {
        "query.bibliographic": search_terms(question), "rows": 3, "filter": "type:journal-article",
        "select": "DOI,title,abstract,container-title,published",
    })
    results = []
    for item in data["message"]["items"]:
        title = (item.get("title") or [""])[0]
        if not title or not item.get("DOI"):
            continue
        abstract = plain(item.get("abstract"))
        journal = (item.get("container-title") or [""])[0]
        year = item.get("published", {}).get("date-parts", [[""]])[0][0]
        metadata = " · ".join(str(value) for value in (title, journal, year) if value)
        doi = quote(item["DOI"], safe="/")
        results.append(source(title, f"https://doi.org/{doi}", abstract or metadata, "Crossref", "Abstract" if abstract else "Bibliographic record"))
    return results


def europe_pmc(question):
    data = api("https://www.ebi.ac.uk/europepmc/webservices/rest/search", {
        "query": search_terms(question), "format": "json", "resultType": "core", "pageSize": 3,
    })
    results = []
    full_text_attempted = False
    for item in data["resultList"]["result"]:
        doi = item.get("doi")
        if doi:
            url = "https://doi.org/" + quote(doi, safe="/")
        else:
            url = "https://europepmc.org/article/" + quote(item["source"], safe="") + "/" + quote(item["id"], safe="")
        title = item.get("title") or ""
        abstract = plain(item.get("abstractText"))
        article_text = ""
        pmcid = item.get("pmcid") or ""
        if not full_text_attempted and item.get("isOpenAccess") == "Y" and re.fullmatch(r"PMC\d+", pmcid):
            full_text_attempted = True
            article_text = europe_pmc_excerpts(pmcid, question)
        evidence = "Article excerpts" if article_text else "Abstract" if abstract else "Bibliographic record"
        body = "\n\n".join(part for part in (abstract[:2000], article_text) if part) or plain(title)
        results.append(source(title, url, body, "Europe PMC", evidence))
    return results


def europe_pmc_excerpts(pmcid, question):
    try:
        _, data = public_fetch(
            f"https://www.ebi.ac.uk/europepmc/webservices/rest/{pmcid}/fullTextXML",
            {"application/xml", "text/xml"},
        )
        article = ElementTree.fromstring(data)
    except (OSError, ValueError, ElementTree.ParseError, http.client.HTTPException):
        return ""
    terms = set(re.findall(r"\b\w{4,}\b", question.lower()))
    paragraphs = [
        " ".join("".join(node.itertext()).split())
        for node in article.findall(".//body//p")
    ]
    ranked = sorted(paragraphs, key=lambda text: -len(terms.intersection(re.findall(r"\b\w+\b", text.lower()))))
    return "\n\n".join(text[:800] for text in ranked if len(text) >= 100)[:2400]


def extract_page(item):
    try:
        url, data = public_fetch(item["url"], {"text/html", "application/xhtml+xml", "text/plain"})
    except (ValueError, socket.gaierror):
        return None
    except (OSError, http.client.HTTPException):
        return item if item["text"] else None
    article = extract(data, include_comments=False, include_tables=False, favor_precision=True)
    if article:
        return {**item, "url": url, "text": article.strip()[:4500], "evidence": "Page text"}
    return item if item["text"] else None


def url_key(url):
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower().removeprefix("www.")
    path = parsed.path.rstrip("/")
    if host in {"doi.org", "dx.doi.org"}:
        return ("doi.org", path.lower(), ())
    query = tuple(
        pair for pair in parse_qsl(parsed.query, keep_blank_values=True)
        if not pair[0].startswith("utm_") and pair[0] not in {"gclid", "fbclid"}
    )
    return (host, path, query)


def paper_channels(question):
    return {"Europe PMC": (europe_pmc, (question,)), "Crossref": (crossref, (question,))}


def search_papers(question):
    return search_channels(paper_channels(search_terms(question)))


def search(question, include_papers):
    terms = search_terms(question)
    channels = {
        "Web": (web_search, (question,)),
        "Wikipedia (ES)": (wikipedia, (terms, "es")),
        "Wikipedia (EN)": (wikipedia, (terms, "en")),
        "Britannica": (web_search, (question, "britannica.com")),
        "Encyclopedia.com": (web_search, (question, "encyclopedia.com")),
    }
    if include_papers:
        channels.update(paper_channels(terms))
    sources, statuses = search_channels(channels)
    if not include_papers:
        statuses["Papers"] = "no hacían falta"
    return sources, statuses


def search_channels(channels):
    statuses = {}
    candidates = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        pending = {label: pool.submit(query, *args) for label, (query, args) in channels.items()}
        for label, future in pending.items():
            try:
                candidates[label] = future.result()
            except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException):
                statuses[label] = "no contesta"
                continue
            statuses[label] = "nada"
        pages = [
            (label, pool.submit(extract_page, item))
            for label, items in candidates.items()
            for item in items if item["kind"] in {"Web", "Encyclopedia"}
        ]
        ready = {
            label: [item for item in items if item["kind"] not in {"Web", "Encyclopedia"}]
            for label, items in candidates.items()
        }
        for label, future in pages:
            try:
                item = future.result()
            except (OSError, ValueError, TypeError, http.client.HTTPException):
                continue
            if item:
                ready[label].append(item)

    sources = {}
    for label, items in ready.items():
        if items:
            extracted = sum(item["evidence"] == "Page text" for item in items)
            statuses[label] = (
                f"{extracted} {'página leída' if extracted == 1 else 'páginas leídas'}"
                if label in {"Web", "Britannica", "Encyclopedia.com"} else f"{len(items)} {'resultado' if len(items) == 1 else 'resultados'}"
            )
        elif candidates[label]:
            statuses[label] = "sin texto que leer"
        for item in items:
            key = url_key(item["url"])
            current = sources.get(key)
            if current and current["kind"] == "Web" and item["kind"] in {"Wikipedia", "Encyclopedia"}:
                preferred = current if current["evidence"] == "Page text" else item
                sources[key] = {**preferred, "kind": item["kind"], "title": item["title"]}
            elif not current or (current["evidence"] in {"Bibliographic record", "Search snippet"} and item["evidence"] in {"Introduction", "Abstract", "Page text", "Article excerpts"}):
                sources[key] = item
    return list(sources.values()), statuses

