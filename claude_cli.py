"""Llamadas a Claude por la suscripción (`claude -p`).

Cada llamada es un proceso aislado: sin herramientas, sin MCP, sin CLAUDE.md y sin guardar sesión.
Recibe un mensaje por stdin y devuelve JSON con la forma de `schema`.
"""

import base64
import json
import os
import shutil
import subprocess
from pathlib import Path

FAST = os.environ.get("INFITED_MODEL", "sonnet")
SMART = os.environ.get("INFITED_MODEL_3D", "opus")


class ClaudeError(RuntimeError):
    pass


def _env():
    env = dict(os.environ)
    # Siempre la suscripción, nunca la API de pago.
    env.pop("ANTHROPIC_API_KEY", None)
    env.pop("ANTHROPIC_AUTH_TOKEN", None)
    return env


def ask(system, prompt, schema, *, model=FAST, effort="medium", images=(), timeout=300, cwd=None):
    binary = shutil.which("claude") or str(Path.home() / ".local" / "bin" / "claude.exe")
    command = [
        binary, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
        "--model", model, "--effort", effort, "--system-prompt", system,
        "--json-schema", json.dumps(schema, ensure_ascii=False),
        "--tools", "", "--strict-mcp-config", "--setting-sources", "",
        "--permission-mode", "dontAsk", "--disable-slash-commands", "--no-session-persistence",
    ]
    content = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                            "data": base64.b64encode(image).decode()}} for image in images]
    content.append({"type": "text", "text": prompt})
    message = json.dumps({"type": "user", "message": {"role": "user", "content": content}}) + "\n"
    try:
        process = subprocess.run(command, input=message.encode("utf-8"), capture_output=True, cwd=cwd, env=_env(),
                                 timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        raise ClaudeError(f"Claude no respondió en {timeout} s") from None
    except FileNotFoundError:
        raise ClaudeError("No encuentro el comando claude. Instala Claude Code e inicia sesión.") from None
    return parse(process.stdout.decode("utf-8", "replace"), process.stderr.decode("utf-8", "replace"))


def parse(stdout, stderr=""):
    result = None
    for line in stdout.splitlines():
        if line.startswith("{"):
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if event.get("type") == "result":
                result = event
    if result is None:
        raise ClaudeError((stderr or stdout).strip()[-300:] or "Claude no devolvió nada")
    if result.get("is_error") or result.get("subtype") != "success":
        raise ClaudeError(str(result.get("result") or result.get("subtype"))[:300])
    data = result.get("structured_output")
    if not isinstance(data, dict):
        text = str(result.get("result") or "")
        try:
            data = json.loads(text[text.find("{"):text.rfind("}") + 1])
        except ValueError:
            data = None
    if not isinstance(data, dict):
        raise ClaudeError("La respuesta de Claude no trae el JSON pedido")
    return data
