"""La nota diaria, sin red, sin Claude y sin tocar la bóveda de verdad."""

import json
import shutil
import subprocess
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

import numpy as np
import soundfile

import app
import daily
import perfact
import scene_check
import vault
import voces

PAPER = {"id": 7, "title": "A budget for memory", "authors": ["Ana Ruiz", "Bo Lee"], "year": 2024, "venue": None,
         "abstract": "We show that a fixed memory budget forces the robot to choose. It works.", "doi": "10.1/x",
         "arxiv_id": None, "url": None, "label": "Ruiz y Lee 2024", "citation_count": 3}


def draft(quote="a fixed memory budget forces the robot to choose"):
    return {"guess": {"prompt": "¿Qué?", "options": ["a", "b", "c"], "answer": 1, "reveal": "Lo dice P1."},
            "beats": [{"title": f"T{i}", "visual": "v", "turns": [{"speaker": 0, "text": "Voz 1: Hola."}]} for i in range(4)],
            "body": [{"heading": "H", "text": "Según P1, hay que elegir [P1, W1] (P1), como Simon (1956).", "citations": ["P1", "W1", "P9"]}],
            "bridge": "Pruébalo.", "papers": [{"paper": "P1", "summary": "s", "why": "w", "quote": quote}, {"paper": "P5", "summary": "", "why": "", "quote": ""}],
            "cards": [{"q": "¿Qué `es`?", "a": "Un C++ std::vector"}], "next": "¿Y?"}


NOTE = {"evidence": {"W1": {"title": "Web", "url": "https://e.org", "text": "t"}}, "found": {"P1": PAPER}}


class Checked(unittest.TestCase):
    def test_labels_and_invented_references_never_reach_the_page(self):
        note = daily.Daily.checked(draft(), NOTE)
        self.assertEqual(note["body"][0]["text"], "Según Ruiz y Lee 2024, hay que elegir, como Simon (1956).")
        self.assertEqual(note["body"][0]["citations"], [1, 2])
        self.assertEqual(note["guess"]["reveal"], "Lo dice Ruiz y Lee 2024.")
        self.assertEqual([p["id"] for p in note["papers"]], [7])
        self.assertEqual(note["beats"][0]["turns"][0]["text"], "Hola.")

    @unittest.skipUnless((perfact.HOME / "research").is_dir(), "PERFACT no está aquí")
    def test_only_literal_quotes_survive(self):
        self.assertTrue(daily.Daily.checked(draft(), NOTE)["papers"][0]["quote"])
        self.assertIsNone(daily.Daily.checked(draft("a small memory budget forces the robot to choose"), NOTE)["papers"][0]["quote"])

    def test_a_part_without_real_sources_is_rejected(self):
        bad = draft()
        bad["body"][0]["citations"] = ["P9"]
        with self.assertRaises(ValueError):
            daily.Daily.checked(bad, NOTE)

    def test_two_surprise_days_a_week(self):
        for week in range(1, 50):
            kinds = [daily.mode(date.fromisocalendar(2026, week, d)) for d in range(1, 8)]
            self.assertEqual(kinds.count("surprise"), 2)

    def test_scenes_that_reach_outside_are_refused(self):
        self.assertEqual(scene_check.lint("export default function build(){ return 1 }"), [])
        for bad in ("fetch('x')", "import('x')", "window.top", "document.body", "setTimeout(f)"):
            self.assertTrue(scene_check.lint("export default function build(){ " + bad + " }"), bad)


class Pages(unittest.TestCase):
    def setUp(self):
        folder = Path(tempfile.mkdtemp(dir=app.ROOT, prefix=".test-"))
        self.addCleanup(shutil.rmtree, folder, True)
        application = app.create_app(folder)
        self.daily, self.client = application.daily, application.test_client()

    def fill(self, scene="export default function build(){}"):
        base = {"day": "2026-12-23", "title": "Memoria", "question": "¿Qué guardas?", "topic": "Ingeniería", "warnings": []}
        self.daily.write("2026-12-23", note={**base, **daily.Daily.checked(draft(), NOTE)}, step=5, scene=scene)

    def test_the_scene_is_isolated(self):
        self.fill()
        page = self.client.get("/escena/2026-12-23")
        policy = page.headers["Content-Security-Policy"]
        self.assertIn("sandbox allow-scripts;", policy)
        self.assertNotIn("allow-same-origin", policy)
        self.assertIn("default-src 'none'", policy)
        self.assertNotIn("connect-src", policy)
        self.assertEqual(self.client.get("/").headers["X-Frame-Options"], "DENY")

    def test_another_site_cannot_prepare_or_keep(self):
        self.fill()
        for path in ("preparar", "guardar", "abierta"):
            self.assertEqual(self.client.post(f"/api/dias/2026-12-23/{path}", headers={"Origin": "https://malo.example"}).status_code, 403)
        self.assertEqual(self.client.post("/api/dias/2020-01-01/preparar").status_code, 400)

    def test_a_peek_the_night_before_does_not_spend_the_opening(self):
        self.fill()
        for now, seen in ((date(2026, 12, 22), False), (date(2026, 12, 23), True)):
            with patch.object(daily, "today", return_value=now):
                self.client.post("/api/dias/2026-12-23/abierta")
            self.assertEqual(bool(self.daily.row("2026-12-23")["opened"]), seen)

    def test_a_working_scene_survives_a_failed_review(self):
        self.fill()
        note = {**self.daily.row("2026-12-23")["note"], "visual": "v"}
        with patch.object(daily, "ask", side_effect=daily.ClaudeError("límite")), \
                patch.object(daily.scene_check, "look", return_value=([], [b"x"])), self.assertLogs("daily", "ERROR"):
            self.assertTrue(self.daily.build("2026-12-23", note)["has_scene"])
        with patch.object(daily, "ask", side_effect=daily.ClaudeError("límite")), \
                patch.object(daily.scene_check, "look", return_value=(["vacía"], [])), self.assertRaises(daily.ClaudeError):
            self.daily.build("2026-12-23", note)

    def test_a_failed_step_resumes_where_it_stopped(self):
        calls, day = [], date(2026, 12, 23)
        step = lambda name, fail=False: lambda d, n: calls.append(name) or (_ for _ in ()).throw(ValueError("sin red")) if fail else calls.append(name) or {**n, name: 1}
        self.daily.write(day, error=None)
        with patch.multiple(self.daily, pick=step("a"), gather=step("b", True), compose=step("c"), build=step("d"), record=step("e"), create=True):
            with self.assertRaises(ValueError):
                self.daily.make(day)
            self.daily.gather = step("b")
            self.daily.make(day)
        self.assertEqual(calls, ["a", "b", "b", "c", "d", "e"])


class Keeping(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix="infited-"))
        self.addCleanup(shutil.rmtree, self.base, True)
        self.root = self.base / "vault"
        run = lambda *a: subprocess.run(["git", *a], check=True, capture_output=True)
        run("init", "-q", "--bare", "-b", "main", str(self.base / "remote.git"))
        run("clone", "-q", str(self.base / "remote.git"), str(self.root))
        for key, value in (("user.name", "t"), ("user.email", "t@localhost")):
            run("-C", str(self.root), "config", key, value)
        (self.root / "aprender" / "Ingeniería").mkdir(parents=True)
        (self.root / "aprender" / "Ingeniería" / "Ingeniería.md").write_text("# Ingeniería\n", encoding="utf-8")
        run("-C", str(self.root), "add", "-A")
        run("-C", str(self.root), "commit", "-qm", "x")
        run("-C", str(self.root), "push", "-q", "-u", "origin", "main")
        self.note = {"day": "2026-12-23", "title": "Memoria: ¿qué guardar?", "question": "¿Qué guardas?", "topic": "Ingeniería",
                     **daily.Daily.checked(draft(), NOTE)}

    def test_keep_writes_what_the_review_reads_and_nothing_else(self):
        (self.root / "suelto.md").write_text("a medias", encoding="utf-8")
        files, pushed = vault.keep(self.note, self.root)
        self.assertTrue(pushed)
        page = next((self.root / "aprender/Ingeniería").glob("Memoria*.md")).read_text(encoding="utf-8")
        self.assertIn("¿Qué es?::Un C++ std:vector", page)
        self.assertIn("#flashcards/ingenieria", page)
        self.assertTrue(page.rstrip().endswith("[[Ingeniería|← Ingeniería]]"))
        paper = vault.read(self.root / "papers/Infited/Ruiz y Lee 2024.md")[0]
        self.assertEqual((paper["tipo"], paper["estado"], paper["coleccion"], paper["año"]), ("paper", "sin leer", "Infited", 2024))
        status = vault.git(self.root, "status", "--porcelain")
        self.assertEqual(status.strip(), "?? suelto.md")
        self.assertEqual(vault.git(self.root, "rev-list", "--count", "@{u}..HEAD").strip(), "0")
        self.assertEqual(len(files), 3)
        with self.assertRaises(vault.VaultError):
            vault.keep(self.note, self.root)

    def test_keep_works_in_a_plain_folder_that_does_not_exist_yet(self):
        files, pushed = vault.keep({**self.note, "topic": "Historia"}, self.base / "notas")
        self.assertIsNone(pushed)
        self.assertEqual(len(files), 3)
        self.assertTrue(next((self.base / "notas/aprender/Historia").glob("Memoria*.md")).is_file())

    def test_a_push_that_fails_does_not_lose_the_note(self):
        real = vault.git
        def offline(root, *args):
            if args[0] == "push":
                raise vault.VaultError("sin red")
            return real(root, *args)
        with patch.object(vault, "git", offline):
            files, pushed = vault.keep(self.note, self.root)
        self.assertFalse(pushed)
        self.assertEqual(real(self.root, "rev-list", "--count", "@{u}..HEAD").strip(), "1")

    def test_a_failed_commit_leaves_no_trace(self):
        real = vault.git
        def broken(root, *args):
            if args[0] == "commit":
                raise vault.VaultError("no")
            return real(root, *args)
        with patch.object(vault, "git", broken), self.assertRaises(vault.VaultError):
            vault.keep(self.note, self.root)
        self.assertEqual(real(self.root, "status", "--porcelain").strip(), "")
        self.assertTrue(vault.keep(self.note, self.root)[1])



class Voices(unittest.TestCase):
    def test_same_sound_is_not_a_bad_take(self):
        self.assertGreater(voces.alike("Primero cede la que menos resiste.", "Primero sé de la que menos resiste."), voces.GOOD)
        self.assertLess(voces.alike("El orden de cierre lo eliges tú.", "El orden de cielo lo eliges tú."), voces.GOOD)

    def test_a_bad_take_is_repeated_and_the_best_one_stays(self):
        jobs = []

        def run(_python, script, *args):
            if script == "grabar.py":
                jobs.append(json.loads(Path(args[0]).read_text(encoding="utf-8")))
                for item in jobs[-1]:
                    soundfile.write(item["wav"], np.full(24000 * item["seed"], 0.1), 24000)
            else:
                Path(args[0]).write_text(json.dumps({w: "Hola a todos" if len(jobs) == 2 or "-0-1" in w else "otra cosa" for w in args[1:]}))

        turns = [{"speaker": 0, "text": "Hola a todos."}, {"speaker": 1, "text": "Hola a todos."}]
        with patch.object(voces, "run", side_effect=run), patch.object(voces, "available", return_value=True), \
                patch.object(voces, "EARS", Path(__file__)):
            (audio, rate, starts), = voces.record([turns])
        self.assertEqual([len(j) for j in jobs], [2, 1])
        self.assertEqual(starts, [0.0, 1.22])
        self.assertAlmostEqual(len(audio) / rate, 1 + 0.22 + 2 + 0.45, places=2)


if __name__ == "__main__":
    unittest.main()
