"""Escucha cada toma con Whisper y devuelve lo que ha entendido: python escuchar.py salida.json a.wav b.wav …"""

import json
import sys
import wave
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel



def samples(file):
    """A 16 kHz, lo que espera Whisper; leído a mano para no depender de la versión de PyAV."""
    with wave.open(file, "rb") as f:
        rate, x = f.getframerate(), np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").astype(np.float32) / 32768
    step = rate / 16000
    smooth = np.convolve(x, np.ones(2) / 2, "same") if step > 1 else x
    return np.interp(np.arange(0, len(x), step), np.arange(len(x)), smooth).astype(np.float32)


NAME = "deepdml/faster-whisper-large-v3-turbo-ct2"
try:
    model = WhisperModel(NAME, device="cuda", compute_type="int8_float16", local_files_only=True)
except Exception:
    model = WhisperModel(NAME, device="cuda", compute_type="int8_float16")
heard = {f: " ".join(s.text.strip() for s in model.transcribe(samples(f), language="es", beam_size=3)[0]) for f in sys.argv[2:]}
Path(sys.argv[1]).write_text(json.dumps(heard, ensure_ascii=False), encoding="utf-8")
