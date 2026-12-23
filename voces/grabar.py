"""Las dos voces de Infited, en la GPU: Qwen3-TTS clonando a Lucía y Pablo (voces diseñadas, no son personas reales).

    ~/.voces-tts/qwen/.venv/Scripts/python.exe voces/grabar.py trabajo.json

trabajo.json: [{"speaker": 0, "text": "…", "wav": "ruta.wav", "seed": 1}, …]. Corre en su propio entorno porque
necesita torch con CUDA; el resto de Infited no. Carga el modelo una vez y suelta la GPU al acabar.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from huggingface_hub import snapshot_download

MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
HERE = Path(__file__).parent
BATCH = 3  # frases a la vez; con 8 GB de memoria gráfica no conviene más
SAID = ("Hoy repasamos las claves de las elecciones generales: qué ha cambiado, por qué ha cambiado y cuáles son las "
        "razones. Vamos dato a dato, con calma y con las fuentes delante.")


def model():
    from qwen_tts import Qwen3TTSModel
    try:
        path = snapshot_download(MODEL, local_files_only=True)  # sin red una vez descargado
    except Exception:
        path = snapshot_download(MODEL)
    return Qwen3TTSModel.from_pretrained(path, device_map="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa")


def clean(x, rate):
    """Recorta el silencio de los extremos e iguala el volumen de las dos voces (−19 dBFS mientras hablan)."""
    x = np.asarray(x, dtype=np.float32).reshape(-1)
    hop = rate // 50
    level = np.sqrt(np.mean(x[: len(x) // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    loud = np.flatnonzero(level > level.max() * 0.03)
    x = x[max(0, loud[0] * hop - rate // 25): min(len(x), (loud[-1] + 1) * hop + rate // 8)].copy()
    x *= 10 ** (-19 / 20) / np.sqrt(np.mean(level[level > level.max() * 0.1] ** 2))
    peak = np.abs(x).max()
    if peak > 0.95:
        x *= 0.95 / peak
    edge = rate // 100
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x


def main():
    items = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    began = time.time()
    engine = model()
    print(f"{time.time() - began:.0f} s, modelo cargado", flush=True)
    with torch.inference_mode():
        for speaker, name in enumerate(("lucia", "pablo")):
            mine = [i for i in items if i["speaker"] == speaker]
            if not mine:
                continue
            voice = engine.create_voice_clone_prompt(ref_audio=str(HERE / f"{name}.flac"), ref_text=SAID, x_vector_only_mode=False)
            mine.sort(key=lambda item: len(item["text"]))  # de largo parecido van juntas: menos relleno
            for at in range(0, len(mine), BATCH):
                group = mine[at:at + BATCH]
                torch.manual_seed(group[0]["seed"])
                torch.cuda.manual_seed_all(group[0]["seed"])
                wavs, rate = engine.generate_voice_clone(text=[i["text"] for i in group], language=["Spanish"] * len(group),
                                                         voice_clone_prompt=voice,
                                                         # 12,5 pasos por segundo y unas 14 letras por segundo: el doble de margen.
                                                         # Sin tope, a veces no sabe parar y graba minutos de ruido.
                                                         max_new_tokens=int(max(len(i["text"]) for i in group) / 14 * 12.5 * 2) + 25)
                for item, wav in zip(group, wavs):
                    sf.write(item["wav"], clean(wav, rate), rate, subtype="PCM_16")
                    print(f"{time.time() - began:.0f} s", Path(item["wav"]).name, flush=True)
                torch.cuda.empty_cache()



if __name__ == "__main__":
    main()
