"""Bootstrap the live parrot: a nursery of echoes, then the school of ``school.MIX``, with the
deep credit calibrated and read as it goes.

    python -m parrotlive.bootstrap --seed 1 --minutes 240 --out runs/seed1

**Calibration.** The brain is composed deep (``apical=0.25``, ``teaching="deep"``) with the
motor's held returns (``returns=1.0``), and its lessons run with the label-free credit
calibration (``learning_credit_calibration=64``, as the Wild founders were bootstrapped) through
the nursery and the first ``--calibrate-blocks`` of the school; the apical fractions it chose stay
with the brain. Every lesson reports each region's share of the motor's correction
(``learning_credit_window``); the log gives their means between readings.

**Readings.** Every ``--read-every`` blocks a frozen copy answers through a life greedily and
learns nothing: the share of right replies by form and of the head's right looks. At the end the
readings are taken again beside two controls: the recall memory emptied before every act, and the
processing regions below the association region restored to their synapses at birth.

**Held arm.** ``--held`` composes the same founder and freezes the synapses into the processing
regions below the association (``synapse_rate`` zero there): the matched control that shows what
those regions learned.
"""

from __future__ import annotations

import argparse
import copy
import json
import time
from pathlib import Path
from typing import Any

import numpy as np

from . import binding, school
from .world import FOCUS_FORMS

# the two schools: ``binding`` (a voice of phrases only, every binding taught in its life) and
# ``words`` (the meaning lane's words at birth, the earlier school)
SCHOOLS: dict[str, Any] = {
    "binding": (binding, binding.NURSERY, ("imitate", "tell")),
    "words": (school, {"imitate": .45, "told": .3, "look": .1, **{f: .15 / len(FOCUS_FORMS) for f in FOCUS_FORMS}},
              ("imitate", "told")),
}
HIDDEN = ("module_0", "module_1")


def incoming(p: Any, names: tuple[str, ...]) -> tuple[np.ndarray, np.ndarray]:
    """The synapses into the neurons of ``names``, and those neurons."""
    neurons = np.concatenate([np.asarray(p.brain.connectome.populations[n]) for n in names])
    post = np.asarray(p.brain.connectome.post)
    return np.isin(post, neurons), neurons


def born_regions(p: Any, birth: tuple[np.ndarray, np.ndarray],
                 names: tuple[str, ...] = HIDDEN) -> Any:
    """A copy of the brain whose synapses into ``names`` and whose biases there are as they were
    at birth: what the brain does without what those regions learned."""
    brain = copy.deepcopy(p.brain)
    mask, neurons = incoming(p, names)
    graph = brain.learner.brain
    eff, bias = np.array(graph.efficacy, copy=True), np.array(graph.bias, copy=True)
    eff[mask] = birth[0][mask]
    bias[neurons] = birth[1][neurons]
    brain.learner.brain = graph.with_parameters(efficacy=eff, bias=bias)
    return brain


def hold(p: Any, names: tuple[str, ...] = HIDDEN) -> None:
    """The held arm: the synapses into ``names`` learn nothing."""
    mask, _ = incoming(p, names)
    rate = np.ones(len(mask))
    rate[mask] = 0.0
    p.brain.learner.synapse_rate = rate


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--school", choices=tuple(SCHOOLS), default="binding")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--streams", type=int, default=16)
    ap.add_argument("--minutes", type=float, default=240.0)
    ap.add_argument("--blocks", type=int, default=0, help="stop after this many blocks (0: none)")
    ap.add_argument("--life", type=int, default=24, help="exchanges a stream lives")
    ap.add_argument("--read-every", type=int, default=240)
    ap.add_argument("--calibrate", type=int, default=64)
    ap.add_argument("--calibrate-blocks", type=int, default=2400)
    ap.add_argument("--nursery-until", type=float, default=0.85)
    ap.add_argument("--nursery-max", type=int, default=2400)
    ap.add_argument("--held", action="store_true")
    ap.add_argument("--resume", type=str, default="")
    ap.add_argument("--temperature", type=float, default=0.0,
                    help="the act's sampling temperature from now on (0: the genome's)")
    ap.add_argument("--live-temperature", type=float, default=0.03,
                    help="the page's temperature, for the final reading of the policy it runs")
    ap.add_argument("--turn-weight", type=float, default=1.0,
                    help="the weight of the parrot's turns in its lessons (the binding school)")
    ap.add_argument("--gene", action="append", default=[],
                    help="name=value: a gene of the founder's genome (a number), e.g. next_motor=1")
    ap.add_argument("--out", type=str, required=True)
    a = ap.parse_args(argv)
    mod, nursery, gate = SCHOOLS[a.school]
    Parrot, Tally, life, read, MIX = mod.Parrot, mod.Tally, mod.life, mod.read, mod.MIX
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(np.random.SeedSequence([a.seed, 334, 900]))
    genes = {k: float(v) if "." in v else int(v) for k, v in (g.split("=", 1) for g in a.gene)}
    p = Parrot(a.seed, genes or None, streams=a.streams)
    p.turn_weight = a.turn_weight
    graph = p.brain.learner.brain
    birth = (np.array(graph.efficacy, copy=True), np.array(graph.bias, copy=True))
    state = {"blocks": 0, "stage": "nursery", "seconds": 0.0}
    if a.resume:
        from cadence import Brain

        p.brain = Brain.load(Path(a.resume) / "parrot.cadence")
        state = json.loads((Path(a.resume) / "state.json").read_text())
        if "rng" in state:
            rng.bit_generator.state = state["rng"]
    if a.temperature:
        p.brain.retune(temperature=a.temperature)
        p.genome = {**p.genome, "temperature": a.temperature}
    if a.held:
        hold(p)
    calibrating = bool(a.calibrate and state["blocks"] < a.calibrate_blocks)
    if calibrating:
        p.brain.retune(learning_credit_calibration=a.calibrate)
    log = open(out / "log.jsonl", "a")
    start = time.time() - float(state["seconds"])
    tally = Tally()
    readings: dict[str, Any] = {}

    def note(kind: str, **extra: Any) -> None:
        cal = dict(getattr(p.brain.learner, "last_credit_calibration", {}) or {})
        row = {"kind": kind, "blocks": state["blocks"], "stage": state["stage"],
               "minutes": round((time.time() - start) / 60, 2), "work": dict(p.work),
               "calibration": {k: cal.get(k) for k in ("status", "fractions") if k in cal},
               **extra}
        log.write(json.dumps(row, default=float) + "\n")
        log.flush()
        print(json.dumps(row, default=float), flush=True)

    def save() -> None:
        state["seconds"] = time.time() - start
        state["rng"] = rng.bit_generator.state
        p.brain.save(out / "parrot.cadence")
        (out / "state.json").write_text(json.dumps(state))
        (out / "parrot.json").write_text(json.dumps({
            "school": a.school, "seed": a.seed, "turn_weight": a.turn_weight, "genome": {k: (list(v) if isinstance(v, tuple) else v)
                                       for k, v in p.genome.items()},
            "voice": p.voice, "inputs": p.inputs, "held": a.held, "readings": readings or None},
            indent=1))

    while True:
        mix = nursery if state["stage"] == "nursery" else MIX
        life(p, rng, a.life, tally, mix=mix)
        state["blocks"] += a.life
        if calibrating and state["blocks"] >= a.calibrate_blocks:
            p.brain.retune(learning_credit_calibration=0)
            calibrating = False
            note("calibrated")
        elapsed = (time.time() - start) / 60
        done = elapsed >= a.minutes or (a.blocks and state["blocks"] >= a.blocks)
        if state["blocks"] % a.read_every < a.life or done:
            reading = read(p, rng, lives=1, blocks=a.life, mix=mix)
            training = tally.summary()
            note("read", training=training, frozen=reading)
            readings.update(training=training)
            tally = Tally()
            if state["stage"] == "nursery" and (
                    min(reading.get(gate[0], 0), reading.get(gate[1], 0)) >= a.nursery_until
                    or state["blocks"] >= a.nursery_max):
                state["stage"] = "school"
                note("stage", to="school")
            save()
        if done:
            break
    evaluation_seed = np.random.SeedSequence([a.seed, 334, 901])
    final = read(p, np.random.default_rng(evaluation_seed), lives=3, blocks=a.life)
    live = read(p, np.random.default_rng(evaluation_seed), lives=3, blocks=a.life, temperature=a.live_temperature)
    no_slots = read(p, np.random.default_rng(evaluation_seed), lives=3, blocks=a.life, forget=True)
    no_slots_live = read(p, np.random.default_rng(evaluation_seed), lives=3, blocks=a.life,
                         temperature=a.live_temperature, forget=True)
    born = read(p, np.random.default_rng(evaluation_seed), lives=3, blocks=a.life, brain=born_regions(p, birth))
    note("final", frozen=final, live=live, without_slots=no_slots, live_without_slots=no_slots_live,
         hidden_at_birth=born)
    cal = dict(getattr(p.brain.learner, "last_credit_calibration", {}) or {})
    training = readings.get("training") or {}
    readings.update(
        blocks=state["blocks"], minutes=round((time.time() - start) / 60, 1),
        calibration=[round(float(f), 3) for f in (cal.get("fractions") or [])] or None,
        credit={n: round(float(training[f"credit_{n}"]), 3) for n in ("module_0", "module_1", "association")
                if training.get(f"credit_{n}") is not None} or None,
        frozen=final, live=live, live_temperature=a.live_temperature, forget=no_slots,
        live_forget=no_slots_live,
        hidden_at_birth=born)
    save()


if __name__ == "__main__":
    main()
