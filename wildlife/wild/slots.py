"""A world of any preset started from species slots: each slot is the preset's own founders
(``{"generated": true, "name", "hue"}``) or a species file (``{"species": bytes, "name", "hue",
"founders"}``), and every slot is a species of the world (``extra/lineage``).

A file's slot is a fork: a lineage of its own (``species.fork_id`` of the file's id, the seed and
the slot), its ``parent`` the file's id, the name given. A generated slot's lineage has its own id
(``fork_id`` of "generated") and no parent.

The world is made from the preset's rules with as many founders as the slots bring (a generated
slot the preset's ``founders``, a file its sample or ``founders`` of it); the files' animals take
the first founder slots, in slot order, and the generated founders the last (so a preset's hunters,
the last founders, stay its own). Each file animal takes its sample's genome, kind, diet and
generation, keeps the uid and place the world gave it, and its mind's core entry takes that uid.
With more than one slot each species then moves to its own part of the ground: slot ``k`` of
``n`` takes the turn ``k / n`` to ``(k + 1) / n`` round the ground's middle, and each of its
animals, in order, the first of up to 60 places drawn by ``World._free_place`` that lies in that
turn (the last drawn where none does). With one slot the world's own places stand.

Each animal's tallies are kept (``rules.tallies``). The same preset, seed and slots give the same
world in Python and the crate (``wild_world_species``; the tab's ``wild_tab_species`` after
``wild_tab_make`` of ``slot_rules``).
"""
from __future__ import annotations

from typing import Any

import numpy as np

from . import genes as G
from . import species as SP
from .world import Rules, World

TRIES = 60


def counts_of(rules: dict[str, Any], slots: list[dict[str, Any]], sps: list[dict[str, Any] | None]) -> list[int]:
    """How many founders each slot brings."""
    out = []
    for slot, sp in zip(slots, sps, strict=True):
        if sp is None:
            out.append(int(rules.get("founders", Rules().founders)))
        else:
            n = len(sp["genome"])
            out.append(max(1, min(int(slot.get("founders") or n), n)))
    return out


def slot_rules(rules: dict[str, Any], counts: list[int]) -> dict[str, Any]:
    """The preset's rules with as many founders as the slots bring, and room for them."""
    out = {k: (list(v) if isinstance(v, tuple) else v) for k, v in rules.items()}
    out["founders"] = int(sum(counts))
    out["cap"] = max(int(out.get("cap", Rules().cap)), out["founders"] + 10)
    out["tallies"] = True
    return out


def ids_of(slots: list[dict[str, Any]], sps: list[dict[str, Any] | None], seed: int) -> list[tuple[str, str | None]]:
    """Each slot's lineage id and parent."""
    return [(SP.fork_id("generated" if sp is None else sp["meta"]["id"], seed, k), None if sp is None else sp["meta"]["id"])
            for k, (slot, sp) in enumerate(zip(slots, sps, strict=True))]


def open_species(rules: dict[str, Any], seed: int, slots: list[dict[str, Any]]) -> tuple[World, dict[int, bytes]]:
    """``start``, as the page and the server name it."""
    return start(rules, seed, slots)


def start(rules: dict[str, Any], seed: int, slots: list[dict[str, Any]]) -> tuple[World, dict[int, bytes]]:
    """The world of a preset's ``rules`` started from ``slots``: the world and each file animal's
    mind's core entry by its uid."""
    sps = [None if s.get("generated") else SP.read_species(s["species"]) for s in slots]
    counts = counts_of(rules, slots, sps)
    given = slot_rules(rules, counts)
    world = World(Rules(**{k: (tuple(v) if isinstance(v, list) else v) for k, v in given.items()}), seed=int(seed))
    entries = place(world, slots, sps, counts)
    return world, entries


def place(world: World, slots: list[dict[str, Any]], sps: list[dict[str, Any] | None], counts: list[int]) -> dict[int, bytes]:
    """The slots in the world's founders (see the module); gives each file animal's mind's core
    entry by its uid."""
    from . import cores

    ids = ids_of(slots, sps, world.seed)
    for k, slot in enumerate(slots):
        SP.add_lineage(world, ids[k][0], str(slot.get("name") or ""), float(slot.get("hue", 0.0)), ids[k][1])
    living = [int(s) for s in np.flatnonzero(world.alive)]
    order = [k for k, sp in enumerate(sps) if sp is not None] + [k for k, sp in enumerate(sps) if sp is None]
    which: list[tuple[int, int, int]] = []  # (slot, its animal, the world's slot), slot by slot
    at = 0
    for k in order:
        for i in range(counts[k]):
            which.append((k, i, living[at]))
            at += 1
    entries: dict[int, bytes] = {}
    r = world.rules
    for k, i, s in which:
        world.extra["lineage"]["of"][s] = k
        sp = sps[k]
        if sp is None:
            continue
        world.genome[s] = sp["genome"][i]
        world.mind[s] = int(sp["mind"][i])
        world.species[s] = int(sp["species"][i])
        world.generation[s] = int(sp["generation"][i])
        world.life[s] = r.health * float(world.gene("size", s))
        if sp.get("cores") is not None:  # (a check of the placing alone has no minds)
            entries[int(world.uid[s])] = cores.with_uid(sp["cores"][i], int(world.uid[s]))
    if len(slots) > 1:  # each species to its own part of the ground
        n = len(slots)
        for k, _, s in sorted(which, key=lambda w: (w[0], w[1])):
            x, y = world.x[s], world.y[s]
            for _ in range(TRIES):
                x, y = world._free_place(room=0.3 * float(G.value(world.genome[s], "size")) + 0.02)
                turn = (np.arctan2(y - r.height / 2.0, x - r.width / 2.0) / (2.0 * np.pi)) % 1.0
                if k / n <= turn < (k + 1) / n:
                    break
            world.x[s], world.y[s] = x, y
    world.founder_genomes = world.genome[world.alive].copy()
    world.founder_minds = world.mind[world.alive].copy()
    world.founder_species = world.species[world.alive].copy()
    world._eyes = {}
    return entries
