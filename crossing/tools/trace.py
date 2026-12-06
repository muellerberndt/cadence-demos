"""The crossing again, settle by settle: the brain's map with its trace on, for the video.

    PYTHONPATH=<cadence>/src python crossing/tools/trace.py

The map (``cadence.space.map.Map``) is a graph of neurons in eight regions: ``reference``,
``held``, ``map`` (the sheet: a cell's four code units), ``where`` and ``clock`` and ``doubt``
(a neuron a cell), ``what`` and ``lost`` (a neuron a code unit). Its synapses run held -> map one
to one, map -> where (a cell's units onto the cell's neuron) and map -> what (a unit at every
cell onto the unit's neuron). With ``trace`` the map keeps each settle sweep by sweep: row 0 the
state it begins from, row 1 the sheet settled, row 2 ``where`` and ``what`` settled on it.

This tool watches as ``record.py`` does (seed 0), then rides the drive ``crosses`` twice in
lockstep, once with the trace on and once without. It checks that the two maps carry the same
potentials at every moment and that the drive is the one in ``web/data/crosses.json``, and
writes ``video/data/crosses-brain.json``: for every moment each region's activity by sweep, the
cells the eyes' report writes and the cells both eyes see (the settle's inputs), and the record
the learned physics keeps of the child.
"""

from __future__ import annotations

import base64
import copy
import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np

import cadence
import record as r
import world as w
from cadence.space import physics as ph
from cadence.space.map import Map

ROOT = Path(__file__).resolve().parents[1]
FLOOR = 1e-6  # activity under this is drawn as rest


def sparse(rows: np.ndarray) -> dict[str, Any]:
    """A region's activity by sweep, ``(sweeps + 1, neurons)``: the neurons active in any sweep and
    their activity in each, to five significant digits."""
    flat = rows.reshape(rows.shape[0], -1)
    on = np.flatnonzero((flat > FLOOR).any(axis=0))
    return {"on": on.tolist(), "rows": [[float(f"{v:.5g}") for v in row[on]] for row in flat]}


def bits(flags: np.ndarray) -> str:
    return base64.b64encode(np.packbits(flags.astype(bool)).tobytes()).decode()


def motion_of(held: Map) -> dict[str, Any] | None:
    """What the physics knows of the child's motion, read at the cell where the map holds the
    child most strongly."""
    if held.physics is None:
        return None
    unit = int(np.flatnonzero(held.codes[r.KIND])[0])
    strength = held.potential[:, unit]
    if strength.max() <= 0:
        return None
    rec = held.motion[int(np.argmax(strength)), unit]
    if not rec.any():
        return None
    def nums(v: np.ndarray) -> list[float]:
        return [round(float(x), 4) for x in v]
    return {"place": nums(rec[ph.EST]), "velocity": nums(rec[ph.VEL] * w.HZ),
            "reports": int(rec[ph.COUNT]), "hidden": int(rec[ph.HIDDEN]),
            "core": nums(rec[ph.CORE:ph.CORE + 2]), "core mass": round(float(rec[ph.CORE + 7]), 4),
            "tail": nums(rec[ph.TAIL:ph.TAIL + 2]), "tail mass": round(float(rec[ph.TAIL + 3]), 4)}


def main() -> int:
    rng = np.random.default_rng(0)
    moving = Map(w.PLANE, w.CELLS, physics=r.PHYSICS, **r.SETTINGS)
    r.watch(moving, rng, r.WATCH)
    twin = copy.deepcopy(moving)  # the same watched map, without the trace
    moving.trace = True

    settles: list[dict[str, Any]] = []
    carried: dict[int, list[np.ndarray]] = {id(moving): [], id(twin): []}
    original = Map.moment

    def moment(self: Map, *args: Any, **kwargs: Any) -> None:
        original(self, *args, **kwargs)
        if id(self) in carried:
            carried[id(self)].append(self.potential.copy())
        if self is moving:
            settles.append({k: (np.array(v) if isinstance(v, np.ndarray) else v)
                            for k, v in self.trajectory.items()})
            settles[-1]["motion"] = motion_of(self)

    Map.moment = moment
    try:
        traced = r.scene("crosses", moving, True, rng)
        plain = r.scene("crosses", twin, True, rng)
    finally:
        Map.moment = original

    a, b = carried[id(moving)], carried[id(twin)]
    gap = max(float(np.abs(x - y).max()) for x, y in zip(a, b, strict=True))
    published = json.loads((ROOT / "web" / "data" / "crosses.json").read_text())
    keys = ("t", "front", "speed", "child", "seen", "report", "held", "map", "futures", "shares",
            "accel", "corridor")
    same = len(published["moments"]) == len(traced["moments"]) == len(plain["moments"]) and all(
        p[k] == t[k] == q[k] for p, t, q in zip(published["moments"], traced["moments"],
                                               plain["moments"], strict=True) for k in keys)
    print("moments", len(a), "largest potential gap, traced vs plain:", gap, "drive as published:", same)
    if gap > 1e-9 or not same:
        print("the traced drive differs from the published one: nothing written")
        return 1

    moments = []
    for m, s in zip(traced["moments"], settles, strict=True):
        write = [] if m["report"] is None else np.flatnonzero(
            moving.weights(np.array(m["report"])) > 1e-9).tolist()
        moments.append({
            "sweeps": s["sweeps"],
            **{name: sparse(s[name]) for name in ("map", "held", "where", "doubt")},
            # the clock's activity as the settle ends, a byte a cell (its activity is 0 to 1)
            "clock": base64.b64encode(np.clip(np.round(
                s["clock"][-1].reshape(-1) * 255), 0, 255).astype(np.uint8).tobytes()).decode(),
            **{name: [[round(float(v), 5) for v in row] for row in s[name]]
               for name in ("what", "reference", "lost")},
            "write": write,
            "sight": bits(w.sees(m["front"], r.CENTRES)),
            "motion": s["motion"]})
    regions = {name: run.stop - run.start for name, run in moving._runs.items()}
    con = moving.connectome
    pre, post = np.asarray(con.pre), np.asarray(con.post)
    region_of = np.empty(moving.neurons, dtype=object)
    for name, run in moving._runs.items():
        region_of[run] = name
    tracts: dict[str, int] = {}
    for s_, t_ in zip(region_of[pre], region_of[post], strict=True):
        tracts[f"{s_} -> {t_}"] = tracts.get(f"{s_} -> {t_}", 0) + 1
    out = {"cadence": cadence.__version__, "seed": 0, "scene": "crosses",
           "cells": list(w.CELLS), "width": moving.width, "regions": regions,
           "neurons": moving.neurons, "synapses": int(con.synapses), "tracts": tracts,
           "physics": {k: (round(v, 4) if isinstance(v, float) else v)
                       for k, v in moving.physics.describe().items()},
           "published": hashlib.sha256((ROOT / "web" / "data" / "crosses.json").read_bytes()
                                       ).hexdigest(),
           "potential gap": gap, "moments": moments}
    target = ROOT / "video" / "data" / "crosses-brain.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(out, separators=(",", ":")))
    print("wrote", target, round(target.stat().st_size / 1e6, 2), "MB;", regions, tracts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
