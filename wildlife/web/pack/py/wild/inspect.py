"""One mind's readings, for a page that opens an animal's brain. Reads only; changes nothing."""

from __future__ import annotations

from typing import Any

import numpy as np

from . import genes as G
from .world import KINDS, MINDS

REGIONS = ("sensory", "module_0", "association", "prefrontal", "motor", "recall", "recall_1")


def read(mind: Any) -> dict[str, Any]:
    out: dict[str, Any] = {
        "uid": mind.uid, "mind": MINDS[mind.kind], "genes": G.as_dict(mind.genome),
        "moments": mind.moments, "lessons": mind.lessons, "refusals": mind.refusals,
        "boredom": round(float(mind.boredom), 3), **{k: v for k, v in mind.last.items()},
    }
    brain = mind.brain
    if brain is None:
        return out
    state = brain.basal_ganglia.state
    if state is not None:
        activity = np.asarray(state.activation)[0]
        populations = brain.connectome.populations
        out["regions"] = {
            name: [round(float(v), 3) for v in activity[np.asarray(populations[name])]]
            for name in REGIONS if name in populations and len(populations[name])}
    out["parameters"] = int(brain.parameters())
    out["neurons"] = int(brain.describe()["layout"]["neurons"])
    space = mind.space
    if space is not None:
        sheets = {KINDS[k]: np.round(space.sheet(k) / max(space.level, 1e-9), 2).tolist()
                  for k in range(min(len(KINDS), space.units))}
        things = []
        for t in space.things():
            things.append({"kind": KINDS[t["kind"] % len(KINDS)], "state": t["state"],
                           "since": int(t["since"]),
                           "place": None if t["place"] is None else
                           [round(float(v), 2) for v in t["place"]]})
        out["map"] = {"cells": list(space.cells), "plane": list(space.plane), "sheets": sheets,
                      "things": things, "neurons": int(space.neurons)}
        if space.physics is not None:
            out["map"]["physics"] = {k: round(float(v), 4)
                                     for k, v in space.physics.describe().items()
                                     if isinstance(v, (int, float))}
    if mind.voice is not None:
        out["calls"] = [{"notes": notes, "depth": round(depth, 2), "kept": kept}
                        for notes, depth, kept in sorted(mind.voice.held(), key=lambda c: -c[1])]
    bound = getattr(brain, "bound", None)
    if bound is not None:
        out["bound"] = int(bound.store.count)
    return out
