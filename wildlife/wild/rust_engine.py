"""The Rust engine: the world and the minds live in the core crate (``wild_world_run``), the
Python world kept as the run's view between stretches (rows, the page's view, checkpoints).

A stretch runs in the crate, a newborn's mind made there too (``crate::born``: its line's
starting brain, retuned by its genes, and what it inherits of its parents as the moments before
it in the batch left them, as ``wild.core.decide`` makes it). Without the lines' starting brains
in the crate (a world with none), a stretch stops before a newborn's first moment, Python lives
that moment (``Sim.step``, the mind made in Python), and the crate goes on. The
Python world and the crate's world are the same world (R3's gate holds every phase to the bit;
with ``rules.exact_sums`` the ears' sums too), so a seed lives the same life on either engine.
The minds are a ``Host`` with its brains in the core.

    sim = rust_sim(world, threads=6, instincts=...)
    sim.advance(50)        # 50 moments; sim.world is the world after them
    sim.save(path)         # a population file, as Sim.save writes it
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

from . import core as WC
from .sim import Host, Sim, read_checkpoint
from .world import World


def counts_of(world: World, raw: dict[str, Any]) -> dict[str, Any]:
    """The crate's counts (``World._zero_counts``'s layout as JSON) in the Python's types."""
    out = world._zero_counts()
    for key, value in raw.items():
        if isinstance(out.get(key), np.ndarray):
            out[key] = np.array(value, dtype=out[key].dtype).reshape(out[key].shape)
        elif isinstance(out.get(key), dict):
            out[key] = {k: v for k, v in value.items()}
        else:
            out[key] = value
    return out


def add_counts(a: dict[str, Any], b: dict[str, Any]) -> None:
    """``b``'s counts added into ``a`` (numbers, arrays, and dicts of them)."""
    for key, value in b.items():
        if isinstance(value, dict):
            for k, v in value.items():
                a[key][k] = a[key].get(k, 0) + v
        else:
            a[key] = a[key] + value


class RustSim(Sim):
    """A ``Sim`` whose moments the crate lives (``advance``); ``step`` lives one."""

    def __init__(self, world: World, minds: Host, instincts: list[bytes] | None = None,
                 crate_newborns: bool = True) -> None:
        super().__init__(world, minds=minds, instincts=instincts)
        lib = minds.core.library
        if not hasattr(lib.lib, "wild_world_run"):
            raise RuntimeError("the core holds no wild_world_run (build core/ with --features spine)")
        self.library = lib
        self.events: list[dict[str, Any]] = []
        self.frame_events: list[dict[str, Any]] = []  # the events after the last frame given
        self.frames_restart = True  # the crate's next frame whole (a frame log that starts)
        self.times: dict[str, float] = {}  # seconds of the crate's run by part
        self.made_in_crate = False
        if crate_newborns and instincts and hasattr(lib.lib, "wild_world_lines"):  # the crate makes them
            from cadence.core import pack

            from .tab import lines_named

            named = lines_named(list(instincts), minds.parts, world.rules)
            named["seed"] = np.int64(world.seed)
            data = pack(named)
            self.made_in_crate = int(lib.lib.wild_world_lines(minds.core.herd, data, len(data))) == 0

    def step(self) -> None:
        self.advance(1)

    def materialize(self) -> None:
        """A Python object for each living mind the crate made (a newborn of a stretch), its
        state as the crate holds it (``wild.cores.mind_of``), so a save, a digest or a panel reads
        every mind."""
        from . import cores

        host = self.minds
        for uid in (int(u) for u in self.world.uid[self.world.alive]):
            if uid in host.minds:
                continue
            try:
                state = host.core.state(uid)
            except RuntimeError:  # born, its first moment ahead: its mind is made then
                continue
            host.minds[uid] = cores.mind_of(host, cores.with_who(self.world, uid, cores.pack(state)))
            host.core.held.add(uid)

    def claim(self) -> None:
        """Each living mind the crate made (a founder or a newborn of a stretch) marked as held,
        so ``Host.cores`` takes its core entry; one whose first moment is ahead has none yet."""
        host = self.minds
        known = host.known() | host.core.held
        for uid in (int(u) for u in self.world.uid[self.world.alive]):
            if uid in known:
                continue
            try:
                host.core.state_bytes(uid)
            except RuntimeError:  # born, its first moment ahead: its mind is made then
                continue
            host.core.held.add(uid)

    def save(self, path: str | Path, note: dict[str, Any] | None = None) -> Path:
        # each mind's core entry straight from the crate (Host.cores): no Python object made for it
        self.claim()
        return super().save(path, note)

    def digest(self) -> str:
        self.materialize()
        return super().digest()

    def advance(self, moments: int, frames_every: int = 0, on_frame: Any = None, frames_chunk: int = 0) -> int:
        """``moments`` moments (fewer where every animal dies): stretches in the crate, a
        newborn's first moment in Python. The world's events of them are in ``world.events`` and
        its counts added to ``world.counts``, as ``Sim.step`` leaves them. With ``frames_every``
        and ``on_frame``, the page's frame of every ``frames_every``-th moment (the crate's
        ``World::frame``, as ``WorldHost.snapshot`` makes it) goes to ``on_frame(tick, frame,
        events)`` with the events since the frame before, as the moments make them."""
        from cadence.core import pack, unpack

        left = int(moments)
        lived = 0
        while left > 0 and self.world.alive.any():
            named = WC.world_named(self.world.state())
            named["moments"] = np.int64(left)
            named["stop_at_newborn"] = np.int64(1)
            if frames_every and on_frame is not None:
                named["frames_every"] = np.int64(frames_every)
                named["frames_chunk"] = np.int64(frames_chunk)
                named["frames_restart"] = np.int64(1 if self.frames_restart else 0)
                self.frames_restart = False
            data = pack(named)
            out = unpack(self.library._taken(self.library.lib.wild_world_run, self.minds.core.herd, data, len(data)))
            if "error" in out:
                raise RuntimeError(f"the crate's run erred: {WC.text_of(out['error'])}")
            record = json.loads(bytes(np.asarray(self.world.state()["record"], dtype=np.uint8)).decode())
            events = json.loads(WC.text_of(out["log/events"]))
            counts = counts_of(self.world, json.loads(WC.text_of(out["log/counts"])))
            if "log/frames" in out:
                done = 0
                for f in json.loads(WC.text_of(out["log/frames"])):
                    self.frame_events.extend(events[done:f["events_to"]])
                    done = f["events_to"]
                    on_frame(int(f["tick"]), json.dumps(f["s"], separators=(",", ":")), self.frame_events)
                    self.frame_events = []
                self.frame_events.extend(events[done:])
            world = World.from_state(WC.world_state(out, record))
            world.events = self.world.events + events
            world.counts = self.world.counts
            add_counts(world.counts, counts)
            self.world = world
            ran = int(np.asarray(out["run/moments"]).reshape(-1)[0])
            for name in ("sense", "minds", "decide", "step", "frame", "frame_make"):  # where the crate's time went
                if f"time/{name}" in out:
                    self.times[name] = self.times.get(name, 0.0) + float(np.asarray(out[f"time/{name}"]).reshape(-1)[0])
            dead = [int(e["uid"]) for e in events if e["what"] == "death"]
            if dead:
                self.minds.drop(dead)
            left -= ran
            lived += ran
            if int(np.asarray(out["run/newborn"]).reshape(-1)[0]) and left > 0:
                seen = len(self.world.events)
                Sim.step(self)  # a newborn's first moment: its mind made as today's engine makes it
                left -= 1
                lived += 1
                if frames_every and on_frame is not None:
                    self.frame_events.extend(self.world.events[seen:])
                    if self.world.tick % frames_every == 0:  # its frame as the page's Python makes it, whole
                        on_frame(int(self.world.tick), python_frame(self), self.frame_events)
                        self.frame_events = []
                        self.frames_restart = True  # the crate's next frame whole too
        return lived


def rust_sim(world: World, threads: int = 0, parts: tuple[str, ...] | None = None,
             instincts: list[bytes] | None = None, crate_newborns: bool = True) -> RustSim:
    """A world on the Rust engine. ``crate_newborns``: newborns' minds made in the crate
    (``crate::born``) where the starting brains allow, else in Python (the same minds; the crate's
    maker is held to the Python's by its gate)."""
    host = Host(world.rules.width, world.rules.height, world.seed, parts, instincts, brains="core", threads=threads)
    return RustSim(world, host, instincts=instincts, crate_newborns=crate_newborns)


def load_rust(path: str | Path, threads: int = 0) -> RustSim:
    """A population file opened on the Rust engine: the world, and every mind adopted by the
    crate."""
    world, saved, meta = read_checkpoint(path)
    parts = None if meta.get("parts") is None else tuple(meta["parts"])
    sim = rust_sim(world, threads, parts, meta["instinct_bytes"])
    sim.minds.load(saved, meta.get("core_bytes"))
    return sim


def python_frame(sim: Any, modes: dict[int, str] | None = None) -> dict[str, Any]:
    """The page's frame of ``sim``'s world as the Python makes it (``WorldHost.snapshot``), with
    each animal's mode at its last decision (``modes``)."""
    from .page import WorldHost, plain

    host = WorldHost.__new__(WorldHost)
    host.sim = sim
    return plain(WorldHost.snapshot(host, modes or {}))
