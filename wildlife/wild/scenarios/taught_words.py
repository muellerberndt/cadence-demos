"""Taught words: a TAUGHT vocabulary, off by default (the owner asked for it; it is a lesson the
world gives, not a language the animals found).

A small fixed vocabulary for each lineage (``lineage_of``: the arena's lineage tag, else the
species), one word a concept, made of the voice's own syllables so the calls sound as before: ``food``, ``beast`` (danger), ``where`` ("where are you?"), ``here`` (its answer),
``mate`` and ``young``; and a name for each animal, a signature word drawn at its birth, which its
parents use to call it. Words are drawn from the world's seed (and the lineage), two syllables
each; two lineages that meet have different words for the same thing, and a word of another
lineage means nothing to a listener.

When a concept is salient for an animal (a beast within 8 m; its own young one's "where?" or its
own name just heard: "here"; a young one far from its parent: "where"; a parent whose young is
far: the young one's name; ripe food within reach; its partner near; its young near), its mind
takes a naming lesson through ``live(lesson=)``: the action ``call`` as the target, of weight
``strength``, and says the concept's word with probability ``strength`` (else a word of its own).
An animal that hears a word of the vocabulary (or its own name) takes a listening lesson of
weight ``listen``: the response that goes with it (``walk`` to food, a partner, young, "here";
``run`` from a beast; ``call`` back to "where?" or to its own name). A concept is said again
after ``again`` seconds at the soonest. The young learn the words as everyone does: by these
lessons, from their parents' calls and their own.

The world's requests carry what the mind needs (``taught``: the word to say, the concept, the
lesson's action and weight); the minds in Python take it (the crate's minds do not yet).
"""
from __future__ import annotations

from typing import Any

import numpy as np

NAME = "taught_words"
KEYS = {"strength": 1.0, "listen": 1.0, "again": 3.0, "names": True}
CONCEPTS = ("food", "beast", "where", "here", "mate", "young")
RESPONSE = {"food": "walk", "beast": "run", "where": "call", "here": "walk", "mate": "walk",
            "young": "walk", "name": "call"}


def lineage_of(world: Any, slot: int) -> int:
    """The lineage an animal speaks for: the world's lineage tag where it keeps one (the species
    of a file, groups that meet in an arena: ``extra["lineage"]["of"]``), else its species. Each
    lineage has words of its own."""
    lineage = world.extra.get("lineage")
    if lineage is not None and lineage["of"][slot] >= 0:
        return int(lineage["of"][slot])
    return int(world.species[slot])


def _words(seed: int, lineage: int = 0) -> dict[str, list[int]]:
    """A lineage's vocabulary: two syllables a concept, drawn from the world's seed and the
    lineage (``integers`` of NumPy's PCG64 seeded with [seed, 4242, lineage])."""
    from ..world import SYLLABLES

    rng = np.random.default_rng([int(seed), 4242, int(lineage)])
    out: dict[str, list[int]] = {}
    used: set[tuple[int, ...]] = set()
    for c in CONCEPTS:
        while True:
            w = tuple(int(v) for v in rng.integers(0, SYLLABLES, 2))
            if w not in used:
                break
        used.add(w)
        out[c] = list(w)
    return out


def words_of(world: Any, lineage: int) -> dict[str, list[int]]:
    """A lineage's vocabulary (drawn from the seed each time: a word is a function of the world's
    seed and the lineage, kept nowhere)."""
    cache = world.__dict__.setdefault("_talk_words", {})
    if lineage not in cache:
        cache[lineage] = _words(world.seed, lineage)
    return cache[lineage]


def name_of(world: Any, uid: int, lineage: int) -> list[int]:
    """An animal's signature word: two syllables from the world's seed and its uid, never a word
    of its lineage's vocabulary."""
    from ..world import SYLLABLES

    rng = np.random.default_rng([int(world.seed), int(uid), 77])
    taken = {tuple(w) for w in words_of(world, lineage).values()}
    while True:
        w = [int(v) for v in rng.integers(0, SYLLABLES, 2)]
        if tuple(w) not in taken:
            return w


# the talk's state, a row a slot (``world.extra["talk"]``, in a population file and the crate's
# state): the uid whose row it is, the word it heard last (its notes, its speaker, its moment),
# the moment it last took a word as heard, and the moment it last said each concept
TALK = "talk"
SAID = (*CONCEPTS, "name")


def talk_setup(world: Any) -> None:
    from ..world import NOTES

    if TALK in world.extra:
        return
    cap = len(world.uid)
    world.extra[TALK] = {"owner": np.full(cap, -1, dtype=np.int64),
                         "heard_word": np.full((cap, NOTES), -1, dtype=np.int64),
                         "heard_from": np.full(cap, -1, dtype=np.int64),
                         "heard_at": np.full(cap, -1, dtype=np.int64),
                         "listened_at": np.full(cap, -1, dtype=np.int64),
                         "said_at": np.full((cap, len(SAID)), -1, dtype=np.int64)}


def _row(world: Any, slot: int) -> dict[str, Any]:
    """The talk's arrays with ``slot``'s row its animal's (a slot a newborn took starts afresh)."""
    t = world.extra[TALK]
    if t["owner"][slot] != world.uid[slot]:
        t["owner"][slot] = world.uid[slot]
        t["heard_word"][slot] = -1
        t["heard_from"][slot] = t["heard_at"][slot] = t["listened_at"][slot] = -1
        t["said_at"][slot] = -1
    return t


def heard(world: Any, who: Any, notes: Any, caller: int) -> None:
    """``World._hear``: the listeners ``who`` heard the word ``notes`` of the slot ``caller``."""
    from ..world import NOTES

    word = [int(v) for v in notes if v >= 0][:NOTES]
    for s in who:
        t = _row(world, int(s))
        t["heard_word"][s] = -1
        t["heard_word"][s, :len(word)] = word
        t["heard_from"][s] = world.uid[caller]
        t["heard_at"][s] = world.tick


def heard_of(world: Any, slot: int) -> tuple[list[int], int, int] | None:
    """The word an animal heard last: its notes, its speaker's uid, its moment; None for none."""
    t = _row(world, slot)
    if t["heard_at"][slot] < 0:
        return None
    return [int(v) for v in t["heard_word"][slot] if v >= 0], int(t["heard_from"][slot]), int(t["heard_at"][slot])


def state_of(world: Any) -> dict[str, Any]:
    """The words and names in use, for the measures: each lineage's vocabulary and the names of
    the living animals."""
    lineages = {lineage_of(world, int(s)) for s in np.flatnonzero(world.alive)} or {0}
    return {"words": {k: words_of(world, k) for k in sorted(lineages)},
            "names": {int(world.uid[s]): name_of(world, int(world.uid[s]), lineage_of(world, int(s)))
                      for s in np.flatnonzero(world.alive)}}


def setup(world: Any, cfg: dict[str, Any]) -> None:
    talk_setup(world)


def concept_of(world: Any, notes: list[int], listener: int, lineage: int) -> str | None:
    """What a word heard means to a listener of a lineage: a concept of its lineage's vocabulary,
    ``name`` for its own name, else None (another lineage's words mean nothing to it)."""
    for c, w in words_of(world, lineage).items():
        if list(notes) == w:
            return c
    if list(notes) == name_of(world, listener, lineage):
        return "name"
    return None


def salient(world: Any, slot: int, cfg: dict[str, Any]) -> tuple[str, list[int]] | None:
    """The concept salient for an animal at this moment, and its word, in the order above."""
    lineage = lineage_of(world, slot)
    words = words_of(world, lineage)
    uid = int(world.uid[slot])
    x, y = world.x[slot], world.y[slot]
    beasts = world.extra.get("predators")
    if beasts and len(beasts["x"]) and np.hypot(np.asarray(beasts["x"]) - x, np.asarray(beasts["y"]) - y).min() < 8:
        return "beast", words["beast"]
    heard = heard_of(world, slot)
    if heard is not None and world.tick - heard[2] <= world.rules.echo + 2:
        meaning = concept_of(world, heard[0], uid, lineage)
        caller = np.flatnonzero(world.alive & (world.uid == heard[1]))
        own_young = len(caller) and int(world.parent[caller[0]]) == uid
        if meaning == "name" or (meaning == "where" and own_young):
            return "here", words["here"]
    youth = world.youth()
    young = world.parent[slot] >= 0 and (world.tick - world.born[slot]) * world.rules.dt < youth
    if young:
        parent = np.flatnonzero(world.alive & (world.uid == world.parent[slot]))
        if len(parent) and np.hypot(world.x[parent[0]] - x, world.y[parent[0]] - y) > 6:
            return "where", words["where"]
    mine = np.flatnonzero(world.alive & (world.parent == uid) & ((world.tick - world.born) * world.rules.dt < youth))
    if len(mine):
        d = np.hypot(world.x[mine] - x, world.y[mine] - y)
        if cfg.get("names", True) and d.max() > 6:
            far = int(world.uid[mine[int(d.argmax())]])
            far_slot = mine[int(d.argmax())]
            return "name", name_of(world, far, lineage_of(world, int(far_slot)))
    ripe = world.plant_ripe_at <= world.tick
    if ripe.any() and np.hypot(world.plant_x[ripe] - x, world.plant_y[ripe] - y).min() < 1.5:
        return "food", words["food"]
    mate = int(world.mate[slot])
    if mate >= 0 and world.alive[mate] and np.hypot(world.x[mate] - x, world.y[mate] - y) < 4:
        return "mate", words["mate"]
    if len(mine) and np.hypot(world.x[mine] - x, world.y[mine] - y).min() < 3:
        return "young", words["young"]
    return None


def requests(world: Any, sensed: Any, reqs: list[dict[str, Any]], cfg: dict[str, Any]) -> None:
    """Each request's ``taught``: the word to say and the naming lesson's weight where a concept is
    salient (once in ``again`` seconds a concept), and the listening lesson for a word heard since
    its last decision."""
    from ..world import ACTIONS

    talk_setup(world)
    again = int(float(cfg["again"]) / world.rules.dt)
    for r, slot in zip(reqs, sensed.slots, strict=True):
        slot = int(slot)
        uid = int(r["uid"])
        taught: dict[str, Any] = {}
        said = salient(world, slot, cfg)
        t = _row(world, slot)
        if said is not None:
            concept, word = said
            k = SAID.index(concept)
            if t["said_at"][slot, k] < 0 or world.tick - t["said_at"][slot, k] >= again:
                t["said_at"][slot, k] = world.tick
                taught.update(say=list(word), concept=concept, strength=float(cfg["strength"]))
        h = heard_of(world, slot)
        if h is not None and h[2] > t["listened_at"][slot]:  # a word heard since its last decision
            t["listened_at"][slot] = h[2]
            meaning = concept_of(world, h[0], uid, lineage_of(world, slot))
            if meaning is not None:
                taught.update(heard=meaning, hear_action=ACTIONS.index(RESPONSE[meaning]),
                              listen=float(cfg["listen"]))
        if taught:
            r["taught"] = taught


def draw(world: Any, cfg: dict[str, Any]) -> dict[str, Any]:
    """The vocabularies and names in use, for the page's bubbles: each word's gloss is known."""
    state = state_of(world)
    return {"taught_words": {"words": {str(k): w for k, w in state["words"].items()},
                             "names": {str(u): w for u, w in state["names"].items()}}}
