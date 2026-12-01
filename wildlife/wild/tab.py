"""The page's Python beside the tab's WebAssembly engine (``web/engine-rs.js``): it makes a world
and its founders' minds, makes each newborn's mind, opens and writes population files, carries
out a hand's edit and reads one mind for the panel. Every moment of the world and of the minds
runs in the crate (``core/``, built to WebAssembly, ``core/src/tab.rs``); nothing here runs in
the moment loop.

``Maker`` holds a ``Host`` of every living animal's mind as Python objects, as ``wild.core.decide``
holds them beside the minds in the crate: a mind lives its moments in the crate, and its state
comes back onto its Python object where Python reads it (a newborn's parents, a save, the panel).
What crosses is bytes: the world as ``wild.core.world_named`` names it, a mind as
``wild.core.animal_state`` names it, both packed by ``cadence.core.pack``.
"""

from __future__ import annotations

import contextlib
import copy
import io
import json
import traceback
from collections.abc import Iterator
from typing import Any

import numpy as np

from . import core as WC
from . import genes as G
from .sim import Host, hold_warning, read_checkpoint, shown, write_population
from .world import ACTIONS, HAND, KINDS, MINDS, Rules, World


from .cores import line_state, pull  # noqa: E402,F401  (here before wild/cores.py)


def opening(world: World, warning: str | None) -> dict[str, Any]:
    """What the page reads of a world when it opens (``WorldHost.do_open`` without the minds
    and the frame)."""
    r = world.rules
    return {
        "rules": r.to_dict(), "warning": warning, "actions": list(ACTIONS),
        "kinds": list(KINDS), "mind_names": list(MINDS),
        "genes": [{"name": g.name, "low": g.low, "high": g.high, "start": g.start,
                   "buys": g.buys, "costs": g.costs} for g in G.GENES],
        "edits": world.edits[-50:], "hand": HAND,
        "ground": {
            "width": r.width, "height": r.height, "grass": world.grass.astype(int).tolist(),
            "rocks": np.stack([world.rock_x, world.rock_y, world.rock_r], axis=1).tolist(),
            "plants": np.stack([world.plant_x, world.plant_y, world.plant_kind], axis=1).tolist(),
            "plant_hues": list(r.plant_hues), "garden": world.garden},
    }


def lines_named(instincts: list[bytes], parts: Any, rules: Rules) -> dict[str, Any]:
    """The lines and the world's side of a birth as ``wild_tab_lines`` takes them."""
    from .brain import PARTS

    out: dict[str, Any] = {}
    for k, data in enumerate(instincts):
        out.update({f"line.{k}.{name}": v for name, v in line_state(data).items()})
    out["voice"] = np.bool_("calls" in (PARTS if parts is None else tuple(parts)))
    out["inheritance"] = np.bool_(bool(rules.inheritance))
    out["by_species"] = np.bool_(int(rules.hunters) > 0)
    return out


class Maker:
    """The minds of a world's animals as Python objects, and the world's record.

    A line's starting brain is loaded once and copied for each mind made from it: a copy of the
    loaded brain gives a mind the same bytes (``wild.core.animal_state``) as a brain loaded anew
    (``core/check/tab_check.py`` holds the minds so made to those of ``Host``), in a fifth of the
    time."""

    def __init__(self) -> None:
        self.host: Host | None = None
        self.record: dict[str, Any] = {}
        self.instincts: list[bytes] = []
        self.parts: Any = None
        self.inheritance = True
        self.hunters = 0
        self.loaded: dict[int, Any] = {}

    @contextlib.contextmanager
    def copies(self) -> Iterator[None]:
        """While it holds, a mind made from a line's starting brain (one of ``self.host.instincts``,
        the same bytes object) takes a copy of that brain loaded once."""
        from . import brain as B

        original = B.load_brain
        lines = self.host.instincts if self.host is not None else []

        def load(data: bytes) -> Any:
            for k, line in enumerate(lines):
                if data is line:
                    if k not in self.loaded:
                        self.loaded[k] = original(data)
                    return copy.deepcopy(self.loaded[k])
            return original(data)

        B.load_brain = load
        try:
            yield
        finally:
            B.load_brain = original

    def _record(self, world: World) -> bytes:
        state = world.state()
        self.record = json.loads(bytes(np.asarray(state["record"], dtype=np.uint8)).decode())
        return _pack(WC.world_named(state))

    def open(self, p: dict[str, Any], instincts: list[bytes] | None = None) -> dict[str, Any]:
        """A new world (``seed``, ``rules``, ``minds`` the kinds of its founders) with its founders'
        minds made from the ``instincts`` (the lines' starting brains), or the world of a
        population file (``checkpoint``, its bytes) with its minds loaded. Gives the world
        (``world``, packed), each living mind's whole state by uid (``minds``, packed), what the
        page reads (``page``) and ``meta``."""
        if p.get("checkpoint") is not None:
            world, saved, meta = read_checkpoint(io.BytesIO(bytes(p["checkpoint"])))
            self.instincts = list(meta.pop("instinct_bytes"))
            self.parts = meta.get("parts")
        else:
            given = dict(p.get("rules") or {})
            rules = Rules(**{k: tuple(v) if isinstance(v, list) else v for k, v in given.items()})
            self.instincts = list(instincts or [])
            self.parts = None
            kinds = p.get("minds")
            world = World(rules, seed=int(p.get("seed", 1)), minds=None if kinds is None else np.array(kinds))
            saved, meta = {}, {"seed": world.seed}
        r = world.rules
        self.inheritance, self.hunters = bool(r.inheritance), int(r.hunters)
        self.host = Host(r.width, r.height, world.seed, None if self.parts is None else tuple(self.parts),
                         self.instincts)
        self.loaded = {}
        if saved:
            self.host.load(saved)
        elif p.get("make_minds", True):  # the founders, as their first moment would make them (no parents)
            from .sim import newcomer

            with self.copies():
                for slot in np.flatnonzero(world.alive):
                    r_ = newcomer(world, int(slot))
                    r_["uid"] = int(world.uid[slot])
                    self.host._born(r_)
        living = [int(u) for u in world.uid[world.alive]]
        minds = {uid: _pack(WC.animal_state(self.host.minds[uid])) for uid in living if uid in self.host.minds}
        from .page import plain

        return {"world": self._record(world), "minds": minds, "meta": shown(meta), "seed": int(world.seed),  # no bytes: JSON
                "lines": self.lines() if saved and self.instincts else None,
                "counts": json.dumps(plain(world.counts)),
                "page": opening(world, hold_warning(world.rules, self.instincts))}

    def attach(self, record: str, instincts: list[bytes] | None, parts: Any = None) -> None:
        """The minds' Python beside a world the crate made (its record, ``World.state``'s), whose
        minds the crate made from ``instincts``: a mind's Python object is made where one is read
        (``mirror``). With ``instincts`` None the minds held stay and the record alone is taken
        (a world this Python opened, edited in the crate since)."""
        rec = json.loads(record)
        if instincts is None and self.host is not None:
            self.record = rec
            return
        known = set(Rules.__dataclass_fields__)
        given = {k: tuple(v) if isinstance(v, list) else v for k, v in rec["rules"].items() if k in known}
        rules = Rules(**given)
        self.record = rec
        self.instincts, self.parts = list(instincts), parts
        self.inheritance, self.hunters = bool(rules.inheritance), int(rules.hunters)
        self.host = Host(rules.width, rules.height, int(rec["seed"]), None if parts is None else tuple(parts),
                         self.instincts)
        self.loaded = {}

    def lines(self) -> bytes:
        """The world's lines (its starting brains) and the world's side of a birth, packed, for
        the crate to make newborns' minds (``wild_tab_lines``)."""
        assert self.host is not None
        world_rules = Rules(inheritance=self.inheritance, hunters=self.hunters)
        return _pack(lines_named(self.instincts, self.parts, world_rules))

    def request(self, r: dict[str, Any]) -> dict[str, Any]:
        """A newborn's request (``wild.sim.newcomer``) from the arrays the tab gives of it."""
        genome = np.asarray(r["genome"], dtype=np.float64).reshape(-1)
        out = {"uid": int(r["uid"]), "genome": genome.copy(), "kind": int(r["kind"]),
               "parent": int(r["parent"]), "parent2": int(r["parent2"]), "family": int(r["family"]),
               "clone": bool(r["clone"]), "inherit": self.inheritance,
               "share": float(G.value(genome, "inherit")), "species": int(r["species"]),
               # v2: the share its inherited synapses move by (0 where rules.brain_mutation is off)
               "brain_mutation": float(np.asarray(r.get("brain_mutation", 0.0)).reshape(-1)[0])}
        if self.hunters > 0:
            out["line"] = int(r["species"])
        return out

    def mirror(self, info: dict[str, Any]) -> Any:
        """The Python object of a mind made elsewhere (the crate made it from its line), as
        ``Host._born`` makes a mind of its genes before it inherits: its state is pulled onto it
        before it is read."""
        host = self.host
        assert host is not None
        req = self.request(info)
        with self.copies():
            mind = host._brain.Mind(req["genome"], host.width, host.height, kind=req["kind"], uid=req["uid"],
                                    seed=host.seed, parts=host.parts,
                                    instinct=host.instinct(req["genome"], req.get("line")), family=req["family"])
        host.minds[req["uid"]] = mind
        return mind

    def born(self, r: dict[str, Any], parents: dict[int, bytes],
             infos: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        """A newborn's mind (``wild.core.decide``'s birth): its parents' states (``parents``, by
        uid, as the moments before it left them) onto their Python objects (made from ``infos``,
        what each brings, for a parent whose mind the crate made), then ``Host._born``. Gives its
        whole state (``state``, packed; None where it could not be made) and the error told of
        it (``error``)."""
        host = self.host
        assert host is not None
        req = self.request(r)
        uid = req["uid"]
        error = None
        known = {int(i["uid"]): i for i in infos or []}
        try:
            mind = host.minds.get(uid)
            if mind is None:
                for p, data in parents.items():
                    parent = host.minds.get(int(p))
                    if parent is None and int(p) in known:
                        parent = self.mirror(known[int(p)])
                    if parent is not None:
                        pull(parent, _unpack(data))
                with self.copies():
                    mind, error = host._born(req)
            return {"state": _pack(WC.animal_state(mind)), "error": error}
        except Exception as failure:  # noqa: BLE001 (any error of one mind)
            host.minds.pop(uid, None)
            return {"state": None,
                    "error": f"{type(failure).__name__}: {failure}\n{traceback.format_exc(limit=6)}"}

    def drop(self, uids: list[int]) -> None:
        assert self.host is not None
        self.host.drop(uids)

    def read(self, uid: int, state: bytes, info: dict[str, Any] | None = None) -> dict[str, Any] | None:
        """One mind's readings for the panel (``wild.inspect.read``), from its whole state (and
        ``info``, what it brings, for a mind the crate made)."""
        assert self.host is not None
        mind = self.host.minds.get(int(uid))
        if mind is None and info is not None:
            mind = self.mirror(info)
        if mind is None:
            return None
        pull(mind, _unpack(state))
        return self.host.read(int(uid))

    def world(self, data: bytes) -> World:
        """The tab's world (packed, ``World::write``) as a Python ``World``, with the record."""
        return World.from_state(WC.world_state(_unpack(data), self.record))

    def export(self, data: bytes, minds: dict[int, bytes], note: dict[str, Any],
               infos: list[dict[str, Any]] | None = None) -> bytes:
        """The population file of the tab's world and minds (``write_population``); ``infos``
        what each mind the crate made brings."""
        host = self.host
        assert host is not None
        world = self.world(data)
        known = {int(i["uid"]): i for i in infos or []}
        for uid, state in minds.items():
            mind = host.minds.get(int(uid))
            if mind is None and int(uid) in known:
                mind = self.mirror(known[int(uid)])
            if mind is not None:
                pull(mind, _unpack(state))
        living = [int(u) for u in world.uid[world.alive]]
        # the tab's minds live in the crate: each one's core entry alone, no checkpoint
        return write_population(world, host.save(living), self.instincts, self.parts, note, checkpoints=False)

    def edit(self, data: bytes, change: dict[str, Any]) -> dict[str, Any]:
        """A hand's edit (``World.edit``) of the tab's world: the world after it (packed), what
        the edit did, the latest edits and the events it logged."""
        world = self.world(data)
        args = {k: v for k, v in change.items() if k != "what"}
        done = world.edit(change["what"], **args)
        events = world.take_events()
        return {"world": self._record(world), "edit": done, "edits": world.edits[-50:], "events": events,
                "all_edits": world.edits}


def _pack(named: dict[str, Any]) -> bytes:
    from cadence.core import pack

    return pack(named)


def _unpack(data: bytes) -> dict[str, np.ndarray]:
    from cadence.core import unpack

    return unpack(bytes(data))
