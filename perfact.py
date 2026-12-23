"""PERFACT (github.com/luk4sk4/perfact-demo) como biblioteca de papers: busca, guarda y comprueba las citas con su propio código.

Usa el servicio de investigación de PERFACT (127.0.0.1:8471). Si está cerrado, lo arranca sin ventana.
Si no está instalado, la nota sale sin papers y lo dice.
"""

import importlib.util
import os
import shutil
import socket
import subprocess
import time
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

import requests

HOME = Path(os.environ.get("INFITED_PERFACT", Path.home() / "PERFACT"))
WEB = os.environ.get("INFITED_PERFACT_WEB", "http://127.0.0.1:8787")
API = os.environ.get("INFITED_PERFACT_URL", "http://127.0.0.1:8471")


_using = Lock()
_mine = None


class PerfactError(RuntimeError):
    pass


def call(method, path, timeout=120, **kwargs):
    try:
        response = requests.request(method, API + path, timeout=timeout, **kwargs)
        if response.status_code >= 400:
            raise PerfactError(str(response.json().get("detail", response.status_code)))
        return response.json()
    except (requests.RequestException, ValueError) as error:
        raise PerfactError(f"PERFACT no contesta ({type(error).__name__})") from error


def running():
    try:
        return "calls_last_hour" in str(requests.get(API + "/api/status", timeout=3).json())
    except (requests.RequestException, ValueError):
        return False


def web_open():
    """¿Está abierta la web de PERFACT, para enlazar a la ficha del paper?"""
    address = urlsplit(WEB)
    try:
        socket.create_connection((address.hostname, address.port), 0.25).close()
        return True
    except OSError:
        return False


@contextmanager
def session():
    """Usa PERFACT; si estaba cerrado lo arranca y al terminar lo cierra, para no dejar su modelo en memoria."""
    global _mine
    with _using:
        _start()
        try:
            yield
        finally:
            if _mine:
                subprocess.run(["taskkill", "/PID", str(_mine.pid), "/T", "/F"], capture_output=True,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                _mine = None


def _start(wait=60):
    global _mine
    if running():
        return
    uv = shutil.which("uv") or str(Path.home() / ".local" / "bin" / "uv.exe")
    if not (HOME / "research" / "pyproject.toml").is_file():
        raise PerfactError(f"No encuentro PERFACT en {HOME}")
    _mine = subprocess.Popen([uv, "run", "--project", "research", "perfact"], cwd=HOME, stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    limit = time.monotonic() + wait
    while time.monotonic() < limit:
        if running():
            return
        time.sleep(1)
    raise PerfactError("PERFACT no ha arrancado")


def search(question, limit=14):
    with session():
        return call("POST", "/api/search", json={"q": question, "limit": limit}, timeout=180)["results"]


def save(paper_ids):
    with session():
        for paper_id in paper_ids:
            call("POST", f"/api/papers/{int(paper_id)}/save", json={"saved": True})


@lru_cache(maxsize=1)
def _quotes():
    path = HOME / "research" / "src" / "perfact" / "quotes.py"
    spec = importlib.util.spec_from_file_location("perfact_quotes", path)
    module = importlib.util.module_from_spec(spec)
    import sys
    sys.modules["perfact_quotes"] = module  # lo pide @dataclass
    spec.loader.exec_module(module)
    return module


def verified(quote, text):
    """La frase tal como está en el paper, o None si no aparece letra a letra."""
    try:
        match = _quotes().verify(quote, text)
    except (OSError, ImportError, AttributeError):
        return None
    return " ".join(text[match.start:match.end].split()) if match else None
