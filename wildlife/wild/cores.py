"""A population file's core entries: each mind's whole state as the Rust core holds it
(``mind/<uid>.core``: ``wild.core.animal_state``, packed by ``cadence.core.pack``) and each starting
brain's (``instinct/<i>.core``: its line's state, ``line_state``), beside the library's checkpoints.

An engine with the core's Python (``cadence.core``, the lane the crate builds on) writes them; the
tab's WebAssembly engine opens a file with them with no Python, and writes them alone. A mind's core
entry is the state a reader of its checkpoint gets (``Mind.load``), so a file opens to the same
minds in every engine. A mind with a core entry and no checkpoint (the tab's, and an engine's whose
minds live in the crate) is made from its starting brain with its genes, then its state is put back
onto it (``mind_of``), as the tab's Python makes the object of a mind the crate made.

A mind's core entry in a file is its difference from a starting brain's (``compact``): the arrays
whose bytes equal that starting brain's core entry (``instinct/<i>.core``: the layout, the indices,
whatever it has not learned) are named by their places, the others kept as they are. A reader
rebuilds the whole entry to the byte (``expand``); an entry without a difference (a file written
before) is whole already.
"""

from __future__ import annotations

import struct
from typing import Any

import numpy as np


def available() -> bool:
    """Whether this Python holds the core's (``cadence.core``: the lane the crate builds on)."""
    try:
        import cadence.core  # noqa: F401
        import cadence.core.parts  # noqa: F401
    except ImportError:
        return False
    return True


def pack(named: dict[str, Any]) -> bytes:
    """Named arrays as the core reads them (``cadence.core.pack``'s format), a scalar kept a
    scalar (``cadence.core.pack`` writes one as an array of one), so a mind's state reads back
    as ``wild.core.restore`` takes it."""
    import struct

    kinds = {"f": (1, "<f8"), "i": (2, "<i8"), "b": (3, "bool"), "u": (4, "<u8")}
    parts = [b"CAD1", struct.pack("<I", len(named))]
    for name, value in named.items():
        array = np.asarray(value)
        code, dtype = kinds[array.dtype.kind]
        array = np.asarray(array, dtype=dtype, order="C")
        encoded = name.encode()
        head = struct.pack("<H", len(encoded)) + encoded + struct.pack("<BB", code, array.ndim) + b"".join(
            struct.pack("<Q", d) for d in array.shape)
        data = array.tobytes()
        parts.extend([head, data, b"\0" * ((8 - (len(head) + len(data)) % 8) % 8)])
    return b"".join(parts)


def unpack(data: bytes) -> dict[str, np.ndarray]:
    from cadence.core import unpack as _unpack

    return _unpack(bytes(data))


def records(data: bytes) -> list[tuple[str, bytes]]:
    """Named arrays' records in their order, each as it is packed: its name, type, shape, data
    and padding (a record is the same bytes wherever it stands, its padding its own)."""
    return _records(data)


def _records(data: bytes) -> list[tuple[str, bytes]]:
    """``records``: each record's bytes (bytes compare at the speed of memory; views do not)."""
    data = bytes(data)
    if data[:4] != b"CAD1":
        raise ValueError("not the core's named arrays")
    count = struct.unpack_from("<I", data, 4)[0]
    at, out = 8, []
    for _ in range(count):
        start = at
        length = struct.unpack_from("<H", data, at)[0]
        name = data[at + 2:at + 2 + length].decode()
        at += 2 + length
        code, ndim = data[at], data[at + 1]
        at += 2
        shape = struct.unpack_from(f"<{ndim}Q", data, at)
        at += 8 * ndim
        at += (1 if code == 3 else 8) * int(np.prod(shape, dtype=np.int64))
        at += (8 - (at - start) % 8) % 8
        out.append((name, data[start:at]))
    if at != len(data):
        raise ValueError("named arrays with bytes past their last record")
    return out


def with_uid(entry: bytes, uid: int) -> bytes:
    """A whole core entry with its ``mind.uid`` record's value set to ``uid`` (each element), every
    other byte as it was (a species' animal put into an arena under a new uid)."""
    out = []
    for name, rec in records(entry):
        if name == "mind.uid":
            length = struct.unpack_from("<H", rec, 0)[0]
            ndim = rec[2 + length + 1]
            shape = struct.unpack_from(f"<{ndim}Q", rec, 4 + length)
            start = 4 + length + 8 * ndim
            n = int(np.prod(shape, dtype=np.int64))
            rec = rec[:start] + struct.pack(f"<{n}q", *([int(uid)] * n)) + rec[start + 8 * n:]
        out.append((name, rec))
    return joined(out)


def joined(recs: list[tuple[str, bytes]]) -> bytes:
    """Records as named arrays."""
    return b"CAD1" + struct.pack("<I", len(recs)) + b"".join(r for _, r in recs)


# a compact entry's first records: the starting brain it differs from, and where each of that
# brain's records stands in the whole entry
BASE = ("base.line", "base.at", "base.of")


def _ints(record: bytes) -> np.ndarray:
    """An int64 record's values."""
    length = struct.unpack_from("<H", record, 0)[0]
    ndim = record[2 + length + 1]
    shape = struct.unpack_from(f"<{ndim}Q", record, 4 + length)
    start = 4 + length + 8 * ndim
    n = int(np.prod(shape, dtype=np.int64))
    return np.frombuffer(record, dtype="<i8", count=n, offset=start)


def compact(entry: bytes, bases: list[bytes | None]) -> bytes:
    """A mind's core entry as its difference from the starting brain it shares the most bytes
    with (``bases``: each ``instinct/<i>.core``): each array whose record equals that brain's is
    left out and named by its place in the entry (``base.at``) and in that brain's (``base.of``).
    An entry that shares nothing is kept whole."""
    return Compactor(bases)(entry)


class Compactor:
    """``compact`` against one file's starting brains, each read once for all its minds."""

    def __init__(self, bases: list[bytes | None]) -> None:
        self.bases: list[tuple[dict[str, bytes], dict[str, int]] | None] = []
        for base in bases:
            if not base:
                self.bases.append(None)
                continue
            recs = _records(base)
            self.bases.append((dict(recs), {name: k for k, (name, _) in enumerate(recs)}))

    def __call__(self, entry: bytes) -> bytes:
        mine = _records(entry)
        best, most = -1, 0
        for i, base in enumerate(self.bases):
            if base is None:
                continue
            theirs = base[0]
            same = sum(len(r) for name, r in mine if name in theirs and theirs[name] == r)
            if same > most:
                best, most = i, same
        if best < 0:
            return bytes(entry)
        theirs, place = self.bases[best]  # type: ignore[misc]
        at, of, kept = [], [], []
        for k, (name, r) in enumerate(mine):
            if name in theirs and theirs[name] == r:
                at.append(k)
                of.append(place[name])
            else:
                kept.append((name, r))
        head = _records(pack({"base.line": np.int64(best), "base.at": np.asarray(at, dtype=np.int64),
                              "base.of": np.asarray(of, dtype=np.int64)}))
        return joined(head + kept)


def is_compact(entry: bytes) -> bool:
    """Whether a core entry is a difference from a starting brain (``compact``)."""
    name = BASE[0].encode()
    head = bytes(entry[:10 + len(name)])
    return head[:4] == b"CAD1" and head[8:] == struct.pack("<H", len(name)) + name


def expand(entry: bytes, bases: list[bytes | None]) -> bytes:
    """A mind's whole core entry from its difference (``compact``) and the starting brains'
    entries, to the byte; an entry that is whole already as it is."""
    if not is_compact(entry):
        return bytes(entry)
    recs = _records(entry)
    if [name for name, _ in recs[:3]] != list(BASE):
        raise ValueError("a core entry's difference without its base")
    line = int(_ints(recs[0][1])[0])
    at, of = _ints(recs[1][1]), _ints(recs[2][1])
    if not (0 <= line < len(bases)) or not bases[line]:
        raise ValueError(f"a mind's core entry is a difference from instinct/{line}.core, which the file does not hold")
    base_records = _records(bases[line])
    kept = iter(recs[3:])
    whole: list[tuple[str, bytes] | None] = [None] * (len(recs) - 3 + len(at))
    for k, j in zip(at.tolist(), of.tolist(), strict=True):
        whole[k] = base_records[j]
    for k in range(len(whole)):
        if whole[k] is None:
            whole[k] = next(kept)
    return joined(whole)  # type: ignore[arg-type]


def line_state(instinct: bytes) -> dict[str, Any]:
    """A line's starting brain as the crate composes newborns from it (``core/src/born.rs``): the
    loaded brain's state (``brain.*``), the columns of its senses (``mind.inputs``,
    ``mind.senses.*``) and what the panel reads that its structure fixes (``read.*``)."""
    from . import brain as B
    from . import core as WC
    from .inspect import REGIONS

    brain = B.load_brain(instinct)
    out = {f"brain.{k}": v for k, v in WC._brain_part().state_of(brain).items()}
    out.update({f"mind.{k}": v for k, v in WC.senses_of(brain).items()})
    populations = brain.connectome.populations
    for name in REGIONS:
        if name in populations and len(populations[name]):
            out[f"read.populations.{name}"] = np.asarray(populations[name], dtype=np.int64)
    out["read.parameters"] = np.int64(brain.parameters())
    out["read.neurons"] = np.int64(brain.describe()["layout"]["neurons"])
    if getattr(brain, "space", None) is not None:
        out["read.map_neurons"] = np.int64(brain.space.neurons)
    return out


_LINES: dict[str, bytes] = {}


def line_core(instinct: bytes) -> bytes:
    """A starting brain's core entry (``instinct/<i>.core``: ``line_state``, packed), made once a
    process for each starting brain (by its bytes' hash): a save of many does not load it again."""
    import hashlib

    key = hashlib.sha256(bytes(instinct)).hexdigest()
    if key not in _LINES:
        _LINES[key] = pack(line_state(instinct))
    return _LINES[key]


def pull(mind: Any, state: dict[str, np.ndarray]) -> None:
    """A mind's whole state (``wild.core.animal_state``'s arrays) onto its Python object, as
    ``wild.core.Minds.pull`` puts it there."""
    from . import core as WC

    WC.restore(mind, WC._under(state, "mind"))
    if "mind.speaker.table" in state:  # the speaker's table as its writer's machine made it
        mind.speaker.table = np.asarray(state["mind.speaker.table"], dtype=np.float64).copy()
    if mind.brain is not None:
        WC._brain_part().restore(mind.brain, WC._under(state, "brain"))
    if mind.voice is not None:
        WC._store_restore(mind.voice.store, WC._under(state, "voice"))


def mind_core(mind: Any) -> bytes:
    """A mind's core entry: its whole state as the crate holds it, packed."""
    from . import core as WC

    return pack(WC.animal_state(mind))


def cores_of(saved: dict[int, bytes], seed: int) -> dict[int, bytes]:
    """Each mind's core entry from its checkpoint (``Mind.save``'s bytes): the state a reader of
    the checkpoint gets."""
    from . import brain as B

    return {int(uid): mind_core(B.Mind.load(B.from_bytes(data), seed=seed)) for uid, data in saved.items()}


def _cores_of(job: tuple[dict[int, bytes], int]) -> dict[int, bytes]:
    return cores_of(*job)


def cores_side_by_side(saved: dict[int, bytes], seed: int, workers: int | None = None,
                       note: Any = None) -> dict[int, bytes]:
    """``cores_of`` in processes side by side (``workers``: at most six, and none for a few
    minds): a file of minds with no core entry opens with every mind in the crate in seconds,
    not a brain's load after another. ``note(made, of)`` hears the count as it grows."""
    import concurrent.futures as cf
    import multiprocessing as mp
    import os

    uids = sorted(int(u) for u in saved)
    if workers is None:
        workers = min(6, max(1, (os.cpu_count() or 2) - 2), -(-len(uids) // 6))
    if note is not None:
        note(0, len(uids))
    if workers <= 1 or len(uids) <= 6:
        out = {}
        for uid in uids:
            out.update(cores_of({uid: saved[uid]}, seed))
            if note is not None:
                note(len(out), len(uids))
        return out
    jobs = [({u: saved[u] for u in uids[i:i + 4]}, int(seed)) for i in range(0, len(uids), 4)]
    out = {}
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    with cf.ProcessPoolExecutor(int(workers), mp_context=mp.get_context("spawn")) as pool:
        for made in pool.map(_cores_of, jobs):
            out.update(made)
            if note is not None:
                note(len(out), len(uids))
    return out


# what a mind brings beside its state (a mind with a core entry and no checkpoint), as the
# arrays of its slot: its genes, its kind, its family, and its line where each species has its own
WHO = ("who.genome", "who.kind", "who.family", "who.line")


def with_who(world: Any, uid: int, core: bytes) -> bytes:
    """A mind's core entry with what it brings from its slot in ``world`` (``who.*``), for
    ``Host.load``: the bytes a reader hands on in place of a checkpoint."""
    slot = int(np.flatnonzero(world.alive & (world.uid == int(uid)))[0])
    named = unpack(core)
    named.update({"who.genome": np.asarray(world.genome[slot], dtype=np.float64),
                  "who.kind": np.int64(world.mind[slot]), "who.family": np.int64(world.family[slot]),
                  "who.line": np.int64(world.species[slot] if world.rules.hunters > 0 else -1)})
    return pack(named)


def is_core(data: bytes) -> bool:
    """Whether a mind's saved bytes are a core entry (the core's named arrays), not a checkpoint."""
    return bytes(data[:4]) == b"CAD1"


def mind_of(host: Any, data: bytes) -> Any:
    """A mind of ``host`` from a core entry with what it brings (``with_who``): made from its
    starting brain with its genes (``Host._born`` before it inherits), its state put back."""
    named = unpack(data)
    genome = np.asarray(named["who.genome"], dtype=np.float64).reshape(-1)
    uid = int(np.asarray(named["mind.uid"]).reshape(-1)[0])
    line = int(np.asarray(named["who.line"]).reshape(-1)[0])
    mind = host._brain.Mind(genome, host.width, host.height, kind=int(np.asarray(named["who.kind"]).reshape(-1)[0]),
                            uid=uid, seed=host.seed, parts=host.parts,
                            instinct=host.instinct(genome, line if line >= 0 else None),
                            family=int(np.asarray(named["who.family"]).reshape(-1)[0]))
    seed = named.get("voice.config.seed")
    if mind.voice is not None and seed is not None and int(np.asarray(seed).reshape(-1)[0]) != int(mind.voice.store.seed):
        # a mind of another world (a species in an arena): its voice's store under its own seed
        mind.voice = type(mind.voice)(int(mind.voice.store.capacity), seed=int(np.asarray(seed).reshape(-1)[0]),
                                      speaker=mind.voice.speaker)
    pull(mind, {k: v for k, v in named.items() if not k.startswith("who.")})
    return mind
