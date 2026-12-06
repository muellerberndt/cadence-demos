"""A drive through the street, a moment at a time: what the recorder records and the page runs.

The car drives at 30 km/h. Every moment its two eyes report where they see the child; the
brain's map (``cadence.space.map.Map``) holds the child, seen or hidden, and imagines where it
will be in 0.5, 1, 1.5 and 2 seconds (``Map.forecast``). Where the map's child, now or in an
imagined future, stands in the stretch of lane the car will cover soon, the car brakes to stop
short of it and waits (``drive``): a rule written for the demo, which reads the map. A map
without physics (prediction off) holds a hidden child where it vanished.

``Drive(scene, held, predicts).step()`` is one moment and returns its record; ``brain_of`` reads
the brain's state after it for the page's drawing of the brain. ``tools/record.py`` rides every
scene with these natively; the page runs them in the browser, in Pyodide.
"""

from __future__ import annotations

import base64
import time
from typing import Any

import numpy as np

import world as w
from cadence.space.map import Map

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
START = -11.0  # where the car's front begins
SCENES = (("crosses", True), ("stops at the kerb", True), ("walks along", True),
          ("without prediction", False))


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


class Drive:
    """One pass of the car through a scene. ``step`` is one moment: the eyes look, the map takes
    their report, imagines the next two seconds, the car's rule reads it and the world moves on.
    It returns the moment's record, and None once the drive is over."""

    def __init__(self, scene: str, held: Map, predicts: bool):
        self.scene, self.held, self.predicts = scene, held, predicts
        self.child = child_path(scene)
        held.reset()
        self.front, self.speed = START, w.CRUISE
        self.t = 0
        self.contact: dict[str, Any] | None = None
        self.spent: list[float] = []  # seconds of the brain's work, a moment
        self.report: np.ndarray | None = None  # the eyes' report of the last moment
        self.at = START  # where the car's front stood when the eyes last looked

    def step(self) -> dict[str, Any] | None:
        if self.contact is not None or self.t >= MOMENTS:
            return None
        t, held, front, speed = self.t, self.held, self.front, self.speed
        truth = self.child[t]
        eyes = w.sense(front, truth)
        began = time.perf_counter()
        seen = [] if eyes.report is None else [(KIND, eyes.report)]
        held.moment(seen=seen, lit=lambda p, f=front: w.sees(f, p))
        futures = imagine(held, self.predicts)
        self.spent.append(time.perf_counter() - began)
        self.report, self.at = eyes.report, front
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
        # the world moves on
        hit = inside(np.array([truth]), (front - w.CAR_LENGTH - w.CHILD_RADIUS,
                                         front + w.CHILD_RADIUS,
                                         w.CAR_Y - w.CAR_WIDTH / 2 - w.CHILD_RADIUS,
                                         w.CAR_Y + w.CAR_WIDTH / 2 + w.CHILD_RADIUS))[0]
        if hit:
            self.contact = {"t": t, "speed_kmh": round(speed * 3.6, 1)}
            record["hit"] = True
        else:
            self.speed = max(0.0, min(w.CRUISE, speed + accel / w.HZ))
            self.front = front + self.speed / w.HZ
        self.t += 1
        return record

    def summary(self, moments: list[dict[str, Any]]) -> dict[str, Any]:
        return {"scene": self.scene, "predicts": self.predicts, "moments": moments,
                "contact": self.contact,
                "ms_a_moment": round(1000 * float(np.median(self.spent)), 2)}


def meta() -> dict[str, Any]:
    """The street as the page draws it: the plane the map covers, its cells, the parked vehicles,
    the car, the eyes and the lane."""
    import cadence

    return {"plane": w.PLANE, "cells": w.CELLS, "hz": w.HZ, "vehicles": w.VEHICLES,
            "car": {"y": w.CAR_Y, "length": w.CAR_LENGTH, "width": w.CAR_WIDTH,
                    "eyes": w.EYE_SPREAD, "view": float(np.degrees(w.HALF_VIEW))},
            "pixels": w.PIXELS, "lane": [w.LANE, w.FAR], "horizons": HORIZONS,
            "units": SETTINGS["units"], "cadence": cadence.__version__}


FLOOR = 1e-6  # activity under this is drawn as rest


def brain_of(d: Drive) -> dict[str, Any]:
    """The brain's state after a moment, for the page's drawing of it: every region's activity
    above rest as the moment's settle left it (``map`` a neuron a cell and unit, ``where``,
    ``doubt`` and ``clock`` a neuron a cell, ``what`` a neuron a unit), the cells the eyes'
    report wrote, the cells both eyes see, and what the physics knows of the child's motion."""
    held = d.held
    def act(v: np.ndarray) -> np.ndarray:
        return np.maximum(np.tanh(np.asarray(v, dtype=np.float64) / 2.0), 0.0)
    def sparse(values: np.ndarray) -> dict[str, list]:
        flat = values.reshape(-1)
        on = np.flatnonzero(flat > FLOOR)
        return {"on": on.tolist(), "v": [float(f"{x:.5g}") for x in flat[on]]}
    where = held.reading[:held.count]
    write = [] if d.report is None else np.flatnonzero(held.weights(d.report) > 1e-9).tolist()
    return {
        "map": sparse(act(held.potential)), "where": sparse(where), "doubt": sparse(act(held.doubt)),
        "clock": base64.b64encode(np.clip(np.round(act(held.clock) * 255), 0, 255).astype(np.uint8)
                                  .tobytes()).decode(),
        "what": [round(float(x), 5) for x in held.reading[held.count:]],
        "write": write,
        "sight": base64.b64encode(np.packbits(w.sees(d.at, CENTRES)).tobytes()).decode(),
        "motion": motion_of(held)}


def motion_of(held: Map) -> dict[str, Any] | None:
    """What the physics knows of the child's motion, read at the cell where the map holds the
    child most strongly."""
    if held.physics is None:
        return None
    from cadence.space import physics as ph

    unit = int(np.flatnonzero(held.codes[KIND])[0])
    strength = held.potential[:, unit]
    if strength.max() <= 0:
        return None
    rec = held.motion[int(np.argmax(strength)), unit]
    if not rec.any():
        return None
    def nums(v: np.ndarray) -> list[float]:
        return [round(float(x), 4) for x in v]
    return {"velocity": nums(rec[ph.VEL] * w.HZ), "hidden": int(rec[ph.HIDDEN]),
            "core": nums(rec[ph.CORE:ph.CORE + 2]), "core mass": round(float(rec[ph.CORE + 7]), 4)}
