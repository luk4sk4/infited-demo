"""Regraba las voces de la demo con los textos de demo/notas y apunta ahí cuánto dura cada momento.

    python demo/grabar.py            necesita internet y ffmpeg

Los textos se mandan a Microsoft (ver voces.py). Los de «Investigar» están en `turns`, dentro de investigar.json.
"""

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import voces  # noqa: E402


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def mp3(name, audio, rate):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
                    "-b:a", "96k", str(HERE / f"voz/{name}.mp3")], input=audio.tobytes(), check=True)


def main():
    days, asked = {path: load(path) for path in sorted((HERE / "notas").glob("20*.json"))}, load(HERE / "notas/investigar.json")
    moments = iter(voces.record([beat["turns"] for note in days.values() for beat in note["beats"]] + [note["turns"] for note in asked]))
    for path, note in days.items():
        note["seconds"] = []
        for beat, _ in enumerate(note["beats"]):
            audio, rate, starts = next(moments)
            mp3(f"{note['day']}-{beat}", audio, rate)
            note["seconds"].append({"length": round(len(audio) / rate, 2), "starts": starts})
        path.write_text(json.dumps(note, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    for note in asked:
        audio, rate, _ = next(moments)
        mp3(note["id"], audio, rate)


if __name__ == "__main__":
    main()
