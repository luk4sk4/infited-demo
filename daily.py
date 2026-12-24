"""La nota de cada día: una cámara nueva en la concha del mes.

Se prepara sola en segundo plano, normalmente el día antes, para que al abrir el ordenador esté lista:
señales de la bóveda → tema → web + papers → texto con citas comprobadas → escena 3D probada → voces.
Cada paso se guarda; si se corta, sigue por donde iba.
"""

import json
import logging
import re
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from threading import Lock, Thread
from urllib.parse import quote

from flask import Response, abort, jsonify, redirect, render_template, request, send_file

import perfact
import prompts
import research
import scene_check
import vault
import voces
from claude_cli import SMART, ClaudeError, ask

log = logging.getLogger(__name__)
DAY_STARTS = 5  # a la una de la madrugada sigue siendo ayer
STEPS = ["Eligiendo la pregunta", "Leyendo webs y papers", "Escribiendo la nota", "Construyendo el 3D", "Grabando las voces"]
HOST = re.compile(r"^\s*(?:host|voz|speaker|presentador[a]?)\s*\d*\s*[:.\-–]\s*", re.I)


def today():
    return (datetime.now() - timedelta(hours=DAY_STARTS)).date()


def mode(day):
    """Dos días de cada siete son sorpresa, distintos cada semana y siempre los mismos para esa semana."""
    import random
    year, week, weekday = day.isocalendar()
    return "surprise" if weekday in random.Random(year * 100 + week).sample(range(1, 8), 2) else "mine"


class Daily:
    def __init__(self, directory, database, base_url):
        self.directory, self.database, self.base_url = directory, database, base_url
        self.path = directory / "index.sqlite3"
        self.busy = Lock()
        self.working = None
        with database(self.path) as c:
            c.execute("CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, step INTEGER NOT NULL DEFAULT 0,"
                      " payload TEXT NOT NULL DEFAULT '{}', scene TEXT NOT NULL DEFAULT '', error TEXT,"
                      " opened TEXT, kept TEXT)")

    # --- guardar -------------------------------------------------------------------------

    def row(self, day):
        with self.database(self.path) as c:
            row = c.execute("SELECT step, payload, scene, error, opened, kept FROM daily WHERE day=?", (str(day),)).fetchone()
        return dict(zip(("step", "note", "scene", "error", "opened", "kept"),
                        (row[0], json.loads(row[1]), *row[2:]))) if row else None

    def write(self, day, **values):
        if "note" in values:
            values["payload"] = json.dumps(values.pop("note"), ensure_ascii=False)
        with self.database(self.path) as c:
            c.execute("INSERT OR IGNORE INTO daily(day) VALUES(?)", (str(day),))
            c.execute(f"UPDATE daily SET {', '.join(k + '=?' for k in values)} WHERE day=?", (*values.values(), str(day)))

    def all(self):
        with self.database(self.path) as c:
            rows = c.execute("SELECT day, step, payload, opened, kept FROM daily ORDER BY day").fetchall()
        return [{"day": d, "ready": step == len(STEPS), "opened": bool(o), "kept": bool(k),
                 **{key: json.loads(p).get(key, "") for key in ("title", "question", "topic", "mode")}}
                for d, step, p, o, k in rows]

    # --- preparar ------------------------------------------------------------------------

    def prepare(self, *days):
        """Prepara esos días en segundo plano, en orden. Si ya está en ello, no hace nada."""
        if not self.busy.acquire(blocking=False):
            return False

        def work():
            try:
                for day in days:
                    row = self.row(day)
                    if row and row["step"] == len(STEPS):
                        continue
                    self.working = str(day)
                    self.write(day, error=None)
                    try:
                        self.make(day)
                    except Exception as error:
                        log.exception("La nota del %s se ha parado", day)
                        known = isinstance(error, (ClaudeError, perfact.PerfactError, ValueError))
                        self.write(day, error=str(error) if known else f"Fallo inesperado: {type(error).__name__}")
            finally:
                self.working = None
                self.busy.release()

        Thread(target=work, daemon=True).start()
        return True

    def make(self, day):
        steps = [self.pick, self.gather, self.compose, self.build, self.record]
        row = self.row(day)
        note = row["note"]
        for index in range(row["step"], len(steps)):
            log.info("%s: %s", day, STEPS[index])
            note = steps[index](day, note)
            self.write(day, note=note, step=index + 1)

    def pick(self, day, _note):
        seen = vault.signals(day)
        kind = mode(day) if any(seen[k] for k in ("projects", "papers", "classes", "weak_cards")) else "surprise"
        given = [n["title"] + ": " + n["question"] for n in self.all() if n["title"]][-60:]
        data = {"date": day.isoformat(), "mode": kind, "already_given": given,
                **{k: v for k, v in seen.items() if k != "topics"}}
        picked = ask(prompts.PICK, json.dumps(data, ensure_ascii=False), prompts.pick_schema(seen["topics"]))
        return {"day": day.isoformat(), "mode": kind, **picked}

    def gather(self, day, note):
        warnings = []
        with ThreadPoolExecutor(2) as pool:
            web = pool.submit(research.search, note["web_query"], False)
            found = pool.submit(perfact.search, note["question_en"])
            try:
                pages = [s for s in web.result()[0] if s["evidence"] in {"Page text", "Introduction"}]
            except Exception:
                log.exception("Búsqueda web")
                pages, _ = [], warnings.append("La búsqueda web ha fallado.")
            try:
                papers = [p for p in found.result() if p["abstract"]]
            except perfact.PerfactError as error:
                papers, _ = [], warnings.append(f"Sin papers hoy: {error}.")
        if not pages and not papers:
            raise ValueError("No hay fuentes que leer. ¿Hay conexión?")
        terms = set(re.findall(r"\w{4,}", note["question_en"].lower() + " " + note["web_query"].lower()))
        pages.sort(key=lambda s: -len(terms & set(re.findall(r"\w{4,}", (s["title"] + s["text"]).lower()))))
        return {**note, "warnings": warnings,
                "evidence": {f"W{i}": {k: s[k] for k in ("title", "url", "text")} for i, s in enumerate(pages[:6], 1)},
                "found": {f"P{i}": {k: p[k] for k in ("id", "title", "authors", "year", "venue", "abstract", "doi",
                                                      "arxiv_id", "url", "label", "citation_count")}
                          for i, p in enumerate(papers[:10], 1)}}

    def compose(self, day, note):
        mine = vault.signals(day)
        data = {"note": {k: note[k] for k in ("title", "question", "why", "visual")},
                "web": {k: {"title": v["title"], "text": v["text"][:3500]} for k, v in note["evidence"].items()},
                "papers": {k: {"title": v["title"], "year": v["year"], "abstract": v["abstract"][:2200]}
                           for k, v in note["found"].items()},
                "his_projects": [{"name": p["name"], "state": p["state"][:300]} for p in mine["projects"]],
                "already_learned": mine["learned"]}
        draft = ask(prompts.WRITE, json.dumps(data, ensure_ascii=False), prompts.WRITE_SCHEMA, effort="high", timeout=420)
        return {**{k: v for k, v in note.items() if k not in ("evidence", "found")}, **self.checked(draft, note)}

    @staticmethod
    def checked(draft, note):
        """Lo que Claude no puede decidir solo: que cada cita exista y que cada frase literal lo sea."""
        order, sources = {}, []

        def named(value):
            """Ninguna etiqueta interna llega a la página: «P3» pasa a ser «Farina 2014»."""
            if isinstance(value, dict):
                return {k: v if k in ("citations", "paper") else named(v) for k, v in value.items()}
            if isinstance(value, list):
                return [named(v) for v in value]
            if not isinstance(value, str):
                return value
            value = re.sub(r"\s*(?:\[(?:[WP]?\d{1,2}(?:,\s*)?)+\]|\((?:[WP]\d{1,2}(?:,\s*)?)+\))", "", value)
            def name(match):
                item = note["found"].get(match[0]) or note["evidence"].get(match[0])
                return item.get("label") or f"«{item['title']}»" if item else match[0]
            return re.sub(r"\b[WP]\d{1,2}\b", name, value)

        draft = named(draft)
        for part in draft["body"]:
            marks = []
            for key in dict.fromkeys(c.strip("[] ") for c in part["citations"]):
                item = note["evidence"].get(key) or note["found"].get(key)
                if not item:
                    continue
                if key not in order:
                    order[key] = len(order) + 1
                    sources.append({"title": item["title"], "url": paper_url(item) if key[0] == "P" else item["url"],
                                    "kind": "paper" if key[0] == "P" else "web"})
                marks.append(order[key])
            if not marks:
                raise ValueError("Una parte de la nota no tenía ninguna fuente válida.")
            part["citations"] = marks
        papers = []
        for chosen in draft["papers"]:
            paper = note["found"].get(chosen["paper"].strip("[] "))
            if paper and paper["id"] not in [p["id"] for p in papers]:
                papers.append({**{k: paper[k] for k in ("id", "title", "year", "label", "doi", "citation_count")},
                               "venue": paper["venue"] or "", "authors": ", ".join(paper["authors"][:4])
                               + (" et al." if len(paper["authors"]) > 4 else ""), "url": paper_url(paper),
                               "summary": chosen["summary"], "why": chosen["why"],
                               "quote": perfact.verified(chosen["quote"], paper["abstract"])})
        for beat in draft["beats"]:
            for turn in beat["turns"]:
                turn["text"] = HOST.sub("", turn["text"]).strip()
        return {**draft, "papers": papers, "sources": sources}

    def build(self, day, note):
        """Escribe la escena, la prueba en un navegador y deja que Claude mire las capturas y la corrija."""
        brief = json.dumps({"question": note["question"], "visual_idea": note["visual"], "beats": note["beats"],
                            "facts": [p["text"] for p in note["body"]]}, ensure_ascii=False)
        count, best = len(note["beats"]), None
        code = self.row(day)["scene"] or ask(  # si se cortó a medias, se sigue con la que había
            prompts.SCENE, brief + prompts.EXAMPLE, prompts.SCENE_SCHEMA, model=SMART, effort="high", timeout=900)["code"]
        for turn in range(3):
            self.write(day, scene=code)
            problems, shots = scene_check.lint(code), []
            if not problems:
                problems, shots = scene_check.look(f"{self.base_url}/escena/{day}?check=1", count)
                if not problems:
                    best = code
            if turn == 2:
                break
            try:
                review = ask(prompts.REVIEW + "\n\nThe contract:\n" + prompts.SCENE,
                             json.dumps({"brief": json.loads(brief), "automatic_checks": problems, "code": code},
                                        ensure_ascii=False),
                             prompts.REVIEW_SCHEMA, model=SMART, effort="high", images=shots, timeout=900)
            except ClaudeError:
                if best:  # ya hay una que funciona: mejor esa que ninguna
                    log.exception("%s: sin revisión", day)
                    break
                raise
            log.info("%s: revisión %d, ok=%s %s", day, turn + 1, review["ok"], problems + review["problems"])
            if (review["ok"] and not problems) or not review["code"].strip():
                break
            code = review["code"]
        self.write(day, scene=best or "")
        warnings = note["warnings"] + ([] if best else ["La escena 3D de hoy no ha pasado las pruebas."])
        return {**note, "has_scene": bool(best), "warnings": warnings}

    def record(self, day, note):
        try:
            moments = voces.record([beat["turns"] for beat in note["beats"]])
        except Exception:  # sin voces la nota funciona con subtítulos; el vigilante lo vuelve a intentar
            log.exception("Voces")
            return {**note, "seconds": []}
        for index, (audio, rate, _) in enumerate(moments):
            voces.save(self.audio(day, index), audio, rate)
        return {**note, "seconds": [{"length": round(len(audio) / rate, 2), "starts": starts} for audio, rate, starts in moments]}

    def audio(self, day, beat):
        return self.directory / "assets" / f"dia-{day}-{beat}.wav"


def paper_url(paper):
    if paper["doi"]:
        return "https://doi.org/" + quote(paper["doi"], safe="/")
    if paper["arxiv_id"]:
        return "https://arxiv.org/abs/" + quote(paper["arxiv_id"], safe="/")
    return paper["url"] or ""


def register(app, daily):
    def parse(day):
        try:
            return date.fromisoformat(day)
        except ValueError:
            abort(404)

    def ready(day):
        row = daily.row(parse(day))
        if not row or row["step"] < len(STEPS):
            abort(404)
        return row

    @app.get("/hoy")
    def now_page():
        return redirect(f"/dia/{today()}" + ("?abrir=1" if request.args.get("abrir") else ""))

    @app.get("/dia/<day>")
    def day_page(day):
        return render_template("daily.html", day=parse(day).isoformat(), today=today().isoformat())

    @app.get("/api/dias")
    def days():
        return jsonify(days=daily.all(), today=today().isoformat())

    @app.get("/api/dias/<day>")
    def day_data(day):
        when, row = parse(day), daily.row(parse(day))
        state = {"day": day, "steps": STEPS, "step": row["step"] if row else 0, "error": row["error"] if row else None,
                 "working": daily.working == day, "ready": bool(row and row["step"] == len(STEPS))}
        if state["ready"]:
            state.update(note=row["note"], kept=bool(row["kept"]), opened=bool(row["opened"]),
                         perfact=perfact.WEB if perfact.web_open() else None)
        state["can_prepare"] = when in (today(), today() + timedelta(days=1))
        return jsonify(state)

    @app.post("/api/dias/<day>/preparar")
    def prepare(day):
        when = parse(day)
        if when not in (today(), today() + timedelta(days=1)):
            return jsonify(error="Solo se preparan hoy y mañana."), 400
        return jsonify(started=daily.prepare(when)), 202

    @app.post("/api/dias/<day>/abierta")
    def opened(day):
        # Mirarla la víspera no cuenta: si no, al día siguiente ya no se abriría sola.
        if not ready(day)["opened"] and parse(day) <= today():
            daily.write(day, opened=datetime.now().isoformat(timespec="seconds"))
        return jsonify(ok=True)

    @app.post("/api/dias/<day>/guardar")
    def keep(day):
        row = ready(day)
        if row["kept"]:
            return jsonify(files=json.loads(row["kept"]))
        try:
            files, pushed = vault.keep(row["note"])
        except (vault.VaultError, OSError) as error:
            return jsonify(error=f"No se ha guardado en la bóveda: {error}"), 502
        daily.write(day, kept=json.dumps(files, ensure_ascii=False))

        def library():  # sin hacer esperar: PERFACT puede tardar en arrancar
            try:
                perfact.save([p["id"] for p in row["note"]["papers"]])
            except perfact.PerfactError as error:
                log.warning("Los papers no han entrado en PERFACT: %s", error)

        if row["note"]["papers"]:
            Thread(target=library, daemon=True).start()
        return jsonify(files=files, pushed=pushed)

    @app.get("/api/dias/<day>/voz/<int:beat>")
    def voice(day, beat):
        ready(day)
        file = daily.audio(parse(day), beat)
        if not file.is_file():
            abort(404)
        return send_file(file, mimetype="audio/wav", conditional=True)

    # La escena la escribe un modelo: corre en un marco aislado (origen opaco), sin red y sin acceso a la app.
    @app.get("/escena/<day>")
    def scene(day):
        parse(day)
        nonce, here = secrets.token_urlsafe(16), request.host_url.rstrip("/")
        response = Response(render_template("scene.html", day=day, nonce=nonce))
        response.headers["Content-Security-Policy"] = (
            f"sandbox allow-scripts; default-src 'none'; script-src 'nonce-{nonce}' {here}/static/ {here}/escena/;"
            f" style-src 'nonce-{nonce}' 'unsafe-inline'; font-src {here}/static/; img-src data: blob:; frame-ancestors {here}")
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        return response

    @app.get("/escena/<day>/codigo.js")
    def scene_code(day):
        row = daily.row(parse(day))
        if not row or not row["scene"]:
            abort(404)
        return Response(row["scene"], mimetype="text/javascript", headers={"Access-Control-Allow-Origin": "null"})
