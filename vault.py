"""Tu carpeta de notas (una bóveda de Obsidian, por ejemplo): leer en qué andas y guardar lo que te quedas.

Leer es solo leer. Escribir pasa únicamente por `keep()`, cuando se pulsa «Me la quedo». Si la carpeta
es un repositorio de git: pull, cambios, commit solo de lo tocado y push.
"""

import os
import random
import re
import subprocess
from datetime import date, timedelta
from pathlib import Path
from threading import Lock

import yaml

ROOT = Path(os.environ.get("INFITED_VAULT", Path.home() / "Documents/Infited"))
FRONT = re.compile(r"\A---\r?\n(.*?)\r?\n---[ \t]*\r?\n", re.S)
CARD = re.compile(r"^(?P<q>[^:\s].*?)(?<!:)::(?!:)(?P<a>.+)$")
REVIEW = re.compile(r"\s*<!--SR:!(\d{4}-\d{2}-\d{2}),(\d+),(\d+)-->")
_writing = Lock()


class VaultError(RuntimeError):
    pass


def read(path):
    text = path.read_text(encoding="utf-8")
    match = FRONT.match(text)
    if not match:
        return {}, text
    try:
        front = yaml.safe_load(match[1])
    except yaml.YAMLError:
        front = None
    return front if isinstance(front, dict) else {}, text[match.end():]


def section(body, title):
    match = re.search(rf"^## {re.escape(title)}\s*$(.*?)(?=^## |\Z)", body, re.M | re.S)
    return match[1].strip() if match else ""


def topics(root=ROOT):
    folder = root / "aprender"
    return sorted(p.name for p in folder.iterdir() if p.is_dir()) if folder.is_dir() else []


def signals(day, root=ROOT):
    """Lo que hace falta para elegir tema: proyectos vivos, papers sin leer, clases y tarjetas falladas.

    De los proyectos sale solo el estado y las preguntas de investigación: ni despliegues ni registros.
    """
    chance = random.Random(day.toordinal())
    out = {"projects": [], "papers": [], "classes": [], "weak_cards": [], "learned": [], "topics": topics(root)}
    for path in sorted((root / "proyectos").glob("*.md")):
        front, body = read(path)
        if front.get("tipo") == "proyecto" and front.get("estado") == "activo" and path.stem != "Infited":
            out["projects"].append({"name": path.stem, "state": section(body, "Estado")[:600],
                                    "questions": section(body, "Preguntas de investigación")[:900]})
    for path in sorted((root / "papers").glob("*/*.md")):
        front, _ = read(path)
        if front.get("tipo") == "paper" and str(front.get("estado", "")).lower() == "sin leer":
            out["papers"].append({"name": path.stem, "title": str(front.get("titulo", "")),
                                  "collection": str(front.get("coleccion", "")), "summary": str(front.get("resumen", "")),
                                  "link": str(front.get("enlace", ""))})
    chance.shuffle(out["papers"])
    out["papers"] = out["papers"][:14]
    timetable = root / "Horario.md"
    if timetable.is_file():
        near = {(day + timedelta(days=n)).isoformat() for n in range(5)}
        out["classes"] = [line.strip("- ").strip() for line in timetable.read_text(encoding="utf-8").splitlines()
                          if any(d in line for d in near)][:14]
    cards = []
    for path in (root / "aprender").rglob("*.md"):
        body = read(path)[1]
        for line in body.splitlines():
            card, review = CARD.match(line), REVIEW.search(line)
            if card and review:
                answer = REVIEW.sub("", card["a"]).strip()
                cards.append((int(review[3]), review[1], {"question": card["q"], "answer": answer[:160]}))
        if path.parent.parent == root / "aprender" and path.stem != path.parent.name:
            out["learned"].append(path.stem)
    cards.sort(key=lambda c: c[:2])
    out["weak_cards"] = [c[2] for c in cards[:12]]
    return out


def git(root, *args):
    if not (root / ".git").exists():  # una carpeta de notas sin git también vale: se guarda y ya está
        return ""
    process = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, encoding="utf-8",
                             errors="replace", timeout=60, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if process.returncode:
        raise VaultError((process.stderr or process.stdout).strip()[:300])
    return process.stdout


def safe_name(text, limit=80):
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|#^\[\]]', " ", text)).strip(" .")[:limit].strip() or "Nota"


def card_line(question, answer):
    """Una línea, sin comillas invertidas ni otro «::»: si no, el repaso se la salta."""
    clean = lambda s: re.sub(r"\s+", " ", s.replace("`", "").replace("::", ":")).strip()
    question, answer = clean(question).lstrip(":-# "), clean(answer)
    return f"{question}::{answer}" if question and answer else ""


def front(data):
    return "---\n" + yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=10_000) + "---\n"


def known_papers(root):
    found = set()
    for path in (root / "papers").glob("*/*.md"):
        data = read(path)[0]
        for key in ("doi", "enlace"):
            value = str(data.get(key) or "").lower().removeprefix("https://doi.org/").rstrip("/")
            if value:
                found.add(value)
    return found


def keep(note, root=ROOT):
    """Guarda la nota, sus tarjetas y sus papers. Devuelve las rutas escritas y si se han subido a GitHub."""
    known_topics = topics(root)
    topic = note["topic"] if note["topic"] in known_topics or not known_topics else "Ingeniería"
    title = safe_name(note["title"])
    with _writing:
        try:
            git(root, "pull", "--rebase", "--autostash", "-q")
        except subprocess.TimeoutExpired:
            raise VaultError("la bóveda no ha podido traer lo último de GitHub (¿sin conexión?)") from None
        target = root / "aprender" / topic / f"{title}.md"
        if target.exists():
            raise VaultError(f"Ya hay una nota llamada «{title}» en {topic}.")
        written, paper_names, known = [], [], known_papers(root)
        for paper in note["papers"]:
            keys = {str(paper.get(k) or "").lower().removeprefix("https://doi.org/") for k in ("doi", "url")} - {""}
            if keys & known:
                continue
            name = safe_name(paper["label"])
            path = root / "papers" / "Infited" / f"{name}.md"
            if path.exists() or list((root / "papers").glob(f"*/{name}.md")):
                name = safe_name(f"{name} {paper['title']}", 60)
                path = path.with_name(f"{name}.md")
            body = f"## Qué hace\n{paper['summary']}\n"
            if paper.get("quote"):
                body += f"\n> {paper['quote']}\n"
            body += f"\n## Por qué te toca\n{paper['why']}\n"
            data = {"tipo": "paper", "coleccion": "Infited", "titulo": paper["title"], "autores": paper["authors"],
                    "año": paper["year"], "venue": paper["venue"], "enlace": paper["url"], "doi": paper.get("doi") or "",
                    "seccion": topic, "estado": "sin leer", "importancia": "útil", "resumen": paper["summary"]}
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(front(data) + body, encoding="utf-8", newline="\n")
            written.append(path)
            paper_names.append(name)
        if paper_names and not (root / "papers" / "Papers de Infited.md").exists():
            index = root / "papers" / "Papers de Infited.md"
            index.write_text(front({"tipo": "coleccion", "coleccion": "Infited",
                                    "descripcion": "Papers guardados de las notas diarias de Infited."})
                             + "# Papers de Infited\n", encoding="utf-8", newline="\n")
            written.append(index)
        deck = re.sub(r"[^a-z0-9]+", "-", _plain(topic)).strip("-")
        lines = [front({"tema": topic, "fecha": note["day"], "origen": "infited"}) + f"# {title}", "",
                 f"#flashcards/{deck}", "", f"**{note['question']}**", ""]
        for part in note["body"]:
            lines += [f"## {part['heading']}", part["text"], ""]
        lines += ["## Fuentes", *[f"- [{s['title']}]({s['url']})" for s in note["sources"]], ""]
        if paper_names:
            lines += ["## Papers", *[f"- [[{name}]]" for name in paper_names], ""]
        cards = [line for card in note["cards"] if (line := card_line(card["q"], card["a"]))]
        lines += ["## Tarjetas", *cards, "", f"[[{topic}|← {topic}]]", ""]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("\n".join(lines), encoding="utf-8", newline="\n")
        written.append(target)
        names = [p.relative_to(root).as_posix() for p in written]
        try:
            git(root, "add", "--", *names)
            git(root, "commit", "-q", "-m", f"docs(aprender): {title} (Infited)", "--", *names)
        except VaultError:
            for path in written:  # todos son nuevos: se deshace para poder repetir
                path.unlink(missing_ok=True)
            git(root, "reset", "-q", "--", *names)
            raise
        return names, _push(root)


def _push(root):
    """Sube el commit; si alguien se adelantó, rebase y otra vez. Falso si se queda solo en este PC; None si no hay adónde."""
    if not git(root, "remote").strip():
        return None
    for attempt in range(2):
        try:
            git(root, "push", "-q")
            return True
        except (VaultError, subprocess.TimeoutExpired):
            if attempt == 0:
                try:
                    git(root, "pull", "--rebase", "--autostash", "-q")
                except (VaultError, subprocess.TimeoutExpired):
                    return False
    return False


def _plain(text):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))
