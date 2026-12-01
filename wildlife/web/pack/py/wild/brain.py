"""An animal's mind: one Cadence brain composed from its genes, with every part of it the
library's own.

``compose`` builds the pocket brain through ``Brain.compose``: senses by name (eyes, ears, the
call it heard, the one thing it attends, its body), a fixed sparse code of 128 units where the
senses meet, two apical regions taught by the deep lesson, the recall memory with two heads,
records of bound moments with a voice, the one surprise signal with its focus, and the library's
map of things (``cadence.space.map.Map``, with each thing's hue as a value, learned physics for
what moves out of view and surprise on its cells). ``Voice`` keeps the animal's calls in the
library's long-term records with strength (``cadence.LongTermMemory``).

``Mind`` lives one animal's continuing life, a moment at a time: the eyes and ears report to
the map, the thing in focus is read whole from the map in the body's frame, and ``Brain.live``
answers with one action and learns where its arousal says so. A frozen twin is the same brain
that never takes an outcome; a random mind draws its actions. Nothing here chooses an action
for a brain, and no call is given a meaning.
"""

from __future__ import annotations

import copy
import io
import json
import os
import tempfile
from typing import Any

import numpy as np

from . import genes as G
from . import voice as V
from .world import ACTIONS, ANIMAL, BANDS, CALL, FROZEN, HEARD, LEARNER, MEAT, NOTES, PLANT, RANDOM, SYLLABLES, wrap

CODE = 128  # the sparse code where the senses meet
CELLS = 8  # the map's cells an axis
KIND_UNITS = 4  # plant, animal, meat, rock
HUE_UNITS = 4
BEARINGS = 8
DISTANCES = np.array([0.7, 2.0, 5.0, 12.0])
THING = KIND_UNITS + HUE_UNITS + BEARINGS + len(DISTANCES)
LOOK_UNITS = 4  # an animal's look as the eyes take it (rules.seen_looks): hue2, pattern, body, ornament
CALL_WIDTH = HEARD  # a word as an ear gets it: per syllable eight bands
SECTORS = ("ahead", "ahead left", "left", "behind left", "behind", "behind right", "right",
           "ahead right")  # the field of view around the body, in eight sectors of 45 degrees
CHANNELS = ("near", "red-green", "blue-yellow", "light")
SENSES: dict[str, Any] = {
    "eyes": len(CHANNELS) * len(SECTORS),
    "ears": 2 * BANDS,
    "heard": CALL_WIDTH,
    "thing": THING,
    "food": {"what": KIND_UNITS + HUE_UNITS, "bearing": BEARINGS, "distance": len(DISTANCES)},
    "body": 8,
    "holding": 4,  # what it carries: a berry, a chunk of meat, a small stone, a nut (silent:
    # nothing)
}
PARTS = ("map", "physics", "heads", "bound", "deep", "surprise", "calls")
# "looks" (beside PARTS): the map carries each animal's look and the thing in focus brings it to
# the brain (a brain for a world whose eyes see looks, rules.seen_looks)
# "skip" (beside PARTS, with "deep"): the first region and the motor joined both ways, so the
# motor's correction returns to the first region in one step, as it returns to the association
# "observers" (beside PARTS): a region that reads both regions and the motor and returns its
# influence to each inside the same settle (the library's observers, System 2); "observersN": one
# of N units
# "depthN" (beside PARTS, with "deep"): N cortical regions in the chain instead of two
# (module_0 ... module_{N-2}, then the association), each of the width the genes name
OBSERVERS = (16,)
WIRED = ("skip", "observers")


def depth_of(parts: tuple[str, ...]) -> int:
    """The regions of the cortical chain a brain of ``parts`` has: 2, or N with "depthN"."""
    for part in parts:
        if part.startswith("depth") and part[5:].isdigit():
            return max(2, int(part[5:]))
    return 2


def observers_of(parts: tuple[str, ...]) -> tuple[int, ...]:
    """The observer regions a brain of ``parts`` has: none, (16,) with "observers", (N,) with
    "observersN"."""
    for part in parts:
        if part == "observers":
            return OBSERVERS
        if part.startswith("observers") and part[9:].isdigit():
            return (int(part[9:]),)
    return ()


def is_wired(parts: tuple[str, ...]) -> bool:
    """Whether a brain of ``parts`` is built on its own layout (``wired``)."""
    return "skip" in parts or bool(observers_of(parts))


def senses_of(parts: tuple[str, ...] = PARTS) -> dict[str, Any]:
    """The senses a brain of ``parts`` declares: with "looks", the thing in focus 4 wider."""
    if "looks" not in parts:
        return SENSES
    return {**SENSES, "thing": THING + LOOK_UNITS}


def seen_rows(seen: Any) -> np.ndarray:
    """The eyes' report as rows: kind, x, y and hue, and with the world's rule seen_looks an
    animal's look (hue2, pattern, body, ornament; zeros for a thing)."""
    rows = np.asarray(seen if seen is not None else np.zeros((0, 4)), dtype=np.float64)
    width = rows.shape[-1] if rows.ndim == 2 and rows.shape[-1] in (4, 4 + LOOK_UNITS) else 4
    return rows.reshape(-1, width)


def look_code(look: Any) -> np.ndarray:
    """An animal's look as the map's look units, each in 0 to 1: its markings' hue, its pattern,
    its length over width (0.6 to 1.8) and its ornament."""
    hue2, pattern, body, ornament = (float(v) for v in look)
    return np.clip(np.array([hue2, pattern, (body - 0.6) / 1.2, ornament]), 0.0, 1.0)


def hue_code(hue: float) -> np.ndarray:
    """A hue as four tuned cells around the colour circle."""
    centres = np.arange(HUE_UNITS) / HUE_UNITS
    d = np.abs(hue - centres) % 1.0
    return np.exp(-0.5 * (np.minimum(d, 1.0 - d) / 0.14) ** 2)


def thing_parts(thing: dict[str, Any]) -> tuple[np.ndarray, np.ndarray | None, np.ndarray, np.ndarray]:
    """The attended thing as the brain's sense of it, in parts: what it is (its kind and its hue),
    its look where the map carries looks, its bearing from the body in eight tuned cells and its
    distance in four."""
    what = np.zeros(KIND_UNITS + HUE_UNITS)
    what[int(thing["kind"]) % KIND_UNITS] = 1.0
    hue = np.asarray(thing["values"].get("hue", np.zeros(HUE_UNITS)), dtype=np.float64)
    what[KIND_UNITS:] = np.clip(hue, 0.0, 1.0)
    look = thing["values"].get("look")
    look = None if look is None else np.clip(np.asarray(look, dtype=np.float64), 0.0, 1.0)
    centres = -np.pi + (np.arange(BEARINGS) + 0.5) * 2.0 * np.pi / BEARINGS
    turn = wrap(float(thing["bearing"]) - centres)
    bearing = np.exp(-0.5 * (turn / 0.5) ** 2)
    away = np.log(max(float(thing["distance"]), 0.05) / DISTANCES)
    distance = np.exp(-0.5 * (away / 0.6) ** 2)
    return what, look, bearing, distance


def thing_code(thing: dict[str, Any] | None) -> np.ndarray:
    """The attended thing as the brain's sense of it: its kind, its hue, its look where the map
    carries looks, and where it is from the body (bearing in eight tuned cells, distance in
    four)."""
    if thing is None:
        return np.zeros(THING)
    what, look, bearing, distance = thing_parts(thing)
    return np.concatenate([what] + ([] if look is None else [look]) + [bearing, distance])


class Speaker:
    """An animal's own voice and its ear for syllables: ``code`` is a word as its own ear gets it
    when it says the word itself; ``notes`` recognises the syllables of a word as an ear got it
    (each the syllable whose consonant and vowel in its own voice lie nearest; the pitch is the
    speaker's, not the syllable's), so a word heard from another voice is said back in this
    one."""

    SOUND = 2 * (len(V.EAR_BANDS) - 1)  # the consonant and the vowel: what a syllable is

    def __init__(self, voice: V.Voice) -> None:
        self.voice = voice
        # (85, features), the unit lengths summed in order, as the core makes a newborn's table
        # (``crate::born``), so a mind made in Python and one made in the crate are the same
        self.table = np.stack([V.ear([s], voice, exact=True)[0] for s in range(SYLLABLES)])

    def code(self, notes: Any) -> np.ndarray:
        out = np.zeros((NOTES, BANDS))
        word = [int(v) for v in notes][:NOTES]
        for i, s in enumerate(word):
            out[i] = self.table[s]
        return out.ravel()

    def notes(self, code: np.ndarray) -> list[int]:
        rows = np.asarray(code, dtype=np.float64).reshape(NOTES, BANDS)
        word: list[int] = []
        sound = self.table[:, : self.SOUND]
        for row in rows:
            size = float(np.linalg.norm(row))
            if size < 0.3:
                break
            word.append(int(np.argmax(sound @ row[: self.SOUND])))  # by its sound, not its pitch
        return word


def call_code(notes: Any, speaker: Speaker | None = None) -> np.ndarray:
    """A word as its speaker's own ear gets it (a neutral voice without a speaker)."""
    return (speaker or Speaker(V.Voice())).code(notes)


def call_notes(code: np.ndarray, speaker: Speaker | None = None) -> list[int]:
    return (speaker or Speaker(V.Voice())).notes(code)


def make_map(width: float, height: float, *, cells: int = CELLS, physics: bool = True,
             surprise: bool = True, looks: bool = False) -> Any:
    """The library's map of things over the ground, at a small cell count: four kinds, each
    thing's hue carried with it (with ``looks`` an animal's look too), learned physics and
    surprise on its cells."""
    from cadence.space.map import Map

    cell = max(width, height) / cells
    return Map(
        (0.0, float(width), 0.0, float(height)), (cells, cells), units=KIND_UNITS,
        values={"hue": HUE_UNITS, "look": LOOK_UNITS} if looks else {"hue": HUE_UNITS}, reach=cell, step=0.6 * cell, stride=2.0 * cell,
        margin=0.1 * cell, physics={"noise": 0.3} if physics else None,
        surprise=True if surprise else None)


def lived_settings(genome: np.ndarray) -> dict[str, Any]:
    """The settings a living brain takes from its genes (``Brain.retune``): how it explores, how
    fast it learns from outcomes, when it wakes, how long its plasticity lasts."""
    g = G.as_dict(genome)
    eta = 10.0 ** g["eta"]
    return dict(
        temperature=10.0 ** g["heat"], actor_eta=eta, actor_eta_bias=eta / 20.0,
        arousal={"threshold": g["wake"], "youth": int(g["youth"]), "need": 0.0,
                 "heat": g["explore"]},
        maturity_scale=10.0 ** g["aging"],
    )


def brain_settings(genome: np.ndarray, parts: tuple[str, ...] = PARTS) -> dict[str, Any]:
    """The options of ``Brain.compose`` a genome names (without its map)."""
    g = G.as_dict(genome)
    width = int(g["width"])
    options: dict[str, Any] = dict(
        senses=senses_of(parts), actions=len(ACTIONS), code=CODE,
        recall_capacity=int(g["recall"]), maturity=True,
        backend="cpu", seed=int(g["wiring"] * (2**31 - 1)), **lived_settings(genome),
    )
    if "deep" in parts:
        options.update(modules=(width,) * depth_of(parts), apical=0.25, teaching="deep")
    else:
        options.update(modules=(width,))
    if "heads" in parts:
        options.update(recall_heads=2)
    if "bound" in parts:
        options.update(bound=int(g["records"]), voice="heard")
    if "surprise" in parts:
        options.update(surprise={"hold": g["hold"]})
    return options


def compose(genome: np.ndarray, width: float, height: float,
            parts: tuple[str, ...] = PARTS) -> Any:
    """A newborn's brain from its genes. The map of things is the brain's own part
    (``brain.space``: saved and loaded with it, its cells in the focus's competition); the brain
    reads it through two senses, the thing in focus and the nearest food, each read whole from
    the map, and not as a sheet of cells beside them."""
    from cadence import Brain

    options = brain_settings(genome, parts)
    held = None
    if "map" in parts:
        held = make_map(width, height, physics="physics" in parts, surprise="surprise" in parts,
                        looks="looks" in parts)
        if "surprise" in parts:
            options["surprise"] = {**options["surprise"], "reach": float(held.size.max())}
    brain = wired(options, parts) if is_wired(parts) else Brain.compose(**options)
    if held is not None:
        brain.space = held
    return brain


def wired(options: dict[str, Any], parts: tuple[str, ...]) -> Any:
    """The brain of ``options`` on its own layout with the wiring ``parts`` name added
    (``Genome.composed``, developed, wrapped by ``Brain.compose(connectome=)``): with neither
    part it is the brain ``Brain.compose(**options)`` gives, to the bit."""
    from cadence import Brain, Genome, Projection, develop

    plain = Brain.compose(**options)  # the inputs its senses sum to, and what its memories add
    memories: dict[str, Any] = {"recall": plain.recall is not None}
    if plain.history is not None:
        memories["history_decays"] = tuple(plain.history.decays)
    layout = {k: v for k, v in options.items() if k not in ("senses", "actions")}
    if observers_of(parts):
        layout["observers"] = observers_of(parts)
    base = Genome.composed(plain.inputs, options["actions"], **memories, **layout)
    extra = ()
    if "skip" in parts and "deep" in parts:
        extra = (Projection("module_0", "motor"),)
    graph = develop(Genome(base.regions, (*base.projections, *extra), "wild"), seed=options["seed"])
    return Brain.compose(connectome=graph, **memories,
                         **{k: v for k, v in options.items() if k != "modules"})


def report(space: Any, r: dict[str, Any], pose: np.ndarray) -> None:
    """The eyes and the ears tell the map what they hold, and which cells the eyes see."""
    rays = np.asarray(r["rays"], dtype=np.float64).reshape(-1, 3)
    seen = []
    looks = "look" in getattr(space, "values", {})  # a map that carries looks
    for row in seen_rows(r["seen"]):
        kind, x, y, hue = row[:4]
        place = [float(x), float(y)]
        values = {"hue": hue_code(hue)} if hue >= 0.0 else {}
        if looks and int(kind) == ANIMAL and len(row) > 4:
            values["look"] = look_code(row[4:8])
        seen.append((int(kind), place, values) if values else (int(kind), place))
    heard = [(ANIMAL, [float(x), float(y)])
             for x, y in np.asarray(r["sounds"], dtype=np.float64).reshape(-1, 2)]

    def lit(points: np.ndarray) -> np.ndarray:
        d = np.asarray(points, dtype=np.float64) - pose[:2]
        off = np.abs(wrap(np.arctan2(d[:, 1], d[:, 0])[:, None] - rays[None, :, 0]))
        away = np.hypot(d[:, 0], d[:, 1])[:, None]
        return ((off <= 0.5 * rays[None, :, 2]) & (away <= rays[None, :, 1])).any(axis=1)

    space.moment(seen=seen, heard=heard, lit=lit)


def attend(space: Any, focus: Any, attended: np.ndarray | None, pose: np.ndarray
           ) -> tuple[dict[str, Any] | None, np.ndarray | None]:
    """The one thing attended, read whole from the map in the body's frame. The focus is the
    library's (drawn by surprise among the map's cells); attention rests on the thing it was
    drawn to until the focus is drawn elsewhere or the map holds nothing there."""
    if focus is not None and focus.turned:
        attended = np.asarray(focus.place, dtype=np.float64).copy()
    if attended is None:
        return None, None
    thing = space.thing_at(attended, body=(pose[0], pose[1]), heading=float(pose[2]))
    if thing is None:
        return None, None
    return thing, np.asarray(thing["place"], dtype=np.float64).copy()


def retina(r: dict[str, Any]) -> dict[str, np.ndarray]:
    """What the eyes hold, as maps of the field of view around the body in eight sectors of 45
    degrees: in each sector the nearest thing a ray meets, as four channels: how near it is, and
    its colour as the retina's opponent channels (red against green, blue against yellow) and
    its lightness. A sector no eye looks into, or where no ray meets anything, is dark. Each
    sense is one field: the four channels of the eight sectors side by side."""
    near = np.asarray(r["near"], dtype=np.float64).reshape(-1)
    colour = np.asarray(r["colour"], dtype=np.float64).reshape(-1, 3)
    rays = np.asarray(r["rays"], dtype=np.float64).reshape(-1, 3)
    pose = np.asarray(r["pose"], dtype=np.float64)
    off = wrap(rays[:, 0] - pose[2])
    sector = np.mod(np.round(off / (np.pi / 4.0)).astype(np.int64), len(SECTORS))
    out = np.zeros((len(CHANNELS), len(SECTORS)))
    for k in range(len(SECTORS)):
        mine = np.flatnonzero((sector == k) & (near > 0.0))
        if len(mine):
            best = mine[int(near[mine].argmax())]
            red, green, blue = colour[best]
            out[:, k] = (near[best], red - green, blue - 0.5 * (red + green),
                         (red + green + blue) / 3.0)
    return out.reshape(1, -1)


def food(space: Any, pose: np.ndarray, seen: Any = None) -> dict[str, Any] | None:
    """The nearest food: a plant or meat the eyes report at this moment, as they judge its place;
    with none in sight, the nearest food the map holds, read whole from the map. Its kind, hue,
    bearing and distance in the body's frame; None where neither holds food."""
    rows = seen_rows(seen)
    rows = rows[(rows[:, 0] == PLANT) | (rows[:, 0] == MEAT)]
    if len(rows):
        d = np.hypot(rows[:, 1] - pose[0], rows[:, 2] - pose[1])
        kind, x, y, hue = rows[int(d.argmin())][:4]
        return {"kind": int(kind), "values": {"hue": hue_code(hue)},
                "bearing": float(wrap(np.arctan2(y - pose[1], x - pose[0]) - pose[2])),
                "distance": float(d.min()), "place": np.array([x, y])}
    if space is None:
        return None
    best, near = None, None
    for kind in (PLANT, MEAT):
        cells = np.flatnonzero(space.sheet(kind).ravel() > 0)
        if not len(cells):
            continue
        d = np.hypot(space.centers[cells, 0] - pose[0], space.centers[cells, 1] - pose[1])
        if best is None or d.min() < best:
            best, near = float(d.min()), space.centers[cells[int(d.argmin())]]
    if near is None:
        return None
    return space.thing_at(near, body=(pose[0], pose[1]), heading=float(pose[2]))


def sensed(r: dict[str, Any], thing: dict[str, Any] | None, voice: np.ndarray | None = None,
           meal: dict[str, Any] | None = None) -> dict[str, Any]:
    """One moment's senses as the brain takes them, by name; a silent sense is left out."""
    observation: dict[str, Any] = {
        "eyes": retina(r),
        "body": np.asarray(r["body"], dtype=np.float64)[None],
    }
    ears = np.asarray(r["ears"], dtype=np.float64)
    if ears.any():
        observation["ears"] = ears[None]
    heard = np.asarray(r["heard"], dtype=np.float64)
    if heard.any():
        observation["heard"] = heard[None]
    if thing is not None:
        observation["thing"] = thing_code(thing)[None]
    if meal is not None:
        what, _, bearing, distance = thing_parts(meal)  # food has no look
        observation["food"] = {"what": what[None], "bearing": bearing[None], "distance": distance[None]}
    if voice is not None:
        observation["voice"] = voice[None]
    held = np.asarray(r.get("holding", np.zeros(4)), dtype=np.float64).reshape(-1)
    if len(held) > SENSES["holding"]:  # a nut takes the fourth column, a medium stone's, which
        held = np.concatenate([held[:3], [held[3:].sum()]])  # no body lifts
    if held.any():
        observation["holding"] = held[None]
    return observation


def fitted(brain: Any, observation: dict[str, Any]) -> dict[str, Any]:
    """The senses a brain declares, at the widths it declares: a brain born before a sense
    existed, or before it changed its width, does not take it."""
    out = {}
    for name, value in observation.items():
        columns = brain.senses.get(name)
        if columns is None:
            continue
        if isinstance(value, dict) != isinstance(columns, dict):
            continue
        if isinstance(value, dict):
            if all(np.asarray(value[f]).shape[-1] == c.stop - c.start for f, c in columns.items() if f in value):
                out[name] = value
        elif np.asarray(value).shape[-1] == columns.stop - columns.start:
            out[name] = value
    return out


def whole_row(brain: Any, observation: dict[str, Any], space: Any = None) -> np.ndarray:
    """The same moment as one row of the brain's whole width: what a lesson of many bodies
    takes, each body with a map of its own."""
    row = np.zeros(brain.inputs)
    for sense, value in observation.items():
        at = brain.senses[sense]
        if isinstance(value, dict):
            for name, part in value.items():
                row[at[name]] = np.asarray(part).reshape(-1)
        else:
            row[at] = np.asarray(value).reshape(-1)
    if space is not None and "space" in brain.senses:
        where = brain.senses["space"]
        start = min(part.start for part in where.values())
        stop = max(part.stop for part in where.values())
        row[start:stop] = space.observation()
    return row


class Voice:
    """The words an animal keeps: records of the library's long-term memory with strength.

    A word is kept as its own ear gets it when it says it (``Speaker.code``). A word said or heard
    again deepens its record, a record deep enough is kept for good, one never used fades and is
    forgotten (``LongTermMemory(blend=True, keep=..., forget=...)``). ``choose`` gives the word to
    say: a kept word drawn by depth, or with the gene ``invent`` a new one, made from a kept word
    with one syllable changed, added or dropped, or from two kept words joined."""

    KEEP, FORGET = 8.0, 400.0

    def __init__(self, capacity: int, seed: int = 0, speaker: Speaker | None = None) -> None:
        import cadence as cd

        self.speaker = speaker or Speaker(V.Voice())
        self.store = cd.LongTermMemory(
            CALL_WIDTH, CALL_WIDTH, int(capacity), cosine=True, blend=True, revise=0.99,
            keep=self.KEEP, forget=self.FORGET, seed=int(seed))

    def held(self) -> list[tuple[list[int], float, bool]]:
        """Every word it holds: its syllables, its depth and whether it is kept for good."""
        s = self.store
        out = []
        for slot in range(s.count):
            if s.gone[slot]:
                continue
            notes = self.speaker.notes(s.values[slot])
            if notes:
                out.append((notes, float(s.deep[slot]), bool(s.kept[slot])))
        return out

    def tell(self, notes: Any, weight: float = 1.0) -> None:
        """A word said or heard: its record written, or deepened where it is held."""
        code = self.speaker.code(notes)
        if code.any() and weight > 0.0:
            self.store.write(code, code, surprise=max(0.0, float(weight) - 1.0))

    def choose(self, rng: np.random.Generator, invent: float) -> list[int]:
        held = self.held()
        if not held:
            return V.word_of(0, rng)
        depth = np.array([d for _, d, _ in held])
        share = depth / depth.sum()
        first = list(held[int(rng.choice(len(held), p=share))][0])
        if rng.random() >= invent:
            return first
        how = int(rng.integers(0, 4))
        if how == 0 and len(held) > 1:  # two kept words joined
            second = list(held[int(rng.choice(len(held), p=share))][0])
            return (first + second)[:NOTES]
        if how == 1 and len(first) < NOTES:  # a syllable added
            at = int(rng.integers(0, len(first) + 1))
            return first[:at] + [int(rng.integers(0, SYLLABLES))] + first[at:]
        if how == 2 and len(first) > 1:  # a syllable dropped
            at = int(rng.integers(0, len(first)))
            return first[:at] + first[at + 1:]
        at = int(rng.integers(0, len(first)))  # a syllable changed
        first[at] = int(rng.integers(0, SYLLABLES))
        return first

    def moment(self) -> None:
        self.store.moment()

    def count(self) -> int:
        return int(self.store.count - self.store.gone[:self.store.count].sum())


class Mind:
    """One animal's continuing life.

    With an ``instinct`` (the bytes of a saved brain: its line's starting brain) the newborn's
    brain is that brain, tuned by its own genes; without one it is composed from its genes."""

    HUNGRY = 0.5  # the share of its store under which a body is hungry

    def __init__(self, genome: np.ndarray, width: float, height: float, *, kind: int = LEARNER,
                 uid: int = 0, seed: int = 0, parts: tuple[str, ...] = PARTS,
                 brain: Any = None, instinct: bytes | None = None, family: int = 0) -> None:
        self.genome = np.asarray(genome, dtype=np.float64).copy()
        self.genes = G.as_dict(self.genome)
        self.kind, self.uid, self.parts = int(kind), int(uid), tuple(parts)
        self.plane = (float(width), float(height))
        self.rng = np.random.default_rng([int(seed), int(uid), 77])
        self.brain = None
        if self.kind != RANDOM:
            if brain is not None:
                self.brain = brain
            else:
                if instinct is not None:
                    self.brain = load_instinct(instinct)
                    self.brain.retune(**lived_settings(self.genome))
                else:
                    self.brain = compose(self.genome, width, height, self.parts)
                # its own draws, apart from a sibling born with the same brain
                self.brain.basal_ganglia.rng = np.random.default_rng([int(seed), int(uid), 78])
        self.family = int(family)
        g = self.genes
        self.speaker = Speaker(V.Voice.of_body(g["size"], accent=g.get("accent", 0.5),
                                               jaw=g.get("jaw", 0.3), legs=g["legs"],
                                               agility=g["agility"]))
        self.voice = (Voice(int(self.genes["records"]), seed=uid, speaker=self.speaker)
                      if "calls" in self.parts else None)
        self.attended: np.ndarray | None = None
        self.moments = 0
        self.lessons = 0
        self.refusals = 0
        self.watched = 0  # the lessons it took from a parent it watched (rules.watching)
        self.owed = 0.0
        self.boredom = 0.0
        self.need = 0.0  # the need its arousal holds at this moment, set by its hunger
        self.saying: list[int] = []  # the call it is uttering, for the moments it sounds
        self.said_for = 0
        self.said_from = ""
        self.calls = 0
        self.last: dict[str, Any] = {}

    @property
    def space(self) -> Any:
        return None if self.brain is None else getattr(self.brain, "space", None)

    def inherit(self, parent: Mind, share: float) -> bool:
        """Take ``share`` of what ``parent`` learned in its life: the change of its synapses,
        biases and critic (what a lesson changes) from the line's starting brain, added to this
        newborn's starting brain; with ``share`` 1 the newborn's synapses are its parent's. False
        where the two brains are not of one line's shape."""
        if self.brain is None or parent.brain is None or share <= 0.0:
            return False
        young, old = self.brain.brain, parent.brain.brain
        if young.efficacy.shape != old.efficacy.shape or young.bias.shape != old.bias.shape:
            return False
        start_w, start_b = np.array(young.efficacy), np.array(young.bias)
        young.efficacy = start_w + share * (np.asarray(old.efficacy) - start_w)
        young.bias = start_b + share * (np.asarray(old.bias) - start_b)
        a, b = self.brain.basal_ganglia, parent.brain.basal_ganglia
        for name in ("w_critic", "b_critic"):
            mine, theirs = getattr(a, name, None), getattr(b, name, None)
            if mine is not None and theirs is not None and np.shape(mine) == np.shape(theirs):
                start = np.array(mine, dtype=np.float64)
                setattr(a, name, (start + share * (np.asarray(theirs) - start)).astype(np.asarray(mine).dtype)
                        if isinstance(mine, np.ndarray) else float(start + share * (float(theirs) - start)))
        return True

    def _stores(self) -> dict[str, Any]:
        bound = getattr(self.brain, "bound", None) if self.brain is not None else None
        out = {}
        if bound is not None:
            out["bound"] = bound.store
        if self.voice is not None:
            out["voice"] = self.voice.store
        return out

    def strongest(self, share: float) -> dict[str, dict[str, np.ndarray]]:
        """``share`` of its records, the strongest first, as plain arrays (``deep``, ``keys``,
        ``values``) for each store: the brain's records of bound moments and the words it keeps.
        What a newborn takes of this parent (``inherit_records``), wherever the two minds live."""
        out = {}
        for name, src in self._stores().items():
            live = [k for k in range(src.count) if not src.gone[k]]
            live.sort(key=lambda k: -float(src.deep[k]))
            take = np.array(live[:int(np.ceil(share * len(live)))], dtype=np.int64)
            out[name] = {"deep": np.asarray(src.deep)[take].astype(np.float64),
                         "keys": np.asarray(src.keys)[take].astype(np.float64),
                         "values": np.asarray(src.values)[take].astype(np.float64)}
        return out

    def inherit_records(self, parents: list[Any], share: float) -> int:
        """Take ``share`` of each parent's records, the strongest first: the brain's records of
        bound moments and the words it keeps, each written into this newborn's store at
        ``share`` of its depth in the parent's (a word kept for good by a parent is kept for
        good by a newborn of share 1). A parent is a ``Mind`` or its ``strongest`` (a mind held
        by another brain process). Gives the records taken."""
        if share <= 0.0:
            return 0
        given = [p.strongest(share) if isinstance(p, Mind) else p for p in parents if p is not None]
        taken = 0
        for name, store in self._stores().items():
            rows = []
            for part in given:
                got = (part or {}).get(name)
                if not got or not len(got.get("deep", ())):  # a parent that holds none of these
                    continue
                keys = np.asarray(got["keys"], dtype=np.float64).reshape(len(got["deep"]), -1)
                values = np.asarray(got["values"], dtype=np.float64).reshape(len(got["deep"]), -1)
                if keys.shape[1:] != store.keys.shape[1:] or values.shape[1:] != store.values.shape[1:]:
                    continue
                rows += [(float(d), k, v) for d, k, v in zip(got["deep"], keys, values, strict=True)]
            rows.sort(key=lambda row: -row[0])
            for deep, key, value in rows[:store.capacity]:
                store.write(key, value, surprise=max(0.0, share * deep - 1.0))
                taken += 1
        return taken

    # -- one moment --------------------------------------------------------------------------

    def moment(self, r: dict[str, Any]) -> dict[str, Any]:
        """``r`` holds one animal's row of ``world.Sensed`` (``near``, ``colour``, ``ears``,
        ``heard``, ``body``, ``reward``, ``pose``, ``rays``, ``seen`` as rows of kind, x, y,
        hue, and ``sounds`` as rows of x, y). Gives its action, the call it begins (or None),
        the lessons its brain took at this moment and the records it holds."""
        self.moments += 1
        if self.kind == RANDOM:
            return {"action": int(self.rng.integers(len(ACTIONS))), "call": None, "lessons": 0,
                    "records": 0, "mode": "random"}
        brain = self.brain
        pose = np.asarray(r["pose"], dtype=np.float64)
        space = self.space
        thing = meal = None
        if space is not None:
            report(space, r, pose)
            thing, self.attended = attend(space, getattr(brain, "focus", None), self.attended, pose)
            meal = food(space, pose, r["seen"])
        voice = None
        if self.said_for > 0 and "voice" in brain.senses:  # it hears the call it is uttering
            voice = self.speaker.code(self.saying)
            self.said_for -= 1
        observation = fitted(brain, sensed(r, thing, voice, meal))
        self._hunger(float(np.asarray(r["body"])[1]))
        before = brain.learner.updates + brain.basal_ganglia.updates
        action, mode = self._act(observation, float(r["reward"]), self._shown(r))
        lessons = int(brain.learner.updates + brain.basal_ganglia.updates - before)
        self.lessons += lessons
        heard = np.asarray(r["heard"], dtype=np.float64)
        call = self._voice(action, heard, r, observation)
        records = min(self.moments, int(self.genes["recall"]))
        if getattr(brain, "bound", None) is not None:
            records += int(brain.bound.store.count)
        if self.voice is not None:
            records += self.voice.count()
        surprise = 0.0
        if getattr(brain, "surprise", None) is not None:
            surprise = float(brain.surprise.moment[0])
        self.last = {"mode": mode, "surprise": surprise, "boredom": self.boredom,
                     "attended": None if self.attended is None else self.attended.tolist(),
                     "thing": None if thing is None else int(thing["kind"])}
        return {"action": int(action), "call": call, "lessons": lessons, "records": int(records),
                "mode": mode}

    def _shown(self, r: dict[str, Any]) -> tuple[np.ndarray, list[float]] | None:
        taught = r.get("taught")
        if taught and taught.get("lesson", True) and self.kind == LEARNER and self.brain is not None:
            # taught_words (a taught vocabulary): the listening lesson for a word just heard, else
            # the naming lesson where a concept is salient (the action call)
            if taught.get("hear_action") is not None and float(taught.get("listen", 0.0)) > 0.0:
                targets = np.zeros((1, len(ACTIONS)))
                targets[0, int(taught["hear_action"])] = 1.0
                return targets, [float(taught["listen"])]
            if taught.get("say") and float(taught.get("strength", 0.0)) > 0.0:
                targets = np.zeros((1, len(ACTIONS)))
                targets[0, CALL] = 1.0
                return targets, [float(taught["strength"])]
        return self._watching(r)

    def _watching(self, r: dict[str, Any]) -> tuple[np.ndarray, list[float]] | None:
        """Watching (``rules.watching``): a young one that sees a parent is shown the parent's
        action of the moment (``observed``) with a weight (``observed_weight``: the gene
        ``imitate``, fading with its youth). The lesson its brain takes in the moment it lives
        (``live``'s ``lesson``: the action as a one-hot target, the bootstrap's weighted target),
        after the outcome of its preceding action and before it acts by its own brain; nothing
        chooses its action. None where nothing is shown."""
        observed, weight = int(r.get("observed", -1)), float(r.get("observed_weight", 0.0))
        if observed < 0 or not weight > 0.0 or self.kind != LEARNER or self.brain is None:
            return None
        targets = np.zeros((1, len(ACTIONS)))
        targets[0, observed] = 1.0
        return targets, [weight]

    def _hunger(self, level: float) -> None:
        """Hunger is the need of the brain's arousal: a body with its store half full or more
        needs nothing, and an emptier one needs the gene ``want`` of reward a moment, the more
        the emptier. A brain whose recent reward falls short of its need wakes and learns."""
        if self.kind != LEARNER:
            return
        short = max(0.0, 1.0 - level / self.HUNGRY)
        need = float(self.genes["want"]) * round(short * 4.0) / 4.0
        if need != self.need:
            self.brain.retune(arousal={"need": need})
            self.need = need

    def _act(self, observation: dict[str, Any], reward: float,
             lesson: tuple[np.ndarray, list[float]] | None = None) -> tuple[int, str]:
        brain = self.brain
        try:
            if self.kind == FROZEN:
                return int(np.atleast_1d(brain.act(observation, greedy=False)[0])[0]), "frozen"
            feedback: dict[str, Any] = {}
            if brain.pending_feedback:
                feedback = {"reward": [reward + self.owed]}
            else:
                self.owed += reward
            if lesson is not None:
                feedback["lesson"] = lesson
            action = brain.live(observation, **feedback)
            if feedback.get("reward") is not None:
                self.owed = 0.0
            if lesson is not None:
                self.watched += 1
            mode = (brain.last_arousal or {}).get("mode", "routine")
            return int(np.atleast_1d(action[0])[0]), str(mode)
        except (RuntimeError, ValueError):
            # a settle the brain refused: the body does something anyway, and the count says so
            self.refusals += 1
            return int(self.rng.integers(len(ACTIONS))), "refused"

    def _voice(self, action: int, heard: np.ndarray, r: dict[str, Any],
               observation: dict[str, Any] | None = None) -> list[int] | None:
        """The urge to call, the calls it keeps and the calls it copies (``Voice``)."""
        if self.voice is None:
            return None
        g = self.genes
        self.voice.moment()
        surprise = 0.0
        if getattr(self.brain, "surprise", None) is not None:
            surprise = float(self.brain.surprise.moment[0])
        # boredom grows while nothing surprises, and a surprise or a call relieves it
        self.boredom = 0.0 if surprise > 0.0 else min(1.0, self.boredom + 0.01)
        if heard.any() and len(r["sounds"]):  # a call just heard: kept by the gene ``mimic``
            young = 2.0 if self.moments < 1500 else 1.0
            if self.rng.random() < g["mimic"] * young / 2.0:
                self.voice.tell(self.speaker.notes(heard))  # said back in its own voice
        taught = r.get("taught") or {}
        if taught.get("say") and self.said_for <= 0 and self.rng.random() < float(taught.get("strength", 0.0)):
            notes = [int(v) for v in taught["say"]]  # taught_words: the concept's word, said now
            self.said_from = "kept"  # the state the crate holds knows "records" and "kept"
            self.voice.tell(notes)
            self.saying, self.said_for = notes, len(notes)
            self.boredom = 0.0
            self.calls += 1
            return notes
        urged = self.rng.random() < 0.05 * g["urge"] * self.boredom
        if (action == CALL or urged) and self.said_for <= 0:
            notes = self.said(observation) if observation is not None else []
            self.said_from = "records" if notes else "kept"
            if not notes:
                notes = self.voice.choose(self.rng, g["invent"])
            self.voice.tell(notes)
            self.saying, self.said_for = notes, len(notes)
            self.boredom = 0.0
            self.calls += 1
            return notes
        return None

    def said(self, observation: dict[str, Any]) -> list[int]:
        """The call the brain's records of bound moments give for this moment (the library's
        ``say``): a call paid at moments like this one, else one heard at moments like it; none
        where the records hold no call for it."""
        brain = self.brain
        if getattr(brain, "bound", None) is None or "voice" not in brain.senses:
            return []
        try:
            code = np.asarray(brain.say({k: v for k, v in observation.items() if k != "voice"}))[0]
        except (RuntimeError, ValueError):
            return []
        if brain.bound.said_from and brain.bound.said_from[0] in ("said", "heard"):
            return self.speaker.notes(code)
        return []

    # -- the whole mind, to save and to go on from -------------------------------------------

    def save(self) -> dict[str, Any]:
        """Everything that carries the life on: the library's own checkpoint of the brain (its
        map among it) as bytes, the kept calls and the mind's own few numbers."""
        out: dict[str, Any] = {
            "genome": self.genome, "gene_names": ",".join(G.NAMES), "kind": self.kind,
            "uid": self.uid, "family": self.family,
            "plane": np.array(self.plane), "parts": ",".join(self.parts),
            "rng": np.frombuffer(json.dumps(self.rng.bit_generator.state).encode(),
                                 dtype=np.uint8),
            "numbers": np.array([self.moments, self.lessons, self.refusals, self.owed,
                                 self.boredom, self.said_for, self.need, self.watched],
                                dtype=np.float64),
            "saying": np.array(self.saying, dtype=np.int64),
            "attended": np.full(2, np.nan) if self.attended is None else self.attended,
        }
        if self.brain is not None:
            out["brain"] = np.frombuffer(save_brain(self.brain), dtype=np.uint8)
            held = map_held(self.brain)
            if held is not None:
                out["map_held"] = np.frombuffer(json.dumps(held).encode(), dtype=np.uint8)
        if self.voice is not None:
            for name, array in self.voice.store.arrays().items():
                out[f"voice/{name}"] = array
        return out

    @classmethod
    def load(cls, saved: dict[str, Any], seed: int = 0) -> Mind:
        kind, uid = int(saved["kind"]), int(saved["uid"])
        parts = tuple(p for p in str(saved["parts"]).split(",") if p)
        brain = None
        if "brain" in saved:
            brain = load_brain(np.asarray(saved["brain"], dtype=np.uint8).tobytes())
        plane = np.asarray(saved["plane"], dtype=np.float64)
        names = str(saved["gene_names"]).split(",") if "gene_names" in saved else None
        mind = cls(G.remap(saved["genome"], names)[0], float(plane[0]), float(plane[1]), kind=kind,
                   uid=uid, seed=seed, parts=parts, brain=brain, family=int(saved.get("family", 0)))
        mind.rng.bit_generator.state = json.loads(
            bytes(np.asarray(saved["rng"], dtype=np.uint8)).decode())
        numbers = np.asarray(saved["numbers"], dtype=np.float64)
        mind.moments, mind.lessons, mind.refusals = (int(v) for v in numbers[:3])
        mind.owed, mind.boredom, mind.said_for = float(numbers[3]), float(numbers[4]), int(numbers[5])
        mind.need = float(numbers[6]) if len(numbers) > 6 else 0.0
        mind.watched = int(numbers[7]) if len(numbers) > 7 else 0
        mind.saying = [int(v) for v in np.asarray(saved["saying"])]
        if brain is not None and "map_held" in saved:
            restore_map_held(brain, json.loads(bytes(np.asarray(saved["map_held"], dtype=np.uint8)).decode()))
        attended = np.asarray(saved["attended"], dtype=np.float64)
        mind.attended = None if np.isnan(attended).any() else attended.copy()
        if mind.voice is not None:
            arrays = {k.split("/", 1)[1]: np.asarray(v) for k, v in saved.items()
                      if k.startswith("voice/")}
            keys = arrays.get("keys")
            if arrays and keys is not None and keys.shape[-1] == CALL_WIDTH:  # an older file's
                mind.voice.store.restore(arrays)  # calls (notes, not words) are not kept
        return mind


def mutate(brain: Any, share: float, rng: np.random.Generator) -> None:
    """Brain mutation (``rules.brain_mutation``): the brain's synapses (``efficacy``, what a
    newborn inherits) moved by Gaussian noise of ``share`` times their root mean square, one
    standard normal draw a synapse in their order."""
    w = np.asarray(brain.brain.efficacy, dtype=np.float64)
    rms = float(np.sqrt(np.mean(w * w)))
    brain.brain.efficacy = w + (share * rms) * rng.standard_normal(w.shape)


def map_held(brain: Any) -> dict[str, Any] | None:
    """What a brain's map carries from one moment to the next beyond the library's checkpoint:
    the moment's reports (``_sensed``: kind and sense), what the camera saw around each
    (``_views``: place and the cells seen, which the next moment's reports are read against) and
    the identities given so far (``_identity``). A population file keeps them, so a reopened
    world lives on as the unbroken one."""
    space = getattr(brain, "space", None)
    if space is None or not hasattr(space, "_views"):
        return None
    identity = getattr(space, "_identity", None)
    return {"sensed": [[int(k), str(s)] for k, s in space._sensed],
            "views": [[[float(v) for v in np.asarray(p).ravel()], [bool(v) for v in np.asarray(f).ravel()],
                       list(np.asarray(f).shape)] for p, f in space._views],
            "identity": None if identity is None else float(identity)}


def restore_map_held(brain: Any, held: dict[str, Any]) -> None:
    space = getattr(brain, "space", None)
    if space is None:
        return
    space._sensed = [(int(k), str(s)) for k, s in held.get("sensed", [])]
    space._views = [(np.array(p, dtype=np.float64), np.array(f, dtype=bool).reshape(shape))
                    for p, f, shape in held.get("views", [])]
    if held.get("identity") is not None:
        space._identity = float(held["identity"])


def with_hold(data: bytes, every: int, rest: int) -> bytes:
    """A brain's bytes with the decision schedule it was taught at (``decide_every``,
    ``rest_every``) written beside the library's own entries (the library reads past it)."""
    import zipfile

    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            if item.filename != "wild_hold.npy":
                dst.writestr(item, src.read(item.filename))
        held = io.BytesIO()
        np.save(held, np.array([int(every), int(rest)], dtype=np.int64))
        dst.writestr("wild_hold.npy", held.getvalue())
    return out.getvalue()


def taught_hold(data: bytes) -> tuple[int, int] | None:
    """The decision schedule an instinct was taught at, or None where its file names none (one
    taught before the schedule: a decision every moment)."""
    import zipfile

    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if "wild_hold.npy" not in z.namelist():
            return None
        every, rest = np.load(io.BytesIO(z.read("wild_hold.npy")))
    return int(every), int(rest)


def save_brain(brain: Any) -> bytes:
    """A brain as the bytes of the library's own checkpoint."""
    folder = tempfile.mkdtemp(prefix="wild-")
    path = brain.save(os.path.join(folder, "brain.npz"))
    with open(path, "rb") as f:
        data = f.read()
    os.remove(path)
    os.rmdir(folder)
    return data


_INSTINCTS: dict[bytes, Any] = {}  # each line's starting brain, loaded once


def load_instinct(data: bytes) -> Any:
    """A line's starting brain for a newborn: a copy of the brain its bytes hold, loaded once a
    process (the copy saves to the same bytes as a brain loaded anew)."""
    held = _INSTINCTS.get(data)
    if held is None:
        held = _INSTINCTS[data] = load_brain(data)
    return copy.deepcopy(held)


def load_brain(data: bytes) -> Any:
    from cadence import Brain

    folder = tempfile.mkdtemp(prefix="wild-")
    path = os.path.join(folder, "brain.npz")
    with open(path, "wb") as f:
        f.write(data)
    brain = Brain.load(path, backend="cpu")
    os.remove(path)
    os.rmdir(folder)
    return brain


def to_bytes(saved: dict[str, Any]) -> bytes:
    buffer = io.BytesIO()
    np.savez_compressed(buffer, **saved)
    return buffer.getvalue()


def from_bytes(data: bytes) -> dict[str, Any]:
    with np.load(io.BytesIO(data), allow_pickle=False) as z:
        return {name: z[name] if z[name].shape != () else z[name].item() for name in z.files}
