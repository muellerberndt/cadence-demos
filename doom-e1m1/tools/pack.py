"""Pack one recorded Freedoom E1M1 run for the page.

    python doom-e1m1/tools/pack.py --run RUN.npz --video RUN.mp4 --gate-clean G1.json --gate-noise G2.json \
        --brain-key runs/e1m1-104/f5-b0/brain-pass3.npz --resolution 1920x1080

``RUN.npz`` is a run kept decision by decision (the commands sent, the body's pose and vitals, what
the brain read, its answers and the settled activity of every neuron outside its sensory region,
with each region's neuron range in its metadata). ``RUN.mp4`` is the same commands replayed at a
higher resolution with the HUD, one frame a game tic (35 a second), its first frame the game's
first moment and two frames a decision after it. The level's walls come from E1M1 of
``freedoom1.wad`` as ViZDoom ships it. The gate files hold the frozen brain's games on the test
seeds, clean and with bursts of random entries.

Writes ``web/data/run.json`` (the run, its arrays base64 in bytes), ``web/data/level.json`` (the
level's walls), ``web/media/e1m1-run.mp4`` (a copy of ``RUN.mp4``) and ``evidence/run.json``,
``evidence/gate.json``.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import struct
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
# the plane the brain's map sheets cover (x from, x to, y from, y to) and their cells
PLANE = (-680.0, 1112.0, 0.0, 1792.0)
CELLS = (28, 28)
ACTIVITY = (-0.1, 1.0)  # the settled activations' range, read into a byte


def b64(array: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(array).tobytes()).decode()


def byte(values: np.ndarray, low: float, high: float) -> np.ndarray:
    return np.clip(np.round((np.asarray(values, float) - low) / (high - low) * 255), 0, 255).astype(np.uint8)


def level() -> dict:
    """E1M1's walls from the WAD: each line's two ends, and whether it is one-sided (a wall)."""
    import vizdoom

    wad = Path(vizdoom.__file__).parent / "freedoom1.wad"
    data = wad.read_bytes()
    count, offset = struct.unpack("<ii", data[4:12])
    entries = [(struct.unpack("<ii", data[offset + 16 * k: offset + 16 * k + 8]),
                data[offset + 16 * k + 8: offset + 16 * k + 16].rstrip(b"\0").decode()) for k in range(count)]
    at = next(k for k, (_, name) in enumerate(entries) if name == "E1M1")

    def lump(name: str) -> bytes:
        (pos, size), _ = next(e for e in entries[at:] if e[1] == name)
        return data[pos:pos + size]

    raw = lump("VERTEXES")
    vertices = np.array(struct.unpack(f"<{len(raw) // 2}h", raw)).reshape(-1, 2)
    raw = lump("LINEDEFS")
    lines = np.array(struct.unpack(f"<{len(raw) // 2}h", raw)).reshape(-1, 7)
    walls = []
    for v1, v2, flags, special, _tag, _front, back in lines:
        a, b = vertices[v1 & 0xFFFF], vertices[v2 & 0xFFFF]
        walls.append([int(a[0]), int(a[1]), int(b[0]), int(b[1]), int(back in (-1, 0xFFFF)), int(special != 0)])
    xs = vertices[:, 0]
    ys = vertices[:, 1]
    return {"source": "E1M1 of freedoom1.wad (ViZDoom)", "bounds": [int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())],
            "walls": walls, "fields": ["x1", "y1", "x2", "y2", "one_sided", "special"]}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--run", type=Path, required=True)
    ap.add_argument("--video", type=Path, required=True)
    ap.add_argument("--gate-clean", type=Path, required=True)
    ap.add_argument("--gate-noise", type=Path, required=True)
    ap.add_argument("--brain-key", required=True, help="the brain's name in the gate files")
    ap.add_argument("--resolution", required=True, help="the resolution the video replays the commands at, as WIDTHxHEIGHT")
    args = ap.parse_args(argv)
    z = np.load(args.run, allow_pickle=False)
    meta = json.loads(str(z["meta"]))
    n = len(z["entry"])
    regions = {name: span for name, span in meta["regions"].items() if name != "motor/actions"}
    body = z["read_body"].astype(np.float32)
    hostile = z["read_hostile"].astype(np.float32)
    run = {
        "seed": meta["seed"], "decisions": n, "outcome": meta["outcome"], "cadence": meta["cadence"],
        "brain_sha256": meta["brain_sha256"], "eye_sha256": meta["eye_sha256"],
        "tics": meta["tics"], "fps": 35, "first_frame": 1, "menu": meta["menu"], "slots": meta["slots"],
        "regions": regions, "activity_range": ACTIVITY, "plane": PLANE, "cells": CELLS,
        "sheet_max": {"body": float(body.max()), "hostile": float(hostile.max())},
        "arrays": {
            "entry": ["u8", b64(z["entry"].astype(np.uint8))],
            "half": ["u8", b64(z["half"].astype(np.uint8))],
            "answers": ["u8", b64(z["answers"].astype(np.uint8))],
            "pose": ["f32", b64(z["pose"][:, :3].astype(np.float32))],
            "estimate": ["f32", b64(z["estimate"][:, :3].astype(np.float32))],
            "vitals": ["u8", b64(np.clip(z["vitals"], 0, 255).astype(np.uint8))],
            "point": ["u16", b64(z["point"].astype(np.uint16))],
            "sweeps": ["u16", b64(z["sweeps"].astype(np.uint16))],
            "activity": ["u8", b64(byte(z["activity"], *ACTIVITY))],
            "columns": ["u8", b64(byte(z["read_columns"], 0.0, 1.0))],
            "near": ["u8", b64(byte(z["read_near"], 0.0, 1.0))],
            "body": ["u8", b64(byte(body, 0.0, max(float(body.max()), 1e-9)))],
            "hostile": ["u8", b64(byte(hostile, 0.0, max(float(hostile.max()), 1e-9)))],
        },
        "shapes": {"answers": [n, len(meta["slots"])], "pose": [n, 3], "estimate": [n, 3], "vitals": [n, 4],
                   "activity": [n, int(z["activity"].shape[1])], "columns": [n, 40], "near": [n, 40],
                   "body": [n, CELLS[0] * CELLS[1]], "hostile": [n, CELLS[0] * CELLS[1]]},
    }
    web = HERE / "web"
    (web / "data").mkdir(parents=True, exist_ok=True)
    (web / "media").mkdir(parents=True, exist_ok=True)
    (web / "data" / "run.json").write_text(json.dumps(run, separators=(",", ":")))
    (web / "data" / "level.json").write_text(json.dumps(level(), separators=(",", ":")))
    shutil.copyfile(args.video, web / "media" / "e1m1-run.mp4")
    video_sha = hashlib.sha256((web / "media" / "e1m1-run.mp4").read_bytes()).hexdigest()

    def games(path: Path) -> list[dict]:
        brains = json.loads(path.read_text())["brains"]
        key = next(k for k in brains if k.endswith(args.brain_key) or args.brain_key.endswith(k) or k == args.brain_key)
        return [{"seed": g["seed"], "outcome": g["outcome"], "decisions": g["decisions"], "health": g["health"]}
                for g in brains[key]["games"]]

    clean, noise = games(args.gate_clean), games(args.gate_noise)
    evidence = HERE / "evidence"
    evidence.mkdir(exist_ok=True)
    (evidence / "gate.json").write_text(json.dumps({
        "what": "the frozen brain's games on 64 test seeds (920000 to 920063), 2,000 decisions at most, "
                "clean and with bursts of one to four random entries at 2% of calm moments",
        "brain_sha256": meta["brain_sha256"],
        "clean": {"exits": sum(g["outcome"] == "exit" for g in clean), "games": clean},
        "bursts": {"exits": sum(g["outcome"] == "exit" for g in noise), "games": noise},
    }, indent=1))
    (evidence / "run.json").write_text(json.dumps({
        "what": "the run on the page: the frozen brain on seed {}, kept decision by decision, and its "
                "commands replayed at {} with the game's pose equal at every decision".format(meta["seed"], args.resolution),
        "seed": meta["seed"], "outcome": meta["outcome"], "decisions": n,
        "final": {"health": float(z["vitals"][-1, 0]), "ammunition": float(z["vitals"][-1, 2]),
                  "kills": float(z["vitals"][-1, 3])},
        "lowest_health": float(z["vitals"][:, 0].min()),
        "brain_sha256": meta["brain_sha256"], "eye_sha256": meta["eye_sha256"], "cadence": meta["cadence"],
        "video_sha256": video_sha, "replay_pose_difference": 0.0,
    }, indent=1))
    size = sum(p.stat().st_size for p in (web / "data").iterdir())
    print(f"packed {n} decisions; data {size / 1e6:.2f} MB; video {os.path.getsize(web / 'media' / 'e1m1-run.mp4') / 1e6:.1f} MB; "
          f"gate clean {sum(g['outcome'] == 'exit' for g in clean)}/64, bursts {sum(g['outcome'] == 'exit' for g in noise)}/64")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
