"""Tides and islands: an archipelago whose land bridges rise at low tide and flood at high tide.

Islands. ``islands`` discs of land (radius about ``island_r`` metres) on a ring around the middle
of the ground, ``ring`` of its shorter side from the middle. Everything else is sea. The world's
plants grow on the islands only, and the islands differ in food: each takes a share of the plants
between ``richest`` and ``poorest`` (in a drawn order), so one island feeds many and another few.

The tide. The sea rises and falls on a schedule: once every ``period`` seconds, from high (1) to
low (0) and back, evenly. A land bridge joins each island to the next around the ring
(``bridge_w`` metres wide), each at a height of its own between ``low_min`` and ``low_max``: it is
dry while the tide is below its height, so a lower bridge opens later and closes sooner.

The sea. A body in the sea swims: it moves at ``swim`` of its pace, spends ``drain`` energy a
second more and feels ``pain`` a second. After ``breath`` seconds in the water it begins to drown:
it loses ``drown`` of a start body's health (``rules.health``) a second, so a long swim kills. Its eyes see the sea ``look``
metres ahead on each ray that meets nothing nearer.

Nothing here tells an animal when to cross. The scenario keeps the readings of a run
(``reading``): crossings from island to island (dry, or with a swim), starts onto a bridge and
those made late (``late`` seconds or less before it floods), bodies caught on a bridge as it
floods, drownings, families split by the tide (a parent and its young on two islands as the last
bridge floods), and how many live on each island.

Events: ``tide`` (``phase``: low as the first bridge opens, high as the last floods), ``bridge``
(``bridge``, ``open``), ``crossing`` (``uid``, ``from``, ``to``, ``swam``), ``caught`` (``uid``,
``bridge``), ``drowned`` (``uid``) and ``split`` (``uid`` the parent, ``young``, ``a``, ``b`` their
islands).

Its draws, all in ``setup``: ``rng.random()`` for the ring's turn, then for each island
``rng.random()`` twice (its distance from the middle, its radius); for each bridge
``rng.random()`` (its height); for each island ``rng.random()`` (its place in the food order);
then for each of the world's plants ``rng.random()`` three times (its island, an angle, a
distance). ``moment`` draws nothing."""
from __future__ import annotations

import numpy as np

NAME = "tides"
KEYS = {"islands": 4, "island_r": 6.0, "ring": 0.26, "bridge_w": 3.0, "low_min": 0.35, "low_max": 0.7,
        "period": 240.0, "richest": 2.0, "poorest": 0.4, "swim": 0.4, "drain": 0.15, "pain": 0.4,
        "breath": 10.0, "drown": 0.08, "look": 2.0, "late": 8.0}
WATER = np.array([0.12, 0.32, 0.62])  # the sea as the eyes get it
TALLY = ("crossings", "swam", "starts", "late_starts", "caught", "drowned", "splits", "swims", "lows")
T = {name: k for k, name in enumerate(TALLY)}


def setup(world, cfg) -> None:
    r, rng = world.rules, world.rng
    n = max(2, int(cfg["islands"]))
    side = min(r.width, r.height)
    turn = rng.random() * 2.0 * np.pi
    cx, cy, cr = np.zeros(n), np.zeros(n), np.zeros(n)
    for k in range(n):
        a = turn + 2.0 * np.pi * k / n
        d = float(cfg["ring"]) * side * (0.9 + 0.2 * rng.random())
        cr[k] = float(cfg["island_r"]) * (0.85 + 0.3 * rng.random())
        cx[k] = r.width / 2.0 + d * np.cos(a)
        cy[k] = r.height / 2.0 + d * np.sin(a)
    nb = 1 if n == 2 else n
    ba = np.arange(nb, dtype=np.int64)
    bb = (ba + 1) % n
    height = np.zeros(nb)
    for k in range(nb):
        height[k] = float(cfg["low_min"]) + (float(cfg["low_max"]) - float(cfg["low_min"])) * rng.random()
    order = np.array([rng.random() for _ in range(n)])
    rank = np.argsort(np.argsort(order, kind="stable"), kind="stable")
    food = float(cfg["richest"]) + (float(cfg["poorest"]) - float(cfg["richest"])) * rank / max(1, n - 1)
    cum = np.cumsum(food)
    for q in range(len(world.plant_x)):
        u = rng.random() * float(cum[-1])
        j = int(np.searchsorted(cum, u, side="right"))
        j = min(j, n - 1)
        a = rng.random() * 2.0 * np.pi
        d = 0.85 * cr[j] * np.sqrt(rng.random())
        world.plant_x[q] = float(np.clip(cx[j] + d * np.cos(a), 0.5, r.width - 0.5))
        world.plant_y[q] = float(np.clip(cy[j] + d * np.sin(a), 0.5, r.height - 0.5))
    cap = len(world.alive)
    world.extra[NAME] = {
        "cx": cx, "cy": cy, "cr": cr, "food": food,
        "ba": ba, "bb": bb, "height": height,
        "open": np.zeros(nb, dtype=np.int64),
        # each slot: the uid it holds, its last island, where it stood, since when it is in the
        # sea (-1 dry), whether it swam since it left its island, the bridge it started on
        "who": np.full(cap, -1, dtype=np.int64), "island": np.full(cap, -1, dtype=np.int64),
        "px": np.zeros(cap), "py": np.zeros(cap), "wet": np.full(cap, -1, dtype=np.int64),
        "swam": np.zeros(cap, dtype=np.int64), "on": np.full(cap, -1, dtype=np.int64),
        "gone": np.full(cap, -1, dtype=np.int64),
        "tally": np.zeros(len(TALLY), dtype=np.int64)}


def period_moments(world, cfg) -> int:
    return max(2, int(float(cfg["period"]) / world.rules.dt))


def level(world, cfg, tick: int | None = None) -> float:
    """The tide: 1 at high water, 0 at low, evenly down and up again over ``period``."""
    period = period_moments(world, cfg)
    p = int(world.tick if tick is None else tick) % period
    return abs(2.0 * p / period - 1.0)


def island_of(f, x: float, y: float) -> int:
    """The island under a place, or -1."""
    for k in range(len(f["cx"])):
        if np.hypot(x - f["cx"][k], y - f["cy"][k]) < f["cr"][k]:
            return k
    return -1


def bridge_of(f, x: float, y: float, width: float) -> int:
    """The bridge whose band holds a place (open or not), or -1."""
    for k in range(len(f["ba"])):
        a, b = int(f["ba"][k]), int(f["bb"][k])
        ax, ay, bx, by = f["cx"][a], f["cy"][a], f["cx"][b], f["cy"][b]
        dx, dy = bx - ax, by - ay
        t = float(np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0.0, 1.0))
        if np.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= 0.5 * width:
            return k
    return -1


def dry(world, f, cfg, x: float, y: float, lvl: float) -> bool:
    """Whether a place is land at the tide ``lvl``: an island, or a bridge above the water."""
    if island_of(f, x, y) >= 0:
        return True
    k = bridge_of(f, x, y, float(cfg["bridge_w"]))
    return k >= 0 and lvl < float(f["height"][k])


def land(world, x: float, y: float, cfg) -> bool:
    """A place bodies may be put (``World._free_place``): land at this moment's tide."""
    return dry(world, world.extra[NAME], cfg, x, y, level(world, cfg))


def moment(world, slots, gained, pain, cfg) -> None:
    f, r = world.extra[NAME], world.rules
    dt, tick = r.dt, int(world.tick)
    tally = f["tally"]
    lvl = level(world, cfg)
    period = period_moments(world, cfg)
    width = float(cfg["bridge_w"])
    # the bridges: one opens as the tide falls below it, floods as it rises above
    was_open = f["open"].copy()
    for k in range(len(f["ba"])):
        now = 1 if lvl < float(f["height"][k]) else 0
        if now != int(f["open"][k]):
            f["open"][k] = now
            a, b = int(f["ba"][k]), int(f["bb"][k])
            world.events.append({"what": "bridge", "bridge": k, "open": bool(now),
                                 "x": float((f["cx"][a] + f["cx"][b]) / 2), "y": float((f["cy"][a] + f["cy"][b]) / 2)})
    if not was_open.any() and f["open"].any():
        tally[T["lows"]] += 1
        world.events.append({"what": "tide", "phase": "low", "level": round(lvl, 3)})
    closing = [k for k in range(len(f["ba"])) if was_open[k] and not f["open"][k]]
    last_flood = bool(was_open.any() and not f["open"].any())
    swim, breath = float(cfg["swim"]), int(float(cfg["breath"]) / dt)
    drown = float(cfg["drown"]) * dt
    late = int(float(cfg["late"]) / dt)
    for i, s in enumerate(slots):
        s = int(s)
        uid = int(world.uid[s])
        if f["who"][s] != uid:  # a new body in this slot: followed from here
            f["who"][s] = uid
            f["island"][s] = island_of(f, float(world.x[s]), float(world.y[s]))
            f["px"][s], f["py"][s] = float(world.x[s]), float(world.y[s])
            f["wet"][s], f["swam"][s], f["on"][s] = -1, 0, -1
        x, y = float(world.x[s]), float(world.y[s])
        if not dry(world, f, cfg, x, y, lvl):  # in the sea: it swims, slowly
            x = f["px"][s] + (x - f["px"][s]) * swim
            y = f["py"][s] + (y - f["py"][s]) * swim
            world.x[s], world.y[s] = x, y
        isl = island_of(f, x, y)
        wet = not dry(world, f, cfg, x, y, lvl)
        k = bridge_of(f, x, y, width) if isl < 0 else -1
        if wet:
            if f["wet"][s] < 0:
                f["wet"][s] = tick
                tally[T["swims"]] += 1
            f["swam"][s] = 1
            gained[i] -= float(cfg["drain"]) * dt
            pain[i] += float(cfg["pain"]) * dt
            if tick - f["wet"][s] >= breath:
                world.life[s] -= drown * float(r.health)
                if world.life[s] <= 0.0 and f["gone"][s] != uid:  # once a body
                    f["gone"][s] = uid
                    tally[T["drowned"]] += 1
                    world.events.append({"what": "drowned", "uid": uid, "x": x, "y": y})
        else:
            f["wet"][s] = -1
        if k >= 0 and k in closing:  # the bridge floods under it
            tally[T["caught"]] += 1
            world.events.append({"what": "caught", "uid": uid, "bridge": k, "x": x, "y": y})
        if isl < 0 and not wet and k >= 0 and f["on"][s] != k and f["island"][s] >= 0:
            # a start onto a bridge from an island: late if it floods soon
            f["on"][s] = k
            tally[T["starts"]] += 1
            p = tick % period
            closes = int(0.5 * period * (1.0 + float(f["height"][k])))
            if 0 <= closes - p <= late:
                tally[T["late_starts"]] += 1
        if isl >= 0:
            if f["island"][s] >= 0 and isl != f["island"][s]:
                tally[T["crossings"]] += 1
                tally[T["swam"]] += int(f["swam"][s])
                world.events.append({"what": "crossing", "uid": uid, "from": int(f["island"][s]), "to": isl,
                                     "swam": bool(f["swam"][s]), "x": x, "y": y})
            f["island"][s], f["swam"][s], f["on"][s] = isl, 0, -1
        f["px"][s], f["py"][s] = x, y
    if last_flood:  # high water: families the tide has split
        tally_split(world, f, slots)
        world.events.append({"what": "tide", "phase": "high", "level": round(lvl, 3)})


def tally_split(world, f, slots) -> None:
    """Each parent and its young on two different islands as the last bridge floods."""
    where = {}
    for s in slots:
        if world.alive[s]:
            where[int(world.uid[s])] = (int(s), int(f["island"][s]))
    told = 0
    for s in slots:
        if not world.alive[s]:
            continue
        p = int(world.parent[s])
        if p in where:
            a = where[p][1]
            b = int(f["island"][s])
            if a >= 0 and b >= 0 and a != b:
                f["tally"][T["splits"]] += 1
                if told < 3:
                    told += 1
                    world.events.append({"what": "split", "uid": p, "young": int(world.uid[s]), "a": a, "b": b,
                                         "x": float(world.x[s]), "y": float(world.y[s])})


def sense(world, slots, view, cfg) -> None:
    """The sea on the rays that meet nothing within ``look`` metres and find water there."""
    f = world.extra[NAME]
    if not len(slots):
        return
    lvl = level(world, cfg)
    look = float(cfg["look"])
    lit = 0.35 + 0.65 * world.light()
    for i, s in enumerate(slots):
        for j in range(view["angle"].shape[1]):
            if not view["dist"][i, j] > look:
                continue
            a = view["angle"][i, j]
            px = world.x[s] + look * np.cos(a)
            py = world.y[s] + look * np.sin(a)
            if not dry(world, f, cfg, float(px), float(py), lvl):
                view["colour"][i, j] = WATER * lit * view["dark"][i] * 0.6 + 0.4 * view["colour"][i, j]


def draw(world, cfg):
    f = world.extra[NAME]
    lvl = level(world, cfg)
    period = period_moments(world, cfg)
    p = int(world.tick) % period
    dt = world.rules.dt
    return {"tides": {
        "level": round(lvl, 4), "period": float(cfg["period"]), "phase": round(p * dt, 2),
        "islands": [[round(float(f["cx"][k]), 3), round(float(f["cy"][k]), 3), round(float(f["cr"][k]), 3),
                     round(float(f["food"][k]), 3)] for k in range(len(f["cx"]))],
        "bridges": [[int(f["ba"][k]), int(f["bb"][k]), round(float(f["height"][k]), 4), bool(f["open"][k])]
                    for k in range(len(f["ba"]))],
        "width": float(cfg["bridge_w"])}}


def reading(world, cfg=None) -> dict:
    """The run's readings so far, from the scenario's tallies (``TALLY``), and how many live on each
    island now."""
    f = world.extra[NAME]
    t = {name: int(f["tally"][k]) for k, name in enumerate(TALLY)}
    on = np.zeros(len(f["cx"]), dtype=np.int64)
    for s in np.flatnonzero(world.alive):
        k = island_of(f, float(world.x[s]), float(world.y[s]))
        if k >= 0:
            on[k] += 1
    return {**t, "late_share": round(t["late_starts"] / t["starts"], 3) if t["starts"] else None,
            "swam_share": round(t["swam"] / t["crossings"], 3) if t["crossings"] else None,
            "on_islands": on.tolist(), "food": [round(float(v), 3) for v in f["food"]]}


def stage(world) -> None:
    """A staged world for the port's gate (``world_replay.py record --stage tides``): the clock set
    a few seconds before the first bridge floods; on each bridge two bodies in its middle and one
    a metre short of the island it leads to, walking that way; a parent on the first island and its
    young on the second; the rest where they stood. No draw."""
    f = world.extra[NAME]
    cfg = {**KEYS, **(world.rules.scenarios.get(NAME) or {})}
    period = period_moments(world, cfg)
    world.tick = int(0.5 * period * (1.0 + float(f["height"].min()))) - 40
    living = [int(s) for s in np.flatnonzero(world.alive)]
    k = 0
    for b in range(len(f["ba"])):
        a, c = int(f["ba"][b]), int(f["bb"][b])
        ax, ay, cx, cy = f["cx"][a], f["cy"][a], f["cx"][c], f["cy"][c]
        h = float(np.arctan2(cy - ay, cx - ax))
        length = float(np.hypot(cx - ax, cy - ay))
        for t in (0.45, 0.55, (length - f["cr"][c] - 1.0) / length):
            if k >= len(living):
                return
            s = living[k]
            k += 1
            world.x[s], world.y[s], world.heading[s] = ax + t * (cx - ax), ay + t * (cy - ay), h
    if k + 1 < len(living):
        p, y = living[k], living[k + 1]
        world.x[p], world.y[p] = float(f["cx"][0]), float(f["cy"][0])
        world.x[y], world.y[y] = float(f["cx"][1]), float(f["cy"][1])
        world.parent[y] = world.uid[p]
