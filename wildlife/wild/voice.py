"""Funny syllable speech: a call is a word of one to four syllables, said in the speaker's voice.

The sound is made here, from nothing but the syllables and the voice, with NumPy alone, so the
headless world, the page's Python and the evidence files make the same samples:

- **Vowels** are a voice source at the speaker's pitch (its harmonics, each phase integrated from
  a pitch that glides) shaped by three vowel formants, scaled by the body (a bigger body has
  lower formants and a lower pitch).
- **Consonants** are made the ways mouths make them: stops (b d g p t k) a short closure and a
  burst of noise in the band of their place, voiced ones with the voice starting early; nasals
  (m n) a low hum; fricatives (s sh f) shaped noise; glides (l w y) a vowel that moves into the
  next; a click; a trill (the voice beaten at 26 times a second).
- **The accent** of a line is a number the young inherit with a little change: each syllable's
  pitch contour, a little vowel colour, the length of its consonants. Two animals of one line
  sound alike; of two lines, apart.

``ear(word, voice)`` gives what a word is to an ear: per syllable its consonant over ten
frequency bands, its vowel's quality over the bands and the speaker's pitch, computed from the
syllables, not from the samples. Nothing here gives a word a meaning.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

RATE = 22050
CONSONANTS = ("", "b", "d", "g", "p", "t", "k", "m", "n", "s", "sh", "f", "l", "w", "y", "!", "rr")
VOWELS = ("a", "e", "i", "o", "u")
SYLLABLES = len(CONSONANTS) * len(VOWELS)  # 85
# formants (Hz) and their widths for an adult-sized voice
FORMANTS = {"a": (800, 1200, 2600), "e": (480, 1900, 2600), "i": (300, 2300, 3100),
            "o": (500, 880, 2500), "u": (330, 760, 2350)}
WIDTHS = (90.0, 120.0, 180.0)
# a consonant's band (Hz): where its noise or burst lies
BANDS = {"b": (300, 1200), "p": (300, 1200), "d": (2500, 4500), "t": (2500, 5000),
         "g": (1300, 2600), "k": (1300, 3000), "s": (4500, 9000), "sh": (2000, 4200),
         "f": (1200, 7000), "!": (1500, 6000)}
EAR_BANDS = np.geomspace(150.0, 8000.0, 11)  # the edges of the ear's ten bands


@dataclass(frozen=True)
class Voice:
    """A speaker: ``pitch`` (Hz), ``scale`` (formants times this: below 1 a bigger, deeper body),
    ``speed`` (syllables a second), ``accent`` (0 to 1, its line's melody: near accents sound
    alike) and ``loud`` (how far it carries)."""

    pitch: float = 220.0
    scale: float = 1.0
    speed: float = 5.0
    accent: float = 0.5
    loud: float = 0.6

    @classmethod
    def of_body(cls, size: float, accent: float = 0.5, jaw: float = 0.3, legs: float = 1.0,
                agility: float = 1.0) -> Voice:
        """The voice a body has, from its body alone: size sets the pitch and the formants (big is
        deep), strength (jaw and size) how loud and far it carries, legs and agility how fast it
        speaks; the accent is its line's."""
        return cls(pitch=330.0 / size**0.8, scale=1.18 / size**0.35,
                   speed=5.5 * (0.7 + 0.3 * (legs + agility) / 2.0) / size**0.25,
                   accent=float(accent), loud=float(np.clip(0.35 + 0.5 * jaw * size, 0.2, 1.2)))


def syllable(index: int) -> tuple[str, str]:
    return CONSONANTS[int(index) // len(VOWELS)], VOWELS[int(index) % len(VOWELS)]


def spell(word) -> str:
    """A word as letters, for people: ``[16, 47]`` is "baso"."""
    return "".join(c + v for c, v in (syllable(i) for i in word))


def word_of(seed: int, rng: np.random.Generator | None = None) -> list[int]:
    """A random word of one to four syllables."""
    rng = rng or np.random.default_rng(seed)
    n = int(rng.choice([1, 2, 2, 3, 3, 4]))
    return [int(v) for v in rng.integers(0, SYLLABLES, n)]


def _accent(voice: Voice, k: int) -> dict:
    """The accent's colour of the k-th syllable of a word: its pitch contour (start and end, as
    shares of the pitch), a vowel shift, a consonant length; smooth in the accent, so two near
    accents speak alike."""
    a = 2.0 * np.pi * float(voice.accent)
    return {"start": 1.0 + 0.13 * np.sin(3.0 * a + 1.9 * k),
            "end": 1.0 + 0.13 * np.sin(5.0 * a + 2.7 * k + 1.3),
            "vowel": 1.0 + 0.05 * np.sin(7.0 * a + 1.1 * k + 0.4),
            "consonant": 1.0 + 0.2 * np.sin(2.0 * a + 2.3 * k + 2.1)}


def _noise_band(n: int, low: float, high: float, rng: np.random.Generator) -> np.ndarray:
    spectrum = np.fft.rfft(rng.standard_normal(max(n, 2)))
    freqs = np.fft.rfftfreq(max(n, 2), 1.0 / RATE)
    shape = np.exp(-0.5 * ((np.log(np.maximum(freqs, 1.0)) - np.log(np.sqrt(low * high)))
                           / (0.5 * np.log(high / low) + 1e-9)) ** 2)
    out = np.fft.irfft(spectrum * shape, n=max(n, 2))[:n]
    return out / (np.abs(out).max() + 1e-9)


def _voiced(pitch: np.ndarray, formants: tuple[float, ...], scale: float) -> np.ndarray:
    """A voice source at a gliding pitch, shaped by fixed formants (a short hum)."""
    n = len(pitch)
    tracks = np.stack([np.full(n, f) for f in formants])
    return _source(pitch, tracks, scale)


def _source(pitch: np.ndarray, tracks: np.ndarray, scale: float) -> np.ndarray:
    """A voice source at a gliding pitch, shaped by formants that move over time (``tracks``,
    three rows of Hz a sample): its harmonics, each phase integrated from the pitch, so the voice
    runs on without a break while the pitch and the formants glide. The formants' gains are
    read every 32 samples and held between (they move far slower than the wave)."""
    n = len(pitch)
    phase = 2.0 * np.pi * np.cumsum(pitch) / RATE
    top = int(min(28, 6000.0 / max(float(pitch.min()), 40.0)))
    grid = np.arange(0, n, 32)
    k = np.arange(1, top + 1)[:, None]
    freq = k * pitch[grid][None, :]  # (harmonics, grid)
    gain = np.zeros_like(freq)
    for f, w, a in zip(tracks[:, grid], WIDTHS, (1.0, 0.7, 0.35), strict=True):
        gain += a * np.exp(-0.5 * ((freq - f[None, :] * scale) / (w * scale)) ** 2)
    gain *= 1.0 / k
    gain[freq > 0.45 * RATE] = 0.0
    held = np.repeat(gain, 32, axis=1)[:, :n]  # each gain held for its 32 samples (1.5 ms)
    return (held * np.sin(k * phase[None, :])).sum(axis=0)


def _smooth(x: np.ndarray, seconds: float) -> np.ndarray:
    """A moving average over ``seconds`` (by running sums): targets that jump become glides."""
    width = max(1, int(seconds * RATE))
    half = width // 2
    padded = np.concatenate([np.full(half + 1, x[0]), x, np.full(width - half, x[-1])])
    sums = np.cumsum(padded)
    return (sums[width:width + len(x)] - sums[:len(x)]) / width


GLIDES = {"l": (380, 1300, 2800), "w": (300, 650, 2200), "y": (280, 2300, 3000)}
NASALS = {"m": (260, 1000, 2400), "n": (260, 1500, 2500)}
VOICELESS = ("p", "t", "k", "s", "sh", "f", "!")


def say(word, voice: Voice, seed: int = 0) -> np.ndarray:
    """The samples of ``word`` (syllable indices) in ``voice``, at ``RATE``, float32 in -1 to 1.

    The word is said in one breath: one voice source runs through it, its pitch and its formants
    gliding from each syllable's targets to the next (coarticulation over about 40 ms); the voice
    drops under a voiceless consonant and comes back into the vowel; bursts and hisses overlap
    the end of the vowel before them a little; one rise at the start of the word and one fall at
    its end."""
    rng = np.random.default_rng([int(seed), int(voice.accent * 1e6), 7])
    beat = 1.0 / voice.speed
    plan = []  # each syllable: its consonant, vowel, their lengths in samples
    for k, index in enumerate(word):
        cons, vow = syllable(index)
        acc = _accent(voice, k)
        nc = int(RATE * beat * 0.2 * acc["consonant"]) if cons not in ("", "rr") else int(RATE * 0.012)
        nv = int(RATE * beat * 0.72)
        plan.append((cons, vow, acc, nc, nv))
    total = sum(nc + nv for _, _, _, nc, nv in plan) + int(RATE * 0.06)
    pitch = np.zeros(total)
    tracks = np.zeros((3, total))
    level = np.zeros(total)  # the voice source's loudness
    noise = np.zeros(total)
    at = 0
    for i, (cons, vow, acc, nc, nv) in enumerate(plan):
        formants = np.array([f * acc["vowel"] for f in FORMANTS[vow]])
        p0, p1 = voice.pitch * acc["start"], voice.pitch * acc["end"]
        # the consonant: where the mouth is on its way into the vowel
        pitch[at:at + nc] = p0
        tracks[:, at:at + nc] = (np.array(GLIDES.get(cons) or NASALS.get(cons) or formants))[:, None]
        if cons in VOICELESS:
            level[at:at + nc] = 0.12
        elif cons in ("b", "d", "g"):
            level[at:at + nc] = 0.3
        elif cons in NASALS:
            level[at:at + nc] = 0.55
        else:
            level[at:at + nc] = 0.85
        if cons in BANDS:  # a burst or a hiss, reaching a little back into the vowel before
            lead = int(0.25 * nc) if i else 0
            span = nc + lead
            band = _noise_band(span, *BANDS[cons], rng)
            if cons in ("b", "d", "g", "p", "t", "k", "!"):
                shape = np.exp(-np.maximum(np.arange(span) - 0.4 * span, 0.0) / (0.006 * RATE))
                shape[: int(0.4 * span)] = 0.0  # the closure before the burst
                gain = 0.55 if cons in ("p", "t", "k") else 0.35 if cons != "!" else 0.6
            else:
                shape = np.minimum(1.0, np.arange(span) / (0.02 * RATE)) * np.minimum(
                    1.0, (span - np.arange(span)) / (0.02 * RATE))
                gain = 0.35 if cons != "f" else 0.18
            noise[at - lead:at + nc] += gain * band * shape
        at += nc
        # the vowel
        pitch[at:at + nv] = np.linspace(p0, p1, nv)
        tracks[:, at:at + nv] = formants[:, None]
        level[at:at + nv] = 1.0
        if cons == "rr":  # a trill: the voice beaten
            level[at:at + nv] *= 0.55 + 0.45 * np.sign(np.sin(2.0 * np.pi * 26.0 * np.arange(nv) / RATE))
        at += nv
    # the tail: the last vowel fading on its own pitch
    pitch[at:] = pitch[at - 1] if at else voice.pitch
    tracks[:, at:] = tracks[:, at - 1:at] if at else 500.0
    level[at:] = 0.0
    pitch = _smooth(pitch, 0.04) * (1.0 + 0.012 * np.sin(2.0 * np.pi * 5.5 * np.arange(total) / RATE))
    tracks = np.stack([_smooth(t, 0.045) for t in tracks])
    level = _smooth(level, 0.018)
    out = _source(pitch, tracks, voice.scale) * level + noise
    edge = np.minimum(1.0, np.arange(total) / (0.015 * RATE)) * np.minimum(
        1.0, (total - np.arange(total)) / (0.07 * RATE))  # one rise, one fall, for the word
    out *= edge
    out /= np.abs(out).max() + 1e-9
    return (0.8 * out).astype(np.float32)


PITCH_CELLS = np.geomspace(110.0, 520.0, 4)  # tuned cells for the speaker's pitch
FEATURES = 2 * (len(EAR_BANDS) - 1) + len(PITCH_CELLS)  # a syllable to an ear


def ear(word, voice: Voice, exact: bool = False) -> np.ndarray:
    """What a word is to an ear, from its syllables: per syllable three parts, each at unit
    length: the consonant's sound over the ear's bands (a burst, a hiss, a hum, a glide's start,
    silence for none), the vowel's formants over the bands as a listener hears vowel quality (in
    the frame of the speaker's own formant scale, as people hear the same vowel from a child and
    a giant), and the speaker's pitch on four tuned cells. Shape (syllables, ``FEATURES``). Level
    and direction are the world's to apply."""
    bands = len(EAR_BANDS) - 1
    out = np.zeros((len(word), FEATURES))
    mids = np.sqrt(EAR_BANDS[:-1] * EAR_BANDS[1:])
    width = 0.6 * np.log(EAR_BANDS[1] / EAR_BANDS[0])

    def bump(f, a):
        return a * np.exp(-0.5 * ((np.log(mids) - np.log(max(f, 1.0))) / width) ** 2)

    def unit(v):
        if exact:  # the length summed in order from 0.0, as the core sums it (one result anywhere)
            total = 0.0
            for x in np.asarray(v, dtype=np.float64).tolist():
                total += x * x
            return v / (np.sqrt(total) + 1e-9)
        return v / (np.linalg.norm(v) + 1e-9)

    for k, index in enumerate(word):
        cons, vow = syllable(index)
        acc = _accent(voice, k)
        c = np.zeros(bands)
        if cons in BANDS:
            low, high = BANDS[cons]
            c += bump(np.sqrt(low * high), 1.0) + (bump(250, 0.5) if cons in ("b", "d", "g") else 0.0)
            c += bump(high, 0.4) if cons in ("s", "sh", "f", "t", "!") else 0.0
        elif cons in ("m", "n"):
            c += bump(260, 1.0) + bump(1000 if cons == "m" else 1500, 0.35)
        elif cons in ("l", "w", "y"):
            for f, a in zip({"l": (380, 1300, 2800), "w": (300, 650, 2200), "y": (280, 2300, 3000)}[cons],
                            (1.0, 0.7, 0.35), strict=True):
                c += bump(f, a)
        elif cons == "rr":
            c += bump(700, 0.6) + bump(1300, 0.6)
        v = np.zeros(bands)
        for f, a in zip(FORMANTS[vow], (1.0, 0.7, 0.35), strict=True):
            v += bump(f * acc["vowel"], a)
        pitch = voice.pitch * 0.5 * (acc["start"] + acc["end"])
        p = np.exp(-0.5 * ((np.log(PITCH_CELLS) - np.log(pitch)) / 0.35) ** 2)
        out[k] = np.concatenate([unit(c) if c.any() else c, unit(v), unit(p)])
    return out


def wav_bytes(samples: np.ndarray) -> bytes:
    """Samples as a 16-bit mono WAV file."""
    import io
    import wave

    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)
    return buffer.getvalue()
