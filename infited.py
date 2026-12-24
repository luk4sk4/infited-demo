"""Infited en marcha: sirve la web, deja lista la nota siguiente y la abre la primera vez que usas el PC cada día.

    .venv/Scripts/python.exe infited.py            la web, sin abrir nada
    .venv/Scripts/pythonw.exe infited.py --diaria  residente: prepara y abre la nota (lo que pone arranque.ps1)
    .venv/Scripts/pythonw.exe infited.py --abrir   abre la ventana ahora; si no estaba encendido, lo enciende (el icono del menú)
"""

import ctypes
import logging
import os
import subprocess
import sys
import time
from ctypes import wintypes
from datetime import datetime, timedelta
from logging.handlers import RotatingFileHandler
from pathlib import Path
from threading import Thread
from urllib.request import urlopen

import waitress

import voces
from app import ROOT, create_app
from daily import STEPS, today

PORT = int(os.environ.get("INFITED_PORT", "8791"))
URL = f"http://127.0.0.1:{PORT}"
RETRY = 45 * 60
log = logging.getLogger("infited")


class LastInput(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


def in_use():
    """Hay alguien delante: ha tocado algo hace menos de 20 s, la sesión no está bloqueada y no hay nada a pantalla completa."""
    user, shell = ctypes.windll.user32, ctypes.windll.shell32
    info = LastInput(ctypes.sizeof(LastInput))
    if not user.GetLastInputInfo(ctypes.byref(info)):
        return False
    idle = (ctypes.windll.kernel32.GetTickCount() - info.dwTime) & 0xFFFFFFFF
    state = ctypes.c_int()
    if idle > 20_000 or shell.SHQueryUserNotificationState(ctypes.byref(state)):
        return False
    # 1 bloqueado, 3 juego, 4 presentación. 2 es «algo cubre la pantalla», y con la barra de tareas
    # escondida lo cumple cualquier ventana maximizada: ahí se mira la ventana de delante.
    return state.value not in (1, 3, 4) and not (state.value == 2 and full_screen(user))


def full_screen(user):
    """La ventana de delante es un vídeo, un juego o una presentación, y no una simplemente maximizada."""
    user.GetForegroundWindow.restype = wintypes.HWND
    window = wintypes.HWND(user.GetForegroundWindow())
    name, rect = ctypes.create_unicode_buffer(64), wintypes.RECT()
    user.GetClassNameW(window, name, 64)
    if not window or name.value in ("Progman", "WorkerW") or user.IsZoomed(window):
        return False
    user.GetWindowRect(window, ctypes.byref(rect))
    return rect.right - rect.left >= user.GetSystemMetrics(0) and rect.bottom - rect.top >= user.GetSystemMetrics(1)


def open_window(directory):
    """Una ventana propia de Edge, a pantalla completa y con perfil aparte: no toca tus pestañas."""
    for base in (os.environ.get("ProgramFiles(x86)", ""), os.environ.get("ProgramFiles", "")):
        edge = Path(base) / "Microsoft/Edge/Application/msedge.exe"
        if edge.is_file():
            subprocess.Popen([str(edge), f"--app={URL}/hoy?abrir=1", "--start-fullscreen", "--no-first-run",
                              "--no-default-browser-check", "--disable-extensions", "--disable-features=Translate,msEdgeTranslate", f"--user-data-dir={directory / 'ventana'}"])
            return
    os.startfile(f"{URL}/hoy?abrir=1")


def watch(daily):
    tried, shown = {}, None
    while True:
        try:
            day = today()
            row = daily.row(day)
            ready = bool(row and row["step"] == len(STEPS))
            if ready and not row["opened"] and shown != day and in_use():
                shown = day
                open_window(daily.directory)
                # Se da por vista al abrirla: aunque la cierres con Alt+F4, hoy no vuelve a salir sola.
                daily.write(day, opened=datetime.now().isoformat(timespec="seconds"))
            # Si las voces fallaron (la GPU ocupada, por ejemplo), se graban en cuanto se pueda.
            if voces.available() and ready and not row["note"].get("seconds") and not row["opened"] and time.time() - tried.get("voces", 0) > RETRY:
                tried["voces"] = time.time()
                daily.write(day, step=len(STEPS) - 1)
                daily.prepare(day)
                continue
            # Hoy si falta; mañana, en cuanto hoy está. Tres intentos por nota, para no gastar tu suscripción.
            target = day if not ready else day + timedelta(days=1)
            pending = daily.row(target)
            count, at = tried.get(target, (0, 0))
            if (not pending or pending["step"] < len(STEPS)) and count < 3 and time.time() - at > RETRY:
                if daily.prepare(target):
                    tried[target] = (count + 1, time.time())
        except Exception:
            log.exception("Vigilante")
        time.sleep(5)


def alive():
    try:
        with urlopen(f"{URL}/api/dias", timeout=3) as response:
            return response.status == 200
    except OSError:
        return False


def main():
    if "--abrir" in sys.argv:
        if not alive():
            subprocess.Popen([sys.executable, __file__, "--diaria"], cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW)
            for _ in range(40):
                time.sleep(0.5)
                if alive():
                    break
        open_window(Path(os.environ.get("INFITED_DATA", ROOT / "data")))
        return 0
    resident = "--diaria" in sys.argv
    application = create_app()
    directory = application.daily.directory
    handler = RotatingFileHandler(directory / "infited.log", maxBytes=500_000, backupCount=1, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s",
                        handlers=[handler] if resident else [handler, logging.StreamHandler()])
    try:
        server = waitress.create_server(application, listen=f"127.0.0.1:{PORT}", threads=8)
    except OSError:
        log.error("El puerto %s está ocupado: ¿ya está abierto Infited?", PORT)
        return 1
    if resident:
        Thread(target=watch, args=(application.daily,), daemon=True).start()
    log.info("Infited en %s/hoy", URL)
    server.run()
    return 0


if __name__ == "__main__":
    os.chdir(ROOT)
    sys.exit(main())
