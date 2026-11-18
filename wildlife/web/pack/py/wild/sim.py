"""A world and its minds, living together a moment at a time; checkpoints of the whole.

``Sim.begin`` gives one request an animal (what it senses, and its genes when it is new);
``Sim.finish`` takes one reply an animal (its action, its call, its lessons and records) and
moves the world on. ``Sim.step`` does both with the minds it holds: ``Host`` keeps every mind
in this process, ``Pool`` in worker processes (one thread each). Each mind's answer depends on
its own requests alone, so a world lives the same life whichever way its minds are held.

A checkpoint is one ``.npz`` file: the world's arrays under ``world/`` and each living mind's
own saved state under ``mind/<uid>`` (the library's checkpoint of its brain among it). A sim
loaded from it goes on to the bit as the one that wrote it.
"""

from __future__ import annotations

import io
import json
import multiprocessing as mp
import os
import time
import zipfile
import zlib
from pathlib import Path
from typing import Any

import numpy as np

from . import genes as G
from .world import ACTIONS, NOTES, Sensed, World


def newcomer(world: World, slot: int) -> dict[str, Any]:
    """What a request brings for an animal whose mind nobody holds yet: its genes, its kind, its
    parents and what it may take of them."""
    return {"genome": world.genome[slot].copy(), "kind": int(world.mind[slot]),
            "parent": int(world.parent[slot]), "parent2": int(world.parent2[slot]),
            "family": int(world.family[slot]),
            "clone": bool(world.cloned[slot]) if hasattr(world, "cloned") else False,
            "inherit": bool(world.rules.inheritance),
            "share": float(G.value(world.genome[slot], "inherit")),
            "species": int(world.species[slot]),
            # v2: the share its inherited synapses move by (0 where rules.brain_mutation is off)
            "brain_mutation": float(G.value(world.genome[slot], "brain_mutation")) if world.rules.brain_mutation else 0.0,
            # two species: each its own line's starting brain
            **({"line": int(world.species[slot])} if world.rules.hunters > 0 else {})}


def rows(sensed: Sensed, extras: dict[int, dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """One request an animal of ``sensed``, with the ``extras`` of the animals named there
    (``newcomer``). Whoever holds the minds can build the requests from the arrays themselves:
    one message a worker carries a batch's arrays, not a dict an animal."""
    seen_rows = sensed.seen[:, 0].astype(np.int64) if len(sensed.seen) else np.zeros(0, np.int64)
    sound_rows = sensed.sounds[:, 0].astype(np.int64) if len(sensed.sounds) else np.zeros(0, np.int64)
    out = []
    for i in range(len(sensed.slots)):
        uid = int(sensed.uids[i])
        r: dict[str, Any] = {
            "uid": uid, "near": sensed.near[i], "colour": sensed.colour[i],
            "ears": sensed.ears[i], "heard": sensed.heard[i], "body": sensed.body[i],
            "reward": float(sensed.reward[i]), "pose": sensed.pose[i], "rays": sensed.rays[i],
            "seen": sensed.seen[seen_rows == i, 1:], "sounds": sensed.sounds[sound_rows == i, 1:],
            "holding": sensed.holding[i] if len(sensed.holding) else np.zeros(4),
        }
        if len(sensed.observed):  # v2 watching: the parent's action seen, and the lesson's weight
            r["observed"] = int(sensed.observed[i])
            r["observed_weight"] = float(sensed.observed_weight[i])
        if extras and uid in extras:
            r.update(extras[uid])
        out.append(r)
    return out


def requests(world: World, sensed: Sensed, known: set[int] | None = None) -> list[dict[str, Any]]:
    """One request an animal of ``sensed``. An animal whose uid is not in ``known`` also brings
    its genes and its kind, so that whoever holds the minds can give it one."""
    extras = {int(u): newcomer(world, int(slot)) for slot, u in zip(sensed.slots, sensed.uids, strict=True)
              if known is None or int(u) not in known}
    return rows(sensed, extras)


def part(sensed: Sensed, index: np.ndarray) -> Sensed:
    """The rows ``index`` of ``sensed`` (the things seen and the calls heard renumbered), as one
    worker's share of a moment's senses."""
    import dataclasses

    index = np.asarray(index, dtype=np.int64)
    n = len(sensed.slots)
    renumber = np.full(n, -1, dtype=np.int64)
    renumber[index] = np.arange(len(index))
    out = {}
    for f in dataclasses.fields(sensed):
        value = getattr(sensed, f.name)
        if f.name in ("seen", "sounds"):
            if len(value):
                keep = renumber[value[:, 0].astype(np.int64)]
                take = keep >= 0
                order = np.argsort(keep[take], kind="stable")
                rows_ = value[take][order].copy()
                rows_[:, 0] = keep[take][order]
                out[f.name] = rows_
            else:
                out[f.name] = value
        elif isinstance(value, np.ndarray) and value.ndim and len(value) == n and n:
            out[f.name] = value[index]
        else:
            out[f.name] = value
    return Sensed(**out)


class Later:
    """A mind not made in Python yet: ``make`` makes it (``HeldMinds``)."""

    __slots__ = ("make",)

    def __init__(self, make: Any) -> None:
        self.make = make


class HeldMinds(dict):
    """A host's minds by uid. A mind whose moments run in the crate from the start (a file's core
    entry adopted as it is) has its Python object made the first time it is read (``Later``): a
    world opens without loading every brain in Python, and a mind is made only where Python reads
    it (a save, a panel, a parent at a birth). Its keys are every mind held."""

    def _made(self, uid: Any, value: Any) -> Any:
        if isinstance(value, Later):
            value = value.make()
            dict.__setitem__(self, uid, value)
        return value

    def __getitem__(self, uid: Any) -> Any:
        return self._made(uid, dict.__getitem__(self, uid))

    def get(self, uid: Any, default: Any = None) -> Any:
        return self[uid] if uid in self else default

    def items(self) -> list[tuple[Any, Any]]:  # type: ignore[override]
        return [(uid, self[uid]) for uid in list(self.keys())]

    def values(self) -> list[Any]:  # type: ignore[override]
        return [self[uid] for uid in list(self.keys())]

    def pop(self, uid: Any, *default: Any) -> Any:
        value = dict.pop(self, uid, *default)
        return None if isinstance(value, Later) else value

    def waiting(self) -> int:
        """How many minds have no Python object yet."""
        return sum(isinstance(v, Later) for v in dict.values(self))


BRAINS = ("python", "core")  # where the minds' moments run (``brains``)


def brains_of(brains: str | None = None) -> str:
    """The brains a host runs: ``brains``, else the environment's ``WILD_BRAINS``, else the
    library's Python."""
    chosen = str(brains or os.environ.get("WILD_BRAINS") or "python")
    if chosen not in BRAINS:
        raise ValueError(f"brains are one of {BRAINS}, not {chosen!r}")
    return chosen


class Host:
    """The minds of some animals, in this process.

    With ``brains="core"`` every moment of its minds runs in the native core (``wild.core``: one
    herd of all its minds, a batch's animals side by side on ``threads`` threads, 0 for every
    core): a mind is born, inherits and loads in Python, crosses into the core once, and its state
    comes back onto its Python object wherever Python reads it (a save, a panel, a parent's
    records)."""

    def __init__(self, width: float, height: float, seed: int = 0,
                 parts: tuple[str, ...] | None = None,
                 instincts: list[bytes] | None = None, brains: str | None = None,
                 threads: int = 0) -> None:
        from . import brain

        self._brain = brain
        self.width, self.height, self.seed = float(width), float(height), int(seed)
        self.parts = brain.PARTS if parts is None else tuple(parts)
        self.instincts = list(instincts or [])  # the starting brains of the lines, saved
        self.minds: dict[int, Any] = HeldMinds()
        self.brains = brains_of(brains)
        self.core: Any = None
        if self.brains == "core":
            from . import core

            self.core = core.Minds(threads, self.seed)

    def set_lines(self, rules: Any) -> bool:
        """With brains in the core: the crate makes each newborn's mind from its line's starting
        brain (``wild.core.Minds.set_lines``), in a millisecond, where Python takes a tenth of a
        second a birth while every other animal of the batch waits. Whether it does."""
        if self.core is None:
            return False
        return self.core.set_lines(self.instincts, self.parts, rules, self.seed)

    def make(self, newcomers: list[dict[str, Any]]) -> list[int]:
        """With the crate making minds (``set_lines``): the minds of ``newcomers`` (a world's
        founders, each ``newcomer`` with its ``uid``) made before their first moment, so the
        world's first batch waits on none: the uids made."""
        if self.core is None or not self.core.lines:
            return []
        from . import core

        made = self.core.make(newcomers)
        for r in newcomers:
            if int(r["uid"]) in made:
                self.hold_made(int(r["uid"]), core.who_of(r))
        return made

    def hold_made(self, uid: int, who: dict[str, Any]) -> None:
        """A mind the crate made (``set_lines``): held with no Python object, which is made from
        the crate's state as it lives and what the mind brings (``who``, ``wild.cores.WHO``) the
        first time Python reads it (``HeldMinds``)."""
        dict.__setitem__(self.minds, int(uid), Later(lambda uid=int(uid), who=who: self._from_crate(uid, who)))

    def _from_crate(self, uid: int, who: dict[str, Any]) -> Any:
        from . import cores

        named = self.core.state(uid)
        named.update(who)
        return cores.mind_of(self, cores.pack(named))  # cores.pack keeps 0-d arrays 0-d

    def mind(self, uid: int) -> Any:
        """A mind's Python object (made where the crate made the mind), else None."""
        return self.minds.get(int(uid))

    def _current(self, mind: Any) -> Any:
        """A mind as it lives: from the core where its moments run there."""
        if mind is not None and self.core is not None and int(mind.uid) in self.core.held:
            self.core.pull(mind)
        return mind

    def instinct(self, genome: np.ndarray, line: int | None = None) -> bytes | None:
        """The starting brain of an animal's line: ``line`` where the world names it (two
        species: each its own), else the gene ``wiring`` names it."""
        if not self.instincts:
            return None
        if line is not None:
            return self.instincts[min(int(line), len(self.instincts) - 1)]
        from . import genes as G

        line = int(float(genome[G.INDEX["wiring"]]) * len(self.instincts)) % len(self.instincts)
        return self.instincts[line]

    def decide(self, batch: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """One reply an animal. An error in one animal's mind never stops the others or the
        world: that animal does a random action for that moment, and its reply names the error
        (``error``), which the world logs as an event (``brain_error``)."""
        if self.core is not None:
            from . import core

            return core.decide(self, self.core, batch)
        out = []
        for r in batch:
            error = r.get("records2_error")
            mind = self.minds.get(r["uid"])
            try:
                if mind is None:
                    mind, born_error = self._born(r)
                    error = born_error or error
                reply = mind.moment(r)
            except Exception as failure:  # noqa: BLE001 (any error of one mind)
                import traceback

                error = f"{type(failure).__name__}: {failure}\n{traceback.format_exc(limit=6)}"
                reply = {"action": int(np.random.default_rng([self.seed, int(r["uid"])]).integers(len(ACTIONS))),
                         "call": None, "lessons": 0, "records": 0, "mode": "error"}
            if error:
                reply["error"] = error
            reply["uid"] = r["uid"]
            out.append(reply)
        return out

    def _born(self, r: dict[str, Any]) -> tuple[Any, str | None]:
        """A newborn's mind: its line's starting brain and what it inherits. An error while it
        inherits leaves it its starting brain, and is given back."""
        genome = np.asarray(r["genome"], dtype=np.float64)
        mind = self.minds[r["uid"]] = self._brain.Mind(
            genome, self.width, self.height, kind=int(r["kind"]), uid=int(r["uid"]),
            seed=self.seed, parts=self.parts, instinct=self.instinct(genome, r.get("line")),
            family=int(r.get("family", 0)))
        parent = self.minds.get(int(r.get("parent", -1)))
        share = float(mind.genes.get("inherit", 0.0))
        try:
            if r.get("clone") and parent is not None and parent.brain is not None:
                mind.brain = self._brain.load_brain(self._brain.save_brain(parent.brain))
            elif r.get("inherit") and parent is not None and share > 0.0:
                mind.inherit(parent, share)  # the synapses of the parent that bore it
                other = self.minds.get(int(r.get("parent2", -1)), r.get("records2"))
                mind.inherit_records([parent, other], share)
            mutation = float(r.get("brain_mutation", 0.0))
            if mutation > 0.0 and mind.brain is not None and not r.get("clone"):
                # v2: its inherited synapses moved a little, by its own draws
                self._brain.mutate(mind.brain, mutation, np.random.default_rng([self.seed, int(r["uid"]), 79]))
        except Exception as failure:  # noqa: BLE001
            import traceback

            fresh = self._brain.Mind(genome, self.width, self.height, kind=int(r["kind"]),
                                     uid=int(r["uid"]), seed=self.seed, parts=self.parts,
                                     instinct=self.instinct(genome, r.get("line")), family=int(r.get("family", 0)))
            self.minds[r["uid"]] = fresh
            return fresh, f"{type(failure).__name__} while it inherited: {failure}\n{traceback.format_exc(limit=6)}"
        return mind, None

    def records(self, uid: int, share: float) -> dict[str, Any] | None:
        """The strongest records of one mind it holds, for a newborn in another process."""
        mind = self._current(self.mind(int(uid)))
        return None if mind is None else mind.strongest(float(share))


    def drop(self, uids: list[int]) -> None:
        for uid in uids:
            self.minds.pop(int(uid), None)
        if self.core is not None:
            self.core.drop(uids)

    def known(self) -> set[int]:
        return set(self.minds)

    def _order(self) -> list[int]:
        """Every mind it holds, in its order."""
        return list(self.minds)

    def save(self, uids: list[int] | None = None) -> dict[int, bytes]:
        known = self.known()
        chosen = self._order() if uids is None else [u for u in uids if u in known]
        return {uid: self._brain.to_bytes(self._current(self.mind(uid)).save()) for uid in chosen}

    def cores(self, uids: list[int] | None = None) -> dict[int, bytes]:
        """Each mind's core entry as it lives (``mind/<uid>.core``): the crate's state of a mind
        whose moments run there, the arrays of its moment among them, else its Python object's
        (``wild.cores.mind_core``). A population file of minds in the crate holds these."""
        from . import cores

        held = self.core.held if self.core is not None else set()  # a mind the crate made has no Python object
        known = self.known() | held
        chosen = list(dict.fromkeys([*self._order(), *held])) if uids is None else [u for u in uids if u in known]
        return {int(uid): self.core.state_bytes(uid) if self.core is not None and int(uid) in self.core.held
                else cores.mind_core(self.mind(uid)) for uid in chosen}

    def load(self, saved: dict[int, bytes], core_bytes: dict[int, bytes] | None = None) -> None:
        """Minds from their saved bytes: a checkpoint (``Mind.save``), or a core entry with what the
        mind brings (``wild.cores.with_who``: a file the tab wrote). With brains in the core, a
        mind whose file holds its core entry (``core_bytes``: ``read_checkpoint``'s
        ``meta["core_bytes"]``) is adopted as that entry holds it, the same minds on every machine,
        and its Python object is made from its saved bytes when Python first reads it
        (``HeldMinds``); the others are made now and cross from their Python object at their next
        moment."""
        entries = {int(u): c for u, c in (core_bytes or {}).items()} if self.core is not None else {}
        if self.core is not None:
            self.core.drop([int(u) for u in saved])
        for uid, data in saved.items():
            uid = int(uid)
            if uid in entries:  # its moments run in the crate at once; its Python object when read
                self.core.adopt_bytes(entries[uid], uid)
                dict.__setitem__(self.minds, uid, Later(lambda data=data: self._made(data)))
            else:  # a loaded mind crosses into the core at its next moment
                self.minds[uid] = self._made(data)

    def _made(self, data: bytes) -> Any:
        """A mind's Python object from its saved bytes (a checkpoint, or a core entry with what it
        brings)."""
        from . import cores

        if cores.is_core(data):
            return cores.mind_of(self, data)
        return self._brain.Mind.load(self._brain.from_bytes(data), seed=self.seed)

    def read(self, uid: int) -> dict[str, Any] | None:
        """One mind's readings of its latest moment, for a page that watches it."""
        from . import inspect

        mind = self._current(self.mind(int(uid)))
        return None if mind is None else inspect.read(mind)

    def close(self) -> None:
        self.minds.clear()
        if self.core is not None:
            self.core.close()


def log_errors(world: World, replies: list[dict[str, Any]]) -> list[str]:
    """Each reply's brain error as a world event (``brain_error``); gives the errors."""
    out = []
    for r in replies:
        if r.get("error"):
            world.events.append({"what": "brain_error", "uid": int(r["uid"]),
                                 "error": str(r["error"])[:2000], "tick": int(world.tick)})
            out.append(str(r["error"]))
    return out


# what a pool hands its thread of minds in the crate (the same process) by a key, not through a
# pipe: a file's checkpoints and core entries (hundreds of MB) cross without a copy
HANDED: dict[int, Any] = {}


def _worker(pipe: Any, width: float, height: float, seed: int, parts: Any,
            instincts: Any, brains: str | None = None, threads: int = 0, host: Any = None) -> None:
    """A brain worker: a process of its own, or (``host`` given, its minds in the native core) a
    thread of the pool's process whose host outlives it, so a thread that dies is started again
    on the same minds (``Pool.restart``)."""
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    owned = host is None
    if owned:
        host = Host(width, height, seed, parts, instincts, brains=brains, threads=threads)
    while True:
        try:
            what, payload = pipe.recv()
        except EOFError:
            break
        except Exception as error:  # noqa: BLE001 (a message it cannot read: the pipe is not one exchange)
            import sys

            print(f"wild: a brain worker could not read its message ({type(error).__name__}: {error}); it stops",
                  file=sys.stderr, flush=True)
            if owned:
                host.close()
            break
        if what == "close":
            if owned:
                host.close()
            break
        try:
            if what == "decide":
                pipe.send(("ok", host.decide(payload)))
            elif what == "decide_packed":  # one message of arrays for the batch (wild.engine)
                began = time.perf_counter()
                replies = host.decide(rows(payload["sensed"], payload["extras"]))
                pipe.send(("ok", {"replies": replies, "ms": 1000 * (time.perf_counter() - began)}))
            elif what == "drop":
                host.drop(payload)
            elif what == "save":
                pipe.send(("ok", host.save(payload)))
            elif what == "cores":  # the core entries of minds that live in the crate
                pipe.send(("ok", host.cores(payload)))
            elif what == "load":
                host.load(payload)
                pipe.send(("ok", None))
            elif what == "load_cores":  # the minds' checkpoints and their core entries
                host.load(*payload)
                pipe.send(("ok", None))
            elif what == "load_handed":  # the same, handed over in this process (HANDED)
                host.load(*HANDED.pop(payload))
                pipe.send(("ok", None))
            elif what == "read":
                pipe.send(("ok", host.read(payload)))
            elif what == "records":
                pipe.send(("ok", host.records(*payload)))
            elif what == "lines":  # the crate makes newborns' minds (``Host.set_lines``)
                pipe.send(("ok", host.set_lines(payload)))
            elif what == "make":  # founders' minds made before their first moment (``Host.make``)
                pipe.send(("ok", host.make(payload)))
        except (BrokenPipeError, ConnectionResetError):  # the world closed while it decided
            if owned:
                host.close()
            break
        except Exception as error:  # the parent raises it
            import traceback

            try:
                pipe.send(("error", f"{type(error).__name__}: {error}\n{traceback.format_exc()}"))
            except (BrokenPipeError, ConnectionResetError, OSError):
                if owned:
                    host.close()
                break


class Pool:
    """The minds in ``workers`` processes, one thread each. A newborn goes to the worker that
    holds the fewest minds.

    With ``brains="core"`` there are no processes: one worker, a thread of this process, holds
    every mind in the native core (``Host(brains="core")``) and lives each batch's animals side by
    side on ``threads`` threads (0 for every core)."""

    def __init__(self, width: float, height: float, seed: int = 0,
                 parts: tuple[str, ...] | None = None, workers: int = 4,
                 instincts: list[bytes] | None = None, brains: str | None = None,
                 threads: int = 0) -> None:
        os.environ.setdefault("OMP_NUM_THREADS", "1")
        os.environ.setdefault("NUMBA_NUM_THREADS", "1")
        from . import brain

        self.parts = brain.PARTS if parts is None else tuple(parts)
        self.seed = int(seed)
        self.instincts = list(instincts or [])
        self.brains = brains_of(brains)
        context = mp.get_context("spawn")
        self.pipes, self.procs = [], []
        self.threads: list[Any] = []
        self.core_host: Host | None = None
        self.restarts = 0  # the times a dead minds' thread was started again on its minds
        if self.brains == "core":
            # the minds' host outlives its thread: a thread that dies starts again on them
            self.core_host = Host(width, height, seed, parts, self.instincts, brains="core",
                                  threads=threads)
            ours, thread = self._core_thread()
            self.pipes.append(ours)
            self.threads.append(thread)
            workers = 0
        for _ in range(int(workers) if self.brains == "core" else max(1, int(workers))):
            ours, theirs = context.Pipe()
            proc = context.Process(
                target=_worker, args=(theirs, width, height, seed, parts, self.instincts),
                daemon=True)
            proc.start()
            theirs.close()
            self.pipes.append(ours)
            self.procs.append(proc)
        self.where: dict[int, int] = {}
        self.held: set[int] = set()  # the uids whose minds a worker holds
        import threading

        self.locks = [threading.Lock() for _ in self.pipes]  # one exchange at a time a worker

    def _core_thread(self) -> tuple[Any, Any]:
        """The thread that lives the core's minds (``core_host``), and the pipe to it."""
        import threading

        ours, theirs = mp.Pipe()
        h = self.core_host
        assert h is not None
        thread = threading.Thread(
            target=_worker, args=(theirs, h.width, h.height, h.seed, h.parts, self.instincts, "core", 0),
            kwargs={"host": h}, name="core-minds", daemon=True)
        thread.start()
        return ours, thread

    def alive(self, i: int) -> bool:
        """Whether worker ``i`` (a process, or the core's thread) lives."""
        if self.core_host is not None and i == 0:
            return self.threads[0].is_alive()
        k = i - (1 if self.core_host is not None else 0)
        return self.procs[k].is_alive()

    def restart(self, i: int) -> bool:
        """Worker ``i`` started again where it can be: the core's thread, on the minds its host
        holds as they were (an exchange it owed is lost: its animals are asked again). A worker
        process takes its minds with it: not started again (False)."""
        if self.core_host is None or i != 0 or self.threads[0].is_alive():
            return False
        old = self.pipes[0]
        ours, thread = self._core_thread()
        self.pipes[0], self.threads[0] = ours, thread
        try:
            old.close()
        except OSError:
            pass
        self.restarts += 1
        return True

    def set_lines(self, rules: Any) -> bool:
        """With the minds in the core: the crate makes each newborn's mind (``Host.set_lines``)."""
        if self.core_host is None:
            return False
        return bool(self.ask(0, "lines", rules))

    def make(self, newcomers: list[dict[str, Any]]) -> list[int]:
        """With the minds in the core: ``newcomers``' minds made in the crate now (``Host.make``)."""
        if self.core_host is None:
            return []
        made = list(self.ask(0, "make", newcomers))
        for uid in made:
            self.where[int(uid)] = 0
        self.held.update(int(u) for u in made)
        return made

    def ask(self, i: int, what: str, payload: Any) -> Any:
        """One exchange with worker ``i``: a request and its answer, never interleaved."""
        with self.locks[i]:
            self.pipes[i].send((what, payload))
            return self._answer(self.pipes[i])

    def _answer(self, pipe: Any) -> Any:
        status, payload = pipe.recv()
        if status != "ok":
            raise RuntimeError(payload)
        return payload

    def _place(self, uid: int) -> int:
        at = self.where.get(uid)
        if at is None:
            load = np.bincount(list(self.where.values()), minlength=len(self.pipes))
            at = self.where[uid] = int(load.argmin())
        return at

    def fetch_records(self, i: int, batch: list[dict[str, Any]]) -> None:
        """For each newborn of ``batch`` bound for worker ``i`` whose second parent's mind lives
        in another worker: that parent's strongest records, fetched from its worker
        (``records2``), so a newborn takes of both parents wherever their minds live."""
        for r in batch:
            other = int(r.get("parent2", -1))
            if "genome" not in r or not r.get("inherit") or other < 0 or "records2" in r:
                continue
            at = self.where.get(other)
            if at is not None and at != i and float(r.get("share", 0.0)) > 0.0:
                try:
                    r["records2"] = self.ask(at, "records", (other, float(r["share"])))
                except RuntimeError as error:  # the newborn takes of one parent; it is told
                    r["records2"] = None
                    r["records2_error"] = str(error)[:2000]

    def decide(self, batch: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """The batch's moments on the workers, as one host lives them: a newborn takes its
        second parent's records as the moments before it in the batch left them. Where that
        parent lives in another worker and comes before the newborn, the batch is cut at the
        newborn: the moments before it are lived, then its records are fetched."""
        for r in batch:
            uid = int(r["uid"])
            if uid not in self.where and int(r.get("parent", -1)) in self.where:
                self.where[uid] = self.where[int(r["parent"])]  # beside its parent's mind
            self._place(uid)
        cuts, ahead = [0], set()
        for k, r in enumerate(batch):
            other = int(r.get("parent2", -1))
            if (k and "genome" in r and r.get("inherit") and "records2" not in r and other in ahead
                    and float(r.get("share", 0.0)) > 0.0 and self.where.get(other) != self.where[int(r["uid"])]):
                cuts.append(k)
            ahead.add(int(r["uid"]))
        cuts.append(len(batch))
        by_uid: dict[int, dict[str, Any]] = {}
        for lo, hi in zip(cuts, cuts[1:], strict=False):
            parts: list[list[dict[str, Any]]] = [[] for _ in self.pipes]
            for r in batch[lo:hi]:
                parts[self.where[int(r["uid"])]].append(r)
            for i, part in enumerate(parts):
                self.fetch_records(i, part)
            busy = [i for i, part in enumerate(parts) if part]
            for i in busy:
                self.pipes[i].send(("decide", parts[i]))
            for i in busy:
                for reply in self._answer(self.pipes[i]):
                    by_uid[int(reply["uid"])] = reply
        self.held.update(by_uid)
        return [by_uid[int(r["uid"])] for r in batch]

    def drop(self, uids: list[int]) -> None:
        for i, pipe in enumerate(self.pipes):
            mine = [u for u in uids if self.where.get(int(u)) == i]
            if mine:
                with self.locks[i]:
                    pipe.send(("drop", mine))
        for u in uids:
            self.where.pop(int(u), None)
            self.held.discard(int(u))

    def known(self) -> set[int]:
        return set(self.held)

    def save(self, uids: list[int] | None = None) -> dict[int, bytes]:
        out: dict[int, bytes] = {}
        for i in range(len(self.pipes)):
            out.update(self.ask(i, "save", uids))
        return out

    def cores(self, uids: list[int] | None = None) -> dict[int, bytes]:
        """Each mind's core entry as it lives, from the worker that holds it (``Host.cores``)."""
        out: dict[int, bytes] = {}
        for i in range(len(self.pipes)):
            out.update(self.ask(i, "cores", uids))
        return out

    def load(self, saved: dict[int, bytes], core_bytes: dict[int, bytes] | None = None,
             note: Any = None) -> None:
        """Minds into the workers; with brains in the core, each core entry (``core_bytes``)
        goes with its mind and is adopted as it is. A mind whose file holds no core entry has it
        made from its checkpoint first, in processes side by side (``wild.cores.cores_side_by_side``:
        the entry its own Python object would cross with), so every mind lives in the crate from
        the start; ``note`` hears how many are made."""
        if self.brains == "core":
            from . import cores

            core_bytes = {int(u): c for u, c in (core_bytes or {}).items()}
            missing = {int(u): d for u, d in saved.items() if int(u) not in core_bytes and not cores.is_core(d)}
            if missing:
                core_bytes.update(cores.cores_side_by_side(missing, self.seed, note=note))
        parts: list[dict[int, bytes]] = [{} for _ in self.pipes]
        for uid in sorted(saved):
            parts[self._place(int(uid))][int(uid)] = saved[uid]
        for i, (pipe, part) in enumerate(zip(self.pipes, parts, strict=True)):
            if self.brains == "core":
                handed = (part, {u: c for u, c in (core_bytes or {}).items() if int(u) in part})
                if i < len(self.threads):  # the thread of this process: handed over by its key
                    HANDED[id(handed)] = handed
                    pipe.send(("load_handed", id(handed)))
                else:
                    pipe.send(("load_cores", handed))
            else:
                pipe.send(("load", part))
        for pipe in self.pipes:
            self._answer(pipe)
        self.held.update(int(u) for u in saved)

    def read(self, uid: int) -> dict[str, Any] | None:
        at = self.where.get(int(uid))
        if at is None:
            return None
        return self.ask(at, "read", int(uid))

    def close(self) -> None:
        for pipe in self.pipes:
            try:
                pipe.send(("close", None))
            except (BrokenPipeError, OSError):
                pass
        for proc in self.procs:
            proc.join(timeout=5)
            if proc.is_alive():
                proc.terminate()
                proc.join(timeout=3)
            if proc.is_alive():
                proc.kill()
                proc.join(timeout=3)
        for thread in self.threads:
            thread.join(timeout=5)
        if self.core_host is not None and not any(t.is_alive() for t in self.threads):
            self.core_host.close()  # its minds go with the pool (a thread still deciding keeps them)


def hold_warning(rules: Any, instincts: list[bytes] | None) -> str | None:
    """A sentence where a starting brain was taught deciding more than twice as often as the
    world's rule ``decide_every`` has its animals decide; None where it was not.

    The range is measured (evidence/cadence-taught-k*.json, 50 animals): a brain taught deciding
    every moment forages as well deciding every 2nd (0.041 a moment against 0.039) and loses a
    third deciding every 4th (0.024); one taught every 4th forages as well deciding every moment
    or every 2nd. ``rest_every`` is not compared: the teacher never shows a rest."""
    from . import brain

    out = []
    for i, data in enumerate(instincts or []):
        taught = (brain.taught_hold(data) or (1, 1))[0]
        if int(rules.decide_every) > 2 * taught:
            out.append(f"starting brain {i} was taught deciding every {taught} moments; this world "
                       f"decides every {rules.decide_every}")
    return "; ".join(out) or None


class Sim:
    """A world with the minds of its animals."""

    def __init__(self, world: World, minds: Any = None, workers: int = 0,
                 parts: tuple[str, ...] | None = None,
                 instincts: list[bytes] | None = None, brains: str | None = None) -> None:
        self.world = world
        r = world.rules
        if minds is None:  # the core's minds in this process, on ``workers`` threads
            chosen = brains_of(brains)
            if chosen == "core":
                from . import core

                chosen, note = core.brains_for(chosen, r)
                if note:
                    import warnings

                    warnings.warn(note, stacklevel=2)
            if chosen == "core":
                minds = Host(r.width, r.height, world.seed, parts, instincts, brains="core",
                             threads=workers)
            elif workers > 0:
                minds = Pool(r.width, r.height, world.seed, parts, workers, instincts)
            else:
                minds = Host(r.width, r.height, world.seed, parts, instincts, brains="python")
        self.minds = minds
        self.warning = hold_warning(r, instincts if instincts is not None else getattr(minds, "instincts", None))
        if self.warning:
            import warnings

            warnings.warn(self.warning, stacklevel=2)
        self._sensed: Sensed | None = None
        self.replies: list[dict[str, Any]] = []

    def begin(self, known: set[int] | None = None) -> list[dict[str, Any]]:
        """The requests of the animals whose decision falls due (``World.due``)."""
        self._sensed = self.world.sense(self.world.due())
        out = requests(self.world, self._sensed, self.minds.known() if known is None else known)
        if self.world.rules.scenarios:
            from . import scenarios

            for module, cfg in scenarios.active(self.world):
                if hasattr(module, "requests"):
                    module.requests(self.world, self._sensed, out, cfg)
        return out

    def finish(self, replies: list[dict[str, Any]]) -> list[int]:
        """Apply one reply an animal, in the order of the requests; gives the uids that died."""
        sensed = self._sensed
        assert sensed is not None and len(replies) == len(sensed.slots)
        n = len(replies)
        actions = np.array([int(r["action"]) for r in replies], dtype=np.int64)
        calls = np.full((n, NOTES), -1, dtype=np.int64)
        for i, r in enumerate(replies):
            if r.get("call"):
                notes = list(r["call"])[:NOTES]
                calls[i, :len(notes)] = notes
        lessons = np.array([float(r.get("lessons", 0)) for r in replies])
        records = np.array([float(r.get("records", 0)) for r in replies])
        self.world.decide(sensed.slots, actions, calls, lessons, records)
        log_errors(self.world, replies)
        self.world.step()
        self.replies = replies
        self._sensed = None
        return [int(e["uid"]) for e in self.world.events if e["what"] == "death"]

    def step(self) -> None:
        """One moment: the animals whose decision falls due decide (``World.due``; between, each
        holds its action and its body's signals add up for its next decision), then the world
        moves. ``self.minds.decide`` is the one call into the brains."""
        w = self.world
        if not len(w.due()):
            w.step()
            dead = [int(e["uid"]) for e in w.events if e["what"] == "death"]
        else:
            dead = self.finish(self.minds.decide(self.begin()))
        if dead:
            self.minds.drop(dead)

    def run(self, moments: int) -> None:
        for _ in range(int(moments)):
            if not self.world.alive.any():
                break
            self.step()

    # -- checkpoints ---------------------------------------------------------------------------

    def save(self, path: str | Path, note: dict[str, Any] | None = None) -> Path:
        """Write the population file: the world and every living animal's mind (``FORMAT``)."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        living = [int(u) for u in self.world.uid[self.world.alive]]
        instincts = list(getattr(self.minds, "instincts", []) or [])
        parts = getattr(self.minds, "parts", None)
        if getattr(self.minds, "brains", "python") == "core" and hasattr(self.minds, "cores"):
            # minds that live in the crate: each one's core entry as it lives, alone
            data = write_population(self.world, {}, instincts, parts, note, checkpoints=False,
                                    entries=self.minds.cores(living))
        else:
            data = write_population(self.world, self.minds.save(living), instincts, parts, note)
        partial = path.with_suffix(".partial")
        partial.write_bytes(data)
        os.replace(partial, path)
        return path

    @classmethod
    def load(cls, path: str | Path, workers: int = 0, minds: Any = None,
             brains: str | None = None) -> Sim:
        world, saved, meta = read_checkpoint(path)
        parts = None if meta.get("parts") is None else tuple(meta["parts"])
        sim = cls(world, minds=minds, workers=workers, parts=parts,
                  instincts=meta["instinct_bytes"], brains=brains)
        if meta.get("core_bytes") and getattr(sim.minds, "core", None) is not None:
            sim.minds.load(saved, meta["core_bytes"])  # the minds as the file's core entries hold them
        else:
            sim.minds.load(saved)
        return sim

    def digest(self) -> str:
        """A hash of the world and of every living mind: equal for two sims that are the same."""
        import hashlib

        h = hashlib.sha256(self.world.digest().encode())
        living = [int(u) for u in self.world.uid[self.world.alive]]
        minds = self.minds.save(living)
        for uid in sorted(minds):
            with np.load(io.BytesIO(minds[uid]), allow_pickle=False) as z:
                for name in sorted(z.files):
                    if name == "brain":
                        with np.load(io.BytesIO(z[name].tobytes()), allow_pickle=False) as b:
                            for inner in sorted(b.files):
                                h.update(inner.encode())
                                h.update(np.ascontiguousarray(b[inner]).tobytes())
                    else:
                        h.update(name.encode())
                        h.update(np.ascontiguousarray(z[name]).tobytes())
        return h.hexdigest()

    def close(self) -> None:
        self.minds.close()


# /2: a mind's core entry is its difference from a starting brain's (wild.cores.compact), deflated
# with the starting brains' core entries; a mind whose writer held it in the crate has its core
# entry alone. /1 files open as ever.
FORMAT = "wild-population/2"
READS = ("wild-checkpoint/1", "wild-population/1", FORMAT)


def summary(world: World) -> dict[str, Any]:
    """What a population file holds, in a few numbers: the living by mind, their generations,
    lineages, the genes' means and the world's clock."""
    from . import genes as G

    alive = np.flatnonzero(world.alive)
    out: dict[str, Any] = {"alive": int(len(alive)), "seconds": float(world.tick * world.rules.dt),
                           "by_mind": [int((world.mind[alive] == k).sum()) for k in range(3)]}
    if len(alive):
        out["generation"] = {"mean": float(world.generation[alive].mean()),
                             "max": int(world.generation[alive].max())}
        out["lineages"] = int(len(np.unique(world.family[alive])))
        out["genes"] = {name: round(float(G.value(world.genome[alive], name).mean()), 4)
                        for name in G.NAMES}
    return out


def config_hash(rules: Any) -> str:
    import hashlib

    return hashlib.sha256(json.dumps(rules.to_dict(), sort_keys=True).encode()).hexdigest()[:16]


def write_population(world: World, minds: dict[int, bytes], instincts: list[bytes],
                     parts: Any = None, note: dict[str, Any] | None = None, core: bool = True,
                     checkpoints: bool = True, entries: dict[int, bytes] | None = None) -> bytes:
    """A population file as bytes: one zip of ``manifest.json``, ``world.npz`` (the world's
    arrays and its rules), ``mind/<uid>.npz`` for each living animal (genes, the library's
    checkpoint of its brain with its map, its kept calls, its age and counts) and
    ``instinct/<i>.npz`` (the starting brain of each line). The page and the native engine
    write and read the same bytes.

    With the core's Python (``wild.cores.available``) and ``core``, each mind's core entry
    (``mind/<uid>.core``, before its checkpoint: its difference from its starting brain's,
    ``wild.cores.compact``) and each starting brain's (``instinct/<i>.core``) go beside them,
    deflated, so the tab's WebAssembly engine opens the file with no Python. Without
    ``checkpoints`` (a writer whose minds live in the crate) a mind's core entry is its one entry;
    a reader makes its mind from it (``wild.cores.mind_of``). ``entries``: each mind's whole core
    entry as its writer holds it (``Host.cores``: the crate's state as it lives), in place of the
    entries read back from the checkpoints."""
    import cadence

    from . import cores

    buffer = io.BytesIO()
    np.savez_compressed(buffer, **world.state())
    manifest = {
        "format": FORMAT, "wild": _version(), "cadence": cadence.__version__,
        "tick": int(world.tick), "seed": int(world.seed),
        "living": [int(u) for u in world.uid[world.alive]], "instincts": len(instincts),
        "parts": None if parts is None else list(parts), "config_hash": config_hash(world.rules),
        "summary": summary(world), "note": note or {},
    }
    files: list[tuple[str, bytes, bool]] = [  # name, bytes, deflated
        ("manifest.json", json.dumps(manifest, indent=1).encode(), False), ("world.npz", buffer.getvalue(), False)]
    with_cores = (core or entries is not None) and cores.available()
    checkpoints = checkpoints or not with_cores
    if entries is not None:
        mind_cores = {int(u): bytes(e) for u, e in entries.items()}
    else:
        mind_cores = cores.cores_of(minds, int(world.seed)) if with_cores else {}
    lines = [cores.line_core(data) for data in instincts] if with_cores else []
    compact = cores.Compactor(lines)
    for uid in sorted(set(minds) | set(mind_cores)):
        if uid in mind_cores:  # before the checkpoint: a reader that takes mind/<uid>.* by name keeps the last
            files.append((f"mind/{uid}.core", compact(mind_cores[uid]), True))
        if checkpoints and uid in minds:
            files.append((f"mind/{uid}.npz", bytes(minds[uid]), False))
    for i, data in enumerate(instincts):
        files.append((f"instinct/{i}.npz", bytes(data), False))
        if with_cores:
            files.append((f"instinct/{i}.core", lines[i], True))
    return zipped(files)


DEFLATE_LEVEL = 1  # the core entries' deflate: within 2% of level 6's size, a quarter faster


def _packed(item: tuple[str, bytes, bool]) -> tuple[bytes, int]:
    """An entry's bytes as the zip holds them (raw deflate, or as they are) and its CRC-32."""
    _, data, deflated = item
    crc = zlib.crc32(data)
    if not deflated:
        return data, crc
    packer = zlib.compressobj(DEFLATE_LEVEL, zlib.DEFLATED, -15)
    return packer.compress(data) + packer.flush(), crc


def zipped(files: list[tuple[str, bytes, bool]], limit: int = 0xFFFFFFFF) -> bytes:
    """A zip of ``files`` (name, bytes, deflated), the deflated ones deflated on threads (zlib
    lets go of the interpreter while it packs), as ``zipfile`` writes one: each entry's local
    header and data, the central directory, zip64 records where an entry, an offset or the count
    passes the 32-bit fields (``limit``: where they pass, lower only to test the zip64 records)."""
    import struct
    import sys
    from concurrent.futures import ThreadPoolExecutor

    threads = 1 if sys.platform == "emscripten" else min(8, os.cpu_count() or 1)
    if threads > 1 and sum(d for _, _, d in files) > 1:
        with ThreadPoolExecutor(threads) as pool:
            packed = list(pool.map(_packed, files))
    else:
        packed = [_packed(f) for f in files]
    t = time.localtime(time.time())
    dostime = t.tm_hour << 11 | t.tm_min << 5 | t.tm_sec // 2
    dosdate = (t.tm_year - 1980) << 9 | t.tm_mon << 5 | t.tm_mday
    big = 0xFFFFFFFF  # a 32-bit field's mark that the zip64 record holds the value
    parts: list[bytes] = []
    central: list[bytes] = []
    offset = 0
    for (name, data, deflated), (body, crc) in zip(files, packed, strict=True):
        encoded = name.encode()
        flags = 0 if encoded.isascii() else 0x800
        method = zipfile.ZIP_DEFLATED if deflated else zipfile.ZIP_STORED
        size, stored = len(data), len(body)
        wide = size >= limit or stored >= limit
        extra = struct.pack("<HHQQ", 1, 16, size, stored) if wide else b""
        version = 45 if wide else 20
        parts.append(struct.pack("<IHHHHHIIIHH", 0x04034B50, version, flags, method, dostime, dosdate, crc,
                                 big if wide else stored, big if wide else size, len(encoded), len(extra))
                     + encoded + extra)
        parts.append(body)
        far = offset >= limit
        fields = ([size, stored] if wide else []) + ([offset] if far else [])
        cextra = struct.pack(f"<HH{len(fields)}Q", 1, 8 * len(fields), *fields) if fields else b""
        cversion = 45 if fields else 20
        central.append(struct.pack("<IHHHHHHIIIHHHHHII", 0x02014B50, 3 << 8 | cversion, cversion, flags, method,
                                   dostime, dosdate, crc, big if wide else stored, big if wide else size,
                                   len(encoded), len(cextra), 0, 0, 0, 0o600 << 16, big if far else offset)
                       + encoded + cextra)
        offset += len(parts[-2]) + stored
    start, size = offset, sum(map(len, central))
    count = len(files)
    tail = b""
    if count >= 0xFFFF or start >= limit or size >= limit:
        tail = (struct.pack("<IQHHIIQQQQ", 0x06064B50, 44, 45, 45, 0, 0, count, count, size, start)
                + struct.pack("<IIQI", 0x07064B50, 0, start + size, 1))
    end = struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, min(count, 0xFFFF), min(count, 0xFFFF),
                      big if size >= limit else size, big if start >= limit else start, 0)
    return b"".join(parts + central) + tail + end


def _version() -> str:
    from . import __version__

    return __version__


BYTES = ("instinct_bytes", "instinct_core_bytes", "core_bytes")  # what read_checkpoint adds


def shown(meta: dict[str, Any]) -> dict[str, Any]:
    """A file's manifest as a page reads it: without the bytes ``read_checkpoint`` adds to it (the
    starting brains and the core entries), which JSON does not hold."""
    return {k: v for k, v in meta.items() if k not in BYTES}


def read_checkpoint(path: Any) -> tuple[World, dict[int, bytes], dict[str, Any]]:
    """The world, each mind's saved bytes by uid, and the manifest of a population file (a path,
    or a file object). A file of a format this version does not read is refused by name."""
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        meta = json.loads(z.read("manifest.json" if "manifest.json" in names else "meta.json"))
        if meta.get("format") not in READS:
            raise ValueError(f"this file is in the format {meta.get('format')!r}; this version of "
                             f"Wild reads {', '.join(READS)}")
        with np.load(io.BytesIO(z.read("world.npz")), allow_pickle=False) as w:
            world = World.from_state({name: w[name] for name in w.files})
        minds = {int(Path(name).stem): z.read(name) for name in names
                 if name.startswith("mind/") and not name.endswith(".core")}
        mind_cores = {int(Path(name).stem): z.read(name) for name in names
                      if name.startswith("mind/") and name.endswith(".core")}
        count = int(meta.get("instincts", 0))
        meta["instinct_bytes"] = [z.read(f"instinct/{i}.npz") for i in range(count)]
        meta["instinct_core_bytes"] = [z.read(f"instinct/{i}.core") if f"instinct/{i}.core" in names else None
                                       for i in range(count)]
    from . import cores

    # each mind's whole core entry, from its difference and its starting brain's (wild.cores.expand)
    mind_cores = {uid: cores.expand(data, meta["instinct_core_bytes"]) for uid, data in mind_cores.items()}
    meta["core_bytes"] = mind_cores
    # a mind with a core entry and no checkpoint (a file the tab wrote, or an engine whose minds
    # live in the crate): its state with what it brings, made into a mind by Host.load
    # (wild.cores.mind_of). A mind with both is read from its checkpoint (a Python brain's moment
    # reads more than the core's state); an engine whose minds live in the crate may adopt each
    # core entry as it is (``meta["core_bytes"]``: the state of the checkpoint as its writer's
    # machine read it, the same on every machine)
    for uid, data in mind_cores.items():
        if uid not in minds:
            minds[uid] = cores.with_who(world, uid, data)
    return world, minds, meta
