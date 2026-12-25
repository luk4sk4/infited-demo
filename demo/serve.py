"""Sirve demo/dist como GitHub Pages: en su subcarpeta (BASE), con 404.html y CORS abierto.  python demo/serve.py"""

import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DIST, BASE = Path(__file__).parent / "dist", os.environ.get("BASE", "")


class Pages(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webp": "image/webp"}

    def translate_path(self, path):
        return super().translate_path(path[len(BASE):] if path.startswith(f"{BASE}/") else "/no-esta")

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        if code != 404:
            return super().send_error(code, message, explain)
        body = (DIST / "404.html").read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # en Windows dejaría abrir dos a la vez en el mismo puerto
    request_queue_size = 128  # con 5, las que trae Python, un navegador pidiendo todo a la vez se queda sin escena


def server():
    return Server(("127.0.0.1", 4185), partial(Pages, directory=str(DIST)))


if __name__ == "__main__":
    print(f"Demo en http://localhost:4185{BASE}/")
    server().serve_forever()
