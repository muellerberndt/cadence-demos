"""The spider's brain: one continuing ``Brain.live`` life wired to all twenty-four joints.

``Brain.compose`` builds one neural graph: the senses drive two processing modules, the
association region exchanges signals with the motor cortex, and the working trace feeds the
association region its own recent state. The motor cortex is twenty-four slots of three neurons,
one slot per joint: the settled state of the whole graph is read as one choice per joint
(decrease, hold, increase), so every joint is commanded by the same equilibrium. That is the
``joint`` layout, the founder's until 2026-11-17 (``pair`` since); under the ``leg`` layout (``layout="leg"``) the cortex is
eight slots of twenty-seven, one per leg, each answer one of the twenty-seven triples a leg's
hip swing, hip lift and knee can take; under the ``pair`` layout (``layout="pair"``) it is four slots of twenty-seven, one per diagonal
pair of legs (``PAIRS``: left 1 with right 2, left 2 with right 1, left 3 with right 4, left 4
with right 3, the pairs a spider's alternating tetrapod gait swings together), both legs of a
pair taking the same twenty-seven-way answer. The same twenty-four commands reach the body in every
layout; what differs is what the brain chooses and is credited for: a joint, a leg, or a
pair. ``pair`` couples legs the body does not couple, so it is a different model, not a
reading of the founder's (README, "A slot per leg against a slot per pair").

The founder genes are the Spider Arena nursery's operating point (cadence-demos,
``robot-arena/arena/brain.py``) translated to cadence-net 0.97.1 names, with two choices made
here and not measured there: wider modules for the population-coded senses, and the recall
memory off. Every value is a gene; ``compose(genes=...)`` overrides any of them.

A life goes through ``SpiderBrain.moment``: the observation of this moment and the outcome of
the previous command go in, one command per joint comes out. Calm, the brain answers from one
settled state and learns nothing; surprised or in want, it samples, learns and remembers. A
refused answer is handled as the library prescribes and reported, never hidden. ``RandomPolicy``
is the baseline with the same body; ``FrozenPolicy`` is a brain that answers greedily and never
learns, the control for "kept learning".

The brain lives on the CPU only: ``backend_of`` knows ``cpu`` and nothing else (this project's AGENTS.md). The senses
here give 424 inputs (52 coded readings of 8 and 8 floor flags), 480 with the default compass,
ground and up senses; the founder's ``modules`` were chosen for 152 inputs and are unmeasured
on 424 or 480.

A README section named in the comments here and not in today's README is in an older one: the git history's,
v0.8.0 the last long one.
"""

from __future__ import annotations

import copy
import os
import time
from pathlib import Path
from typing import Any

import numpy as np
from cadence import Brain
from cadence.plasticity import SATURATION_BAND

from .model import JOINTS, LEGS
from .senses import INPUTS

LAYOUTS = ("joint", "leg", "pair")   # how the motor cortex is read: a slot per joint (three answers), per leg
                                     # (twenty-seven) or per diagonal pair of legs (twenty-seven, both legs the same)
DEFAULT_LAYOUT = "leg"          # the founder's layout, the owner's choice (2026-12-19; "pair" from 2026-11-17,
                                # "joint" before); "leg" against "pair" on 0.110.0 is in the README's table under
                                # "Cadence 0.110.0 and its founder", two newborns each, where "pair" went further
PAIRS = ((0, 5), (1, 4), (2, 7), (3, 6))
#                               # the pair layout's slots, legs numbered left front->back then right front->back:
#                               # each left leg with the right leg one segment behind or ahead of it, so slots 0
#                               # and 2 (L1 R2 L3 R4) and slots 1 and 3 (R1 L2 R3 L4) are the tetrapod groups
SLOTS = [3] * JOINTS            # the joint layout's slots, the founder's
ACTIONS = sum(SLOTS)
PER_LEG = JOINTS // LEGS        # hip swing, hip lift, knee
LEG_CHOICES = 3 ** PER_LEG      # a leg's answers under the leg and pair layouts


def slots_of(layout: str) -> list[int]:
    """The motor cortex's slots under a layout: ``joint`` reads twenty-four slots of three, one
    joint's decrease / hold / increase each; ``leg`` reads eight slots of twenty-seven, one leg's
    triple of hip swing, hip lift and knee commands, every triple of the same three a joint has.
    Both reach the same twenty-four commands; under ``leg`` a leg is one choice, not two, so a lift with a
    swing, or a stroke, is one answer to credit (README, "A slot per leg against a slot per pair")."""
    if layout == "joint":
        return [3] * JOINTS
    if layout == "leg":
        return [LEG_CHOICES] * LEGS
    if layout == "pair":
        return [LEG_CHOICES] * len(PAIRS)
    raise ValueError(f"layout must be one of {LAYOUTS}, not {layout!r}")


def layout_of(brain: Brain) -> str:
    """The layout a composed brain was read by, from its slots."""
    slots = list(brain.describe()["layout"]["slots"])
    for layout in LAYOUTS:
        if slots == slots_of(layout):
            return layout
    raise ValueError(f"a brain of slots {slots} is not this body's: {LAYOUTS} are {[slots_of(l) for l in LAYOUTS]}")


def _leg_commands(c: int) -> list[int]:
    """A leg's choice of twenty-seven as its hip swing's, hip lift's and knee's commands."""
    return [c // 9, c // 3 % 3, c % 3]


def joint_commands(answer: Any, layout: str) -> list[int]:
    """The twenty-four joint commands (``0`` decrease, ``1`` hold, ``2`` increase, joint order
    hip0, lift0, knee0, hip1, ...) a brain's answer names: under ``joint`` the answer itself;
    under ``leg`` each leg's choice ``c`` of twenty-seven is its hip's ``c // 9``, its lift's
    ``c // 3 % 3`` and its knee's ``c % 3``; under ``pair`` each pair's choice is read so for
    both its legs (``PAIRS``)."""
    answer = [int(c) for c in np.atleast_1d(answer)]
    if layout == "joint":
        return answer
    if layout == "leg":
        out: list[int] = []
        for c in answer:
            out += _leg_commands(c)
        return out
    if layout == "pair":
        if len(answer) != len(PAIRS):
            raise ValueError(f"a pair answer names {len(PAIRS)} choices, not {len(answer)}")
        out = [1] * JOINTS
        for c, legs in zip(answer, PAIRS):
            for leg in legs:
                out[PER_LEG * leg:PER_LEG * (leg + 1)] = _leg_commands(c)
        return out
    raise ValueError(f"layout must be one of {LAYOUTS}, not {layout!r}")

# the founder is dated: a save names the founder its brain was born under, and a save without that
# name was born under the one before 2026-12-13 (lateral -0.5, entropy 0.1, the recall memory), which a load
# names in its genes; a save of an earlier date names what its founder had and this one has not
FOUNDER_SINCE = "2026-12-19"   # the recall memory, and maturity the same day: a save of this date without maturity
                               # is of body 999824f0c662c374 (ADHESION 0.1), which no later body continues
OLD_FOUNDER = {"lateral": -0.5, "entropy": 0.1, "recall": True}   # what the founder before 2026-12-13 had and the later ones have not
# what the founder of 2026-12-13 had where this one differs; its heard history (0, 0.8, 0.97, 0.99) is read from the
# saved brain itself on a load. All of it as genes gives that founder's newborn (README, "Cadence 0.110.0")
FOUNDER_2026_12_13: dict[str, Any] = {
    "sensory_scale": 4.0, "apical": 0.0, "temperature": 0.3, "eta": 0.03, "eta_bias": 0.003, "eta_critic": 5.0,
    "hold": 0.9, "arousal": {"threshold": 0.2},
}

# what the founder of 2026-12-16 had where this one differs: no recall memory. A load reads it from the saved brain
# itself (the memory is there or not); as a gene it gives that founder's newborn, to the bit
FOUNDER_2026_12_16: dict[str, Any] = {"recall": False}

FOUNDER: dict[str, Any] = {
    # Spider Arena's founder (its nursery grids of 2026-10-08/09), copied:
    "trace_amplitude": 0.3,
    "trace_decay": 0.1,
    "trace_scale": 12.0,            # the trace read back at scale 12, as the arena's brains were raised
    "efference_amplitude": 0.0,
    "efference_decay": 0.0,
    "episodic": True,
    "consolidation": 0.05,
    # sensory_scale, apical, temperature, eta, eta_bias, eta_critic, hold, history_decays and arousal.threshold are
    # since 2026-12-16 what Cadence's author recommends for this body on 0.110.0 (its docs/life.md, "Three lives from
    # end to end", raises a spider of 544 senses and four slots of 27); measured in the README's "Cadence 0.110.0"
    "sensory_scale": 1.0,           # the sensory projection's scale, Cadence's own; 4 (the arena's) until 2026-12-16
    "apical": 0.1,                  # quiet feedback: the top-down share of a region's input (cadence docs/anatomy.md),
                                    # so a trained brain has one settled answer to a situation; none until 2026-12-16
    "lateral": 0.0,                 # motor inhibition within a slot: none, Cadence's own default. -0.5 (the
                                    # arena's) until 2026-12-13; measured in the README's "The founder's
                                    # lateral and entropy", and lateral=-0.5 gives that founder's brain
    "temperature": 0.1,             # 0.3 until 2026-12-16
    "eta": 0.1,                     # the composed rates of 0.110.0, whose step is bounded by its own energy;
    "eta_bias": 0.01,               # 0.03 and 0.003 until 2026-12-16
    "lam": 0.6,
    "gamma": 0.99,                  # 0.95 (the arena's) until 2026-11-15, unmeasured change (below)
    "eta_critic": 0.3,              # the composed critic's; it overshoots from 1 on (cadence docs/life.md); 5 until 2026-12-16
    "arousal": {
        "threshold": 0.0,           # awake at every moment: every outcome teaches; 0.2 until 2026-12-16
        "decay": 0.9, "tolerance": 2.0, "floor": 0.1,
        "fast": 0.05, "slow": 0.005, "heat": 2.0, "youth": 300,
        "value_surprise": 1.0,
        "need": 0.2,                # 0.05 (the arena's) until 2026-11-13: a stand's income met it and calmed the
                                    # brain; at 0.1 three seeds of three kept walking and learning over 150,000
                                    # moments (measured with entropy 0.1 and gamma 0.99); 0.2 since 2026-11-15
    },
    # gamma 0.99 and need 0.2 became the founder's on 2026-11-15 without a nursery comparison
    # against 0.95 and 0.1: they are the genes the owner raised the live spring body's life with,
    # taken over on that life's look, not on a measurement (an exception to AGENTS.md's rule,
    # named as such in the README); entropy was 0.1 the same day and back to 0 on the owner's
    # choice, also unmeasured
    # chosen here, unmeasured against the arena's values:
    "modules": [64, 32],            # the arena: [48, 24] on 32 inputs; chosen for 152 coded inputs, here 424
    # the recall memory and its options (cadence docs/memory.md, 0.107.0): the founder's for a day from
    # 2026-12-12, the owner's choice on a live life's look (seed 2, flat, about 120,000 moments, its
    # journal of paid acts growing), and again since 2026-12-19 (below). recall=false gives the founder without, to the bit
    # (the options are passed only with the memory); each option off gives the brain without it.
    "recall": True,                 # on again since 2026-12-19, the owner's choice without a nursery comparison
                                    # (an exception to AGENTS.md's rule, named in the README's "The recall memory
                                    # in the founder"); off from 2026-12-13 until then
                                    # (the owner's choice on a measurement of that day: newborns without it stood
                                    # as well, its read moved no choice, a moment cost about a third more); the
                                    # options below are what it composes, and recall=false gives the founder of
                                    # 2026-12-16
    "recall_strength": True,        # every slot keeps a depth; a full bank gives up its weakest, not its oldest
    "recall_importance": True,      # the memory learns from what its reads were paid which moments matter
                                    # and writes them deeper (needs recall_strength)
    "recall_consolidation": 0.1,    # the rate at which acts that keep paying because of the read are taught
                                    # to the cortex's own synapses (needs recall_importance); 0 is off
    "recall_match": 0.5,            # a cache's read: only slots alike the moment at this cosine or more
                                    # (0 to 1; needs recall_strength); 0 is off
    "recall_kept": 32.0,            # the depth in tellings at or past which a slot stops fading (needs recall_strength;
                                    # 8 is cadence's own, and the founder's until 2026-12-19; 32 since, the owner's
                                    # choice, unmeasured); retuned live too, the page's "kept". Cadence 1.0.0rc1 fixes
                                    # it at 8 and refuses another
    "recall_sense": 8,              # neurons that hold the read's match as a sense (needs recall_strength); 0 is off
    "history_decays": None,         # none since 2026-12-16. A list of decays composes the heard history: the senses
                                    # again per block as a fading trace of
                                    # the moments before, a decay d reaching back about 1/(1-d) moments (this moment,
                                    # about 5, about 33: near a whole step of this body, about 100: a rocking's cycle,
                                    # README "The founder's heard history"). It was the owner's choice on live lives' look,
                                    # not on a nursery comparison (an exception to AGENTS.md's rule, named in the
                                    # README): 0, 0.8, 0.97 from 2026-11-22, 0.99 added 2026-11-29; none until
                                    # 2026-11-22; ``history_decays=0,0.8,0.97,0.99`` gives it back
    # the reward learner's options (cadence docs/reward.md), each at the value that keeps the
    # composed actor to the bit; measured in the README's "The reward learner's options":
    "hold": None,                   # the actor's eligibility decay apart from the critic's: None is gamma * lam
                                    # (0.59 a moment), the founder's since 2026-12-16 and before 2026-11-17; 0.9
                                    # between, a horizon of ten moments (a step), the owner's choice;
                                    # 1 holds every act until an episode ends, which never comes here
    "entropy": 0.0,                 # the policy's entropy in the actor's step: off. 0.1, the docs' dose, from
                                    # 2026-11-17 to 2026-12-13 (0 before, 0.5 for part of 2026-11-17);
                                    # measured in the README's "The founder's lateral and entropy"
                                    # (the founder's for part of 2026-11-15, unmeasured either way: above)
    "maturity": True,               # the slow use of plasticity that lowers the actor's step as it is spent, so
                                    # that learning on erases less of a learned skill (cadence docs/reward.md). The
                                    # founder's since 2026-12-19, the owner's choice without a nursery comparison (an
                                    # exception to AGENTS.md's rule, named in the README's "Maturity in the founder");
                                    # off until then, and maturity=false gives the brain without it
    "maturity_scale": 10.0,         # the use at which the step factor is 0.5 (with maturity only)
    "maturity_recovery": 200000,    # moments of the use's time constant (with maturity only)
    # how the brain reads its senses (cadence docs/senses.md), the founder reading the coded
    # observation itself; measured in the README's "The observation codes":
    "code": None,                   # a fixed random sparse code of that many units (at least 24) that the
                                    # cortex reads and the memories key on, in place of the 424 inputs
    "learned_code": None,           # a code region of that many units between the senses and the first
                                    # module, learned by local rules while the brain lives; costs 2-3x a moment
    "learned_code_fields": None,    # with learned_code: the widths of the observation's channels, each
                                    # read by its own units (384,32,8: the angles and setpoints, speed, yaw, roll and pitch, the flags;
                                    # the founder's senses: 384,32,56,64,64,64,64,8,9)
}


def genes_from_text(text: str) -> dict[str, Any]:
    """Gene overrides from ``name=value`` words, the nursery's ``--gene`` syntax in one string
    (``"gamma=0.99 eta_critic=20"``): the page's way of naming a newborn's genes."""
    return genes_from([parse_gene(word) for word in str(text).split()])


def gene_words(genes: dict[str, Any] | None, prefix: str = "") -> str:
    """The overrides back in ``name=value`` words (``genes_from_text`` the other way), for notes."""
    words: list[str] = []
    for name, value in (genes or {}).items():
        if isinstance(value, dict):
            words.append(gene_words(value, f"{prefix}{name}."))
        else:
            words.append(f"{prefix}{name}={','.join(str(v) for v in value) if isinstance(value, list) else value}")
    return " ".join(w for w in words if w)


def parse_gene(text: str) -> tuple[str, Any]:
    name, sep, raw = text.partition("=")
    if not sep:
        raise ValueError(f"gene {text!r}: expected name=value")
    raw = raw.strip()
    value: Any
    if raw.lower() in ("none", "null"):
        value = None
    elif raw.lower() in ("true", "false"):
        value = raw.lower() == "true"
    elif "," in raw:
        value = [_number(v) for v in raw.split(",")]
    else:
        value = _number(raw)
    return name.strip(), value


def _number(raw: str) -> Any:
    raw = raw.strip()
    try:
        return int(raw)
    except ValueError:
        try:
            return float(raw)
        except ValueError:
            return raw


def genes_from(items: list[tuple[str, Any]]) -> dict[str, Any]:
    genes: dict[str, Any] = {}
    for name, value in items:
        if name.startswith("arousal."):
            genes.setdefault("arousal", {})[name[len("arousal."):]] = value
        else:
            genes[name] = value
    return genes


def genes_of(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """The founder genes with ``overrides`` applied; ``arousal`` merges by key."""
    genes = copy.deepcopy(FOUNDER)
    own = dict(overrides or {})
    arousal = own.pop("arousal", {})
    genes.update(own)
    genes["arousal"] = {**genes["arousal"], **arousal}
    return genes


def compose(
    seed: int = 0,
    genes: dict[str, Any] | None = None,
    *,
    inputs: int = INPUTS,
    layout: str = DEFAULT_LAYOUT,
    backend: str | None = None,
    device: str | None = None,
) -> Brain:
    """A newborn brain for this body: one slot per joint (or per leg, under the ``leg``
    layout), one input per sense.

    ``backend`` and ``device`` are passed only when given; otherwise the library's rule (or
    the environment variable ``CADENCE_BACKEND``) places the brain."""
    g = genes_of(genes)
    slots = slots_of(layout)
    where: dict[str, Any] = {}
    if backend is not None:
        where["backend"] = backend
    if device is not None:
        where["device"] = device
    return Brain.compose(
        int(inputs),
        sum(slots),
        modules=tuple(int(w) for w in g["modules"]),
        slots=slots,
        lateral=float(g["lateral"]),
        seed=int(seed),
        recall=bool(g["recall"]),
        # the memory's options only with the memory: recall=false is the founder before them
        **({"recall_strength": True} if g["recall"] and g["recall_strength"] else {}),
        **({"recall_importance": True} if g["recall"] and g["recall_importance"] else {}),
        **({"recall_consolidation": float(g["recall_consolidation"])} if g["recall"] and g["recall_consolidation"] else {}),
        **({"recall_match": float(g["recall_match"])} if g["recall"] and g["recall_match"] else {}),
        **({"recall_kept": float(g["recall_kept"])} if g["recall"] and g["recall_strength"] else {}),
        **({"recall_sense": int(g["recall_sense"])} if g["recall"] and g["recall_sense"] else {}),
        episodic=bool(g["episodic"]),
        consolidation=float(g["consolidation"]),
        working_memory_amplitude=float(g["trace_amplitude"]),
        working_memory_decay=float(g["trace_decay"]),
        efference_amplitude=float(g["efference_amplitude"]),
        efference_decay=float(g["efference_decay"]),
        history_decays=() if g["history_decays"] is None else tuple(float(d) for d in np.atleast_1d(g["history_decays"])),
        arousal=dict(g["arousal"]),
        scales={"sensory": float(g["sensory_scale"]), "trace": float(g["trace_scale"])},
        **({"apical": float(g["apical"])} if g["apical"] else {}),
        temperature=float(g["temperature"]),
        actor_eta=float(g["eta"]),
        actor_eta_bias=float(g["eta_bias"]),
        actor_lam=float(g["lam"]),
        actor_gamma=float(g["gamma"]),
        actor_eta_critic=float(g["eta_critic"]),
        actor_entropy=float(g["entropy"]),
        **({"actor_hold": float(g["hold"])} if g["hold"] is not None else {}),
        **({"maturity": True, "maturity_scale": float(g["maturity_scale"]),
            "maturity_recovery": int(g["maturity_recovery"])} if g["maturity"] else {}),
        **({"code": int(g["code"])} if g["code"] is not None else {}),
        **({"learned_code": int(g["learned_code"])} if g["learned_code"] is not None else {}),
        **({"learned_code_fields": tuple(int(w) for w in np.atleast_1d(g["learned_code_fields"]))}
           if g["learned_code_fields"] is not None else {}),
        **where,
    )


def hold_commands() -> list[int]:
    """Every joint held."""
    return [1] * JOINTS


def _rounded(values: Any) -> list[float]:
    """``values`` to two decimals for the page, in one pass: a brain with a heard history has
    thousands of neurons, and rounding them one by one cost over a millisecond a moment."""
    return np.round(np.asarray(values, dtype=float), 2).tolist()


def activity(brain: Brain) -> dict[str, list[float]] | None:
    """The settled state the brain just acted from: sensory, association and motor
    activations, rounded for the page."""
    state = brain.basal_ganglia.state
    if state is None:
        return None
    act = np.asarray(state.activation)[0]
    return {
        "sensory": _rounded(act[brain.sensory_index]),
        "association": _rounded(act[brain.association_index]),
        "motor": _rounded(act[brain.motor_index]),
        "all": _rounded(act),                              # every neuron, in connectome order
    }


def memory(brain: Brain) -> dict[str, Any] | None:
    """What the recall memory holds now, for the page (cadence docs/memory.md): the slots held of
    its capacity, and every slot's depth oldest first (``slots``, 0 empty); with ``recall_strength`` the held slots' mean and deepest depth in tellings, the depth from which
    one is kept for good (``kept_from``) and how many are (``kept``); the
    last read's match (0 to 1) with ``recall_sense``; with ``recall_importance`` the moments written so far; with
    ``recall_consolidation`` the journal of paid acts the brain needed its memory for, and how often
    they paid. None for a brain without a recall memory. A reading, never paid."""
    recall = getattr(brain, "recall", None)
    if recall is None:
        return None
    held = np.asarray(recall.held, dtype=bool).reshape(-1)
    out: dict[str, Any] = {"held": int(held.sum()), "capacity": int(recall.capacity)}
    depth = getattr(recall, "depth", None)
    strong = getattr(recall, "strength", False) and depth is not None
    if strong and held.any():
        deep = np.asarray(depth, dtype=float).reshape(-1)[held]
        out["depth"] = round(float(deep.mean()), 2)
        out["deepest"] = round(float(deep.max()), 2)
        out["kept_from"] = float(recall.kept)
        out["kept"] = int((deep >= recall.kept).sum())
    # every slot oldest first, for the page's bar: its depth in tellings (1 without recall_strength),
    # 0 for a slot that holds nothing
    # (the bank holds the slots written so far, up to its capacity; a held slot faded below a tenth
    # shows as a tenth, so every held slot shows)
    slots = np.where(held, np.maximum(np.asarray(depth, dtype=float).reshape(-1), 0.1) if strong else 1.0, 0.0)
    out["slots"] = np.round(slots, 1).tolist()
    matched = getattr(recall, "matched", None)
    if matched is not None and np.size(matched):
        out["match"] = round(float(np.asarray(matched, dtype=float).reshape(-1)[0]), 3)
    if getattr(recall, "importance", False):
        out["written"] = int(np.asarray(recall.worth_stats, dtype=float).reshape(-1)[0])
    if getattr(recall, "consolidation", 0.0):
        counts = np.asarray(getattr(brain, "paid_counts", ()), dtype=float).reshape(-1)
        out["journal"] = int(counts.size)
        out["journal_paid"] = int(counts.sum())
    return out


def saturation(brain: Brain) -> float | None:
    """The share of the motor outputs within Cadence's ``SATURATION_BAND`` of 0 or 1 in the settled
    state the brain just acted from: there an output has no slope left and a nudge cannot move it
    (cadence docs/reward.md, "the saturation latch"). Cadence's own measure (its learning report's
    ``saturation``), read here every moment, learned from or not. A reading, never paid."""
    state = brain.basal_ganglia.state
    if state is None:
        return None
    motor = np.asarray(state.activation)[0][brain.motor_index]
    return float(((motor < SATURATION_BAND) | (motor > 1.0 - SATURATION_BAND)).mean())


# --- the brain view: the connectome laid out for the page, and the moment's learning ----------
# A synthetic layout, not an anatomy, but shaped like one: the neurons fill an ellipsoid, the
# senses on its rear surface, the module a shell inside them, the association and prefrontal
# regions in the core, the motor cortex a cap on the front, twenty-four tight triplets. A neuron's
# fibres are its incoming synapses, one curved fibre from each presynaptic soma, bulging toward
# the surface so the ball reads as a body of fibres. The page's view (static/vendor/
# brain_view.js, the connectome demo's) paints a neuron's fibres and soma green by its
# activity and flashes them gold by how much its incoming synapses changed this moment.
CONNECTOME_FORMAT = "cadence.zebrafish-skeletons/v1"   # the view's payload format, kept by name
LEARNING_GAIN = 40.0      # the view's learning formula: level = sqrt(min(1, gain * sum|dw| / sum|w|))
LEARNING_FLOOR = 1e-9
AXES = np.array([1.0, 0.8, 0.7])      # the ellipsoid's semi-axes: x forward, the longest spans 2.0
FIBRE_NODES = 3                       # segments per synapse: a quadratic curve sampled in thirds
_LABELS = {"sensory": "senses", "code": "code", "association": "association", "prefrontal": "prefrontal",
           "motor": "motor"}
_COLORS = {"sensory": [90, 209, 255], "code": [170, 150, 255], "association": [255, 214, 102],
           "prefrontal": [90, 220, 190],
           "motor": [210, 255, 120]}
_MODULE_COLOR = [120, 165, 255]     # the modules' somata: a blue, with the fibres (the demo's Matrix green until 2026-11-13)
_GOLDEN = np.pi * (3.0 - np.sqrt(5.0))


def _populations(brain: Brain) -> list[tuple[str, np.ndarray]]:
    """The connectome's populations in order, without the aliases (``motor/actions``)."""
    return [(name, np.asarray(idx, dtype=np.int64))
            for name, idx in dict(brain.connectome.populations).items() if "/" not in name]


def _array(values: Any) -> np.ndarray:
    """A float64 copy of a backend's array, a tensor on a device included."""
    if hasattr(values, "detach"):
        values = values.detach().cpu().numpy()
    return np.array(values, dtype=np.float64, copy=True)


def _band(m: int, lo: float, hi: float, radius: float, centre: float = 0.0) -> np.ndarray:
    """``m`` points spread evenly over the band ``lo <= x <= hi`` of a sphere of ``radius``
    centred at ``(centre, 0, 0)``: a Fibonacci spiral along x, uniform by Archimedes."""
    x = lo + (hi - lo) * (np.arange(m) + 0.5) / m
    r = np.sqrt(np.maximum(0.0, 1.0 - x * x))
    t = np.arange(m) * _GOLDEN
    return radius * np.stack([x, r * np.cos(t), r * np.sin(t)], axis=1) + np.array([centre, 0.0, 0.0])


def _motor_cap(m: int, slots: list[int] | None = None) -> np.ndarray:
    """The motor cortex on the front of the unit sphere: the slots in a grid on the cap, each
    slot's answers a tight ring (a triangle for a joint's three, a ring of twenty-seven for a leg's)."""
    if slots is None or sum(slots) != m:
        per = 3 if m % 3 == 0 else 1
        slots = [per] * (m // per)
    cols = int(np.ceil(np.sqrt(len(slots))))
    rows = int(np.ceil(len(slots) / cols))
    out = []
    for j, per in enumerate(slots):
        cy = -0.4 + 0.8 * (j % cols + 0.5) / cols
        cz = -0.4 + 0.8 * (j // cols + 0.5) / rows
        radius = 0.045 if per <= 3 else 0.07
        for k in range(per):
            a = 2.0 * np.pi * k / per
            y, z = cy + radius * np.cos(a) * (per > 1), cz + radius * np.sin(a) * (per > 1)
            out.append([np.sqrt(max(0.0, 1.0 - y * y - z * z)), y, z])
    return np.array(out[:m])


def connectome_layout(brain: Brain) -> np.ndarray:
    """One position per neuron, (n, 3), inside the ellipsoid ``AXES``; deterministic."""
    n = int(brain.connectome.n)
    pos = np.zeros((n, 3))
    rng = np.random.default_rng(0)
    pops = _populations(brain)
    modules = [name for name, _ in pops if name.startswith("module")]
    for name, idx in pops:
        m = len(idx)
        if name == "sensory":
            unit = _band(m, -1.0, 0.45, 1.0)                     # the rear surface
        elif name == "code":                                     # the learned code: a shell just inside the senses
            unit = _band(m, -0.95, 0.48, 0.88)
        elif name in modules:                                    # shells inside the senses
            k = modules.index(name)
            unit = _band(m, -0.9, 0.5, 0.74 - 0.12 * k)
        elif name == "association":
            unit = _band(m, -1.0, 1.0, 0.36, centre=-0.1)        # the core
        elif name == "prefrontal":
            unit = _band(m, -1.0, 1.0, 0.28, centre=0.38)        # the core, toward the front
        elif name == "motor":
            unit = _motor_cap(m, list(brain.describe()["layout"].get("slots", [])))   # the front cap
        else:
            unit = _band(m, -1.0, 1.0, 0.5)
        pos[idx] = unit * AXES + rng.normal(0.0, 0.01, (m, 3))
    return pos


def _fibres(pos: np.ndarray, pre: np.ndarray, post: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """One curved fibre per synapse, (synapses, FIBRE_NODES, 3): from the target's soma to the
    source's, a quadratic curve whose control point sits outward of the chord, so fibres
    sweep along the surface rather than through the centre; the last node is the source."""
    a, b = pos[post] / AXES, pos[pre] / AXES                     # in the unit ball
    mid = 0.5 * (a + b)
    reach = np.maximum(np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1))
    norm = np.linalg.norm(mid, axis=1) + 1e-9
    c = mid * ((1.05 * reach) / norm)[:, None] + rng.normal(0.0, 0.03, mid.shape)
    t = (np.arange(1, FIBRE_NODES + 1) / FIBRE_NODES)[None, :, None]
    curve = (1 - t) ** 2 * a[:, None] + 2 * t * (1 - t) * c[:, None] + t ** 2 * b[:, None]
    return curve * AXES


def spider_payload(brain: Brain) -> dict[str, Any]:
    """The whole connectome for the page's view: a cell per neuron, its skeleton the soma plus
    a fibre of FIBRE_NODES nodes per incoming synapse ending at the presynaptic soma;
    ``index`` is the neuron's index into the activity vector."""
    c = brain.connectome
    n = int(c.n)
    pre = np.asarray(c.pre, dtype=np.int64)
    post = np.asarray(c.post, dtype=np.int64)
    pos = connectome_layout(brain)
    fibres = np.round(_fibres(pos, pre, post, np.random.default_rng(1)), 3)
    pos = np.round(pos, 3)
    order = np.argsort(post, kind="stable")
    starts = np.searchsorted(post[order], np.arange(n + 1))
    pops = _populations(brain)
    classes = [name for name, _ in pops]
    labels = {name: _LABELS.get(name, name.replace("_", " ")) for name in classes}
    colors = {name: _COLORS.get(name, _MODULE_COLOR) for name in classes}
    counts = {name: int(len(idx)) for name, idx in pops}
    owner = np.empty(n, dtype=object)
    for name, idx in pops:
        owner[idx] = name
    cells = []
    for i in range(n):
        mine = order[starts[i]:starts[i + 1]]
        k = len(mine)
        xyz = np.concatenate([pos[i][None], fibres[mine].reshape(-1, 3)]).ravel().tolist()
        # node 0 is the soma; each fibre is a chain whose first node hangs off the soma
        parent = [-1] + [0 if j % FIBRE_NODES == 0 else j for j in range(k * FIBRE_NODES)]
        cells.append({
            "id": f"{owner[i]}:{i}", "class": str(owner[i]), "index": i, "n": 1 + k * FIBRE_NODES,
            "xyz": xyz, "parent": parent,
        })
    return {
        "format": CONNECTOME_FORMAT, "classes": classes, "labels": labels, "colors": colors,
        "counts": {"classes": counts, "neurons": n, "synapses": int(len(post))},
        "order": list(range(n)), "cells": cells,
    }


def learning_levels(post: np.ndarray, before: np.ndarray, after: np.ndarray, n: int) -> np.ndarray:
    """How much each neuron's incoming synapses changed, in [0, 1]: the view's formula, the
    change relative to the weight mass that was there."""
    change = np.bincount(post, weights=np.abs(after - before), minlength=n)
    mass = np.bincount(post, weights=np.abs(before), minlength=n)
    return np.sqrt(np.minimum(1.0, LEARNING_GAIN * change / (mass + LEARNING_FLOOR)))


def placement(brain: Brain) -> dict[str, Any]:
    p = getattr(brain, "placement", None) or {}
    return {k: p.get(k) for k in ("backend", "device", "precision", "chosen_by") if k in p}


def _refused(elapsed: float, policy: str) -> dict[str, Any]:
    return {
        "commands": hold_commands(), "refused": True, "mode": "refused", "aroused": False,
        "sweeps": 0, "learning_sweeps": 0, "want": 0.0, "level": 0.0, "ms": elapsed,
        "policy": policy,
    }


class SpiderBrain:
    """One continuing life. ``moment`` delivers the previous command's outcome and returns
    this moment's commands; ``save``/``load`` carry the whole life, including an outcome still
    owed after a refusal."""

    policy = "brain"
    learns = True

    def __init__(self, brain: Brain) -> None:
        self.brain = brain
        self.layout = layout_of(brain) if hasattr(brain, "describe") else "joint"   # a test's stub answers per joint
        self.owed: float | None = None  # an outcome kept: after a refusal, or while another policy acted
        self.refusals = 0
        self.moments = 0
        self.last_error: str | None = None
        connectome = getattr(brain, "connectome", None)                  # a test's stub has none
        self._post = None if connectome is None else np.asarray(connectome.post, dtype=np.int64)
        self._connectome: dict[str, Any] | None = None

    def connectome(self) -> dict[str, Any]:
        """The page's view payload, built once: the topology does not change in a life."""
        if self._connectome is None:
            self._connectome = spider_payload(self.brain)
        return self._connectome

    @classmethod
    def newborn(cls, seed: int = 0, genes: dict[str, Any] | None = None, inputs: int = INPUTS,
                layout: str = DEFAULT_LAYOUT, **where: Any) -> "SpiderBrain":
        return cls(compose(seed, genes, inputs=inputs, layout=layout, **where))

    @classmethod
    def load(cls, path: str | Path, backend: str | None = None) -> "SpiderBrain":
        kw = {"backend": backend} if backend else {}
        return cls(Brain.load(Path(path), **kw))

    def save(self, path: str | Path) -> Path:
        return self.brain.save(Path(path))

    def has_pending(self) -> bool:
        """Whether an issued command still awaits its outcome."""
        return bool(self.brain.pending_feedback)

    def _unsurprised(self) -> bool:
        """Whether the pending act was sampled while ``actor_entropy`` was 0 and the brain has
        been retuned above it since: Cadence's entropy term needs the sampled act's own policy,
        which an act sampled at 0 never kept, so its outcome is refused at every retry (a live
        retune from 0 is not refused by ``retune``). Reads the actor's pending act, as Cadence's
        own ``retune`` does."""
        config = getattr(getattr(self.brain, "basal_ganglia", None), "config", None)
        if config is None:                                   # a test's stub has no actor
            return False
        actor = self.brain.basal_ganglia
        return bool(getattr(config, "entropy", 0.0)) and getattr(actor, "_pending", None) is not None \
            and getattr(actor, "_pending_entropy", None) is None

    def _deliver_unsurprised(self, observation: np.ndarray, feedback: dict[str, Any]) -> np.ndarray:
        """Deliver that one outcome under the entropy the act was sampled at (0), then act at the
        brain's present entropy, so the next act keeps its policy. The outcome is delivered once,
        by Cadence's ``learn``; ``live`` then answers this moment without feedback, so this one
        outcome is not heard by the arousal (its mood skips one moment)."""
        brain = self.brain
        entropy = float(brain.basal_ganglia.config.entropy)
        brain.retune(actor_entropy=0.0)
        try:
            brain.learn(feedback["reward"], feedback["done"], np.atleast_2d(observation))
        finally:
            brain.retune(actor_entropy=entropy)
        self.owed = None                     # delivered, even if the answer below refuses
        return brain.live(observation)

    def moment(self, observation: np.ndarray, reward: float | None, done: bool = False) -> dict[str, Any]:
        brain = self.brain
        began = time.perf_counter()
        # the outcome to deliver: this moment's reward plus anything kept from before (a
        # refusal, or moments another policy owned the body)
        total: float | None = None
        if reward is not None:
            total = float(reward) + (self.owed or 0.0)
        elif self.owed is not None:
            total = float(self.owed)
        feedback: dict[str, Any] = {}
        if total is not None and self.has_pending():
            feedback = {"reward": [total], "done": [bool(done)]}
        elif total is not None:
            self.owed = total               # nothing to credit yet; keep it for the next command
        action = None
        # the synapses before this moment, for the view's learning flash (a copy: the compiled
        # brain is rebound on a learning moment, so its weights array is not revisited)
        before = _array(brain.brain.weights) if self._post is not None else None
        try:
            if feedback and self._unsurprised():
                action = self._deliver_unsurprised(observation, feedback)
            else:
                action = brain.live(observation, **feedback)
            if feedback:
                self.owed = None            # delivered
        except (RuntimeError, ValueError) as error:
            self.refusals += 1
            self.last_error = f"{type(error).__name__}: {error}"[:200]
            if feedback and not self.has_pending():
                # the outcome was taken; only the answer refused: retry without it
                self.owed = None
                try:
                    action = brain.live(observation)
                except (RuntimeError, ValueError) as again:
                    self.last_error = f"{type(again).__name__}: {again}"[:200]
            elif feedback:
                self.owed = total           # still owed to the same command
        elapsed = (time.perf_counter() - began) * 1000.0
        self.moments += 1
        if action is None:
            return _refused(elapsed, self.policy)
        reading = brain.last_arousal or {}
        arousal = brain.arousal
        assert arousal is not None
        mode = reading.get("mode", arousal.mode)
        act = activity(brain)
        if act is not None and before is not None and reading.get("learned"):
            levels = learning_levels(self._post, before, _array(brain.brain.weights), int(brain.connectome.n))
            act["repair"] = _rounded(levels)
        return {
            "commands": joint_commands(action[0], self.layout),
            "answer": [int(c) for c in np.atleast_1d(action[0])],   # the brain's own answer, one choice per slot
            "refused": False,
            "mode": mode,
            "aroused": mode == "aroused",
            "sweeps": int(reading.get("sweeps", 0)),
            "learning_sweeps": int(reading.get("learning_sweeps", 0)),
            "want": float(arousal.want),
            "level": float(arousal.level),
            "ms": elapsed,
            "policy": self.policy,
            "activity": act,
            "saturation": saturation(brain),
            "memory": memory(brain),
        }

    def describe(self) -> dict[str, Any]:
        arousal = self.brain.arousal
        assert arousal is not None
        return {
            "policy": self.policy,
            "neurons": int(self.brain.connectome.n),
            "parameters": int(self.brain.parameters()),
            "age": int(arousal.age),
            "moments": {k: int(v) for k, v in arousal.moments.items()},
            "sweeps": {k: int(v) for k, v in arousal.sweeps.items()},
            "learning_sweeps": int(arousal.learning_sweeps),
            "refusals": self.refusals,
            "owed": self.owed,
            "pending": self.has_pending(),
            "placement": placement(self.brain),
            "layout": self.layout,
            "genes": self.brain.describe().get("genes", {}),
        }


class RandomPolicy:
    """The uniform-random baseline with the same body: one draw per slot, every moment (a
    uniform draw per leg of twenty-seven is the same distribution as a uniform draw per joint of
    three, so the baseline is the same under ``joint`` and ``leg``; under ``pair`` the draw is
    per pair, so its random is the coupled body's baseline, not the founder's)."""

    policy = "random"
    learns = False

    def __init__(self, seed: int = 0, layout: str = DEFAULT_LAYOUT) -> None:
        self.rng = np.random.default_rng(seed)
        self.layout = layout
        self.slots = slots_of(layout)
        self.moments = 0
        self.refusals = 0
        self.owed = None

    def moment(self, observation: np.ndarray, reward: float | None, done: bool = False) -> dict[str, Any]:
        self.moments += 1
        answer = [int(self.rng.integers(size)) for size in self.slots]
        return {
            "commands": joint_commands(answer, self.layout), "answer": answer,
            "refused": False, "mode": "random", "aroused": False, "sweeps": 0,
            "learning_sweeps": 0, "want": 0.0, "level": 0.0, "ms": 0.0, "policy": self.policy,
        }

    def has_pending(self) -> bool:
        return False

    def save(self, path: str | Path) -> None:
        return None

    def describe(self) -> dict[str, Any]:
        return {"policy": self.policy, "moments": self.moments, "layout": self.layout}


class FrozenPolicy:
    """A brain that answers greedily and never learns: the control for "kept learning"."""

    policy = "frozen"
    learns = False

    def __init__(self, brain: Brain) -> None:
        self.brain = brain
        self.layout = layout_of(brain)
        self.moments = 0
        self.refusals = 0
        self.owed = None

    @classmethod
    def copy_of(cls, brain: Brain, scratch: str | Path, backend: str | None = None) -> "FrozenPolicy":
        """A frozen copy of a live brain through a save/load round trip."""
        path = Path(scratch)
        brain.save(path)
        kw = {"backend": backend} if backend else {}
        return cls(Brain.load(path, **kw))

    @classmethod
    def load(cls, path: str | Path, backend: str | None = None) -> "FrozenPolicy":
        kw = {"backend": backend} if backend else {}
        return cls(Brain.load(Path(path), **kw))

    def moment(self, observation: np.ndarray, reward: float | None, done: bool = False) -> dict[str, Any]:
        self.moments += 1
        began = time.perf_counter()
        try:
            action = self.brain.act(observation, greedy=True)
        except (RuntimeError, ValueError):
            self.refusals += 1
            return _refused((time.perf_counter() - began) * 1000.0, self.policy)
        settlement = self.brain.last_settlement or {}
        return {
            "commands": joint_commands(action[0], self.layout),
            "answer": [int(c) for c in np.atleast_1d(action[0])],
            "refused": False, "mode": "frozen", "aroused": False,
            "sweeps": int(settlement.get("steps", 0)), "learning_sweeps": 0,
            "want": 0.0, "level": 0.0, "ms": (time.perf_counter() - began) * 1000.0,
            "policy": self.policy, "activity": activity(self.brain),
            "saturation": saturation(self.brain),
        }

    def has_pending(self) -> bool:
        return False

    def save(self, path: str | Path) -> None:
        return None

    def describe(self) -> dict[str, Any]:
        return {
            "policy": self.policy, "moments": self.moments, "refusals": self.refusals,
            "neurons": int(self.brain.connectome.n), "placement": placement(self.brain),
            "layout": self.layout,
        }


def backend_of(name: str | None) -> dict[str, str]:
    """The brain's placement: the CPU, always. ``auto``, ``cpu`` or nothing name it; anything
    else (``torch``, ``mlx``, a device) is refused, never chosen quietly (AGENTS.md: CPU only)."""
    name = (name or os.environ.get("BACKEND") or "cpu").strip().lower()
    if name in ("", "auto", "cpu"):
        return {"backend": "cpu"}
    raise ValueError(f"backend {name!r}: this project runs on the CPU only (cpu or auto)")


def make_policy(
    name: str,
    seed: int = 0,
    brain_path: str | Path | None = None,
    genes: dict[str, Any] | None = None,
    backend: str | None = None,
    inputs: int = INPUTS,
    layout: str = DEFAULT_LAYOUT,
) -> SpiderBrain | RandomPolicy | FrozenPolicy:
    """The policy by name; a newborn brain is composed for ``inputs`` senses (the life's
    senses, not the default: until 2026-11-12 ``--per`` changed the senses and not the brain,
    and every moment of such a life was refused) and read by ``layout``; a saved brain keeps
    the layout it was composed with."""
    where = backend_of(backend)
    if name == "random":
        return RandomPolicy(seed, layout)
    if name == "brain":
        if brain_path is not None and Path(brain_path).exists():
            return fitted(SpiderBrain.load(brain_path, where.get("backend")), inputs, brain_path)
        return SpiderBrain.newborn(seed, genes, inputs=inputs, layout=layout, **where)
    if name == "frozen":
        if brain_path is not None and Path(brain_path).exists():
            return fitted(FrozenPolicy.load(brain_path, where.get("backend")), inputs, brain_path)
        return FrozenPolicy(compose(seed, genes, inputs=inputs, layout=layout, **where))
    raise ValueError(f"policy {name!r}: brain, random or frozen")


def fitted(policy, inputs: int, path: str | Path):
    """The loaded policy, if its brain was composed for ``inputs`` senses; a saved brain's
    input count is fixed, and one fed another count refuses every moment. The mismatch is
    reported here, at the load, not moment by moment in a life that cannot act."""
    have = int(policy.brain.inputs)
    if have != int(inputs):
        raise ValueError(
            f"{path}: this brain was composed for {have} inputs, the senses give {inputs}; "
            f"start with the --per of the saved life, another --runs, or Reset the life"
        )
    return policy
