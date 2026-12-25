"""La nota diaria, sin red, sin Claude y sin tocar la bóveda de verdad."""

import asyncio
import inspect
import io
import json
import shutil
import subprocess
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import AsyncMock, patch

import aiohttp
import edge_tts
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


def clip(*parts, rate=24000):
    """Un audio como los del servicio: cada parte es (segundos, volumen)."""
    out = io.BytesIO()
    soundfile.write(out, np.concatenate([np.full(int(rate * seconds), loud) for seconds, loud in parts]), rate, format="WAV")
    return out.getvalue()


class Voices(unittest.TestCase):
    def record(self, say):
        turns = [{"speaker": 0, "text": "Hola."}, {"speaker": 1, "text": "¿Casi?"}]
        with patch.object(voces, "say", say), patch.object(voces.asyncio, "sleep", AsyncMock()), patch.object(voces.log, "warning"):
            return voces.record([turns, turns[:1]])

    def test_silence_is_trimmed_and_every_turn_knows_when_it_starts(self):
        async def say(turn):
            return clip((0.25, 0), (1 + turn["speaker"], 0.1 + turn["speaker"] / 2), (0.95, 0))

        (audio, rate, starts), (_, _, alone) = self.record(say)
        first, second = 0.04 + 1 + 0.125, 0.04 + 2 + 0.125
        self.assertAlmostEqual(starts[1], first + 0.22, delta=0.02)
        self.assertAlmostEqual(len(audio) / rate, first + 0.22 + second + 0.45, delta=0.03)
        self.assertEqual((starts[0], alone), (0.0, [0.0]))
        one, other = audio[rate // 2], audio[int((starts[1] + 1) * rate)]
        self.assertAlmostEqual(one, other, places=3)  # las dos voces, al mismo volumen

    def test_long_pauses_are_shortened_and_short_ones_stay(self):
        x, rate = soundfile.read(io.BytesIO(clip((1, 0.1), (1.1, 0), (1, 0.1), (0.2, 0), (1, 0.1))), dtype="float32")
        self.assertAlmostEqual(len(voces.tidy(x, rate)) / rate, 3 + voces.PAUSE + 0.2, delta=0.03)

    def test_a_failure_is_retried_but_not_forever(self):
        tries = []

        async def say(turn):
            tries.append(turn["text"])
            if fails(len(tries)):
                raise edge_tts.exceptions.NoAudioReceived("nada")
            return clip((1, 0.1))

        fails = lambda count: count == 1
        self.assertEqual(len(self.record(say)), 2)
        self.assertEqual(len(tries), 4)
        fails = lambda count: True
        with self.assertRaises(voces.VoiceError):
            self.record(say)

    def test_asks_for_the_clean_format(self):
        sent = AsyncMock()
        asyncio.run(voces._clearer(None, '"audio-24khz-48kbitrate-mono-mp3"', _send=sent))
        sent.assert_awaited_once_with(None, '"audio-24khz-96kbitrate-mono-mp3"')
        # Si edge-tts cambia por dentro, el cambio de formato dejaría de hacer efecto sin avisar.
        self.assertIn('"audio-24khz-48kbitrate-mono-mp3"', inspect.getsource(edge_tts.communicate))
        self.assertIs(aiohttp.ClientWebSocketResponse.send_str, voces._clearer)


if __name__ == "__main__":
    unittest.main()
