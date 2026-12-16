"""A short visit with Parrot 1.0: its brain and host in CPython, laid out as the page's worker lays out pack-v1/, stepped on the page's
clock with what the page would send them: the sound, the thing held up, and each phrase's sound code.

    python parrot/site/tests/live_visit_check.py [--pack pack-v1]        (numpy alone; every file is checked against the manifest first)

The sounds are spoken by a voice its school never used (fixtures/visit.npz: Kokoro-82M, the voice am_liam, Apache 2.0, with the codes the page's ear makes of
them; soundcode.js). Checked: a quiet room brings no word; asked the colour and the name of things it was schooled on it answers; asked
"is this ...?" it says yes and no; a pistachio raises its dopamine and pays the memory its answer came with; a word it never heard, told
once, answers for that thing; and the whole brain is handed to the page, every neuron and every synapse.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import shutil
import sys
import tempfile
import warnings
import zipfile
from pathlib import Path

import numpy as np

SITE = Path(__file__).resolve().parents[1]
warnings.simplefilter("ignore")


def unpack(pack: Path, root: Path) -> dict:
    """The pack as the worker lays it out in ``root``, every file checked against the manifest's SHA-256."""
    m = json.loads((pack / "manifest.json").read_text())
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    files = {m["wheel"]: m["wheel_sha256"], **m["kernel"], **m["files"], **m["host_files"]["live"],
             **{f"py/{m['package']}/{k}": v for k, v in m["sources_sha256"].items()}}
    for name, want in files.items():
        assert sha(pack / name) == want, f"{name} is not the file the manifest names"
    with zipfile.ZipFile(pack / m["wheel"]) as z:
        z.extractall(root)
    shutil.copytree(pack / "py" / m["package"], root / m["package"])
    (root / "brain").mkdir()
    for name in m["files"]:
        shutil.copy2(pack / name, root / "brain" / name)
    print(f"{len(files)} files are the manifest's; cadence {m['cadence']}")
    return m


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--pack", default="pack-v1")
    args = ap.parse_args()
    pack, root = SITE / args.pack, Path(tempfile.mkdtemp(prefix="parrot-visit-"))
    m = unpack(pack, root)
    sys.path.insert(0, str(root))
    from cadence.speech.frontend import log_mel
    host = importlib.import_module(m["hosts"]["live"]).Host({**m["config"], "school": str(pack / "live"), "files": str(root / "brain")})
    names = {int(k): v.split("/") for k, v in json.loads((pack / "live" / "school.json").read_text())["names"].items()}
    z = np.load(SITE / "tests" / "fixtures" / "visit.npz")
    sound = {k[4:]: {w: z[f"{w}:{k[4:]}"] for w in ("pcm", "code", "frames", "levels")} for k in z.files if k.startswith("pcm:")}
    rng, clock = np.random.default_rng(0), {"t": 0.0, "own": -1e9, "look": 0}
    seen: dict = {"held": None}

    def live(name: str | None, seconds: float, pistachio: bool = False) -> list[dict]:
        """``seconds`` of the page's clock, a step every tenth, with the named sound at their start."""
        n = int(seconds * 10)
        y = np.zeros(n * 1600)
        if name:
            x = sound[name]["pcm"].astype(np.float64) / 32768
            y[: len(x)] = x
        y += 0.002 * rng.standard_normal(len(y))
        mel, out, due = log_mel(np.concatenate([y, np.zeros(240)])).astype(np.float32), [], []
        for k in range(n):
            clock["t"] += 100.0
            arrays = {"mel": mel[k * 10:(k + 1) * 10].reshape(-1), "pcm": y[k * 1600:(k + 1) * 1600].astype(np.float32)}
            ready = [i for at, i in due if at <= clock["t"]]
            due = [(at, i) for at, i in due if at > clock["t"]]
            for i in ready:
                arrays.update({f"code_{i}": sound[name]["code"], f"frames_{i}": sound[name]["frames"].reshape(-1).astype(np.float32),
                               f"levels_{i}": sound[name]["levels"]})
            r = host.step({"t": clock["t"], "held": seen["held"], "face": {"present": True, "bearing": 0.05}, "coder": True, "question": False,
                           "coded": ready, "own_voice": clock["t"] - 100 < clock["own"], "pistachio": pistachio and k == 0}, arrays)
            due += [(clock["t"] + 200.0, i) for i in r.get("listen") or []]
            if r.get("said"):
                clock["own"] = clock["t"] + 700
            out.append(r)
        return out

    def show(thing: str) -> None:
        clock["look"] += 1
        v = z[f"thing:{thing}"].astype(float)  # (hue, saturation, lightness, six shape readings, four surface readings, width, then its eye code)
        seen["held"] = {"hue": v[0], "saturation": v[1], "lightness": v[2], "shape": v[3:9].tolist(), "surface": v[9:13].tolist(), "width": v[13],
                        "bearing": -0.1, "distance": 0.5, "look": clock["look"], "form": v[14:].tolist(), "form_at": clock["look"]}
        live(None, 0.6)

    def asked(thing: str, question: str) -> tuple[int | None, list[str]]:
        show(thing)
        said = next((r["said"]["slot"] for r in live(question, len(sound[question]["pcm"]) / 16000 + 2.2) if r.get("said")), None)
        return said, names.get(said, [f"#{said}"])

    whole = host.handle({"command": "whole"})
    assert len(host.buffers["whole_pre"]) == len(host.buffers["whole_w"]) == whole["synapses"] and sum(x["count"] for x in whole["zones"]) == whole["neurons"]
    print(f"the whole brain handed over: {whole['neurons']:,} neurons in {len(whole['zones'])} zones, {whole['synapses']:,} synapses")
    quiet = [r for r in live(None, 5.0) if r.get("said")]
    assert not quiet, "it spoke in a quiet room with nothing in view"
    right = []
    for thing, question, want in json.loads(str(z["asks"])):
        slot, words = asked(thing, question)
        right.append(want in words)
        print(f"{thing}, {question}: {'/'.join(words)}{'' if want in words else f' (wanted {want})'}")
        if want in words and len(right) == 1:
            before = float(np.asarray(host.brain.bound.paid).sum())
            burst = next(r["dopamine"] for r in live(None, 1.0, pistachio=True) if "dopamine" in r)
            paid = float(np.asarray(host.brain.bound.paid).sum())
            assert burst > 0 and paid > before, "the pistachio reached neither its dopamine nor its memory"
            print(f"a pistachio: dopamine {burst:+.2f}, its memories' pay {before:.0f} to {paid:.0f}")
        live(None, 1.0)
    assert np.mean(right) >= 0.8, "it gets what its school taught wrong"
    thing, question, word = json.loads(str(z["lesson"]))
    first, words = asked(thing, question)
    told = [r["said"]["slot"] for r in live(word, len(sound[word]["pcm"]) / 16000 + 2.2) if r.get("said")]
    live(None, 1.0)
    again, _ = asked(thing, question)
    print(f"{thing}, {question}: first {'/'.join(words)}; told {word} once, it says it back as phrase {told}; asked again: phrase {again}")
    assert told and again == told[0] and first != again, "a word told once did not answer"
    shutil.rmtree(root)
    print("The visit is as it should be.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
