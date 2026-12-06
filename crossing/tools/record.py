"""Record the crossing demo: the map watches, then rides with the car through every scene.

1. **The map watches.** A map of the street with learned physics (``Map(physics=True)`` of
   cadence-net) watches ``WATCH`` scenes of people walking about an empty street through the
   two eyes of the car, parked, and learns from them how people move. It is saved as
   ``data/street-map.npz``: the file the page loads in the browser.
2. **The scenes.** The saved map rides with the car through each scene of ``drive.SCENES``,
   a moment at a time (``drive.Drive``): the eyes look, the map takes their report and imagines
   the next two seconds, the car's rule reads it. The scene ``without prediction`` rides with a
   map without physics, which holds a hidden child where it vanished.
3. **The check.** On ``CHECKS`` crossings drawn at random, read on every moment the child is
   hidden: how far the map's child is from the true child, with physics and without.

Writes ``data/<scene>.json`` (every moment of every scene, the drives the page's check compares
its own against) and ``evidence/record.json`` with the readings and the SHA-256 of every file it
wrote.

    PYTHONPATH=<cadence>/src python crossing/tools/record.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import time
from pathlib import Path
from typing import Any

import numpy as np

import cadence
import world as w
from cadence.space.map import Map

from drive import KIND, PHYSICS, SCENES, SETTINGS, START, Drive, meta, peak

ROOT = Path(__file__).resolve().parents[1]
WATCH = 60
CHECKS = 40
PARKED = -6.0  # where the car's front stands while its map watches


def watch(held: Map, rng: np.random.Generator, scenes: int) -> None:
    """The map watches people walk about an empty street through the eyes of the car, parked."""
    held.physics.learning = True
    for _ in range(scenes):
        path = w.wanderer(rng)
        held.reset()
        for t in range(len(path)):
            eyes = w.sense(PARKED, path[t], vehicles=())
            seen = [] if eyes.report is None else [(KIND, eyes.report)]
            held.moment(seen=seen, lit=lambda p: w.sees(PARKED, p, vehicles=()))
    held.physics.learning = False


def scene(name: str, held: Map, predicts: bool) -> dict[str, Any]:
    """One pass of the car through a scene, every moment of it."""
    drive = Drive(name, held, predicts)
    moments = []
    while (record := drive.step()) is not None:
        moments.append(record)
    return drive.summary(moments)


def readings(run: dict[str, Any]) -> dict[str, Any]:
    """A scene's readings: when the child was hidden, when the car began to brake, how near it
    came to the child's path, and the map's error while the child was hidden."""
    ms = run["moments"]
    seen = np.array([m["seen"] for m in ms])
    hidden = [m for m in ms if not m["seen"] and m["held"] is not None
              and m["child"][1] < w.LANE + 0.5]
    errors = [float(np.hypot(m["held"]["peak"][0] - m["child"][0],
                             m["held"]["peak"][1] - m["child"][1])) for m in hidden]
    brakes = [m["t"] for m in ms if m["accel"] < 0]
    in_lane = [m["t"] for m in ms if m["child"][1] > w.LANE and m["seen"]]
    stop = next((m for m in ms[1:] if m["speed"] < 0.05), None)
    return {
        "moments": len(ms),
        "first seen": next((m["t"] / w.HZ for m in ms if m["seen"]), None),
        "hidden moments": int((~seen).sum()),
        "child seen in the lane, s": in_lane[0] / w.HZ if in_lane else None,
        "car begins to brake, s": brakes[0] / w.HZ if brakes else None,
        "car stops at, m": round(stop["front"], 2) if stop else None,
        "lowest speed, km/h": round(min(m["speed"] for m in ms) * 3.6, 1),
        "contact": run["contact"],
        "map's error while hidden, mean m": round(float(np.mean(errors)), 3) if errors else None,
        "ms a moment, median": run["ms_a_moment"],
    }


def check(moving: Map, plain: Map, rng: np.random.Generator, scenes: int) -> dict[str, Any]:
    """Crossings drawn at random through the gap, the car at cruise: the map's error on every
    moment the child is hidden, with physics and without."""
    out: dict[str, list[float]] = {"map with physics": [], "map": []}
    done = 0
    while done < scenes:
        x = rng.uniform(26.4, 27.9)
        angle = np.radians(rng.uniform(-20, 20))
        speed = rng.uniform(1.0, 2.4)
        start = np.array([x - np.tan(angle) * 6.0, -5.6])
        path = w.walk(start, speed * np.array([np.sin(angle), np.cos(angle)]), 6 * w.HZ, stop_y=7.0)
        front0 = START + rng.uniform(0.0, 12.0)
        fronts = front0 + w.CRUISE * np.arange(len(path)) / w.HZ
        reports = [w.sense(f, p).report for f, p in zip(fronts, path, strict=True)]
        seen = np.array([r is not None for r in reports])
        if not seen[:w.HZ].all() or seen.all():
            continue
        done += 1
        for name, held in (("map with physics", moving), ("map", plain)):
            held.reset()
            gone = False
            for t, (f, p, r) in enumerate(zip(fronts, path, reports, strict=True)):
                held.moment(seen=[] if r is None else [(KIND, r)],
                            lit=lambda q, f=f: w.sees(f, q))
                gone = gone or r is None
                if r is None and gone:
                    place = peak(held)
                    if place is not None:
                        out[name].append(float(np.hypot(*(place - p))))
    return {name: {"hidden moments": len(e), "mean m": round(float(np.mean(e)), 3),
                   "median m": round(float(np.median(e)), 3),
                   "90% within m": round(float(np.quantile(e, 0.9)), 3)}
            for name, e in out.items()}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--watch", type=int, default=WATCH)
    parser.add_argument("--checks", type=int, default=CHECKS)
    parser.add_argument("--only", nargs="*", help="scenes by name")
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    parser.add_argument("--evidence", type=Path, default=ROOT / "evidence" / "record.json")
    args = parser.parse_args(argv)
    rng = np.random.default_rng(args.seed)
    watched = Map(w.PLANE, w.CELLS, physics=PHYSICS, **SETTINGS)
    plain = Map(w.PLANE, w.CELLS, **SETTINGS)
    began = time.monotonic()
    watch(watched, rng, args.watch)
    learned = {k: (round(v, 4) if isinstance(v, float) else v)
               for k, v in watched.physics.describe().items()}
    print("watched", args.watch, "scenes in", round(time.monotonic() - began, 1), "s:", learned,
          flush=True)
    args.data.mkdir(parents=True, exist_ok=True)
    # the watched map as a file, what it learned in it; every scene rides with the file
    watched.reset()
    saved = watched.save(args.data / "street-map.npz", card={"watched": args.watch, "seed": args.seed})
    moving = Map.load(saved)
    out: dict[str, Any] = {
        "cadence": cadence.__version__, "python": platform.python_version(),
        "machine": platform.machine(), "seed": args.seed, "watched": args.watch,
        "physics": learned, "scenes": {},
        "data": {"street-map.npz": hashlib.sha256(saved.read_bytes()).hexdigest()},
        "when": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    for name, predicts in SCENES:
        if args.only and name not in args.only:
            continue
        run = scene(name, moving if predicts else plain, predicts)
        slug = name.replace(" ", "-")
        written = json.dumps({**meta(), **run}, separators=(",", ":")).encode()
        (args.data / f"{slug}.json").write_bytes(written)
        out["data"][f"{slug}.json"] = hashlib.sha256(written).hexdigest()
        out["scenes"][name] = readings(run)
        print(name, json.dumps(out["scenes"][name]), flush=True)
    if args.checks:
        out["check"] = check(moving, plain, rng, args.checks)
        print("check", json.dumps(out["check"]), flush=True)
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
