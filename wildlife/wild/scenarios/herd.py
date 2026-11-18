"""A migrating herd: big designed beasts, no Cadence brain, that come through on one route at one
season. Every ``every`` seconds the herd (``beasts`` of them) enters at the route's first point,
walks its waypoints at ``speed`` and leaves at its last; the route is drawn once, when the world
is made, and is the same on every pass. A beast is brought down only by ``need`` different
animals biting it within ``window`` seconds: then it falls, and leaves a carcass of ``meat``
energy where it fell. A lone biter is kicked now and then (``kick`` chance a bite, ``harm``
health). A beast pushes aside the bodies in its way. It is seen from far, as a big animal of its
own brown, and its hoofbeats are heard from further than a call carries.

So a body that remembers where and when the herd comes, and one that calls others to it, may
eat; one that bites alone is kicked. Nothing here tells an animal what to do.

Its draws: in ``setup``, ``rng.random()`` pairs for the route's waypoints; in ``moment``, for each
bite on a beast ``rng.random()`` for the kick."""
from __future__ import annotations

import numpy as np

NAME = "herd"
KEYS = {"beasts": 4, "every": 300.0, "first": 60.0, "speed": 0.6, "radius": 0.8, "need": 3,
        "window": 2.0, "meat": 150.0, "kick": 0.35, "harm": 1.5, "waypoints": 5, "sight": 18.0,
        "reach": 22.0}
HUE = 0.07  # a beast's brown
COLOUR = np.array([0.45, 0.3, 0.18])
# hoofbeats as the ears get them: a dull thud, low in pitch
HOOVES = np.concatenate([np.full(10, 0.35), np.full(10, 0.25), [0.0, 0.9, 0.3, 0.0]])


def setup(world, cfg) -> None:
    r, rng = world.rules, world.rng
    n, k = int(cfg["beasts"]), int(cfg["waypoints"])
    # a route across the ground: from one edge to the other, through drawn waypoints
    side = int(rng.random() * 2)
    xs = np.concatenate([[1.0], 0.15 * r.width + 0.7 * r.width * rng.random(k), [r.width - 1.0]])
    ys = np.concatenate([[r.height * (0.2 + 0.6 * rng.random())],
                         0.15 * r.height + 0.7 * r.height * rng.random(k),
                         [r.height * (0.2 + 0.6 * rng.random())]])
    order = np.argsort(xs, kind="stable")
    xs, ys = xs[order], ys[order]
    if side:
        xs, ys = ys * r.width / r.height, xs * r.height / r.width
    world.extra[NAME] = {
        "route_x": xs, "route_y": ys,
        "x": np.zeros(n), "y": np.zeros(n), "heading": np.zeros(n),
        "leg": np.zeros(n, dtype=np.int64), "alive": np.zeros(n, dtype=np.int64),
        "bit_uid": np.full((n, max(1, int(cfg["need"]))), -1, dtype=np.int64),
        "bit_at": np.full((n, max(1, int(cfg["need"]))), -(10 ** 9), dtype=np.int64),
        "next": np.array([int(float(cfg["first"]) / r.dt)], dtype=np.int64)}


def _arrive(world, cfg) -> None:
    h = world.extra[NAME]
    n = len(h["x"])
    for i in range(n):  # a loose file behind the leader
        back = 1.8 * i
        dx, dy = h["route_x"][1] - h["route_x"][0], h["route_y"][1] - h["route_y"][0]
        d = max(np.hypot(dx, dy), 1e-9)
        h["x"][i] = h["route_x"][0] - back * dx / d
        h["y"][i] = h["route_y"][0] - back * dy / d
        h["heading"][i] = np.arctan2(dy, dx)
    h["leg"][:] = 1
    h["alive"][:] = 1
    h["bit_uid"][:] = -1
    world.events.append({"what": "herd", "arrived": True, "x": float(h["route_x"][0]),
                         "y": float(h["route_y"][0])})


def moment(world, slots, gained, pain, cfg) -> None:
    from ..world import BITE, GUARD, wrap

    h, r = world.extra[NAME], world.rules
    if not h["alive"].any():
        if world.tick >= h["next"][0]:
            _arrive(world, cfg)
            h["next"][0] = world.tick + int(float(cfg["every"]) / r.pace / r.dt)
        return
    step = float(cfg["speed"]) * r.dt
    last = len(h["route_x"]) - 1
    for i in np.flatnonzero(h["alive"]):  # along the route, waypoint by waypoint
        leg = int(h["leg"][i])
        tx, ty = h["route_x"][leg], h["route_y"][leg]
        dx, dy = tx - h["x"][i], ty - h["y"][i]
        d = float(np.hypot(dx, dy))
        if d < step:
            if leg >= last:  # off the ground: this beast has passed
                h["alive"][i] = 0
                continue
            h["leg"][i] = leg + 1
        h["heading"][i] = np.arctan2(dy, dx)
        h["x"][i] += step * np.cos(h["heading"][i])
        h["y"][i] += step * np.sin(h["heading"][i])
    if not h["alive"].any():
        world.events.append({"what": "herd", "arrived": False})
    rad = float(cfg["radius"])
    # bodies in a beast's way are pushed aside
    for i in np.flatnonzero(h["alive"]):
        d = np.hypot(world.x[slots] - h["x"][i], world.y[slots] - h["y"][i])
        over = rad + world.radius(slots) - d
        for k in np.flatnonzero(over > 0.0):
            s = slots[k]
            ux = (world.x[s] - h["x"][i]) / max(d[k], 1e-9)
            uy = (world.y[s] - h["y"][i]) / max(d[k], 1e-9)
            world.x[s] = float(np.clip(world.x[s] + ux * over[k], world.radius(s), r.width - world.radius(s)))
            world.y[s] = float(np.clip(world.y[s] + uy * over[k], world.radius(s), r.height - world.radius(s)))
            world.bump[s] = 1.0
    # bites: each animal that bites a beast in reach ahead is remembered with its moment
    window = int(float(cfg["window"]) / r.dt)
    for k in np.flatnonzero(world.action[slots] == BITE):
        s = slots[k]
        d = np.hypot(h["x"] - world.x[s], h["y"] - world.y[s])
        ahead = np.abs(wrap(np.arctan2(h["y"] - world.y[s], h["x"] - world.x[s]) - world.heading[s])) < r.bite_cone
        hit = np.flatnonzero((h["alive"] > 0) & ahead & (d < rad + world.radius(s) + r.reach))
        if not len(hit):
            continue
        i = int(hit[d[hit].argmin()])
        mine = np.flatnonzero(h["bit_uid"][i] == world.uid[s])
        j = int(mine[0]) if len(mine) else int(h["bit_at"][i].argmin())
        h["bit_uid"][i, j], h["bit_at"][i, j] = world.uid[s], world.tick
        world.counts["herd_bites"] += 1
        fresh = (h["bit_uid"][i] >= 0) & (world.tick - h["bit_at"][i] <= window)
        if fresh.sum() >= int(cfg["need"]):  # brought down by many at once
            h["alive"][i] = 0
            world.meat_x = np.append(world.meat_x, h["x"][i])
            world.meat_y = np.append(world.meat_y, h["y"][i])
            world.meat_energy = np.append(world.meat_energy, float(cfg["meat"]))
            world.meat_until = np.append(world.meat_until, world.tick + int(r.meat_lasts * 3 / r.pace / r.dt))
            world.counts["felled"] += 1
            world.events.append({"what": "felled", "by": [int(u) for u in h["bit_uid"][i][fresh]],
                                 "x": float(h["x"][i]), "y": float(h["y"][i])})
            h["bit_uid"][i] = -1
            continue
        if world.rng.random() < float(cfg["kick"]):  # a beast kicks back at its biter
            armour = min(0.95, float(world.gene("armour", s)) + (r.guard if world.action[s] == GUARD else 0.0))
            harm = float(cfg["harm"]) * (1.0 - armour)
            world.life[s] -= harm
            pain[k] += harm / max(r.health, 1e-9)
            world.events.append({"what": "hurt", "uid": int(world.uid[s]), "harm": round(harm, 3),
                                 "by": "herd", "x": float(world.x[s]), "y": float(world.y[s])})
    if h["alive"].any():  # those that hear the hoofbeats loud decide at once
        d = np.hypot(world.x[slots, None] - h["x"][None, h["alive"] > 0],
                     world.y[slots, None] - h["y"][None, h["alive"] > 0]).min(axis=1)
        world.wake(slots[d < 0.5 * float(cfg["reach"])])


def bodies(world, cfg) -> dict:
    """The beasts on the ground, for the eyes: big animals of their own brown, seen from far."""
    h = world.extra[NAME]
    on = h["alive"] > 0
    n = int(on.sum())
    return {"x": h["x"][on], "y": h["y"][on], "r": np.full(n, float(cfg["radius"])),
            "hue": np.full(n, HUE), "rgb": np.tile(COLOUR, (n, 1)), "far": np.full(n, float(cfg["sight"]))}


def sense(world, slots, view, cfg) -> None:
    """Hoofbeats in the ears, from ``reach`` away, louder in the nearer ear."""
    from ..world import wrap

    h = world.extra[NAME]
    on = h["alive"] > 0
    if not on.any() or not len(slots):
        return
    for i in np.flatnonzero(on):
        d = np.hypot(h["x"][i] - world.x[slots], h["y"][i] - world.y[slots])
        loud = 0.6 * np.maximum(0.0, 1.0 - d / float(cfg["reach"]))
        side = np.sin(wrap(np.arctan2(h["y"][i] - world.y[slots], h["x"][i] - world.x[slots]) - world.heading[slots]))
        for ear, sign in ((0, 1.0), (1, -1.0)):
            view["ears"][:, ear, :] += (loud * (0.65 + 0.35 * sign * side))[:, None] * HOOVES[None, :]


def draw(world, cfg):
    h = world.extra[NAME]
    return {"herd": [[round(float(h["x"][i]), 3), round(float(h["y"][i]), 3), round(float(h["heading"][i]), 3)]
                     for i in np.flatnonzero(h["alive"])],
            "herd_route": np.stack([h["route_x"], h["route_y"]], axis=1).round(2).tolist(),
            "herd_radius": float(cfg["radius"])}
