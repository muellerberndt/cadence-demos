"""The crossing again with the map's trace on: the brain the video draws, checked against the settle.

    PYTHONPATH=<cadence>/src python crossing/tools/trace.py

The map (``cadence.space.map.Map``) is a graph of neurons in eight regions: ``reference``,
``held``, ``map`` (the sheet: a cell's four code units), ``where`` and ``clock`` and ``doubt``
(a neuron a cell), ``what`` and ``lost`` (a neuron a code unit). Its synapses run held -> map one
to one, map -> where (a cell's units onto the cell's neuron) and map -> what (a unit at every
cell onto the unit's neuron). With ``trace`` the map keeps each settle sweep by sweep: row 0 the
state it begins from, row 1 the sheet settled, row 2 ``where`` and ``what`` settled on it.

This tool watches as ``record.py`` does (seed 0), then rides the drive ``crosses`` twice in
lockstep (``drive.Drive``), once with the trace on and once without. It checks that the two maps
carry the same potentials at every moment, that the drive is the one in ``data/crosses.json``,
and that ``drive.brain_of``, what the live page draws of the brain, is the settle's last sweep of
every region. It writes ``video/data/crosses-brain.json``: ``brain_of`` after every moment of the
drive, with the map's regions, neurons, synapses and tracts.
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
from cadence.space.map import Map
from drive import FLOOR, PHYSICS, SETTINGS, Drive, brain_of

ROOT = Path(__file__).resolve().parents[1]
KEYS = ("t", "front", "speed", "child", "seen", "report", "held", "map", "futures", "shares",
        "accel", "corridor")
# how far brain_of may be from the settle's value: its rounding. The sparse regions drop activity
# under drive.FLOOR and keep five significant digits; what keeps five decimals; the clock a byte.
ROUNDING = {
    "map": lambda v: FLOOR + 5e-5 * np.abs(v), "where": lambda v: FLOOR + 5e-5 * np.abs(v),
    "doubt": lambda v: FLOOR + 5e-5 * np.abs(v), "what": lambda v: np.full_like(v, 5e-6 + 1e-12),
    "clock": lambda v: np.full_like(v, 0.5 / 255 + 1e-9)}


def drawn(brain: dict[str, Any], name: str, size: int) -> np.ndarray:
    """A region as brain_of gives it, back to one value a neuron."""
    out = np.zeros(size)
    if name == "clock":
        return np.frombuffer(base64.b64decode(brain["clock"]), dtype=np.uint8) / 255.0
    if name == "what":
        return np.array(brain["what"])
    out[brain[name]["on"]] = brain[name]["v"]
    return out


def main() -> int:
    rng = np.random.default_rng(0)
    moving = Map(w.PLANE, w.CELLS, physics=PHYSICS, **SETTINGS)
    r.watch(moving, rng, r.WATCH)
    twin = copy.deepcopy(moving)  # the same watched map, without the trace
    moving.trace = True
    traced, plain = Drive("crosses", moving, True), Drive("crosses", twin, True)
    published = json.loads((ROOT / "data" / "crosses.json").read_text())["moments"]
    gap, worst, same, brains = 0.0, 0.0, True, []
    while (a := traced.step()) is not None:
        b = plain.step()
        gap = max(gap, float(np.abs(moving.potential - twin.potential).max()))
        same = same and b is not None and len(brains) < len(published) and all(
            a[k] == b[k] == published[len(brains)][k] for k in KEYS)
        brain = brain_of(plain)
        rows = moving.trajectory
        # the settle's last sweep of each region, against what brain_of gives of the untraced twin
        for name, size in (("map", moving.count * moving.width), ("where", moving.count),
                           ("doubt", moving.count), ("clock", moving.count), ("what", moving.width)):
            last = np.asarray(rows[name][-1], dtype=np.float64).reshape(-1)
            worst = max(worst, float((np.abs(drawn(brain, name, size) - last) / ROUNDING[name](last)).max()))
        brains.append(brain)
    same = same and plain.step() is None and len(brains) == len(published)
    print("moments", len(brains), "largest potential gap, traced vs plain:", gap,
          "drive as recorded:", same, "brain_of against the trace, worst share of its rounding:", round(worst, 3))
    if gap > 1e-9 or not same or worst > 1.0:
        print("the traced drive differs: nothing written")
        return 1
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
           "regions": regions, "neurons": moving.neurons, "synapses": int(con.synapses),
           "tracts": tracts,
           "drive": hashlib.sha256((ROOT / "data" / "crosses.json").read_bytes()).hexdigest(),
           "potential gap": gap, "moments": brains}
    target = ROOT / "video" / "data" / "crosses-brain.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(out, separators=(",", ":")))
    print("wrote", target, round(target.stat().st_size / 1e6, 2), "MB;", regions, tracts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
