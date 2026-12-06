"""The street of the crossing demo: its geometry, the people on it and the car's two eyes.

Seen from above: x runs along the street, y across it. The near pavement (y below 0), a strip
where a van and a car are parked (0 to 2.2 m), the car's lane (2.2 to 5.8 m) and the far
pavement. A gap between the van and the parked car leads from the near pavement to the lane.

The car's two eyes sit at the corners of its front, 1.4 m apart, and look ahead over 140
degrees. Each eye is a strip of ``PIXELS`` cells: a cell sees, along its own ray, the nearest
thing (the child, a parked van or car) or the street. A cell at an edge sees a mixture, the share
of each thing across its width. The eyes find the child by its colour in each strip; the
difference between its places in the two strips gives its place on the street (``report``).
What the eyes can see at all (``sees``) is the street inside the view of both eyes and not behind
a parked vehicle.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

HZ = 10  # moments a second
PLANE = (-16.0, 44.0, -6.0, 8.0)  # metres: the street the map covers
CELLS = (120, 28)  # half a metre a cell
KERB, LANE, FAR = 0.0, 2.2, 5.8  # the near pavement's edge, the lane's near and far edges
CAR_Y = 4.0  # the car's middle line
CAR_LENGTH, CAR_WIDTH = 4.3, 1.8
EYE_SPREAD = 0.7  # each eye this far from the middle line, at the car's front
PIXELS = 256
HALF_VIEW = np.radians(70.0)
SUB = 16  # rays a cell: a cell takes in the light across its width
SIGHT = 40.0
CHILD_RADIUS = 0.28
CRUISE = 30 / 3.6

# the street's parked vehicles: name, x from, x to, y from, y to
VEHICLES = (("van", 20.0, 26.0, 0.25, 2.1), ("car", 28.4, 32.6, 0.3, 2.0))
# what a cell of an eye sees: the street, the child, a vehicle
GROUND, CHILD, VAN, CAR = 0, 1, 2, 3
THINGS = {"van": VAN, "car": CAR}


def angles() -> np.ndarray:
    """The ray angles of every cell's sub-rays, (PIXELS, SUB), left (positive) to right."""
    edges = np.linspace(HALF_VIEW, -HALF_VIEW, PIXELS + 1)
    width = edges[1] - edges[0]
    return np.asarray(edges[:-1, None] + width * (np.arange(SUB)[None, :] + 0.5) / SUB)


ANGLES = angles()
CENTRES = ANGLES.mean(axis=1)


def eyes(front: float) -> tuple[np.ndarray, np.ndarray]:
    """The left and right eye's places for a car whose front is at ``front``."""
    return np.array([front, CAR_Y + EYE_SPREAD]), np.array([front, CAR_Y - EYE_SPREAD])


def _box_hit(origin: np.ndarray, d: np.ndarray, box: tuple[float, float, float, float]
             ) -> np.ndarray:
    """The distance along rays ``d`` (n, 2, unit) from ``origin`` to a box, inf where missed."""
    x0, x1, y0, y1 = box
    t_low = np.full(len(d), -np.inf)
    t_high = np.full(len(d), np.inf)
    for axis, (lo, hi) in enumerate(((x0, x1), (y0, y1))):
        with np.errstate(divide="ignore", invalid="ignore"):
            a = (lo - origin[axis]) / d[:, axis]
            b = (hi - origin[axis]) / d[:, axis]
        flat = np.abs(d[:, axis]) < 1e-12
        inside = lo <= origin[axis] <= hi
        near = np.where(flat, -np.inf if inside else np.inf, np.minimum(a, b))
        far = np.where(flat, np.inf if inside else -np.inf, np.maximum(a, b))
        t_low, t_high = np.maximum(t_low, near), np.minimum(t_high, far)
    hit = (t_low <= t_high) & (t_high > 0)
    return np.where(hit, np.maximum(t_low, 0.0), np.inf)


def _circle_hit(origin: np.ndarray, d: np.ndarray, centre: np.ndarray, r: float) -> np.ndarray:
    oc = origin - centre
    b = d @ oc
    c = oc @ oc - r * r
    disc = b * b - c
    t = -b - np.sqrt(np.maximum(disc, 0.0))
    return np.where((disc >= 0) & (t > 0), t, np.inf)


def look(eye: np.ndarray, child: np.ndarray | None, vehicles=VEHICLES
         ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """What one eye sees: each cell's share of the child, its share of each vehicle kind and its
    nearest distance. Returns (child share (PIXELS,), what (PIXELS,) the kind most of the cell
    sees, depth (PIXELS,) metres to the nearest thing, ``SIGHT`` where the cell sees the street)."""
    rays = ANGLES.reshape(-1)
    d = np.stack([np.cos(rays), np.sin(rays)], axis=1)
    near = np.full(len(d), np.inf)
    kind = np.full(len(d), GROUND)
    for name, *box in vehicles:
        t = _box_hit(eye, d, tuple(box))
        closer = t < near
        near[closer], kind[closer] = t[closer], THINGS[name]
    if child is not None:
        t = _circle_hit(eye, d, np.asarray(child, dtype=float), CHILD_RADIUS)
        closer = t < near
        near[closer], kind[closer] = t[closer], CHILD
    seen = near < SIGHT
    kind = np.where(seen, kind, GROUND)
    near = np.where(seen, near, SIGHT)
    # the child is cut where a ray beside its figure meets a vehicle nearer than the child: part
    # of the child may lie behind it
    on = np.flatnonzero(kind == CHILD)
    cut = False
    if len(on):
        beside = np.array([on[0] - 1, on[-1] + 1])
        beside = beside[(beside >= 0) & (beside < len(kind))]
        cut = bool(((kind[beside] >= VAN) & (near[beside] < near[on].min() + CHILD_RADIUS)).any())
    kind, near = kind.reshape(PIXELS, SUB), near.reshape(PIXELS, SUB)
    share = (kind == CHILD).mean(axis=1)
    counts = np.stack([(kind == k).sum(axis=1) for k in (GROUND, CHILD, VAN, CAR)], axis=1)
    what = counts.argmax(axis=1)
    what = np.where(share > 0, CHILD, what)  # a cell with any of the child shows it
    if cut:
        share = -share  # a cut figure: the eye sees the child and gives no place for it
    return share, what, near.min(axis=1)


def bearing(share: np.ndarray) -> float | None:
    """Where the child lies in one eye's strip, as an angle: the middle of its share over the
    cells, to a fraction of a cell. None where the eye sees under half a cell of it, or where the
    edge of its view or a vehicle cuts it (``look`` gives a cut child's shares negative)."""
    if (share < 0).any():  # a vehicle covers part of the child
        return None
    total = float(share.sum())
    if total < 0.5 or share[0] > 0 or share[-1] > 0:  # too little, or cut by the view's edge
        return None
    return float((share * CENTRES).sum() / total)


def triangulate(left: np.ndarray, a: float, right: np.ndarray, b: float) -> np.ndarray | None:
    """The place where the two eyes' rays at angles ``a`` and ``b`` meet, ahead of both."""
    da, db = np.array([np.cos(a), np.sin(a)]), np.array([np.cos(b), np.sin(b)])
    m = np.array([da, -db]).T
    if abs(np.linalg.det(m)) < 1e-6:
        return None
    s, u = np.linalg.solve(m, right - left)
    if s <= 0 or u <= 0:
        return None
    return np.asarray(left + s * da)


def sees(front: float, points: np.ndarray, vehicles=VEHICLES) -> np.ndarray:
    """Which of ``points`` both eyes see: inside both views, within sight, not behind a parked
    vehicle."""
    points = np.atleast_2d(np.asarray(points, dtype=float))
    out = np.ones(len(points), dtype=bool)
    for eye in eyes(front):
        d = points - eye
        dist = np.hypot(d[:, 0], d[:, 1])
        out &= (np.abs(np.arctan2(d[:, 1], d[:, 0])) < HALF_VIEW) & (dist < SIGHT)
        unit = d / np.maximum(dist, 1e-9)[:, None]
        for _, *box in vehicles:
            out &= ~(_box_hit(eye, unit, tuple(box)) < dist)
    return out


@dataclass
class Eyes:
    """One moment of both eyes: each strip, and the child's place from the two."""

    left: tuple[np.ndarray, np.ndarray, np.ndarray]
    right: tuple[np.ndarray, np.ndarray, np.ndarray]
    report: np.ndarray | None = field(default=None)


def sense(front: float, child: np.ndarray | None, vehicles=VEHICLES) -> Eyes:
    """Both eyes at a car front ``front``, and the child's place where both find it."""
    l_eye, r_eye = eyes(front)
    left, right = look(l_eye, child, vehicles), look(r_eye, child, vehicles)
    a, b = bearing(left[0]), bearing(right[0])
    place = None if a is None or b is None else triangulate(l_eye, a, r_eye, b)
    return Eyes(left, right, place)


# -- people


def walk(start: np.ndarray, velocity: np.ndarray, moments: int, *, stop_at: int | None = None,
         stop_y: float | None = None, turn: tuple[int, np.ndarray] | None = None) -> np.ndarray:
    """A walk from ``start`` at ``velocity`` (metres a second): it stops from moment ``stop_at``
    on, or where it reaches ``stop_y``; a turn gives it a new velocity at a moment."""
    out = np.zeros((moments, 2))
    place, v = np.asarray(start, dtype=float).copy(), np.asarray(velocity, dtype=float).copy()
    for t in range(moments):
        out[t] = place
        if turn is not None and t == turn[0]:
            v = np.asarray(turn[1], dtype=float)
        if stop_at is not None and t >= stop_at:
            v = np.zeros(2)
        step = v / HZ
        if stop_y is not None and v[1] and (place[1] - stop_y) * (place[1] + step[1] - stop_y) <= 0:
            place = place + step * (stop_y - place[1]) / step[1]
            v = np.zeros(2)
            continue
        place = place + step
    return out


def wanderer(rng: np.random.Generator, moments: int = 8 * HZ) -> np.ndarray:
    """Someone walking about an empty street, for the map to watch: mostly straight on, one in
    six stops on the way and one in six turns once; the walk stays on the street."""
    what = rng.choice(3, p=[2 / 3, 1 / 6, 1 / 6])
    while True:
        start = np.array([rng.uniform(0.0, 40.0), rng.uniform(-3.5, 7.5)])
        angle = rng.uniform(-np.pi, np.pi)
        speed = rng.uniform(0.8, 2.4)
        v = speed * np.array([np.cos(angle), np.sin(angle)])
        stop = int(rng.integers(15, 60)) if what == 1 else None
        a2 = angle + rng.choice([-1, 1]) * rng.uniform(0.5, 1.5)
        turn = ((int(rng.integers(15, 60)), speed * np.array([np.cos(a2), np.sin(a2)]))
                if what == 2 else None)
        path = walk(start, v, moments, stop_at=stop, turn=turn)
        inside = ((path[:, 0] > PLANE[0] + 0.5) & (path[:, 0] < PLANE[1] - 0.5)
                  & (path[:, 1] > PLANE[2] + 0.5) & (path[:, 1] < PLANE[3] - 0.5))
        if inside.all():
            return path
