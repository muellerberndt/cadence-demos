"""Fit the projection of the ear's sound code (soundcode-core.mjs): the mean and the first principal axes of
speech in general, in the encoder's frames.

Speech in general is everyday sentences in English, French, Italian, Portuguese and Spanish said by Kokoro-82M
(Apache 2.0), none of them a phrase the parrot is taught or tested on. Their loud frames (within
``FIT_DB`` of each sentence's loudest) give the mean and the axes. The header also carries the code's own settings:
``segments`` parts of the first ``part_axes`` axes each, of the frames within ``loud_db`` of an utterance's loudest. Writes site/soundcode.json (the header)
and site/soundcode.bin (the mean, then the axes, float32).

    python tools/fit_sound_code.py [--work DIR]    (pip install kokoro soundfile; npm ci in tests/soundcode first)
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

SITE = Path(__file__).resolve().parents[1]
K, FIT_DB, HOP, WINDOW = 64, 30.0, 320, 400
SEGMENTS, PART_AXES, LOUD_DB = 4, 48, 20.0  # the code: 4 x 48 = 192 values (the host's CODE_WIDTH), of the frames within 20 dB
# of the loudest (on the host's tightly cut utterances, 30 dB let in the soft edges and split takes of one phrase)
SENTENCES = {
    "en": ["The train leaves at noon.", "My sister bought a new bicycle.", "Please close the window before you go.",
           "We walked along the river all afternoon.", "The kettle is boiling in the kitchen.",
           "Nobody knows where the keys went.", "He sings loudly in the shower.", "Turn left after the bakery."],
    "fr": ["Le train part à midi.", "Ma soeur a acheté un vélo.", "Ferme la fenêtre, s'il te plaît.",
           "Nous avons marché le long de la rivière.", "Le chien dort sous la table."],
    "it": ["Il treno parte a mezzogiorno.", "Mia sorella ha comprato una bicicletta.", "Chiudi la finestra, per favore.",
           "Il cane dorme sotto il tavolo."],
    "es": ["El tren sale a mediodía.", "Mi hermana compró una bicicleta.", "Cierra la ventana, por favor.",
           "El perro duerme debajo de la mesa."],
    "pt": ["O trem parte ao meio-dia.", "Minha irmã comprou uma bicicleta.", "Feche a janela, por favor.",
           "O cachorro dorme debaixo da mesa."],
}
# (no voice here is one of those kept out of the school to test it with)
VOICES = {"en": ["af_heart", "af_bella", "am_michael", "am_puck", "bf_emma", "bm_george"], "fr": ["ff_siwis"],
          "it": ["if_sara", "im_nicola"], "es": ["ef_dora", "em_alex"], "pt": ["pf_dora", "pm_alex"]}
LANG = {"fr": "f", "it": "i", "es": "e", "pt": "p"}


def speech(work: Path) -> list[Path]:
    """The sentences, each in every voice of its language, as 16 kHz wav files."""
    from kokoro import KPipeline
    out, pipes = [], {}
    for lang, sentences in SENTENCES.items():
        for v, voice in enumerate(VOICES[lang]):
            code = LANG.get(lang, voice[0])  # (English: American or British, as the voice is)
            for s, text in enumerate(sentences):
                path = work / f"{lang}_{v}_{s}.wav"
                if not path.exists():
                    if code not in pipes:
                        pipes[code] = KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M")
                    x = np.concatenate([np.asarray(audio) for _, _, audio in pipes[code](text, voice=voice)])
                    x = np.interp(np.arange(int(len(x) * 16000 / 24000)) * 1.5, np.arange(len(x)), x)
                    with wave.open(str(path), "wb") as w:
                        w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
                        w.writeframes((0.8 * 32767 * x / np.abs(x).max()).astype("<i2").tobytes())
                out.append(path)
    return out


def load(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768
    hop = 160
    n = len(x) // hop
    level = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(axis=1))
    loud = np.flatnonzero(level >= level.max() * 10 ** (-30 / 20))
    return x[max(0, loud[0] - 3) * hop:min(n, loud[-1] + 4) * hop]


def loud(pcm: np.ndarray, t: int) -> np.ndarray:
    """The frames within ``FIT_DB`` of the loudest (as soundcode-core.mjs ``loudFrames``)."""
    level = np.array([10 * np.log10(float((pcm[i * HOP:i * HOP + WINDOW] ** 2).mean()) + 1e-18) for i in range(t)])
    keep = np.flatnonzero(level >= level.max() - FIT_DB)
    return keep if len(keep) >= 4 else np.arange(t)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--work", help="where the sentences are said to (default: a temporary folder)")
    ap.add_argument("--model", help="another encoder in models/ (default: the page's, soundcode-core.mjs MODEL)")
    args = ap.parse_args()
    work = Path(args.work) if args.work else Path(tempfile.mkdtemp(prefix="soundcode-"))
    work.mkdir(parents=True, exist_ok=True)
    paths = speech(work)
    here = SITE / "tests" / "soundcode"
    p = subprocess.Popen(["node", str(here / "serve.mjs"), "--frames"] + (["--model", args.model] if args.model else []), cwd=here, stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, text=True)
    ready = json.loads(p.stdout.readline())
    frames = []
    for i, path in enumerate(paths):
        pcm = load(path)
        p.stdin.write(json.dumps({"id": i, "pcm": base64.b64encode(pcm.astype("<f4").tobytes()).decode()}) + "\n")
        p.stdin.flush()
        r = json.loads(p.stdout.readline())
        f = np.frombuffer(base64.b64decode(r["frames"]), "<f4").reshape(r["t"], r["d"])
        frames.append(f[loud(pcm, r["t"])])
    p.stdin.close()
    p.wait()
    allf = np.concatenate(frames).astype(np.float64)
    mean = allf.mean(axis=0)
    _, sv, vt = np.linalg.svd(allf - mean, full_matrices=False)
    floats = np.concatenate([mean, vt[:K].reshape(-1)]).astype("<f4").tobytes()
    (SITE / "soundcode.bin").write_bytes(floats)
    header = {"model": ready["model"], "dtype": ready["dtype"], "layer": "last", "d": int(allf.shape[1]), "k": K,
              "part_axes": PART_AXES, "segments": SEGMENTS, "loud_db": LOUD_DB, "sentences": len(paths), "frames": int(len(allf)),
              "languages": sorted(SENTENCES), "variance_kept": round(float((sv[:K] ** 2).sum() / (sv ** 2).sum()), 4),
              "sha256": hashlib.sha256(floats).hexdigest()}
    (SITE / "soundcode.json").write_text(json.dumps(header, indent=1) + "\n")
    print(json.dumps(header))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
