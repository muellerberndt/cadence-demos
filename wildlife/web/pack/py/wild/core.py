"""Wild's side of an animal's moment in the native core (``core/``, a Rust crate on the cadence
repo's ``kernels/core``): a mind's own state, a request and a reply as named arrays.

``state_of(mind)`` gives what ``Mind.moment`` reads and writes between moments beside its brain
and its kept words (the counts, the generator, the call it utters, the thing it attends, the
genes a moment reads, its ear for syllables and the columns of its brain's senses);
``restore(mind, state)`` puts it back, so a mind restored from its own state gives the same
bytes again. ``request_of(r)`` names one animal's request (``wild.sim.requests``) as the core
reads it. ``Library`` loads the crate's shared library (``WILD_CORE`` names it; by default the
one ``cargo build --release`` makes in ``core/``).

``Minds`` holds minds in the crate: a mind made in Python (born, inherited, loaded) crosses once
(``adopt``), lives its moments there with the others due (``decide``, threads across animals),
and its state comes back onto its Python object where Python reads it (``pull``: a save, a
panel, a parent at a birth). ``decide(host, minds, batch)`` is ``Host.decide`` with the minds
in the crate: births in Python in the batch's order, each after the moments before it, and an
error of one mind that animal's alone, as ``Host.decide`` gives it.
"""

from __future__ import annotations

import contextlib
import ctypes
import os
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np

GENES = ("recall", "want", "mimic", "urge", "invent")  # the genes a moment reads
MODES = ("routine", "aroused", "random", "frozen", "refused", "error")
SAID_FROM = ("", "records", "kept")
SAID = ("said", "heard", "babble")  # where the brain's records found what it says


def _generator(rng: np.random.Generator) -> dict[str, Any]:
    held = rng.bit_generator.state
    if held["bit_generator"] != "PCG64":
        raise ValueError("the core draws as PCG64 draws")
    s, inc = int(held["state"]["state"]), int(held["state"]["inc"])
    mask = (1 << 64) - 1
    return {"state": np.array([s >> 64, s & mask], dtype=np.uint64),
            "inc": np.array([inc >> 64, inc & mask], dtype=np.uint64),
            "has_uint32": np.int64(held["has_uint32"]), "uinteger": np.int64(held["uinteger"])}


def senses_of(brain: Any) -> dict[str, Any]:
    """The columns of each sense a brain declares (``brain.senses``), as ``senses.<name>`` or
    ``senses.<name>.<field>``: the first column and the one past the last."""
    out: dict[str, Any] = {"inputs": np.int64(0 if brain is None else brain.inputs)}
    for name, columns in ({} if brain is None else brain.senses).items():
        if isinstance(columns, dict):
            for field, part in columns.items():
                out[f"senses.{name}.{field}"] = np.array([part.start, part.stop], dtype=np.int64)
        else:
            out[f"senses.{name}"] = np.array([columns.start, columns.stop], dtype=np.int64)
    return out


def state_of(mind: Any) -> dict[str, Any]:
    """A mind's own state as named arrays (its brain and its kept words cross as their parts)."""
    last = mind.last or {}
    senses = senses_of(mind.brain)
    from .world import ACTIONS, CALL

    out: dict[str, Any] = {
        "kind": np.int64(mind.kind), "uid": np.int64(mind.uid),
        "actions": np.int64(len(ACTIONS)), "call": np.int64(CALL),
        "genes": np.array([float(mind.genes[g]) for g in GENES], dtype=np.float64),
        **{f"rng.{k}": v for k, v in _generator(mind.rng).items()},
        "speaker.table": np.ascontiguousarray(mind.speaker.table, dtype=np.float64),
        "inputs": senses.pop("inputs"), **senses,
        "voice": np.bool_(mind.voice is not None),
        "attended": (np.zeros(0) if mind.attended is None
                     else np.asarray(mind.attended, dtype=np.float64).copy()),
        "moments": np.int64(mind.moments), "lessons": np.int64(mind.lessons),
        "refusals": np.int64(mind.refusals), "watched": np.int64(getattr(mind, "watched", 0)),
        "owed": np.float64(mind.owed),
        "boredom": np.float64(mind.boredom), "need": np.float64(mind.need),
        "saying": np.array(mind.saying, dtype=np.int64),
        "said_for": np.int64(mind.said_for), "said_from": np.int64(SAID_FROM.index(mind.said_from)),
        "calls": np.int64(mind.calls),
        "last.mode": np.int64(MODES.index(last["mode"]) if last else -1),
        "last.surprise": np.float64(last.get("surprise", 0.0)),
        "last.boredom": np.float64(last.get("boredom", 0.0)),
        "last.thing": np.int64(-1 if last.get("thing") is None else last["thing"]),
    }
    return out


def restore(mind: Any, state: Mapping[str, Any]) -> None:
    """Put a mind's own state back (``state_of``'s arrays)."""
    s = {k: np.asarray(v) for k, v in state.items()}
    state_hi, state_lo = (int(v) for v in s["rng.state"])
    inc_hi, inc_lo = (int(v) for v in s["rng.inc"])
    mind.rng.bit_generator.state = {
        "bit_generator": "PCG64",
        "state": {"state": (state_hi << 64) | state_lo, "inc": (inc_hi << 64) | inc_lo},
        "has_uint32": int(s["rng.has_uint32"]), "uinteger": int(s["rng.uinteger"])}
    attended = s["attended"]
    mind.attended = attended.astype(np.float64).copy() if attended.size else None
    mind.moments, mind.lessons = int(s["moments"]), int(s["lessons"])
    mind.refusals = int(s["refusals"])
    mind.watched = int(s["watched"]) if "watched" in s else 0
    mind.owed, mind.boredom = float(s["owed"]), float(s["boredom"])
    mind.need = float(s["need"])
    mind.saying = [int(v) for v in s["saying"]]
    mind.said_for, mind.said_from = int(s["said_for"]), SAID_FROM[int(s["said_from"])]
    mind.calls = int(s["calls"])
    mode = int(s["last.mode"])
    mind.last = {} if mode < 0 else {
        "mode": MODES[mode], "surprise": float(s["last.surprise"]),
        "boredom": float(s["last.boredom"]),
        "attended": None if mind.attended is None else mind.attended.tolist(),
        "thing": None if int(s["last.thing"]) < 0 else int(s["last.thing"])}


def request_of(r: Mapping[str, Any]) -> dict[str, Any]:
    """One animal's request (``wild.sim.requests``) as named arrays."""
    f = lambda name, width=None: (np.asarray(r[name], dtype=np.float64).reshape(-1)
                                  if width is None else
                                  np.asarray(r[name], dtype=np.float64).reshape(-1, width))
    return {"uid": np.int64(r["uid"]), "near": f("near"), "colour": f("colour", 3),
            "ears": f("ears"), "heard": f("heard"), "body": f("body"),
            "reward": np.float64(r["reward"]), "pose": f("pose"), "rays": f("rays", 3),
            "seen": _seen(r["seen"]), "sounds": f("sounds", 2),
            "holding": (np.asarray(r["holding"], dtype=np.float64).reshape(-1)
                        if "holding" in r else np.zeros(4)),
            "observed": np.int64(r.get("observed", -1)),
            "observed_weight": np.float64(r.get("observed_weight", 0.0)),
            **taught_of(r)}


def taught_of(r: Mapping[str, Any]) -> dict[str, Any]:
    """A request's taught word and lessons (the scenarios taught_words, born_calls) as the crate
    reads them (``crate::senses::Request::taught_*``): none where the request carries none."""
    t = r.get("taught") or {}
    if not t:
        return {}
    hear = t.get("hear_action")
    return {"taught_say": np.asarray(t.get("say", []), dtype=np.float64).reshape(-1),
            "taught_strength": np.float64(t.get("strength", 0.0)),
            "taught_lesson": np.float64(1.0 if t.get("lesson", True) else 0.0),
            "taught_hear": np.float64(-1 if hear is None else int(hear)),
            "taught_listen": np.float64(t.get("listen", 0.0))}


def _seen(seen: Any) -> np.ndarray:
    """The seen rows at their width: 4 (kind, x, y, hue), or 8 with the world's rule
    seen_looks (an animal's look after them)."""
    from .brain import seen_rows

    return seen_rows(seen)


def _default_library() -> Path:
    root = Path(__file__).resolve().parents[1] / "core" / "target" / "release"
    name = {"darwin": "libwild_core.dylib", "win32": "wild_core.dll"}.get(
        sys.platform, "libwild_core.so")
    return root / name


# Whether a brain in the core takes the moment's lesson (Brain::live_with_lesson: the watching
# lesson of v2's rule watching); with False a world with watching keeps its minds in Python
# (``brains_for``).
TEACHES = True


def brains_for(brains: str, rules: Any) -> tuple[str, str]:
    """The brains a world of ``rules`` runs on, asked ``brains``: Python's where the world's
    young take lessons from watching and the core holds no lesson; with the reason."""
    if brains == "core" and getattr(rules, "watching", False) and not TEACHES:
        return "python", "Python brains: the core holds no Brain.lesson for watching's lessons"
    return brains, ""


_READY: tuple[bool, str] | None = None


def ready() -> tuple[bool, str]:
    """Whether minds can live in the crate here: the library holds ``cadence.core`` and the
    crate's shared library is built and loads (``tools/setup_core.sh`` makes both); with the
    reason where not. Asked once a process."""
    global _READY
    if _READY is None:
        try:
            import cadence.core  # noqa: F401
        except ImportError:
            _READY = (False, "the cadence library here has no cadence.core (tools/setup_core.sh)")
            return _READY
        path = Path(os.environ.get("WILD_CORE") or _default_library())
        if not path.exists():
            _READY = (False, f"the crate is not built ({path.name}: tools/setup_core.sh)")
            return _READY
        try:
            Library(path)
        except (OSError, AttributeError) as error:
            _READY = (False, f"the crate does not load: {error}")
            return _READY
        _READY = (True, str(path))
    return _READY


class Library:
    """The crate's shared library, loaded once."""

    def __init__(self, path: str | os.PathLike[str] | None = None) -> None:
        path = path or os.environ.get("WILD_CORE") or _default_library()
        lib: Any = ctypes.CDLL(str(path))
        lib.wild_version.restype = ctypes.c_uint32
        lib.core_release.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
        out = [ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(ctypes.c_size_t)]
        names = ["wild_replay", "wild_roundtrip"]
        names += [n for n in ("wild_world_step", "wild_world_phase", "wild_world_probe", "wild_world_ear",
                              "wild_world_decide", "wild_world_frame", "wild_world_sense") if hasattr(lib, n)]
        for name in names:
            call = getattr(lib, name)
            call.restype = ctypes.c_int32
            call.argtypes = [ctypes.c_char_p, ctypes.c_size_t, *out]
        lib.wild_herd_new.restype = ctypes.c_int64
        lib.wild_herd_new.argtypes = [ctypes.c_size_t, ctypes.c_int64, ctypes.c_int64]
        lib.wild_herd_free.argtypes = [ctypes.c_int64]
        lib.wild_herd_drop.argtypes = [ctypes.c_int64, ctypes.c_int64]
        lib.wild_herd_adopt.restype = ctypes.c_int32
        lib.wild_herd_adopt.argtypes = [ctypes.c_int64, ctypes.c_char_p, ctypes.c_size_t]
        lib.wild_herd_export.restype = ctypes.c_int32
        lib.wild_herd_export.argtypes = [ctypes.c_int64, ctypes.c_int64, *out]
        lib.wild_herd_decide.restype = ctypes.c_int32
        lib.wild_herd_decide.argtypes = [ctypes.c_int64, ctypes.c_char_p, ctypes.c_size_t, *out]
        if hasattr(lib, "wild_world_run"):  # the whole world in the crate with a herd's minds
            lib.wild_world_run.restype = ctypes.c_int32
            lib.wild_world_run.argtypes = [ctypes.c_int64, ctypes.c_char_p, ctypes.c_size_t, *out]
        if hasattr(lib, "wild_world_lines"):  # the lines' starting brains, for a run's newborns
            lib.wild_world_lines.restype = ctypes.c_int32
            lib.wild_world_lines.argtypes = [ctypes.c_int64, ctypes.c_char_p, ctypes.c_size_t]
        if hasattr(lib, "wild_herd_born_many"):  # newborns' minds made in the crate, side by side
            lib.wild_herd_born_many.restype = ctypes.c_int32
            lib.wild_herd_born_many.argtypes = [ctypes.c_int64, ctypes.c_char_p, ctypes.c_size_t, *out]
        self.lib = lib
        self.version = int(lib.wild_version())

    def _taken(self, call: Any, *args: Any) -> bytes:
        at, length = ctypes.c_void_p(), ctypes.c_size_t()
        code = int(call(*args, ctypes.byref(at), ctypes.byref(length)))
        if code < 0:
            raise RuntimeError(f"wild core: the call refused ({code})")
        try:
            return ctypes.string_at(at, length.value) if length.value else b""
        finally:
            self.lib.core_release(at, length)

    def replay(self, named: Mapping[str, Any]) -> dict[str, np.ndarray]:
        """One recorded moment replayed in the crate (``core/check/replay.py``)."""
        from cadence.core import pack, unpack

        data = pack(named)
        return unpack(self._taken(self.lib.wild_replay, data, len(data)))

    def world(self, call: str, named: Mapping[str, Any]) -> dict[str, np.ndarray]:
        """One of the world's calls (``step``, ``phase``, ``probe``, ``sense``) on named arrays; a call the
        crate answers with an error raises it with the crate's own words."""
        from cadence.core import pack, unpack

        data = pack(named)
        fn = getattr(self.lib, f"wild_world_{call}")
        at, length = ctypes.c_void_p(), ctypes.c_size_t()
        code = int(fn(data, len(data), ctypes.byref(at), ctypes.byref(length)))
        try:
            got = ctypes.string_at(at, length.value) if length.value else b""
        finally:
            self.lib.core_release(at, length)
        if code == -3:
            raise RuntimeError(f"wild core: {text_of(unpack(got)['error'])}")
        if code < 0:
            raise RuntimeError(f"wild core: the call refused ({code})")
        return unpack(got)

    def roundtrip(self, state: Mapping[str, Any]) -> dict[str, np.ndarray]:
        """A mind's own state read into the crate and written back."""
        from cadence.core import pack, unpack

        data = pack(state)
        return unpack(self._taken(self.lib.wild_roundtrip, data, len(data)))


# -- minds held in the crate ------------------------------------------------------------------

FIELDS = ("near", "colour", "ears", "heard", "body", "pose", "rays", "seen", "sounds", "holding",
          "reward")  # a request's fields, each one run of all the animals' values


def batch_of(batch: list[Mapping[str, Any]]) -> dict[str, Any]:
    """Requests as the crate reads a batch: ``uid``, and each field as one run with where each
    animal's values begin (``<field>.at``)."""
    rows = [request_of(r) for r in batch]
    out: dict[str, Any] = {"uid": np.array([int(r["uid"]) for r in batch], dtype=np.int64)}
    for field in FIELDS:
        parts = [np.asarray(row[field], dtype=np.float64).reshape(-1) for row in rows]
        out[field] = np.concatenate(parts) if parts else np.zeros(0)
        out[f"{field}.at"] = np.concatenate([[0], np.cumsum([len(x) for x in parts])]).astype(np.int64)
    # one number an animal each (crate::herd::MORE)
    out["seen_width"] = np.array([row["seen"].shape[1] for row in rows], dtype=np.float64)
    out["observed"] = np.array([row["observed"] for row in rows], dtype=np.float64)
    out["observed_weight"] = np.array([row["observed_weight"] for row in rows], dtype=np.float64)
    if any("taught_say" in row for row in rows):  # a word and its lessons (crate::herd::TAUGHT)
        none = {"taught_say": np.zeros(0), "taught_strength": 0.0, "taught_lesson": 1.0, "taught_hear": -1.0,
                "taught_listen": 0.0}
        rows = [{**none, **row} for row in rows]
        for field in ("taught_strength", "taught_lesson", "taught_hear", "taught_listen"):
            out[field] = np.array([float(row[field]) for row in rows], dtype=np.float64)
        parts = [np.asarray(row["taught_say"], dtype=np.float64).reshape(-1) for row in rows]
        out["taught_say"] = np.concatenate(parts) if parts else np.zeros(0)
        out["taught_say.at"] = np.concatenate([[0], np.cumsum([len(x) for x in parts])]).astype(np.int64)
    return out


def replies_of(named: Mapping[str, np.ndarray]) -> list[dict[str, Any]]:
    """The crate's replies as ``Mind.moment`` gives them, with ``uid``; an error's reply is
    ``Host.decide``'s (a random action of the animal's own draw, ``error`` its text)."""
    out: list[dict[str, Any]] = []
    call_at, text_at = named["call.at"], named["error.at"]
    for k, uid in enumerate(named["uid"]):
        if named["error"][k]:
            text = bytes(int(b) for b in named["error.text"][text_at[k]:text_at[k + 1]])
            out.append({"action": int(named["action"][k]), "call": None, "lessons": 0,
                        "records": 0, "mode": "error", "error": text.decode("utf-8", "replace"),
                        "uid": int(uid)})
            continue
        call = [int(v) for v in named["call"][call_at[k]:call_at[k + 1]]]
        out.append({"action": int(named["action"][k]),
                    "call": call if named["has_call"][k] else None,
                    "lessons": int(named["lessons"][k]), "records": int(named["records"][k]),
                    "mode": MODES[int(named["mode"][k])],
                    "uid": int(uid)})
    return out


def _brain_part() -> Any:
    from cadence.core.parts import brain

    return brain


def _store_state(store: Any) -> dict[str, Any]:
    """The store of kept words as the core holds it (its part ``longterm`` where the core holds
    one, else the store's own arrays)."""
    from cadence.core.parts import NAMES, part

    if "longterm" in NAMES:
        return dict(part("longterm").state_of(store))
    return {k: np.asarray(v) for k, v in store.arrays().items()}


def _store_restore(store: Any, state: Mapping[str, Any]) -> None:
    from cadence.core.parts import NAMES, part

    if "longterm" in NAMES:
        part("longterm").restore(store, dict(state))
    else:
        store.restore({k: np.asarray(v) for k, v in state.items()})


def animal_state(mind: Any) -> dict[str, Any]:
    """A mind's whole state as the crate holds an animal: ``mind.*``, ``brain`` with
    ``brain.*`` where it holds a brain, and ``voice.*``."""
    out = {f"mind.{k}": v for k, v in state_of(mind).items()}
    if mind.brain is not None:
        out["brain"] = np.bool_(True)
        out.update({f"brain.{k}": v for k, v in _brain_part().state_of(mind.brain).items()})
    if mind.voice is not None:
        out.update({f"voice.{k}": v for k, v in _store_state(mind.voice.store).items()})
    return out


def _under(named: Mapping[str, Any], prefix: str) -> dict[str, Any]:
    lead = prefix + "."
    return {k[len(lead):]: v for k, v in named.items() if k.startswith(lead)}


_LINES: dict[str, bytes] = {}  # the lines as the crate takes them (``Minds.set_lines``), by their brains


class Minds:
    """Minds held in the crate, living their moments on ``threads`` threads (0: every core), of
    a world of ``seed`` (an animal whose moment errs draws its action as ``Host.decide`` draws
    it, from the seed and its uid)."""

    def __init__(self, threads: int = 0, seed: int = 0, library: Library | None = None) -> None:
        self.library = library or Library()
        from .world import ACTIONS

        self.herd = int(self.library.lib.wild_herd_new(int(threads), int(seed), len(ACTIONS)))
        if self.herd < 0:
            raise RuntimeError("wild core: no herd")
        self.held: set[int] = set()
        self.lines = False  # whether the crate makes newborns' minds here (``set_lines``)

    def set_lines(self, instincts: list[bytes], parts: Any, rules: Any, seed: int) -> bool:
        """The lines' starting brains and the world's side of a birth, so the crate makes each
        newborn's mind (``born``) as a run in the crate makes it, in place of Python: a birth
        costs a millisecond in place of a tenth of a second. Whether the crate took them."""
        from cadence.core import pack

        from .tab import lines_named

        lib = self.library.lib
        if not instincts or not hasattr(lib, "wild_herd_born_many") or not hasattr(lib, "wild_world_lines"):
            return False
        import hashlib

        key = hashlib.sha256(b"".join(hashlib.sha256(bytes(d)).digest() for d in instincts)
                             + repr((parts, bool(rules.inheritance), int(rules.hunters) > 0, int(seed))).encode()).hexdigest()
        data = _LINES.get(key)
        if data is None:  # each line's brain loaded once a process (seconds), not at every opening
            named = lines_named(list(instincts), parts, rules)
            named["seed"] = np.int64(seed)
            data = _LINES[key] = pack(named)
            while len(_LINES) > 8:
                _LINES.pop(next(iter(_LINES)))
        self.lines = int(lib.wild_world_lines(self.herd, data, len(data))) == 0
        return self.lines

    def make(self, newcomers: list[Mapping[str, Any]]) -> list[int]:
        """The minds of ``newcomers`` (``wild.sim.newcomer`` with ``uid``: a world's founders when
        it opens) made in the crate before their first moment: the uids made."""
        fresh = [r for r in newcomers if int(r["uid"]) not in self.held]
        return [int(r["uid"]) for r, (made, _) in zip(fresh, self.born(fresh), strict=True) if made]

    def born(self, births: list[Mapping[str, Any]]) -> list[tuple[bool, str | None]]:
        """Newborns' minds made in the crate from their requests (``wild.sim.newcomer`` with
        ``uid``) on the herd's threads side by side, each parent as the crate holds it now: one
        (made, the error it inherited with) a birth. Not made where the crate makes no such mind
        (a clone, no line) or holds no lines: the caller makes it."""
        from cadence.core import pack, unpack

        if not self.lines or not births:
            return [(False, None)] * len(births)
        named: dict[str, Any] = {"n": np.int64(len(births))}
        for k, r in enumerate(births):
            named.update({f"b.{k}.uid": np.int64(r["uid"]), f"b.{k}.genome": np.asarray(r["genome"], dtype=np.float64),
                          f"b.{k}.kind": np.int64(r["kind"]), f"b.{k}.parent": np.int64(r.get("parent", -1)),
                          f"b.{k}.parent2": np.int64(r.get("parent2", -1)),
                          f"b.{k}.clone": np.array([bool(r.get("clone"))]),
                          f"b.{k}.species": np.int64(r.get("species", 0)),
                          f"b.{k}.brain_mutation": np.array([float(r.get("brain_mutation", 0.0))])})
        data = pack(named)
        got = unpack(self.library._taken(self.library.lib.wild_herd_born_many, self.herd, data, len(data)))
        out: list[tuple[bool, str | None]] = []
        for k, (r, code) in enumerate(zip(births, np.asarray(got["made"]).reshape(-1), strict=True)):
            error = text_of(got[f"error.{k}"]) if f"error.{k}" in got else None
            if code == 1:  # else not made (a clone, no line, or the crate's error): Python makes it
                self.held.add(int(r["uid"]))
            out.append((bool(code == 1), error if code == 1 else None))
        return out

    def adopt(self, mind: Any) -> None:
        """A mind made in Python into the crate (in place of one of its uid)."""
        from cadence.core import pack

        data = pack(animal_state(mind))
        code = int(self.library.lib.wild_herd_adopt(self.herd, data, len(data)))
        if code < 0:
            raise RuntimeError(f"wild core: the mind {mind.uid} refused ({code})")
        self.held.add(int(mind.uid))

    def adopt_bytes(self, data: bytes, uid: int | None = None) -> int:
        """A mind into the crate from its whole state as packed named arrays (a file's core entry,
        ``mind/<uid>.core``), as its writer's crate held it: its uid (read from the entry where
        ``uid`` is not given)."""
        data = bytes(data)
        if uid is None:
            from cadence.core import unpack

            uid = int(np.asarray(unpack(data)["mind.uid"]).reshape(-1)[0])
        uid = int(uid)
        code = int(self.library.lib.wild_herd_adopt(self.herd, data, len(data)))
        if code < 0:
            raise RuntimeError(f"wild core: the mind {uid} refused ({code})")
        self.held.add(uid)
        return uid

    def state(self, uid: int) -> dict[str, np.ndarray]:
        """A held mind's whole state (``animal_state``'s arrays)."""
        from cadence.core import unpack

        return unpack(self.state_bytes(uid))

    def state_bytes(self, uid: int) -> bytes:
        """A held mind's whole state as the crate packs it: its core entry as it lives."""
        return self.library._taken(self.library.lib.wild_herd_export, self.herd, int(uid))

    def pull(self, mind: Any) -> None:
        """A held mind's state onto its Python object."""
        state = self.state(mind.uid)
        restore(mind, _under(state, "mind"))
        if mind.brain is not None:
            _brain_part().restore(mind.brain, _under(state, "brain"))
        if mind.voice is not None:
            _store_restore(mind.voice.store, _under(state, "voice"))

    def drop(self, uids: Any) -> None:
        for uid in uids:
            self.library.lib.wild_herd_drop(self.herd, int(uid))
            self.held.discard(int(uid))

    def decide(self, batch: list[Mapping[str, Any]]) -> list[dict[str, Any]]:
        """One moment of each held mind a request names: the replies in the batch's order."""
        from cadence.core import pack, unpack

        if not batch:
            return []
        data = pack(batch_of(batch))
        return replies_of(unpack(self.library._taken(self.library.lib.wild_herd_decide,
                                                     self.herd, data, len(data))))

    def close(self) -> None:
        if self.herd >= 0:
            self.library.lib.wild_herd_free(self.herd)
            self.herd = -1
            self.held.clear()

    def __del__(self) -> None:
        with contextlib.suppress(Exception):  # a library unloaded at exit
            self.close()


def who_of(r: Mapping[str, Any]) -> dict[str, Any]:
    """What a newborn made in the crate brings beside its state (``wild.cores.WHO``), from its
    request, so its Python object can be made when Python reads it (``Host.hold_made``)."""
    return {"who.genome": np.asarray(r["genome"], dtype=np.float64), "who.kind": np.int64(r["kind"]),
            "who.family": np.int64(r.get("family", 0)), "who.line": np.int64(r.get("line", -1))}


def _fallback(host: Any, r: Mapping[str, Any], error: str) -> dict[str, Any]:
    """``Host.decide``'s reply for a mind's error: a random action of that animal's own draw."""
    from .world import ACTIONS

    action = int(np.random.default_rng([host.seed, int(r["uid"])]).integers(len(ACTIONS)))
    return {"action": action, "call": None, "lessons": 0, "records": 0, "mode": "error",
            "error": error}


def decide(host: Any, minds: Minds, batch: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``Host.decide`` with the minds in the crate. A newborn is born in Python (``host._born``,
    its parents pulled first, after the moments before it in the batch) and adopted; every
    moment lives in the crate. Where the crate holds the lines (``Minds.set_lines``, the native
    engine) the batch's newborns are made there first, side by side, each parent as the batch
    began, and Python makes only what the crate does not (a clone)."""
    import traceback

    replies: list[dict[str, Any] | None] = [None] * len(batch)
    errors: dict[int, str] = {}
    pending: list[int] = []

    def flush() -> None:
        for i, reply in zip(pending, minds.decide([batch[i] for i in pending]), strict=True):
            replies[i] = reply
        pending.clear()

    if minds.lines:  # the batch's newborns made in the crate side by side, as the batch begins
        fresh = [i for i, r in enumerate(batch) if int(r["uid"]) not in minds.held and "genome" in r
                 and int(r["uid"]) not in host.minds]
        try:
            for i, (made, born_error) in zip(fresh, minds.born([batch[i] for i in fresh]), strict=True):
                if made:
                    host.hold_made(int(batch[i]["uid"]), who_of(batch[i]))
                    if born_error:
                        errors[i] = born_error
        except Exception as failure:  # noqa: BLE001 (made in Python below, one by one)
            for i in fresh:
                errors.setdefault(i, f"{type(failure).__name__} in the crate's birth: {failure}")
    for i, r in enumerate(batch):
        uid = int(r["uid"])
        if r.get("records2_error"):
            errors[i] = r["records2_error"]
        if uid not in minds.held:
            flush()  # a birth reads its parents as the moments before it left them
            try:
                mind = host.minds.get(uid)
                if mind is None:
                    for key in ("parent", "parent2"):
                        parent = host.mind(int(r.get(key, -1))) if hasattr(host, "mind") else \
                            host.minds.get(int(r.get(key, -1)))
                        if parent is not None and parent.uid in minds.held:
                            minds.pull(parent)
                    mind, born_error = host._born(r)
                    if born_error:
                        errors[i] = born_error
                minds.adopt(mind)
            except Exception as failure:  # noqa: BLE001 (any error of one mind)
                text = f"{type(failure).__name__}: {failure}\n{traceback.format_exc(limit=6)}"
                replies[i] = _fallback(host, r, text)
                continue
        pending.append(i)
    flush()
    out = []
    for i, r in enumerate(batch):
        reply = replies[i]
        assert reply is not None
        if i in errors and "error" not in reply:
            reply["error"] = errors[i]
        reply["uid"] = r["uid"]
        out.append(reply)
    return out


# -- the world's state as the crate takes it (R3: core/src/world) ------------------------------

def text_of(array: np.ndarray) -> str:
    """Text that crosses as an int64 array of its UTF-8 bytes."""
    return bytes(np.asarray(array, dtype=np.int64).astype(np.uint8)).decode()


def text_array(value: str) -> np.ndarray:
    return np.frombuffer(value.encode(), dtype=np.uint8).astype(np.int64)


def world_named(state: Mapping[str, np.ndarray], prefix: str = "") -> dict[str, Any]:
    """``World.state`` as the crate's world reads it (``core/src/world/mod.rs``): each array as
    ``state/<name>``; the record as the rules (``rules/<name>``, ``fixed/<gene>``,
    ``founder_genes/<gene>``, each scenario's keys with its defaults filled in, in the rules'
    order: ``scenario/<k>/<name>/<key>`` for a number, ``scenario_list/<k>/<name>/<key>`` for a
    list, flat), the generator (``rng/...``) and the scalars."""
    import dataclasses
    import json

    from . import scenarios as S
    from .world import Rules

    out: dict[str, Any] = {}
    for name, value in state.items():
        if name != "record":
            out[f"{prefix}state/{name}"] = np.asarray(value)
    record = json.loads(bytes(np.asarray(state["record"], dtype=np.uint8)).decode())
    rules = record["rules"]
    for f in dataclasses.fields(Rules):
        v = rules.get(f.name, f.default if f.default is not dataclasses.MISSING else None)
        if f.name in ("fixed", "founder_genes"):
            for k, x in (v or {}).items():
                out[f"{prefix}{f.name}/{k}"] = np.float64(x)
        elif f.name == "scenarios":
            for k, (name, cfg) in enumerate((v or {}).items()):
                for key, x in S.config(name, cfg).items():  # a number, or a list of numbers (flat)
                    if isinstance(x, (list, tuple)):
                        out[f"{prefix}scenario_list/{k}/{name}/{key}"] = np.asarray(x, dtype=np.float64).reshape(-1)
                    else:
                        out[f"{prefix}scenario/{k}/{name}/{key}"] = np.float64(x)
        elif isinstance(v, bool):
            out[f"{prefix}rules/{f.name}"] = np.bool_(v)
        elif isinstance(v, int):
            out[f"{prefix}rules/{f.name}"] = np.int64(v)
        elif isinstance(v, float):
            out[f"{prefix}rules/{f.name}"] = np.float64(v)
        elif isinstance(v, (list, tuple)):
            out[f"{prefix}rules/{f.name}"] = np.asarray(v, dtype=np.float64)
    g = record["rng"]
    s, inc = int(g["state"]["state"]), int(g["state"]["inc"])
    mask = (1 << 64) - 1
    out[f"{prefix}rng/state"] = np.array([s >> 64, s & mask], dtype=np.uint64)
    out[f"{prefix}rng/inc"] = np.array([inc >> 64, inc & mask], dtype=np.uint64)
    out[f"{prefix}rng/has_uint32"] = np.int64(g["has_uint32"])
    out[f"{prefix}rng/uinteger"] = np.int64(g["uinteger"])
    for name in ("seed", "tick", "next_uid", "lush_until", "dry_until", "season_shift"):
        out[f"{prefix}{name}"] = np.int64(record.get(name, 0) or 0)
    return out


def world_state(named: Mapping[str, np.ndarray], record: Mapping[str, Any], prefix: str = "") -> dict[str, np.ndarray]:
    """The crate's world back as ``World.state``: its arrays in the crate's order, and the
    record ``record`` (the Python's, as the moment began) with what a step changes in it: the
    tick, the next uid, rain and drought, the year's shift and the generator."""
    import copy
    import json

    out = {n[len(prefix) + 6:]: np.asarray(v) for n, v in named.items() if n.startswith(f"{prefix}state/")}
    rec = copy.deepcopy(dict(record))
    for name in ("tick", "next_uid", "lush_until", "dry_until", "season_shift"):
        rec[name] = int(named[f"{prefix}{name}"])
    hi, lo = (int(v) for v in named[f"{prefix}rng/state"])
    ihi, ilo = (int(v) for v in named[f"{prefix}rng/inc"])
    rec["rng"] = {"bit_generator": "PCG64", "state": {"state": (hi << 64) | lo, "inc": (ihi << 64) | ilo},
                  "has_uint32": int(named[f"{prefix}rng/has_uint32"]),
                  "uinteger": int(named[f"{prefix}rng/uinteger"])}
    out["record"] = np.frombuffer(json.dumps(rec).encode(), dtype=np.uint8)
    return out
