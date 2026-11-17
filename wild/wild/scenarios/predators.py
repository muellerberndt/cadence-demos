"""A seeded predator kind: designed hunters, no Cadence brain. Each walks toward the nearest
animal it sees within ``sight``, bites one within reach (``damage`` energy and pain) and rests
``rest`` seconds after a bite; with none in sight it lies in wait in tall grass, or wanders until
it finds some. The animals' eyes see a hunter as an animal of its own red, from far in the open
and hardly at all in tall grass, so one that watches with eyes to the side, or hears another's
call, may see it coming. The plan declares them: hunters did not evolve here."""
from __future__ import annotations

import numpy as np

NAME = "predators"
KEYS = {"count": 1, "speed": 1.6, "sight": 6.0, "damage": 6.0, "pain": 1.0, "rest": 8.0}


def setup(world, cfg) -> None:
    n, r, rng = int(cfg["count"]), world.rules, world.rng
    world.extra[NAME] = {"x": rng.uniform(1, r.width - 1, n), "y": rng.uniform(1, r.height - 1, n),
                         "heading": rng.uniform(-np.pi, np.pi, n), "until": np.zeros(n, dtype=np.int64)}


def moment(world, slots, gained, pain, cfg) -> None:
    p, r = world.extra[NAME], world.rules
    for k in range(len(p["x"])):
        if world.tick < p["until"][k]:
            continue
        d = np.hypot(world.x[slots] - p["x"][k], world.y[slots] - p["y"][k])
        seen = d < float(cfg["sight"]) * world.sight()
        if seen.any():
            j = int(np.where(seen, d, np.inf).argmin())
            p["heading"][k] = np.arctan2(world.y[slots[j]] - p["y"][k], world.x[slots[j]] - p["x"][k])
            if d[j] < 0.5 + 0.3 * world.gene("size", slots[j]):
                gained[j] -= float(cfg["damage"])
                pain[j] += float(cfg["pain"])
                p["until"][k] = world.tick + int(float(cfg["rest"]) / r.dt)
                world.events.append({"what": "hunted", "uid": int(world.uid[slots[j]]),
                                     "x": float(world.x[slots[j]]), "y": float(world.y[slots[j]])})
                world.events.append({"what": "hurt", "uid": int(world.uid[slots[j]]),
                                     "harm": float(cfg["damage"]), "by": "hunter",
                                     "x": float(world.x[slots[j]]), "y": float(world.y[slots[j]])})
                continue
        else:  # nothing in sight: it lies in wait in tall grass, or wanders to find some
            if world.in_grass(np.array([p["x"][k]]), np.array([p["y"][k]]))[0]:
                continue
            p["heading"][k] += world.rng.normal(0.0, 0.4)
        step = float(cfg["speed"]) * r.dt
        p["x"][k] = np.clip(p["x"][k] + step * np.cos(p["heading"][k]), 0.5, r.width - 0.5)
        p["y"][k] = np.clip(p["y"][k] + step * np.sin(p["heading"][k]), 0.5, r.height - 0.5)


def draw(world, cfg):
    p = world.extra[NAME]
    return {"predators": np.stack([p["x"], p["y"], p["heading"]], axis=1).round(2).tolist()}
