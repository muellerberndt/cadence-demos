"""The live parrot's host in CPython, laid out as the page's worker lays out pack-live/: the hearing
layer and the live host imported from the pack's own sources, its brain and files from the pack.

    python tests/live_host_check.py [--pack pack-live]

It runs the page's clock (a step every 100 ms, with the log-mel frames and samples of what the
microphone would hear) through a short visit: a quiet room, a face, a thing held up, a recorded
question ("what is this?") heard by the ear, a phrase of the visitor's own (a recorded question
played backwards, a sound the starting memory does not know), the parrot's reply, a pistachio, and
no one in front of it until it rests. Each check prints what the host returned.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import tempfile
import time
import wave
import zipfile
from pathlib import Path

import numpy as np

SITE = Path(__file__).resolve().parents[1]


def clip(name: str) -> np.ndarray:
    with wave.open(str(SITE / "voice" / "questions" / f"{name}.wav")) as w:
        rate, n = w.getframerate(), w.getnframes()
        x = np.frombuffer(w.readframes(n), np.int16).astype(np.float64) / 32768
    if rate != 16000:
        x = np.interp(np.arange(int(len(x) * 16000 / rate)) * rate / 16000, np.arange(len(x)), x)
    return x


def binding_visit(hear, said, kept, face: dict, held: dict) -> int:
    """The binding school's lesson, on two things: for each, the colour question with the thing in
    view and the visitor's answer right after it (a phrase of its own, kept whole), and a pistachio
    for the parrot's echo; then the question again about each, in turn. A parrot that binds says
    each thing's own answer; one that repeats the last phrase it heard says the same for both."""
    q = clip("what_colour_is_this")
    other = {**held, "look": 2, "hue": 0.62, "saturation": .7, "lightness": .45, "shape": [.2, .8, .3, .1, .6, .2],
             "bearing": -0.1}  # a blue cup
    things = {"apple": (held, clip("is_this_white")), "cup": (other, clip("is_this_red")[::-1].copy())}
    answer = {}
    for name, (thing, a) in things.items():
        rs = hear(q, len(q) / 16000 + 0.4, {"face": face, "held": thing})
        kq = [f[0] for _, f, _ in kept(rs)]
        rs = hear(a, len(a) / 16000 + 1.5, {"face": face, "held": thing})
        ka = [f[0] for _, f, _ in kept(rs)]
        print(f"{name}: question kept {kq}, answer kept {ka}; said {said(rs)}")
        assert len(ka) == 1, "the ear did not keep the answer as one phrase"
        answer[name] = ka[0]
        echo = next((r["said"] for r in rs if r.get("said")), None)
        if echo is not None and echo["said"] == ka[0]:
            hear(None, 3.5, {"face": face, "held": thing, "pistachio_moment": echo["moment"]})
        hear(None, 4.0, {"face": face, "held": None})
    assert answer["apple"] != answer["cup"], "the two answers were kept as one sound"
    correct = 0
    for k in range(2):
        for name, (thing, _) in things.items():
            rs = hear(q, len(q) / 16000 + 2.0, {"face": face, "held": thing})
            first = next((r["said"]["said"] for r in rs if r.get("said")), None)
            correct += first == answer[name]
            print(f"asked about the {name} ({k + 1}): said {said(rs)}; its answer {answer[name]}")
            hear(None, 4.0, {"face": face, "held": None})
    return correct


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--pack", default=str(SITE / "pack-live"))
    ap.add_argument("--cadence-source", type=Path, help="run with a Cadence source checkout for compatibility testing")
    ap.add_argument("--require-binding", action="store_true", help="require four correct first replies in the two-object assay")
    args = ap.parse_args()
    pack = Path(args.pack)
    manifest = json.loads((pack / "manifest.json").read_text())
    needed = {**manifest["files"], **manifest["host_files"]["live"],
              manifest["wheel"]: manifest["wheel_sha256"],
              **{f"py/{manifest['package']}/{name}": sha for name, sha in manifest["sources_sha256"].items()}}
    for name, sha in needed.items():
        assert hashlib.sha256((pack / name).read_bytes()).hexdigest() == sha, f"pack digest differs for {name}"
    temp = tempfile.TemporaryDirectory(prefix="live-host-")
    root = Path(temp.name)
    if args.cadence_source is None:
        with zipfile.ZipFile(pack / manifest["wheel"]) as wheel:
            wheel.extractall(root)
    shutil.copytree(pack / "py" / manifest["package"], root / manifest["package"])
    (root / "brain").mkdir()
    for name in manifest["files"]:
        shutil.copy2(pack / name, root / "brain" / name)
    (root / "live").mkdir()
    for name in manifest["host_files"]["live"]:
        shutil.copy2(pack / name, root / "live" / Path(name).name)
    sys.path.insert(0, str(root))
    if args.cadence_source is not None:
        source = args.cadence_source / "src"
        if not (source / "cadence").is_dir():
            raise SystemExit(f"Cadence package source missing under {source}")
        sys.path.insert(0, str(source.resolve()))
    import importlib

    from cadence.speech.frontend import log_mel

    Host = importlib.import_module(manifest["hosts"]["live"]).Host
    t0 = time.perf_counter()
    host = Host({**manifest.get("config", {}), "files": str(root / "brain"), "host_files": str(root / "live")})
    d = host.describe()
    print(f"loaded in {time.perf_counter() - t0:.1f} s: {d['synapses']:,} synapses, voice of {len(d['voice'])}, "
          f"{len(d['renderings'])} renderings")
    rng = np.random.default_rng(5)
    room = lambda n: 2e-4 * rng.standard_normal(n)  # noqa: E731 (a quiet room)
    clock = {"t": 0.0}
    face = {"present": True, "bearing": 0.05}
    apple = {"shape": [.9, .1, 0, .3, .1, .5], "width": .08, "hue": 0.05, "saturation": .85, "lightness": .5,
             "surface": [.6, .2, .1, .75], "bearing": 0.12, "distance": .55, "look": 1, "percept_at": 1.0}

    def hear(x: np.ndarray | None, seconds: float, meta: dict) -> list[dict]:
        """The page's steps over `seconds`: `x` (16 kHz) from the start, then the room."""
        n = int(seconds * 10)
        total = np.concatenate([x if x is not None else np.zeros(0), room(max(0, n * 1600 - (0 if x is None else len(x))))])
        total = total[: n * 1600] + room(n * 1600)
        frames = log_mel(total).astype(np.float32)
        out = []
        for k in range(n):
            clock["t"] += 100.0
            mel = frames[k * 10:(k + 1) * 10].reshape(-1)
            pcm = total[k * 1600:(k + 1) * 1600].astype(np.float32)
            s = time.perf_counter()
            r = host.step({**meta, "t": clock["t"]}, {"mel": mel, "pcm": pcm})
            r["_ms"] = (time.perf_counter() - s) * 1000
            out.append(r)
            meta = {k2: v for k2, v in meta.items() if k2 != "pistachio_moment"}
        return out

    def said(rs: list[dict]) -> list[str]:
        return [f"{r['said']['said']} ({r['said']['kind']}{', audio' if r['buffers'] else ''})" for r in rs if r.get("said")]

    def kept(rs: list[dict]) -> list:
        return [(k["word"], k["forms"], k["known"]) for r in rs for k in r.get("kept") or []]

    rs = hear(None, 2.0, {"face": {"present": False}, "held": None})
    print(f"quiet room, no one: {sum(len(r['replies']) for r in rs)} moments in 2 s; said {said(rs)}; "
          f"step {np.median([r['_ms'] for r in rs]):.1f} ms median, {max(r['_ms'] for r in rs):.0f} ms most")
    rs = hear(None, 1.5, {"face": face, "held": apple})
    print(f"a face and an apple held up: head bearings {[round(r['head'], 2) for r in rs if r['head'] is not None]}; said {said(rs)}")
    is_binding = d.get("school") == "binding"
    if args.require_binding and not is_binding:
        raise SystemExit("--require-binding needs a binding checkpoint")
    if is_binding:
        correct = binding_visit(hear, said, kept, face, apple)
        print(f"two-object binding: {correct}/4 correct first replies")
        if args.require_binding and correct != 4:
            return 1
    else:
        rs = hear(clip("what_is_this"), 4.0, {"face": face, "held": apple})
        print(f"'what is this?' heard: kept {kept(rs)}; said {said(rs)}")
        assert any(f == ["what", "is", "this"] for _, f, _ in kept(rs)), "the ear did not take the recorded question"
    phrase = clip("where_is_the_block")[::-1].copy()
    rs = hear(phrase, 4.0, {"face": face, "held": apple})
    k = kept(rs)
    print(f"a phrase of the visitor's own: kept {k}; said {said(rs)}")
    if not is_binding:
        assert len(k) == 1 and k[0][1][0].startswith("~"), "the ear did not keep the new phrase"
        echo = next((r["said"] for r in rs if r.get("said") and r["said"]["said"] == k[0][1][0]), None)
        assert echo is not None, "the new phrase was not echoed"
        target = echo["moment"]
        assert rs[-1]["waiting_moment"] == target, "the visible echo does not own the pending reward"
        clock["t"] += d["pay_ms"]
        presentation = {"presented_moment": target, "presented_at": clock["t"]}
        for sent, expected in ((target - 1, None), (target, target), (target, None)):
            paid = hear(None, .1, {"face": face, "held": apple, "pistachio_moment": sent, **presentation})[0]
            assert paid["paid_moment"] == expected, f"reward for moment {sent}: {paid['paid_moment']}"
        print(f"pistachio credited once to reply {target}")
    mem = host.memory()
    print("memory, last slots:", json.dumps(mem["slots"][-4:])[:600])
    rs = hear(None, 33.0, {"face": {"present": False}, "held": None})
    rest = [r["rest"] for r in rs if r.get("rest")]
    print(f"no one for 33 s: rested {len(rest)} time(s): {rest[:1]}")
    assert len(rest) == 1, "the rest should run once while the visitor is away"
    ms = [m["ms"] for x in rs for m in x["replies"]] or [0.0]
    print(f"a brain moment: {np.median(ms):.0f} ms median, {max(ms):.0f} ms most (CPython)")
    act = host.activity()
    print("activity regions:", {k2: len(v) for k2, v in act.items()})
    temp.cleanup()
    print("ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
