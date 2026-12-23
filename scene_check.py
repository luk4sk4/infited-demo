"""Abre la escena en un navegador de verdad, sin ventana, y la mira: errores, pantallas vacías y capturas."""

import re

from playwright.sync_api import Error, sync_playwright

# La escena ya corre aislada y sin red; esto solo evita gastar una vuelta en código que no puede funcionar.
FORBIDDEN = re.compile(r"\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|importScripts|eval|setInterval|setTimeout)\s*\(|"
                       r"\bimport\s*[\({'\"]|^\s*import\s|\b(?:document|window|globalThis|self)\s*[.\[]", re.M)


def lint(code):
    problems = []
    if "export default function" not in code:
        problems.append("The module must `export default function build(...)`.")
    if match := FORBIDDEN.search(code):
        problems.append(f"Not allowed in a scene: {match[0].strip()!r}.")
    return problems


def look(url, beats, size=(1200, 750)):
    """Devuelve (problemas, capturas JPEG): dos por momento, al empezar y al acabar."""
    problems, shots = [], []
    with sync_playwright() as play:
        browser = play.chromium.launch(channel="msedge", args=["--enable-unsafe-swiftshader"])
        try:
            page = browser.new_page(viewport={"width": size[0], "height": size[1]})
            page.set_default_timeout(25_000)
            page.on("pageerror", lambda error: problems.append(f"Uncaught: {error}"))
            page.goto(url)
            # Sondeo a mano: wait_for_function usa eval y la política de la escena no lo permite.
            state = "loading"
            for _ in range(250):
                state = page.evaluate("window.sceneState || 'loading'")
                if state != "loading":
                    break
                page.wait_for_timeout(100)
            if state != "ready":
                return [state if state != "loading" else "The scene did not finish build() in 25 s."], []
            found = page.evaluate("window.sceneInfo")
            if found["beats"] != beats:
                problems.append(f"The scene has {found['beats']} beats and the script has {beats}.")
            for beat in range(min(beats, found["beats"])):
                for p in (0.2, 0.95):
                    ink = page.evaluate("([b, p]) => window.seek(b, p)", [beat, p])
                    if ink < 0.004:
                        problems.append(f"Beat {beat + 1} at {p:.0%} is practically empty ({ink:.1%} of the frame).")
                    shots.append(page.screenshot(type="jpeg", quality=80))
            problems += page.evaluate("window.sceneErrors")
        except Error as error:
            problems.append(f"The browser gave up: {str(error).splitlines()[0]}")
        finally:
            browser.close()
    return list(dict.fromkeys(problems)), shots
