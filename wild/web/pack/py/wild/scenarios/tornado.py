"""Tornadoes: now and then a funnel forms at the edge of the ground, wanders across it for a while
and dies down. Within its ``radius`` it lifts and flings what lies in the open: bodies (hurt by how
hard they are thrown, less their armour), small and medium stones, berries, nuts and meat (they fly
and hurt what they meet), plants (torn up and thrown down elsewhere, their fruit lost) and what a
flung body carried. Nothing in a cave is touched (``rules.caves``: rings of rock with one narrow
way in, dark inside, bare of plants, a shelter on a cold night).

It is seen and heard coming: the eyes see the dark funnel far beyond their own reach, where no
rock stands between (a ray that meets nothing nearer takes its colour, and only its colour: the
eyes cannot judge how far it is); the ears hear its roar, a low rush louder in the nearer ear,
from ``reach`` away, further than a call carries, rising as it comes and as it grows. A body that
hears the roar loud or stands in the wind wakes to decide at once. So a body that remembers where
the caves are, reads the signs, or heeds a call from one that saw it, may reach a cave in time.
Nothing here tells an animal what to do: the funnel, the roar and the harm are all it gets.

Its draws, in its ``moment``: at a forming, ``rng.random()`` for the side, ``rng.random()`` for
the place along it, ``rng.random()`` for the heading's turn and ``rng.random()`` for how long it
lasts; each moment it lives, ``rng.normal()`` for its wander, then for each plant in its wind
``rng.random()`` (torn up or not), and for each torn up ``rng.random()`` for where it lands; at
its end ``rng.random()`` for the wait until the next."""
from __future__ import annotations

import numpy as np

NAME = "tornado"
KEYS = {"every": 150.0, "first": 60.0, "lasts": 45.0, "speed": 1.4, "radius": 2.5, "fling": 3.5,
        "harm": 5.0, "reach": 20.0, "sight": 24.0, "grow": 8.0, "tear": 0.15}
# the roar as the ears get it: a rush in every consonant band, little vowel, low in pitch
ROAR = np.concatenate([np.full(10, 0.8), np.full(10, 0.1), [0.9, 0.2, 0.0, 0.0]])
FUNNEL = np.array([0.18, 0.18, 0.22])  # a dark grey


def setup(world, cfg) -> None:
    world.extra[NAME] = {"x": np.zeros(1), "y": np.zeros(1), "heading": np.zeros(1),
                         "alive": np.zeros(1, dtype=np.int64), "born": np.zeros(1, dtype=np.int64),
                         "until": np.zeros(1, dtype=np.int64),
                         "next": np.array([int(float(cfg["first"]) / world.rules.dt)], dtype=np.int64)}


def strength(world, cfg) -> float:
    """0 with none alive; rising from its forming over ``grow`` seconds, falling as it dies."""
    t = world.extra[NAME]
    if not t["alive"][0]:
        return 0.0
    grow = max(1, int(float(cfg["grow"]) / world.rules.dt))
    return float(min(1.0, (world.tick - t["born"][0]) / grow, (t["until"][0] - world.tick) / grow))


def moment(world, slots, gained, pain, cfg) -> None:
    from ..world import GUARD, STONE

    t, r, rng = world.extra[NAME], world.rules, world.rng
    if not t["alive"][0]:
        if world.tick < t["next"][0]:
            return
        side, along = int(rng.random() * 4), rng.random()
        x, y = [(0.5, along * r.height), (r.width - 0.5, along * r.height),
                (along * r.width, 0.5), (along * r.width, r.height - 0.5)][side]
        inward = [0.0, np.pi, np.pi / 2, -np.pi / 2][side]
        t["x"][0], t["y"][0], t["heading"][0] = x, y, inward + (rng.random() - 0.5) * 1.2
        t["alive"][0], t["born"][0] = 1, world.tick
        t["until"][0] = world.tick + int(float(cfg["lasts"]) * (0.7 + 0.6 * rng.random()) / r.dt)
        world.events.append({"what": "tornado", "x": float(x), "y": float(y), "formed": True})
        return
    if world.tick >= t["until"][0]:
        t["alive"][0] = 0
        t["next"][0] = world.tick + int(float(cfg["every"]) * (0.5 + rng.random()) / r.dt)
        world.events.append({"what": "tornado", "x": float(t["x"][0]), "y": float(t["y"][0]),
                             "formed": False})
        return
    # it wanders, turned back from the ground's edge
    t["heading"][0] += rng.normal(0.0, 0.12)
    x = t["x"][0] + float(cfg["speed"]) * r.dt * np.cos(t["heading"][0])
    y = t["y"][0] + float(cfg["speed"]) * r.dt * np.sin(t["heading"][0])
    if not (0.5 < x < r.width - 0.5 and 0.5 < y < r.height - 0.5):
        t["heading"][0] = np.arctan2(r.height / 2 - t["y"][0], r.width / 2 - t["x"][0])
        x, y = np.clip(x, 0.5, r.width - 0.5), np.clip(y, 0.5, r.height - 0.5)
    t["x"][0], t["y"][0] = x, y
    power = strength(world, cfg)
    wind = float(cfg["radius"]) * max(power, 0.3)
    # bodies in the open within its wind: thrown outward and around, hurt by how hard
    d = np.hypot(world.x[slots] - x, world.y[slots] - y)
    open_ = world.in_cave(world.x[slots], world.y[slots]) < 0
    for i in np.flatnonzero((d < wind) & open_):
        s = int(slots[i])
        close = 1.0 - d[i] / wind
        throw = float(cfg["fling"]) * power * (0.4 + 0.6 * close)
        away = np.arctan2(world.y[s] - y, world.x[s] - x) + 0.9  # outward, and around
        x0, y0 = float(world.x[s]), float(world.y[s])
        world.x[s], world.y[s] = _land(world, x0, y0, away, throw, float(world.radius(s)))
        armour = min(0.95, float(world.gene("armour", s)) + (r.guard if world.action[s] == GUARD else 0.0))
        harm = float(cfg["harm"]) * power * (0.3 + 0.7 * close) * (1.0 - armour)
        world.life[s] -= harm
        pain[i] += harm / max(r.health, 1e-9)
        h = int(world.holding[s])
        if h >= 0:  # what it carried flies off on its own
            world.holding[s], world.item_by[h] = -1, -1
            world.item_x[h], world.item_y[h] = world.x[s], world.y[s]
            _fly_off(world, h, away, 5.0 * power)
        world.events.append({"what": "flung", "uid": int(world.uid[s]), "x0": x0, "y0": y0,
                             "x": float(world.x[s]), "y": float(world.y[s]), "harm": round(harm, 3)})
        world.events.append({"what": "hurt", "uid": int(world.uid[s]), "harm": round(harm, 3),
                             "by": "tornado", "x": float(world.x[s]), "y": float(world.y[s])})
        world.counts["flung"] += 1
    # things on the ground: they fly, the heavier the slower
    loose = np.flatnonzero((world.item_by < 0) & (np.hypot(world.item_x - x, world.item_y - y) < wind)
                           & (np.hypot(world.item_vx, world.item_vy) == 0.0))
    if len(loose):
        loose = loose[world.in_cave(world.item_x[loose], world.item_y[loose]) < 0]
    for h in loose:
        away = np.arctan2(world.item_y[h] - y, world.item_x[h] - x) + 0.9
        speed = 8.0 * power / (1.0 + (2.0 if world.item_kind[h] == STONE else 0.0))
        _fly_off(world, int(h), away, speed)
    world.knock(float(x), float(y), wind, "wind")  # signs in its wind go over
    # plants: torn up, thrown down where there is room, their fruit lost
    near = np.flatnonzero(np.hypot(world.plant_x - x, world.plant_y - y) < wind)
    for k in near:
        if rng.random() >= float(cfg["tear"]) * power:
            continue
        away = np.arctan2(world.plant_y[k] - y, world.plant_x[k] - x) + 0.9
        throw = 2.0 + 4.0 * rng.random()
        x0, y0 = float(world.plant_x[k]), float(world.plant_y[k])
        world.plant_x[k], world.plant_y[k] = _land(world, x0, y0, away, throw, 0.3)
        world.plant_ripe_at[k] = world.tick + int(world._regrow() / r.dt)
        world.events.append({"what": "uprooted", "plant": int(k), "x0": x0, "y0": y0,
                             "x": float(world.plant_x[k]), "y": float(world.plant_y[k])})
    # who hears it loud, or stands in its wind, decides at once
    roar = _roar(world, slots, cfg)
    world.wake(slots[(roar > 0.3) | (d < wind * 1.5)])


def _land(world, x0: float, y0: float, angle: float, throw: float, radius: float) -> tuple[float, float]:
    """Where a thing thrown from ``x0, y0`` comes down: along its path in steps of a tenth of a
    metre, stopped by the ground's edge, a rock, a medium stone or a cave's ring."""
    r = world.rules
    x, y = x0, y0
    for k in range(1, int(throw / 0.1) + 1):
        nx, ny = x0 + 0.1 * k * np.cos(angle), y0 + 0.1 * k * np.sin(angle)
        if not (radius < nx < r.width - radius and radius < ny < r.height - radius):
            break
        if (np.hypot(world.rock_x - nx, world.rock_y - ny) < world.rock_r + radius).any():
            break
        if len(world.cave_x) and world.in_cave(nx, ny) >= 0:
            break
        x, y = nx, ny
    return float(x), float(y)


def _fly_off(world, h: int, angle: float, speed: float) -> None:
    world.item_vx[h], world.item_vy[h] = speed * np.cos(angle), speed * np.sin(angle)
    world.item_by_kick[h] = -1
    world.item_at[h] = world.tick - 3  # it may hit any body, the thrower's own


def _roar(world, slots, cfg) -> np.ndarray:
    """How loud each of ``slots`` hears the roar: its strength, less with distance, none past
    ``reach`` (a cave dulls it by half)."""
    t = world.extra[NAME]
    power = strength(world, cfg)
    if not power or not len(slots):
        return np.zeros(len(slots))
    d = np.hypot(world.x[slots] - t["x"][0], world.y[slots] - t["y"][0])
    loud = power * np.maximum(0.0, 1.0 - d / float(cfg["reach"]))
    return np.where(world.in_cave(world.x[slots], world.y[slots]) >= 0, 0.5 * loud, loud)


def sense(world, slots, view, cfg) -> None:
    """The funnel on the rays that look its way and meet nothing nearer; the roar in the ears."""
    from ..world import wrap

    power = strength(world, cfg)
    if not power or not len(slots):
        return
    t = world.extra[NAME]
    tx, ty = t["x"][0], t["y"][0]
    dx, dy = tx - world.x[slots], ty - world.y[slots]
    d = np.hypot(dx, dy)
    bearing = np.arctan2(dy, dx)
    width = np.arctan2(0.6 + 0.6 * power, np.maximum(d, 0.5))  # half its width, as an angle
    off = np.abs(wrap(view["angle"] - bearing[:, None]))
    shown = ((off < width[:, None] + 0.5 * view["spacing"]) & (view["dist"] > d[:, None])
             & (d < float(cfg["sight"]) * power)[:, None])
    clear = np.clip(1.0 - d / float(cfg["sight"]), 0.2, 1.0)[:, None, None]
    tint = FUNNEL[None, None, :] * (0.35 + 0.65 * world.light()) * view["dark"][:, None, None]
    view["colour"][:] = np.where(shown[:, :, None], tint * clear + (1 - clear) * view["colour"], view["colour"])
    loud = _roar(world, slots, cfg)
    side = np.sin(wrap(bearing - world.heading[slots]))
    for ear, sign in ((0, 1.0), (1, -1.0)):
        view["ears"][:, ear, :] += (loud * (0.65 + 0.35 * sign * side))[:, None] * ROAR[None, :]


def draw(world, cfg):
    t = world.extra[NAME]
    power = strength(world, cfg)
    return {"tornado": {"x": round(float(t["x"][0]), 3), "y": round(float(t["y"][0]), 3),
                        "heading": round(float(t["heading"][0]), 3), "alive": bool(t["alive"][0]),
                        "strength": round(power, 3),
                        "radius": round(float(cfg["radius"]) * max(power, 0.3), 3),
                        "reach": float(cfg["reach"])}}
