"""``wild.world.cast`` (the eyes' rays) from a WebAssembly module, for the world under Pyodide.

The module ``cast_kernel.wasm`` is built from ``wild/cast`` (``python wild/cast/build.py``). The
world's worker loads it before its first moment::

    import wild.cast_wasm
    wild.cast_wasm.load('/home/pyodide/cast_kernel.wasm')

and ``World.sense`` then casts its rays there: the same float64 operations in the order
``cast``'s body makes them, element by element, so every output equals the Python's to the bit
(``tools/check_cast.py`` reads seeded worlds both ways in a browser). The module runs inside
Pyodide's own memory and reads each array from NumPy's array object at its address; an array it
does not take, or anything outside Pyodide, leaves ``cast`` as it is.
"""
from __future__ import annotations

import sys
from typing import Any

import numpy as np

from . import world

VERSION = 1
_EXPORTS: Any = None
_REFERENCE = world.cast  # the Python, the reference


def available() -> bool:
    return _EXPORTS is not None


def _instantiate(data: bytes) -> Any:
    import pyodide_js  # type: ignore[import-not-found]
    from pyodide.code import run_js  # type: ignore[import-not-found]
    from pyodide.ffi import to_js  # type: ignore[import-not-found]

    make = run_js(
        """(bytes, M) => new WebAssembly.Instance(new WebAssembly.Module(bytes), {
             env: { memory: M.memory, __stack_pointer: M.___stack_pointer } }).exports"""
    )
    return make(to_js(data), pyodide_js._module)


def _agrees(exports: Any) -> bool:
    """Whether the module reads this NumPy's arrays where NumPy holds them."""
    if int(exports.cast_version()) != VERSION:
        return False
    for kind in (np.float64, np.int64, np.intp, np.bool_):
        for shape in ((3,), (2, 4)):
            x = np.zeros(shape, dtype=kind)
            if int(exports.array_data(id(x))) != x.__array_interface__["data"][0]:
                return False
        if int(exports.array_data(id(np.zeros((4, 4), dtype=kind)[:, 1:3]))) != 0:
            return False
    return True


def load(source: str | bytes) -> bool:
    """Load the module (a path in Pyodide's file system, or its bytes) and cast the world's
    rays there; returns whether it is in use. Outside Pyodide nothing changes."""
    global _EXPORTS
    if _EXPORTS is not None:
        return True
    if sys.platform != "emscripten":
        return False
    try:
        if isinstance(source, str):
            with open(source, "rb") as f:
                source = f.read()
        exports = _instantiate(bytes(source))
        if not _agrees(exports):
            return False
    except Exception:  # noqa: BLE001 - a page without the module casts in Python
        return False
    _EXPORTS = exports
    world.cast = cast
    return True


def cast(ox: np.ndarray, oy: np.ndarray, dx: np.ndarray, dy: np.ndarray, reach: np.ndarray,
         used: np.ndarray, partner: np.ndarray, tx: np.ndarray, ty: np.ndarray, tr: np.ndarray,
         far: np.ndarray, own: np.ndarray, width: float, height: float
         ) -> tuple[np.ndarray, ...]:
    """``wild.world.cast`` in the module: the same arguments and the same outputs, with their
    types (``target`` is NumPy's index type, as ``argmin`` gives it)."""
    n, rays = dx.shape
    target = np.empty((n, rays), dtype=np.intp if len(tx) else np.int64)
    hits = np.empty((n, rays), dtype=np.intp)  # np.where of target and two ints: intp
    dist, judged, near = np.empty((n, rays)), np.empty((n, rays)), np.empty((n, rays))
    thing = np.empty((n, rays), dtype=bool)
    code = _EXPORTS.cast(id(ox), id(oy), id(dx), id(dy), id(reach), id(used), id(partner),
                         id(tx), id(ty), id(tr), id(far), id(own), float(width), float(height),
                         id(target), id(hits), id(dist), id(judged), id(near), id(thing))
    if code < 0:  # arrays the module does not take: the Python casts them
        return _REFERENCE(ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, width,
                          height)
    return target, hits, dist, judged, near, thing
