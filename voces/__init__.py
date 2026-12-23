"""Graba un guion con las dos voces de Infited y comprueba, escuchándolo, que cada frase dice lo que pone.

Usa la GPU unos minutos y la suelta. Los modelos viven en su propio entorno (~/.voces-tts); si falta, start.ps1 -Install lo crea.
"""

import difflib
import json
import logging
import os
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path

import numpy as np
import soundfile

HERE = Path(__file__).parent
HOME = Path(os.environ.get("VOCES_TTS_DIR", Path.home() / ".voces-tts")) / "qwen" / ".venv"
PYTHON = HOME / "Scripts" / "python.exe"
EARS = Path(os.environ.get("VOCES_WHISPER_PY", Path(os.environ.get("APPDATA", "")) / "uv/tools/whisperx/Scripts/python.exe"))
GOOD, TAKES = 0.985, 3
log = logging.getLogger(__name__)


class VoiceError(RuntimeError):
    pass


def available():
    return PYTHON.is_file()


def run(python, script, *args):
    env = {**os.environ, "PYTHONIOENCODING": "utf-8",
           "PATH": f"{HOME / 'Lib/site-packages/torch/lib'}{os.pathsep}{os.environ['PATH']}"}  # las DLL de CUDA
    result = subprocess.run([str(python), "-X", "utf8", str(HERE / script), *map(str, args)], capture_output=True, text=True,
                            encoding="utf-8", errors="replace", env=env, timeout=1200,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode:
        raise VoiceError(f"{script}: {(result.stderr.strip().splitlines() or ['sin detalle'])[-1][:300]}")


def letters(text):
    """Como suena en Castilla, más o menos: sin tildes, puntos, espacios ni mayúsculas. «cede la» y «sé de la» son lo mismo."""
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if c.isalpha() or c.isdigit())
    return re.sub(r"c(?=[ei])|z", "s", text).replace("h", "").replace("v", "b").replace("ll", "y").replace("qu", "k").replace("c", "k")


def alike(said, heard):
    return difflib.SequenceMatcher(None, letters(said), letters(heard), autojunk=False).ratio()


def record(script):
    """script: [[{speaker, text}, …], …] → para cada momento, (audio, ritmo, [segundo en que empieza cada intervención])."""
    if not available():
        raise VoiceError("faltan las voces: ejecuta .\\start.ps1 -Install")
    turns = [(i, j, turn) for i, turns in enumerate(script) for j, turn in enumerate(turns)]
    with tempfile.TemporaryDirectory(prefix="infited-voces-") as folder:
        folder, best = Path(folder), {}
        pending = [(i, j) for i, j, _ in turns]
        text = {(i, j): t for i, j, t in turns}
        for take in range(1, TAKES + 1):
            job = [{"speaker": text[k]["speaker"], "text": text[k]["text"], "seed": take,
                    "wav": str(folder / f"{k[0]}-{k[1]}-{take}.wav")} for k in pending]
            (folder / "guion.json").write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
            run(PYTHON, "grabar.py", folder / "guion.json")
            heard = {}
            if EARS.is_file():
                try:
                    run(EARS, "escuchar.py", folder / "oido.json", *[j["wav"] for j in job])
                    heard = json.loads((folder / "oido.json").read_text(encoding="utf-8"))
                except (VoiceError, subprocess.TimeoutExpired):
                    log.exception("Sin comprobar las tomas")
            again = []
            for key, item in zip(pending, job):
                score = alike(item["text"], heard[item["wav"]]) if item["wav"] in heard else 1
                if key not in best or score > best[key][0]:
                    best[key] = (score, item["wav"])
                if score < GOOD:
                    log.info("Toma %d de %s: %.2f, se entiende «%s»", take, key, score, heard.get(item["wav"]))
                    again.append(key)
            pending = again
            if not pending:
                break
        moments = []
        for i, beat in enumerate(script):
            parts, starts, length = [], [], 0
            for j, _ in enumerate(beat):
                audio, rate = soundfile.read(best[i, j][1], dtype="float32")
                if j:
                    parts.append(np.zeros(int(rate * 0.22), dtype=np.float32))
                    length += len(parts[-1])
                starts.append(round(length / rate, 2))
                parts.append(audio)
                length += len(audio)
            moments.append((np.concatenate([*parts, np.zeros(int(rate * 0.45), dtype=np.float32)]), rate, starts))
        return moments


def save(target, audio, rate):
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".tmp")
    soundfile.write(temp, audio, rate, format="WAV", subtype="PCM_16")
    temp.replace(target)
