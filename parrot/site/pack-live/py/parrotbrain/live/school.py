"""The parrot's school: the deep brain with its eyes, ear, voice and head, and the exchanges of
its bootstrap.

**What the parrot senses each moment** (one row a stream):

- *the glimpse*: what the eyes report of the thing held up (``senses.Eyes``, one slot with surface
  readings), zeros where nothing is held up;
- *the face*: whether a trainer is seen, and the trainer's bearing on tuned inputs that tile the
  head's reach;
- *the ear*: the sum of the codes of what is heard this moment (``senses.Forms``): the trainer's
  word or sound, the parrot's own voice of the moment before, and the trainer's click.

**What it does each moment**: the voice says one word or sound, or nothing, and the head turns to
one of the bearings of ``world.HEAD``.

**How it is taught**: in exchanges. Before each act the teacher labels the moment (``lesson``):
the voice is quiet while the trainer speaks and after the parrot's reply, and at the parrot's
turn, the moment of the trainer's last word (as the meaning lane's first lessons: what the ear
hears reaches the voice directly, ``ear_motor``), says the answer; the head looks at whoever is heard, or at the thing held up while no one
speaks, or at the trainer, or ahead. The voice's act at its turn is drawn from the brain's policy,
and a right reply earns the pistachio: the click is heard at once and the reward is its outcome.

**The exchanges** (``FORMS``):

- ``imitate``: the trainer says an answer word or a sound, the parrot says it back.
- ``told``: the trainer holds a thing up and says a sound (a visitor's phrase); the parrot says it
  back. The thing and its sound are this life's: nothing in the cortex knows them.
- ``ask_told``: later in the same life the trainer holds a told thing up again, as a new look
  reports it or as before, and asks ``what is this``. The answer is the sound it was told, which
  only the recall memory holds.
- ``look``: the trainer holds a thing up and says nothing; the parrot names it (the sound it was
  told, or its kind).
- the focus questions of ``world.FOCUS_FORMS``: the born facts of the thing held up.

Which sound names which thing is drawn anew every life, and a life's slots are emptied at its
end, so a right answer to ``ask_told`` is the recall memory read and used.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from .anatomy import HAND_SET, compose
from .senses import Eyes, Forms, Line
from .world import (AHEAD, ANSWERS, FOCUS_FORMS, HEAD, KIND_NAMES, PRAISE, SOUNDS, WORDS, Thing,
                    ask, head_unit, held_place, novel, thing)

# The school's composition over the founder's: the meaning lane's deep parrot (two processing
# regions and the association region, the apical compartment at a quarter, deep teaching, the
# heard history of three blocks, the eyes and the ear reaching the bottom and the top, the ear the
# voice) with the motor's held returns, and the recall memory as a cache of what this life told.
SCHOOL: dict[str, Any] = {
    "depth": 2,
    "module_width": 128,
    "association": 128,
    "apical": 0.25,
    "returns": 1.0,
    "teaching": "deep",
    "history_decays": (0.0, 0.5, 0.8),
    "working_memory_amplitude": 3.0,
    "carried_gain": 0.01,
    "temperature": 0.2,
    "actor_eta": 0.1,
    "actor_hold": 0.93,
    "ear_entry": "both",
    "eyes_entry": "both",
    "ear_motor": 1,
    "recall": 1,
    "recall_heads": 1,
    "recall_capacity": 256,
    # named by the genome alone: settings of ``Brain.compose``
    "recall_strength": True,
    "recall_importance": True,
    "recall_again": 0.99,
    "recall_match": 0.9,
    "recall_temperature": 1.0,
    "recall_position_reward": 0.0,
    "learning_surprise_slots": True,
    "learning_credit_window": 15,
}

FORMS = ("imitate", "told", "ask_told", "look") + FOCUS_FORMS
MIX: dict[str, float] = {"imitate": .12, "told": .18, "ask_told": .22, "look": .1,
                         **{f: .38 / len(FOCUS_FORMS) for f in FOCUS_FORMS}}
TAIL = 1  # moments after the parrot's turn: the click and its own reply heard
LINGER = 5  # at most this many more quiet moments with the thing still held


class Parrot:
    """The deep brain with its eyes, ear, voice and head, for one founder."""

    def __init__(self, seed: int, genome: dict[str, Any] | None = None, *, streams: int = 16,
                 backend: str = "cpu"):
        self.seed, self.streams = int(seed), int(streams)
        self.genome = {**HAND_SET, **SCHOOL, **(genome or {})}
        self.eyes = Eyes(slots=1, surfaces=4, directions=24)
        self.forms = Forms(width=128, active=6, seed=self.seed)
        sayable = ANSWERS + SOUNDS
        order = np.random.default_rng(np.random.SeedSequence([self.seed, 334, 2])).permutation(
            len(sayable))
        self.voice = [sayable[int(i)] for i in order]
        self.unit = {w: i for i, w in enumerate(self.voice)}
        self.silence = len(self.voice)
        for w in WORDS:  # the codes, drawn in a fixed order
            self.forms(w)
        self.forms(PRAISE)
        for s in SOUNDS:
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


def look_at(held: Thing | None, trainer: float | None, hearing: bool) -> int:
    """The head's teacher: whoever is heard, else the thing held up, else the trainer, else
    ahead."""
    if trainer is not None and (hearing or held is None):
        return head_unit(trainer)
    if held is not None:
        return head_unit(held.bearing)
    return AHEAD


@dataclass
class Exchange:
    """One exchange of a stream: what the trainer holds up and says on each moment (None:
    nothing), the parrot's turn and its right reply."""

    held: list[Thing | None]
    heard: list[str | None]
    turn: int
    answer: str
    form: str
    trainer: float | None

    def pad(self, before: int) -> None:
        """Moments of nothing before the exchange (the streams of a block run in lockstep)."""
        self.held = [None] * before + self.held
        self.heard = [None] * before + self.heard
        self.turn += before

    @property
    def length(self) -> int:
        return len(self.heard)


@dataclass
class Stream:
    """One stream's life: where its trainer stands, the sounds still unused in this life and the
    things it was told a sound for."""

    trainer: float | None
    sounds: list[str]
    told: list[tuple[Thing, str]] = field(default_factory=list)


def new_stream(rng: np.random.Generator, seen: float = 0.9) -> Stream:
    trainer = float(rng.uniform(-HEAD[-1] * 0.8, HEAD[-1] * 0.8)) if rng.random() < seen else None
    return Stream(trainer, [SOUNDS[int(i)] for i in rng.permutation(len(SOUNDS))])


def exchange(st: Stream, form: str, rng: np.random.Generator) -> Exchange:
    """One exchange of ``form`` in stream ``st``'s life."""
    if st.trainer is not None:  # the trainer moves a little between exchanges
        st.trainer = float(np.clip(st.trainer + rng.normal(0, np.radians(6)), HEAD[0], HEAD[-1]))
    told_kinds = {x.kind for x, _ in st.told}

    def fresh() -> Thing:
        b, d = held_place(rng, st.trainer)
        if rng.random() < 0.35:
            return novel(rng, b, d)
        kinds = [k for k in KIND_NAMES if k not in told_kinds] or list(KIND_NAMES)
        return thing(rng, str(rng.choice(kinds)), b, d)

    def held_for(n: int, x: Thing) -> list[Thing | None]:
        return [x] * n

    if form == "ask_told" and not st.told:
        form = "told"
    if form == "imitate":
        sayable = ANSWERS + SOUNDS
        w = sayable[int(rng.integers(len(sayable)))]
        x = fresh() if rng.random() < 0.3 and w in ANSWERS else None
        return Exchange([x] * (1 + TAIL), [w] + [None] * TAIL, 0, w, form, st.trainer)
    if form == "told":
        if st.told and rng.random() < 0.2:  # told again: the same sound for the same thing
            x0, s = st.told[int(rng.integers(len(st.told)))]
            x = x0.again(rng, *held_place(rng, st.trainer))
        else:
            x, s = fresh(), st.sounds.pop()
            st.told.append((x, s))
        return Exchange(held_for(2 + TAIL, x), [None, s] + [None] * TAIL, 1, s, form, st.trainer)
    if form == "ask_told":
        x0, s = st.told[int(rng.integers(len(st.told)))]
        x = x0 if rng.random() < 0.25 else x0.again(rng, *held_place(rng, st.trainer))
        words: list[str | None] = [None, "what", "is", "this"]
        return Exchange(held_for(4 + TAIL, x), words + [None] * TAIL, 3, s, form, st.trainer)
    if form == "look":
        if st.told and rng.random() < 0.5:
            x0, answer = st.told[int(rng.integers(len(st.told)))]
            x = x0.again(rng, *held_place(rng, st.trainer))
        else:
            x = fresh()
            while not x.kind:
                x = fresh()
            answer = x.kind
        return Exchange(held_for(3 + TAIL, x), [None] * (3 + TAIL), 2, answer, form, st.trainer)
    # a focus question about a fresh thing, or about a told one where the question is not its name
    for _ in range(100):
        x = fresh()
        if form != "name" and st.told and rng.random() < 0.3:
            x0, _ = st.told[int(rng.integers(len(st.told)))]
            x = x0.again(rng, *held_place(rng, st.trainer))
        q = ask(form, x, rng)
        if q is not None:
            words = [None] + list(q.words)
            return Exchange(held_for(len(words) + TAIL, x), words + [None] * TAIL,
                            len(words) - 1, q.answer, form, st.trainer)
    raise RuntimeError(f"no thing for {form}")


def block(streams: list[Stream], rng: np.random.Generator,
          mix: dict[str, float] | None = None) -> list[Exchange]:
    """One exchange a stream, of forms drawn from ``mix``, padded to run in lockstep."""
    mix = mix or MIX
    names = list(mix)
    p = np.asarray([mix[k] for k in names], float)
    exs = [exchange(st, names[int(rng.choice(len(names), p=p / p.sum()))], rng)
           for st in streams]
    for ex in exs:  # the thing stays held a few quiet moments after the reply: it is named once
        linger = int(rng.integers(0, LINGER + 1))
        ex.held += [ex.held[-1]] * linger
        ex.heard += [None] * linger
    width = max(ex.length for ex in exs)
    for ex in exs:  # the lockstep's spare moments: some before the exchange, the rest the thing held on, quiet
        spare = width - ex.length
        after = int(rng.integers(0, spare + 1))
        ex.held += [ex.held[-1]] * after
        ex.heard += [None] * after
        ex.pad(spare - after)
    return exs


@dataclass
class Tally:
    """Right replies by form and the head's looks, over a run."""

    right: dict[str, list[bool]] = field(default_factory=dict)
    head: list[bool] = field(default_factory=list)
    credit: dict[str, list[float]] = field(default_factory=dict)
    quiet: list[bool] = field(default_factory=list)  # silent at a moment that was not its turn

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
        x = np.stack([p.row(None if ex.held[t] is None else ex.held[t].glance(rng), ex.trainer,
                            heard[i]) for i, ex in enumerate(exs)])
        hearing = [ex.heard[t] is not None or own[i] is not None or click[i]
                   for i, ex in enumerate(exs)]
        head = np.array([look_at(ex.held[t], ex.trainer, hearing[i]) for i, ex in enumerate(exs)])
        if learn:
            if brain.pending_feedback:
                brain.learn(outcome, np.zeros(n, bool), x)
            voice = np.array([p.unit[ex.answer] if t == ex.turn else p.silence for ex in exs])
            report = brain.lesson(x, np.stack([voice, head], 1))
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
            if t == ex.turn:
                ok = w == ex.answer
                tally.add(ex.form, ok)
                if ok and learn:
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
    nothing; the share of right replies by form and of the head's right looks. With ``forget``
    (the recall memory's control) every slot is emptied before each act, so nothing this life
    told can come back."""
    frozen = copy.deepcopy(p.brain if brain is None else brain)
    tally = Tally()
    for _ in range(lives):
        life(p, rng, blocks, tally, learn=False, brain=frozen, mix=mix, forget=forget,
             temperature=temperature)
    return tally.summary()


__all__ = ["FORMS", "MIX", "Exchange", "Parrot", "SCHOOL", "Stream", "Tally", "block",
           "exchange", "life", "look_at", "new_stream", "read", "run"]
