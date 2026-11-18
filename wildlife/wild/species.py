"""A species you can carry: a sample of a world's animals (their genes and their minds) in a file of
its own, to be put with other species in another world (an arena).

A ``.species`` file is a zip, laid out as a population file is (``wild.sim.write_population``):

- ``species.json``: ``format`` ("wild-species/1"), ``id`` (12 hex: the start of the sha256 of the
  sample's genomes and minds, so one sample has one id), ``name``, ``hue`` (0 to 1, how the page
  colours it), optional ``hue2`` and ``pattern``, ``origin`` (``scenario``, ``seed``,
  ``world_seconds``, ``generation_max``, ``made``, ``by``), ``sample`` (the uids, in order),
  ``clade`` (the census clade it was taken from, or null), ``rules`` (the sample's world's rules its
  brains read: ``CARRIED``), ``parts`` and ``instincts`` (the sha256 of each starting brain); and
  any of the page's own: ``sid`` (the species' identity: a fork's differs from its parent's, while
  ``id`` stays the sample's content hash, which a reader checks), ``forked_from``, ``ancestry``,
  ``readings`` (the origin world's scenario readings at export) and ``vocabulary``;
- ``sample.npz``: the sample's arrays, a row an animal in ``sample``'s order: ``uid``, ``genome``,
  ``mind`` (learner, frozen twin, random), ``species`` (its diet: 0 grazer, 1 hunter),
  ``generation``, ``lineage`` (the id of the species it came from in its own world, or 0);
- ``mind/<uid>.core``: each mind's core entry (``wild.cores``: its whole state as the crate holds
  it; in the file its difference from its starting brain's, ``wild.cores.compact``, deflated);
- ``instinct/<i>.npz`` and ``instinct/<i>.core``: the starting brains of the lines.

Minds are core entries alone (no library checkpoint), so the tab opens a species with no Python.
A file is named elsewhere (a match) by the sha256 of its bytes.

The animals' behaviour carries over: a mind's core entry is its whole state (its synapses, its
map, its kept calls), and in the world it goes to its young inherit it as in any world
(``rules.inheritance``, v2's ``brain_mutation``) and watch it (``rules.watching``).
"""
from __future__ import annotations

import hashlib
import io
import json
import time
import zipfile
from typing import Any

import numpy as np

from . import cores
from .world import World

FORMAT = "wild-species/1"
# the rules of a sample's world its brains and bodies read (the senses' widths): kept with it
CARRIED = ("seen_looks", "watching", "exact_sums", "v2_genes", "drives", "nursing", "brain_mutation",
           "mate_distance", "mate_edge", "hybrid_cost", "decide_every", "rest_every", "pace")
LIMIT = 24  # the most animals a sample holds


def sample_slots(world: World, n: int = 20, clade: int | None = None, seed: int = 0,
                 lineage: int | None = None) -> np.ndarray:
    """``n`` living slots (all where fewer live), of census clade ``clade`` and of the species
    ``lineage`` (its index in ``extra/lineage``) if given, drawn with ``seed``, in slot order."""
    living = np.flatnonzero(world.alive)
    if lineage is not None:
        table = world.extra.get("lineage")
        if table is None or not 0 <= int(lineage) < len(table["id"]):
            raise ValueError(f"this world holds no species {lineage}")
        living = living[table["of"][living] == int(lineage)]
    if clade is not None:
        census = world.extra.get("census")
        if census is None:
            raise ValueError("this world keeps no census, so it has no clades")
        living = living[census["clade"][living] == int(clade)]
    n = min(int(n), LIMIT)
    if len(living) <= n:
        return living
    return np.sort(np.random.default_rng(seed).choice(living, n, replace=False))


def species_id(genome: np.ndarray, entries: list[bytes]) -> str:
    """A sample's id: the start of the sha256 of its genomes and its minds' whole core entries."""
    h = hashlib.sha256(np.ascontiguousarray(genome, dtype=np.float64).tobytes())
    for e in entries:
        h.update(hashlib.sha256(bytes(e)).digest())
    return h.hexdigest()[:12]


def export_species(world: World, entries: dict[int, bytes], instincts: list[bytes], *, name: str, hue: float,
                   n: int = 20, clade: int | None = None, seed: int = 0, parts: Any = None,
                   origin: dict[str, Any] | None = None, hue2: float | None = None,
                   pattern: str | None = None, more: dict[str, Any] | None = None,
                   lineage: int | None = None) -> bytes:
    """A ``.species`` file of ``n`` animals of ``world`` (of census clade ``clade`` and of the
    species ``lineage`` if given):
    ``entries`` each living mind's whole core entry by uid (``Host.cores``, or ``wild.cores.cores_of``
    of a file's checkpoints), ``instincts`` the world's starting brains."""
    from .sim import _version, zipped

    slots = sample_slots(world, n, clade, seed, lineage)
    if not len(slots):
        raise ValueError("no animal to take" + (f" of clade {clade}" if clade is not None else "")
                         + (f" of species {lineage}" if lineage is not None else ""))
    uids = [int(u) for u in world.uid[slots]]
    missing = [u for u in uids if u not in entries]
    if missing:
        raise ValueError(f"no mind for the animals {missing[:5]}")
    whole = [bytes(entries[u]) for u in uids]
    genome = world.genome[slots].astype(np.float64)
    lineage = world.extra.get("lineage")
    lines = [cores.line_core(data) for data in instincts]
    meta = {
        "format": FORMAT, "id": species_id(genome, whole), "name": str(name), "hue": float(hue),
        "origin": {"scenario": ",".join(sorted((world.rules.scenarios or {}).keys())) or "default",
                   "seed": int(world.seed), "world_seconds": round(float(world.tick * world.rules.dt), 1),
                   "generation_max": int(world.generation[world.alive].max()) if world.alive.any() else 0,
                   "made": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "by": f"wild {_version()}",
                   **(origin or {})},
        "sample": uids, "clade": None if clade is None else int(clade),
        "rules": {k: getattr(world.rules, k) for k in CARRIED},
        "parts": None if parts is None else list(parts),
        "instincts": [hashlib.sha256(bytes(d)).hexdigest() for d in instincts],
    }
    for key, value in (more or {}).items():  # the page's own fields (sid, forked_from, ancestry, readings, vocabulary)
        if key not in meta:
            meta[key] = value
    if hue2 is not None:
        meta["hue2"] = float(hue2)
    if pattern is not None:
        meta["pattern"] = str(pattern)
    arrays = io.BytesIO()
    np.savez_compressed(arrays, uid=np.array(uids, dtype=np.int64), genome=genome,
                        mind=world.mind[slots].astype(np.int64), species=world.species[slots].astype(np.int64),
                        generation=world.generation[slots].astype(np.int64),
                        lineage=(lineage_ids(world)[slots] if lineage is not None else np.zeros(len(slots), dtype=np.int64)))
    compact = cores.Compactor(lines)
    files: list[tuple[str, bytes, bool]] = [("species.json", json.dumps(meta, indent=1).encode(), False),
                                           ("sample.npz", arrays.getvalue(), False)]
    for u, e in zip(uids, whole, strict=True):
        files.append((f"mind/{u}.core", compact(e), True))
    for i, data in enumerate(instincts):
        files.append((f"instinct/{i}.npz", bytes(data), False))
        files.append((f"instinct/{i}.core", lines[i], True))
    return zipped(files)


def read_species(data: bytes) -> dict[str, Any]:
    """A ``.species`` file's contents: its ``meta`` (species.json), the sample's arrays, each mind's
    whole core entry (``cores``, in the sample's order) and the starting brains (``instincts``)."""
    with zipfile.ZipFile(io.BytesIO(bytes(data))) as z:
        names = z.namelist()
        meta = json.loads(z.read("species.json"))
        if meta.get("format") != FORMAT:
            raise ValueError(f"this file is in the format {meta.get('format')!r}; this version reads {FORMAT}")
        with np.load(io.BytesIO(z.read("sample.npz")), allow_pickle=False) as s:
            arrays = {k: s[k] for k in s.files}
        count = len(meta.get("instincts", []))
        instincts = [z.read(f"instinct/{i}.npz") for i in range(count)]
        lines = [z.read(f"instinct/{i}.core") if f"instinct/{i}.core" in names else None for i in range(count)]
        entries = [cores.expand(z.read(f"mind/{u}.core"), lines) for u in meta["sample"]]
    if species_id(arrays["genome"], entries) != meta["id"]:
        raise ValueError("the sample does not match the species' id")
    return {"meta": meta, **arrays, "cores": entries, "instincts": instincts}


def sha256(data: bytes) -> str:
    """How a match names a species file: the sha256 of its bytes."""
    return hashlib.sha256(bytes(data)).hexdigest()


# -- lineages: the species each animal of a world is of ----------------------------------------------

def lineage_ids(world: World) -> np.ndarray:
    """Each slot's lineage as its species' id (an int: the id's 12 hex), 0 for none."""
    lin = world.extra["lineage"]
    of = lin["of"]
    ids = lin["id"]
    return np.where(of >= 0, ids[np.maximum(of, 0)], 0).astype(np.int64)


def name_codes(name: str, width: int = 24) -> np.ndarray:
    """A name as the world keeps it: its first ``width`` characters' code points, 0 after."""
    out = np.zeros(width, dtype=np.int64)
    for k, ch in enumerate(str(name)[:width]):
        out[k] = ord(ch)
    return out


def name_of(codes: np.ndarray) -> str:
    return "".join(chr(int(c)) for c in codes if int(c) > 0)


def add_lineage(world: World, sid: str, name: str, hue: float, parent: str | None = None) -> int:
    """A lineage in the world's table (``extra/lineage``: ``id``, ``hue``, ``name``, ``parent``
    (the id of the species it was forked from, 0 for none) a row a lineage; ``of`` a slot each);
    gives its index."""
    lin = world.extra.get("lineage")
    if lin is None:
        lin = world.extra["lineage"] = {"of": np.full(len(world.alive), -1, dtype=np.int64),
                                        "id": np.zeros(0, dtype=np.int64), "hue": np.zeros(0),
                                        "name": np.zeros((0, 24), dtype=np.int64),
                                        "parent": np.zeros(0, dtype=np.int64)}
    lin["id"] = np.append(lin["id"], np.int64(int(sid, 16)))
    lin["hue"] = np.append(lin["hue"], float(hue))
    lin["name"] = np.concatenate([lin["name"], name_codes(name)[None, :]])
    lin["parent"] = np.append(lin["parent"], np.int64(int(parent, 16) if parent else 0))
    return len(lin["id"]) - 1


def rename_lineage(world: World, k: int, name: str) -> None:
    """Lineage ``k`` named anew (its first 24 characters): the frame, the Story and an export read
    the new name."""
    world.extra["lineage"]["name"][int(k)] = name_codes(name)


def suggest_name(seed: int) -> str:
    """A name for a species, from the voice's syllables: two or three of them, drawn from ``seed``
    (``default_rng(seed)``: ``integers(0, 2)`` for the count, then ``integers(0, SYLLABLES, n)``),
    the first letter capital. The same seed gives the same name in Python and the crate
    (``wild_name``)."""
    from . import voice as V

    rng = np.random.default_rng(int(seed))
    n = 2 + int(rng.integers(0, 2))
    word = [int(v) for v in rng.integers(0, V.SYLLABLES, n)]
    text = V.spell(word)
    return text[:1].upper() + text[1:]


def fork_id(source: str, seed: int, k: int) -> str:
    """A fork's lineage id: the start of the sha256 of the species it comes from, the world's seed
    and its slot."""
    return hashlib.sha256(f"{source}:{int(seed)}:{int(k)}".encode()).hexdigest()[:12]


def export_checkpoint(path: Any, *, name: str, hue: float, n: int = 20, clade: int | None = None,
                      seed: int = 0, lineage: int | None = None) -> bytes:
    """A ``.species`` file of a population file's animals (``export_species``): minds that lack a
    core entry have it made from their checkpoints; ``readings`` holds each of its world's
    scenarios' readings at the moment of the file."""
    from .sim import read_checkpoint

    world, saved, meta = read_checkpoint(path)
    entries = dict(meta.get("core_bytes") or {})
    missing = {u: d for u, d in saved.items() if u not in entries and not cores.is_core(d)}
    if missing:
        entries.update(cores.cores_side_by_side(missing, world.seed))
    readings = {module.NAME: module.reading(world, cfg) for module, cfg in world._scenarios() if hasattr(module, "reading")}
    return export_species(world, entries, meta["instinct_bytes"], name=name, hue=hue, n=n, clade=clade,
                          seed=seed, parts=meta.get("parts"), more={"readings": readings} if readings else None,
                          lineage=lineage)


def main() -> None:
    """``python -m wild.species export CHECKPOINT --out FILE --n N [--clade C] [--lineage K]
    --name NAME --hue H --seed S``: a population file's animals as a ``.species`` file
    (``export_checkpoint``), its ``species.json`` printed; a file it cannot make, a line why. ``python -m wild.species info FILE``: a species file's
    ``species.json``."""
    import argparse
    from pathlib import Path

    p = argparse.ArgumentParser(prog="python -m wild.species")
    sub = p.add_subparsers(dest="what", required=True)
    e = sub.add_parser("export", help="a population file's animals as a .species file")
    e.add_argument("checkpoint")
    e.add_argument("--out", required=True)
    e.add_argument("--name", required=True)
    e.add_argument("--hue", type=float, required=True)
    e.add_argument("--n", type=int, default=20)
    e.add_argument("--clade", type=int, default=None, help="of this census clade")
    e.add_argument("--lineage", type=int, default=None, help="of this species (its index in the world's lineages)")
    e.add_argument("--seed", type=int, default=0)
    i = sub.add_parser("info", help="a .species file's species.json")
    i.add_argument("file")
    a = p.parse_args()
    if a.what == "export":
        try:
            data = export_checkpoint(a.checkpoint, name=a.name, hue=a.hue, n=a.n, clade=a.clade, seed=a.seed,
                                     lineage=a.lineage)
        except ValueError as error:
            raise SystemExit(f"wild.species: {error}") from None
        Path(a.out).write_bytes(data)
        print(json.dumps({"out": a.out, "bytes": len(data), **read_species(data)["meta"]}, indent=1))
    else:
        print(json.dumps(read_species(Path(a.file).read_bytes())["meta"], indent=1))


if __name__ == "__main__":
    main()
