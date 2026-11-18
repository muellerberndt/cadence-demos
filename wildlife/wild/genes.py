"""The genes of an animal: its body, its eyes, its brain and its voice.

A genome is one row of floats, one column a gene, in the order of ``GENES``. Every gene buys
something and costs something (``buys`` and ``costs`` say what); the world's energy budget
(``wild.world``) charges the cost at every moment. ``founders`` draws a family around the start
values, ``mutate`` makes a child's genome from its parent's. Nothing here says what an animal
does: a gene sets what its body and brain are.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

EYES = 4  # the cap: an animal grows one to four eyes
RAYS = 12  # the rays its eyes share


@dataclass(frozen=True)
class Gene:
    name: str
    low: float
    high: float
    start: float
    spread: float  # the founders' standard deviation
    step: float  # a mutation's standard deviation
    kind: str  # "real", "whole" (read rounded), "turn" (an angle that wraps) or "draw"
    buys: str
    costs: str


def _eye(i: int, face: float) -> list[Gene]:
    return [
        Gene(f"eye{i}_face", -np.pi, np.pi, face, 0.25, 0.12, "turn",
             "where eye %d looks: ahead for distance with a partner, aside for a wide watch" % i,
             "the field it does not cover"),
        Gene(f"eye{i}_width", 0.35, 2.2, 1.1, 0.15, 0.08, "real",
             "a wide field", "rays spread thin over it, and energy by width"),
        Gene(f"eye{i}_range", 3.0, 16.0, 8.0, 1.0, 0.5, "real",
             "sight that reaches far", "energy by range"),
    ]


GENES: tuple[Gene, ...] = (
    # -- the body
    Gene("size", 0.5, 2.0, 1.0, 0.08, 0.04, "real",
         "a strong bite and a large energy store",
         "a slower body, a higher resting cost, seen from further, slowed by tall grass, "
         "stopped by gaps between rocks"),
    Gene("legs", 0.5, 2.0, 1.0, 0.08, 0.04, "real", "top speed", "energy when moving and at rest"),
    Gene("agility", 0.5, 2.0, 1.0, 0.08, 0.04, "real", "fast turns", "energy at rest"),
    Gene("hearing", 5.0, 30.0, 14.0, 1.5, 0.8, "real", "calls heard from far", "energy by range"),
    Gene("accent", 0.0, 1.0, 0.5, 0.15, 0.02, "turn",
         "the melody of its line's speech (the young inherit it, a little changed)",
         "nothing: a way of speaking of its own"),
    Gene("hue", 0.0, 1.0, 0.6, 0.08, 0.03, "turn",
         "a body hard to see on ground of its colour", "a body easy to see on the other ground"),
    Gene("gut", 0.0, 1.0, 0.1, 0.03, 0.03, "real", "energy from meat", "energy from plants"),
    Gene("venom", 0.0, 1.0, 0.0, 0.0, 0.03, "real",
         "a bite that sickens and harms more", "energy to keep it, every moment"),
    Gene("jaw", 0.1, 2.0, 0.3, 0.04, 0.03, "real",
         "a bite that hurts another animal", "energy at rest"),
    Gene("armour", 0.0, 0.8, 0.1, 0.03, 0.02, "real",
         "less harm from another's bite", "energy at rest and speed"),
    Gene("lust", 0.0, 1.0, 0.4, 0.08, 0.04, "real",
         "young: an urge that grows while it is grown, fed and touching a partner of its kind, "
         "and starts a courtship when it fires",
         "time held still beside another, and energy given to young"),
    Gene("choosy", 0.0, 1.0, 0.3, 0.08, 0.04, "real",
         "young by a suitor that gives food or displays (how much a courtship asks for)",
         "fewer courtships joined"),
    Gene("willing", 0.0, 1.0, 0.5, 0.08, 0.04, "real",
         "young: it joins a courtship a touching animal starts (the chance, times how fed it is)",
         "time held still beside another, and energy given to young"),
    Gene("court", 1.0, 8.0, 3.0, 0.3, 0.2, "real",
         "a larger litter from a longer mating (seconds together)",
         "both parents held in place, and exposed, for longer"),
    Gene("invest", 0.1, 0.8, 0.4, 0.04, 0.03, "real",
         "young born with more energy (the share of its energy a parent gives)",
         "a parent left hungry"),
    Gene("inherit", 0.0, 1.0, 1.0, 0.0, 0.03, "real",
         "young born with a share of what their parent learned (its synapses' change) and of "
         "both parents' strongest records and words",
         "young born with their parent's mistakes too"),
    # -- the eyes
    Gene("eyes", 1.0, float(EYES), 2.0, 0.3, 0.2, "whole",
         "one more field of view; two fields that overlap read distance precisely",
         "energy an eye, and fewer rays for each"),
    *_eye(0, 0.35), *_eye(1, -0.35), *_eye(2, 1.6), *_eye(3, -1.6),
    # -- the brain
    Gene("width", 16.0, 64.0, 32.0, 3.0, 2.0, "whole",
         "neurons in each of its two regions", "energy a neuron"),
    Gene("recall", 8.0, 32.0, 16.0, 2.0, 1.5, "whole",
         "moments its recall memory keeps", "energy a record"),
    Gene("records", 8.0, 32.0, 16.0, 2.0, 1.5, "whole",
         "bound moments and calls it keeps", "energy a record"),
    Gene("eta", -1.5, 0.5, 0.0, 0.15, 0.08, "real",
         "fast learning from what its actions bring (the actor's step, log 10)",
         "habits overwritten by one outcome"),
    Gene("heat", -1.3, 0.0, -0.7, 0.1, 0.05, "real",
         "trying other actions (the softmax temperature, log 10)", "acting on what it knows"),
    Gene("explore", 0.0, 3.0, 0.3, 0.05, 0.05, "real",
         "a want that widens what it tries (the arousal's heat: hungry, it samples at up to "
         "1 + explore times its temperature)",
         "a hungry animal that acts at random"),
    Gene("wake", 0.05, 0.6, 0.2, 0.03, 0.02, "real",
         "a calm brain that spends little (the outcome surprise that wakes it)",
         "lessons missed"),
    Gene("youth", 0.0, 600.0, 0.0, 0.0, 15.0, "whole",
         "moments of learning from everything after birth", "energy a lesson"),
    Gene("aging", -0.5, 2.0, 1.0, 0.15, 0.08, "real",
         "plasticity that lasts: how much it can learn before its steps shrink (log 10)",
         "skills overwritten late in life, and energy for late lessons"),
    Gene("want", 0.0, 0.03, 0.006, 0.002, 0.001, "real",
         "a hungry brain that wakes, tries other things and learns (the reward a moment a "
         "hungry body needs)",
         "lessons, and habits given up"),
    Gene("hold", 0.5, 0.98, 0.85, 0.03, 0.02, "real",
         "attention that stays on one thing", "attention slow to turn to a new thing"),
    Gene("wiring", 0.0, 1.0, 0.5, 0.29, 0.0, "draw",
         "the synapses it is born with", "nothing: a draw"),
    # -- the voice
    Gene("urge", 0.0, 1.0, 0.6, 0.08, 0.04, "real",
         "calls when little happens", "energy a call, and being heard"),
    Gene("mimic", 0.0, 1.0, 0.5, 0.1, 0.05, "real",
         "heard calls kept as its own", "its records filled with others' calls"),
    Gene("invent", 0.0, 1.0, 0.3, 0.08, 0.04, "real",
         "new calls made from kept ones", "kept calls said less often"),
)
V1 = len(GENES)  # the genes before Evolution v2; a world without ``rules.v2_genes`` draws these alone


def _look(name: str, low: float, high: float, start: float, kind: str = "real") -> Gene:
    return Gene(name, low, high, start, 0.03, 0.02, kind,
                "a look of its own: what others see of its line (the page draws it)",
                "nothing: it changes nothing in the body")


# -- Evolution v2: drives a line inherits, and looks. A world draws and mutates them where
# ``rules.v2_genes`` holds; elsewhere each stays at its start and changes nothing.
GENES = GENES + (
    Gene("brain_mutation", 0.0, 0.2, 0.03, 0.01, 0.005, "real",
         "young whose inherited synapses differ a little from the parent's (each matrix moved by "
         "this share of its size), so that behaviour varies and selection has something to choose",
         "young born with their skills shaken"),
    Gene("filial", 0.0, 0.03, 0.01, 0.002, 0.002, "real",
         "a young one that feels good near a parent (a reward a moment while young)",
         "young that stay by a parent instead of finding food"),
    Gene("imitate", 0.0, 1.0, 0.3, 0.05, 0.04, "real",
         "a young one that learns from what it sees a parent do (the lesson's weight, fading as "
         "it grows up)",
         "a parent's mistakes learned too"),
    Gene("care_drive", 0.0, 1.0, 0.2, 0.05, 0.04, "real",
         "a parent that feels its own young eat near it (a share of their food as its reward)",
         "time spent by its young"),
    Gene("pain", 0.2, 2.0, 1.0, 0.05, 0.04, "real",
         "a body that feels harm strongly and learns fast to avoid it",
         "fear that keeps it from food"),
    _look("hue2", 0.0, 1.0, 0.1, "turn"),  # the markings' colour
    _look("pattern", 0.0, 1.0, 0.1),  # plain, spots, stripes, bands by quarter; the density within
    _look("shade", 0.25, 0.85, 0.55),  # lightness
    _look("body", 0.6, 1.8, 1.0),  # length over width
    _look("leg_length", 0.2, 1.5, 0.6),
    _look("ear_size", 0.0, 1.0, 0.4),  # a size of 0: none
    _look("ear_form", 0.0, 1.0, 0.5),
    _look("horn_size", 0.0, 1.0, 0.0),
    _look("horn_form", 0.0, 1.0, 0.5),
    _look("tail_size", 0.0, 1.0, 0.5),
    _look("tail_form", 0.0, 1.0, 0.5),
    _look("crest_size", 0.0, 1.0, 0.0),
    _look("crest_form", 0.0, 1.0, 0.5),
    _look("spikes", 0.0, 1.0, 0.0),
    _look("stalks", 0.0, 1.0, 0.0),  # eye stalks
)
LOOK_NAMES: tuple[str, ...] = ("hue2", "pattern", "shade", "body", "leg_length", "ear_size", "ear_form",
                               "horn_size", "horn_form", "tail_size", "tail_form", "crest_size",
                               "crest_form", "spikes", "stalks")

NAMES: tuple[str, ...] = tuple(g.name for g in GENES)
# the gene lists of files written before a file named its genes, by their length
_FIRST = ("size", "legs", "agility", "hearing", "loud", "hue", "gut", "eyes", "eye0_face",
          "eye0_width", "eye0_range", "eye1_face", "eye1_width", "eye1_range", "eye2_face",
          "eye2_width", "eye2_range", "eye3_face", "eye3_width", "eye3_range", "width", "recall",
          "records", "eta", "heat", "wake", "youth", "aging", "want", "hold", "wiring", "urge",
          "mimic", "invent")
EARLIER: dict[int, tuple[str, ...]] = {len(_FIRST): _FIRST}  # later files name their genes


def remap(genomes: np.ndarray, names: Any = None) -> np.ndarray:
    """Genomes written under another list of genes, in this list: each gene by its name, a gene
    the file lacks at its start value."""
    genomes = np.atleast_2d(np.asarray(genomes, dtype=np.float64))
    if names is None:
        if genomes.shape[1] == COUNT:
            return genomes
        names = EARLIER.get(genomes.shape[1])
        if names is None:
            raise ValueError(f"genomes of {genomes.shape[1]} genes name no gene list this version knows")
    out = np.tile(START, (len(genomes), 1))
    for i, name in enumerate(names):
        if name in INDEX:
            out[:, INDEX[name]] = genomes[:, i]
    return out
INDEX: dict[str, int] = {name: i for i, name in enumerate(NAMES)}
COUNT = len(GENES)
LOW = np.array([g.low for g in GENES])
HIGH = np.array([g.high for g in GENES])
START = np.array([g.start for g in GENES])
SPREAD = np.array([g.spread for g in GENES])
STEP = np.array([g.step for g in GENES])
TURNS = np.array([g.kind == "turn" for g in GENES])
LOOKS = np.array([g.name in LOOK_NAMES for g in GENES])
DRAWS = np.array([g.kind == "draw" for g in GENES])
REDRAW = 0.04  # the chance that a child draws new wiring


def _fit(genomes: np.ndarray) -> np.ndarray:
    """Every gene inside its range: an angle wraps, any other gene stops at its bounds."""
    span = HIGH - LOW
    wrapped = LOW + np.mod(genomes - LOW, span)
    return np.where(TURNS, wrapped, np.clip(genomes, LOW, HIGH))


def founders(rng: np.random.Generator, count: int, spread: float = 1.0, genes: int = COUNT) -> np.ndarray:
    """``count`` genomes of one family: the start values, each of the first ``genes`` genes spread
    by its own deviation (the rest at their starts)."""
    genomes = np.tile(START, (count, 1))
    genomes[:, :genes] = START[:genes] + spread * SPREAD[:genes] * rng.standard_normal((count, genes))
    draws = DRAWS & (np.arange(COUNT) < genes)
    genomes[:, draws] = rng.random((count, int(draws.sum())))
    return _fit(genomes)


def mutate(rng: np.random.Generator, genome: np.ndarray, rate: float = 1.0, genes: int = COUNT,
           jump: float = 0.0) -> np.ndarray:
    """A child's genome: each of the first ``genes`` genes moved by its step (the rest kept); the
    wiring kept, or drawn anew at times; with ``jump``, each look among them jumps to a fresh
    value in its range at that chance."""
    child = np.array(genome, dtype=np.float64, copy=True)
    child[:genes] = genome[:genes] + rate * STEP[:genes] * rng.standard_normal(genes)
    redraw = rng.random(genes) < REDRAW * rate
    fresh = rng.random(genes)
    child[:genes] = np.where(DRAWS[:genes], np.where(redraw, fresh, genome[:genes]), child[:genes])
    if jump > 0.0:
        looks = np.flatnonzero(LOOKS[:genes])
        hit = rng.random(len(looks)) < jump
        new = LOW[looks] + (HIGH[looks] - LOW[looks]) * rng.random(len(looks))
        child[looks] = np.where(hit, new, child[looks])
    return _fit(child[None])[0]


MEASURED = (STEP > 0) & ~DRAWS  # the genes a genetic distance counts (not the wiring)


def distance(a: np.ndarray, b: np.ndarray, genes: int = COUNT) -> np.ndarray:
    """How far apart genomes are, for mating: the root mean square over the first ``genes``
    genes (the wiring left out) of each difference in units of that gene's mutation step, an
    angle the short way round. One birth moves a genome about 1; ``a`` and ``b`` broadcast."""
    keep = MEASURED & (np.arange(COUNT) < genes)
    d = np.abs(np.asarray(a)[..., keep] - np.asarray(b)[..., keep])
    span = (HIGH - LOW)[keep]
    d = np.where(TURNS[keep], np.minimum(d, span - d), d)
    return np.sqrt(np.mean((d / STEP[keep]) ** 2, axis=-1))


def value(genomes: np.ndarray, name: str) -> np.ndarray:
    """One gene's column, a whole gene rounded."""
    column = np.asarray(genomes)[..., INDEX[name]]
    return np.rint(column) if GENES[INDEX[name]].kind == "whole" else column


def as_dict(genome: np.ndarray) -> dict[str, float]:
    return {name: float(value(genome, name)) for name in NAMES}


def eyes(genomes: np.ndarray) -> dict[str, np.ndarray]:
    """The eyes a genome grows, at the cap's shape: for each of ``RAYS`` ray slots its angle
    from the heading, the reach of its eye, the eye it belongs to and whether the slot is in use;
    and for each eye its face, width, range and whether the body has it."""
    g = np.atleast_2d(np.asarray(genomes, dtype=np.float64))
    n = len(g)
    count = np.clip(value(g, "eyes"), 1, EYES).astype(np.int64)
    face = np.stack([g[:, INDEX[f"eye{i}_face"]] for i in range(EYES)], axis=1)
    width = np.stack([g[:, INDEX[f"eye{i}_width"]] for i in range(EYES)], axis=1)
    reach = np.stack([g[:, INDEX[f"eye{i}_range"]] for i in range(EYES)], axis=1)
    has = np.arange(EYES)[None, :] < count[:, None]
    per = RAYS // count  # the rays of each eye
    slot = np.arange(RAYS)[None, :]
    eye = np.minimum(slot // per[:, None], EYES - 1)
    used = slot < (per * count)[:, None]
    within = slot - eye * per[:, None]
    share = (within + 0.5) / per[:, None] - 0.5  # -.5 to .5 across the eye's field
    rows = np.arange(n)[:, None]
    angle = face[rows, eye] + share * width[rows, eye]
    return {
        "angle": angle, "reach": np.where(used, reach[rows, eye], 0.0), "eye": eye,
        "used": used, "spacing": width[rows, eye] / per[:, None],
        "face": face, "width": width, "range": reach, "has": has, "count": count,
    }
