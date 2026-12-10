"""The live parrot's training world: a trainer in front of the parrot who holds one thing up at a
time, speaks, asks and pays, and the sounds a trainer makes that the parrot has never heard.

The kinds of things, their colours and materials and the teacher's questions are the meaning
lane's (``benchmarks/meaning/night.py`` on cadence ``lane-0100-meaning``), restricted to the
questions about the thing held up (at a webcam a visitor shows one thing at a time) and to the
words and question wordings of the parrot page's starting sounds (``site/voice/words.json``), so
that every answer has the parrot's own rendering and every question is one the page's ear knows.
Three things are new.

- **The trainer** is seen: a face at a bearing in front of the parrot, or no one.
- **Sounds.** A visitor's own phrase ("this is my lucky stone") is one sound, kept whole. The
  training world draws such sounds from ``SOUNDS``: forms the parrot hears and can say, which name
  nothing until a trainer says one while holding a thing up. Which sound names which thing is drawn
  anew for every life, so the parrot can answer only from what it keeps of this life.
- **Novel things.** Besides the lane's kinds, a trainer may hold up a thing of no kind the parrot
  knows (any shape, colour, size and surface) and name it with a sound.

Bearings are the parrot's: radians from straight ahead, positive to the parrot's left. A side is
named as the trainer facing the parrot sees it: a thing at the parrot's left is on the trainer's
right.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from .senses import Seen

KINDS: dict[str, tuple[tuple[float, ...], float, tuple[str, ...], tuple[str, ...]]] = {
    "apple": ((.90, .10, .00, .30, .10, .50), .08, ("fruit",), ("red", "green", "yellow")),
    "banana": ((.15, .90, .00, .00, .20, .20), .18, ("fruit",), ("yellow", "green")),
    "ball": ((.95, .10, .10, .00, .10, .50), .12, ("plastic", "cloth", "wood"), ()),
    "block": ((.05, .30, .00, .00, .30, .45), .10, ("wood", "plastic"), ()),
    "cup": ((.85, .20, .90, .90, .20, .55), .09, ("glass", "plastic", "metal"), ()),
    "key": ((.10, .90, .00, .60, .70, .10), .07, ("metal",), ()),
}
KIND_NAMES = tuple(KINDS)
ROUND = ("apple", "ball", "cup")
COLOURS: dict[str, tuple[float | None, float, float]] = {
    "red": (0.0, .90, .50), "yellow": (60.0, .90, .60), "green": (120.0, .80, .45),
    "blue": (230.0, .85, .45), "white": (None, .05, .95), "black": (None, .05, .08)}
CHROMATIC = tuple(c for c, v in COLOURS.items() if v[0] is not None)
# material: gloss, roughness, translucency, softness
MATERIALS: dict[str, tuple[float, float, float, float]] = {
    "fruit": (.60, .20, .10, .75), "wood": (.20, .70, .00, .20), "metal": (.90, .10, .00, .00),
    "glass": (.90, .05, .80, .00), "cloth": (.05, .80, .05, .90), "plastic": (.55, .20, .25, .25)}
EDIBLE = ("fruit",)
SIDES = ("left", "front", "right")  # as the trainer facing the parrot sees them
SIDE = math.radians(15)  # beyond this from straight ahead a thing is to one side
QUESTION_WORDS = ("what", "is", "this", "colour", "where", "material", "can", "you", "eat")
# the words the parrot can say: every answer, each with the parrot's own rendering on the page
ANSWERS = KIND_NAMES + tuple(COLOURS) + tuple(MATERIALS) + SIDES + ("round", "yes", "no")
WORDS = ANSWERS + QUESTION_WORDS  # the words it hears
PRAISE = "<click>"  # the trainer's bridge signal, at once after a right reply
SOUND_COUNT = 64
SOUNDS = tuple(f"~{i:02d}" for i in range(SOUND_COUNT))  # a visitor's phrases, kept whole
# the head: the bearings it can turn to, left positive, in front of the parrot
HEAD = tuple(math.radians(d) for d in (-60, -45, -30, -15, 0, 15, 30, 45, 60))
AHEAD = HEAD.index(0.0)
FRONT = math.radians(50)  # a thing held up, or the trainer, is within this of straight ahead


def head_unit(angle: float) -> int:
    """The head's unit nearest a bearing; a bearing beyond the head's reach at its last unit."""
    a = float(np.clip(angle, HEAD[0], HEAD[-1]))
    return int(np.argmin([abs(a - h) for h in HEAD]))


def side_of(angle: float) -> str:
    """The side a thing at this bearing is on, as the trainer facing the parrot names it
    (``front``: straight ahead of the parrot)."""
    if angle > SIDE:
        return "right"
    if angle < -SIDE:
        return "left"
    return "front"


@dataclass
class Thing:
    kind: str  # a kind of KINDS, or "" for a novel thing
    colour: str
    material: str  # "" for a novel thing
    shape: np.ndarray
    width: float
    hue: float
    saturation: float
    lightness: float
    surface: np.ndarray
    bearing: float = 0.0
    distance: float = 0.6

    def again(self, rng: np.random.Generator, bearing: float, distance: float) -> Thing:
        """The same thing held up again, as a new look reports it: each reading drawn again
        around the thing's own (a judged eye does not report a thing twice alike)."""
        return Thing(self.kind, self.colour, self.material,
                     np.clip(self.shape + rng.normal(0, .04, 6), 0, 1),
                     float(self.width * math.exp(rng.normal(0, .08))),
                     self.hue + float(rng.normal(0, math.radians(6))),
                     float(np.clip(self.saturation + rng.normal(0, .03), 0, 1)),
                     float(np.clip(self.lightness + rng.normal(0, .03), 0, 1)),
                     np.clip(self.surface + rng.normal(0, .04, 4), 0, 1), bearing, distance)

    def glance(self, rng: np.random.Generator) -> Thing:
        """The thing as the eye reads it this moment: each reading drawn around the look's own
        at half the spread of a new look (no two moments' readings of a thing are alike)."""
        return Thing(self.kind, self.colour, self.material,
                     np.clip(self.shape + rng.normal(0, .02, 6), 0, 1),
                     float(self.width * math.exp(rng.normal(0, .04))),
                     self.hue + float(rng.normal(0, math.radians(3))),
                     float(np.clip(self.saturation + rng.normal(0, .015), 0, 1)),
                     float(np.clip(self.lightness + rng.normal(0, .015), 0, 1)),
                     np.clip(self.surface + rng.normal(0, .02, 4), 0, 1),
                     self.bearing + float(rng.normal(0, math.radians(1))), self.distance)

    def seen(self) -> Seen:
        return Seen(hue=self.hue, saturation=self.saturation, lightness=self.lightness,
                    shape=self.shape, width=self.width, direction=self.bearing,
                    distance=self.distance, salient=True, surface=self.surface)


def thing(rng: np.random.Generator, kind: str, bearing: float = 0.0, distance: float = 0.6, *,
          colour: str | None = None, material: str | None = None) -> Thing:
    proto, width, materials, colours = KINDS[kind]
    colour = colour or str(rng.choice(colours or tuple(COLOURS)))
    material = material or str(rng.choice(materials))
    hue_deg, sat, light = COLOURS[colour]
    surface = np.clip(np.asarray(MATERIALS[material]) + rng.normal(0, .06, 4), 0, 1)
    return Thing(kind, colour, material, np.clip(np.asarray(proto) + rng.normal(0, .06, 6), 0, 1),
                 float(width * math.exp(rng.normal(0, .12))),
                 math.radians(float(rng.uniform(0, 360)) if hue_deg is None
                              else hue_deg + float(rng.normal(0, 8))),
                 float(np.clip(sat + rng.normal(0, .04), 0, 1)),
                 float(np.clip(light + rng.normal(0, .04), 0, 1)), surface, bearing, distance)


def novel(rng: np.random.Generator, bearing: float = 0.0, distance: float = 0.6) -> Thing:
    """A thing of no kind the parrot knows: any shape, any colour, any size and surface."""
    colour = str(rng.choice(tuple(COLOURS)))
    hue_deg, sat, light = COLOURS[colour]
    return Thing("", colour, "", rng.uniform(0, 1, 6),
                 float(math.exp(rng.uniform(math.log(0.03), math.log(0.3)))),
                 math.radians(float(rng.uniform(0, 360)) if hue_deg is None
                              else hue_deg + float(rng.normal(0, 8))),
                 float(np.clip(sat + rng.normal(0, .04), 0, 1)),
                 float(np.clip(light + rng.normal(0, .04), 0, 1)), rng.uniform(0, 1, 4),
                 bearing, distance)


def held_place(rng: np.random.Generator, trainer: float | None) -> tuple[float, float]:
    """Where a trainer holds a thing up: near the trainer's face, or anywhere in front where no
    one is seen; a bearing and a distance."""
    near = trainer if trainer is not None else float(rng.uniform(-FRONT, FRONT))
    angle = float(np.clip(near + rng.normal(0, math.radians(15)), -FRONT, FRONT))
    return angle, float(rng.uniform(0.45, 0.8))


@dataclass
class Question:
    words: list[str]
    answer: str
    form: str


FOCUS_FORMS = ("name", "colour_this", "where", "material_this", "is_colour", "is_round",
               "can_eat")


def ask(form: str, x: Thing, rng: np.random.Generator) -> Question | None:
    """A question of ``form`` about the thing held up, or None where it has no one right answer
    (a novel thing has no born name, no material word and no shape the parrot knows)."""
    if not x.kind and form in ("name", "material_this", "is_round", "can_eat"):
        return None
    if not x.kind and form in ("colour_this", "is_colour") and x.colour not in CHROMATIC:
        return None  # an odd shape's white or black is not told from its lightness alone
    if form == "name":
        return Question(["what", "is", "this"], x.kind, form)
    if form == "colour_this":
        return Question(["what", "colour", "is", "this"], x.colour, form)
    if form == "where":
        return Question(["where", "is", "this"], side_of(x.bearing), form)
    if form == "material_this":
        return Question(["what", "material", "is", "this"], x.material, form)
    if form == "is_colour":  # yes or no, as often one as the other
        c = x.colour if rng.random() < 0.5 else str(rng.choice(
            [c for c in COLOURS if c != x.colour]))
        return Question(["is", "this", c], "yes" if c == x.colour else "no", form)
    if form == "is_round":
        return Question(["is", "this", "round"], "yes" if x.kind in ROUND else "no", form)
    if form == "can_eat":
        return Question(["can", "you", "eat", "this"],
                        "yes" if x.material in EDIBLE else "no", form)
    raise ValueError(form)
