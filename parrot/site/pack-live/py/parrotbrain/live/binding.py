"""The binding school: a parrot with no words of its own learns, from its trainer alone, which sound
goes with which thing and with which of the thing's colours, and says it when asked.

**No vocabulary at birth.** The voice has one unit for each of ``SOUNDS`` (a visitor's phrases,
each kept whole) and silence; no unit names a kind, a colour or an answer. Every life draws anew
which phrase the trainer uses for each thing's name, for each colour and for each of the two
questions, so no phrase means anything across lives: a right answer is this life's binding, read
from the recall memory.

**How a binding is taught** (as Pepperberg taught Alex, the model and the answer in turn): the
trainer holds a thing up, asks its question (one phrase, kept whole: "what colour is this?"), then
says the answer ("white"), and the parrot says the answer back. The recall memory keeps each
moment with the moment that followed it (``recall_next``): the moment of the question, the thing
in view, keeps the answer as what came next. Asked the same question with the thing in view, the
read finds that moment and its next, and the answer comes from there. The thing's name is the
answer to one question and its colour the answer to the other, so the question selects the
relation.

**The exchanges** (``FORMS``):

- ``imitate``: the trainer says a phrase; the parrot says it back.
- ``tell``: the trainer holds a thing up and says its name; the parrot says it back.
- ``teach_name`` / ``teach_colour``: the trainer asks the question, then says the answer; the
  parrot says the answer back (and, asked a binding it has been taught, answers at the question).
- ``ask_name`` / ``ask_colour``: later in the life the trainer holds a taught thing up again (as a
  new look reports it) and asks; the answer is the bound phrase.
- ``ask_other``: the colour question about another thing of a colour taught on a different thing
  (does the colour's phrase go with the colour, beyond the thing it was taught on).
- ``ask_unknown``: a question about a thing nothing was taught about; the right reply is silence.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from .anatomy import HAND_SET, compose
from .school import LINGER, SCHOOL, TAIL, look_at
from .senses import Eyes, Forms, Line
from .world import HEAD, KIND_NAMES, PRAISE, SOUNDS, Thing, held_place, novel, thing

NAME, COLOUR = "name", "colour"
FORMS = ("imitate", "tell", "teach_name", "teach_colour", "ask_name", "ask_colour", "ask_other",
         "ask_unknown")
MIX: dict[str, float] = {"imitate": .1, "tell": .12, "teach_name": .14, "teach_colour": .14,
                         "ask_name": .18, "ask_colour": .18, "ask_other": .06, "ask_unknown": .08}
NURSERY: dict[str, float] = {"imitate": .45, "tell": .25, "teach_name": .15, "teach_colour": .15}


class Parrot:
    """The deep brain with its eyes, ear, voice and head, for one founder: a voice of phrases only."""

    def __init__(self, seed: int, genome: dict[str, Any] | None = None, *, streams: int = 16,
                 backend: str = "cpu"):
        self.seed, self.streams = int(seed), int(streams)
        self.genome = {**HAND_SET, **SCHOOL, **(genome or {})}
        self.eyes = Eyes(slots=1, surfaces=4, directions=24)
        self.forms = Forms(width=128, active=6, seed=self.seed)
        order = np.random.default_rng(np.random.SeedSequence([self.seed, 334, 2])).permutation(len(SOUNDS))
        self.voice = [SOUNDS[int(i)] for i in order]
        self.unit = {w: i for i, w in enumerate(self.voice)}
        self.silence = len(self.voice)
        self.forms(PRAISE)
        for s in SOUNDS:  # the codes, drawn in a fixed order
            self.forms(s)
        self.face = Line(len(HEAD), HEAD[0], HEAD[-1])
        self.ear = self.forms.width
        self.glimpse = self.eyes.slot_width
        self.inputs = self.glimpse + 1 + len(HEAD) + self.ear
        self.brain = compose(self.genome, self.inputs, len(self.voice), ear=self.ear,
                             gaze=len(HEAD), seed=self.seed, backend=backend)
        self.work = {"moments": 0, "stream_moments": 0, "lessons": 0, "pistachios": 0}

    def said(self, unit: int) -> str | None:
        return None if int(unit) >= self.silence else self.voice[int(unit)]

    def row(self, held: Thing | None, trainer: float | None, heard: list[str]) -> np.ndarray:
        """One stream's observation: the glimpse, the face and the ear."""
        face = np.zeros(1 + len(HEAD))
        if trainer is not None:
            face[0] = 1.0
            face[1:] = self.face(trainer)
        ear = np.zeros(self.ear)
        for w in heard:
            ear += self.forms(w)
        return np.concatenate([self.eyes.slot(None if held is None else held.seen()), face, ear])


@dataclass
class Exchange:
    """One exchange: what the trainer holds up and says on each moment, and the parrot's turns
    (moment: the right reply, None for silence)."""

    held: list[Thing | None]
    heard: list[str | None]
    turns: dict[int, str | None]
    form: str
    trainer: float | None

    def pad(self, before: int) -> None:
        self.held = [None] * before + self.held
        self.heard = [None] * before + self.heard
        self.turns = {t + before: a for t, a in self.turns.items()}

    @property
    def length(self) -> int:
        return len(self.heard)


@dataclass
class Stream:
    """One stream's life: its trainer, the phrases still unused, the trainer's two questions, the
    things it holds up (each with its name once one is given) and the colours' phrases."""

    trainer: float | None
    phrases: list[str]
    question: dict[str, str]
    things: list[Thing] = field(default_factory=list)
    names: dict[int, str] = field(default_factory=dict)     # thing index: its name
    colours: dict[str, str] = field(default_factory=dict)   # colour: its phrase
    taught: set[tuple[int, str]] = field(default_factory=set)  # (thing, relation) taught with its question


def new_stream(rng: np.random.Generator, seen: float = 0.9) -> Stream:
    trainer = float(rng.uniform(-HEAD[-1] * 0.8, HEAD[-1] * 0.8)) if rng.random() < seen else None
    phrases = [SOUNDS[int(i)] for i in rng.permutation(len(SOUNDS))]
    question = {NAME: phrases.pop(), COLOUR: phrases.pop()}
    return Stream(trainer, phrases, question)


def answer_of(st: Stream, k: int, relation: str) -> str:
    """The phrase for thing ``k``'s ``relation``, given a new one the first time."""
    x = st.things[k]
    if relation == NAME:
        if k not in st.names:
            st.names[k] = st.phrases.pop()
        return st.names[k]
    if x.colour not in st.colours:
        st.colours[x.colour] = st.phrases.pop()
    return st.colours[x.colour]


def exchange(st: Stream, form: str, rng: np.random.Generator) -> Exchange:
    """One exchange of ``form`` in stream ``st``'s life."""
    if st.trainer is not None:  # the trainer moves a little between exchanges
        st.trainer = float(np.clip(st.trainer + rng.normal(0, np.radians(6)), HEAD[0], HEAD[-1]))

    def fresh() -> int:
        b, d = held_place(rng, st.trainer)
        x = novel(rng, b, d) if rng.random() < 0.35 else thing(rng, str(rng.choice(KIND_NAMES)), b, d)
        st.things.append(x)
        return len(st.things) - 1

    def shown(k: int) -> Thing:  # a thing held up again, as a new look reports it
        return st.things[k].again(rng, *held_place(rng, st.trainer))

    def known(relation: str) -> list[int]:
        return sorted(k for k, r in st.taught if r == relation)

    if form in ("ask_name", "ask_colour") and not known(NAME if form == "ask_name" else COLOUR):
        form = "teach_name" if form == "ask_name" else "teach_colour"
    if form == "ask_other":
        taught_colours = {st.things[k].colour for k in known(COLOUR)}
        if not taught_colours:
            form = "teach_colour"
    if len(st.phrases) < 4 and form in ("tell", "teach_name", "teach_colour"):
        form = "ask_name" if known(NAME) else "imitate"
    if form == "imitate":
        s = SOUNDS[int(rng.integers(len(SOUNDS)))]
        return Exchange([None] * (2 + TAIL), [None, s] + [None] * TAIL, {1: s}, form, st.trainer)
    if form == "tell":
        k = fresh() if rng.random() < 0.7 or not st.names else int(rng.choice(list(st.names)))
        a = answer_of(st, k, NAME)
        x = shown(k)
        return Exchange([x] * (2 + TAIL), [None, a] + [None] * TAIL, {1: a}, form, st.trainer)
    if form in ("teach_name", "teach_colour"):
        relation = NAME if form == "teach_name" else COLOUR
        k = fresh() if rng.random() < 0.75 or not st.things else int(rng.integers(len(st.things)))
        # it can answer at the question where this binding was taught before, or where the colour
        # already has its phrase (taught on another thing)
        before = (k, relation) in st.taught or (relation == COLOUR and st.things[k].colour in st.colours)
        a = answer_of(st, k, relation)
        st.taught.add((k, relation))
        x = shown(k)
        q = st.question[relation]
        return Exchange([x] * (3 + TAIL), [None, q, a] + [None] * TAIL, {1: a if before else None, 2: a},
                        form, st.trainer)
    if form in ("ask_name", "ask_colour"):
        relation = NAME if form == "ask_name" else COLOUR
        k = int(rng.choice(known(relation)))
        a = answer_of(st, k, relation)
        x = shown(k)
        return Exchange([x] * (2 + TAIL), [None, st.question[relation]] + [None] * TAIL, {1: a}, form,
                        st.trainer)
    if form == "ask_other":  # another thing, of a colour taught on a different thing
        colours = sorted({st.things[k].colour for k in known(COLOUR)})
        c = str(rng.choice(colours))
        b, d = held_place(rng, st.trainer)
        for _ in range(50):
            x = novel(rng, b, d) if rng.random() < 0.35 else thing(rng, str(rng.choice(KIND_NAMES)), b, d)
            if x.colour == c:
                break
        else:
            x = thing(rng, "ball", b, d, colour=c)
        return Exchange([x] * (2 + TAIL), [None, st.question[COLOUR]] + [None] * TAIL, {1: st.colours[c]},
                        form, st.trainer)
    if form == "ask_unknown":  # a thing nothing was taught about: no answer is right but silence
        b, d = held_place(rng, st.trainer)
        x = novel(rng, b, d)
        for _ in range(50):
            if x.colour not in st.colours:
                break
            x = novel(rng, b, d)
        else:  # every colour has its phrase: the name question about the new thing
            return Exchange([x] * (2 + TAIL), [None, st.question[NAME]] + [None] * TAIL, {1: None}, form,
                            st.trainer)
        relation = NAME if rng.random() < 0.5 else COLOUR
        return Exchange([x] * (2 + TAIL), [None, st.question[relation]] + [None] * TAIL, {1: None}, form,
                        st.trainer)
    raise ValueError(form)


def block(streams: list[Stream], rng: np.random.Generator,
          mix: dict[str, float] | None = None) -> list[Exchange]:
    """One exchange a stream, of forms drawn from ``mix``, padded to run in lockstep."""
    mix = mix or MIX
    names = list(mix)
    p = np.asarray([mix[k] for k in names], float)
    exs = [exchange(st, names[int(rng.choice(len(names), p=p / p.sum()))], rng) for st in streams]
    for ex in exs:  # the thing stays held a few quiet moments after the reply
        linger = int(rng.integers(0, LINGER + 1))
        ex.held += [ex.held[-1]] * linger
        ex.heard += [None] * linger
    width = max(ex.length for ex in exs)
    for ex in exs:
        spare = width - ex.length
        after = int(rng.integers(0, spare + 1))
        ex.held += [ex.held[-1]] * after
        ex.heard += [None] * after
        ex.pad(spare - after)
    return exs


@dataclass
class Tally:
    """Right replies by form (a turn whose right reply is silence counts under ``<form>_quiet``),
    the head's looks and silence out of turn, over a run."""

    right: dict[str, list[bool]] = field(default_factory=dict)
    head: list[bool] = field(default_factory=list)
    credit: dict[str, list[float]] = field(default_factory=dict)
    quiet: list[bool] = field(default_factory=list)

    def add(self, form: str, ok: bool) -> None:
        self.right.setdefault(form, []).append(bool(ok))

    def summary(self) -> dict[str, Any]:
        out: dict[str, Any] = {f: round(float(np.mean(v)), 3) for f, v in self.right.items()}
        if self.head:
            out["head"] = round(float(np.mean(self.head)), 3)
        if self.quiet:
            out["quiet"] = round(float(np.mean(self.quiet)), 3)
        for k, v in self.credit.items():
            out[k] = float(np.mean(v)) if v else None
        return out


def run(p: Parrot, brain: Any, exs: list[Exchange], rng: np.random.Generator, tally: Tally, *,
        learn: bool, forget: bool = False, temperature: float | None = None) -> np.ndarray:
    """One block on ``brain``: taught and paid (``learn``) or frozen and greedy (sampled at
    ``temperature`` where one is given), with ``forget`` every recall slot emptied before each act
    (the memory's control). Returns the last observation."""
    n = len(exs)
    own: list[str | None] = [None] * n
    click = np.zeros(n, bool)
    outcome = np.zeros(n)
    x = np.zeros((n, p.inputs))
    for t in range(exs[0].length):
        heard = [[w for w in (ex.heard[t], own[i], PRAISE if click[i] else None) if w is not None]
                 for i, ex in enumerate(exs)]
        x = np.stack([p.row(None if ex.held[t] is None else ex.held[t].glance(rng), ex.trainer, heard[i])
                      for i, ex in enumerate(exs)])
        hearing = [ex.heard[t] is not None or own[i] is not None or click[i] for i, ex in enumerate(exs)]
        head = np.array([look_at(ex.held[t], ex.trainer, hearing[i]) for i, ex in enumerate(exs)])
        if learn:
            if brain.pending_feedback:
                brain.learn(outcome, np.zeros(n, bool), x)
            voice = np.array([p.unit[ex.turns[t]] if ex.turns.get(t) is not None else p.silence
                              for ex in exs])
            weight = float(getattr(p, "turn_weight", 1.0))  # the parrot's turns weigh more
            rows = None if weight == 1.0 else np.array([weight if t in ex.turns else 1.0 for ex in exs])
            report = brain.lesson(x, np.stack([voice, head], 1), weights=rows)
            p.work["lessons"] += 1
            motor = report.get("credit_motor_contrast")
            if motor:
                for name in ("module_0", "module_1", "association"):
                    c = report.get(f"credit_{name}_contrast")
                    if c is not None:
                        tally.credit.setdefault(f"credit_{name}", []).append(float(c) / motor)
            action = np.asarray(brain.act(x)).reshape(n, -1)
        else:
            if forget:
                brain.recall.reset(n)
            action = np.asarray(brain.act(x, greedy=temperature is None, temperature=temperature)).reshape(n, -1)
        p.work["moments"] += 1
        p.work["stream_moments"] += n
        tally.head += [bool(a == h) for a, h in zip(action[:, 1], head, strict=True)]
        outcome = np.zeros(n)
        click = np.zeros(n, bool)
        for i, ex in enumerate(exs):
            w = p.said(int(action[i, 0]))
            if t in ex.turns:
                right = ex.turns[t]
                ok = w == right
                tally.add(ex.form if right is not None else f"{ex.form}_quiet", ok)
                if ok and right is not None and learn:
                    outcome[i], click[i] = 1.0, True
                    p.work["pistachios"] += 1
            else:
                tally.quiet.append(w is None)
            own[i] = w
    return x


def life(p: Parrot, rng: np.random.Generator, blocks: int, tally: Tally, *, learn: bool = True,
         brain: Any = None, mix: dict[str, float] | None = None, forget: bool = False,
         temperature: float | None = None) -> None:
    """One life of ``blocks`` exchanges a stream: the slots begin empty and end with it."""
    brain = p.brain if brain is None else brain
    brain.reset()
    streams = [new_stream(rng) for _ in range(p.streams)]
    x = None
    for _ in range(blocks):
        x = run(p, brain, block(streams, rng, mix), rng, tally, learn=learn, forget=forget,
                temperature=temperature)
    if learn and brain.pending_feedback and x is not None:
        brain.learn(np.zeros(p.streams), np.ones(p.streams, bool), x)


def read(p: Parrot, rng: np.random.Generator, lives: int = 2, blocks: int = 24,
         mix: dict[str, float] | None = None, brain: Any = None,
         forget: bool = False, temperature: float | None = None) -> dict[str, Any]:
    """Frozen readings: a copy of the brain answers greedily through ``lives`` lives, learning
    nothing. With ``forget`` every slot is emptied before each act."""
    frozen = copy.deepcopy(p.brain if brain is None else brain)
    tally = Tally()
    for _ in range(lives):
        life(p, rng, blocks, tally, learn=False, brain=frozen, mix=mix, forget=forget, temperature=temperature)
    return tally.summary()


__all__ = ["COLOUR", "FORMS", "MIX", "NAME", "NURSERY", "Exchange", "Parrot", "Stream", "Tally", "block",
           "exchange", "life", "new_stream", "read", "run"]
