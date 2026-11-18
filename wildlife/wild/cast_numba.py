"""``wild.world.cast`` compiled by Numba, for the world on a native machine: the loops of
``wild/cast/src/lib.rs`` (the WebAssembly module's), the same float64 operations in the order
``cast``'s body makes them, so every output equals the Python's to the bit
(``tests/test_cast_port.py``). ``install()`` gives ``wild.world`` this ``cast`` where Numba is
installed."""
from __future__ import annotations

import numpy as np

from . import world

_REFERENCE = world.cast

try:
    from numba import njit
except ImportError:  # pragma: no cover
    njit = None


def install() -> bool:
    """Cast the world's rays in the compiled loops; returns whether they are in use."""
    if njit is None:
        return False
    world.cast = cast
    return True


if njit is not None:

    @njit(cache=True, error_model="numpy")
    def _cast(ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, width, height,
              target, hits, dist, judged, near, thing):  # pragma: no cover - compiled
        n, rays = dx.shape
        m = tx.shape[0]
        for i in range(n):
            me = own[i]
            if me < 0:
                me += m
            x0, y0 = ox[i], oy[i]
            # the targets no ray of this observer can meet: farther than its longest reach by
            # more than any rounding; they meet nothing, so the argmin reads as without them
            longest = 0.0
            for k in range(rays):
                r = reach[i, k]
                if r > longest or np.isnan(r):
                    longest = r
            horizon = np.inf if np.isnan(longest) else longest * (1.0 + 1e-9) + 1e-9
            for k in range(rays):
                ddx, ddy, rk = dx[i, k], dy[i, k], reach[i, k]
                best = np.inf
                index = 0
                for j in range(m):
                    if j == me:
                        continue
                    ocx = tx[j] - x0
                    ocy = ty[j] - y0
                    square = ocx * ocx + ocy * ocy
                    if np.sqrt(square) - tr[j] > horizon:
                        continue
                    along = ocx * ddx + ocy * ddy
                    off2 = square - along * along
                    inside = tr[j] * tr[j] - off2
                    hit = along - np.sqrt(np.maximum(inside, 0.0))
                    if inside > 0.0 and hit > 0.0 and hit <= rk and hit <= far[j] and hit < best:
                        best = hit
                        index = j
                target[i, k] = index
                if ddx > 0.0:
                    wx = (width - x0) / ddx
                elif ddx < 0.0:
                    wx = -x0 / ddx
                else:
                    wx = np.inf
                if ddy > 0.0:
                    wy = (height - y0) / ddy
                elif ddy < 0.0:
                    wy = -y0 / ddy
                else:
                    wy = np.inf
                wall = np.minimum(wx, wy)
                wall_first = wall < best and wall <= rk
                is_thing = best - best == 0.0 and not wall_first and used[i, k]
                if is_thing:
                    hits[i, k] = index
                elif wall_first and used[i, k]:
                    hits[i, k] = -2
                else:
                    hits[i, k] = -1
                d = best if is_thing else (wall if wall_first else np.inf)
                if not used[i, k]:
                    d = np.inf
                both = partner[i, k] >= d
                safe = rk if rk > 0.0 else 1.0
                share = d / safe if d - d == 0.0 else 1.0
                coarse = (np.minimum(np.floor(share * 3.0), 2.0) + 0.5) / 3.0
                seen = share if both else coarse
                dist[i, k] = d
                judged[i, k] = seen
                near[i, k] = 1.0 - seen if d - d == 0.0 else 0.0
                thing[i, k] = is_thing


def cast(ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, width, height):
    """``wild.world.cast`` in the compiled loops: the same arguments and outputs, with their
    types."""
    n, rays = dx.shape
    target = np.empty((n, rays), dtype=np.intp if len(tx) else np.int64)
    hits = np.empty((n, rays), dtype=np.intp)  # np.where of target and two ints: intp
    dist, judged, near = np.empty((n, rays)), np.empty((n, rays)), np.empty((n, rays))
    thing = np.empty((n, rays), dtype=bool)
    _cast(np.ascontiguousarray(ox, dtype=np.float64), np.ascontiguousarray(oy, dtype=np.float64),
          np.ascontiguousarray(dx, dtype=np.float64), np.ascontiguousarray(dy, dtype=np.float64),
          np.ascontiguousarray(reach, dtype=np.float64), np.ascontiguousarray(used, dtype=bool),
          np.ascontiguousarray(partner, dtype=np.float64),
          np.ascontiguousarray(tx, dtype=np.float64), np.ascontiguousarray(ty, dtype=np.float64),
          np.ascontiguousarray(tr, dtype=np.float64), np.ascontiguousarray(far, dtype=np.float64),
          np.ascontiguousarray(own, dtype=np.int64), float(width), float(height), target, hits,
          dist, judged, near, thing)
    return target, hits, dist, judged, near, thing
