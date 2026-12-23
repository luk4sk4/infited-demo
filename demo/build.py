"""Construye la demo que se ve en GitHub Pages: la misma interfaz, con las notas de demo/notas y sin servidor.

    python demo/build.py            en demo/dist, para http://localhost:4185
    BASE=/infited-demo python demo/build.py

Pages solo sirve archivos, así que mock.js contesta dentro de la página a lo que la interfaz le pide a Flask.
Cada cambio al código original es una sustitución que tiene que encajar: si la interfaz cambia, esto falla y avisa.
"""

import json
import os
import shutil
from pathlib import Path

ROOT, HERE = Path(__file__).resolve().parents[1], Path(__file__).resolve().parent
BASE = os.environ.get("BASE", "")
APP, OUT = f"{BASE}/app", HERE / "dist"


def swap(text, *pairs):
    for old, new in pairs:
        assert old in text, f"Ya no está en la interfaz: {old}"
        text = text.replace(old, new)
    return text


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(HERE / "site", OUT)
    shutil.copytree(ROOT / "static", OUT / "app/static")
    shutil.copytree(HERE / "voz", OUT / "app/voz")
    write(OUT / "404.html", (HERE / "site/404.html").read_text(encoding="utf-8").replace("%BASE%", BASE))

    notes = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted((HERE / "notas").glob("20*.json"))}
    today = max(notes)
    data = {"today": today, "notes": notes, "asked": json.loads((HERE / "notas/investigar.json").read_text(encoding="utf-8"))}
    mock = (HERE / "mock.js").read_text(encoding="utf-8")
    write(OUT / "app/mock.js", f"const DEMO = {json.dumps(data, ensure_ascii=False)};\n{mock}")

    static = OUT / "app/static"
    write(static / "daily.js", swap(
        (static / "daily.js").read_text(encoding="utf-8"),
        ("location.replace(`/dia/${iso}`)", f"location.replace(`{APP}/dia/${{iso}}/`)"),
        ("href: `/dia/${d.day}`", f"href: `{APP}/dia/${{d.day}}/`"),
        ("src: `/escena/${day}`", f"src: `{APP}/escena/${{day}}/`"),
        ("`/api/dias/${day}/voz/0`", f"`{APP}/voz/${{day}}-0.mp3`"),
        ("`/api/dias/${day}/voz/${beat}`", f"`{APP}/voz/${{day}}-${{beat}}.mp3`"),
        ("  window.close();\n", f"  location.href = '{BASE}/';\n"),
        ("  setTimeout(() => { $('close').textContent = 'Cierra esta pestaña'; }, 400); // el navegador no deja cerrar una pestaña con historial\n", ""),
        ("$('keep').textContent = 'Guardada';", "$('keep').textContent = 'Así se guarda';"),
        ("'En tu bóveda. Las tarjetas ya entran en los repasos.'",
         "'Instalado, ya estaría en tu carpeta de notas. La demo no guarda nada.'")))
    write(static / "investigar.js", swap(
        (static / "investigar.js").read_text(encoding="utf-8"),
        ("src: path,", f"src: `{APP}/voz/${{note.id}}.mp3`,"),
        ("(await Promise.all(last.map((d) => api(`/api/dias/${d.day}`)))).map((d) => d.note?.next).filter(Boolean)",
         "DEMO.asked.map((n) => n.question)")))

    links = (("/static/", f"{APP}/static/"), ("/hoy", f"{APP}/"))
    page = swap((ROOT / "templates/daily.html").read_text(encoding="utf-8"), links[0],
                ('"/investigar"', f'"{APP}/investigar/"'), ("{{ today }}", today),
                ('<button id="close">Cerrar <kbd>Esc</kbd></button>', '<button id="close">Salir de la demo</button>'),
                ("Guarda en tu bóveda la nota, las tarjetas y los papers.", "Guarda la nota, las tarjetas y los papers en tu carpeta de notas."),
                ('<script type="module"', f'<script src="{APP}/mock.js"></script>\n<script type="module"'))
    ask = swap((ROOT / "templates/investigar.html").read_text(encoding="utf-8"), *links,
               ('<script type="module"', f'<script src="{APP}/mock.js"></script>\n<script type="module"'))
    write(OUT / "app/investigar/index.html", ask)
    # En Pages no se pueden poner cabeceras: la política de la escena va en la página. El marco ya la aísla (sandbox).
    policy = ("default-src 'none'; script-src 'nonce-escena' 'strict-dynamic'; style-src 'nonce-escena'; "
              "font-src http://localhost:4185 https://luk4sk4.github.io; img-src data: blob:")
    scene = swap((ROOT / "templates/scene.html").read_text(encoding="utf-8"), links[0], ("{{ nonce }}", "escena"),
                 ('<meta charset="utf-8">', f'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{policy}">'),
                 ("/escena/{{ day }}/codigo.js", f"{APP}/escena/{{{{ day }}}}/codigo.js"))
    for day in notes:
        write(OUT / f"app/dia/{day}/index.html", page.replace("{{ day }}", day))
        write(OUT / f"app/escena/{day}/index.html", scene.replace("{{ day }}", day))
        shutil.copy(HERE / f"notas/{day}.js", OUT / f"app/escena/{day}/codigo.js")
    write(OUT / "app/index.html", page.replace("{{ day }}", today))
    print(f"Demo en {OUT}, con {len(notes)} notas")


if __name__ == "__main__":
    main()
