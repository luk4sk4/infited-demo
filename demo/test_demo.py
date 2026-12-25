"""La demo, como la usaría alguien: apostar, ver la escena, leer, cambiar de día e investigar. También en móvil.

    python demo/build.py && python -m unittest demo/test_demo.py
Con GitHub Actions va en la subcarpeta de Pages (BASE=/infited-demo) y con el 3D dibujado por el procesador.
"""

import os
import sys
import unittest
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import serve  # noqa: E402

expect.set_options(timeout=20_000)  # como lo demás: en GitHub el 3D lo dibuja el procesador y los 5 s de fábrica no llegan
URL = f"http://localhost:4185{os.environ.get('BASE', '')}"


class Demo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = serve.server()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        Thread(target=server.serve_forever, daemon=True).start()
        cls.play = sync_playwright().start()
        cls.addClassCleanup(cls.play.stop)
        cls.browser = cls.play.chromium.launch(channel=os.environ.get("CHANNEL", "msedge"),
                                               args=["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"])
        cls.addClassCleanup(cls.browser.close)

    def open(self, path, width=1280, height=800):
        page = self.browser.new_page(viewport={"width": width, "height": height})
        self.addCleanup(page.close)
        page.set_default_timeout(20_000)
        self.errors = []
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        page.on("response", lambda r: self.errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("request", lambda r: self.errors.append(f"sale fuera: {r.url}") if not r.url.startswith((URL, "data:", "blob:")) else None)
        page.goto(URL + path)
        return page

    def test_a_whole_note(self):
        for size in ((1280, 800), (390, 844)):
            with self.subTest(size=size):
                page = self.open("/app/", *size)
                page.locator("#options button").nth(2).click()
                expect(page.locator("#params input")).to_have_count(2, timeout=45_000)  # la escena ha arrancado
                expect(page.locator("#caption")).not_to_be_empty()
                expect(page.locator("#answer")).to_contain_text("Lo has clavado")
                page.locator("#keep").click()
                expect(page.locator("#kept")).to_contain_text("La demo no guarda nada")
                self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), size[0])
                self.assertEqual(self.errors, [])

    def test_the_other_day_and_the_way_out(self):
        page = self.open("/app/")
        page.locator("#days a").first.click()
        expect(page.locator("#question")).to_contain_text("un dedo con un solo motor")
        page.locator("#close").click()
        expect(page.locator("h1")).to_contain_text("Cada día")
        self.assertEqual(self.errors, [])

    def test_ask(self):
        page = self.open("/app/investigar/")
        page.locator("#tries button").first.click()
        expect(page.locator("#sources li").first).to_be_visible()
        expect(page.locator("#audio audio")).to_have_count(1)
        page.locator("#question").fill("¿Otra cosa?")
        page.locator("#submit").click()
        expect(page.locator("#status")).to_contain_text("La demo solo tiene contestadas")
        self.assertEqual(self.errors, [])

    def test_every_voice_is_there(self):
        import json
        here = Path(__file__).parent
        for path in (here / "notas").glob("20*.json"):
            note = json.loads(path.read_text(encoding="utf-8"))
            for beat in range(len(note["beats"])):
                self.assertTrue((here / f"voz/{note['day']}-{beat}.mp3").is_file())
        for note in json.loads((here / "notas/investigar.json").read_text(encoding="utf-8")):
            self.assertEqual(note["audio"], (here / f"voz/{note['id']}.mp3").is_file())

    def test_captions_match_the_voices(self):
        """Los subtítulos cambian según `seconds`: si se regraba y no se apunta la duración nueva, se descuadran."""
        page = self.open("/app/investigar/")  # tiene las notas y no carga el 3D
        lengths = page.evaluate("""async (app) => Promise.all(Object.values(DEMO.notes).flatMap((note) => note.seconds.map((s, beat) => new Promise((done, fail) => {
            const audio = new Audio(`${app}/voz/${note.day}-${beat}.mp3`);
            audio.onloadedmetadata = () => done([`${note.day}-${beat}`, audio.duration, s.length, s.starts.length, note.beats[beat].turns.length]);
            audio.onerror = fail;
        }))))""", f"{URL}/app")
        self.assertGreater(len(lengths), 0)
        for name, real, noted, starts, turns in lengths:
            self.assertAlmostEqual(real, noted, delta=0.1, msg=name)
            self.assertEqual(starts, turns, name)


if __name__ == "__main__":
    unittest.main()
