"""The labyrinth: a maze of stone walls over the whole ground, a rich garden in a chamber at its
centre, and a little food in the corridors.

The maze. The ground is ``cells`` by ``cells`` square cells. A walk through them (a depth-first
search from a drawn cell) opens one passage into each cell, so every cell is reached; then each
wall left inside stands with a ``loops`` chance of opening too (loops, so more than one route
leads anywhere) and a ``tunnels`` chance of becoming a short-cut tunnel: a wall with a gap only
``tunnel_gap`` metres wide, which a small body passes and a large one does not. Each passage is a
door with a ``doors`` chance: its stones stand in the way except for ``door_open`` of every
``door_every`` seconds, the doors' times spread out. The four middle cells form one chamber, the
goal, with ``garden`` plants. Each other cell holds a plant with a ``corridor`` chance. A wall is
a row of stones (the world's rocks), so the eyes see it, a body cannot pass it, and nothing else
in the world changes. With ``move_every`` the garden moves to a drawn cell every so many seconds.

The minotaur. With ``minotaurs``, designed beasts (no Cadence brain) walk the corridors from cell
to cell through the open passages and doors (never a tunnel), turning back only at a dead end.
One that sees a body in its own cell within ``mino_sight`` metres goes for it and bites
(``mino_harm`` health, less armour), then rests ``mino_rest`` seconds. The eyes see it as a big
animal of its own dark red; its steps are heard from ``mino_reach``.

Nothing here tells an animal what to do. The scenario keeps the readings of a run (``reading``):
the age at which each animal first reaches the goal, the time of each trip back to it (learning in
life), how often a step through a passage is one the animal took before (routes reused), the young
of parents that had reached the goal against the young of parents that had not (culture), and
deaths by starving in the corridors.

Events: ``goal`` (``uid``, ``age``, ``first``: the world's first), ``follow`` (``uid`` a young one,
``parent``: it went ``follow`` cells in a row through the maze with its parent beside it), ``lost``
(``uid``: hungry in a dead end for ``lost`` seconds), ``shortcut`` (``uid``: the first body
through a tunnel), ``door`` (``door``, ``open``), ``garden`` (``cell``: the garden moved),
``gored`` (``uid``, ``killed``) with ``hurt`` by "minotaur".

Its draws: in ``setup``, ``rng.random()`` for the walk's first cell and one for each choice of a
next cell in the walk; one for each wall left inside (opened, a tunnel, or a wall), in the walls'
order; with ``doors`` above 0 one for each passage; for each cell outside the chamber one (a plant
or none) and for each plant two (its place); two for each garden plant; one for each minotaur's
cell. In ``moment``: when the garden moves, one for its cell and two for each of its plants; for
each minotaur that chooses its next cell, one."""
from __future__ import annotations

import numpy as np

NAME = "labyrinth"
KEYS = {"cells": 8, "wall_r": 0.4, "spacing": 0.55, "loops": 0.12, "tunnels": 0.0, "tunnel_gap": 0.62,
        "doors": 0.0, "door_every": 60.0, "door_open": 0.5, "garden": 14, "corridor": 0.35,
        "move_every": 0.0, "minotaurs": 0, "mino_speed": 1.1, "mino_sight": 4.0, "mino_harm": 4.0,
        "mino_rest": 3.0, "mino_radius": 0.6, "mino_seen": 12.0, "mino_reach": 10.0, "lost": 20.0,
        "hungry": 0.3, "follow": 3, "near": 2.5}
HUE = 0.02  # the minotaur's dark red
COLOUR = np.array([0.42, 0.14, 0.1])
STEPS = np.concatenate([np.full(10, 0.4), np.full(10, 0.2), [0.2, 0.8, 0.3, 0.0]])
WALL, OPEN, TUNNEL, DOOR = range(4)
PARK = -5.0  # where an open door's stones wait, off the ground
TALLY = ("first_n", "first_sum", "trips_n0", "trips_n1", "trips_n2", "trips_n3", "trips_sum0", "trips_sum1",
         "trips_sum2", "trips_sum3", "steps", "steps_again", "exp_born", "exp_reached", "exp_sum", "naive_born",
         "naive_reached", "naive_sum", "starved_corridor", "starved_goal", "lost", "follow", "shortcut",
         "gored", "gored_killed", "doors")
T = {name: k for k, name in enumerate(TALLY)}
GENS = 8  # first arrivals by generation, the last bucket holding the rest


def edges(n: int) -> list[tuple[int, int]]:
    """The walls between cells, in their order: between (i, j) and (i + 1, j) row by row, then
    between (i, j) and (i, j + 1)."""
    out = [(j * n + i, j * n + i + 1) for j in range(n) for i in range(n - 1)]
    return out + [(j * n + i, (j + 1) * n + i) for j in range(n - 1) for i in range(n)]


def segment(n: int, size: float, e: int) -> tuple[float, float, float, float]:
    """The wall ``e`` as a line from corner to corner."""
    if e < n * (n - 1):
        j, i = divmod(e, n - 1)
        return (i + 1) * size, j * size, (i + 1) * size, (j + 1) * size
    j, i = divmod(e - n * (n - 1), n)
    return i * size, (j + 1) * size, (i + 1) * size, (j + 1) * size


def chamber(n: int) -> list[int]:
    """The goal's cells: the four in the middle (one for an odd maze)."""
    h = n // 2
    if n % 2:
        return [h * n + h]
    return [(h - 1) * n + h - 1, (h - 1) * n + h, h * n + h - 1, h * n + h]


def run(x0: float, y0: float, x1: float, y1: float, spacing: float) -> list[tuple[float, float]]:
    """Stones from one end to the other, no further apart than ``spacing``."""
    length = float(np.hypot(x1 - x0, y1 - y0))
    count = int(np.ceil(length / spacing)) + 1
    return [(x0 + (x1 - x0) * k / (count - 1), y0 + (y1 - y0) * k / (count - 1)) for k in range(count)]


def setup(world, cfg) -> None:
    r, rng = world.rules, world.rng
    n = int(cfg["cells"])
    size = r.width / n
    walls = edges(n)
    state = np.zeros(len(walls), dtype=np.int64)
    index = {pair: e for e, pair in enumerate(walls)}
    # the walk: one passage into every cell
    start = int(rng.random() * n * n)
    seen = np.zeros(n * n, dtype=bool)
    seen[start] = True
    stack = [start]
    while stack:
        c = stack[-1]
        i, j = c % n, c // n
        nbrs = [d for d, ok in ((c + 1, i < n - 1), (c + n, j < n - 1), (c - 1, i > 0), (c - n, j > 0))
                if ok and not seen[d]]
        if not nbrs:
            stack.pop()
            continue
        d = nbrs[int(rng.random() * len(nbrs))]
        state[index[(min(c, d), max(c, d))]] = OPEN
        seen[d] = True
        stack.append(d)
    goal = chamber(n)
    for a in goal:  # the chamber: one room
        for b in goal:
            if (a, b) in index:
                state[index[(a, b)]] = OPEN
    loops, tunnels = float(cfg["loops"]), float(cfg["tunnels"])
    for e in range(len(walls)):
        if state[e] != WALL:
            continue
        u = rng.random()
        if u < loops:
            state[e] = OPEN
        elif u < loops + tunnels:
            state[e] = TUNNEL
    if float(cfg["doors"]) > 0.0:
        for e in range(len(walls)):
            if state[e] == OPEN and rng.random() < float(cfg["doors"]):
                state[e] = DOOR
    # the stones: walls and tunnels, then each door's
    wall_r, spacing, gap = float(cfg["wall_r"]), float(cfg["spacing"]), float(cfg["tunnel_gap"])
    rx, ry = [], []
    for e in range(len(walls)):
        x0, y0, x1, y1 = segment(n, size, e)
        if state[e] == WALL:
            rx_ry = run(x0, y0, x1, y1, spacing)
        elif state[e] == TUNNEL:  # a gap of ``gap`` between the stones' faces at the middle
            mx, my = (x0 + x1) / 2.0, (y0 + y1) / 2.0
            half = gap / 2.0 + wall_r
            ux, uy = (x1 - x0) / size, (y1 - y0) / size
            rx_ry = run(x0, y0, mx - ux * half, my - uy * half, spacing) + run(mx + ux * half, my + uy * half, x1, y1, spacing)
        else:
            continue
        for x, y in rx_ry:
            rx.append(x)
            ry.append(y)
    doors = [e for e in range(len(walls)) if state[e] == DOOR]
    door_first, door_count, home_x, home_y = [], [], [], []
    first_door_rock = len(world.rock_x) + len(rx)
    for e in doors:
        x0, y0, x1, y1 = segment(n, size, e)
        stones = run(x0, y0, x1, y1, spacing)
        door_first.append(first_door_rock + len(home_x))
        door_count.append(len(stones))
        for x, y in stones:
            home_x.append(x)
            home_y.append(y)
    world.rock_x = np.concatenate([world.rock_x, np.array(rx + home_x, dtype=np.float64)])
    world.rock_y = np.concatenate([world.rock_y, np.array(ry + home_y, dtype=np.float64)])
    world.rock_r = np.concatenate([world.rock_r, np.full(len(rx) + len(home_x), wall_r)])
    # the plants: one in some corridor cells, the garden in the chamber
    px, py = [], []
    for c in range(n * n):
        if c in goal:
            continue
        if rng.random() < float(cfg["corridor"]):
            x, y = _in_cell(rng, c, n, size, wall_r)
            px.append(x)
            py.append(y)
    garden_first = len(world.plant_x) + len(px)
    for k in range(int(cfg["garden"])):
        x, y = _in_cell(rng, goal[k % len(goal)], n, size, wall_r)
        px.append(x)
        py.append(y)
    world.plant_x = np.concatenate([world.plant_x, np.array(px, dtype=np.float64)])
    world.plant_y = np.concatenate([world.plant_y, np.array(py, dtype=np.float64)])
    world.plant_kind = np.concatenate([world.plant_kind, np.zeros(len(px), dtype=np.int64)])
    world.plant_energy = np.concatenate([world.plant_energy, np.full(len(px), float(r.plant_energy[0]))])
    world.plant_ripe_at = np.concatenate([world.plant_ripe_at, np.zeros(len(px), dtype=np.int64)])
    exits = np.zeros(n * n, dtype=np.int64)
    for e, (a, b) in enumerate(walls):
        if state[e] != WALL:
            exits[a] += 1
            exits[b] += 1
    m = int(cfg["minotaurs"])
    mcell = np.array([int(rng.random() * n * n) for _ in range(m)], dtype=np.int64)
    cap = len(world.alive)
    world.extra[NAME] = {
        "state": state, "exits": exits, "goal": np.array(goal, dtype=np.int64),
        "garden": np.array([garden_first, int(cfg["garden"])], dtype=np.int64),
        "doors": np.array(doors, dtype=np.int64), "door_first": np.array(door_first, dtype=np.int64),
        "door_count": np.array(door_count, dtype=np.int64), "door_x": np.array(home_x, dtype=np.float64),
        "door_y": np.array(home_y, dtype=np.float64), "door_open": np.zeros(len(doors), dtype=np.int64),
        "tunnel_used": np.zeros(len(walls), dtype=np.int64),
        "mx": (mcell % n + 0.5) * size, "my": (mcell // n + 0.5) * size, "mh": np.zeros(m),
        "mcell": mcell, "mnext": mcell.copy(), "mprev": np.full(m, -1, dtype=np.int64),
        "mrest": np.zeros(m, dtype=np.int64),
        # each slot: the uid it holds, its cell, goal arrivals, when it left the goal and first came,
        # its parent's experience (-1 a founder), a dead end's start, told lost, its following
        "who": np.full(cap, -1, dtype=np.int64), "cell": np.full(cap, -1, dtype=np.int64),
        "reached": np.zeros(cap, dtype=np.int64), "left_at": np.full(cap, -1, dtype=np.int64),
        "exp": np.full(cap, -1, dtype=np.int64), "dead_since": np.full(cap, -1, dtype=np.int64),
        "told": np.zeros(cap, dtype=np.int64), "streak": np.zeros(cap, dtype=np.int64),
        "used": np.zeros((cap, 2 * len(walls)), dtype=bool),
        "tally": np.zeros(len(TALLY), dtype=np.int64),
        "gen_n": np.zeros(GENS, dtype=np.int64), "gen_sum": np.zeros(GENS, dtype=np.int64)}


def _in_cell(rng, c: int, n: int, size: float, wall_r: float) -> tuple[float, float]:
    """A drawn place in cell ``c``, clear of its walls."""
    inner = size / 2.0 - wall_r - 0.5
    a = rng.random() * 2.0 * np.pi
    d = inner * rng.random()
    return float((c % n + 0.5) * size + d * np.cos(a)), float((c // n + 0.5) * size + d * np.sin(a))


def cell_of(n: int, size: float, x: float, y: float) -> int:
    i = min(n - 1, max(0, int(x / size)))
    j = min(n - 1, max(0, int(y / size)))
    return j * n + i


def _wall_between(n: int, a: int, b: int) -> int:
    """The wall between two cells side by side, or -1."""
    lo, hi = min(a, b), max(a, b)
    if hi == lo + 1 and lo // n == hi // n:
        return (lo // n) * (n - 1) + lo % n
    if hi == lo + n:
        return n * (n - 1) + lo
    return -1


def moment(world, slots, gained, pain, cfg) -> None:
    from ..world import GUARD

    f, r, rng = world.extra[NAME], world.rules, world.rng
    dt, tick = r.dt, int(world.tick)
    n = int(cfg["cells"])
    size = r.width / n
    tally = f["tally"]
    # the doors: open for door_open of every door_every seconds, their times spread out
    every = max(1, int(float(cfg["door_every"]) / dt))
    for d in range(len(f["doors"])):
        phase = (tick + d * every // max(1, len(f["doors"]))) % every
        want = 1 if phase < int(float(cfg["door_open"]) * every) else 0
        if want == f["door_open"][d]:
            continue
        f["door_open"][d] = want
        first, count = int(f["door_first"][d]), int(f["door_count"][d])
        for k in range(count):
            q = first + k
            home = int(f["door_first"][d]) - int(f["door_first"][0]) + k
            world.rock_x[q] = PARK if want else float(f["door_x"][home])
            world.rock_y[q] = PARK if want else float(f["door_y"][home])
        tally[T["doors"]] += 1
        x0, y0, x1, y1 = segment(n, size, int(f["doors"][d]))
        world.events.append({"what": "door", "door": d, "open": bool(want), "x": (x0 + x1) / 2.0, "y": (y0 + y1) / 2.0})
    # the garden moves now and then
    if float(cfg["move_every"]) > 0.0 and tick > 0 and tick % max(1, int(float(cfg["move_every"]) / dt)) == 0:
        c = int(rng.random() * n * n)
        f["goal"] = np.array([c], dtype=np.int64)
        first, count = int(f["garden"][0]), int(f["garden"][1])
        for k in range(count):
            x, y = _in_cell(rng, c, n, size, float(cfg["wall_r"]))
            world.plant_x[first + k], world.plant_y[first + k] = x, y
        world.events.append({"what": "garden", "cell": c, "x": (c % n + 0.5) * size, "y": (c // n + 0.5) * size})
    cells = [cell_of(n, size, float(world.x[s]), float(world.y[s])) for s in slots]
    _minotaurs(world, f, slots, cells, pain, cfg, n, size, GUARD)
    _track(world, f, slots, cells, cfg, n, size)


def _passable(f, n: int, a: int, b: int) -> bool:
    """Whether a minotaur goes from cell ``a`` to ``b``: an open passage, or a door standing open."""
    e = _wall_between(n, a, b)
    if e < 0:
        return False
    s = int(f["state"][e])
    if s == OPEN:
        return True
    if s == DOOR:
        return bool(f["door_open"][int(np.flatnonzero(f["doors"] == e)[0])])
    return False


def _minotaurs(world, f, slots, cells, pain, cfg, n: int, size: float, GUARD: int) -> None:
    r, rng = world.rules, world.rng
    dt, tick = r.dt, int(world.tick)
    step = float(cfg["mino_speed"]) * dt
    rad = float(cfg["mino_radius"])
    tally = f["tally"]
    for m in range(len(f["mx"])):
        if tick < f["mrest"][m]:
            continue
        mx, my = float(f["mx"][m]), float(f["my"][m])
        here = cell_of(n, size, mx, my)
        best, bd = -1, np.inf
        for i, s in enumerate(slots):
            if cells[i] != here or not world.alive[s] or world.life[s] <= 0.0:
                continue
            d = float(np.hypot(world.x[s] - mx, world.y[s] - my))
            if d < float(cfg["mino_sight"]) and d < bd:
                best, bd = i, d
        if best >= 0:  # it goes for the nearest in its cell
            s = int(slots[best])
            f["mh"][m] = np.arctan2(world.y[s] - my, world.x[s] - mx)
            if bd < rad + float(world.radius(s)) + 0.25:
                armour = min(0.95, float(world.gene("armour", s)) + (r.guard if world.action[s] == GUARD else 0.0))
                harm = float(cfg["mino_harm"]) * (1.0 - armour)
                world.life[s] -= harm
                pain[best] += harm / max(r.health, 1e-9)
                f["mrest"][m] = tick + int(float(cfg["mino_rest"]) / dt)
                killed = bool(world.life[s] <= 0.0)
                tally[T["gored"]] += 1
                tally[T["gored_killed"]] += int(killed)
                world.events.append({"what": "gored", "uid": int(world.uid[s]), "killed": killed,
                                     "x": float(world.x[s]), "y": float(world.y[s])})
                world.events.append({"what": "hurt", "uid": int(world.uid[s]), "harm": round(harm, 3),
                                     "by": "minotaur", "x": float(world.x[s]), "y": float(world.y[s])})
                continue
        else:  # it walks the corridors, cell by cell
            nxt = int(f["mnext"][m])
            tx, ty = (nxt % n + 0.5) * size, (nxt // n + 0.5) * size
            if float(np.hypot(tx - mx, ty - my)) < step:
                f["mx"][m], f["my"][m] = tx, ty
                mx, my = tx, ty
                prev = int(f["mcell"][m])
                f["mcell"][m] = nxt
                i, j = nxt % n, nxt // n
                ways = [d for d, ok in ((nxt + 1, i < n - 1), (nxt + n, j < n - 1), (nxt - 1, i > 0), (nxt - n, j > 0))
                        if ok and _passable(f, n, nxt, d)]
                back = [d for d in ways if d != prev]
                ways = back if back else ways
                if ways:
                    f["mprev"][m] = prev
                    f["mnext"][m] = ways[int(rng.random() * len(ways))]
                nxt = int(f["mnext"][m])
                tx, ty = (nxt % n + 0.5) * size, (nxt // n + 0.5) * size
            f["mh"][m] = np.arctan2(ty - my, tx - mx)
        f["mx"][m] = mx + step * np.cos(f["mh"][m])
        f["my"][m] = my + step * np.sin(f["mh"][m])
    if len(f["mx"]):  # those near a minotaur decide at once
        near = [int(s) for s in slots
                if any(np.hypot(world.x[s] - f["mx"][m], world.y[s] - f["my"][m]) < 5.0 for m in range(len(f["mx"])))]
        world.wake(np.array(near, dtype=np.int64))


def _track(world, f, slots, cells, cfg, n: int, size: float) -> None:
    """Each body followed from cell to cell: deaths, goal arrivals, trips, routes, the young."""
    r = world.rules
    dt, tick = r.dt, int(world.tick)
    tally = f["tally"]
    goal = set(int(c) for c in f["goal"])
    for s in range(len(f["who"])):  # bodies gone since the last moment: starved where?
        if f["who"][s] >= 0 and not world.alive[s]:
            if world.energy[s] <= 0.0 and world.life[s] > 0.0:
                tally[T["starved_goal" if int(f["cell"][s]) in goal else "starved_corridor"]] += 1
            f["who"][s] = -1
    living = {int(world.uid[s]): int(s) for s in slots}
    youth = world.youth()
    for i, s in enumerate(slots):
        s = int(s)
        uid = int(world.uid[s])
        now = int(cells[i])
        if f["who"][s] != uid:  # a new body: followed from here; a young one's parent's experience
            f["who"][s], f["cell"][s], f["reached"][s], f["left_at"][s] = uid, now, 0, -1
            f["dead_since"][s], f["told"][s], f["streak"][s] = -1, 0, 0
            f["used"][s, :] = False
            p = living.get(int(world.parent[s]), -1) if world.parent[s] >= 0 else -2
            if p == -2:
                f["exp"][s] = -1
            else:
                f["exp"][s] = 1 if p >= 0 and f["reached"][p] > 0 else 0
                tally[T["exp_born" if f["exp"][s] == 1 else "naive_born"]] += 1
            if now in goal:  # born in the garden: no way found, none counted
                f["reached"][s] = 1
                if f["exp"][s] >= 0:
                    tally[T["exp_born" if f["exp"][s] == 1 else "naive_born"]] -= 1
                    f["exp"][s] = -1
            continue
        was = int(f["cell"][s])
        if now == was:
            _dead_end(world, f, s, now, cfg, tick, dt)
            continue
        f["cell"][s] = now
        f["dead_since"][s], f["told"][s] = -1, 0
        e = _wall_between(n, was, now)
        if e >= 0:  # a step through a passage: one taken before?
            way = 2 * e + (0 if was < now else 1)
            tally[T["steps"]] += 1
            if f["used"][s, way]:
                tally[T["steps_again"]] += 1
            f["used"][s, way] = True
            if f["state"][e] == TUNNEL and not f["tunnel_used"][e]:
                f["tunnel_used"][e] = 1
                tally[T["shortcut"]] += 1
                world.events.append({"what": "shortcut", "uid": uid, "x": float(world.x[s]), "y": float(world.y[s])})
        age = tick - int(world.born[s])
        if world.parent[s] >= 0 and age * dt < youth:  # a young one going through the maze with its parent
            p = living.get(int(world.parent[s]), -1)
            if p >= 0 and float(np.hypot(world.x[p] - world.x[s], world.y[p] - world.y[s])) < float(cfg["near"]):
                f["streak"][s] += 1
                if f["streak"][s] == int(cfg["follow"]):
                    tally[T["follow"]] += 1
                    world.events.append({"what": "follow", "uid": uid, "parent": int(world.parent[s]),
                                         "x": float(world.x[s]), "y": float(world.y[s])})
            else:
                f["streak"][s] = 0
        if was in goal and now not in goal:
            f["left_at"][s] = tick
        elif now in goal and was not in goal:
            f["reached"][s] += 1
            if f["reached"][s] == 1:
                first = tally[T["first_n"]] == 0
                tally[T["first_n"]] += 1
                tally[T["first_sum"]] += age
                g = min(int(world.generation[s]), GENS - 1)
                f["gen_n"][g] += 1
                f["gen_sum"][g] += age
                if f["exp"][s] >= 0:
                    key = "exp" if f["exp"][s] == 1 else "naive"
                    tally[T[key + "_reached"]] += 1
                    tally[T[key + "_sum"]] += age
                world.events.append({"what": "goal", "uid": uid, "age": round(age * dt, 1), "first": bool(first),
                                     "x": float(world.x[s]), "y": float(world.y[s])})
            elif f["left_at"][s] >= 0:
                b = min(int(f["reached"][s]) - 2, 3)
                tally[T[f"trips_n{b}"]] += 1
                tally[T[f"trips_sum{b}"]] += tick - int(f["left_at"][s])


def _dead_end(world, f, s: int, c: int, cfg, tick: int, dt: float) -> None:
    """A hungry body that stays in a dead end: lost, once a stay."""
    if f["exits"][c] != 1 or world.energy[s] >= float(cfg["hungry"]) * float(world.store(np.array([s]))[0]):
        f["dead_since"][s] = -1
        return
    if f["dead_since"][s] < 0:
        f["dead_since"][s] = tick
    elif not f["told"][s] and tick - f["dead_since"][s] >= int(float(cfg["lost"]) / dt):
        f["told"][s] = 1
        f["tally"][T["lost"]] += 1
        world.events.append({"what": "lost", "uid": int(world.uid[s]), "x": float(world.x[s]), "y": float(world.y[s])})


def bodies(world, cfg) -> dict:
    """The minotaurs, for the eyes: big animals of their own dark red."""
    f = world.extra[NAME]
    m = len(f["mx"])
    return {"x": f["mx"], "y": f["my"], "r": np.full(m, float(cfg["mino_radius"])), "hue": np.full(m, HUE),
            "rgb": np.tile(COLOUR, (m, 1)), "far": np.full(m, float(cfg["mino_seen"]))}


def sense(world, slots, view, cfg) -> None:
    """A minotaur's steps in the ears, louder in the nearer ear."""
    from ..world import wrap

    f = world.extra[NAME]
    if not len(slots):
        return
    for m in range(len(f["mx"])):
        d = np.hypot(f["mx"][m] - world.x[slots], f["my"][m] - world.y[slots])
        loud = 0.6 * np.maximum(0.0, 1.0 - d / float(cfg["mino_reach"]))
        side = np.sin(wrap(np.arctan2(f["my"][m] - world.y[slots], f["mx"][m] - world.x[slots]) - world.heading[slots]))
        for ear, sign in ((0, 1.0), (1, -1.0)):
            view["ears"][:, ear, :] += (loud * (0.65 + 0.35 * sign * side))[:, None] * STEPS[None, :]


def draw(world, cfg):
    f = world.extra[NAME]
    n = int(cfg["cells"])
    size = world.rules.width / n
    walls = []
    for e in range(len(f["state"])):
        s = int(f["state"][e])
        if s == OPEN:
            continue
        x0, y0, x1, y1 = segment(n, size, e)
        kind = 0 if s == WALL else 1 if s == TUNNEL else 2
        walls.append([round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3), kind])
    tick = int(world.tick)
    return {"labyrinth": {
        "cells": n, "size": round(size, 4), "walls": walls, "goal": [int(c) for c in f["goal"]],
        "doors": [[int(e), int(o)] for e, o in zip(f["doors"], f["door_open"], strict=True)],
        "minotaurs": [[round(float(f["mx"][m]), 3), round(float(f["my"][m]), 3), round(float(f["mh"][m]), 3),
                       int(tick < int(f["mrest"][m]))] for m in range(len(f["mx"]))],
        "minotaur_radius": float(cfg["mino_radius"]), "tunnel_gap": float(cfg["tunnel_gap"])}}


def reading(world, cfg=None) -> dict:
    """The run's readings so far."""
    f = world.extra[NAME]
    t = {name: int(f["tally"][k]) for k, name in enumerate(TALLY)}
    dt = world.rules.dt

    def mean(total: int, count: int) -> float | None:
        return round(total * dt / count, 1) if count else None
    return {
        "first_reached": t["first_n"], "first_age_mean": mean(t["first_sum"], t["first_n"]),
        "trip_mean": [mean(t[f"trips_sum{b}"], t[f"trips_n{b}"]) for b in range(4)],
        "trips": [t[f"trips_n{b}"] for b in range(4)],
        "route_reuse": round(t["steps_again"] / t["steps"], 3) if t["steps"] else None, "steps": t["steps"],
        "young_experienced": {"born": t["exp_born"], "reached": t["exp_reached"], "age_mean": mean(t["exp_sum"], t["exp_reached"])},
        "young_naive": {"born": t["naive_born"], "reached": t["naive_reached"], "age_mean": mean(t["naive_sum"], t["naive_reached"])},
        "first_age_by_generation": [mean(int(f["gen_sum"][g]), int(f["gen_n"][g])) for g in range(GENS)],
        "first_by_generation": [int(v) for v in f["gen_n"]],
        "starved_corridor": t["starved_corridor"], "starved_goal": t["starved_goal"], "lost": t["lost"],
        "follow": t["follow"], "shortcut": t["shortcut"], "gored": t["gored"], "gored_killed": t["gored_killed"],
        "door_changes": t["doors"]}
