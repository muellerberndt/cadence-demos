"""The spider's body in MuJoCo: one continuing physical world, stepped one moment at a time.

The brain answers twenty-four ``decrease / hold / increase`` commands each moment, one per joint
(hip0, lift0, knee0, hip1, lift1, knee1, ...; legs L1..L4 then R1..R4). A command
sets that joint's servo setpoint to the low or high end of the joint's range, ``hold`` keeps the
setpoint; the physics then runs ``SUBSTEPS`` steps of ``TIMESTEP``. Between the brain's answer
and the joints there is no controller: no gait, phase, oscillator or inverse kinematics. The
servo's torque bound, the joint ranges, gravity, friction and the legs' collisions are the
world's.

Nothing resets the body. A body that has fallen lies there until its own legs get it up; the
only change of place is the recentre beyond ``ARENA_RADIUS``, which moves the body back over the
origin with its pose, velocity and heading kept (the floor is an endless plane, so nothing it
touches changes).

The arena is the world's ground, not the body: ``flat`` is MuJoCo's plane at z = 0, the founder's
world bit for bit; ``hills`` is a fixed rolling terrain, the sum of four long waves (``HILLS``,
about ±6 cm), and ``steep`` the same waves ``STEEP_FACTOR`` times as high
(about ±15 cm); ``rocks`` is
level with angular rocks lying on it, blocks and spikes 2 to 8 cm high, boulders up to 18 cm and
giants up to 60 cm, and level
plateaus up to 40 cm high with ramps all round, bare or of rock with rocks on them (``ROCK_*``).
On a terrain the floor is a MuJoCo height field sampled from those waves every ``TERRAIN_STEP``
over a square around the body; the body tilts, slips and climbs on it by MuJoCo's contacts, and
nothing else (no slope force, no height sense). The model's digest is the body's (``model.py``,
on the plane); the arena is named beside it in every save. A recentre on a terrain moves the
ground with the body (``offset``, the world point under the field's centre), by whole grid steps,
so the ground under the feet is the same before and after.

Shrubs (``SHRUB_*``), none, some or many, stand on any arena: the world's too, and not the body's.
Each is one fixed solid geom among drawn leaves, at a fixed point of the terrain, so a recentre
moves them with the ground. With none the model is the arena's alone, the founder's bit for bit.

Continuation: ``state_dict`` saves MuJoCo's full integration state (``mjSTATE_INTEGRATION``:
time, positions, velocities, actuator state, the solver's warm start and the controls, which
are the setpoints) with the model's digest; ``restore`` refuses a state from another model. On
the same machine and MuJoCo version the continued world is bit-identical to the uninterrupted
one (``tests/test_body.py``).
"""

from __future__ import annotations

import math
import re

import mujoco
import numpy as np
from scipy.spatial import ConvexHull

from .model import (DT, HIP_RANGE, JOINTS, KNEE_RANGE, LIFT_RANGE, LEG_NAMES, LEGS, MODEL_DIGEST, MODEL_XML,
                    TIMESTEP, FOOT_RADIUS)

SUBSTEPS = round(DT / TIMESTEP)
ARENA_RADIUS = 10.0
TOUCH_LEAN = math.radians(40)             # a ground face whose normal leans more than this from the vertical is an
                                          # obstacle to a touch, not a floor: the steep arena leans at most 20 degrees
TOUCHES = LEGS + 1                        # a touch per leg and one for the body's front
SIGHT_RANGE = 1.5                         # m from the torso's centre: what the sight reaches, chosen; the legs reach about 0.45
SIGHT_EDGES = (0, 15, 45, 90, 180)        # degrees off the heading: four sectors on the left, the same four on the right,
                                          # narrow ahead, where a small turn decides
SIGHTS = 2 * (len(SIGHT_EDGES) - 1)
SIGHT_STEP = 0.02                         # m between the ground's samples along a ray of the sight
SIGHT_RUN = 3                             # steps over which the ground must rise steeper than TOUCH_LEAN to be seen: 5 cm
                                          # in 6, so the low rocks, which pass under the body, are overlooked
SIGHT_RAYS = 5                            # degrees between the rays over the ground
RESTORE_SUNK = 0.01                       # m: a restored body deeper in the ground than this lies on a ground laid
                                          # since the save (a body at rest sinks under a millimetre), and is raised
# The hills: (wavelength m, direction rad, amplitude m, phase rad) of each long wave over the
# world's x, y; their sum is the ground's height. Fixed,
# the same world for every life: up to about 6 cm either way, slopes mostly under 0.11.
HILLS = ((2.4, 0.35, 0.022, 0.3), (1.7, 2.0, 0.015, 1.1), (3.1, 3.6, 0.016, 2.0), (1.3, 1.13, 0.009, 0.7))
# The steep hills: the same waves at STEEP_FACTOR times the amplitude, about 15 cm either way, higher
# than the torso rides. Chosen on the owner's ask (2026-11-16) over 1.5, from a
# reading on body eab70bddbcdbbdda (six places, 300 moments each): at 1.5 a body holding its joints
# stood at 6 of 6 places, at 2.0 to 3.0 at 3 of 6 (on a crest the belly lies on the ground), and
# random commands kept it upright throughout at every height; slopes at 2.5 are 0.16 in the median
# and up to 0.36.
STEEP_FACTOR = 2.5
STEEP = tuple((w, d, round(STEEP_FACTOR * a, 4), ph) for w, d, a, ph in HILLS)
TERRAINS = {"hills": HILLS, "steep": STEEP}
# The rocks: level ground with rocks lying on it. The plane is cut into square cells ROCK_CELL a
# side; a fixed hash of the cell (``_grain``, the same in every life) says whether it holds
# a rock (ROCK_SHARE of them do) and its shape, wholly inside a circle of its radius inside the cell.
# Most rocks are small (ROCK_HEIGHT high, within ROCK_RADIUS), ROCK_BIG of them boulders
# (ROCK_BIG_HEIGHT, ROCK_BIG_RADIUS). A rock is convex: ROCK_FACETS flanks round it, turned
# unevenly (ROCK_JITTER of a flank's turn), each a plane rising from its own foot (ROCK_FOOT of the
# radius out), and a crown of as many upper facets between them, each falling from near the rock's
# height at its own slope. A block (most) has flanks at its own slope (ROCK_SLOPE, rise per run),
# a gentle crown (ROCK_CROWN) and is cut by a top tilted down by up to ROCK_TILT of its height on one side; a spike (ROCK_SPIKE of them) rises from feet
# round a point set off the centre by up to ROCK_APEX of the radius, steep enough to meet there at
# its height: a peak. Every rock is narrowed across an axis of its own to between ROCK_STRETCH
# and all of its length, so it is long, not round. No rock lies within ROCK_CLEAR of the terrain's origin, so a body is born on
# level ground. Chosen, not measured (2026-11-16, on the owner's ask): the body stands with its
# belly about 3.4 cm above the floor (the abdomen) and lifts a foot up to about 40 cm, so the low
# rocks pass under it, the high ones must be climbed and the boulders climbed or walked round; the
# cell is about a body's span. Over them lies a second lattice of cells ROCK_GIANT_CELL a side,
# ROCK_GIANT_SHARE of them holding a giant (ROCK_GIANT_HEIGHT, ROCK_GIANT_RADIUS) of the same make,
# taller and wider than the body: walked round, or climbed where it is low. The ground is the
# higher of the two lattices' rocks. Under them lies a third lattice of cells ROCK_PLATEAU_CELL a
# side, starting at ROCK_PLATEAU_SHIFT, ROCK_PLATEAU_SHARE of them raised: a plateau of the same angular outline
# (ROCK_PLATEAU_HEIGHT), its level top reaching ROCK_PLATEAU_TOP from its centre on every side,
# with ramps all round at a slope a body can climb (ROCK_PLATEAU_SLOPE) and its radius wide enough
# that none is cut. ROCK_PLATEAU_ROCKY of them are of rock, the small rocks lying on them as on
# the floor; the rest are bare, no rock reaching their foot, and no giant reaches any plateau's. The
# ground is the plateau's height plus the rocks'.
ROCK_CELL = 0.6
ROCK_SHARE = 0.65
ROCK_HEIGHT = (0.02, 0.08)
ROCK_RADIUS = (0.08, 0.2)
ROCK_BIG = 0.15
ROCK_BIG_HEIGHT = (0.08, 0.18)
ROCK_BIG_RADIUS = (0.2, 0.29)
ROCK_SPIKE = 0.3
ROCK_FACETS = 8
ROCK_JITTER = 0.35
ROCK_FOOT = (0.55, 0.8)                   # of the radius: a flank's foot, so every corner stays inside it
ROCK_SLOPE = (1.5, 4.0)
ROCK_TILT = 0.5
ROCK_CROWN = (0.2, 0.9)                   # a block's crown: its upper facets' slopes, gentler than its flanks
ROCK_APEX = 0.15
ROCK_STRETCH = 0.55                       # the narrowest a rock is across its long axis, of its length
ROCK_CLEAR = 0.7
ROCK_GIANT_CELL = 3.0                    # the giants: a second, coarser lattice of cells
ROCK_GIANT_SHARE = 0.4
ROCK_GIANT_HEIGHT = (0.2, 0.6)           # taller than the body (its torso rides about 10 cm up)
ROCK_GIANT_RADIUS = (0.5, 1.2)           # wider than its legs' span (about 0.9 m)
ROCK_PLATEAU_CELL = 26.0                 # the plateaus: a third lattice, raised ground, level on top and bare
ROCK_PLATEAU_SHARE = 0.6
ROCK_PLATEAU_HEIGHT = (0.15, 0.4)        # its top, above the floor: higher than the torso rides
ROCK_PLATEAU_TOP = (4.0, 7.0)            # its top's reach from the centre per facet: 8 m across at least, 9 times the legs' span
ROCK_PLATEAU_SHIFT = (-16.0, -11.0)      # where the plateaus' lattice starts: chosen to bring a plateau of rock beside the live body
ROCK_PLATEAU_ROCKY = 0.5                 # the share of plateaus of rock: grey, with the small rocks lying on them
ROCK_PLATEAU_STRETCH = 0.8               # its narrowest across its length
ROCK_PLATEAU_SLOPE = (0.3, 0.5)          # its ramps, rise per run (17 to 32 degrees across the stretch): to be climbed
# The rocks' floor rolls: long waves under everything, the hills' waves at ROCK_HILLS_STRETCH times
# their length, each a (1 + cos) so the valleys lie at 0 and the crests no higher than the sum of
# ROCK_HILLS_HEIGHT's amplitudes, below the lowest plateau's top. A plateau rises out of them: where
# its surface is above the hills it is the ground, so its top stays level and its ramps run down
# into the hillside. The rocks lie on whichever is higher. Chosen, not measured (2026-11-17, on the
# owner's ask): crests up to 14 cm over valleys 5 to 12 m apart, slopes under 0.1.
ROCK_HILLS_STRETCH = 2.0
ROCK_HILLS_HEIGHT = 0.07                  # m: the waves' amplitudes summed, half the crest's height
ROCK_HILLS = tuple((ROCK_HILLS_STRETCH * w, d, round(ROCK_HILLS_HEIGHT * a / sum(h[2] for h in HILLS), 5), ph)
                   for w, d, a, ph in HILLS)
ROCK_STEP = 0.01                          # m between the field's samples on the rocks: the edges stay sharp
ROCKY = ("rocks",)
# The boulders (2026-12-22, the owner's choice, in place of the ledges): level ground with heaps of rock lying on
# it, one heap or none in each cell of a lattice. A heap is one great stone and up to BOULDER_PIECES - 1 smaller
# ones leant against its flanks, so that the great one can be climbed by them. A stone is the convex hull of a ring
# of points on the ground and a rounded cap above it (``_stone``), broken by BOULDER_CUTS flat faces leaning upward, as
# a split rock is, and cut level just under the ground; its flank meets the ground at BOULDER_FOOT. Near the terrain's
# origin (where a life on it was born) the heaps are single, low and gentle stones; with the distance from it they grow
# higher, steeper and gather more stones, up to BOULDER_HEIGHT[1] from BOULDER_REACH on. (The first stones, rounds sunk
# into the ground, met it nearly upright: too steep for the spider, the owner found, the same day.) Each stone is a MuJoCo mesh geom of the
# world, as a shrub is a geom: its hull is the solid the body meets (no height field and its samples), and the page
# draws the same hull. All chosen, not measured; a fixed world, the same in every life.
BOULDER_CELL = 5.0                        # m: the lattice's cell
BOULDER_SHARE = 0.6                       # the share of cells that hold a heap
BOULDER_HEIGHT = (0.06, 1.2)              # m: the top of a heap near the origin, and the highest from BOULDER_REACH on
BOULDER_REACH = 30.0                      # m from the origin at which the heaps may be as high as they come
BOULDER_CLEAR = 1.5                       # m: no stone reaches nearer than this to the origin, where a body is born
BOULDER_PIECES = 4                        # the most stones of a heap
BOULDER_POINTS = 30                       # the points of a stone's rounded cap
BOULDER_ROUGH = 0.12                      # how far a point lies in or out, of the stone's height
BOULDER_CUTS = 4                          # the flat breaks of a stone
BOULDER_SINK = 0.02                       # m: a stone's foot, cut level this far under the ground
BOULDER_FOOT = (25.0, 50.0)               # degrees: a stone's flank where it meets the ground across it, near the
                                          # origin and from BOULDER_REACH on; above, it rounds over to its top
BOULDER_SPREAD = 1.25                     # a stone's half width on the ground, of its height over tan(foot)
BOULDER_CAP = 0.55                        # the rounded cap's width, of the ring's on the ground
BOULDER_RING = 14                         # the points of the ring on the ground
BOULDER_SEEN = 0.05                       # m: a stone at least this high is an obstacle to the sight
BOULDER_FRICTION = "0.8 0.005 0.0001"     # the floor's: rock is ground
BOULDER_LAYER = 6                         # the boulders' draws lie apart from the rocks', the shrubs' and the prey's
BOULDERY = ("boulders",)
RETIRED_ARENAS = {"ledges": "boulders"}   # a retired arena, and the one a life saved on it continues on
ARENAS = ("flat",) + tuple(TERRAINS) + ROCKY + BOULDERY   # the ground: the plane z = 0 (the founder), or a terrain
FIELDED = tuple(TERRAINS) + ROCKY       # the arenas whose ground is a height field
PLANES = ("flat",) + BOULDERY            # the arenas on the plane (the boulders lie on it as geoms of their own)
_WAVES = {name: np.array([(2 * math.pi / w * math.cos(d), 2 * math.pi / w * math.sin(d), a, ph) for w, d, a, ph in waves])
          for name, waves in TERRAINS.items()}
TERRAIN_STEP = 0.05                       # m between the height field's samples (chosen: the shortest wave is 1.3 m)
TERRAIN_HALF = 12.0                       # m: the field covers the square of this half side around its centre, the
                                          # arena's 5 m and a body's legs beyond it
TERRAIN_BASE = 0.1                        # m of solid under the field's lowest point


def _samples(arena: str) -> int:
    return round(2 * TERRAIN_HALF / terrain_step(arena)) + 1


def _grain(i: np.ndarray, j: np.ndarray) -> np.ndarray:
    """A fixed draw for lattice node ``i``, ``j``, in -1..1 (the rocks' hash): a hash of the two
    integers, the same on every machine and in every life."""
    with np.errstate(over="ignore"):              # the hash wraps around 2**64 by design
        h = (np.asarray(i).astype(np.int64).astype(np.uint64) * np.uint64(0x9E3779B97F4A7C15)
             ^ np.asarray(j).astype(np.int64).astype(np.uint64) * np.uint64(0xC2B2AE3D27D4EB4F))
        h ^= h >> np.uint64(29)
        h = h * np.uint64(0xBF58476D1CE4E5B9)
        h ^= h >> np.uint64(32)
    return (h >> np.uint64(11)).astype(np.float64) / float(1 << 53) * 2.0 - 1.0


def terrain_step(arena: str) -> float:
    """Metres between the height field's samples."""
    return ROCK_STEP if arena in ROCKY else TERRAIN_STEP


SMALL, GIANT, PLATEAU = 0, 1, 2           # the rocks' lattices
GIANT_ROW = 1 << 40                      # a lattice's draws lie this far along j times its number: its own


def _rock_draws(i, j, layer: int = SMALL) -> np.ndarray:
    """Forty-eight fixed draws in 0..1 for cell ``i``, ``j`` of lattice ``layer``: ``_grain``'s
    hash at nodes ``48 i + k``, ``j + layer * GIANT_ROW``."""
    i, j = np.asarray(i, dtype=np.int64), np.asarray(j, dtype=np.int64) + layer * GIANT_ROW
    return np.stack([(_grain(48 * i + k, j) + 1.0) / 2.0 for k in range(48)])


def _shift(layer: int) -> tuple[float, float]:
    """Where lattice ``layer``'s cell 0, 0 starts: the plateaus' shifted, the rocks' at the origin."""
    return ROCK_PLATEAU_SHIFT if layer == PLATEAU else (0.0, 0.0)


def _off_plateaus(cx, cy, radius, giant: bool = False) -> np.ndarray:
    """Whether a rock at ``cx``, ``cy`` within ``radius`` may lie there: wholly off every bare
    plateau's foot, and a giant off every plateau's (a plateau lies within its own cell, so its
    neighbours are all that can reach it). A small rock may lie on a plateau of rock."""
    pi = np.floor((cx - ROCK_PLATEAU_SHIFT[0]) / ROCK_PLATEAU_CELL).astype(np.int64)
    pj = np.floor((cy - ROCK_PLATEAU_SHIFT[1]) / ROCK_PLATEAU_CELL).astype(np.int64)
    off = np.ones(np.shape(cx), dtype=bool)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            p = _rock_shape(pi + di, pj + dj, PLATEAU)
            off &= (p["height"] == 0) | (p["rocky"] & (not giant)) | (np.hypot(cx - p["cx"], cy - p["cy"]) >= p["radius"] + radius)
    return off


def _rock_shape(i, j, layer: int = SMALL) -> dict:
    """Cell ``i``, ``j``'s rock, every part of it: its centre, height (0: none), radius, its
    flanks' directions and feet and its crown's directions, slopes and rises (each
    ``ROCK_FACETS`` along the first axis), the flanks' slope, the top's lean
    and tilt, whether it is a spike and where its point lies; of lattice ``layer`` (``SMALL``,
    ``GIANT`` or ``PLATEAU``). The page draws the same rocks."""
    u = _rock_draws(i, j, layer)
    i, j = np.asarray(i, dtype=np.int64), np.asarray(j, dtype=np.int64)
    if layer == GIANT:
        cell, share = ROCK_GIANT_CELL, ROCK_GIANT_SHARE
        (low, high), (near, far) = ROCK_GIANT_HEIGHT, ROCK_GIANT_RADIUS
    elif layer == PLATEAU:
        cell, share, (low, high) = ROCK_PLATEAU_CELL, ROCK_PLATEAU_SHARE, ROCK_PLATEAU_HEIGHT
    else:
        cell, share, big = ROCK_CELL, ROCK_SHARE, u[10] < ROCK_BIG
        low, high = np.where(big, ROCK_BIG_HEIGHT[0], ROCK_HEIGHT[0]), np.where(big, ROCK_BIG_HEIGHT[1], ROCK_HEIGHT[1])
        near, far = np.where(big, ROCK_BIG_RADIUS[0], ROCK_RADIUS[0]), np.where(big, ROCK_BIG_RADIUS[1], ROCK_RADIUS[1])
    height = low + u[1] * (high - low)
    narrow = ROCK_STRETCH + u[45] * (1.0 - ROCK_STRETCH)
    if layer == PLATEAU:                  # its top's reach chosen, its ramps added, its radius around both
        narrow = ROCK_PLATEAU_STRETCH + u[45] * (1.0 - ROCK_PLATEAU_STRETCH)
        ramp = ROCK_PLATEAU_SLOPE[0] + u[6] * (ROCK_PLATEAU_SLOPE[1] - ROCK_PLATEAU_SLOPE[0])
        top = ROCK_PLATEAU_TOP[0] + u[13:13 + ROCK_FACETS] * (ROCK_PLATEAU_TOP[1] - ROCK_PLATEAU_TOP[0])
        level = top / narrow + height / ramp                 # each flank's foot, in the stretched frame
        radius = 1.25 * level.max(axis=0)                    # beyond every corner of the jittered facets
    else:
        radius = near + u[2] * (far - near)
    sx, sy = _shift(layer)
    cx = sx + i * cell + radius + u[3] * (cell - 2 * radius)
    cy = sy + j * cell + radius + u[4] * (cell - 2 * radius)
    there = (u[0] < share) & (np.hypot(cx, cy) - (radius if layer else 0.0) >= ROCK_CLEAR)   # a large one's whole foot clear
    if layer != PLATEAU:
        there &= _off_plateaus(cx, cy, radius, layer == GIANT)
    k = np.arange(ROCK_FACETS).reshape((-1,) + (1,) * np.ndim(i))
    angle = 2 * np.pi * u[5] + 2 * np.pi * (k + ROCK_JITTER * (u[21:21 + ROCK_FACETS] - 0.5)) / ROCK_FACETS
    foot = radius * (ROCK_FOOT[0] + u[13:13 + ROCK_FACETS] * (ROCK_FOOT[1] - ROCK_FOOT[0]))
    spike = u[9] < ROCK_SPIKE
    slope = np.where(spike, 1.05 * height / foot.min(axis=0), ROCK_SLOPE[0] + u[6] * (ROCK_SLOPE[1] - ROCK_SLOPE[0]))
    reach, turn = ROCK_APEX * radius * u[11], 2 * np.pi * u[12]
    crown = np.where(spike, slope, ROCK_CROWN[0] + u[29:29 + ROCK_FACETS] * (ROCK_CROWN[1] - ROCK_CROWN[0]))
    upper = angle + np.pi / ROCK_FACETS
    rise = height * (0.85 + 0.15 * u[37:37 + ROCK_FACETS])
    tilt = np.where(spike, 0.0, ROCK_TILT * u[8])
    rocky = np.zeros_like(spike)
    if layer == PLATEAU:                  # level-topped, ramped all round, never a spike
        rocky = spike = u[9] < ROCK_PLATEAU_ROCKY     # the spike's draw names a plateau of rock
        spike, foot, slope = np.zeros_like(spike), level, ramp
        crown, rise, tilt = np.zeros_like(crown), np.broadcast_to(height, rise.shape), np.zeros_like(tilt)
    return {"cx": cx, "cy": cy, "height": np.where(there, height, 0.0), "radius": radius,
            "nx": np.cos(angle), "ny": np.sin(angle), "foot": foot, "slope": slope,
            "ux": np.cos(upper), "uy": np.sin(upper), "crown": crown,
            "rise": rise,
            "axis": 2 * np.pi * u[44], "narrow": narrow,
            "lean": 2 * np.pi * u[7], "tilt": tilt, "spike": spike,
            "apex_x": np.where(spike, reach * np.cos(turn), 0.0), "apex_y": np.where(spike, reach * np.sin(turn), 0.0),
            "rocky": rocky}


def rock(i, j) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """The rock of cell ``i``, ``j`` (the cell's corner at ``i * ROCK_CELL``, ``j * ROCK_CELL``):
    its centre x and y, its height (its highest point; 0 for a cell without one) and the radius
    it lies within."""
    r = _rock_shape(i, j)
    return r["cx"], r["cy"], r["height"], r["radius"]


def _rock_surface(r: dict, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """The ground of rock(s) ``r`` (``_rock_shape``'s parts, each broadcast with ``x``, ``y``) at
    ``x``, ``y``: its flanks, crown and top, 0 off it."""
    dx, dy = x - r["cx"], y - r["cy"]
    ax, ay = np.cos(r["axis"]), np.sin(r["axis"])
    along, across = ax * dx + ay * dy, (-ay * dx + ax * dy) / r["narrow"]   # the rock's own frame, widened across
    px, py = along - r["apex_x"], across - r["apex_y"]                      # from the flanks' centre
    h = r["height"] * (1.0 - r["tilt"] * (1.0 + (np.cos(r["lean"]) * dx + np.sin(r["lean"]) * dy) / r["radius"]) / 2.0)
    for k in range(ROCK_FACETS):
        h = np.minimum(h, r["slope"] * (r["foot"][k] - (r["nx"][k] * px + r["ny"][k] * py)))
        h = np.minimum(h, r["rise"][k] - r["crown"][k] * (r["ux"][k] * px + r["uy"][k] * py))
    inside = (r["height"] > 0) & (np.hypot(dx, dy) < r["radius"])
    return np.where(inside, np.maximum(h, 0.0), 0.0)


_SHAPES: dict = {}                       # each cell's rock, once drawn: a pure function of its lattice and cell


def _cached_shape(i: np.ndarray, j: np.ndarray, layer: int) -> dict:
    """``_rock_shape`` of cells ``i``, ``j``, each drawn once and kept: the same values, without
    drawing a cell's rock and its plateau neighbours again at every moment's ground lookup."""
    keys = list(zip(i.tolist(), j.tolist()))
    missing = [k for k in keys if (layer,) + k not in _SHAPES]
    if missing:
        if len(_SHAPES) > 200_000:
            _SHAPES.clear()
        mi, mj = np.array(missing, dtype=np.int64).T
        drawn = _rock_shape(mi, mj, layer)
        for n, (a, b) in enumerate(missing):
            _SHAPES[(layer, a, b)] = {name: v[..., n] for name, v in drawn.items()}
    rows = [_SHAPES[(layer,) + k] for k in keys]
    return {name: np.stack([row[name] for row in rows], axis=-1) for name in rows[0]}


def _rock_hills(x, y) -> np.ndarray:
    """The rocks' rolling floor at ``x``, ``y``: each of ``ROCK_HILLS``' waves as amplitude times
    (1 + cos), 0 in the deepest valley."""
    h = np.zeros(np.broadcast(x, y).shape)
    for w, d, a, ph in ROCK_HILLS:
        k = 2 * math.pi / w
        h = h + a * (1.0 + np.cos(k * math.cos(d) * x + k * math.sin(d) * y + ph))
    return h


def _rocks_height(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """The rocks' ground under ``x``, ``y``: per point the higher of the hills and its plateau
    (0 off one), plus the higher of its cells' rocks, small and giant (0 off them)."""
    h = {}
    for layer, cell in ((SMALL, ROCK_CELL), (GIANT, ROCK_GIANT_CELL), (PLATEAU, ROCK_PLATEAU_CELL)):
        sx, sy = _shift(layer)
        i, j = np.floor((x - sx) / cell).astype(np.int64), np.floor((y - sy) / cell).astype(np.int64)
        cells, inverse = np.unique(np.stack([i.reshape(-1), j.reshape(-1)]), axis=1, return_inverse=True)
        r = {name: v[..., inverse.reshape(-1)] for name, v in _cached_shape(cells[0], cells[1], layer).items()}
        h[layer] = _rock_surface(r, x.reshape(-1), y.reshape(-1))
    under = np.maximum(_rock_hills(x.reshape(-1), y.reshape(-1)), h[PLATEAU])
    return (under + np.maximum(h[SMALL], h[GIANT])).reshape(x.shape)


def _rocks_field(xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
    """``_rocks_height`` over the lattice ``xs`` (columns) by ``ys`` (rows), rock by rock over its
    own patch only: the same heights, without visiting the bare ground under every rock's law."""
    field, plateaus = np.zeros((ys.size, xs.size)), _rock_hills(xs[None, :], ys[:, None])   # the plateaus rise out of the hills
    for layer, cell in ((SMALL, ROCK_CELL), (GIANT, ROCK_GIANT_CELL), (PLATEAU, ROCK_PLATEAU_CELL)):
        sx, sy = _shift(layer)
        i, j = np.meshgrid(np.arange(math.floor((xs[0] - sx) / cell) - 1, math.floor((xs[-1] - sx) / cell) + 2),
                           np.arange(math.floor((ys[0] - sy) / cell) - 1, math.floor((ys[-1] - sy) / cell) + 2))
        _lay_rocks(plateaus if layer == PLATEAU else field, _rock_shape(i.reshape(-1), j.reshape(-1), layer), xs, ys)
    return plateaus + field


def _lay_rocks(field: np.ndarray, shape: dict, xs: np.ndarray, ys: np.ndarray) -> None:
    """Raise ``field`` (rows ``ys`` by columns ``xs``) to each of ``shape``'s rocks, over its patch."""
    for n in np.flatnonzero(shape["height"] > 0):
        r = {name: v[..., n] for name, v in shape.items()}
        c0, c1 = np.searchsorted(xs, [r["cx"] - r["radius"], r["cx"] + r["radius"]])
        r0, r1 = np.searchsorted(ys, [r["cy"] - r["radius"], r["cy"] + r["radius"]])
        if c1 > c0 and r1 > r0:                                             # the rock lies (partly) in the field
            r = {name: (v[:, None, None] if np.ndim(v) else v) for name, v in r.items()}
            field[r0:r1, c0:c1] = np.maximum(field[r0:r1, c0:c1], _rock_surface(r, xs[None, c0:c1], ys[r0:r1, None]))


def _stone(rng: np.random.Generator, cx: float, cy: float, top: float, foot: float, turn: float) -> dict:
    """One stone, its hull's ``points`` (n, 3) and ``faces`` (m, 3, outward counter-clockwise) in the terrain's
    frame, its hull's ``planes`` (m, 4: n.p + d <= 0 inside), its ground outline ``foot`` (k, 2, counter-clockwise),
    its ``top`` and a ``tone`` for the drawing. Its shape: the hull of a ring of points on the ground, an oval
    ``BOULDER_SPREAD`` times as wide as the height over tan(``foot``), and of a rounded cap ``BOULDER_CAP`` as wide as the
    ring rising to ``top`` over it; so its flank meets the ground at about ``foot`` degrees and rounds over above.
    Each point drawn in or out by up to ``BOULDER_ROUGH`` of the stone's height, then broken by ``BOULDER_CUTS`` faces."""
    across = BOULDER_SPREAD * top / math.tan(math.radians(foot)) * (1 + 0.25 * rng.random())   # the ring's half width
    wide = across / (0.65 + 0.3 * rng.random())                                                 # and its half length
    ring = BOULDER_RING
    angle = 2 * math.pi * (np.arange(ring) + 0.3 * rng.random(ring)) / ring
    shrink = 1 + BOULDER_ROUGH * top / across * (2 * rng.random(ring) - 1)
    base = np.stack([wide * shrink * np.cos(angle), across * shrink * np.sin(angle), np.full(ring, -BOULDER_SINK)], axis=1)
    k = np.arange(BOULDER_POINTS) + 0.5                          # the cap: the upper half of a round, Fibonacci points
    polar, around = np.arccos(1 - k / BOULDER_POINTS), math.pi * (1 + 5 ** 0.5) * k
    ways = np.stack([np.sin(polar) * np.cos(around), np.sin(polar) * np.sin(around), np.cos(polar)], axis=1)
    cap = ways * (BOULDER_CAP * wide, BOULDER_CAP * across, top)
    cap += BOULDER_ROUGH * top * (2 * rng.random((BOULDER_POINTS, 3)) - 1) * (1, 1, 0.5)
    p = np.concatenate([base, cap])
    for _ in range(BOULDER_CUTS):                                # a break: everything beyond a plane laid onto it
        a, b = 2 * math.pi * rng.random(), math.radians(35 + 50 * rng.random())   # its normal, leaning up: a face to step on
        normal = np.array([math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)])
        seen = p[p[:, 2] > 0] @ normal
        limit = seen.max() - (0.05 + 0.15 * rng.random()) * (seen.max() - seen.min())
        p -= np.maximum(p @ normal - limit, 0.0)[:, None] * normal
    c, s = math.cos(turn), math.sin(turn)
    p = np.stack([cx + p[:, 0] * c - p[:, 1] * s, cy + p[:, 0] * s + p[:, 1] * c, p[:, 2]], axis=1)
    p[:, 2] = np.maximum(p[:, 2], -BOULDER_SINK)                 # sunk, its foot cut level under the ground
    hull = ConvexHull(p)
    points = p[hull.vertices]
    index = np.full(len(p), -1)
    index[hull.vertices] = np.arange(len(hull.vertices))
    faces = index[hull.simplices]
    for f, (nx, ny, nz, _) in zip(faces, hull.equations):        # each face counter-clockwise seen from outside
        a, b, c3 = points[f]
        if np.dot(np.cross(b - a, c3 - a), (nx, ny, nz)) < 0:
            f[[1, 2]] = f[[2, 1]]
    foot = ConvexHull(points[:, :2])
    return {"points": points, "faces": faces, "planes": hull.equations, "foot": points[foot.vertices, :2],
            "top": float(points[:, 2].max()), "tone": float(rng.random()),
            "box": (float(points[:, 0].min()), float(points[:, 0].max()), float(points[:, 1].min()), float(points[:, 1].max()))}


_HEAPS: dict[tuple[int, int], list] = {}


def _heap(i: int, j: int) -> list:
    """Cell ``i``, ``j``'s stones (``_stone``'s), none where the cell holds no heap. Drawn from the cell; kept once drawn."""
    key = (i, j)
    if key in _HEAPS:
        return _HEAPS[key]
    rng = np.random.default_rng([i % 2 ** 32, j % 2 ** 32, BOULDER_LAYER])
    u = rng.random(8)
    stones = []
    cx, cy = (i + 0.5 + 0.4 * (u[1] - 0.5)) * BOULDER_CELL, (j + 0.5 + 0.4 * (u[2] - 0.5)) * BOULDER_CELL
    far = min(math.hypot(cx, cy) / BOULDER_REACH, 1.0)        # how far out: 0 at the origin, 1 from BOULDER_REACH on
    if u[0] < BOULDER_SHARE:
        top = BOULDER_HEIGHT[0] + (BOULDER_HEIGHT[1] - BOULDER_HEIGHT[0]) * far * (0.5 + 0.5 * u[3])
        foot = BOULDER_FOOT[0] + (BOULDER_FOOT[1] - BOULDER_FOOT[0]) * far
        stones.append(_stone(rng, cx, cy, top, foot, math.pi * u[6]))
        reach = float(np.hypot(*(stones[0]["foot"] - (cx, cy)).T).max())
        for _ in range(min(BOULDER_PIECES - 1, int(far * u[7] * BOULDER_PIECES))):   # smaller ones against its flanks
            side, small = 2 * math.pi * rng.random(), top * (0.3 + 0.35 * rng.random())
            away = reach * (0.6 + 0.3 * rng.random())
            stones.append(_stone(rng, cx + away * math.cos(side), cy + away * math.sin(side), small, foot, math.pi * rng.random()))
        if min(math.hypot(*q) for s in stones for q in s["foot"]) < BOULDER_CLEAR:   # the birth place stays clear
            stones = []
    _HEAPS[key] = stones
    return stones


def _inside(outline: np.ndarray) -> bool:
    """Whether the point 0, 0 lies within the convex ``outline`` (k, 2, counter-clockwise)."""
    edge = np.roll(outline, -1, axis=0) - outline
    return bool(((edge[:, 0] * -outline[:, 1] - edge[:, 1] * -outline[:, 0]) >= 0).all())


def boulders_near(x0: float, x1: float, y0: float, y1: float) -> list[dict]:
    """The stones that lie anywhere in the box ``x0..x1`` by ``y0..y1`` of the terrain's frame, cell by cell: a pure
    function of the box."""
    pad = 3 * BOULDER_CELL                 # a heap's stones reach at most this far from their cell
    out = []
    for i in range(math.floor((x0 - pad) / BOULDER_CELL), math.floor((x1 + pad) / BOULDER_CELL) + 1):
        for j in range(math.floor((y0 - pad) / BOULDER_CELL), math.floor((y1 + pad) / BOULDER_CELL) + 1):
            out += [s for s in _heap(i, j) if s["box"][1] >= x0 and s["box"][0] <= x1 and s["box"][3] >= y0 and s["box"][2] <= y1]
    return out


def _stone_height(stone: dict, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """The top of ``stone`` over ``x``, ``y`` (0 off it): the lowest of its upward faces' planes there, where that
    lies above the highest of its downward ones and within its upright ones."""
    n = stone["planes"]
    level = -(n[:, 3, None] + np.outer(n[:, 0], x.reshape(-1)) + np.outer(n[:, 1], y.reshape(-1)))   # nz * z <= level
    up, down, side = n[:, 2] > 1e-9, n[:, 2] < -1e-9, np.abs(n[:, 2]) <= 1e-9
    top = (level[up] / n[up, 2, None]).min(axis=0)
    floor = (level[down] / n[down, 2, None]).max(axis=0) if down.any() else np.full(top.shape, -np.inf)
    inside = (top >= floor) & ((level[side] >= 0).all(axis=0) if side.any() else True)
    return np.where(inside, np.maximum(top, 0.0), 0.0).reshape(np.shape(x))


def ground_height(arena: str, x, y) -> np.ndarray:
    """The ground's height in metres at world points ``x``, ``y`` (the terrain's own frame: the
    body's place plus the field's ``offset``): 0 on ``flat``, the sum of the arena's waves on
    ``hills`` and ``steep``, the hills, a plateau and a rock on ``rocks``. MuJoCo's field
    joins these heights, sampled every ``terrain_step``, by flat triangles."""
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    h = np.zeros(np.broadcast(x, y).shape)
    if arena == "flat":
        return h
    if arena in ROCKY:                    # level, but for the rock of the point's cell
        x, y = np.broadcast_to(x, h.shape).astype(float), np.broadcast_to(y, h.shape).astype(float)
        return _rocks_height(x, y)
    if arena in BOULDERY:                 # level, but for the stones lying on it
        x, y = np.broadcast_to(x, h.shape).astype(float), np.broadcast_to(y, h.shape).astype(float)
        if h.size:
            for stone in boulders_near(float(x.min()), float(x.max()), float(y.min()), float(y.max())):
                h = np.maximum(h, _stone_height(stone, x, y))
        return h
    for kx, ky, a, ph in _WAVES[arena]:
        h = h + a * np.cos(kx * x + ky * y + ph)
    return h


def _relief(arena: str) -> float:
    """The most the terrain rises or falls from 0: the sum of its amplitudes."""
    if arena in ROCKY:
        return max(ROCK_PLATEAU_HEIGHT[1] + ROCK_BIG_HEIGHT[1], 2 * ROCK_HILLS_HEIGHT + ROCK_GIANT_HEIGHT[1])   # no giant on a plateau
    return float(np.abs(_WAVES[arena][:, 2]).sum())


# The shrubs: at most one in each cell of a lattice, its place, kind and size fixed by the cell. What
# is solid is the bush's round and, of a fern or a tuft of grass, the stock the fronds and blades
# grow from; those give way and are only drawn. All chosen, not measured.
SHRUBS = {"none": 0.0, "some": 0.3, "many": 0.75}   # the share of cells that hold one
SHRUB_CELL = 1.3                          # m
SHRUB_LAYER = 3                           # its draws lie apart from the rocks' lattices
SHRUB_KINDS = ("bush",) * 4 + ("fern",) * 3 + ("tuft",) * 3   # the page draws each of the ten its own way
SHRUB_SIZE = (0.8, 1.4)                   # the scale of a shrub
SHRUB_SOLID = {"bush": (0.27, 0.15, 0.22), "fern": (0.03, 0.1, 0.1), "tuft": (0.06, 0.1, 0.1)}
#                                         # m at scale 1: the solid's radius, its centre's height and its half height
SHRUB_CLEAR = 0.7                         # m: none stands nearer than this to where the body was when they were laid

# The grasshoppers (2026-12-20, the owner's choice): to be the spider's food later. The owner places them, one at a
# time, on a point of the arena (the page's food panel); their places are the world's, saved with it, and stay where they
# are on the arena when a recentre moves the body and the ground under them; each walks round its place only, by the
# world's clock (the body's moments), so that where it is is the world's too. The spider's head touching one eats it
# (``eat``): it is gone, and the life's law may pay for it. They have no geom, so
# the physics is the same bit for bit, no sense reads them yet. Chosen, not measured.
PREY_MOST = 50                            # grasshoppers placed at most
PREY_CIRCLE = 0.3                         # m: the radius of the circle each walks round its place, counter-clockwise
PREY_PACE = 0.06                          # m/s of the world's time along it: once round in about half a minute
PREY_LENGTH = (0.15, 0.23)                # m: from its middle to its head and to its tail (the page draws it about 40 cm long)
PREY_HEIGHT = 0.05                        # m: its body's middle above the ground
PREY_GIRTH = 0.04                         # m: its body's radius; the spider's head touching within this eats it
# the kinds of food, each walking round its place: a grasshopper's measures above, and a beetle, small and
# broad and slow, about 14 cm long and 10 cm wide as drawn (twice a big ground beetle), added on the owner's choice
# (2026-12-20). Its circle, pace, length (middle to head and to tail), height and girth; chosen, not measured.
PREY_KINDS = {
    "grasshopper": {"circle": PREY_CIRCLE, "pace": PREY_PACE, "length": PREY_LENGTH, "height": PREY_HEIGHT, "girth": PREY_GIRTH},
    "beetle": {"circle": 0.15, "pace": 0.02, "length": (0.07, 0.07), "height": 0.035, "girth": 0.05},
}
PREY_MEAL = 40                            # moments of eating a grasshopper lasts: 2 s of the world, the head held at it
PREY_SLACK = 0.05                         # m: how far the head may stray from a grasshopper it holds and still eat
PREY_REFILL = (1.0, 3.0)                  # m from the spider: where a grasshopper eaten under refill comes back
PREY_SIGHT_RANGE = 4.0                    # m from the torso's centre: how far the prey sight reaches, as far as the vibration; chosen
VIBRATION_RANGE = 4.0                     # m: how far a foot feels a grasshopper's steps through the ground, chosen
                                          # (2 m, falling straight, until the owner's choice later on 2026-12-20)
PREY_SCATTER = 20                         # pieces of food the food panel's scatter lays at once, grasshoppers and beetles in turn
PREY_SCATTER_CLEAR = 1.0                  # m: none of them laid nearer the body than this
PREY_LAYER = 5                            # their headings' draws lie apart from the rocks', the shrubs' and the boulders'


def _prey_entry(p) -> tuple:
    """A piece of food's stored entry, ``(x, y, heading, held, bitten, kind)``: ``held`` is where on its circle it
    was caught (None: free), ``bitten`` the moments it has been eaten, ``kind`` one of ``PREY_KINDS``."""
    x, y, turn = (float(v) for v in p[:3])
    held = None if len(p) < 4 or p[3] is None else float(p[3])
    kind = str(p[5]) if len(p) > 5 else "grasshopper"
    if kind not in PREY_KINDS:
        raise ValueError(f"food is one of {', '.join(PREY_KINDS)}, not {kind}")
    return x, y, turn, held, int(p[4]) if len(p) > 4 else 0, kind


def _prey_stored(p) -> tuple:
    """An entry as kept: ``(x, y, heading)`` for a grasshopper free and uneaten, five numbers once caught, and all
    six for any other kind (a save of three or five is of grasshoppers)."""
    entry = _prey_entry(p)
    if entry[5] != "grasshopper":
        return entry
    return entry[:3] if entry[3] is None and not entry[4] else entry[:5]


def shrubs_at(arena: str, amount: str, offset: tuple[float, float], clearing: tuple[float, float]) -> list[tuple]:
    """The shrubs of the field around ``offset``, each ``(kind, x, y, z, size, turn)`` with its
    place in the body's frame: a pure function of the arguments. None stands on a rock, nor within
    ``SHRUB_CLEAR`` of ``clearing``, the terrain's point the body was at when they were laid."""
    if amount not in SHRUBS:
        raise ValueError(f"the shrubs are one of {', '.join(SHRUBS)}, not {amount!r}")
    if not SHRUBS[amount]:
        return []
    i, j = (v.reshape(-1) for v in np.meshgrid(*(np.arange(math.floor((o - TERRAIN_HALF) / SHRUB_CELL),
                                                           math.floor((o + TERRAIN_HALF) / SHRUB_CELL) + 1) for o in offset)))
    u = np.stack([(_grain(8 * i + k, j + SHRUB_LAYER * GIANT_ROW) + 1.0) / 2.0 for k in range(6)])
    x, y = (i + 0.15 + 0.7 * u[1]) * SHRUB_CELL, (j + 0.15 + 0.7 * u[2]) * SHRUB_CELL
    kind = np.minimum((u[3] * len(SHRUB_KINDS)).astype(int), len(SHRUB_KINDS) - 1)
    size = SHRUB_SIZE[0] + u[4] * (SHRUB_SIZE[1] - SHRUB_SIZE[0])
    wide = size * np.array([SHRUB_SOLID[name][0] for name in SHRUB_KINDS])[kind]
    there = (u[0] < SHRUBS[amount]) & (np.maximum(abs(x - offset[0]), abs(y - offset[1])) < TERRAIN_HALF - 0.5)
    there &= np.hypot(x - clearing[0], y - clearing[1]) >= SHRUB_CLEAR + wide
    if arena in ROCKY:
        for layer, cell in ((SMALL, ROCK_CELL), (GIANT, ROCK_GIANT_CELL)):
            ci, cj = np.floor(x / cell).astype(np.int64), np.floor(y / cell).astype(np.int64)
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    stone = _cached_shape(ci + di, cj + dj, layer)
                    there &= (stone["height"] == 0) | (np.hypot(x - stone["cx"], y - stone["cy"]) >= stone["radius"] + 0.1)
    if arena in BOULDERY:                 # none on a stone nor against it: level ground all round it
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            there &= ground_height(arena, x + dx * (wide + 0.1), y + dy * (wide + 0.1)) == 0.0
    z = ground_height(arena, x, y)
    return [(int(kind[n]), float(x[n] - offset[0]), float(y[n] - offset[1]), float(z[n]), float(size[n]), float(2 * math.pi * u[5][n]))
            for n in np.flatnonzero(there)]


def _shrubs_xml(shrubs: list[tuple]) -> str:
    """The shrubs' solids, geoms of the world like the floor: a body of their own would change the
    size of MuJoCo's state, and a saved life could not be laid among them."""
    geoms = []
    for kind, x, y, z, size, _ in shrubs:
        radius, centre, half = (size * v for v in SHRUB_SOLID[SHRUB_KINDS[kind]])
        geoms.append(f'    <geom type="ellipsoid" pos="{x:.9g} {y:.9g} {z + centre:.9g}" size="{radius:.6g} {radius:.6g} {half:.6g}"/>'
                     if SHRUB_KINDS[kind] == "bush" else
                     f'    <geom type="capsule" pos="{x:.9g} {y:.9g} {z + centre:.9g}" size="{radius:.6g} {half:.6g}"/>')
    return "\n".join(geoms) + "\n"


def _stones_xml(stones: list[tuple]) -> tuple[str, str]:
    """The stones' meshes (assets) and their geoms, each ``(points, faces)`` with its points in the body's frame of
    place: geoms of the world like the floor, after the shrubs'."""
    meshes = [f'    <mesh name="stone{k}" vertex="{" ".join(f"{v:.9g}" for v in points.reshape(-1))}" '
              f'face="{" ".join(str(int(v)) for v in faces.reshape(-1))}"/>' for k, (points, faces) in enumerate(stones)]
    geoms = [f'    <geom name="stone{k}" type="mesh" mesh="stone{k}" friction="{BOULDER_FRICTION}"/>' for k in range(len(stones))]
    return "\n".join(meshes) + "\n", "\n".join(geoms) + "\n"


def model_xml(arena: str, shrubs: list[tuple] = (), stones: list[tuple] = ()) -> str:
    """The body's MJCF on the arena's ground: the plane, or a height field in its place (the same
    name, ``floor``, the same friction), with the shrubs' solids and the boulders' stones on it. The body is
    ``MODEL_XML``'s either way."""
    if arena not in ARENAS:
        raise ValueError(f"the arena is one of {', '.join(ARENAS)}, not {arena!r}")
    if stones:
        meshes, geoms = _stones_xml(stones)
        xml = model_xml(arena, shrubs).replace("  </worldbody>", geoms + "  </worldbody>", 1)
        return xml.replace("  <worldbody>", "  <asset>\n" + meshes + "  </asset>\n  <worldbody>", 1)
    if shrubs:
        return model_xml(arena).replace("  </worldbody>", _shrubs_xml(shrubs) + "  </worldbody>", 1)
    if arena in PLANES:
        return MODEL_XML
    relief = _relief(arena)
    samples = _samples(arena)
    plane = '<geom name="floor" type="plane" size="0 0 0.05"'
    assert MODEL_XML.count(plane) == 1
    xml = MODEL_XML.replace(plane, f'<geom name="floor" type="hfield" hfield="terrain" pos="0 0 {-relief:.6g}"')
    # MuJoCo's own convex collision (nativeccd, its default) presses a capsule against a height
    # field with sideways normals even where the field is level: the claws met a wall that is not
    # there (README, "The arenas"). libccd, MuJoCo's other convex collision, does not; the plane
    # (flat) never takes either, so the founder's world stays the model's bit for bit
    option = re.search(r"<option [^>]*/>", xml).group(0)
    xml = xml.replace(option, option[:-2] + '>\n    <flag nativeccd="disable"/>\n  </option>', 1)
    asset = (f'  <asset>\n    <hfield name="terrain" nrow="{samples}" ncol="{samples}" '
             f'size="{TERRAIN_HALF:g} {TERRAIN_HALF:g} {2 * relief:.6g} {TERRAIN_BASE:g}"/>\n  </asset>\n  <worldbody>')
    return xml.replace("  <worldbody>", asset, 1)
LOW = np.array([HIP_RANGE[0], LIFT_RANGE[0], KNEE_RANGE[0]] * LEGS)
HIGH = np.array([HIP_RANGE[1], LIFT_RANGE[1], KNEE_RANGE[1]] * LEGS)
PER_LEG = JOINTS // LEGS                  # hip swing, hip lift, knee
STATE = mujoco.mjtState.mjSTATE_INTEGRATION


def _yaw(quat: np.ndarray) -> float:
    w, x, y, z = quat
    return math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))


def _wrap(angle: float) -> float:
    return (angle + math.pi) % (2 * math.pi) - math.pi


class Spider:
    """The body: a MuJoCo model and its data, and the moment's bookkeeping a life needs."""

    def __init__(self, arena: str = "flat", shrubs: str = "none") -> None:
        self._build(arena, (0.0, 0.0), shrubs, (0.0, 0.0), [])
        if arena != "flat":
            self._settle()                        # the newborn stands on the ground under it, not in it
        self.planted_before = self.planted()

    def _build(self, arena: str, offset: tuple[float, float], shrubs: str, clearing: tuple[float, float],
               prey: list) -> None:
        self.arena = arena
        # the grasshoppers placed: terrain x, y and heading, and once caught where on its circle it was held and the
        # moments it has been eaten (a save of three numbers each is of grasshoppers none has caught)
        self.prey = [_prey_stored(p) for p in prey]
        self.refill = False                       # the owner's switch: every grasshopper eaten comes back elsewhere
        self.meals = 0                            # food eaten in this world: the refill's draws
        self.finished = []                        # the kinds of food finished at the last moment
        self.offset = offset                      # the terrain's point under the field's centre (and the origin)
        self.shrubs = shrubs                      # none, some or many
        self.clearing = clearing                  # the terrain's point the body was at when they were laid
        self._lay_world()
        self.moments = 0
        self.recentres = 0
        self.data.ctrl[JOINTS:] = 1.0             # the soles' adhesion, if the body has it: fixed, never commanded
        lo, hi = self.model.actuator_forcerange[:JOINTS, 0].copy(), self.model.actuator_forcerange[:JOINTS, 1].copy()
        self._force_low, self._force_high = -lo, hi   # each muscle's most, either way (the lift raises with less)
        self._qpos = np.array([self.model.jnt_qposadr[mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_JOINT, f"{n}_{j}")]
                               for n in LEG_NAMES for j in ("hip", "lift", "knee")])
        self._qvel = self._qpos - 1               # the free joint takes 7 positions and 6 velocities
        self._weight = float(self.model.body_subtreemass[1]) * -float(self.model.opt.gravity[2])   # the torso's subtree: the whole body
        mujoco.mj_forward(self.model, self.data)

    # --- the ground -----------------------------------------------------------------------------

    def _lay_world(self) -> None:
        """A new model of the arena's ground and the shrubs around ``offset``, and fresh data for it."""
        self._shrubs = shrubs_at(self.arena, self.shrubs, self.offset, self.clearing)
        self._shrub_rounds = np.array([(x, y, size * SHRUB_SOLID[SHRUB_KINDS[kind]][0]) for kind, x, y, _, size, _ in self._shrubs])
        self._shrubs_drawn = [[kind, *(round(v, 3) for v in rest)] for kind, *rest in self._shrubs]
        ox, oy = self.offset
        # the boulders' stones around the field's centre, in the body's frame of place
        self._stones = boulders_near(ox - TERRAIN_HALF, ox + TERRAIN_HALF, oy - TERRAIN_HALF, oy + TERRAIN_HALF) if self.arena in BOULDERY else []
        self._stone_feet = [(s["foot"] - (ox, oy), s["top"]) for s in self._stones if s["top"] >= BOULDER_SEEN]
        self._draw_prey()
        self.model = mujoco.MjModel.from_xml_string(model_xml(self.arena, self._shrubs,
                                                              [(st["points"] - (ox, oy, 0.0), st["faces"]) for st in self._stones]))
        self.data = mujoco.MjData(self.model)
        self._lay_terrain()
        geom = mujoco.mjtObj.mjOBJ_GEOM
        self._floor = mujoco.mj_name2id(self.model, geom, "floor")
        self._feet = np.array([mujoco.mj_name2id(self.model, geom, f"{n}_foot") for n in LEG_NAMES])
        claws = [mujoco.mj_name2id(self.model, geom, f"{n}_claw") for n in LEG_NAMES]
        self._leg_of = {int(g): i for i, g in enumerate(self._feet)}          # a foot's geoms: its sphere
        self._leg_of.update({g: i for i, g in enumerate(claws) if g >= 0})   # and its claw, if the body has one
        self._claws = np.array(claws) if all(g >= 0 for g in claws) else None
        self._head = mujoco.mj_name2id(self.model, geom, "head")
        self._front = [LEG_NAMES.index(n) for n in ("L1", "R1")]          # the front legs, whose feet catch prey too
        # the touch of every geom: a leg's shaft, tarsus, sole and claw are the leg's, the head and the prosoma the front
        self._touch_of = {mujoco.mj_name2id(self.model, geom, f"{n}_{part}"): i for i, n in enumerate(LEG_NAMES)
                          for part in ("femur", "tibia", "tarsus", "foot", "claw")}
        self._touch_of.update({self._head: LEGS, mujoco.mj_name2id(self.model, geom, "body"): LEGS})
        self._touch_of.pop(-1, None)                                         # a part this body has not
        self._belly = {mujoco.mj_name2id(self.model, geom, n) for n in ("body", "waist", "abdomen")}
        self._abdomen = mujoco.mj_name2id(self.model, geom, "abdomen")
        # the world's geoms come first: the floor, then the shrubs
        self._shrub_geoms = range(self._floor + 1, self._floor + 1 + len(self._shrubs))
        # then the stones: ground as the floor is, to stand on and to press against
        self._stone_geoms = range(self._shrub_geoms.stop, self._shrub_geoms.stop + len(self._stones))
        self._ground = {self._floor, *self._stone_geoms}
        self.world = f"{self.arena} {self.shrubs} {ox:.4f} {oy:.4f}"      # the world laid, by what lays it: the page draws its stones again when it changes
        self._stones_drawn = self._draw_stones()

    def _draw_stones(self) -> list:
        """Each stone as the model holds it, for the drawing: a tone for its rock, its hull's corners (x, y, z, ...) in
        the body's frame of place and its faces (three corners each, outward counter-clockwise, ...)."""
        out = []
        for stone, g in zip(self._stones, self._stone_geoms):
            mesh = self.model.geom_dataid[g]
            at, n = self.model.mesh_vertadr[mesh], self.model.mesh_vertnum[mesh]
            turn = np.empty(9)
            mujoco.mju_quat2Mat(turn, self.model.geom_quat[g])
            points = self.model.geom_pos[g] + self.model.mesh_vert[at:at + n] @ turn.reshape(3, 3).T
            f0, fn = self.model.mesh_faceadr[mesh], self.model.mesh_facenum[mesh]
            out.append([round(stone["tone"], 3), points.round(4).reshape(-1).tolist(),
                        self.model.mesh_face[f0:f0 + fn].reshape(-1).tolist()])
        return out

    def stones_drawn(self) -> dict:
        """The stones the page draws, with the world they lie in (``pose``'s ``world``)."""
        return {"world": self.world, "stones": self._stones_drawn}

    def _relay_world(self) -> None:
        """Lay the world again under the living body, its full state kept."""
        state = np.empty(mujoco.mj_stateSize(self.model, STATE))
        mujoco.mj_getState(self.model, self.data, state, STATE)
        self._lay_world()
        mujoco.mj_setState(self.model, self.data, state, STATE)
        mujoco.mj_forward(self.model, self.data)

    def _lay_terrain(self) -> None:
        """Fill the height field from the waves around ``offset`` (nothing on the plane)."""
        if self.arena not in FIELDED:
            return
        axis = np.linspace(-TERRAIN_HALF, TERRAIN_HALF, _samples(self.arena))
        relief = _relief(self.arena)
        if self.arena in ROCKY:                    # rock by rock: the same heights, laid in a fraction of the time
            height = _rocks_field(axis + self.offset[0], axis + self.offset[1])
        else:
            xs, ys = np.meshgrid(axis + self.offset[0], axis + self.offset[1])   # rows along y, columns along x
            height = ground_height(self.arena, xs, ys)
        self.model.hfield_data[:] = ((height + relief) / (2 * relief)).reshape(-1)

    def ground(self, x, y) -> np.ndarray:
        """The ground's height under the body's points ``x``, ``y`` (the body's frame of place)."""
        return ground_height(self.arena, np.asarray(x, dtype=float) + self.offset[0],
                             np.asarray(y, dtype=float) + self.offset[1])

    def _sunk(self) -> float:
        """How deep the body lies inside the ground, in metres (0 above it)."""
        sunk = 0.0
        for c in self.data.contact[: self.data.ncon]:
            if min(int(c.geom1), int(c.geom2)) in self._ground:   # the world's geoms come before the body's
                sunk = max(sunk, -float(c.dist))
        return sunk

    def _settle(self) -> None:
        """Raise the body, pose, velocity and heading kept, until nothing of it is inside the ground:
        a body set on a new ground stands on it (or lies on it) and drops the rest of the way."""
        for _ in range(20):
            sunk = self._sunk()
            if sunk <= 1e-4:
                return
            self.data.qpos[2] += sunk + 1e-4
            mujoco.mj_forward(self.model, self.data)

    def set_arena(self, arena: str) -> None:
        """Lay another ground under the living body: the same body and the same state (time,
        pose, velocities, setpoints), on the new ground's model, raised just out of it if it would
        stand inside it. The world's, a law change; nothing is reset."""
        self.set_world(arena, self.shrubs)

    def set_world(self, arena: str, shrubs: str) -> None:
        """``set_arena`` with the shrubs' amount beside it. Shrubs are laid clear of where the body
        is now, so none grows into it."""
        if (arena, shrubs) == (self.arena, self.shrubs):
            return
        if arena not in ARENAS or shrubs not in SHRUBS:
            raise ValueError(f"no such world: {arena!r} with {shrubs!r} shrubs")
        self.arena, self.shrubs = arena, shrubs
        self.clearing = (self.offset[0] + self.x, self.offset[1] + self.y)
        self._relay_world()
        self._settle()
        self.planted_before = self.planted()

    # --- readings -----------------------------------------------------------------------------

    @property
    def joints(self) -> np.ndarray:
        """``(8, 3)``: per leg, hip swing, hip lift and knee lift."""
        return self.data.qpos[self._qpos].reshape(LEGS, PER_LEG).copy()

    @property
    def targets(self) -> np.ndarray:
        """``(8, 3)``: the servos' setpoints."""
        return self.data.ctrl[:JOINTS].reshape(LEGS, PER_LEG).copy()

    @property
    def x(self) -> float:
        return float(self.data.qpos[0])

    @property
    def y(self) -> float:
        return float(self.data.qpos[1])

    @property
    def z(self) -> float:
        return float(self.data.qpos[2])

    @property
    def heading(self) -> float:
        return _yaw(self.data.qpos[3:7])

    def frame(self) -> np.ndarray:
        """The torso's rotation matrix, body to world (columns: forward, left, up)."""
        return self.data.xmat[1].reshape(3, 3).copy()

    def tilt(self) -> tuple[float, float]:
        """Roll (+ left side up) and pitch (+ nose down) of the torso, radians."""
        r = self.frame()
        return math.atan2(r[2, 1], r[2, 2]), math.asin(max(-1.0, min(1.0, -r[2, 0])))

    @property
    def upright(self) -> float:
        """The torso's up axis along the world's: 1 standing, 0 on its side, -1 on its back."""
        return float(self.data.xmat[1][8])

    def up(self) -> np.ndarray:
        """The world's up in the torso's own frame (forward, left, up): (0, 0, 1) standing,
        (0, 1, 0) on the right side, (0, 0, -1) on the back. Continuous everywhere, unlike roll."""
        return self.frame()[2].copy()

    def velocity(self) -> np.ndarray:
        """The torso's linear velocity in its own frame (forward, left, up), m/s."""
        return self.frame().T @ self.data.qvel[0:3]

    @property
    def vx(self) -> float:
        return float(self.velocity()[0])

    @property
    def omega(self) -> float:
        """The yaw rate about the world's vertical, rad/s (the free joint's angular velocity is
        in the torso's frame)."""
        return float((self.frame() @ self.data.qvel[3:6])[2])

    def ground_velocity(self) -> tuple[float, float]:
        return float(self.data.qvel[0]), float(self.data.qvel[1])

    def planted(self) -> np.ndarray:
        """Which feet touch the floor now (a contact between the foot, its sphere or its claw, and the floor)."""
        out = np.zeros(LEGS, dtype=bool)
        for c in self.data.contact[: self.data.ncon]:
            pair = (int(c.geom1), int(c.geom2))
            if min(pair) in self._ground:                     # the floor or a stone: ground to stand on
                leg = self._leg_of.get(max(pair))
                if leg is not None:
                    out[leg] = True
        return out

    def foot_loads(self) -> np.ndarray:
        """``(8,)``: each foot's load, the normal force of its contacts with the floor, as a share
        of the whole body's weight (0 aloft; the eight sum to about 1 when the feet alone carry a
        resting body). MuJoCo's contact forces of the state reached, read as a spider's strain
        sense reads them; nothing here chooses with them."""
        out = np.zeros(LEGS)
        force = np.zeros(6)
        for i, c in enumerate(self.data.contact[: self.data.ncon]):
            pair = (int(c.geom1), int(c.geom2))
            if min(pair) in self._ground:
                leg = self._leg_of.get(max(pair))
                if leg is not None:
                    mujoco.mj_contactForce(self.model, self.data, i, force)
                    out[leg] += force[0]
        return out / self._weight

    def touches(self) -> np.ndarray:
        """``(9,)``: which legs, L1..L4 then R1..R4, and last whether the body's front (the head or the
        prosoma) press against an obstacle now: a contact whose normal leans more than
        ``TOUCH_LEAN`` from the vertical, where the ground itself is as steep, as a rock's side is, or
        any contact with a shrub (on a
        height field MuJoCo also gives sideways normals at the samples' edges of a gentle slope, which
        are no obstacle). A spider's touch hairs, read at the moment's end. The floor underneath is no touch (``planted`` reads it), nor is the spider's own leg;
        nothing here chooses with them."""
        out = np.zeros(TOUCHES, dtype=bool)
        level = math.cos(TOUCH_LEAN)
        for c in self.data.contact[: self.data.ncon]:
            pair = (int(c.geom1), int(c.geom2))
            if min(pair) in self._shrub_geoms:
                part = self._touch_of.get(max(pair))
                if part is not None:
                    out[part] = True
            elif min(pair) in self._ground and abs(c.frame[2]) < level:
                part = self._touch_of.get(max(pair))
                if part is not None and not out[part]:   # a stone's side is as steep as its normal; the field's is read from it
                    out[part] = min(pair) != self._floor or self._steep(float(c.pos[0]), float(c.pos[1]))
        return out

    def _steep(self, x: float, y: float) -> bool:
        """Whether the ground at a point of the body's frame of place, read from the height field's
        samples around it, leans more than ``TOUCH_LEAN`` anywhere in the nearest two cells each way."""
        if self.arena not in FIELDED:
            return False
        step, n = terrain_step(self.arena), _samples(self.arena)
        col, row = (min(max(round((v + TERRAIN_HALF) / step), 1), n - 2) for v in (x, y))
        field = self.model.hfield_data.reshape(n, n)
        patch = field[row - 1:row + 2, col - 1:col + 2] * self.model.hfield_size[0, 2]
        rise = max(np.abs(np.diff(patch, axis=0)).max(), np.abs(np.diff(patch, axis=1)).max())
        return bool(rise > math.tan(TOUCH_LEAN) * step)

    def sight(self) -> np.ndarray:
        """``(8,)``: how far the nearest obstacle is in each sector round the body, metres from the
        torso's centre along the level, ``SIGHT_RANGE`` where none is nearer. The sectors are
        ``SIGHT_EDGES`` off the heading, the left four from ahead to behind, then the right four. An
        obstacle is a shrub's solid part, or ground that rises away from the body by 5 cm in 6, as a
        high rock's side does. A wandering spider's eyes, coarsely: a distance, not what stands there
        nor where to go; nothing here chooses with it."""
        out = np.full(SIGHTS, SIGHT_RANGE)
        half = SIGHTS // 2
        edges = np.radians(SIGHT_EDGES)
        if self._shrubs:
            place = self._shrub_rounds[:, :2] - (self.x, self.y)
            away, radius = np.hypot(place[:, 0], place[:, 1]), self._shrub_rounds[:, 2]
            near = away - radius < SIGHT_RANGE
            away, radius = away[near], radius[near]
            turn = np.arctan2(place[near, 1], place[near, 0]) - self.heading
            for side, sign in enumerate((1.0, -1.0)):
                bearing = np.mod(sign * turn, 2 * math.pi)            # 0 to pi on this side
                for k in range(half):
                    # the sector's direction nearest the shrub's centre, and where it meets the round
                    off = np.minimum(*(np.abs(np.mod(bearing - e + math.pi, 2 * math.pi) - math.pi) for e in edges[k:k + 2]))
                    off = np.where((bearing >= edges[k]) & (bearing <= edges[k + 1]), 0.0, off)
                    across = away * np.sin(off)
                    met = (across < radius) & (off < math.pi / 2) | (away <= radius)
                    if met.any():
                        reach = away * np.cos(off) - np.sqrt(np.maximum(radius ** 2 - across ** 2, 0.0))
                        out[side * half + k] = min(max(float(reach[met].min()), 0.0), SIGHT_RANGE)
        if self._stone_feet:                                          # a stone: where a ray meets its outline on the ground
            degrees = np.arange(SIGHT_RAYS / 2, 180, SIGHT_RAYS)
            rays = self.heading + np.radians(np.concatenate([degrees, -degrees]))
            ways = np.stack([np.cos(rays), np.sin(rays)], axis=1)
            reach = np.full(len(rays), SIGHT_RANGE)
            for foot, _ in self._stone_feet:
                at = foot - (self.x, self.y)
                if np.hypot(at[:, 0], at[:, 1]).min() > SIGHT_RANGE + 0.1 and not _inside(at):
                    continue
                if _inside(at):                                       # the body over a stone: it is met at once
                    reach[:] = 0.0
                    break
                edge = np.roll(at, -1, axis=0) - at
                cross = ways[:, None, 0] * edge[None, :, 1] - ways[:, None, 1] * edge[None, :, 0]
                with np.errstate(divide="ignore", invalid="ignore"):
                    t = (at[None, :, 0] * edge[None, :, 1] - at[None, :, 1] * edge[None, :, 0]) / cross
                    u = (at[None, :, 0] * ways[:, None, 1] - at[None, :, 1] * ways[:, None, 0]) / cross
                met = (np.abs(cross) > 1e-12) & (t >= 0) & (u >= 0) & (u <= 1)
                reach = np.minimum(reach, np.where(met, t, np.inf).min(axis=1))
            sector = np.searchsorted(SIGHT_EDGES, degrees) - 1
            np.minimum.at(out, np.concatenate([sector, sector + half]), np.minimum(reach, SIGHT_RANGE))
        if self.arena in ROCKY:                                       # the waves are nowhere so steep
            degrees = np.arange(SIGHT_RAYS / 2, 180, SIGHT_RAYS)
            rays = self.heading + np.radians(np.concatenate([degrees, -degrees]))
            runs = np.arange(0, round(SIGHT_RANGE / SIGHT_STEP) + SIGHT_RUN) * SIGHT_STEP
            step, n = terrain_step(self.arena), _samples(self.arena)
            col, row = (np.clip(np.rint((at + np.outer(way(rays), runs) + TERRAIN_HALF) / step).astype(int), 0, n - 1)
                        for at, way in ((self.x, np.cos), (self.y, np.sin)))
            height = self.model.hfield_data.reshape(n, n)[row, col] * self.model.hfield_size[0, 2]
            wall = height[:, SIGHT_RUN:] - height[:, :-SIGHT_RUN] > math.tan(TOUCH_LEAN) * SIGHT_RUN * SIGHT_STEP
            reach = np.where(wall.any(axis=1), runs[np.argmax(wall, axis=1)], SIGHT_RANGE)
            sector = np.searchsorted(SIGHT_EDGES, degrees) - 1
            np.minimum.at(out, np.concatenate([sector, sector + half]), reach)
        return out

    def foot_heights(self) -> np.ndarray:
        """Each foot's height above the ground under it now, metres (0 when it rests on it)."""
        feet = self.data.geom_xpos[self._feet]
        if self.arena == "flat":
            return np.maximum(feet[:, 2] - FOOT_RADIUS, 0.0)
        return np.maximum(feet[:, 2] - FOOT_RADIUS - self.ground(feet[:, 0], feet[:, 1]), 0.0)

    @property
    def height(self) -> float:
        """The torso centre's height above the ground under it (``z`` on the flat arena)."""
        if self.arena == "flat":
            return self.z
        return self.z - float(self.ground(self.x, self.y))

    @property
    def abdomen_height(self) -> float:
        """The abdomen centre's height above the ground under it (a reading: the torso's ``height``
        is the prosoma's, and a body can hold that up on its front legs and sit on its abdomen)."""
        x, y, z = (float(v) for v in self.data.geom_xpos[self._abdomen])
        if self.arena == "flat":
            return z
        return z - float(self.ground(x, y))

    def head_down(self) -> bool:
        """Whether the head sphere touches the floor now (a reading: nothing pays or charges it)."""
        for c in self.data.contact[: self.data.ncon]:
            if max(int(c.geom1), int(c.geom2)) == self._head and min(int(c.geom1), int(c.geom2)) in self._ground:
                return True
        return False

    def belly_down(self) -> bool:
        """Whether the prosoma, the waist or the abdomen touches the floor now (a reading: the body
        lies on the floor instead of on its legs; the head is ``head_down``)."""
        for c in self.data.contact[: self.data.ncon]:
            pair = {int(c.geom1), int(c.geom2)}
            if min(pair) in self._ground and pair & self._belly:
                return True
        return False

    # --- one moment ---------------------------------------------------------------------------

    def step(self, commands) -> dict:
        """Apply twenty-four commands in ``{0: decrease, 1: hold, 2: increase}`` and run one moment
        of physics. Returns ``progress`` (metres along the heading held at the start of the
        moment), ``moved`` (the world displacement x, y), ``turn`` (radians of heading change),
        ``stance`` (feet planted at both ends of the moment), ``upright``, ``head`` (the head on the
        floor at the moment's end), ``belly`` (the prosoma, waist or abdomen on the floor at the
        moment's end), ``effort`` (the muscles' torque as a share of each one's most in
        the direction it pulls, over the twenty-four and the moment's steps: 0 slack, 1 every muscle
        at full strength throughout), ``recentred``, ``slip`` (metres the feet down at both ends of the moment slid along the floor, summed) and ``approach`` (metres the torso closed on the nearest food
        in sight, at the place it stood at the moment's start)."""
        cmd = np.asarray(commands).reshape(-1)
        if cmd.shape != (JOINTS,) or not np.all(np.isin(cmd, (0, 1, 2))):
            raise ValueError("commands must be twenty-four of 0, 1 or 2")
        ctrl = self.data.ctrl[:JOINTS]
        ctrl[:] = np.where(cmd == 0, LOW, np.where(cmd == 2, HIGH, ctrl))
        x0, y0, h0 = self.x, self.y, self.heading
        target = self.nearest_prey()              # where the nearest food lies at the moment's start, for approach
        feet0 = self.data.geom_xpos[self._feet, :2].copy()   # where each foot was at the moment's start, for slip
        effort = 0.0
        for _ in range(SUBSTEPS):                 # the same steps as one call of nstep=SUBSTEPS, read as they go
            mujoco.mj_step(self.model, self.data)
            force = self.data.actuator_force[:JOINTS]
            effort += float(np.where(force > 0, force / self._force_high, -force / self._force_low).mean())
        # mj_step leaves the derived quantities (frames, contacts) at the start of its last
        # substep; bring them to the state reached, as a restore does, so the senses read the
        # body that is there and a continued life reads what the uninterrupted one would
        mujoco.mj_forward(self.model, self.data)
        dx, dy = self.x - x0, self.y - y0
        planted = self.planted()
        held = planted & self.planted_before
        stance = int(held.sum())
        # metres the feet down at both ends of the moment slid along the floor, summed over the feet: a foot set
        # and pushed against stays nearly where it is, a foot dragged moves with the body
        slip = float(np.hypot(*(self.data.geom_xpos[self._feet, :2] - feet0)[held].T).sum()) if held.any() else 0.0
        self.planted_before = planted
        head = self.head_down()                   # before a recentre, which moves the body but not its contacts
        # metres the torso closed on the food that was nearest at the moment's start, at the place it stood then:
        # the body's own going, not the food's walking (negative going away; 0 with none in sight)
        approach = 0.0 if target is None else math.hypot(target[0] - x0, target[1] - y0) - math.hypot(target[0] - self.x, target[1] - self.y)
        belly = self.belly_down()
        self.moments += 1
        eating, eaten = self.eat()
        recentred = math.hypot(self.x, self.y) > ARENA_RADIUS
        if recentred:
            self.recentre()
        return {
            "progress": dx * math.cos(h0) + dy * math.sin(h0),
            "moved": (dx, dy),
            "turn": _wrap(self.heading - h0),
            "stance": stance,
            "upright": self.upright,
            "head": head,
            "belly": belly,
            "effort": effort / SUBSTEPS,
            "recentred": recentred,
            "approach": approach,                  # metres closed on the nearest food in sight
            "slip": slip,                          # metres the planted feet slid, summed
            "eating": eating,                      # grasshoppers the head ate at this moment
            "eaten": eaten,                        # grasshoppers finished at this moment: gone
        }

    def recentre(self) -> None:
        """Move the body back over the origin, keeping its height, pose, velocity and heading. On a
        terrain the ground moves with it, by whole grid steps, so the body stands on the same
        ground as before (within half a step of the origin). The shrubs move with it, on the plane too; the grasshoppers
        stay where they are on the arena, on the ground now under them."""
        was = self.offset
        if self.arena in PLANES:
            if self.shrubs != "none" or self.arena in BOULDERY:
                self.offset = (self.offset[0] + self.x, self.offset[1] + self.y)
            self.data.qpos[0:2] = 0.0
        else:
            step = terrain_step(self.arena)
            shift = np.round(self.data.qpos[0:2] / step) * step
            self.data.qpos[0:2] -= shift
            self.offset = (self.offset[0] + float(shift[0]), self.offset[1] + float(shift[1]))
            if self.shrubs == "none":
                self._lay_terrain()
        if self.shrubs != "none" or self.arena in BOULDERY:   # the shrubs and the stones laid again around the new centre
            self._relay_world()
        moved = (self.offset[0] - was[0], self.offset[1] - was[1])   # the grasshoppers stay where they are on the arena
        self.prey = [(round(p[0] + moved[0], 4), round(p[1] + moved[1], 4)) + tuple(p[2:]) for p in self.prey]
        self._draw_prey()
        mujoco.mj_forward(self.model, self.data)
        self.recentres += 1

    # --- the grasshoppers: placed by the owner, drawn only ----------------------------------------

    def _draw_prey(self) -> None:
        ox, oy = self.offset
        self._prey_drawn = [[round(x - ox, 4), round(y - oy, 4), round(float(ground_height(self.arena, x, y)), 4), round(turn, 4)]
                            for x, y, turn, *_ in map(_prey_entry, self.prey)]

    def _prey_round(self, turn: float, kind: str = "grasshopper") -> float:
        """Where on its circle a piece of food is now: radians round its place, by the world's clock."""
        k = PREY_KINDS[kind]
        return turn + k["pace"] / k["circle"] * self.moments * DT

    def _prey_now(self) -> list[tuple]:
        """Every grasshopper where it is now, in the body's frame of place: its middle ``x, y, z``, its heading's
        ``hx, hy`` and its place, the stored one."""
        ox, oy = self.offset
        out = []
        for p in self.prey:
            x, y, turn, held, _, kind = _prey_entry(p)
            k = PREY_KINDS[kind]
            a = self._prey_round(turn, kind) if held is None else held  # one caught is held where it was
            out.append((x - ox + k["circle"] * math.cos(a), y - oy + k["circle"] * math.sin(a),
                        float(ground_height(self.arena, x, y)) + k["height"], -math.sin(a), math.cos(a), p))
        return out

    def prey_sight(self) -> np.ndarray:
        """``(8,)``: how far the nearest piece of food is in each sector round the body, metres from the torso's
        centre to its body's middle along the level, ``PREY_SIGHT_RANGE`` where none is nearer. The sectors are the
        sight's (``SIGHT_EDGES`` off the heading, the left four from ahead to behind, then the right four). One caught
        and being eaten is seen where it lies. A hunting spider's eyes on its prey, coarsely: where the nearest is, not
        what it is nor how to reach it; nothing here chooses with it."""
        out = np.full(SIGHTS, PREY_SIGHT_RANGE)
        for cx, cy, *_ in (self._prey_now() if self.prey else ()):
            dx, dy = cx - self.x, cy - self.y
            away = math.hypot(dx, dy)
            if away >= PREY_SIGHT_RANGE:
                continue
            off = _wrap(math.atan2(dy, dx) - self.heading)          # + on the left
            k = min(int(np.searchsorted(SIGHT_EDGES, math.degrees(abs(off)))) - 1, SIGHTS // 2 - 1)
            k = max(k, 0) + (SIGHTS // 2 if off < 0 else 0)
            out[k] = min(out[k], away)
        return out

    def nearest_prey(self) -> tuple[float, float] | None:
        """Where the nearest piece of food within ``PREY_SIGHT_RANGE`` of the torso's centre is now (``x, y`` in the
        body's frame of place, its body's middle), or None: the one the prey sight's nearest reading names."""
        best, near = None, PREY_SIGHT_RANGE
        for cx, cy, *_ in (self._prey_now() if self.prey else ()):
            away = math.hypot(cx - self.x, cy - self.y)
            if away < near:
                best, near = (cx, cy), away
        return best

    def vibrations(self) -> np.ndarray:
        """``(8,)``: how strongly each foot feels the grasshoppers' steps through the ground, 0 to 1: each
        grasshopper gives ``(1 - its distance / VIBRATION_RANGE)`` squared (0 beyond): faint far off and rising ever
        faster as it nears, so that near the legs tell the way more sharply; summed and held at 1, and only a foot on
        the floor feels any. A spider's slit sensilla, coarsely: a strength per leg, not where nor what; nothing here
        chooses with it."""
        out = np.zeros(LEGS)
        if not self.prey:
            return out
        feet = self.data.geom_xpos[self._feet]
        for cx, cy, _, _, _, _ in self._prey_now():
            out += np.maximum(0.0, 1.0 - np.hypot(feet[:, 0] - cx, feet[:, 1] - cy) / VIBRATION_RANGE) ** 2
        return np.minimum(out, 1.0) * self.planted()

    def eat(self) -> tuple[int, int]:
        """The grasshoppers caught and eaten this moment. One the head or a front foot (L1, R1, its sphere or its
        claw) touches is caught: a spider pins its prey with its front legs (the front feet since 2026-12-20, the
        owner's choice). Caught, it walks no more and struggles where it was held. Each moment the head is at one
        it holds (within ``PREY_SLACK`` more) it is eaten a moment's worth, and after ``PREY_MEAL`` such moments it
        is gone; a body that walks off leaves it where it lies and eats on when it comes back. Its body is taken as
        a rod along its heading at ``PREY_HEIGHT`` above the ground with ``PREY_GIRTH`` round it. Returns how many
        were eaten at this moment and how many were finished. Nothing of the physics changes: they are no geoms."""
        if not self.prey:
            return 0, 0
        def reach_of(g, slack=0.0):                              # the food's own girth is added below
            return self.data.geom_xpos[g], float(self.model.geom_size[g, 0]) + slack
        grips = [self._head] + [int(self._feet[i]) for i in self._front]
        if self._claws is not None:
            grips += [int(self._claws[i]) for i in self._front]
        catch = [reach_of(g) for g in grips]
        mouth = reach_of(self._head, PREY_SLACK)
        def touches(point, cx, cy, z, hx, hy, k):
            at, reach = point
            along = float(np.clip((at[0] - cx) * hx + (at[1] - cy) * hy, -k["length"][1], k["length"][0]))
            return math.dist((float(at[0]), float(at[1]), float(at[2])), (cx + along * hx, cy + along * hy, z)) <= reach + k["girth"]
        kept, eating, finished, kinds = [], 0, 0, []
        for cx, cy, z, hx, hy, p in self._prey_now():
            x, y, turn, held, bitten, kind = _prey_entry(p)
            k = PREY_KINDS[kind]
            if held is None and any(touches(point, cx, cy, z, hx, hy, k) for point in catch):
                held = math.atan2(-hx, hy)                        # where on its circle it was caught
            if held is not None and touches(mouth, cx, cy, z, hx, hy, k):
                bitten += 1
                eating += 1
            if bitten >= PREY_MEAL:
                finished += 1
                kinds.append(kind)
                continue
            kept.append(p if held is None else _prey_stored((x, y, turn, round(held, 6), bitten, kind)))
        changed = finished or any(a is not b for a, b in zip(kept, self.prey))
        self.prey = kept
        self.finished = kinds                                     # the kinds finished at this moment, for the notes
        for kind in kinds:
            self.meals += 1
            if self.refill:
                self._refill(kind)
        if changed:
            self._draw_prey()
        return eating, finished

    def _refill(self, kind: str = "grasshopper") -> None:
        """A piece of food eaten comes back, of its kind: ``PREY_REFILL`` metres from the body, at a bearing drawn from the
        meal's number, on the arena (turned toward its middle where it would lie beyond the rim)."""
        u = [(float(_grain(8 * self.meals + k, PREY_LAYER * GIANT_ROW + 7)) + 1.0) / 2.0 for k in range(3)]
        away = PREY_REFILL[0] + u[0] * (PREY_REFILL[1] - PREY_REFILL[0])
        bearing = 2 * math.pi * u[1]
        x, y = self.x + away * math.cos(bearing), self.y + away * math.sin(bearing)
        if math.hypot(x, y) > ARENA_RADIUS - 0.5:                  # beyond the rim: the other way, toward the middle
            x, y = self.x - away * math.cos(bearing), self.y - away * math.sin(bearing)
        self.prey.append(_prey_stored((round(self.offset[0] + x, 4), round(self.offset[1] + y, 4), round(2 * math.pi * u[2], 4),
                                       None, 0, kind)))

    def set_refill(self, on: bool) -> None:
        self.refill = bool(on)
        self._draw_prey()

    def place_prey(self, x: float, y: float, kind: str = "grasshopper") -> tuple:
        """Place a piece of food of ``kind`` (``PREY_KINDS``) at ``x``, ``y`` of the body's frame of place, on the field; its heading is drawn
        from the point. Nothing of the physics changes."""
        try:
            x, y = float(x), float(y)
        except (TypeError, ValueError):
            raise ValueError("a grasshopper's place is two numbers, x and y in metres") from None
        if not (math.isfinite(x) and math.isfinite(y)) or max(abs(x), abs(y)) > TERRAIN_HALF - 0.5:
            raise ValueError(f"a grasshopper is placed within {TERRAIN_HALF - 0.5:g} m of the field's centre")
        if kind not in PREY_KINDS:
            raise ValueError(f"food is one of {', '.join(PREY_KINDS)}, not {kind}")
        if len(self.prey) >= PREY_MOST:
            raise ValueError(f"at most {PREY_MOST} pieces of food")
        at = (self.offset[0] + x, self.offset[1] + y)
        turn = float(np.pi * (_grain(round(at[0] * 1000), round(at[1] * 1000) + PREY_LAYER * GIANT_ROW) + 1.0))
        self.prey.append(_prey_stored((round(at[0], 4), round(at[1], 4), round(turn, 4), None, 0, kind)))
        self._draw_prey()
        return self.prey[-1]

    def scatter_prey(self, count: int = PREY_SCATTER) -> int:
        """Lay ``count`` pieces of food spread over the arena, grasshoppers and beetles in turn, as many as fit under
        ``PREY_MOST``: each at a place drawn evenly over the disc within ``ARENA_RADIUS`` less half a metre, and at least
        ``PREY_SCATTER_CLEAR`` from the body. The draw is the world's state's (its moment, its meals, the food lying),
        so a continued life lays the same. How many were laid."""
        rng = np.random.default_rng([self.moments, self.meals, len(self.prey), PREY_LAYER])
        laid = 0
        while laid < int(count) and len(self.prey) < PREY_MOST:
            away = (ARENA_RADIUS - 0.5) * math.sqrt(rng.random())
            bearing = 2 * math.pi * rng.random()
            x, y = away * math.cos(bearing), away * math.sin(bearing)
            if math.hypot(x - self.x, y - self.y) < PREY_SCATTER_CLEAR:
                continue
            self.place_prey(round(x, 4), round(y, 4), ("grasshopper", "beetle")[laid % 2])
            laid += 1
        return laid

    def clear_prey(self) -> int:
        """Take every grasshopper away; how many there were."""
        gone = len(self.prey)
        self.prey = []
        self._draw_prey()
        return gone

    # --- continuation -------------------------------------------------------------------------

    def state_dict(self) -> dict:
        size = mujoco.mj_stateSize(self.model, STATE)
        state = np.empty(size)
        mujoco.mj_getState(self.model, self.data, state, STATE)
        return {
            "model": MODEL_DIGEST, "mujoco": mujoco.__version__, "state": state.tolist(),
            "moments": self.moments, "recentres": self.recentres,
            "planted_before": [bool(p) for p in self.planted_before],
            "arena": self.arena, "offset": list(self.offset),
            "shrubs": self.shrubs, "clearing": list(self.clearing),
            "prey": [list(p) for p in self.prey], "refill": self.refill, "meals": self.meals,
        }

    @classmethod
    def restore(cls, saved: dict) -> "Spider":
        if saved.get("model") != MODEL_DIGEST:
            raise ValueError(f"the save is of body {saved.get('model')}, this is body {MODEL_DIGEST}: "
                             "a life continues only in the body it was made in")
        spider = cls.__new__(cls)                # no settling: the saved state is the world as it was
        arena = str(saved.get("arena", "flat"))
        spider._build(RETIRED_ARENAS.get(arena, arena), tuple(float(v) for v in saved.get("offset", (0.0, 0.0))),
                      str(saved.get("shrubs", "none")), tuple(float(v) for v in saved.get("clearing", (0.0, 0.0))),
                      saved.get("prey", []))             # saved before the grasshoppers: none
        spider.refill, spider.meals = bool(saved.get("refill", False)), int(saved.get("meals", 0))   # saved before them: off, none
        mujoco.mj_setState(spider.model, spider.data, np.asarray(saved["state"], dtype=float), STATE)
        mujoco.mj_forward(spider.model, spider.data)
        spider.moments = int(saved["moments"])
        spider.recentres = int(saved["recentres"])
        if spider._sunk() > RESTORE_SUNK:         # the arena's ground was changed under the save: stand on the new one
            spider._settle()
        spider.planted_before = np.array(saved["planted_before"], dtype=bool)
        return spider

    def pose(self) -> dict:
        """What a drawing needs: the torso's position and orientation, the world points of every
        leg's hip, knee, ankle and foot (and its claw's tip, when the body has claws), the planted
        flags and the twenty-four joint angles."""
        d, m = self.data, self.model
        body = mujoco.mjtObj.mjOBJ_BODY
        legs = []
        for n, foot in zip(LEG_NAMES, self._feet):
            hip = d.xpos[mujoco.mj_name2id(m, body, f"{n}_femur")]
            knee = d.xpos[mujoco.mj_name2id(m, body, f"{n}_tibia")]
            ankle = d.site_xpos[mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_SITE, f"{n}_ankle")]
            points = [hip, knee, ankle, d.geom_xpos[foot]]
            if self._claws is not None:                # the claw's tip: the capsule's end away from the foot
                claw = self._claws[len(legs)]
                points.append(d.geom_xpos[claw] - d.geom_xmat[claw].reshape(3, 3)[:, 2] * m.geom_size[claw, 1])
            legs.append(np.concatenate(points).round(4).tolist())
        return {
            "x": self.x, "y": self.y, "z": self.z, "heading": self.heading,
            "quat": d.qpos[3:7].round(5).tolist(), "legs": legs,
            "planted": [bool(p) for p in self.planted()],
            "touches": [bool(t) for t in self.touches()],
            "sight": self.sight().round(3).tolist(),
            "vibration": self.vibrations().round(3).tolist(),
            "prey_sight": self.prey_sight().round(3).tolist(),
            "head": self.head_down(),
            "belly": self.belly_down(),
            "joints": self.joints.reshape(-1).round(4).tolist(),
            "arena": self.arena, "offset": [round(v, 4) for v in self.offset],   # the ground under the drawing
            "shrubs": self._shrubs_drawn,        # each shrub's kind, place, size and turn, as the physics has them
            # the world the stones lie in (its arena, shrubs and centre): the page fetches them (/api/stones) when it changes
            "world": self.world,
            # each grasshopper's place, ground height, heading and where on its circle it is now (radians)
            # and whether it is caught (1) and the share of it left to eat
            "prey": [d + [round(self._prey_round(d[3], e[5]) if e[3] is None else e[3], 4), int(e[3] is not None),
                          round(1.0 - e[4] / PREY_MEAL, 3), e[5]]
                     for d, e in zip(self._prey_drawn, map(_prey_entry, self.prey))],
            "refill": self.refill,               # whether a grasshopper eaten comes back elsewhere
        }
