"""Ground that hurts: fixed patches, and hazards that wander. A body inside one loses energy and
feels pain at every moment it stays."""
from __future__ import annotations

import numpy as np

NAME = "hazards"
KEYS = {"patches": 3, "radius": 1.5, "movers": 0, "speed": 0.8, "damage": 1.0, "pain": 0.5,
        "places": []}


def setup(world, cfg) -> None:
    r, rng = world.rules, world.rng
    given = np.asarray(cfg["places"], dtype=np.float64).reshape(-1, 3)
    n = int(cfg["patches"]) + int(cfg["movers"])
    made = np.stack([rng.uniform(2, r.width - 2, n), rng.uniform(2, r.height - 2, n),
                     np.full(n, float(cfg["radius"]))], axis=1)
    spots = np.concatenate([given, made])
    moving = np.zeros(len(spots))
    moving[len(spots) - int(cfg["movers"]):] = 1.0
    heading = rng.uniform(-np.pi, np.pi, len(spots))
    world.extra[NAME] = {"spots": spots, "moving": moving, "heading": heading}


def moment(world, slots, gained, pain, cfg) -> None:
    s = world.extra[NAME]
    spots, r = s["spots"], world.rules
    m = s["moving"] > 0
    if m.any():
        s["heading"][m] += world.rng.normal(0.0, 0.3, int(m.sum()))
        spots[m, 0] = np.clip(spots[m, 0] + cfg["speed"] * r.dt * np.cos(s["heading"][m]), 1, r.width - 1)
        spots[m, 1] = np.clip(spots[m, 1] + cfg["speed"] * r.dt * np.sin(s["heading"][m]), 1, r.height - 1)
    inside = (np.hypot(world.x[slots, None] - spots[None, :, 0],
                       world.y[slots, None] - spots[None, :, 1]) < spots[None, :, 2]).any(axis=1)
    gained[inside] -= float(cfg["damage"]) * r.dt
    pain[inside] += float(cfg["pain"]) * r.dt
    for i in np.flatnonzero(inside):
        if world.tick % 5 == 0:  # a hurt the page can show, once a second
            world.events.append({"what": "hurt", "uid": int(world.uid[slots[i]]),
                                 "harm": float(cfg["damage"]), "by": "hazard",
                                 "x": float(world.x[slots[i]]), "y": float(world.y[slots[i]])})


def draw(world, cfg):
    return {"hazards": world.extra[NAME]["spots"].round(2).tolist()}
