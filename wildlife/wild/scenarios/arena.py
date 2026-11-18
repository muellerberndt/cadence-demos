"""The arena: species from files (wild/species.py) put together on one ground, each from its own
corner, until one is left or the time is up.

The world's founders are the species' samples, each species in a square of its own (``zone`` of the
ground's shorter side) at a corner: the first and the second at opposite corners, the third and
the fourth at the other two (``wild.arena.place``). Every animal is of its species' lineage
(``extra/lineage``), and so are its young. A preset for the arena turns ``tallies`` on (each
animal's young, kills, the last that bit it) and usually ``species_mate`` off (two species bear no
young together).

Nothing here tells an animal what to do with another species. The scenario keeps the standings
(``reading``): for each species, how many live now, the most that ever lived at once, its young
born, the kills its animals made (``tallies``: each animal's, added to its species at every moment
it lives), and the moment its last animal died. The
match ends when one species is left (or none), or at ``minutes`` world minutes; the species with
the most alive wins, then the one with the most young.

Events: ``contact`` (``a``, ``b``: two species' animals within ``contact`` metres for the first
time), ``last`` (``lineage``, ``uid``: a species' last animal died), ``over`` (``winner``, the
standings). The world's bites across species are ``raid`` events (``uid``, ``victim``, ``by``,
``on``, ``killed``).

Its draws: none (``wild.arena.place`` draws the founders' places after the world is made)."""
from __future__ import annotations

import numpy as np

NAME = "arena"
KEYS = {"minutes": 30.0, "zone": 0.3, "contact": 6.0}
TALLY = ("alive", "peak", "young", "kills", "last_seen", "out_at")


def setup(world, cfg) -> None:
    cap = len(world.alive)
    world.extra[NAME] = {"table": np.zeros((0, len(TALLY)), dtype=np.int64),
                         "contact": np.zeros((0, 0), dtype=np.int64),
                         "last_uid": np.zeros(0, dtype=np.int64),
                         "over": np.array([0, -1], dtype=np.int64),  # over, its moment
                         # each slot: the uid it holds, its young and kills already counted
                         "who": np.full(cap, -1, dtype=np.int64), "young": np.zeros(cap, dtype=np.int64),
                         "kills": np.zeros(cap, dtype=np.int64)}


def start(world) -> None:
    """The standings' rows, once the species are placed (``wild.arena.place``)."""
    k = len(world.extra["lineage"]["id"])
    a = world.extra[NAME]
    a["table"] = np.zeros((k, len(TALLY)), dtype=np.int64)
    a["table"][:, TALLY.index("out_at")] = -1
    a["contact"] = np.zeros((k, k), dtype=np.int64)
    a["last_uid"] = np.full(k, -1, dtype=np.int64)


def moment(world, slots, gained, pain, cfg) -> None:
    a = world.extra[NAME]
    if "lineage" not in world.extra or not len(a["table"]) or a["over"][0]:
        return
    tick = int(world.tick)
    of = world.extra["lineage"]["of"]
    table = a["table"]
    k = len(table)
    alive = np.zeros(k, dtype=np.int64)
    col = {name: j for j, name in enumerate(TALLY)}
    tally = world.extra.get("tally")
    for s in slots:
        if world.alive[s] and of[s] >= 0:
            alive[of[s]] += 1
            a["last_uid"][of[s]] = world.uid[s]
            if tally is not None:  # its young and kills since the last moment, to its species
                if a["who"][s] != world.uid[s]:
                    a["who"][s], a["young"][s], a["kills"][s] = world.uid[s], 0, 0
                table[of[s], col["young"]] += tally["young"][s] - a["young"][s]
                table[of[s], col["kills"]] += tally["kills"][s] - a["kills"][s]
                a["young"][s], a["kills"][s] = tally["young"][s], tally["kills"][s]
    for j in range(k):
        if table[j, col["alive"]] > 0 and alive[j] == 0 and table[j, col["out_at"]] < 0:
            table[j, col["out_at"]] = tick
            world.events.append({"what": "last", "lineage": j, "uid": int(a["last_uid"][j])})
        table[j, col["alive"]] = alive[j]
        if alive[j] > table[j, col["peak"]]:
            table[j, col["peak"]] = alive[j]
        if alive[j] > 0:
            table[j, col["last_seen"]] = tick
    # the first contacts between two species
    near = float(cfg["contact"])
    for i in range(k):
        for j in range(i + 1, k):
            if a["contact"][i, j]:
                continue
            si = [int(s) for s in slots if of[s] == i]
            sj = [int(s) for s in slots if of[s] == j]
            hit = None
            for p in si:
                for q in sj:
                    if np.hypot(world.x[p] - world.x[q], world.y[p] - world.y[q]) < near:
                        hit = (p, q)
                        break
                if hit is not None:
                    break
            if hit is not None:
                a["contact"][i, j] = a["contact"][j, i] = 1
                p, q = hit
                world.events.append({"what": "contact", "a": i, "b": j, "uid": int(world.uid[p]), "other": int(world.uid[q]),
                                     "x": float((world.x[p] + world.x[q]) / 2), "y": float((world.y[p] + world.y[q]) / 2)})
    left = int((alive > 0).sum())
    end = int(float(cfg["minutes"]) * 60.0 / world.rules.dt)
    if left <= 1 or tick >= end:
        a["over"][0], a["over"][1] = 1, tick
        world.events.append({"what": "over", "winner": winner(world), "seconds": round(tick * world.rules.dt, 1)})


def winner(world) -> int:
    """The species with the most alive, then the most young, then the latest seen; -1 for none."""
    table = world.extra[NAME]["table"]
    if not len(table):
        return -1
    col = {name: j for j, name in enumerate(TALLY)}
    best, key = -1, None
    for j in range(len(table)):
        k = (int(table[j, col["alive"]]), int(table[j, col["young"]]), int(table[j, col["last_seen"]]))
        if key is None or k > key:
            best, key = j, k
    return best


def draw(world, cfg):
    a = world.extra[NAME]
    if not len(a["table"]):
        return {"arena": {"over": bool(a["over"][0])}}
    col = {name: j for j, name in enumerate(TALLY)}
    dt = world.rules.dt
    return {"arena": {"over": bool(a["over"][0]), "minutes": float(cfg["minutes"]),
                      "alive": [int(v) for v in a["table"][:, col["alive"]]],
                      "peak": [int(v) for v in a["table"][:, col["peak"]]],
                      "out": [round(float(v) * dt, 1) if v >= 0 else None for v in a["table"][:, col["out_at"]]],
                      "winner": winner(world) if a["over"][0] else None}}


def reading(world, cfg=None) -> dict:
    """The standings: each species' name, alive, peak, young born, kills, last
    seen (world seconds), and whether the match is over and who won."""
    from ..species import name_of

    a = world.extra[NAME]
    lin = world.extra.get("lineage")
    if lin is None or not len(a["table"]):
        return {"standings": [], "over": False}
    col = {name: j for j, name in enumerate(TALLY)}
    dt = world.rules.dt
    rows = []
    for j in range(len(a["table"])):
        rows.append({"name": name_of(lin["name"][j]), "id": format(int(lin["id"][j]), "012x"),
                     "alive": int(a["table"][j, col["alive"]]), "peak": int(a["table"][j, col["peak"]]),
                     "young": int(a["table"][j, col["young"]]), "kills": int(a["table"][j, col["kills"]]),
                     "last_seen": round(float(a["table"][j, col["last_seen"]]) * dt, 1)})
    return {"standings": rows, "over": bool(a["over"][0]),
            "winner": winner(world) if a["over"][0] else None,
            "seconds": round(float(a["over"][1]) * dt, 1) if a["over"][0] else None}
