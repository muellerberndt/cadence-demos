"""Record the crossing demo's scenes: the street, the car's two eyes, its brain's map of the
street, what the map predicts and what the car does.

1. **The map watches.** A map of the street with learned physics (``Map(physics=True)`` of
   cadence-net) watches ``WATCH`` scenes of people walking about an empty street through the
   two eyes of the car, parked, and learns from them how people move.
2. **The scenes.** The map, its lessons over, rides with the car through each scene of
   ``SCENES``. Every moment the eyes report where they see the child; the map holds the child,
   seen or hidden, and imagines where it will be in 0.5, 1, 1.5 and 2 seconds
   (``Map.forecast``). The scene ``without prediction`` rides with a map without physics, which
   holds a hidden child where it vanished.
3. **The car** drives at 30 km/h. Where the map's child, now or in an imagined future, stands in
   the stretch of lane the car will cover soon, it brakes to stop short of the child and waits
   (``drive``): a rule written for the demo, which reads the map.
4. **The check.** On ``CHECKS`` crossings drawn at random, read on every moment the child is
   hidden: how far the map's child is from the true child, with physics and without.

Writes ``web/data/<scene>.json`` for the page and ``evidence/record.json`` with the readings and
the SHA-256 of every data file it wrote.

    python crossing/tools/record.py
"""

from __future__ import annotations

import argparse
import base64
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

ROOT = Path(__file__).resolve().parents[1]
WATCH = 60
CHECKS = 40
HORIZONS = (5, 10, 15, 20)  # moments ahead the map imagines
KIND = 0  # the child's kind on the map
SETTINGS: dict[str, Any] = {"units": 4, "reach": 0.6, "step": 0.6, "stride": 2.0, "margin": 0.2}
PHYSICS: dict[str, Any] = {"noise": 0.2}  # the eyes' error on a place, an axis
MOMENTS = 9 * w.HZ
CONTACT_SHARE = 0.1  # the share of the map's child in the car's way that counts
MARGIN = 0.4  # metres around the car's own place the rule keeps clear
HARDEST = 8.0  # m/s2, the car's hardest braking
CALM = 3.0  # m/s2, the least braking once the rule brakes
SPEEDUP = 1.5  # m/s2
REACH = 6.0  # metres past its calm stopping distance the car keeps watch over
STOP_SHORT = 1.5  # metres short of the child the car means to stop


def child_path(scene: str) -> np.ndarray:
    """The child's true path in a scene."""
    start = np.array([24.8, -5.6])
    heading = np.array([0.27, 1.0]) / np.hypot(0.27, 1.0)
    speed = 1.9
    if scene == "stops at the kerb":
        return w.walk(start, heading * speed, MOMENTS, stop_y=0.9)
    if scene == "walks along":
        return w.walk(np.array([11.0, -3.2]), np.array([1.4, 0.0]), MOMENTS)
    return w.walk(start, heading * speed, MOMENTS, stop_y=7.0)


START = -11.0  # where the car's front begins


def cells_of(held: Map, kind: int = KIND) -> tuple[np.ndarray, np.ndarray]:
    """The map's activity of the child's kind: the indices of its active cells (x * cells y +
    y) and their activity."""
    sheet = held.sheet(kind).reshape(-1)
    on = np.flatnonzero(sheet > 1e-3)
    return on, sheet[on]


def peak(held: Map) -> np.ndarray | None:
    """Where the map holds the child most strongly: the middle of its cells at half its
    strongest activity or more."""
    on, act = cells_of(held)
    if not len(on):
        return None
    strong = act >= 0.5 * act.max()
    return np.asarray((CENTRES[on][strong] * act[strong, None]).sum(0) / act[strong].sum())


def centres() -> np.ndarray:
    nx, ny = w.CELLS
    x0, x1, y0, y1 = w.PLANE
    xs = x0 + (np.arange(nx) + 0.5) * (x1 - x0) / nx
    ys = y0 + (np.arange(ny) + 0.5) * (y1 - y0) / ny
    return np.stack(np.meshgrid(xs, ys, indexing="ij"), axis=-1).reshape(-1, 2)


CENTRES = centres()


def inside(points: np.ndarray, box: tuple[float, float, float, float]) -> np.ndarray:
    return ((points[:, 0] >= box[0]) & (points[:, 0] <= box[1])
            & (points[:, 1] >= box[2]) & (points[:, 1] <= box[3]))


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


def imagine(held: Map, predicts: bool) -> list[Map]:
    """The map at each horizon: its forecasts with physics; without, the map as it holds the
    child now, for every horizon."""
    if not predicts:
        return [held] * len(HORIZONS)
    out, ahead, done = [], held, 0
    for h in HORIZONS:
        ahead = ahead.forecast(h - done)
        done = h
        out.append(ahead)
    return out


def corridor(front: float, speed: float) -> tuple[float, float, float, float]:
    """The part of the lane the car will cover soon: from its front to where it would stop
    braking calmly, and some way past, as wide as the car with its margin."""
    reach = speed * speed / (2 * CALM) + REACH
    return (front, front + reach,
            w.CAR_Y - w.CAR_WIDTH / 2 - MARGIN, w.CAR_Y + w.CAR_WIDTH / 2 + MARGIN)


def drive(speed: float, front: float, futures: list[Map]) -> tuple[float, dict[str, Any]]:
    """The car's rule: where the map's child, now or at a horizon, stands in the lane the car
    will cover soon, brake to stop short of it and wait; otherwise speed up to cruise. Returns the
    acceleration and what the rule read."""
    box = corridor(front, speed)
    first = None
    read = []
    for h, ahead in zip(HORIZONS, futures, strict=True):
        on, act = cells_of(ahead)
        total = float(act.sum())
        within = inside(CENTRES[on], box) if len(on) else np.zeros(0, bool)
        share = float(act[within].sum() / total) if total > 0 else 0.0
        read.append(share)
        if share >= CONTACT_SHARE:
            near = float(CENTRES[on][within][:, 0].min())
            if first is None or near < first[1]:
                first = (h, near)
    if first is None:
        return min(SPEEDUP, (w.CRUISE - speed) * w.HZ), {"shares": read, "contact": None}
    room = first[1] - w.CHILD_RADIUS - front - STOP_SHORT
    need = speed * speed / (2 * room) if room > 0.05 else HARDEST
    accel = -min(HARDEST, max(CALM, need)) if speed > 0 else 0.0
    return accel, {"shares": read, "contact": first[0] / w.HZ}


def pack(values: np.ndarray, scale: float = 255.0) -> str:
    return base64.b64encode(np.clip(np.round(values * scale), 0, 255).astype(np.uint8).tobytes()
                            ).decode()


def strip(look: tuple[np.ndarray, np.ndarray, np.ndarray]) -> dict[str, str]:
    """An eye's strip for the page: what each cell sees and how near."""
    share, what, depth = look
    return {"what": base64.b64encode(what.astype(np.uint8).tobytes()).decode(),
            "near": pack(1.0 - depth / w.SIGHT)}


def scene(name: str, held: Map, predicts: bool, rng: np.random.Generator) -> dict[str, Any]:
    """One pass of the car through a scene, moment by moment."""
    child = child_path(name)
    held.reset()
    front, speed = START, w.CRUISE
    moments: list[dict[str, Any]] = []
    contact = None
    spent: list[float] = []
    for t in range(MOMENTS):
        truth = child[t]
        eyes = w.sense(front, truth)
        began = time.perf_counter()
        seen = [] if eyes.report is None else [(KIND, eyes.report)]
        held.moment(seen=seen, lit=lambda p, f=front: w.sees(f, p))
        futures = imagine(held, predicts)
        spent.append(time.perf_counter() - began)
        accel, read = drive(speed, front, futures)
        things = [x for x in held.things() if x["kind"] == KIND]
        thing = max(things, key=lambda x: len(x["cells"])) if things else None
        strongest = peak(held)
        if strongest is None:  # the map holds the child too faintly for a cell to show it
            thing = None
        on, act = cells_of(held)
        top = float(act.max()) if len(act) else 1.0
        record: dict[str, Any] = {
            "t": t, "front": round(front, 3), "speed": round(speed, 3),
            "child": [round(float(v), 3) for v in truth],
            "seen": eyes.report is not None,
            "report": None if eyes.report is None else [round(float(v), 3) for v in eyes.report],
            "eyes": {"left": strip(eyes.left), "right": strip(eyes.right)},
            "held": None if thing is None else {
                "place": [round(float(v), 3) for v in thing["place"]], "state": thing["state"],
                "peak": [round(float(v), 3) for v in strongest]},
            "map": {"cells": on.tolist(), "level": pack(act / max(top, 1e-9))},
            "futures": [], "shares": [round(s, 3) for s in read["shares"]],
            "contact": read["contact"], "accel": round(accel, 3),
            "corridor": [round(v, 3) for v in corridor(front, speed)],
        }
        for h, ahead in zip(HORIZONS, futures, strict=True):
            fon, fact = cells_of(ahead)
            ftop = float(fact.max()) if len(fact) else 1.0
            mean = (CENTRES[fon] * fact[:, None]).sum(0) / fact.sum() if len(fon) else None
            record["futures"].append({
                "h": h / w.HZ,
                "cells": fon.tolist(), "level": pack(fact / max(ftop, 1e-9)),
                "place": None if mean is None else [round(float(v), 3) for v in mean]})
        moments.append(record)
        # the world moves on
        hit = inside(np.array([truth]), (front - w.CAR_LENGTH - w.CHILD_RADIUS,
                                         front + w.CHILD_RADIUS,
                                         w.CAR_Y - w.CAR_WIDTH / 2 - w.CHILD_RADIUS,
                                         w.CAR_Y + w.CAR_WIDTH / 2 + w.CHILD_RADIUS))[0]
        if hit:
            contact = {"t": t, "speed_kmh": round(speed * 3.6, 1)}
            record["hit"] = True
            break
        speed = max(0.0, min(w.CRUISE, speed + accel / w.HZ))
        front += speed / w.HZ
    return {"scene": name, "predicts": predicts, "moments": moments, "contact": contact,
            "ms_a_moment": round(1000 * float(np.median(spent)), 2)}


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


SCENES = (("crosses", True), ("stops at the kerb", True), ("walks along", True),
          ("without prediction", False))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--watch", type=int, default=WATCH)
    parser.add_argument("--checks", type=int, default=CHECKS)
    parser.add_argument("--only", nargs="*", help="scenes by name")
    parser.add_argument("--data", type=Path, default=ROOT / "web" / "data")
    parser.add_argument("--evidence", type=Path, default=ROOT / "evidence" / "record.json")
    args = parser.parse_args(argv)
    rng = np.random.default_rng(args.seed)
    moving = Map(w.PLANE, w.CELLS, physics=PHYSICS, **SETTINGS)
    plain = Map(w.PLANE, w.CELLS, **SETTINGS)
    began = time.monotonic()
    watch(moving, rng, args.watch)
    learned = {k: (round(v, 4) if isinstance(v, float) else v)
               for k, v in moving.physics.describe().items()}
    print("watched", args.watch, "scenes in", round(time.monotonic() - began, 1), "s:", learned,
          flush=True)
    args.data.mkdir(parents=True, exist_ok=True)
    out: dict[str, Any] = {
        "cadence": cadence.__version__, "python": platform.python_version(),
        "machine": platform.machine(), "seed": args.seed, "watched": args.watch,
        "physics": learned, "scenes": {}, "data": {},
        "when": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    for name, predicts in SCENES:
        if args.only and name not in args.only:
            continue
        run = scene(name, moving if predicts else plain, predicts, rng)
        meta = {"plane": w.PLANE, "cells": w.CELLS, "hz": w.HZ, "vehicles": w.VEHICLES,
                "car": {"y": w.CAR_Y, "length": w.CAR_LENGTH, "width": w.CAR_WIDTH,
                        "eyes": w.EYE_SPREAD, "view": float(np.degrees(w.HALF_VIEW))},
                "pixels": w.PIXELS, "lane": [w.LANE, w.FAR], "horizons": HORIZONS,
                "cadence": cadence.__version__}
        slug = name.replace(" ", "-")
        written = json.dumps({**meta, **run}, separators=(",", ":")).encode()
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
