"""Food that takes two to open: a share of the plants stays shut to a lone biter. Two animals
biting it within ``window`` seconds open it, and each eats from it."""
from __future__ import annotations

import numpy as np

NAME = "two_to_open"
KEYS = {"share": 0.3, "window": 1.0}


def setup(world, cfg) -> None:
    n = len(world.plant_x)
    shut = world.rng.random(n) < float(cfg["share"])
    world.extra[NAME] = {"shut": shut, "first": np.full(n, -1, dtype=np.int64),
                         "at": np.full(n, -10**9, dtype=np.int64)}


def plant(world, k, cfg) -> None:
    """A plant added to the world (a berry sprouted) is shut by the same share."""
    s = world.extra[NAME]
    s["shut"] = np.append(s["shut"], world.rng.random() < float(cfg["share"]))
    s["first"] = np.append(s["first"], np.int64(-1))
    s["at"] = np.append(s["at"], np.int64(-10**9))


def bite(world, slot, plant, cfg) -> bool:
    s = world.extra[NAME]
    if not s["shut"][plant]:
        return True
    window = int(float(cfg["window"]) / world.rules.dt)
    if s["first"][plant] >= 0 and s["first"][plant] != slot and world.tick - s["at"][plant] <= window:
        return True  # a second animal: it opens
    s["first"][plant], s["at"][plant] = slot, world.tick
    return False


def draw(world, cfg):
    return {"shut": np.flatnonzero(world.extra[NAME]["shut"]).tolist()}
