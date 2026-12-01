"""A run's frame log: what a page draws of a headless run, written as the run goes, for a player to
play back at any point (``web/player.js``), live or later, on this machine or from a server elsewhere.

A run directory's ``frames/``:

* ``opening.json``: what a page reads when a world opens (the rules, the ground, the genes'
  names, the actions), as the engine's opening;
* ``c000000.z``, ``c000001.z`` ...: chunks of about ``chunk`` world seconds, each deflated
  (zlib) newline-separated JSON, one record a frame: ``t`` the tick, ``e`` the events since the
  frame before, ``r`` the chart rows written since, ``s`` the frame (``WorldHost.snapshot``, the
  crate's ``World::frame``) as its difference from the frame before in the chunk: a part of it
  that is the same is left out (``k`` names the parts kept), an animal by its fields that
  changed (``o`` the animals' order where it changed); a chunk's first frame is whole, so each
  chunk reads alone;
* ``index.json``: the chunks (their first and last ticks, frames and bytes), the run's
  checkpoints by tick (for a player's "continue from here"), whether the run has ended, and its
  speed.

Numbers are kept to three decimals, as the engine's stream sends them (``wild.stream``). A
player puts each frame back together to the bit of what the page would have drawn live.
"""
from __future__ import annotations

import json
import math
import os
import time
import zlib
from pathlib import Path
from typing import Any, Callable

import numpy as np

FORMAT = "wild-frames/1"


def rounded(v: Any) -> Any:
    """A frame's value with its floats at three decimals, half away from zero, a zero unsigned
    (as the crate rounds them: ``world::run::rounded``)."""
    if isinstance(v, float):
        if not math.isfinite(v):
            return None
        y = v * 1000.0
        r = math.floor(abs(y))
        if abs(y) - r >= 0.5:
            r += 1.0
        r = math.copysign(r, y) / 1000.0
        return 0.0 if r == 0 else r
    if isinstance(v, dict):
        return {k: rounded(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [rounded(x) for x in v]
    if isinstance(v, np.ndarray):
        return rounded(v.tolist())
    if isinstance(v, np.generic):
        return rounded(v.item())
    return v


def _text(v: Any) -> str:
    return json.dumps(v, separators=(",", ":"), sort_keys=False)


def encode(frame: dict[str, Any], prev: dict[str, Any] | None) -> dict[str, Any]:
    """A frame (rounded) as its difference from ``prev`` (``None``: whole)."""
    if prev is None:
        return {"w": frame}
    out: dict[str, Any] = {}
    keep = []
    for key, value in frame.items():
        if key == "animals":
            continue
        if key in prev and _text(prev[key]) == _text(value):
            keep.append(key)
        else:
            out[key] = value
    before = {a["uid"]: a for a in prev.get("animals", [])}
    order = [a["uid"] for a in frame.get("animals", [])]
    if order != [a["uid"] for a in prev.get("animals", [])]:
        out["o"] = order
    changed = []
    for a in frame.get("animals", []):
        b = before.get(a["uid"])
        if b is None:
            changed.append({"n": 1, **a})  # new: whole
            continue
        d = {k: v for k, v in a.items() if k not in b or _text(b[k]) != _text(v)}
        gone = [k for k in b if k not in a]
        if d or gone:
            d["uid"] = a["uid"]
            if gone:
                d["x-"] = gone
            changed.append(d)
    out["a"] = changed
    out["k"] = keep
    return {"d": out}


def decode(record: dict[str, Any], prev: dict[str, Any] | None) -> dict[str, Any]:
    """A frame back from its record and the frame before it in the chunk."""
    if "w" in record:
        return record["w"]
    d = record["d"]
    assert prev is not None, "a difference without the frame before it"
    kept = set(d["k"])
    before = {a["uid"]: a for a in prev.get("animals", [])}
    order = d.get("o", [a["uid"] for a in prev.get("animals", [])])
    changed = {a["uid"]: a for a in d["a"]}
    animals = []
    for uid in order:
        c = changed.get(uid)
        if c is not None and c.get("n"):
            a = {k: v for k, v in c.items() if k != "n"}
        else:
            a = dict(before[uid])
            if c is not None:
                for k in c.get("x-", []):
                    a.pop(k, None)
                a.update({k: v for k, v in c.items() if k != "x-"})
        animals.append(a)
    frame: dict[str, Any] = {k: prev[k] for k in prev if k != "animals" and k in kept}
    frame.update({k: v for k, v in d.items() if k not in ("k", "a", "o")})
    frame["animals"] = animals
    return frame


def read_chunk(data: bytes) -> list[dict[str, Any]]:
    """A chunk's frames, each whole: ``{"t", "e", "r", "s"}``."""
    out, prev = [], None
    for line in zlib.decompress(data).decode().splitlines():
        rec = json.loads(line)
        snap = decode(rec["s"], prev)
        prev = snap
        out.append({"t": rec["t"], "e": rec.get("e", []), "r": rec.get("r", []), "s": snap})
    return out


class FrameLog:
    """A run's frames as it goes (``add``), in chunks of ``chunk`` world seconds, with its
    checkpoints (``checkpoint``); ``publish(paths)`` is told of each file written (an upload)."""

    def __init__(self, out: Path, dt: float, every: int, chunk: float = 10.0,
                 publish: Callable[[list[Path]], None] | None = None, window: int = 0,
                 keep_checkpoints: int = 0) -> None:
        self.dir = Path(out) / "frames"
        self.dir.mkdir(parents=True, exist_ok=True)
        self.dt, self.every, self.chunk = float(dt), int(every), float(chunk)
        self.chunk_ticks = max(self.every, round(self.chunk / self.dt))  # a chunk starts at each multiple
        self.publish = publish
        self.window = int(window)  # the newest chunks kept (0: all), older ones removed here and in S3
        self.keep_checkpoints = int(keep_checkpoints)  # likewise the newest checkpoints (0: all)
        index = self.dir / "index.json"
        self.index: dict[str, Any] = json.loads(index.read_text()) if index.exists() else {
            "format": FORMAT, "dt": self.dt, "every": self.every, "chunks": [], "checkpoints": [], "done": False}
        self.index["done"] = False
        self.lines: list[bytes] = []
        self.first = -1
        self.last = -1
        self.prev: dict[str, Any] | None = None
        self.raw = 0
        self.began = time.time()

    def open(self, opening: dict[str, Any]) -> None:
        path = self.dir / "opening.json"
        path.write_text(json.dumps(rounded(opening)))
        self._published([path])

    def add(self, tick: int, frame: dict[str, Any] | str, events: list[dict[str, Any]],
            rows: list[dict[str, Any]] | None = None) -> None:
        """A frame: the page's (encoded here), or a record the crate encoded (``{"w": ...}`` or
        ``{"d": ...}``, as text). A whole frame starts a chunk."""
        if isinstance(frame, str):
            record, whole = frame, frame.startswith('{"w"')
            self.prev = None  # the crate keeps the frame its next difference is taken from
        else:
            frame = rounded(frame)
            whole = self.prev is None or tick % self.chunk_ticks == 0
            record = _text(encode(frame, None if whole else self.prev))
            self.prev = frame
        if whole:
            self.flush()
        if self.first < 0:
            self.first = tick
        line = '{"t":%d,"s":%s' % (int(tick), record)
        if events:
            line += ',"e":' + _text(rounded([{k: v for k, v in e.items() if k not in ("pcm", "ulaw")} for e in events]))
        if rows:
            line += ',"r":' + _text(rounded(rows))
        data = (line + "}\n").encode()
        self.lines.append(data)
        self.raw += len(data)
        self.last = tick

    def brains(self, tick: int, reads: dict[int, dict[str, Any]]) -> None:
        """Every living animal's brain readings (``inspect.read``, rounded) beside the frame of
        ``tick``, the last one written (``"b"``: uid to its readings): a player's animal panel
        reads the newest at its playhead. A frame not written at that tick: none."""
        if not self.lines or self.last != int(tick):
            return
        line = self.lines[-1]
        data = line[:-2] + b',"b":' + _text(rounded({str(u): r for u, r in reads.items()})).encode() + b"}\n"
        self.raw += len(data) - len(line)
        self.lines[-1] = data

    def resume_at(self, tick: int) -> None:
        """A run going on from its checkpoint at ``tick`` (on another box after a spot
        interruption): the chunks from there on are written again, the checkpoints after it gone."""
        self.index["chunks"] = [c for c in self.index["chunks"] if c["first"] < tick]
        if self.index["chunks"] and self.index["chunks"][-1]["last"] >= tick:  # a chunk across the checkpoint
            self.index["chunks"].pop()
        self.index["checkpoints"] = [c for c in self.index["checkpoints"] if c["tick"] <= tick]
        self.index["resumed"] = self.index.get("resumed", []) + [int(tick)]

    def _removed(self, names: list[str]) -> None:
        for name in names:
            (self.dir.parent / name).unlink(missing_ok=True)
        remove = getattr(self.publish, "remove", None)
        if remove is not None and names:
            remove(names)

    def flush(self) -> None:
        if not self.lines:
            return
        n = self.index["chunks"][-1]["n"] + 1 if self.index["chunks"] else 0
        data = zlib.compress(b"".join(self.lines), 6)
        path = self.dir / f"c{n:06d}.z"
        path.with_suffix(".partial").write_bytes(data)
        os.replace(path.with_suffix(".partial"), path)
        self.index["chunks"].append({"n": n, "file": path.name, "first": self.first, "last": self.last,
                                     "frames": len(self.lines), "bytes": len(data), "raw": sum(map(len, self.lines))})
        self.lines, self.first = [], -1
        if self.window and len(self.index["chunks"]) > self.window:
            gone = self.index["chunks"][:-self.window]
            self.index["chunks"] = self.index["chunks"][-self.window:]
            self._removed(["frames/" + c["file"] for c in gone])
        self._write_index([path])

    def checkpoint(self, tick: int, path: Path) -> None:
        if not self.keep_checkpoints:
            self.index["checkpoints"] = [c for c in self.index["checkpoints"] if (self.dir.parent / c["file"]).exists()]
        self.index["checkpoints"] = [c for c in self.index["checkpoints"] if c["tick"] != int(tick)]
        self.index["checkpoints"].append({"tick": int(tick), "file": Path(path).name})
        if self.keep_checkpoints and len(self.index["checkpoints"]) > self.keep_checkpoints:
            gone = self.index["checkpoints"][:-self.keep_checkpoints]
            self.index["checkpoints"] = self.index["checkpoints"][-self.keep_checkpoints:]
            self._removed([c["file"] for c in gone if c["file"] != Path(path).name])
        self._write_index([Path(path)])

    def close(self, done: bool = True, note: dict[str, Any] | None = None) -> None:
        self.flush()
        self.index["done"] = bool(done)
        if note:
            self.index.update(note)
        self._write_index([])

    def note(self, **values: Any) -> None:
        self.index.update(values)

    def _write_index(self, written: list[Path]) -> None:
        path = self.dir / "index.json"
        self.index["tick"] = self.index["chunks"][-1]["last"] if self.index["chunks"] else -1
        self.index["written_at"] = time.time()
        path.with_suffix(".partial").write_text(json.dumps(self.index))
        os.replace(path.with_suffix(".partial"), path)
        self._published(written + [path])

    def _published(self, paths: list[Path]) -> None:
        if self.publish is not None:
            self.publish(paths)


def opening_of(world: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    """What a page reads when ``world`` opens (the engine's opening, ``wild.engine``)."""
    from . import page as P

    r = world.rules
    return P.plain({
        "engine": "player", "rules": r.to_dict(), "meta": meta or {"seed": int(world.seed)},
        "actions": list(P.ACTIONS), "kinds": list(P.KINDS), "mind_names": list(P.MINDS),
        "genes": [{"name": g.name, "low": g.low, "high": g.high, "start": g.start,
                   "buys": g.buys, "costs": g.costs} for g in P.G.GENES],
        "ground": {"width": r.width, "height": r.height, "grass": world.grass.astype(int),
                   "rocks": np.stack([world.rock_x, world.rock_y, world.rock_r], axis=1),
                   "plants": np.stack([world.plant_x, world.plant_y, world.plant_kind], axis=1),
                   "plant_hues": list(r.plant_hues), "garden": world.garden},
        "hand": P.HAND, "edits": [],
    })
