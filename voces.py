"""Las dos voces de Infited: Ximena y Álvaro, las voces de España del servicio de lectura en voz alta de Microsoft Edge.

Gratis, sin clave y sin gráfica, pero con internet: el texto de la narración se manda a Microsoft.
"""

import asyncio
import io
import logging

import aiohttp
import edge_tts
import numpy as np
import soundfile

VOICES = "es-ES-XimenaNeural", "es-ES-AlvaroNeural"  # speaker 0 explica, speaker 1 pregunta
AT_ONCE, TRIES, PATIENCE = 4, 3, 40
PAUSE = 0.42  # tras un punto estas voces se callan 1,1 s, y suena a máquina
log = logging.getLogger(__name__)


class VoiceError(RuntimeError):
    pass


async def _clearer(self, data, *args, _send=aiohttp.ClientWebSocketResponse.send_str, **kwargs):
    """edge-tts pide siempre MP3 a 48 kbps, que pierde agudos y suena acuoso, y no deja elegir; el servicio también da 96."""
    return await _send(self, data.replace("audio-24khz-48kbitrate", "audio-24khz-96kbitrate"), *args, **kwargs)


aiohttp.ClientWebSocketResponse.send_str = _clearer  # en Infited solo edge-tts usa aiohttp


async def say(turn):
    speech = edge_tts.Communicate(turn["text"], VOICES[turn["speaker"]])
    return b"".join([part["data"] async for part in speech.stream() if part["type"] == "audio"])


async def say_all(turns):
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(turn):
        for attempt in range(1, TRIES + 1):  # de vez en cuando el servicio falla o se queda callado
            try:
                async with gate, asyncio.timeout(PATIENCE):
                    return await say(turn)
            except (edge_tts.exceptions.EdgeTTSException, aiohttp.ClientError, OSError) as error:  # TimeoutError es OSError
                log.warning("Intento %d de «%s»: %r", attempt, turn["text"][:40], error)
                if attempt == TRIES:
                    raise VoiceError("el servicio de voz no contesta") from error
                await asyncio.sleep(attempt * 2)

    return await asyncio.gather(*map(one, turns))


def tidy(x, rate):
    """Quita el silencio de los extremos, acorta las pausas largas e iguala el volumen de las dos voces (−19 dBFS al hablar)."""
    hop = rate // 100
    level = np.sqrt(np.mean(x[: len(x) // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    loud = np.flatnonzero(level > level.max() * 0.03)
    keep = np.zeros(len(x), dtype=bool)
    keep[max(0, loud[0] * hop - rate // 25): (loud[-1] + 1) * hop + rate // 8] = True
    for before, after in zip(loud, loud[1:]):
        start, end = (before + 1) * hop, after * hop
        if end - start > PAUSE * rate:
            half = int(PAUSE * rate / 2)
            keep[start + half: end - half] = False
    x = x[keep] * 10 ** (-19 / 20) / np.sqrt(np.mean(level[level > level.max() * 0.1] ** 2))
    x *= min(1, 0.95 / np.abs(x).max())
    x[:hop] *= np.linspace(0, 1, hop)
    x[-hop:] *= np.linspace(1, 0, hop)
    return x.astype(np.float32)


def record(script):
    """script: [[{speaker, text}, …], …] → para cada momento, (audio, ritmo, [segundo en que empieza cada intervención])."""
    clips = iter(asyncio.run(say_all([turn for turns in script for turn in turns])))
    moments = []
    for turns in script:
        parts, starts, length = [], [], 0
        for index, _ in enumerate(turns):
            audio, rate = soundfile.read(io.BytesIO(next(clips)), dtype="float32")
            if index:
                parts.append(np.zeros(int(rate * 0.22), dtype=np.float32))
                length += len(parts[-1])
            starts.append(round(length / rate, 2))
            parts.append(tidy(audio, rate))
            length += len(parts[-1])
        moments.append((np.concatenate([*parts, np.zeros(int(rate * 0.45), dtype=np.float32)]), rate, starts))
    return moments


def save(target, audio, rate):
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".tmp")
    soundfile.write(temp, audio, rate, format="WAV", subtype="PCM_16")
    temp.replace(target)
