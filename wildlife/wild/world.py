"""The world: ground, plants, day and night, bodies, eyes, ears, energy, birth and death.

NumPy alone, every rule vectorised over the animals, every draw from one seeded generator: a
world repeats from its seed, and a saved world goes on as the one it was saved from. The world
holds no brain. Each moment has two halves: ``sense`` gives what every living animal's eyes,
ears and body report, and ``apply`` takes what each animal does (one action, and a call if it
utters one) and moves the world one moment on. Nothing here tells an animal what to do, and no
rule gives a call a meaning.

Lengths are metres, times seconds. One moment is ``Rules.dt`` (0.2 s: five decisions a second).
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from typing import Any

import numpy as np

from . import genes as G

# actions: one a moment
REST, WALK, RUN, LEFT, RIGHT, BITE, MATE, CALL, GRAB, DROP, KICK, GUARD, DISPLAY, MARK = range(14)
ACTIONS = ("rest", "walk", "run", "left", "right", "bite", "mate", "call", "grab", "drop", "kick",
           "guard", "display", "mark")
SIGN_HUE = 0.13  # a sign's pale wood, as the eyes see it
SIGN_RADIUS = 0.12
# loose things on the ground: a picked berry, a chunk of meat, a small stone (carried), a medium
# stone (pushed); the rocks are boulders and stay where they are
BERRY, CHUNK, PEBBLE, STONE, NUT = range(5)
ITEMS = ("berry", "chunk", "pebble", "stone", "nut")
ITEM_RADIUS = np.array([0.15, 0.18, 0.2, 0.45, 0.22])
ITEM_WEIGHT = np.array([0.05, 0.3, 1.0, 6.0, 0.4])
NUT_HUE = 0.08  # a nut's brown
# what a ray hits, and the kinds of thing an eye reports
NOTHING, WALL = -1, -2
PLANT, ANIMAL, MEAT, ROCK = 0, 1, 2, 3
KINDS = ("plant", "animal", "meat", "rock")
# who decides for an animal
LEARNER, FROZEN, RANDOM = 0, 1, 2
MINDS = ("learner", "frozen twin", "random")
CAUSES = ("starved", "old age", "poisoned", "killed", "removed")
from . import voice as V  # noqa: E402

NOTES = 4  # a call: a word of up to four syllables (``wild.voice``)
SYLLABLES = V.SYLLABLES
BANDS = V.FEATURES  # what an ear hears of a syllable: consonant, vowel quality, pitch
HEARD = NOTES * BANDS  # a whole word as the ear got it
# the hand's tools: what each takes (``World.edit``); a page shows a button for each
HAND = [
    {"name": "move", "takes": ["thing", "index", "uid", "x", "y"]},
    {"name": "food", "takes": ["x", "y", "hue", "count"]},
    {"name": "hazard", "takes": ["x", "y", "radius"]},
    {"name": "wall", "takes": ["x0", "y0", "x1", "y1"]},
    {"name": "call", "takes": ["x", "y", "notes"]},
    {"name": "stones", "takes": ["x", "y", "count", "size"]},
    {"name": "seed", "takes": ["x", "y", "hue"]},
    {"name": "hunter", "takes": ["x", "y"]},
    {"name": "animal", "takes": ["x", "y"]},
    {"name": "remove", "takes": ["uid"]},
    {"name": "clone", "takes": ["uid", "x", "y"]},
    {"name": "rain", "takes": ["seconds"]},
    {"name": "drought", "takes": ["seconds"]},
    {"name": "quake", "takes": ["x", "y", "radius"]},
    {"name": "season", "takes": []},
]
SAND, GRASS = 0.11, 0.33  # the hue of open ground and of tall grass


@dataclass
class Rules:
    width: float = 24.0
    height: float = 24.0
    dt: float = 0.2
    cap: int = 100  # the most animals alive at once
    founders: int = 12
    spread: float = 1.0  # the founders' spread, in each gene's own deviation
    mutation: float = 1.0
    breeding: bool = True
    # the ground
    grass: float = 0.3  # the share of the ground under tall grass
    ridges: int = 2  # lines of rocks with gaps
    boulders: int = 6
    garden: bool = True  # a ring of rocks with narrow gaps around a rich patch
    gap: float = 0.75  # the garden's gaps, metres
    # plants
    plants: int = 70
    plant_hues: tuple[float, ...] = (0.62, 0.0)  # blue berries, red berries
    plant_energy: tuple[float, ...] = (8.0, 8.0)
    plant_poison: tuple[float, ...] = (0.0, 0.0)  # energy a bite of this kind takes away
    regrow: float = 50.0  # mean seconds until an eaten plant is ripe again
    # day and night: off unless a world has nights (the darkness scenario)
    night: bool = False
    day: float = 240.0
    night_sight: float = 0.4
    # bodies
    speed: float = 2.0  # top speed of the start body, m/s
    turn: float = 0.45  # radians a moment for the start body
    lifespan: float = 700.0
    maturity: float = 40.0  # seconds from birth until a body can breed
    rest_between_births: float = 30.0
    breed_at: float = 0.6  # the share of its store at which a body bears young
    endowment: float = 8.0  # the energy a parent gives each young
    # young that need care: for their first ``care`` seconds the young of a parent are slow and
    # weak, bite no plant or meat and pick none, cost ``young_cost`` more a second to keep (they
    # grow), and eat what is set down for them: food dropped right before one feeds it at once
    care: float = 0.0
    young_cost: float = 0.08
    care_speed: float = 0.5  # a young body's pace, as a share of a grown one's
    birth_cost: float = 1.0  # the energy a birth costs beyond the endowment
    litter: int = 3  # the most young at one birth
    keep: float = 0.3  # the share of its store a parent keeps after a birth
    partner: float = 3.0  # metres within which a fed animal of its kind is its partner
    floor: int = 4  # below this many animals the world is reseeded (each species, where two live)
    # two species: the last ``hunters`` founders start a second line that cannot breed with the
    # first; grazers (species 0) get food from plants only, hunters (species 1) from meat only
    hunters: int = 0
    hunter_store: float = 0.7  # a hunter's store against a grazer's of its size: less body
    hunter_jaw: float = 1.2  # the founding hunters' jaw (a grazer's starts at 0.3)
    hunter_spend: float = 1.0  # a hunter's energy spent, times a body's (a slow metabolism between kills)
    hunter_breed_at: float = 0.0  # the share of its store at which a hunter bears young alone; 0: breed_at
    hunter_maturity: float = 0.0  # seconds from birth until a hunter can breed; 0: maturity
    winter_fruit: float = 0.0  # the share of plants that still bear fruit in winter (a survivable tail)
    reseed: int = 8  # the animals a reseeding brings
    store: float = 40.0  # the start body's energy store
    newborn: float = 20.0  # a founder's energy
    bite: float = 6.0  # energy a bite of the start body takes
    reach: float = 0.35  # how far beyond its body a bite reaches
    bite_cone: float = 0.7  # radians to either side of its heading a bite reaches
    pain: float = 1.0  # the pain of a poisonous bite
    sick: float = 6.0  # seconds a poisoned body is slowed
    health: float = 10.0  # the health of the start body; it grows with size
    heal: float = 0.2  # health a second a fed body regains
    damage: float = 4.0  # health a bite of the start body's jaw takes from another
    contact: float = 0.4  # metres between two bodies at which they touch
    mate_at: float = 0.5  # the share of its store a body needs to mate
    kin: float = 0.35  # the largest distance between two genomes that can mate
    joy: float = 0.5  # the reward each parent's body feels when young are born
    budding: bool = True  # a fed body with no fed partner within reach bears young alone
    inheritance: bool = True  # young may be born with a share of what their parent learned
    pebbles: int = 12  # small stones, carried
    stones: int = 6  # medium stones, pushed
    berry: float = 3.0  # the energy of a picked berry
    chunk: float = 4.0  # the energy of a chunk torn from a carcass
    berry_rot: float = 0.004  # energy a picked berry loses a second
    chunk_rot: float = 0.03  # energy a chunk loses a second
    cost_carry: float = 0.02  # energy a second for each unit of weight carried
    push: float = 0.9  # the least size times strength that moves a medium stone
    cold: float = 0.0  # energy a second a cold night costs a body in the open; 0 for mild nights
    shelter: float = 0.75  # the share of directions around a resting body that stones must close
    year: float = 0.0  # seconds of a year; 0 for no seasons
    winter: float = 0.4  # the share of a year that is winter, when no plant bears fruit
    nuts: int = 6  # nuts: rich food that opens only to two animals biting it within ``nut_window``
    nut_energy: float = 24.0  # a nut's energy, shared by the two that open it
    nut_window: float = 1.5
    kick_speed: float = 6.0  # m/s a kick gives a small stone, for a body of size and strength 1
    kick_drag: float = 5.0  # m/s a second a flying stone slows
    kick_harm: float = 1.2  # health a unit of weight times speed takes from a body it hits
    pits: bool = True  # a small stone dropped on soft ground (tall grass) sinks and leaves a pit
    pit_hold: float = 6.0  # seconds a pit holds a heavy body that walks into it
    pit_heavy: float = 1.0  # the least size a pit holds
    plateaus: int = 2  # raised ground; a medium stone pushed off its edge falls on what is below
    caves: int = 0  # covered ground under rock: a ring of rock with one narrow way in
    cave_r: float = 2.2  # a cave's inside, from its middle
    cave_gap: float = 1.0  # the width of its way in
    cave_dark: float = 0.3  # how far the eyes see inside a cave, as a share of the open's
    fall_harm: float = 8.0  # health a falling medium stone takes from a body it lands on
    sprout: float = 180.0  # seconds a berry lies on open ground before it grows into a plant
    plants_most: int = 140  # the most plants a world holds, seeds grown among them
    venom_cost: float = 0.01  # energy a second a unit of the gene venom costs to keep
    venom_harm: float = 3.0  # health a venomous bite takes beyond the bite, for a unit of venom
    guard: float = 0.5  # the armour a body on guard adds; it moves at a third of its pace
    display_cost: float = 0.04  # energy a moment of display costs
    pace: float = 1.0  # time compression: lives, growing up, regrowth, rot, days and years run
    # this much faster (a body moves as fast as ever)
    decide_every: int = 1  # moments between an animal's decisions; it holds its action between
    rest_every: int = 1  # a body that rests decides this many times more rarely still
    weak: float = 0.3  # the share of its store below which a hungry body weakens
    weakest: float = 0.35  # what is left of its speed and its bite with an empty store
    meat: float = 0.25  # the share of a dead body's store left as meat
    meat_lasts: float = 120.0
    # energy a second
    cost_rest: float = 0.025
    cost_legs: float = 0.004
    cost_agility: float = 0.003
    cost_move: float = 0.012
    cost_eye: float = 0.004
    cost_hearing: float = 0.0004
    cost_neuron: float = 0.00008
    cost_record: float = 0.0001
    # energy an event
    cost_lesson: float = 0.002
    cost_call: float = 0.02
    cost_bite: float = 0.02
    # senses
    seen_from: float = 12.0  # metres at which the start body is seen in the open
    still: float = 0.05  # m/s under which a body keeps still
    lying: float = 1.9  # metres a unit of size from which a still body in tall grass is seen
    echo: int = 5  # moments a heard call stays in the ear
    # signs: MARK leaves a sign with the word the body is saying, or said last; a body that faces
    # one within ``read_reach`` hears the word written on it, as if said there
    signs_each: int = 3  # the signs one animal keeps standing (a new one takes its oldest's place)
    signs_most: int = 60  # the signs the world holds (a new one takes the oldest's place)
    sign_lasts: float = 1200.0  # seconds a sign stands before it weathers away (rain wears it 3x)
    sign_cost: float = 0.1  # energy a sign costs to make
    read_reach: float = 1.5
    hear_error: float = 0.25  # the error of a heard call's place: radians, and a share of range
    # Evolution v2: each off by default, so a world without them lives as it did
    v2_genes: bool = False  # the v2 genes (drives and looks) drawn and mutated; else at their starts
    look_jump: float = 0.0  # the chance a look gene jumps to a fresh value at a birth (odd bodies)
    drives: bool = False  # the drives in the genes: filial and care_drive felt, pain felt by its gene
    filial_reach: float = 3.0  # metres within which a young one feels a parent near
    care_reach: float = 8.0  # metres within which a parent feels its own young eat
    youth_span: float = 0.0  # seconds a young one is young (the filial drive, watching); 0: maturity
    brain_mutation: bool = False  # a newborn's inherited synapses moved by its gene (the minds' host)
    watching: bool = False  # a young one that sees a parent is shown its action (a lesson, gene imitate)
    mate_distance: float = 0.0  # genetic distance (genes.distance) past which no young come; 0: off
    mate_edge: float = 0.3  # the share of mate_distance over which the chance of young falls to 0
    hybrid_cost: float = 0.5  # young of distant parents start weaker: x (1 - cost (d / mate_distance)^2)
    refusals: bool = False  # each courtship refused is an event (incompatible, choosy, unwilling)
    species_mate: bool = True  # bodies of two lineages (species from files, extra/lineage) may bear young together
    tallies: bool = False  # each animal's young, kills and the last that bit it (extra/tally): an arena's standings
    census: float = 0.0  # world seconds between censuses of the genome clusters (clades); 0: off
    census_link: float = 0.5  # two genomes nearer than this share of mate_distance share a clade
    clade_min: int = 3  # the fewest animals a clade of its own needs; a smaller cluster joins its nearest
    nursing: float = 0.0  # energy a young one's bite on its own parent takes as milk; 0: off
    nurse_keep: float = 0.4  # the share of its store a parent keeps from nursing
    seen_looks: bool = False  # an animal seen also shows its look: hue2, pattern, body, ornament
    exact_sums: bool = False  # the ears' sums in order, as the core sums them: the same life on any engine
    # v2's selection: hard times cost the unskilled
    bud_alone: float = 0.0  # seconds with no compatible partner near before a body may bear alone; 0: as ever
    bud_cost: float = 1.0  # what a young born alone costs its parent, times a young's usual cost
    attack_cost: float = 0.0  # energy a bite on another body costs the biter
    hurt_rest: float = 0.0  # seconds after a harm in which a body neither bears young nor courts
    grass_hides: float = 0.0  # metres within which a thing lying in tall grass is seen; 0: seen as ever
    poison_moves: bool = False  # each year the poison moves to the next plant colour
    poison_feeds: bool = False  # v2: a poisonous bite still feeds (the plant's food less the harm, and sickness); False: it feeds nothing
    poison_grace: float = 0.0  # the poison's harm in the first world year (a grace year; below 0: none); 0: full
    founder_store: float = 0.0  # the share of its store a founder starts with; 0: rules.newborn
    fixed: dict[str, float] = field(default_factory=dict)  # genes every animal holds at a value
    founder_genes: dict[str, float] = field(default_factory=dict)  # the founders' start, where not the genes' own
    scenarios: dict[str, dict] = field(default_factory=dict)  # wild.scenarios, by name

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def circular(a: np.ndarray, b: np.ndarray | float) -> np.ndarray:
    """The distance between two hues on the colour circle, 0 to 0.5."""
    d = np.abs(np.asarray(a) - b) % 1.0
    return np.minimum(d, 1.0 - d)


def rgb(hue: np.ndarray, s: float = 0.85, v: float = 0.95) -> np.ndarray:
    """A hue as red, green and blue, each 0 to 1."""
    h = (np.asarray(hue, dtype=np.float64) % 1.0) * 6.0
    k = np.stack([(5.0 + h) % 6.0, (3.0 + h) % 6.0, (1.0 + h) % 6.0], axis=-1)
    return v - v * s * np.clip(np.minimum(k, 4.0 - k), 0.0, 1.0)


def wrap(angle: np.ndarray) -> np.ndarray:
    return (np.asarray(angle) + np.pi) % (2.0 * np.pi) - np.pi


@dataclass
class Sensed:
    """What the living animals sense at one moment: one row an animal, in slot order.

    ``near`` (rays): 1 at the eye, 0 at the end of its reach or where the ray meets nothing; in
    three coarse steps where one eye alone sees the place, exact where two eyes' fields overlap.
    ``colour`` (rays x 3). ``ears`` (2 ears x 4 pitches). ``heard`` (notes x pitches, the call
    that ended within the last moments, else zeros). ``body``: hunger, fullness, pain, bump,
    speed, light, sickness, the energy the last moment brought. ``reward``: the body's own
    signal of the last moment (energy gained by eating, less pain). ``pose``: x, y, heading.
    ``rays``: each ray's direction in the world and how far it saw, for the cells a map takes
    as seen. ``seen``: one row a thing an eye reports (row, kind, x, y, hue; the hue of a rock
    is -1), the place as the eyes judge it. ``sounds``: one row a call heard (row, x, y), the
    place as the ears judge it."""

    slots: np.ndarray
    uids: np.ndarray
    near: np.ndarray
    colour: np.ndarray
    ears: np.ndarray
    heard: np.ndarray
    body: np.ndarray
    reward: np.ndarray
    pose: np.ndarray
    rays: np.ndarray
    seen: np.ndarray
    sounds: np.ndarray
    hits: np.ndarray = field(default_factory=lambda: np.zeros((0, G.RAYS), dtype=np.int64))
    # v2 (rules.watching): the action of a parent a young one sees, -1 for none, and the
    # lesson's weight (gene imitate, fading as it grows up); empty without the rule
    observed: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int64))
    observed_weight: np.ndarray = field(default_factory=lambda: np.zeros(0))
    holding: np.ndarray = field(default_factory=lambda: np.zeros((0, len(ITEMS))))


def cast(ox: np.ndarray, oy: np.ndarray, dx: np.ndarray, dy: np.ndarray, reach: np.ndarray,
         used: np.ndarray, partner: np.ndarray, tx: np.ndarray, ty: np.ndarray, tr: np.ndarray,
         far: np.ndarray, own: np.ndarray, width: float, height: float) -> tuple[np.ndarray, ...]:
    """The eyes' rays, with occlusion: pure, no draw from any generator, nothing changed.

    ``n`` observers with ``R`` rays each and ``m`` round targets. Inputs, all float64 unless
    named: ``ox``, ``oy`` (n,) the observers' places; ``dx``, ``dy`` (n, R) each ray's unit
    direction (cos and sin of its angle, computed by the caller); ``reach`` (n, R) how far each
    ray sees (0 for a ray no eye has); ``used`` (n, R) bool, a ray an eye has; ``partner``
    (n, R) the reach of another eye whose field holds the ray (0: none); ``tx``, ``ty``, ``tr``
    (m,) the targets' places and radii; ``far`` (m,) the distance beyond which a target is not
    seen (inf for all but bodies); ``own`` (n,) int64, each observer's own body among the
    targets (never seen by itself); ``width``, ``height`` the ground's walls.

    Per ray: the nearest target the ray enters in front of the observer within ``reach`` and
    ``far`` (``along`` = (t - o) . d, ``off2`` = |t - o|^2 - along^2, ``inside`` = r^2 - off2,
    ``hit`` = along - sqrt(max(inside, 0)); a target counts where inside > 0, hit > 0,
    hit <= reach and hit <= far; ties go to the lowest index), unless the wall (the nearest of
    the four sides along the ray) comes first within ``reach``. Returns ``target`` (n, R) int64,
    the index the argmin found (0 where the ray meets no target); ``hits`` (n, R) int64, the target
    met, ``WALL`` or ``NOTHING``; ``dist`` (n, R) the distance met (inf for nothing or a ray no eye
    has); ``judged`` (n, R) the distance as the eyes judge it, a share of ``reach``: exact
    (dist / reach) where ``partner >= dist``, else coarse, ``(min(floor(share * 3), 2) + .5) / 3``;
    ``near`` (n, R) 1 - judged where something is met, else 0; ``thing`` (n, R) bool, a target met.
    A port repeats these to the bit with the same float64 operations in this order."""
    n = len(ox)
    rays = dx.shape[1]
    ocx, ocy = tx[None, :] - ox[:, None], ty[None, :] - oy[:, None]  # (n, m)
    along = ocx[:, None, :] * dx[:, :, None] + ocy[:, None, :] * dy[:, :, None]  # (n, rays, m)
    off2 = (ocx**2 + ocy**2)[:, None, :] - along**2
    inside = tr[None, None, :] ** 2 - off2
    hit = along - np.sqrt(np.maximum(inside, 0.0))
    ok = (inside > 0.0) & (hit > 0.0) & (hit <= reach[:, :, None]) & (hit <= far[None, None, :])
    if len(tx):
        ok[np.arange(n), :, own] = False  # not its own body
    hit = np.where(ok, hit, np.inf)
    target = hit.argmin(axis=2) if hit.shape[2] else np.zeros((n, rays), dtype=np.int64)
    dist = np.take_along_axis(hit, target[:, :, None], axis=2)[:, :, 0] if hit.shape[2] else (
        np.full((n, rays), np.inf))
    with np.errstate(divide="ignore", invalid="ignore"):  # the wall around the ground
        wx = np.where(dx > 0, (width - ox[:, None]) / dx, np.where(dx < 0, -ox[:, None] / dx, np.inf))
        wy = np.where(dy > 0, (height - oy[:, None]) / dy, np.where(dy < 0, -oy[:, None] / dy, np.inf))
    wall = np.minimum(wx, wy)
    wall_first = (wall < dist) & (wall <= reach)
    thing = np.isfinite(dist) & ~wall_first & used
    hits = np.where(thing, target, np.where(wall_first & used, WALL, NOTHING))
    dist = np.where(thing, dist, np.where(wall_first, wall, np.inf))
    dist = np.where(used, dist, np.inf)
    both = partner >= dist
    safe = np.where(reach > 0, reach, 1.0)
    share = np.where(np.isfinite(dist), dist / safe, 1.0)
    coarse = (np.minimum(np.floor(share * 3.0), 2.0) + 0.5) / 3.0
    judged = np.where(both, share, coarse)
    near = np.where(np.isfinite(dist), 1.0 - judged, 0.0)
    return target, hits, dist, judged, near, thing


class World:
    """One world from a seed. ``animals`` are rows of arrays ``cap`` long; ``alive`` marks the
    living.

    Time runs in moments (``step``). An animal decides when its brain answers (``decide``) and
    holds that action until it decides again: run in lockstep (``apply``), every animal decides
    at every moment; a page whose brains answer late lets the world run on, each animal doing
    what it last decided."""

    def __init__(self, rules: Rules | None = None, seed: int = 0, minds: Any = None,
                 genomes: np.ndarray | None = None) -> None:
        self.rules = rules = rules or Rules()
        self.seed = int(seed)
        self.rng = np.random.default_rng(self.seed)
        self.tick = 0
        self._ground()
        cap = rules.cap + self.floor_room(rules)
        self.alive = np.zeros(cap, dtype=bool)
        self.uid = np.full(cap, -1, dtype=np.int64)
        self.parent = np.full(cap, -1, dtype=np.int64)
        self.family = np.full(cap, -1, dtype=np.int64)
        self.generation = np.zeros(cap, dtype=np.int64)
        self.mind = np.zeros(cap, dtype=np.int64)
        self.genome = np.zeros((cap, G.COUNT))
        self.x = np.zeros(cap)
        self.y = np.zeros(cap)
        self.heading = np.zeros(cap)
        self.speed = np.zeros(cap)
        self.energy = np.zeros(cap)
        self.born = np.zeros(cap, dtype=np.int64)
        self.dies = np.zeros(cap, dtype=np.int64)  # the moment old age ends it
        self.last_birth = np.zeros(cap, dtype=np.int64)
        self.hurt = np.zeros(cap)  # pain since its last sense
        self.life = np.zeros(cap)  # health: a bite takes it, a fed body regains it
        self.joy = np.zeros(cap)  # reward felt since its last sense beyond eating (young born)
        self.mate = np.full(cap, -1, dtype=np.int64)  # the partner it is mating with
        self.mate_until = np.zeros(cap, dtype=np.int64)
        self.urge = np.zeros(cap)  # the mating urge: grows while grown, fed and touching a partner
        self.parent2 = np.full(cap, -1, dtype=np.int64)
        self.bump = np.zeros(cap)  # whether it bumped into something since its last sense
        self.fed = np.zeros(cap)  # energy eaten since its last sense
        self.sick_until = np.zeros(cap, dtype=np.int64)
        self.action = np.zeros(cap, dtype=np.int64)  # the action it holds
        self.decided_at = np.zeros(cap, dtype=np.int64)  # the moment of its last decision
        self.next_decide = np.zeros(cap, dtype=np.int64)  # the moment its next decision falls due
        self.hold = np.ones(cap, dtype=np.int64)  # the moments its last decision holds for
        self.records = np.zeros(cap)  # the records its brain holds, paid every moment
        self.sound_slot = np.zeros(0, dtype=np.int64)  # calls heard, not yet sensed
        self.sound_x = np.zeros(0)
        self.sound_y = np.zeros(0)
        self.calling = np.full((cap, NOTES), -1, dtype=np.int64)  # the call it is uttering
        self.call_at = np.zeros(cap, dtype=np.int64)  # the note of it that sounds next
        self.echo = np.zeros((cap, HEARD))  # the word it heard last, as its ears got it
        self.echo_until = np.zeros(cap, dtype=np.int64)
        self.eaten = np.zeros(cap)  # energy eaten in its life
        self.next_uid = 0
        self.meat_x = np.zeros(0)
        self.meat_y = np.zeros(0)
        self.meat_energy = np.zeros(0)
        self.meat_until = np.zeros(0, dtype=np.int64)
        self.item_kind = np.zeros(0, dtype=np.int64)
        self.item_x = np.zeros(0)
        self.item_y = np.zeros(0)
        self.item_energy = np.zeros(0)
        self.item_hue = np.zeros(0)
        self.item_by = np.zeros(0, dtype=np.int64)  # the slot that holds it, -1 on the ground
        self.item_ox = np.zeros(0)  # where it was picked or torn off, or where it lay first
        self.item_oy = np.zeros(0)
        self.item_vx = np.zeros(0)  # a kicked stone's velocity
        self.item_vy = np.zeros(0)
        self.item_at = np.zeros(0, dtype=np.int64)  # when it came to lie where it lies
        self.item_by_kick = np.full(0, -1, dtype=np.int64)  # the slot whose kick sent it flying
        self.nut_first = np.full(0, -1, dtype=np.int64)  # a nut's first biter and when
        self.nut_at = np.zeros(0, dtype=np.int64)
        self.pit_x = np.zeros(0)  # pits: where a stone sank into soft ground
        self.pit_y = np.zeros(0)
        self.pit_full = np.zeros(0, dtype=bool)  # a pit that has held a body is filled
        self.held_until = np.zeros(cap, dtype=np.int64)  # a body held by a pit
        self.cloned = np.zeros(cap, dtype=bool)  # a hand's clone: its brain is its source's
        self.said = np.full((cap, NOTES), -1, dtype=np.int64)  # the word it said last
        self.species = np.zeros(cap, dtype=np.int64)  # 0 a grazer, 1 a hunter (rules.hunters)
        self.marked_at = np.full(cap, -1, dtype=np.int64)  # the decision its last sign came of
        self.sign_x, self.sign_y = np.zeros(0), np.zeros(0)
        self.sign_word = np.zeros((0, NOTES), dtype=np.int64)
        self.sign_by = np.zeros(0, dtype=np.int64)  # the uid that made it
        self.sign_at = np.zeros(0, dtype=np.int64)
        self.sign_until = np.zeros(0, dtype=np.int64)  # the moment it weathers away
        self.impress = np.zeros(cap)  # how much a chooser is taken by one suitor's gifts and displays
        self.impress_by = np.full(cap, -1, dtype=np.int64)  # that suitor's uid
        self.lush_until = 0  # rain: plants regrow fast until this moment
        self.dry_until = 0  # drought: no plant regrows until this moment
        self.season_shift = 0  # moments the hand moved the year on
        self.holding = np.full(cap, -1, dtype=np.int64)  # the item an animal holds
        self.events: list[dict[str, Any]] = []
        self.counts = self._zero_counts()
        self._eyes: dict[str, np.ndarray] = {}
        self.extra: dict[str, dict[str, np.ndarray]] = {}  # the scenarios' state
        self.edits: list[dict[str, Any]] = []  # a visitor's hand, with its moments
        if rules.bud_alone > 0.0 or rules.hurt_rest > 0.0:  # v2: when each was last harmed, and alone
            self.extra["selection"] = {"harmed": np.full(cap, -1, dtype=np.int64),
                                       "alone_since": np.full(cap, -1, dtype=np.int64)}
        if rules.watching:  # v2: the parent each young one watched at its last sense, and its action
            self.extra["watching"] = {"of": np.full(cap, -1, dtype=np.int64),
                                      "copied": np.full(cap, -1, dtype=np.int64)}
        if rules.tallies:  # each animal's young born, kills, and the uid of the last that bit it
            self.extra["tally"] = {"young": np.zeros(cap, dtype=np.int64), "kills": np.zeros(cap, dtype=np.int64),
                                   "by": np.full(cap, -1, dtype=np.int64)}
        if rules.census > 0.0:  # v2: each animal's clade, and the clades the censuses found
            self.extra["census"] = {
                "clade": np.full(cap, -1, dtype=np.int64), "id": np.zeros(0, dtype=np.int64),
                "from": np.zeros(0, dtype=np.int64), "born": np.zeros(0, dtype=np.int64),
                "count": np.zeros(0, dtype=np.int64), "name": np.zeros((0, NOTES), dtype=np.int64),
                "at": np.array([-1], dtype=np.int64), "outlier": np.zeros(cap, dtype=bool)}
        from . import scenarios

        for module, cfg in scenarios.active(self):
            if hasattr(module, "setup"):
                module.setup(self, cfg)
            else:
                self.extra[module.NAME] = {}
        for kind, many in ((PEBBLE, rules.pebbles), (STONE, rules.stones)):
            for _ in range(int(many)):
                x, y = self._free_place()
                self._add_item(kind, x, y, 0.0, -1.0)
        for k in range(len(self.plateau_x)):  # two medium stones on each plateau, near its edge
            for _ in range(2):
                a = self.rng.random() * 2.0 * np.pi
                d = self.plateau_r[k] - 0.6
                self._add_item(STONE, self.plateau_x[k] + d * np.cos(a), self.plateau_y[k] + d * np.sin(a), 0.0, -1.0)
        for _ in range(int(rules.nuts)):
            x, y = self._free_place()
            self._add_item(NUT, x, y, rules.nut_energy, NUT_HUE)
        count = rules.founders if genomes is None else len(genomes)
        if genomes is None:
            genomes = G.founders(self.rng, count, rules.spread, genes=self.gene_draws())
        genomes = np.array(genomes, dtype=np.float64)
        for name, value in (rules.founder_genes or {}).items():  # a preset's founders, then evolution
            genomes[:, G.INDEX[name]] = float(value)
        genomes = self._held(genomes)
        kinds = np.zeros(count, dtype=np.int64) if minds is None else np.asarray(minds)
        species = (np.arange(count) >= count - int(rules.hunters)).astype(np.int64)
        for i in np.flatnonzero(species):  # the hunters' founding line: strong jaws, a meat gut, red
            genomes[i, G.INDEX["jaw"]] = rules.hunter_jaw
            genomes[i, G.INDEX["gut"]] = 1.0
            genomes[i, G.INDEX["hue"]] = 0.98
        for i in range(count):
            at = self._free_place(room=0.3 * float(G.value(genomes[i], "size")) + 0.02)
            slot = self._bear(genomes[i], at, kind=int(kinds[i]), parent=-1, family=i, generation=0,
                              energy=rules.newborn, species=int(species[i]))
            if rules.founder_store > 0.0:  # v2: founders start fuller
                self.energy[slot] = rules.founder_store * float(self.store(np.array([slot]))[0])
        self.events.clear()
        self.founder_genomes = self.genome[self.alive].copy()
        self.founder_minds = self.mind[self.alive].copy()
        self.founder_species = self.species[self.alive].copy()

    # -- the ground -------------------------------------------------------------------------

    def _ground(self) -> None:
        r, rng = self.rules, self.rng
        w, h = int(np.ceil(r.width)), int(np.ceil(r.height))
        grass = np.zeros((w, h), dtype=bool)
        xs, ys = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5, indexing="ij")
        tries = 0
        while grass.mean() < r.grass and tries < 200:
            cx, cy = rng.random() * r.width, rng.random() * r.height
            rad = 1.5 + 3.0 * rng.random()
            grass |= (xs - cx) ** 2 + (ys - cy) ** 2 < rad**2
            tries += 1
        self.grass = grass
        rocks: list[tuple[float, float, float]] = []
        self.garden = None
        if r.garden:  # a ring of rocks, the gaps between them ``gap`` wide
            cx, cy = r.width * (0.3 + 0.4 * rng.random()), r.height * (0.3 + 0.4 * rng.random())
            ring, rock = 3.2, 0.7
            count = int(np.floor(2.0 * np.pi * ring / (2.0 * rock + r.gap)))
            turn = rng.random() * 2.0 * np.pi
            # the radius at which ``count`` rocks leave gaps of exactly ``gap``
            ring = (2.0 * rock + r.gap) / (2.0 * np.sin(np.pi / count))
            for k in range(count):
                a = turn + 2.0 * np.pi * k / count
                rocks.append((cx + ring * np.cos(a), cy + ring * np.sin(a), rock))
            self.garden = (float(cx), float(cy), float(ring))
        for _ in range(r.ridges):  # a line of rocks with gaps of several widths
            a = rng.random() * np.pi
            x, y = r.width * (0.15 + 0.7 * rng.random()), r.height * (0.15 + 0.7 * rng.random())
            for _ in range(5):
                rad = 0.5 + 0.4 * rng.random()
                if self._clear(rocks, x, y, rad + 0.3) and self._inside(x, y, rad):
                    rocks.append((x, y, rad))
                step = 2.0 * rad + 0.4 + 1.2 * rng.random()
                x, y = x + step * np.cos(a), y + step * np.sin(a)
        for _ in range(r.boulders):
            x, y, rad = rng.random() * r.width, rng.random() * r.height, 0.4 + 0.5 * rng.random()
            if self._clear(rocks, x, y, rad + 0.6) and self._inside(x, y, rad):
                rocks.append((x, y, rad))
        caves: list[tuple[float, float, float]] = []
        for _ in range(int(r.caves) * 40):  # a ring of rocks around a bare floor, one gap its door
            if len(caves) >= int(r.caves):
                break
            rad, wall = r.cave_r, 0.45
            x = rad + 1.5 + rng.random() * (r.width - 2 * rad - 3.0)
            y = rad + 1.5 + rng.random() * (r.height - 2 * rad - 3.0)
            if not self._clear(rocks, x, y, rad + 2 * wall + 0.8):
                continue
            if any(np.hypot(x - a, y - b) < 2 * rad + 3.0 for a, b, _ in caves):
                continue
            if self.garden is not None and np.hypot(x - self.garden[0], y - self.garden[1]) < rad + self.garden[2] + 2.0:
                continue
            door = rng.random() * 2.0 * np.pi - np.pi
            ring = rad + wall
            count = int(np.ceil(2.0 * np.pi * ring / 0.75))
            half = (r.cave_gap / 2.0 + wall) / ring
            for k in range(count):
                a = door + 2.0 * np.pi * (k + 0.5) / count
                if abs(wrap(a - door)) >= half:
                    rocks.append((x + ring * np.cos(a), y + ring * np.sin(a), wall))
            caves.append((x, y, door))
        cave = np.array(caves).reshape(-1, 3)
        self.cave_x, self.cave_y, self.cave_door = cave[:, 0].copy(), cave[:, 1].copy(), cave[:, 2].copy()
        rock = np.array(rocks).reshape(-1, 3)
        self.rock_x, self.rock_y, self.rock_r = rock[:, 0].copy(), rock[:, 1].copy(), rock[:, 2].copy()
        # plateaus: raised ground; a medium stone pushed off the edge falls on what is below
        plateaus: list[tuple[float, float, float]] = []
        for _ in range(int(r.plateaus) * 20):
            if len(plateaus) >= int(r.plateaus):
                break
            rad = 1.8 + 1.0 * rng.random()
            x, y = rad + 1 + rng.random() * (r.width - 2 * rad - 2), rad + 1 + rng.random() * (r.height - 2 * rad - 2)
            if self.garden is not None and np.hypot(x - self.garden[0], y - self.garden[1]) < rad + self.garden[2] + 1.0:
                continue
            if all(np.hypot(x - a, y - b) > rad + c + 1.0 for a, b, c in plateaus):
                plateaus.append((x, y, rad))
        plate = np.array(plateaus).reshape(-1, 3)
        self.plateau_x, self.plateau_y, self.plateau_r = plate[:, 0].copy(), plate[:, 1].copy(), plate[:, 2].copy()
        # plants: sites that hold a ripe plant or wait to regrow; a rich patch inside the garden
        sites: list[tuple[float, float]] = []
        if self.garden is not None:
            cx, cy, ring = self.garden
            for _ in range(max(6, r.plants // 8)):
                a, d = rng.random() * 2.0 * np.pi, (ring - 1.4) * np.sqrt(rng.random())
                sites.append((cx + d * np.cos(a), cy + d * np.sin(a)))
        tries = 0
        while len(sites) < r.plants and tries < 100 * r.plants:
            tries += 1
            x, y = 0.5 + rng.random() * (r.width - 1.0), 0.5 + rng.random() * (r.height - 1.0)
            if self._clear(rocks, x, y, 0.5) and (not caves or self.in_cave(x, y) < 0):
                sites.append((x, y))
        site = np.array(sites).reshape(-1, 2)
        self.plant_x, self.plant_y = site[:, 0].copy(), site[:, 1].copy()
        count = len(site)
        self.plant_kind = rng.integers(0, len(r.plant_hues), count)
        self.plant_energy = np.array(r.plant_energy)[self.plant_kind].astype(np.float64)
        self.plant_ripe_at = np.zeros(count, dtype=np.int64)
        # the knobs a run may turn while it lives (a season's flip): per kind
        self.poison = np.array(r.plant_poison, dtype=np.float64)
        top = max(r.plant_poison) if len(r.plant_poison) else 0.0
        if r.poison_grace != 0.0 and top > 0.0:  # a grace year: the poison milder (or none) until the first summer
            self.poison = self.poison * (max(r.poison_grace, 0.0) / top)

    def _held(self, genomes: np.ndarray) -> np.ndarray:
        """Genomes with the genes the rules fix at their values (a line's brain shape)."""
        for name, value in self.rules.fixed.items():
            genomes[..., G.INDEX[name]] = float(value)
        return genomes

    def _add_item(self, kind: int, x: float, y: float, energy: float, hue: float) -> int:
        self.item_vx = np.append(self.item_vx, 0.0)
        self.item_vy = np.append(self.item_vy, 0.0)
        self.item_at = np.append(self.item_at, self.tick)
        self.item_by_kick = np.append(self.item_by_kick, -1)
        self.nut_first = np.append(self.nut_first, -1)
        self.nut_at = np.append(self.nut_at, 0)
        self.item_kind = np.append(self.item_kind, kind)
        self.item_x = np.append(self.item_x, x)
        self.item_y = np.append(self.item_y, y)
        self.item_energy = np.append(self.item_energy, energy)
        self.item_hue = np.append(self.item_hue, hue)
        self.item_by = np.append(self.item_by, -1)
        self.item_ox = np.append(self.item_ox, x)
        self.item_oy = np.append(self.item_oy, y)
        return len(self.item_kind) - 1

    def _remove_items(self, gone: np.ndarray) -> None:
        if not gone.any():
            return
        index = np.cumsum(~gone) - 1  # each kept item's new index
        held = self.holding >= 0
        dropped = held & gone[np.maximum(self.holding, 0)]
        self.holding[dropped] = -1
        keep = held & ~dropped
        self.holding[keep] = index[self.holding[keep]]
        for name in ("item_kind", "item_x", "item_y", "item_energy", "item_hue", "item_by",
                     "item_ox", "item_oy", "item_vx", "item_vy", "item_at", "item_by_kick",
                     "nut_first", "nut_at"):
            setattr(self, name, getattr(self, name)[~gone])

    def _blocks(self) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Everything a body cannot pass: the rocks, and every stone on the ground."""
        stones = (self.item_by < 0) & ((self.item_kind == PEBBLE) | (self.item_kind == STONE))
        return (np.concatenate([self.rock_x, self.item_x[stones]]),
                np.concatenate([self.rock_y, self.item_y[stones]]),
                np.concatenate([self.rock_r, ITEM_RADIUS[self.item_kind[stones]]]))

    def _inside(self, x: float, y: float, rad: float) -> bool:
        r = self.rules
        return rad < x < r.width - rad and rad < y < r.height - rad

    def in_cave(self, x: Any, y: Any) -> Any:
        """The cave each place lies in (its index), or -1."""
        xs, ys = np.asarray(x, dtype=np.float64), np.asarray(y, dtype=np.float64)
        cx = getattr(self, "cave_x", np.zeros(0))
        if not len(cx):
            return np.full(xs.shape, -1, dtype=np.int64) if xs.ndim else -1
        d = np.hypot(xs[..., None] - cx, ys[..., None] - self.cave_y) - self.rules.cave_r
        k = d.argmin(axis=-1)
        out = np.where(np.take_along_axis(d, k[..., None], axis=-1)[..., 0] < 0.0, k, -1)
        return out if xs.ndim else int(out)

    @staticmethod
    def _clear(rocks: list[tuple[float, float, float]], x: float, y: float, rad: float) -> bool:
        return all((x - a) ** 2 + (y - b) ** 2 >= (rad + c) ** 2 for a, b, c in rocks)

    def _free_place(self, near: tuple[float, float] | None = None, room: float = 0.6) -> tuple[float, float]:
        """A place clear of rocks and stones, with ``room`` (a body's radius) beside every living
        body: the first of up to 60 drawn; where none is, the drawn place with the most room."""
        r, rng = self.rules, self.rng
        best, most = None, -np.inf
        for _ in range(60):
            if near is None:
                x, y = 1.0 + rng.random() * (r.width - 2.0), 1.0 + rng.random() * (r.height - 2.0)
            else:
                a, d = rng.random() * 2.0 * np.pi, 0.8 + 1.2 * rng.random()
                x, y = near[0] + d * np.cos(a), near[1] + d * np.sin(a)
            if not (0.6 < x < r.width - 0.6 and 0.6 < y < r.height - 0.6):
                continue
            if not self._on_land(x, y):  # a scenario's ground no body is put on (the sea)
                continue
            bx, by, br = self._blocks() if hasattr(self, "item_kind") else (
                self.rock_x, self.rock_y, self.rock_r)
            if not ((x - bx) ** 2 + (y - by) ** 2 >= (br + 0.65) ** 2).all():
                continue
            living = np.flatnonzero(getattr(self, "alive", np.zeros(0, dtype=bool)))
            if len(living):
                gap = float((np.hypot(x - self.x[living], y - self.y[living]) - self.radius(living)).min())
                if gap < room:
                    if gap > most:
                        best, most = (float(x), float(y)), gap
                    continue
            return float(x), float(y)
        if best is not None:
            return best
        return (float(near[0]), float(near[1])) if near is not None else (r.width / 2, r.height / 2)

    # -- bodies -----------------------------------------------------------------------------

    def gene(self, name: str, slots: Any = slice(None)) -> np.ndarray:
        return G.value(self.genome[slots], name)

    def radius(self, slots: Any = slice(None)) -> np.ndarray:
        return 0.3 * self.gene("size", slots)

    def voice(self, slot: int) -> V.Voice:
        """An animal's voice: its body sets pitch, formants and speed, its gene ``tone`` the
        pitch within that, its line the accent."""
        return V.Voice.of_body(float(self.gene("size", slot)), accent=float(self.gene("accent", slot)),
                               jaw=float(self.gene("jaw", slot)), legs=float(self.gene("legs", slot)),
                               agility=float(self.gene("agility", slot)))

    def loudness(self, slots: Any) -> np.ndarray:
        """How far a voice carries, from the body's strength (jaw and size)."""
        return np.clip(0.35 + 0.5 * self.gene("jaw", slots) * self.gene("size", slots), 0.2, 1.2)

    def heard_as(self, word: Any, slot: int) -> np.ndarray:
        """A word said by ``slot`` as an ear gets it: per syllable its eight bands, at unit length
        each, in the speaker's voice; ``HEARD`` values, zeros past the word's end."""
        # kept by the speaker's uid: a slot is reused by a newborn of another voice, a uid never
        key = (tuple(int(v) for v in word), int(self.uid[slot]))
        cache = self.__dict__.setdefault("_heard_cache", {})
        if key not in cache:
            if len(cache) > 4096:
                cache.clear()
            out = np.zeros((NOTES, BANDS))
            if len(key[0]):
                out[: len(key[0])] = V.ear(list(key[0]), self.voice(slot), self.rules.exact_sums)
            cache[key] = out.ravel()
        return cache[key]

    def store(self, slots: Any = slice(None)) -> np.ndarray:
        """The energy a body holds at most: by its size, a hunter's less (``hunter_store``)."""
        out = self.rules.store * self.gene("size", slots) ** 2
        if self.rules.hunters > 0:
            out = out * np.where(self.species[slots] == 1, self.rules.hunter_store, 1.0)
        return out

    def diet(self, slots: Any) -> tuple[np.ndarray, np.ndarray]:
        """The share of a plant's and of meat's energy each body gets: by its gene gut (plants
        1 - 0.8 gut, meat gut); where two species live, a grazer none of meat's and a hunter none
        of a plant's."""
        gut = self.gene("gut", slots)
        plant, meat = 1.0 - 0.8 * gut, gut
        if self.rules.hunters > 0:
            grazer = self.species[slots] == 0
            plant, meat = np.where(grazer, plant, 0.0), np.where(grazer, 0.0, meat)
        return plant, meat

    def neurons(self, slots: Any = slice(None)) -> np.ndarray:
        """The neurons a brain has in use: its code, two regions and its working trace."""
        return 128.0 + 3.0 * self.gene("width", slots)

    def _bear(self, genome: np.ndarray, at: tuple[float, float], *, kind: int, parent: int,
              family: int, generation: int, energy: float, species: int = 0) -> int:
        """A new animal in a free slot, of ``species``; gives its slot."""
        slot = int(np.flatnonzero(~self.alive)[0])
        r = self.rules
        if hasattr(self, "species"):
            self.species[slot] = species
        census = self.extra.get("census")
        if census is not None:  # a young one is of its bearer's clade until the next census
            bearer = np.flatnonzero(self.alive & (self.uid == parent)) if parent >= 0 else []
            census["clade"][slot] = census["clade"][bearer[0]] if len(bearer) else -1
        lineage = self.extra.get("lineage")
        if lineage is not None:  # a young one is of its bearer's lineage (its species)
            bearer = np.flatnonzero(self.alive & (self.uid == parent)) if parent >= 0 else []
            lineage["of"][slot] = lineage["of"][bearer[0]] if len(bearer) else -1
        tally = self.extra.get("tally")
        if tally is not None:  # its own tallies from nothing; one more young for its bearer
            bearer = np.flatnonzero(self.alive & (self.uid == parent)) if parent >= 0 else []
            if len(bearer):
                tally["young"][bearer[0]] += 1
            tally["young"][slot], tally["kills"][slot], tally["by"][slot] = 0, 0, -1
        self.alive[slot] = True
        self.uid[slot] = self.next_uid
        self.next_uid += 1
        self.parent[slot], self.family[slot], self.generation[slot] = parent, family, generation
        self.mind[slot] = kind
        self.genome[slot] = genome
        self.x[slot], self.y[slot] = at
        self.heading[slot] = self.rng.random() * 2.0 * np.pi - np.pi
        self.speed[slot] = 0.0
        self.energy[slot] = energy
        self.born[slot] = self.tick
        life = r.lifespan * (0.85 + 0.3 * self.rng.random()) / r.pace
        self.dies[slot] = self.tick + int(life / r.dt)
        self.last_birth[slot] = self.tick
        self.hurt[slot] = self.bump[slot] = self.fed[slot] = self.records[slot] = 0.0
        if hasattr(self, "cloned"):
            self.cloned[slot] = False
            self.held_until[slot] = 0
            self.impress[slot], self.impress_by[slot] = 0.0, -1
        if hasattr(self, "said"):
            self.said[slot], self.marked_at[slot] = -1, -1
        self.life[slot] = r.health * float(G.value(genome, "size"))
        self.joy[slot] = 0.0
        self.mate[slot], self.mate_until[slot], self.parent2[slot] = -1, 0, -1
        self.urge[slot] = 0.0
        self.holding[slot] = -1
        self.action[slot] = REST
        self.decided_at[slot] = self.tick
        if hasattr(self, "next_decide"):
            self.next_decide[slot], self.hold[slot] = self.tick, 1
        kept = self.sound_slot != slot
        self.sound_slot, self.sound_x, self.sound_y = (
            self.sound_slot[kept], self.sound_x[kept], self.sound_y[kept])
        self.sick_until[slot] = 0
        self.calling[slot] = -1
        self.call_at[slot] = 0
        self.echo[slot] = 0.0
        self.echo_until[slot] = 0
        self.eaten[slot] = 0.0
        self._eyes = {}
        if r.care > 0 and parent >= 0:
            self.counts["young_born"] += 1
        self.events.append({"what": "birth", "uid": int(self.uid[slot]), "parent": int(parent),
                            "slot": slot, "x": float(at[0]), "y": float(at[1])})
        self.counts["births"] += 1
        return slot

    def eyes(self) -> dict[str, np.ndarray]:
        """Every slot's eyes at the cap's shape (``genes.eyes``), with for each ray the reach
        of the widest other eye whose field holds the ray (0: no eye overlaps it)."""
        if not self._eyes:
            e = G.eyes(self.genome)
            off = wrap(e["angle"][:, :, None] - e["face"][:, None, :])  # ray against each eye
            inside = (np.abs(off) < 0.5 * e["width"][:, None, :]) & e["has"][:, None, :]
            other = np.arange(G.EYES)[None, None, :] != e["eye"][:, :, None]
            e["partner"] = np.where(inside & other, e["range"][:, None, :], 0.0).max(axis=2)
            self._eyes = e
        return self._eyes

    def light(self, tick: int | None = None) -> float:
        """1 at noon, 0 at midnight; 1 always in a world without nights."""
        if not self.rules.night:
            return 1.0
        t = (self.tick if tick is None else tick) * self.rules.dt
        return float(np.clip(0.5 + 1.6 * np.sin(2.0 * np.pi * t * self.rules.pace / self.rules.day), 0.0, 1.0))

    SEASONS = ("spring", "summer", "autumn", "winter")

    def _year_moments(self) -> int:
        r = self.rules
        return max(1, int(round(r.year / r.pace / r.dt)))

    def calendar(self, tick: int | None = None) -> dict[str, Any]:
        """The world's calendar at a moment: ``day`` (from 1) and the ``hour`` of it (0 to 23),
        a day being ``rules.day`` world seconds (shorter by ``pace``); with seasons (``year``)
        also the ``year`` (from 1), the ``day_of_year``, the ``days_a_year`` and the ``season``:
        spring, summer and autumn share the part of the year before winter alike."""
        r = self.rules
        t = (self.tick if tick is None else tick) * r.dt
        day = r.day / r.pace
        out: dict[str, Any] = {"day": int(t // day) + 1, "hour": int((t % day) / day * 24.0),
                               "day_seconds": round(day, 3)}
        year_s, winter = r.year, r.winter
        if year_s <= 0 and "seasons" in (r.scenarios or {}):  # a year of the seasons scenario's
            cfg = r.scenarios["seasons"] or {}
            year_s, winter = float(cfg.get("year", 600.0)), float(cfg.get("winter", 0.5))
        if year_s > 0:
            moments = max(1, int(round(year_s / r.pace / r.dt)))
            at = ((self.tick if tick is None else tick) + self.season_shift) % moments
            year = moments * r.dt
            start = int(round((1.0 - winter) * moments))
            season = 3 if at >= start else min(2, int(3 * at / max(start, 1)))
            out.update(year=int(((self.tick if tick is None else tick) + self.season_shift) // moments) + 1,
                       day_of_year=int(at * r.dt // day) + 1, days_a_year=round(year / day, 2),
                       season=self.SEASONS[season])
        return out

    def sight(self) -> float:
        r = self.rules
        return r.night_sight + (1.0 - r.night_sight) * self.light()

    def in_grass(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        w, h = self.grass.shape
        return self.grass[np.clip(x.astype(np.int64), 0, w - 1), np.clip(y.astype(np.int64), 0, h - 1)]

    def seen_from(self, slots: np.ndarray) -> np.ndarray:
        """How far off each body is seen: by its size, its colour against the ground it stands
        on, and the tall grass that hides a small body; a body that keeps still in tall grass
        (moving under ``still`` m/s) is seen from no further than ``lying`` m a unit of size, as
        a designed hunter lying in wait there is."""
        r = self.rules
        size, hue = self.gene("size", slots), self.gene("hue", slots)
        grass = self.in_grass(self.x[slots], self.y[slots])
        ground = np.where(grass, GRASS, SAND)
        contrast = np.minimum(1.0, circular(hue, ground) / 0.25)
        hidden = np.where(grass, 0.6 * np.minimum(1.0, size / 1.5), 1.0)
        far = r.seen_from * size * (0.3 + 0.7 * contrast) * hidden
        lying = grass & (self.speed[slots] < r.still)
        return np.where(lying, np.minimum(far, r.lying * size), far)

    # -- the senses ------------------------------------------------------------------------------

    def sense(self, slots: Any = None, take: bool = True) -> Sensed:
        """What the eyes, ears and body of ``slots`` (every living animal unless given) report
        at this moment. An animal's ``reward`` is what its body felt since its last sense (the
        energy it ate, less pain) and its ``sounds`` the calls it heard end since then: the sense
        takes both (``take=False`` reads them and leaves them, for a page that watches)."""
        r = self.rules
        living = np.flatnonzero(self.alive)
        slots = living if slots is None else np.asarray(slots, dtype=np.int64).reshape(-1)
        slots = slots[self.alive[slots]]
        n = len(slots)
        eyes = self.eyes()
        used = eyes["used"][slots]
        factor = self.sight()
        dark = np.where(self.in_cave(self.x[slots], self.y[slots]) >= 0, r.cave_dark, 1.0) if len(
            self.cave_x) else np.ones(n)
        reach = eyes["reach"][slots] * factor * dark[:, None]
        angle = self.heading[slots, None] + eyes["angle"][slots]
        dx, dy = np.cos(angle), np.sin(angle)
        ox, oy = self.x[slots], self.y[slots]
        # everything a ray can meet: rocks, ripe plants, meat, bodies
        ripe = np.flatnonzero(self.plant_ripe_at <= self.tick)
        ground = np.flatnonzero(self.item_by < 0)
        ik = self.item_kind[ground]
        item_kind = np.select([(ik == BERRY) | (ik == NUT), ik == CHUNK], [PLANT, MEAT], ROCK)
        item_hue = np.where((ik == BERRY) | (ik == NUT), self.item_hue[ground],
                            np.where(ik == CHUNK, 0.04, -1.0))
        item_rgb = np.where((ik == BERRY)[:, None], rgb(np.maximum(item_hue, 0.0)).reshape(-1, 3),
                            np.where((ik == CHUNK)[:, None], np.array([[0.55, 0.2, 0.15]]),
                                     np.where((ik == NUT)[:, None], np.array([[0.45, 0.3, 0.15]]),
                                              np.array([[0.62, 0.62, 0.6]]))))
        # hunters: seen as animals of their own red, hardly at all in tall grass
        hunters = self.extra.get("predators")
        hx = hunters["x"] if hunters else np.zeros(0)
        hy = hunters["y"] if hunters else np.zeros(0)
        hfar = np.where(self.in_grass(hx, hy), 2.5, 14.0) if len(hx) else np.zeros(0)
        hr, hh = np.full(len(hx), 0.4), np.full(len(hx), 0.98)
        hc = np.tile([0.6, 0.1, 0.12], (len(hx), 1))
        for module, cfg in self._scenarios():  # a scenario's designed bodies (a herd), seen as animals
            if hasattr(module, "bodies"):
                b = module.bodies(self, cfg)
                hx, hy = np.concatenate([hx, b["x"]]), np.concatenate([hy, b["y"]])
                hr, hh = np.concatenate([hr, b["r"]]), np.concatenate([hh, b["hue"]])
                hc = np.concatenate([hc, b["rgb"].reshape(-1, 3)])
                hfar = np.concatenate([hfar, b["far"]])
        # signs: small posts of pale wood (a solid thing of their own hue, as the brain's four
        # kinds of thing hold them: with the rocks' unit and a colour no rock has)
        ns = len(self.sign_x)
        tx = np.concatenate([self.rock_x, self.plant_x[ripe], self.meat_x, self.item_x[ground],
                             self.sign_x, hx, self.x[living]])
        ty = np.concatenate([self.rock_y, self.plant_y[ripe], self.meat_y, self.item_y[ground],
                             self.sign_y, hy, self.y[living]])
        tr = np.concatenate([self.rock_r, np.full(len(ripe), 0.3), np.full(len(self.meat_x), 0.3),
                             ITEM_RADIUS[ik], np.full(ns, SIGN_RADIUS), hr,
                             self.radius(living)])
        tk = np.concatenate([np.full(len(self.rock_x), ROCK), np.full(len(ripe), PLANT),
                             np.full(len(self.meat_x), MEAT), item_kind, np.full(ns, ROCK),
                             np.full(len(hx), ANIMAL), np.full(len(living), ANIMAL)])
        plant_hue = np.array(r.plant_hues)[self.plant_kind[ripe]]
        body_hue = self.gene("hue", living)
        th = np.concatenate([np.full(len(self.rock_x), -1.0), plant_hue,
                             np.full(len(self.meat_x), 0.04), item_hue, np.full(ns, SIGN_HUE),
                             hh, body_hue])
        tc = np.concatenate([np.full((len(self.rock_x), 3), 0.5), rgb(plant_hue).reshape(-1, 3),
                             np.tile([0.55, 0.2, 0.15], (len(self.meat_x), 1)), item_rgb,
                             np.tile([0.85, 0.74, 0.52], (ns, 1)),
                             hc, rgb(body_hue).reshape(-1, 3)])
        first_body = len(tx) - len(living)
        far = np.concatenate([np.full(first_body - len(hx), np.inf), hfar, self.seen_from(living)])
        if r.grass_hides > 0.0 and len(ground):  # v2: a thing lying in tall grass is seen only near
            at = len(self.rock_x) + len(ripe) + len(self.meat_x)
            hidden = self.in_grass(self.item_x[ground], self.item_y[ground])
            far[at:at + len(ground)] = np.where(hidden, r.grass_hides, np.inf)
        own = first_body + np.searchsorted(living, slots)
        partner = eyes["partner"][slots] * factor * dark[:, None]
        target, hits, dist, judged, near, thing = cast(
            ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, r.width, r.height)
        colour = np.zeros((n, G.RAYS, 3))
        colour[thing] = tc[target[thing]]
        colour[hits == WALL] = 0.25
        colour *= (0.35 + 0.65 * self.light()) * dark[:, None, None]
        # each thing an eye reports, once: its kind, where the eyes judge it to be, its hue
        rows, rays = np.nonzero(thing)
        seen = np.zeros((0, 5))
        if len(rows):
            t = target[rows, rays]
            d = judged[rows, rays] * reach[rows, rays] + tr[t]
            px, py = ox[rows] + d * dx[rows, rays], oy[rows] + d * dy[rows, rays]
            pair, back = np.unique(rows * len(tx) + t, return_inverse=True)
            many = np.bincount(back).astype(np.float64)
            seen = np.stack([
                (pair // len(tx)).astype(np.float64), tk[pair % len(tx)].astype(np.float64),
                np.bincount(back, weights=px) / many, np.bincount(back, weights=py) / many,
                th[pair % len(tx)]], axis=1)
        if r.seen_looks:  # v2: what an animal seen looks like, so mate choice by look can be learned
            looks = np.zeros((len(tx), 4))
            looks[first_body:] = self.looks(living)
            seen = np.concatenate([seen, looks[pair % len(tx)] if len(rows) else np.zeros((0, 4))], axis=1)
        # the ears: the syllable every word sounds at this moment, as its eight bands, louder in
        # the nearer ear
        ears = np.zeros((n, 2, BANDS))
        callers = living[(self.calling[living, 0] >= 0) & (self.call_at[living] >= 0)]
        if len(callers):
            bands = np.stack([self.heard_as([self.calling[c, self.call_at[c]]], int(c))[:BANDS]
                              for c in callers])  # (callers, bands)
            sx, sy = self.x[callers], self.y[callers]
            away = np.hypot(sx[None, :] - ox[:, None], sy[None, :] - oy[:, None])  # (n, callers)
            loud = self.loudness(callers)[None, :] * np.maximum(
                0.0, 1.0 - away / self.gene("hearing", slots)[:, None])
            loud[slots[:, None] == callers[None, :]] = 0.0  # its own call is its voice's
            side = np.sin(wrap(np.arctan2(sy[None, :] - oy[:, None], sx[None, :] - ox[:, None])
                               - self.heading[slots, None]))  # 1: straight to the left
            for ear, sign in ((0, 1.0), (1, -1.0)):
                part = loud * (0.65 + 0.35 * sign * side)  # (n, callers)
                if r.exact_sums:  # in order from 0.0, as the core sums it
                    total = np.zeros((n, BANDS))
                    for c in range(len(callers)):
                        total += part[:, c:c + 1] * bands[c][None, :]
                    ears[:, ear, :] += total
                else:
                    ears[:, ear, :] += part @ bands
        for module, cfg in self._scenarios():  # a scenario's sights and sounds (a funnel, a roar)
            if hasattr(module, "sense"):
                module.sense(self, slots, {"colour": colour, "ears": ears, "angle": angle,
                                           "dist": dist, "dark": dark,
                                           "spacing": eyes["spacing"][slots]}, cfg)
        heard = np.where((self.echo_until[slots] > self.tick)[:, None], self.echo[slots], 0.0)
        # the calls heard end since the last sense, each where the ears judged it
        mine = np.isin(self.sound_slot, slots)
        index = {int(v): i for i, v in enumerate(slots)}
        sounds = np.stack([np.array([index[int(v)] for v in self.sound_slot[mine]], dtype=np.float64),
                           self.sound_x[mine], self.sound_y[mine]], axis=1).reshape(-1, 3)
        if take:
            self.sound_slot, self.sound_x, self.sound_y = (
                self.sound_slot[~mine], self.sound_x[~mine], self.sound_y[~mine])
        store = self.store(slots)
        level = np.clip(self.energy[slots] / store, 0.0, 1.0)
        body = np.stack([
            1.0 - level, level, np.minimum(self.hurt[slots], 1.0), self.bump[slots],
            self.speed[slots] / (r.speed * 2.0), np.full(n, self.light()),
            (self.sick_until[slots] > self.tick).astype(np.float64),
            np.clip(self.fed[slots] / 8.0, 0.0, 1.0)], axis=1)
        observed, observed_weight = (self._watched(slots, living, hits, first_body) if r.watching
                                     else (np.zeros(0, dtype=np.int64), np.zeros(0)))
        felt = G.value(self.genome[slots], "pain") if r.drives else 1.0  # the gene pain, with drives
        reward = self.fed[slots] / 8.0 - felt * self.hurt[slots] + self.joy[slots]
        if take:
            self.fed[slots] = self.hurt[slots] = self.bump[slots] = self.joy[slots] = 0.0
        return Sensed(
            slots=slots, uids=self.uid[slots].copy(), near=near,
            colour=colour.reshape(n, G.RAYS * 3), ears=ears.reshape(n, 2 * BANDS), heard=heard,
            body=body, reward=reward,
            pose=np.stack([ox, oy, self.heading[slots]], axis=1),
            rays=np.stack([angle, np.where(used, np.minimum(dist, reach), 0.0),
                           eyes["spacing"][slots]], axis=2),
            seen=seen, sounds=sounds, hits=hits, observed=observed, observed_weight=observed_weight,
            holding=np.where((self.holding[slots] >= 0)[:, None],
                             np.eye(len(ITEMS))[self.item_kind[np.maximum(self.holding[slots], 0)]]
                             if len(self.item_kind) else np.zeros((n, len(ITEMS))), 0.0))

    # -- what the animals do ------------------------------------------------------------------------

    def decide(self, slots: Any, actions: Any, calls: Any = None, lessons: Any = None,
               records: Any = None) -> None:
        """The decisions of ``slots``: each holds its action from now until its next decision.
        ``calls`` (animals x notes, -1 where no note) holds the call each begins (it sounds from
        the next moment, a note a moment); ``lessons`` are the lessons its brain took for this
        decision, paid at once, and ``records`` the records it holds, paid every moment. An
        animal no longer alive is passed over."""
        r = self.rules
        slots = np.asarray(slots, dtype=np.int64).reshape(-1)
        n = len(slots)
        actions = np.asarray(actions, dtype=np.int64).reshape(n)
        alive = self.alive[slots]
        slots, actions = slots[alive], actions[alive]
        self.action[slots] = actions
        self.decided_at[slots] = self.tick
        hold = int(max(1, r.decide_every)) * np.where(actions == REST, int(max(1, r.rest_every)), 1)
        self.hold[slots] = hold
        self.next_decide[slots] = self.tick + hold
        if records is not None:
            self.records[slots] = np.asarray(records, dtype=np.float64).reshape(n)[alive]
        if lessons is not None:
            self.energy[slots] -= r.cost_lesson * np.asarray(lessons, dtype=np.float64).reshape(n)[alive]
        if calls is None:
            return
        calls = np.asarray(calls, dtype=np.int64).reshape(n, NOTES)[alive]
        for b in np.flatnonzero((calls[:, 0] >= 0) & (self.calling[slots, 0] < 0)):
            s = int(slots[b])
            notes = np.clip(calls[b], -1, SYLLABLES - 1)
            stop = np.flatnonzero(notes < 0)
            if len(stop):
                notes[stop[0]:] = -1  # a word is its syllables in a row
            self.calling[s] = notes
            self.said[s] = notes
            self.call_at[s] = -1  # its first syllable sounds at the next moment
            loud = float(self.loudness(s))
            self.energy[s] -= r.cost_call * loud
            self.counts["calls"][self.mind[s]] += 1
            if r.care > 0:  # a call with kin near, or with none
                kin = np.flatnonzero(self.alive & (self.family == self.family[s]))
                kin = kin[(kin != s) & (np.hypot(self.x[kin] - self.x[s], self.y[kin] - self.y[s]) < 6.0)]
                self.counts["calls_near_kin" if len(kin) else "calls_far_from_kin"] += 1
            word = [int(v) for v in notes if v >= 0]
            v = self.voice(s)
            self.events.append({"what": "call", "uid": int(self.uid[s]), "notes": word,
                                "spelled": V.spell(word), "loud": loud,
                                "voice": {"pitch": v.pitch, "scale": v.scale, "speed": v.speed,
                                          "accent": v.accent, "loud": v.loud},
                                "x": float(self.x[s]), "y": float(self.y[s])})

    def apply(self, slots: Any, actions: Any, calls: Any = None, lessons: Any = None,
              records: Any = None) -> None:
        """The decisions of ``slots`` (``decide``), then one moment of the world (``step``)."""
        self.decide(slots, actions, calls, lessons, records)
        self.step()

    def stale(self) -> int:
        """How far the world runs past the decision that fell due longest ago, counted as with a
        decision every moment: 1 when every due decision came (0 with none alive)."""
        living = self.alive & (self.mind != RANDOM)
        if not living.any():
            return 0
        return max(0, int(self.tick - self.next_decide[living].min()) + 1)

    def due(self, slots: Any = None) -> np.ndarray:
        """The living slots (of ``slots``, or all) whose next decision falls due at this moment
        or fell due before: an animal decides at its first moment, then ``hold`` moments after
        each decision (``decide_every``, times ``rest_every`` for a body at rest), and at once
        after a harm or a word heard (``wake``)."""
        slots = np.flatnonzero(self.alive) if slots is None else np.asarray(slots, dtype=np.int64)
        return slots[self.alive[slots] & (self.next_decide[slots] <= self.tick)]

    def wake(self, slots: Any) -> None:
        """A harm, a word heard or a scenario's sign brings the next decision of ``slots`` to the
        next moment."""
        slots = np.asarray(slots, dtype=np.int64).reshape(-1)
        self.next_decide[slots] = np.minimum(self.next_decide[slots], self.tick + 1)

    def step(self) -> None:
        """One moment of the world: every living animal does the action it holds.

        Inputs: the world's arrays (``ARRAYS``, ``extra``) and its one generator ``rng``; nothing
        else (no clock, no brain). Output: the same arrays one moment on, ``events`` appended,
        ``counts`` added to. The order of work, and of the draws from ``rng``, which a port must
        keep to repeat a world to the bit:

        1. Movement of every living slot in slot order (no draw; a body on GUARD is slower, one
           held by a pit stands, a young one needing care moves at ``care_speed``), then pushes of
           medium stones (no draw; a stone pushed over a plateau's edge falls and may hurt a body
           below; a pushed stone knocks a sign over), then collisions with rocks and stones (no
           draw), then open pits that take a heavy body (no draw), then bodies pushed apart where
           they overlap (``_bodies``: rounds over the pairs one sweep along x finds, no draw).
        2. Bites: held food eaten, in slot order (no draw); food on the ground, in slot order (no
           draw; a nut opens to a second biter within ``nut_window``); the young that need care
           leave the biters; then the biters left in ``rng.permutation(n)`` order; an eaten-up
           plant draws ``rng.random()`` once for its regrowth; a bite with no food in reach lands
           on an animal (no draw). What food gives is ``diet`` (two species: a grazer none of
           meat, a hunter none of a plant).
        3. Grab and drop in slot order (a small stone dropped in grass leaves a pit; food set down
           before another is a gift, and feeds a young one at once); a plant picked bare draws
           ``rng.random()`` once. Then kicks in slot order (a kick knocks a sign over), kicked
           stones flying in item order, displays, signs set (``_mark``), signs read (``_read``),
           signs weathered, berries that sprout, rot (none draws).
        4. The scenarios' ``moment`` hooks in the order the rules name them (each documents its
           own draws: the tornado, the herd).
        5. Hearing (``_hear``): for each word that ends at this moment, in slot order of its
           speaker, ``rng.normal`` then ``rng.normal`` for its listeners' bearing and distance.
        6. The energy budget (no draw; venom, display, a young one's keep, the cold); ``tick``
           increases; the season (a winter's start draws ``rng.random(plants)``).
        7. Deaths (no draw); births: courtships that end (each young: ``rng.random(genes)`` for its
           parents' genes, then ``mutate``, ``rng.random()`` for which parent bears it, then
           ``_free_place`` and ``_bear``), the mating urge (``rng.random(touching)``), new
           courtships (``rng.random()`` a partner asked), budding in slot order (``mutate``,
           ``_free_place``, ``_bear`` a young); the reseeding floor (with two species, the
           grazers' floor then the hunters').
        8. Meat that is eaten up or old is removed (no draw).

        The sense pass (``sense``) draws nothing; nor does ``decide``.

        ``_bear`` draws ``rng.random()`` for the heading and ``rng.random()`` for the lifespan;
        ``_free_place`` draws up to 60 pairs (or an angle and a distance near a parent) until a
        place is free; ``genes.mutate`` draws ``standard_normal(genes)``, ``random(genes)`` twice."""
        m = self._phase_move()
        self._phase_bites(m)
        self._phase_things(m)
        self._phase_scenarios(m)
        self._phase_hearing(m)
        self._phase_energy(m)
        self._phase_life(m)

    # The step's phases, in its order. Each takes the moment's scratch ``m`` (the living slots at
    # the moment's start, their actions, the body measures movement found, and the energy and pain
    # the moment brings them) and changes the world's arrays; ``PHASES`` names them for a port and
    # for core/check/world_replay.py, which gates each phase from the state and scratch it begins
    # with to those it ends with.
    PHASES = ("move", "bites", "things", "scenarios", "hearing", "energy", "life")
    SCRATCH = ("slots", "actions", "n", "size", "legs", "agility", "radius", "strength", "weight",
               "held", "young", "x", "y", "heading", "moved", "gained", "pain")

    def _phase_move(self) -> dict[str, Any]:
        """1. Movement, pushes of medium stones, rocks, pits, bodies pushed apart (no draw)."""
        r, dt = self.rules, self.rules.dt
        slots = np.flatnonzero(self.alive)
        actions = self.action[slots]
        n = len(slots)
        size, legs, agility = self.gene("size", slots), self.gene("legs", slots), self.gene("agility", slots)
        radius = 0.3 * size
        sick = self.sick_until[slots] > self.tick
        held = self.holding[slots]
        weight = np.where(held >= 0, ITEM_WEIGHT[self.item_kind[np.maximum(held, 0)]]
                          if len(self.item_kind) else 0.0, 0.0)
        grass = self.in_grass(self.x[slots], self.y[slots])
        top = r.speed * legs / np.sqrt(size)
        top = top * np.where(grass, 1.0 / (1.0 + 0.6 * np.maximum(size - 0.5, 0.0)), 1.0)
        top = top * np.where(sick, 0.5, 1.0)
        young = self.young(slots)
        top = np.where(young, top * r.care_speed, top)
        # hunger: below ``weak`` of its store a body grows slower and its bite weaker, smoothly
        level = np.clip(self.energy[slots] / (r.weak * self.store(slots)), 0.0, 1.0)
        strength = r.weakest + (1.0 - r.weakest) * level
        top = top * strength / (1.0 + 0.5 * self.gene("armour", slots))
        top = top / (1.0 + weight / (2.0 * size * strength))  # a load slows
        top = np.where(self.mate[slots] >= 0, 0.0, top)  # mating: held together
        top = np.where(actions == GUARD, top / 3.0, top)  # on guard: armoured and slow
        top = np.where(self.held_until[slots] > self.tick, 0.0, top)  # held in a pit
        pace = np.select([actions == WALK, actions == RUN, (actions == LEFT) | (actions == RIGHT),
                          actions == GUARD], [0.5, 1.0, 0.25, 0.5], 0.0)
        speed = top * pace
        turn = r.turn * agility * (  # a held turn is spread over the moments it holds for
            (actions == LEFT).astype(np.float64) - (actions == RIGHT).astype(np.float64)) / self.hold[slots]
        turn = np.where(self.mate[slots] >= 0, 0.0, turn)
        heading = wrap(self.heading[slots] + turn)
        x = self.x[slots] + speed * dt * np.cos(heading)
        y = self.y[slots] + speed * dt * np.sin(heading)
        bump = np.zeros(n)
        # the wall, then the rocks: a body that would overlap one is pushed back out, and one
        # that fits no gap stays where it was
        cx, cy = np.clip(x, radius, r.width - radius), np.clip(y, radius, r.height - radius)
        bump[(cx != x) | (cy != y)] = 1.0
        x, y = cx, cy
        self._push(slots, x, y, radius, size * strength, heading)
        block_x, block_y, block_r = self._blocks()
        if len(block_x):
            for _ in range(2):
                ax, ay = x[:, None] - block_x[None, :], y[:, None] - block_y[None, :]
                d = np.hypot(ax, ay)
                over = block_r[None, :] + radius[:, None] - d
                worst = over.argmax(axis=1)
                rows = np.arange(n)
                deep = over[rows, worst]
                push = deep > 0.0
                if not push.any():
                    break
                dd = np.maximum(d[rows, worst], 1e-9)
                x = np.where(push, x + ax[rows, worst] / dd * deep, x)
                y = np.where(push, y + ay[rows, worst] / dd * deep, y)
                bump[push] = 1.0
            d = np.hypot(x[:, None] - block_x[None, :], y[:, None] - block_y[None, :])
            stuck = (block_r[None, :] + radius[:, None] - d > 1e-6).any(axis=1)
            x, y = np.where(stuck, self.x[slots], x), np.where(stuck, self.y[slots], y)
            x, y = np.clip(x, radius, r.width - radius), np.clip(y, radius, r.height - radius)
        self._pits(slots, x, y, size)
        x, y = self._bodies(slots, x, y, radius, size, bump)
        moved = np.hypot(x - self.x[slots], y - self.y[slots]) / dt
        self.x[slots], self.y[slots], self.heading[slots], self.speed[slots] = x, y, heading, moved
        self.bump[slots] = np.maximum(self.bump[slots], bump)
        carried = held >= 0  # a held thing goes with its holder
        if carried.any():
            self.item_x[held[carried]], self.item_y[held[carried]] = x[carried], y[carried]
        return {"slots": slots, "actions": actions, "n": n, "size": size, "legs": legs,
                "agility": agility, "radius": radius, "strength": strength, "weight": weight,
                "held": held, "young": young, "x": x, "y": y, "heading": heading, "moved": moved,
                "gained": np.zeros(n), "pain": np.zeros(n)}

    def _phase_bites(self, m: dict[str, Any]) -> None:
        """2. Bites: held food, food on the ground, then plants, meat and bodies in a drawn order."""
        r, dt = self.rules, self.rules.dt
        slots, actions, x, y, heading, radius = (m["slots"], m["actions"], m["x"], m["y"], m["heading"], m["radius"])
        size, strength, young, gained, pain = (m["size"], m["strength"], m["young"], m["gained"], m["pain"])
        # bites: the nearest ripe plant or meat within reach, in front
        ripe = np.flatnonzero(self.plant_ripe_at <= self.tick)
        biters = np.flatnonzero(actions == BITE)
        self._index = {int(v): i for i, v in enumerate(slots)}
        plant_share, meat_share = self.diet(slots)
        eaten_items = np.zeros(len(self.item_kind), dtype=bool)
        winter = self.winter()
        for b in list(biters):  # a body holding food eats it
            h = int(self.holding[slots[b]])
            if h >= 0 and self.item_kind[h] in (BERRY, CHUNK):
                self.counts["eaten_held"] += 1
                self.counts["eaten_stored_in_winter"] += int(winter)
                food = float(self.item_energy[h])
                gained[b] += food * (plant_share[b] if self.item_kind[h] == BERRY else meat_share[b])
                eaten_items[h] = True
                self.holding[slots[b]] = -1
                self.item_by[h] = -1
                self.events.append({"what": "eat", "uid": int(self.uid[slots[b]]), "kind": -2,
                                    "poison": False, "x": float(x[b]), "y": float(y[b])})
                biters = biters[biters != b]
        loose = np.flatnonzero((self.item_by < 0) & ((self.item_kind <= CHUNK) | (self.item_kind == NUT))
                               & ~eaten_items)
        for b in list(biters):  # food on the ground, in reach ahead
            if not len(loose):
                break
            dx, dy = self.item_x[loose] - x[b], self.item_y[loose] - y[b]
            near = (np.hypot(dx, dy) < radius[b] + r.reach + 0.3) & (
                np.abs(wrap(np.arctan2(dy, dx) - heading[b])) < r.bite_cone) & ~eaten_items[loose]
            if not near.any():
                continue
            h = int(loose[np.flatnonzero(near)[0]])
            if self.item_kind[h] == NUT:  # a nut opens only to a second animal within the window
                biters = biters[biters != b]
                window = int(r.nut_window / dt)
                first = int(self.nut_first[h])
                if first >= 0 and first != slots[b] and self.alive[first] and self.tick - self.nut_at[h] <= window:
                    share = 0.5 * float(self.item_energy[h])
                    gained[b] += share * plant_share[b]
                    if first in self._index:
                        gained[self._index[first]] += share * plant_share[self._index[first]]
                    else:
                        self.energy[first] = min(self.energy[first] + share, float(self.store(first)))
                        self.fed[first] += share
                    eaten_items[h] = True
                    self.counts["nuts_opened"] += 1
                    self.events.append({"what": "eat", "uid": int(self.uid[slots[b]]), "kind": -3,
                                        "partner": int(self.uid[first]), "poison": False,
                                        "x": float(self.item_x[h]), "y": float(self.item_y[h])})
                else:
                    self.nut_first[h], self.nut_at[h] = slots[b], self.tick
                    self.counts["nuts_tried"] += 1
                    self.events.append({"what": "nut", "uid": int(self.uid[slots[b]]), "item": h,
                                        "x": float(self.item_x[h]), "y": float(self.item_y[h])})
                continue
            food = float(self.item_energy[h])
            self.counts["eaten_from_ground"] += 1
            self.counts["eaten_stored_in_winter"] += int(winter)
            gained[b] += food * (plant_share[b] if self.item_kind[h] == BERRY else meat_share[b])
            eaten_items[h] = True
            self.events.append({"what": "eat", "uid": int(self.uid[slots[b]]), "kind": -2,
                                "poison": False, "x": float(self.item_x[h]), "y": float(self.item_y[h])})
            biters = biters[biters != b]
        self._remove_items(eaten_items)
        if young.any():  # the young bite no plant, no meat, no body: they eat what is set down
            biters = biters[~young[biters]]
        if len(biters):
            fx = np.concatenate([self.plant_x[ripe], self.meat_x])
            fy = np.concatenate([self.plant_y[ripe], self.meat_y])
            for b in biters[self.rng.permutation(len(biters))]:  # who bites first is a draw
                if not len(fx):
                    self._attack(int(slots[b]), float(strength[b]), heading[b], x[b], y[b], radius[b], pain, slots, gained)
                    continue
                ddx, ddy = fx - x[b], fy - y[b]
                d = np.hypot(ddx, ddy)
                ahead = np.abs(wrap(np.arctan2(ddy, ddx) - heading[b])) < r.bite_cone
                can = (d < radius[b] + r.reach + 0.3) & ahead
                can[:len(ripe)] &= self.plant_ripe_at[ripe] <= self.tick
                can[len(ripe):] &= self.meat_energy > 0.0
                if not can.any():
                    self._attack(int(slots[b]), float(strength[b]), heading[b], x[b], y[b], radius[b], pain, slots, gained)
                    continue
                k = int(np.where(can, d, np.inf).argmin())
                bite = r.bite * size[b] * strength[b]
                if k < len(ripe) and not self._may_bite(int(slots[b]), int(ripe[k])):
                    continue
                if k < len(ripe):
                    p = ripe[k]
                    kind = int(self.plant_kind[p])
                    took = min(bite, float(self.plant_energy[p]))
                    self.plant_energy[p] -= took
                    if self.plant_energy[p] <= 1e-9:
                        wait = self._regrow() * (0.5 + self.rng.random())
                        self.plant_ripe_at[p] = self.tick + 1 + int(wait / dt)
                        self.plant_energy[p] = r.plant_energy[kind]
                    harm = float(self.poison[kind])
                    if harm > 0.0:
                        gained[b] -= harm
                        if r.poison_feeds:  # v2: a cost, not a famine: the bite's food, less the harm
                            gained[b] += took * plant_share[b]
                        pain[b] += r.pain
                        self.sick_until[slots[b]] = self.tick + int(r.sick / dt)
                        self.counts["poisoned"][self.mind[slots[b]]] += 1
                    else:
                        gained[b] += took * plant_share[b]
                    self.counts["bites"][self.mind[slots[b]], kind] += 1
                    self.events.append({"what": "eat", "uid": int(self.uid[slots[b]]),
                                        "kind": kind, "poison": harm > 0.0,
                                        "x": float(fx[k]), "y": float(fy[k])})
                else:
                    m = k - len(ripe)
                    took = min(bite, float(self.meat_energy[m]))
                    self.meat_energy[m] -= took
                    gained[b] += took * meat_share[b]
                    self.events.append({"what": "eat", "uid": int(self.uid[slots[b]]),
                                        "kind": -1, "poison": False,
                                        "x": float(fx[k]), "y": float(fy[k])})

    def _phase_things(self, m: dict[str, Any]) -> None:
        """3. Grab and drop, kicks, flying stones, displays, signs, sprouting, rot."""
        self._index = {int(v): i for i, v in enumerate(m["slots"])}  # a slot's place in the scratch
        slots, actions, x, y, heading, radius, size, strength, pain = (m["slots"], m["actions"], m["x"], m["y"], m["heading"], m["radius"], m["size"], m["strength"], m["pain"])
        self._grab_and_drop(slots, actions, x, y, heading, radius)
        self._kick(slots, actions, x, y, heading, radius, size * strength)
        self._fly(slots, pain)
        self._display(slots, actions)
        self._mark(slots, actions)
        self._read(slots)
        self._weather()
        self._sprout()
        self._rot()

    def _phase_scenarios(self, m: dict[str, Any]) -> None:
        """4. The scenarios' moment hooks, in the order the rules name them."""
        slots, gained, pain = (m["slots"], m["gained"], m["pain"])
        for module, cfg in self._scenarios():
            if hasattr(module, "moment"):
                module.moment(self, slots, gained, pain, cfg)

    def _phase_hearing(self, m: dict[str, Any]) -> None:
        """5. Words that end are heard; every call moves on a note."""
        slots = (m["slots"])
        # calls: a call whose last note sounds at this moment is heard whole, then every call
        # moves on a note
        self._hear(slots)
        going = slots[self.calling[slots, 0] >= 0]
        self.call_at[going] += 1
        at = np.minimum(self.call_at[going], NOTES - 1)
        over = (self.call_at[going] >= NOTES) | (self.calling[going, at] < 0)
        self.calling[going[over]] = -1
        self.call_at[going[over]] = 0

    def _phase_energy(self, m: dict[str, Any]) -> None:
        """6. The energy budget; the tick; the season."""
        r, dt = self.rules, self.rules.dt
        slots, actions, size, legs, agility, moved, weight, young, gained, pain = (m["slots"], m["actions"], m["size"], m["legs"], m["agility"], m["moved"], m["weight"], m["young"], m["gained"], m["pain"])
        # the energy budget of the moment
        eyes = self.eyes()
        e_range = np.where(eyes["has"][slots], eyes["range"][slots], 0.0)
        e_width = np.where(eyes["has"][slots], eyes["width"][slots], 0.0)
        sensing = r.cost_eye * (e_range / 8.0 * (0.5 + e_width / 2.2)).sum(axis=1) + (
            r.cost_hearing * self.gene("hearing", slots))
        brain = np.where(self.mind[slots] == RANDOM, 0.0,
                         r.cost_neuron * self.neurons(slots) + r.cost_record * self.records[slots])
        spent = dt * (r.cost_rest * size**1.5 * (1.0 + 0.3 * self.gene("jaw", slots)
                                                  + 0.5 * self.gene("armour", slots))
                      + r.cost_legs * legs + r.cost_agility * agility
                      + r.cost_move * size * moved**2 + sensing + brain)
        spent = spent + r.cost_bite * (actions == BITE) + dt * r.cost_carry * weight
        spent = spent + dt * r.venom_cost * self.gene("venom", slots) + r.display_cost * (actions == DISPLAY)
        spent = spent + dt * r.young_cost * young
        if r.care > 0:  # the young that grow up at this moment
            age = self.tick + 1 - self.born[slots]
            self.counts["young_grown"] += int(((self.parent[slots] >= 0) & (age == int(r.care / r.pace / dt))).sum())
        resting_at_night = (actions == REST) & (self.light() < 0.3)
        if resting_at_night.any() and (self.tick % 25 == 0 or r.cold > 0.0):  # building's evidence
            closed = self.enclosed(slots[resting_at_night])
            self.counts["night_rest"] += int(resting_at_night.sum())
            self.counts["night_rest_enclosed"] += float(closed.sum())
        if r.cold > 0.0 and self.light() < 0.3:  # a cold night: only a body resting in shelter is spared
            sheltered = (actions == REST) & ((self.enclosed(slots) >= r.shelter)
                                             | (self.in_cave(self.x[slots], self.y[slots]) >= 0))
            spent = spent + dt * r.cold * np.where(sheltered, 0.0, size) * (1.0 + self.winter())
        if r.hunter_spend != 1.0:  # v2: hunters live on less between kills
            spent = spent * np.where(self.species[slots] == 1, r.hunter_spend, 1.0)
        self.energy[slots] = np.minimum(self.energy[slots] - spent + gained, self.store(slots))
        self.fed[slots] += np.maximum(gained, 0.0)
        if r.drives:
            self._drives(slots, gained)
        self.hurt[slots] += pain
        if r.hurt_rest > 0.0 and (pain > 0.0).any():  # v2: a harmed body rests from breeding
            self.extra["selection"]["harmed"][slots[pain > 0.0]] = self.tick
        if r.decide_every > 1 or r.rest_every > 1:
            self.wake(slots[pain > 0.0])
        fedenough = self.energy[slots] > r.weak * self.store(slots)
        self.life[slots] = np.where(fedenough, np.minimum(self.life[slots] + r.heal * dt,
                                                          r.health * size), self.life[slots])
        self.eaten[slots] += np.maximum(gained, 0.0)
        kinds = self.mind[slots]
        np.add.at(self.counts["income"], kinds, np.maximum(gained, 0.0))
        np.add.at(self.counts["species_income"], self.species[slots], np.maximum(gained, 0.0))
        np.add.at(self.counts["species_moments"], self.species[slots], 1)
        np.add.at(self.counts["spent"], kinds, spent)
        np.add.at(self.counts["moments"], kinds, 1)
        np.add.at(self.counts["actions"], (kinds, actions), 1)
        self.tick += 1
        self._season()

    def _phase_life(self, m: dict[str, Any]) -> None:
        """7 and 8. Deaths, births, the floors; meat eaten up or old removed."""
        r = self.rules
        slots, actions = (m["slots"], m["actions"])
        # deaths: bites, hunger, then age
        for b in np.flatnonzero(self.life[slots] <= 0.0):
            if self.alive[slots[b]]:
                self._die(int(slots[b]), "killed")
        for b in np.flatnonzero((self.energy[slots] <= 0.0) & self.alive[slots]):
            cause = "poisoned" if self.sick_until[slots[b]] > self.tick else "starved"
            self._die(int(slots[b]), cause)
        for s in slots[self.alive[slots] & (self.dies[slots] <= self.tick)]:
            self._die(int(s), "old age")
        # births: two that mate bear young together; a fed body with no fed partner within reach
        # bears young alone (budding)
        if r.breeding:
            self._mating(slots, actions)
            if r.budding:
                for s in slots:
                    if self.alive[s] and self.mate[s] < 0:
                        self._breed(int(s))
        if r.reseed > 0:
            if r.hunters > 0:  # each species its own floor
                for kind in (0, 1):
                    if (self.alive & (self.species == kind)).sum() < r.floor:
                        self._reseed(kind)
            elif self.alive.sum() < r.floor:
                self._reseed()
        if r.census > 0.0 and self.tick % max(1, int(round(r.census / r.dt))) == 0:
            self._census()
        # meat that is eaten up or old is gone
        keep = (self.meat_energy > 1e-9) & (self.meat_until > self.tick)
        if not keep.all():
            self.meat_x, self.meat_y = self.meat_x[keep], self.meat_y[keep]
            self.meat_energy, self.meat_until = self.meat_energy[keep], self.meat_until[keep]

    def _hear(self, slots: np.ndarray) -> None:
        """Every call whose last note sounds at this moment is heard whole by the animals within
        its reach: it stays in their ears for ``echo`` moments, and each judges where it came
        from, with an error in bearing and distance. A listener at distance ``d`` hears a call of
        the speaker's ``loudness`` at ``loudness * (1 - d / hearing)`` (its own ``hearing`` gene),
        where that is above 0.03; the ``heard`` event names each listener with that level."""
        r = self.rules
        callers = slots[(self.calling[slots, 0] >= 0) & (self.call_at[slots] >= 0)]
        if not len(callers):
            return
        nxt = np.minimum(self.call_at[callers] + 1, NOTES - 1)
        last = (self.call_at[callers] + 1 >= NOTES) | (self.calling[callers, nxt] < 0)
        for c in callers[last]:
            away = np.hypot(self.x[slots] - self.x[c], self.y[slots] - self.y[c])
            loud = float(self.loudness(c)) * np.maximum(
                0.0, 1.0 - away / self.gene("hearing", slots))
            took = (loud > 0.03) & (slots != c)
            who = slots[took]
            if r.decide_every > 1 or r.rest_every > 1:
                self.wake(who)
            self.events.append({"what": "heard", "uid": int(self.uid[c]),
                                "notes": [int(v) for v in self.calling[c] if v >= 0],
                                "by": [[int(self.uid[v]), round(float(level), 3)]
                                       for v, level in zip(who, loud[took])]})
            if not len(who):
                continue
            notes = self.calling[c]
            if "talk" in self.extra:  # the word each heard last (taught_words, born_calls)
                from .scenarios import taught_words

                taught_words.heard(self, who, notes, int(c))
            self.echo[who] = self.heard_as([int(v) for v in notes if v >= 0], int(c))
            self.echo_until[who] = self.tick + 1 + r.echo
            turn = self.rng.normal(0.0, r.hear_error, len(who))
            stretch = np.exp(self.rng.normal(0.0, r.hear_error, len(who)))
            bearing = np.arctan2(self.y[c] - self.y[who], self.x[c] - self.x[who]) + turn
            d = np.hypot(self.x[c] - self.x[who], self.y[c] - self.y[who]) * stretch
            self.sound_slot = np.concatenate([self.sound_slot, who])
            self.sound_x = np.concatenate([self.sound_x, np.clip(
                self.x[who] + d * np.cos(bearing), 0.0, r.width)])
            self.sound_y = np.concatenate([self.sound_y, np.clip(
                self.y[who] + d * np.sin(bearing), 0.0, r.height)])

    def _season(self) -> None:
        """With ``year``: in winter no plant bears fruit. At the first moment of winter the ripe
        fruit falls and rots; every plant ripens again from the end of winter on."""
        r = self.rules
        if r.year <= 0:
            return
        moments = self._year_moments()
        at = (self.tick + self.season_shift) % moments
        start = int(round((1.0 - r.winter) * moments))
        if at == start:
            end = self.tick + (moments - start)
            draw = self.rng.random(len(self.plant_x))
            spread = (draw * r.regrow / r.pace / r.dt).astype(np.int64)
            held = np.maximum(self.plant_ripe_at, end + spread)
            if r.winter_fruit > 0.0:  # v2: a share of the plants fruits on through winter
                held = np.where(draw < r.winter_fruit, self.plant_ripe_at, held)
            self.plant_ripe_at = held
            self.plant_energy[:] = np.array(r.plant_energy)[self.plant_kind]
            self.events.append({"what": "winter"})
        elif at == 0 and self.tick > 0:
            self.events.append({"what": "summer"})
            full = np.array(r.plant_poison, dtype=np.float64)
            if r.poison_grace != 0.0 and len(full) and full.max() > 0.0 and (
                    self.tick + self.season_shift) // moments == 1:  # the grace year is over
                self.poison = full
            if r.poison_moves:  # v2: last year's safe colour may be this year's poison
                self.poison = np.roll(self.poison, 1)
                self.events.append({"what": "poison", "kinds": self.poison.tolist()})

    def enclosed(self, slots: np.ndarray) -> np.ndarray:
        """For each body, the share of eight directions around it in which a stone or a rock lies
        within a body's length and a half: 1 where it is closed in on every side."""
        bx, by, br = self._blocks()
        out = np.zeros(len(slots))
        if not len(bx):
            return out
        turns = np.arange(8) * np.pi / 4.0
        for k, s in enumerate(slots):
            reach = 0.3 * float(self.gene("size", s)) + 0.6
            px = self.x[s] + reach * np.cos(turns)
            py = self.y[s] + reach * np.sin(turns)
            hit = (np.hypot(px[:, None] - bx[None, :], py[:, None] - by[None, :]) < br[None, :] + 0.15).any(axis=1)
            edge = (px < 0.3) | (py < 0.3) | (px > self.rules.width - 0.3) | (py > self.rules.height - 0.3)
            out[k] = float((hit | edge).mean())
        return out

    def winter(self) -> bool:
        r = self.rules
        if r.year <= 0:
            return False
        moments = self._year_moments()
        return (self.tick + self.season_shift) % moments >= int(round((1.0 - r.winter) * moments))

    def _bodies(self, slots: np.ndarray, x: np.ndarray, y: np.ndarray, radius: np.ndarray,
                size: np.ndarray, bump: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """No two bodies overlap: each moment, after the bodies moved and the rocks pushed them
        out, every two that overlap are pushed apart along the line between their centres, each
        by the other's share of their two masses (a body's mass is its size, as it carries and
        pushes stones by its size): a much heavier body hardly gives, a lighter one is shoved
        aside, equals share. A body that walked into another so shoves it with its own motion.
        A body pushed against a rock or the ground's edge stays out of it and gives no more.

        Each of up to thirty rounds (until none overlaps) finds the pairs near enough to touch by
        one sweep along x (sorted, stable), resolves them all at once, then pushes the bodies it
        moved out of the rocks and stones; where a crowd rings so that some are left, pairs are
        then pushed apart one at a time in the sweep's order. A body left overlapping then
        (wedged on two sides) goes back to where it stood at the moment's start, until no body
        that moved overlaps: where every body stood clear at the start, every body ends clear.
        Both bodies of a pair feel it (``bump``, the sense a rock gives). The shove of each body
        moved more than a centimetre by one that came at it is an event (``shove``: the shover's
        ``uid``, the shoved ``other``, where the shoved one ended, ``x``, ``y``, and how far it was
        shoved, ``dx``, ``dy``). No draw."""
        n = len(slots)
        if n < 2:
            return x, y
        r = self.rules
        x0, y0 = self.x[slots].copy(), self.y[slots].copy()  # where each stood at the start
        before_x, before_y = x.copy(), y.copy()  # where each went by itself
        mass = size.astype(np.float64)
        pinned = np.zeros(n, dtype=bool)  # held by a rock or the edge: it gives no more
        reach = 2.0 * float(radius.max())
        shover = np.full(n, -1)  # for each body, the one that came at it
        bx, by, br = self._blocks()
        for round_ in range(30):
            ia, ib = self._near_pairs(x, reach)
            if not len(ia):
                break
            dx, dy = x[ib] - x[ia], y[ib] - y[ia]
            d = np.hypot(dx, dy)
            over = radius[ia] + radius[ib] - d
            hit = over > 1e-9
            if not hit.any():
                break
            ia, ib, dx, dy, d, over = ia[hit], ib[hit], dx[hit], dy[hit], d[hit], over[hit]
            same = d < 1e-9  # one on top of the other: apart along x
            ux = np.where(same, 1.0, dx / np.where(same, 1.0, d))
            uy = np.where(same, 0.0, dy / np.where(same, 1.0, d))
            ma = np.where(pinned[ia], 1e9, mass[ia])
            mb = np.where(pinned[ib], 1e9, mass[ib])
            share_a, share_b = mb / (ma + mb), ma / (ma + mb)
            both = pinned[ia] & pinned[ib]
            share_a, share_b = np.where(both, 0.5, share_a), np.where(both, 0.5, share_b)
            if round_ == 0:  # who came at whom: the one whose own motion runs more into the other
                came_a = (before_x[ia] - x0[ia]) * ux + (before_y[ia] - y0[ia]) * uy
                came_b = -((before_x[ib] - x0[ib]) * ux + (before_y[ib] - y0[ib]) * uy)
                for k in np.argsort(-over, kind="stable"):
                    a, b = int(ia[k]), int(ib[k])
                    if came_a[k] > came_b[k] and came_a[k] > 1e-3 and shover[b] < 0:
                        shover[b] = a
                    elif came_b[k] > came_a[k] and came_b[k] > 1e-3 and shover[a] < 0:
                        shover[a] = b
            mx, my = np.zeros(n), np.zeros(n)
            np.add.at(mx, ia, -ux * over * share_a)
            np.add.at(my, ia, -uy * over * share_a)
            np.add.at(mx, ib, ux * over * share_b)
            np.add.at(my, ib, uy * over * share_b)
            bump[ia] = bump[ib] = 1.0
            moved = (mx != 0.0) | (my != 0.0)
            x, y = x + mx, y + my
            # out of the rocks and stones, and inside the ground's edge, as a body walking is
            if len(bx) and moved.any():
                k = np.flatnonzero(moved)
                ax, ay = x[k, None] - bx[None, :], y[k, None] - by[None, :]
                dd = np.hypot(ax, ay)
                deep = br[None, :] + radius[k, None] - dd
                worst = deep.argmax(axis=1)
                rows = np.arange(len(k))
                into = deep[rows, worst] > 0.0
                if into.any():
                    j, w = k[into], worst[into]
                    gap = np.maximum(dd[rows[into], w], 1e-9)
                    x[j] += ax[rows[into], w] / gap * deep[rows[into], w]
                    y[j] += ay[rows[into], w] / gap * deep[rows[into], w]
                    pinned[j] = True
            cx, cy = np.clip(x, radius, r.width - radius), np.clip(y, radius, r.height - radius)
            pinned |= (cx != x) | (cy != y)
            x, y = cx, cy
        # a pair at a time where the rounds left some (a crowd that rings): each pair pushed apart
        # in the order of the sweep, each body out of the rocks after its push
        for _ in range(20):
            ia, ib = self._near_pairs(x, reach)
            if not len(ia):
                break
            over = radius[ia] + radius[ib] - np.hypot(x[ib] - x[ia], y[ib] - y[ia])
            left = np.flatnonzero(over > 1e-9)
            if not len(left):
                break
            for k in left:
                a, b = int(ia[k]), int(ib[k])
                ddx, ddy = x[b] - x[a], y[b] - y[a]
                d = float(np.hypot(ddx, ddy))
                o = float(radius[a] + radius[b] - d)
                if o <= 1e-9:
                    continue
                ux, uy = (ddx / d, ddy / d) if d > 1e-9 else (1.0, 0.0)
                ma = 1e9 if pinned[a] else mass[a]
                mb = 1e9 if pinned[b] else mass[b]
                sa, sb = (0.5, 0.5) if pinned[a] and pinned[b] else (mb / (ma + mb), ma / (ma + mb))
                x[a] -= ux * o * sa
                y[a] -= uy * o * sa
                x[b] += ux * o * sb
                y[b] += uy * o * sb
                for c in (a, b):
                    if len(bx):
                        cx, cy = x[c] - bx, y[c] - by
                        dd = np.hypot(cx, cy)
                        deep = br + radius[c] - dd
                        w = int(deep.argmax())
                        if deep[w] > 0.0:
                            x[c] += cx[w] / max(dd[w], 1e-9) * deep[w]
                            y[c] += cy[w] / max(dd[w], 1e-9) * deep[w]
                            pinned[c] = True
                    nx = min(max(x[c], radius[c]), r.width - radius[c])
                    ny = min(max(y[c], radius[c]), r.height - radius[c])
                    pinned[c] |= (nx != x[c]) or (ny != y[c])
                    x[c], y[c] = nx, ny
        # a body still overlapping, or in a rock, goes back to where it stood at the moment's start,
        # until none that moved does; one that stood overlapping already (a newborn, a body thrown)
        # keeps its push, and the next moments go on with it
        stood_bad = self._overlapping(x0, y0, radius, reach, bx[:0], by[:0], br[:0])  # bodies only
        for _ in range(n):
            bad = self._overlapping(x, y, radius, reach, bx, by, br)
            back = bad & ~stood_bad & ((x != x0) | (y != y0))
            if not back.any():
                break
            x, y = np.where(back, x0, x), np.where(back, y0, y)
        for b in np.flatnonzero(shover >= 0):
            ddx, ddy = float(x[b] - before_x[b]), float(y[b] - before_y[b])
            if ddx * ddx + ddy * ddy < 1e-4:
                continue
            self.counts["shoves"] += 1
            self.events.append({"what": "shove", "uid": int(self.uid[slots[shover[b]]]),
                                "other": int(self.uid[slots[b]]), "x": float(x[b]), "y": float(y[b]),
                                "dx": round(ddx, 4), "dy": round(ddy, 4)})
        return x, y

    def _overlapping(self, x: np.ndarray, y: np.ndarray, radius: np.ndarray, reach: float,
                     bx: np.ndarray, by: np.ndarray, br: np.ndarray) -> np.ndarray:
        """Each body that overlaps another, or a rock or stone."""
        bad = np.zeros(len(x), dtype=bool)
        ia, ib = self._near_pairs(x, reach)
        if len(ia):
            over = radius[ia] + radius[ib] - np.hypot(x[ib] - x[ia], y[ib] - y[ia]) > 1e-9
            bad[ia[over]] = bad[ib[over]] = True
        if len(bx):
            bad |= (br[None, :] + radius[:, None] - np.hypot(x[:, None] - bx[None, :], y[:, None] - by[None, :])
                    > 1e-6).any(axis=1)
        return bad

    @staticmethod
    def _near_pairs(x: np.ndarray, reach: float) -> tuple[np.ndarray, np.ndarray]:
        """Every two bodies whose x lie within ``reach``: one stable sort along x and a sweep."""
        n = len(x)
        order = np.argsort(x, kind="stable")
        xs = x[order]
        hi = np.searchsorted(xs, xs + reach, side="right")
        count = np.maximum(hi - np.arange(n) - 1, 0)
        total = int(count.sum())
        if not total:
            return np.zeros(0, dtype=np.int64), np.zeros(0, dtype=np.int64)
        first = np.repeat(np.arange(n), count)
        offset = np.arange(total) - np.repeat(np.cumsum(count) - count, count)
        return order[first], order[first + 1 + offset]

    def _push(self, slots: np.ndarray, x: np.ndarray, y: np.ndarray, radius: np.ndarray,
              force: np.ndarray, heading: np.ndarray) -> None:
        """A body strong enough that walks into a medium stone pushes it before it, where the
        stone has room; a weaker body is stopped by it as by a rock."""
        stones = np.flatnonzero((self.item_by < 0) & (self.item_kind == STONE))
        if not len(stones):
            return
        r = self.rules
        for i in np.flatnonzero(force >= r.push):
            dx, dy = self.item_x[stones] - x[i], self.item_y[stones] - y[i]
            over = ITEM_RADIUS[STONE] + radius[i] - np.hypot(dx, dy)
            k = int(over.argmax())
            if over[k] <= 0.0:
                continue
            s = stones[k]
            nx = self.item_x[s] + np.cos(heading[i]) * over[k]
            ny = self.item_y[s] + np.sin(heading[i]) * over[k]
            rad = ITEM_RADIUS[STONE]
            touching = np.hypot(self.rock_x - self.item_x[s], self.rock_y - self.item_y[s]) < self.rock_r + rad + 0.08
            if touching.sum() >= 2:  # wedged between two rocks: it stays where it is
                continue
            was_on = self._on_plateau(self.item_x[s], self.item_y[s])
            now_on = self._on_plateau(nx, ny)
            if now_on >= 0 and was_on < 0:  # no stone is pushed up onto a plateau
                continue
            if was_on >= 0 and now_on < 0:  # over the edge: it falls on what is below
                self._fall(int(slots[i]), int(s), was_on, heading[i])
                continue
            if not (rad < nx < r.width - rad and rad < ny < r.height - rad):
                continue
            others = np.flatnonzero((self.item_by < 0) & (self.item_kind >= PEBBLE))
            others = others[others != s]
            clear_rocks = (np.hypot(self.rock_x - nx, self.rock_y - ny) >= self.rock_r + rad).all()
            clear_items = (np.hypot(self.item_x[others] - nx, self.item_y[others] - ny)
                           >= ITEM_RADIUS[self.item_kind[others]] + rad).all()
            if clear_rocks and clear_items:
                x0, y0 = float(self.item_x[s]), float(self.item_y[s])
                self.item_x[s], self.item_y[s] = nx, ny
                self.knock(float(nx), float(ny), SIGN_RADIUS + rad, "pushed")
                self.counts["pushes"] += 1
                self.events.append({"what": "push", "uid": int(self.uid[slots[i]]), "item": int(s),
                                    "kind": ITEMS[STONE], "x0": x0, "y0": y0,
                                    "x": float(nx), "y": float(ny)})

    def _grab_and_drop(self, slots: np.ndarray, actions: np.ndarray, x: np.ndarray,
                       y: np.ndarray, heading: np.ndarray, radius: np.ndarray) -> None:
        """GRAB with nothing held takes the nearest thing in reach ahead: a berry, chunk or small
        stone on the ground, a berry picked from a ripe plant, or a chunk torn from a carcass.
        DROP sets the held thing down in front of the body."""
        r = self.rules
        self._fed_items = []
        for i in np.flatnonzero(actions == DROP):
            s = slots[i]
            h = int(self.holding[s])
            if h < 0:
                continue
            self.holding[s] = -1
            self.item_by[h] = -1
            gap = radius[i] + ITEM_RADIUS[self.item_kind[h]] + 0.05
            self.item_x[h] = np.clip(x[i] + gap * np.cos(heading[i]), 0.2, r.width - 0.2)
            self.item_y[h] = np.clip(y[i] + gap * np.sin(heading[i]), 0.2, r.height - 0.2)
            self.counts["drops"] += 1
            self.item_at[h] = self.tick
            if (r.pits and self.item_kind[h] == PEBBLE
                    and self.in_grass(np.array([self.item_x[h]]), np.array([self.item_y[h]]))[0]):
                self.pit_x = np.append(self.pit_x, self.item_x[h])  # it sinks: a pit is left
                self.pit_y = np.append(self.pit_y, self.item_y[h])
                self.pit_full = np.append(self.pit_full, False)
                self.item_energy[h] = -1.0  # marked to go
                self.counts["pits"] += 1
                self.events.append({"what": "pit", "uid": int(self.uid[s]),
                                    "x": float(self.item_x[h]), "y": float(self.item_y[h])})
            if self.item_kind[h] in (BERRY, CHUNK, NUT):  # a gift, where another stands in front
                self._gift(int(s), h)
            if self.item_kind[h] <= CHUNK:  # food set down: how far from where it was taken
                far = float(np.hypot(self.item_x[h] - self.item_ox[h], self.item_y[h] - self.item_oy[h]))
                self.counts["food_carried_m"] += far
                self.counts["food_carried_far"] += int(far > 3.0)
            self.events.append({"what": "drop", "uid": int(self.uid[s]), "item": ITEMS[self.item_kind[h]],
                                "x": float(self.item_x[h]), "y": float(self.item_y[h])})
        sunk = (self.item_kind == PEBBLE) & (self.item_energy < 0.0)
        if self._fed_items:  # food a young one ate from the giver's mouth
            sunk[self._fed_items] = True
        if sunk.any():
            self._remove_items(sunk)
        ripe = np.flatnonzero(self.plant_ripe_at <= self.tick)
        for i in np.flatnonzero(actions == GRAB):
            s = slots[i]
            if self.holding[s] >= 0:
                continue
            reach = radius[i] + r.reach + 0.3
            best, choice = np.inf, None
            loose = np.flatnonzero((self.item_by < 0) & ((self.item_kind <= PEBBLE) | (self.item_kind == NUT))
                                   & (np.hypot(self.item_vx, self.item_vy) == 0.0))
            for kind, xs, ys, ids in (("item", self.item_x[loose], self.item_y[loose], loose),
                                      ("plant", self.plant_x[ripe], self.plant_y[ripe], ripe),
                                      ("meat", self.meat_x, self.meat_y, np.arange(len(self.meat_x)))):
                if not len(ids):
                    continue
                dx, dy = xs - x[i], ys - y[i]
                d = np.hypot(dx, dy)
                ok = (d < reach) & (np.abs(wrap(np.arctan2(dy, dx) - heading[i])) < r.bite_cone)
                if kind == "meat":
                    ok &= self.meat_energy > 0.0
                if ok.any():
                    k = int(np.where(ok, d, np.inf).argmin())
                    if d[k] < best:
                        best, choice = d[k], (kind, int(ids[k]))
            if choice is None:
                continue
            kind, k = choice
            if kind == "item":
                h = k
            elif kind == "plant":
                if not self._may_bite(int(s), k) or self.young([s])[0]:
                    continue
                took = min(r.berry, float(self.plant_energy[k]))
                self.plant_energy[k] -= took
                if self.plant_energy[k] <= 1e-9:
                    wait = self._regrow() * (0.5 + self.rng.random())
                    self.plant_ripe_at[k] = self.tick + 1 + int(wait / r.dt)
                    self.plant_energy[k] = r.plant_energy[int(self.plant_kind[k])]
                hue = float(r.plant_hues[int(self.plant_kind[k])])
                if self.poison[int(self.plant_kind[k])] > 0.0:
                    took = -float(self.poison[int(self.plant_kind[k])])  # a poisonous berry
                h = self._add_item(BERRY, float(self.plant_x[k]), float(self.plant_y[k]), took, hue)
            else:
                if self.young([s])[0]:  # the young pick no meat: it is set down for them
                    continue
                took = min(r.chunk, float(self.meat_energy[k]))
                self.meat_energy[k] -= took
                h = self._add_item(CHUNK, float(self.meat_x[k]), float(self.meat_y[k]), took, 0.04)
            self.holding[s] = h
            self.item_by[h] = s
            self.item_x[h], self.item_y[h] = x[i], y[i]
            self.counts["grabs"] += 1
            self.events.append({"what": "grab", "uid": int(self.uid[s]), "item": ITEMS[self.item_kind[h]],
                                "x": float(x[i]), "y": float(y[i])})

    def _rot(self) -> None:
        """Picked berries rot slowly (one keeps a season), chunks of meat fast."""
        r = self.rules
        food = self.item_kind <= CHUNK
        if not food.any():
            return
        rate = np.where(self.item_kind == BERRY, r.berry_rot, r.chunk_rot) * r.dt * r.pace
        fresh = self.item_energy > 0.0
        self.item_energy = np.where(food & fresh, np.maximum(self.item_energy - rate, 0.0),
                                    self.item_energy)
        self._remove_items(food & fresh & (self.item_energy <= 0.0))

    # -- a visitor's hand: edits of the world, logged with their moment -------------------------

    def edit(self, what: str, **a: Any) -> dict[str, Any]:
        """One edit by a hand from outside: it changes the world an animal lives in and never how
        a brain decides. Each is logged with its moment in ``edits`` (kept in a population file).

        ``move`` (``thing``: "rock", "plant", "animal" or "item", ``index`` or ``uid``, to ``x``,
        ``y``); ``food`` (berries of ``hue`` at ``x``, ``y``, ``count`` of them); ``hazard``
        (a patch that hurts at ``x``, ``y`` of ``radius``); ``wall`` (small stones from ``x0``,
        ``y0`` to ``x1``, ``y1``); ``call`` (the notes ``notes`` sounded at ``x``, ``y``, heard by
        the animals within reach, as a call; with ``word``, the id of a word a person taught by the
        page's microphone, kept with the edit and its event: the world hears its notes alone)."""
        r = self.rules
        x, y = float(a.get("x", 0.0)), float(a.get("y", 0.0))
        done: dict[str, Any] = {"what": what, "tick": int(self.tick)}
        if what == "move":
            thing = a["thing"]
            if thing == "rock":
                i = int(a["index"])
                self.rock_x[i], self.rock_y[i] = x, y
            elif thing == "plant":
                i = int(a["index"])
                self.plant_x[i], self.plant_y[i] = x, y
            elif thing == "item":
                i = int(a["index"])
                if self.item_by[i] >= 0:
                    self.holding[self.item_by[i]] = -1
                    self.item_by[i] = -1
                self.item_x[i], self.item_y[i] = x, y
            elif thing == "animal":
                slot = np.flatnonzero(self.alive & (self.uid == int(a["uid"])))
                if not len(slot):
                    raise ValueError("no living animal of that uid")
                self.x[slot[0]], self.y[slot[0]] = x, y
            else:
                raise ValueError("move takes a rock, a plant, an animal or an item")
            done.update(thing=thing, x=x, y=y, index=a.get("index"), uid=a.get("uid"))
        elif what == "food":
            hue, count = float(a.get("hue", r.plant_hues[0])), int(a.get("count", 3))
            if a.get("watcher") is not None:
                done["watcher"] = int(a["watcher"])
            for k in range(count):
                turn = 2.0 * np.pi * k / max(count, 1)
                self._add_item(BERRY, x + 0.25 * np.cos(turn), y + 0.25 * np.sin(turn), r.berry, hue)
            done.update(x=x, y=y, hue=hue, count=count)
        elif what == "hazard":
            from . import scenarios

            spots = np.array([[x, y, float(a.get("radius", 1.5))]])
            if "hazards" not in (r.scenarios or {}):
                r.scenarios = {**(r.scenarios or {}), "hazards": {"patches": 0}}
                self.extra["hazards"] = {"spots": np.zeros((0, 3)), "moving": np.zeros(0),
                                         "heading": np.zeros(0)}
            h = self.extra["hazards"]
            h["spots"] = np.concatenate([h["spots"], spots])
            h["moving"] = np.append(h["moving"], 0.0)
            h["heading"] = np.append(h["heading"], 0.0)
            scenarios.config("hazards", r.scenarios["hazards"])
            done.update(x=x, y=y, radius=float(spots[0, 2]))
        elif what == "wall":
            x0, y0, x1, y1 = (float(a[k]) for k in ("x0", "y0", "x1", "y1"))
            length = float(np.hypot(x1 - x0, y1 - y0))
            count = max(1, int(length / (2 * ITEM_RADIUS[PEBBLE] + 0.02)) + 1)
            for t in np.linspace(0.0, 1.0, count):
                self._add_item(PEBBLE, x0 + t * (x1 - x0), y0 + t * (y1 - y0), 0.0, -1.0)
            done.update(x0=x0, y0=y0, x1=x1, y1=y1, stones=count)
        elif what == "call":
            notes = [int(n) % SYLLABLES for n in a.get("notes", [])][:NOTES]
            living = np.flatnonzero(self.alive)
            code = np.zeros(HEARD)
            if len(notes):
                code[: len(notes) * BANDS] = V.ear(notes, V.Voice(), self.rules.exact_sums).ravel()
            away = np.hypot(self.x[living] - x, self.y[living] - y)
            who = living[away < self.gene("hearing", living) * float(a.get("loud", 0.6))]
            self.echo[who] = code
            self.echo_until[who] = self.tick + 1 + r.echo
            self.sound_slot = np.concatenate([self.sound_slot, who])
            self.sound_x = np.concatenate([self.sound_x, np.full(len(who), x)])
            self.sound_y = np.concatenate([self.sound_y, np.full(len(who), y)])
            event = {"what": "call", "uid": -1, "notes": notes, "spelled": V.spell(notes),
                     "loud": 0.6, "voice": {"pitch": 220.0, "scale": 1.0, "speed": 5.0, "accent": 0.5},
                     "x": x, "y": y}
            done.update(x=x, y=y, notes=notes, heard_by=[int(u) for u in self.uid[who]])
            if a.get("word") is not None:  # a person's word (the page's microphone): its id
                event["word"] = done["word"] = int(a["word"])
            self.events.append(event)
        elif what == "stones":
            count, kind = int(a.get("count", 5)), STONE if a.get("size") == "medium" else PEBBLE
            for k in range(count):
                turn = 2.0 * np.pi * k / max(count, 1)
                d = 0.0 if count == 1 else 0.3 + 0.15 * k / max(count, 1)
                self._add_item(kind, float(np.clip(x + d * np.cos(turn), 0.3, r.width - 0.3)),
                               float(np.clip(y + d * np.sin(turn), 0.3, r.height - 0.3)), 0.0, -1.0)
            done.update(x=x, y=y, count=count, size=ITEMS[kind])
        elif what == "seed":
            hue = float(a.get("hue", r.plant_hues[0]))
            h = self._add_item(BERRY, x, y, r.berry, hue)
            self.item_at[h] = self.tick - int(r.sprout / r.pace / r.dt) + int(5.0 / r.dt)  # grows in 5 s
            done.update(x=x, y=y, hue=hue)
        elif what == "hunter":
            from . import scenarios

            if "predators" not in (r.scenarios or {}):
                r.scenarios = {**(r.scenarios or {}), "predators": {"count": 0}}
                self.extra["predators"] = {"x": np.zeros(0), "y": np.zeros(0), "heading": np.zeros(0),
                                           "until": np.zeros(0, dtype=np.int64)}
            p = self.extra["predators"]
            p["x"], p["y"] = np.append(p["x"], x), np.append(p["y"], y)
            p["heading"], p["until"] = np.append(p["heading"], 0.0), np.append(p["until"], 0)
            scenarios.config("predators", r.scenarios["predators"])
            done.update(x=x, y=y, hunters=len(p["x"]))
        elif what in ("animal", "clone"):
            if self.alive.sum() >= r.cap:
                raise ValueError("the world holds as many animals as its cap")
            source = None
            if what == "clone":
                found = np.flatnonzero(self.alive & (self.uid == int(a["uid"])))
                if not len(found):
                    raise ValueError("no living animal of that uid")
                source = int(found[0])
            living = np.flatnonzero(self.alive)
            genome = (self.genome[source] if source is not None else
                      self.genome[living[0]] if len(living) else self.founder_genomes[0])
            slot = self._bear(self._held(genome.copy()), (x, y) if a.get("x") is not None else
                              self._free_place(), kind=int(self.mind[source]) if source is not None else LEARNER,
                              parent=int(self.uid[source]) if source is not None else -1,
                              family=int(self.family[source]) if source is not None else -1,
                              generation=int(self.generation[source]) if source is not None else 0,
                              energy=r.newborn,
                              species=int(self.species[source]) if source is not None else 0)
            if source is not None:
                self.cloned[slot] = True
            done.update(x=float(self.x[slot]), y=float(self.y[slot]), animal=int(self.uid[slot]),
                        of=a.get("uid"))
        elif what == "remove":
            found = np.flatnonzero(self.alive & (self.uid == int(a["uid"])))
            if not len(found):
                raise ValueError("no living animal of that uid")
            self._die(int(found[0]), "removed")
            done.update(uid=int(a["uid"]))
        elif what == "rain":
            seconds = float(a.get("seconds", 60.0))
            self.lush_until = self.tick + int(seconds / r.dt)
            self.dry_until = 0
            soon = self.tick + int(2.0 / r.dt)
            waiting = self.plant_ripe_at > soon
            self.plant_ripe_at[waiting] = np.minimum(self.plant_ripe_at[waiting], self.tick + int(
                self._regrow() * 0.5 / r.dt))
            done.update(seconds=seconds)
        elif what == "drought":
            seconds = float(a.get("seconds", 60.0))
            self.dry_until = self.tick + int(seconds / r.dt)
            self.lush_until = 0
            ripe = self.plant_ripe_at <= self.tick  # the fruit withers
            self.plant_ripe_at[ripe] = self.dry_until + (
                self.rng.random(int(ripe.sum())) * r.regrow / r.pace / r.dt).astype(np.int64)
            done.update(seconds=seconds)
        elif what == "quake":
            radius = float(a.get("radius", 30.0))
            loose = np.flatnonzero((self.item_by < 0) & ((self.item_kind == PEBBLE) | (self.item_kind == STONE))
                                   & (np.hypot(self.item_x - x, self.item_y - y) < radius))
            for h in loose:
                ang, d = self.rng.random() * 2.0 * np.pi, 0.5 + 1.5 * self.rng.random()
                nx = float(np.clip(self.item_x[h] + d * np.cos(ang), 0.5, r.width - 0.5))
                ny = float(np.clip(self.item_y[h] + d * np.sin(ang), 0.5, r.height - 0.5))
                if (np.hypot(self.rock_x - nx, self.rock_y - ny) >= self.rock_r + ITEM_RADIUS[self.item_kind[h]]).all():
                    self.item_x[h], self.item_y[h] = nx, ny
            done.update(x=x, y=y, radius=radius, moved=int(len(loose)))
        elif what == "season":
            if r.year <= 0:
                r.year, r.winter = 600.0, 0.4  # a world without seasons takes a year of ten minutes
            moments = self._year_moments()
            at = (self.tick + self.season_shift) % moments
            start = int(round((1.0 - r.winter) * moments))
            target = start if at < start else 0  # to the start of winter, or of summer
            self.season_shift += (target - at) % moments
            if target == start:
                end = self.tick + (moments - start)
                self.plant_ripe_at = np.maximum(self.plant_ripe_at, end)
            else:
                self.plant_ripe_at = np.minimum(self.plant_ripe_at, self.tick + int(self._regrow() / r.dt))
            done.update(winter=self.winter())
        else:
            raise ValueError("an edit is " + ", ".join(t["name"] for t in HAND))
        self.edits.append(done)
        return done

    def _on_plateau(self, x: float, y: float) -> int:
        """The plateau a place lies on, or -1."""
        if not len(self.plateau_x):
            return -1
        d = np.hypot(self.plateau_x - x, self.plateau_y - y) - self.plateau_r
        k = int(d.argmin())
        return k if d[k] < 0.0 else -1

    def _fall(self, pusher: int, s: int, plateau: int, heading: float) -> None:
        """A medium stone pushed off a plateau's edge falls and lands below, a little beyond the
        edge; a body it lands on is hurt, and may be killed."""
        r = self.rules
        cx, cy, rad = self.plateau_x[plateau], self.plateau_y[plateau], self.plateau_r[plateau]
        a = np.arctan2(self.item_y[s] - cy, self.item_x[s] - cx)
        lx = float(np.clip(cx + (rad + 0.7) * np.cos(a), 0.5, r.width - 0.5))
        ly = float(np.clip(cy + (rad + 0.7) * np.sin(a), 0.5, r.height - 0.5))
        x0, y0 = float(self.item_x[s]), float(self.item_y[s])
        self.item_x[s], self.item_y[s] = lx, ly
        self.counts["falls"] += 1
        self.events.append({"what": "fall", "uid": int(self.uid[pusher]), "item": int(s),
                            "kind": ITEMS[STONE], "x0": x0, "y0": y0, "x": lx, "y": ly})
        living = np.flatnonzero(self.alive)
        under = living[np.hypot(self.x[living] - lx, self.y[living] - ly) < 0.4 + self.radius(living)]
        for v in under:
            armour = min(0.95, float(self.gene("armour", v)) + (r.guard if self.action[v] == GUARD else 0.0))
            harm = r.fall_harm * (1.0 - armour)
            self.life[v] -= harm
            self.hurt[v] += harm / max(r.health, 1e-9)
            self.wake([v])
            self.events.append({"what": "hurt", "uid": int(self.uid[v]), "harm": round(harm, 3),
                                "by": "stone", "x": float(self.x[v]), "y": float(self.y[v])})

    def _pits(self, slots: np.ndarray, x: np.ndarray, y: np.ndarray, size: np.ndarray) -> None:
        """A heavy body that walks into an open pit is held there for a while; the pit is then
        filled."""
        r = self.rules
        if not len(self.pit_x) or self.pit_full.all():
            return
        for i in np.flatnonzero(size >= r.pit_heavy):
            s = slots[i]
            if self.held_until[s] > self.tick:
                continue
            d = np.hypot(self.pit_x - x[i], self.pit_y - y[i])
            open_ = np.flatnonzero(~self.pit_full & (d < 0.35))
            if len(open_):
                k = int(open_[0])
                self.pit_full[k] = True
                self.held_until[s] = self.tick + int(r.pit_hold / r.dt)
                x[i], y[i] = self.pit_x[k], self.pit_y[k]
                self.counts["trapped"] += 1
                self.events.append({"what": "trapped", "uid": int(self.uid[s]),
                                    "x": float(x[i]), "y": float(y[i])})

    def _kick(self, slots: np.ndarray, actions: np.ndarray, x: np.ndarray, y: np.ndarray,
              heading: np.ndarray, radius: np.ndarray, force: np.ndarray) -> None:
        """KICK sends the nearest small stone in reach ahead flying along the heading, faster for
        a bigger, stronger body; it knocks over a sign in reach ahead."""
        r = self.rules
        for i in np.flatnonzero(actions == KICK):
            if len(self.sign_x):
                sx, sy = self.sign_x - x[i], self.sign_y - y[i]
                ahead = (np.hypot(sx, sy) < radius[i] + r.reach + 0.2) & (
                    np.abs(wrap(np.arctan2(sy, sx) - heading[i])) < r.bite_cone)
                for k in np.flatnonzero(ahead)[::-1]:
                    self._unsign(int(k), "kicked")
            pebbles = np.flatnonzero((self.item_by < 0) & (self.item_kind == PEBBLE)
                                     & (np.hypot(self.item_vx, self.item_vy) == 0.0))
            if not len(pebbles):
                continue
            dx, dy = self.item_x[pebbles] - x[i], self.item_y[pebbles] - y[i]
            d = np.hypot(dx, dy)
            ok = (d < radius[i] + r.reach + 0.3) & (np.abs(wrap(np.arctan2(dy, dx) - heading[i])) < r.bite_cone)
            if not ok.any():
                continue
            h = int(pebbles[np.where(ok, d, np.inf).argmin()])
            speed = r.kick_speed * float(force[i])
            self.item_vx[h], self.item_vy[h] = speed * np.cos(heading[i]), speed * np.sin(heading[i])
            self.item_by_kick[h] = slots[i]
            self.item_at[h] = self.tick
            self.counts["kicks"] += 1
            self.events.append({"what": "kick", "uid": int(self.uid[slots[i]]), "item": h,
                                "kind": ITEMS[PEBBLE], "x0": float(self.item_x[h]),
                                "y0": float(self.item_y[h]), "x": float(self.item_x[h]),
                                "y": float(self.item_y[h]), "speed": round(speed, 3)})

    def _fly(self, slots: np.ndarray, pain: np.ndarray) -> None:
        """Kicked stones fly on, slowing; one that meets a body hurts it by its weight times its
        speed (less armour) and stops; one that meets a rock, a stone or the wall stops; each lies
        where it stops."""
        r, dt = self.rules, self.rules.dt
        flying = np.flatnonzero(np.hypot(self.item_vx, self.item_vy) > 0.0)
        for h in flying:
            speed = float(np.hypot(self.item_vx[h], self.item_vy[h]))
            x0, y0 = float(self.item_x[h]), float(self.item_y[h])
            nx, ny = x0 + self.item_vx[h] * dt, y0 + self.item_vy[h] * dt
            stop = not (0.2 < nx < r.width - 0.2 and 0.2 < ny < r.height - 0.2)
            size, weight = ITEM_RADIUS[self.item_kind[h]], ITEM_WEIGHT[self.item_kind[h]]
            stop = stop or bool((np.hypot(self.rock_x - nx, self.rock_y - ny) < self.rock_r + size).any())
            others = np.flatnonzero((self.item_by < 0) & (self.item_kind == STONE))
            others = others[others != h]
            stop = stop or bool((np.hypot(self.item_x[others] - nx, self.item_y[others] - ny) < ITEM_RADIUS[STONE] + size).any())
            kicker = int(self.item_by_kick[h])
            bodies = slots[slots != kicker] if self.tick - self.item_at[h] < 3 else slots
            hit = bodies[np.hypot(self.x[bodies] - nx, self.y[bodies] - ny) < self.radius(bodies) + size]
            if len(hit):
                v = int(hit[0])
                armour = min(0.95, float(self.gene("armour", v)) + (r.guard if self.action[v] == GUARD else 0.0))
                harm = r.kick_harm * weight * speed * (1.0 - armour)
                self.life[v] -= harm
                if v in self._index:
                    pain[self._index[v]] += harm / max(r.health, 1e-9)
                self.counts["hits"] += 1
                self.events.append({"what": "hit", "uid": int(self.uid[kicker]) if kicker >= 0 else -1,
                                    "victim": int(self.uid[v]), "harm": round(harm, 3),
                                    "x": float(self.x[v]), "y": float(self.y[v])})
                self.events.append({"what": "hurt", "uid": int(self.uid[v]), "harm": round(harm, 3),
                                    "by": "stone", "x": float(self.x[v]), "y": float(self.y[v])})
                stop = True
            if stop:
                self.item_vx[h] = self.item_vy[h] = 0.0
                self.item_at[h] = self.tick
                continue
            self.item_x[h], self.item_y[h] = nx, ny
            self.knock(nx, ny, SIGN_RADIUS + size, "hit")
            slower = max(0.0, speed - r.kick_drag * dt)
            self.item_vx[h] *= slower / speed
            self.item_vy[h] *= slower / speed
            if slower == 0.0:
                self.item_at[h] = self.tick

    def _mark(self, slots: np.ndarray, actions: np.ndarray) -> None:
        """MARK (once a decision) sets a sign where the body stands, with the word it is saying,
        else the word it said last; nothing where it has said none. A sign costs ``sign_cost``.
        An animal's ``signs_each``-th sign takes the place of its oldest, the world's
        ``signs_most``-th of the world's oldest. Where either cap is 0 (a world without signs),
        MARK does nothing: no sign, no cost."""
        r = self.rules
        if r.signs_each <= 0 or r.signs_most <= 0:
            return
        for i in np.flatnonzero(actions == MARK):
            s = int(slots[i])
            if self.marked_at[s] == self.decided_at[s]:
                continue  # one sign a decision, however long it holds
            word = self.calling[s] if self.calling[s, 0] >= 0 else self.said[s]
            if word[0] < 0:
                continue
            self.marked_at[s] = self.decided_at[s]
            mine = np.flatnonzero(self.sign_by == self.uid[s])
            if len(mine) and len(mine) >= r.signs_each:
                self._unsign(int(mine[self.sign_at[mine].argmin()]), "replaced")
            if len(self.sign_x) and len(self.sign_x) >= r.signs_most:
                self._unsign(int(self.sign_at.argmin()), "replaced")
            self.sign_x = np.append(self.sign_x, self.x[s])
            self.sign_y = np.append(self.sign_y, self.y[s])
            self.sign_word = np.concatenate([self.sign_word, word[None].copy()])
            self.sign_by = np.append(self.sign_by, self.uid[s])
            self.sign_at = np.append(self.sign_at, self.tick)
            self.sign_until = np.append(self.sign_until, self.tick + int(r.sign_lasts / r.pace / r.dt))
            self.energy[s] -= r.sign_cost
            self.counts["marks"] += 1
            notes = [int(v) for v in word if v >= 0]
            self.events.append({"what": "mark", "uid": int(self.uid[s]), "notes": notes,
                                "spelled": V.spell(notes), "x": float(self.x[s]), "y": float(self.y[s])})

    def _read(self, slots: np.ndarray) -> None:
        """A body that faces a standing sign within ``read_reach`` (its nearest, within its bite's
        cone) hears the word written on it, whole and in no one's voice, as a heard word: it stays
        in the ears for ``echo`` moments, and the place it came from is the sign's. A sign is read
        again once the word has left the ear."""
        r = self.rules
        if not len(self.sign_x):
            return
        free = slots[self.echo_until[slots] <= self.tick]
        if not len(free):
            return
        dx = self.sign_x[None, :] - self.x[free, None]
        dy = self.sign_y[None, :] - self.y[free, None]
        d = np.hypot(dx, dy)
        ahead = np.abs(wrap(np.arctan2(dy, dx) - self.heading[free, None])) < r.bite_cone
        near = np.where((d < r.read_reach) & ahead, d, np.inf)
        k = near.argmin(axis=1)
        for i in np.flatnonzero(np.isfinite(near[np.arange(len(free)), k])):
            s, sign = int(free[i]), int(k[i])
            notes = [int(v) for v in self.sign_word[sign] if v >= 0]
            code = np.zeros(HEARD)
            code[: len(notes) * BANDS] = V.ear(notes, V.Voice(), self.rules.exact_sums).ravel()
            self.echo[s] = code
            self.echo_until[s] = self.tick + 1 + r.echo
            self.sound_slot = np.append(self.sound_slot, s)
            self.sound_x = np.append(self.sound_x, self.sign_x[sign])
            self.sound_y = np.append(self.sound_y, self.sign_y[sign])
            self.counts["reads"] += 1
            self.events.append({"what": "read", "uid": int(self.uid[s]), "by": int(self.sign_by[sign]),
                                "notes": notes, "x": float(self.sign_x[sign]), "y": float(self.sign_y[sign])})
            if r.decide_every > 1 or r.rest_every > 1:
                self.wake([s])

    def _weather(self) -> None:
        """Signs weather away when their time is up; rain wears them three times as fast."""
        if not len(self.sign_x):
            return
        if self.tick < self.lush_until:
            self.sign_until -= 2
        for k in np.flatnonzero(self.sign_until <= self.tick)[::-1]:
            self._unsign(int(k), "weathered")

    def knock(self, x: float, y: float, reach: float, by: str) -> None:
        """Every sign within ``reach`` of a place is knocked over (a kick, a stone, the wind)."""
        if not len(self.sign_x):
            return
        for k in np.flatnonzero(np.hypot(self.sign_x - x, self.sign_y - y) < reach)[::-1]:
            self._unsign(int(k), by)

    def _unsign(self, k: int, why: str) -> None:
        self.events.append({"what": "unsign", "why": why, "by": int(self.sign_by[k]),
                            "x": float(self.sign_x[k]), "y": float(self.sign_y[k])})
        keep = np.arange(len(self.sign_x)) != k
        self.sign_x, self.sign_y = self.sign_x[keep], self.sign_y[keep]
        self.sign_word, self.sign_by = self.sign_word[keep], self.sign_by[keep]
        self.sign_at, self.sign_until = self.sign_at[keep], self.sign_until[keep]

    def _display(self, slots: np.ndarray, actions: np.ndarray) -> None:
        """DISPLAY (it costs energy) takes the animals of its kind within reach: each grows taken
        with this suitor; any being taken fades a little each moment."""
        self.impress[slots] *= 0.995
        for i in np.flatnonzero(actions == DISPLAY):
            s = slots[i]
            others = slots[(slots != s) & (self.mind[slots] == self.mind[s])]
            near = others[np.hypot(self.x[others] - self.x[s], self.y[others] - self.y[s]) < 2.5]
            for o in near:
                if self.impress_by[o] != self.uid[s]:
                    self.impress[o], self.impress_by[o] = 0.0, self.uid[s]
                self.impress[o] = min(4.0, self.impress[o] + 0.1)
            self.counts["displays"] += 1

    def young(self, slots: Any = slice(None)) -> np.ndarray:
        """Which bodies are young that need care: born of a parent less than ``care`` seconds
        ago (a founder or a body reseeded never is)."""
        r = self.rules
        if r.care <= 0:
            return np.zeros(len(self.alive[slots]), dtype=bool)
        return (self.parent[slots] >= 0) & ((self.tick - self.born[slots]) * r.dt < r.care / r.pace)

    def relation(self, giver: int, other: int) -> str:
        """``own`` where ``giver`` bore or sired ``other``, ``kin`` where they share a family,
        else ``other``."""
        if int(self.parent[other]) == int(self.uid[giver]) or int(self.parent2[other]) == int(self.uid[giver]):
            return "own"
        return "kin" if self.family[other] == self.family[giver] and self.family[other] >= 0 else "other"

    def _gift(self, s: int, h: int) -> None:
        """Food set down right in front of another animal of its kind is a gift: that animal is
        taken with the giver; a young one that needs care eats it at once (``fed``)."""
        living = np.flatnonzero(self.alive & (self.mind == self.mind[s]))
        living = living[living != s]
        d = np.hypot(self.x[living] - self.item_x[h], self.y[living] - self.item_y[h])
        near = living[d < 0.3 + self.radius(living) + 0.4]
        if not len(near):
            return
        o = int(near[np.argsort(d[d < 0.3 + self.radius(living) + 0.4], kind="stable")][0])
        if self.rules.care > 0 and self.young([o])[0] and self.item_kind[h] in (BERRY, CHUNK):
            plant, meat = self.diet(np.array([o]))  # its own share: a young grazer gets no meat
            food = float(self.item_energy[h]) * float(plant[0] if self.item_kind[h] == BERRY else meat[0])
            self.energy[o] = min(float(self.energy[o]) + food, float(self.store(o)))
            self.fed[o] += max(food, 0.0)
            self.item_energy[h] = 0.0
            self._fed_items.append(h)
            why = self.relation(s, o)
            self.counts["fed_young"][("own", "kin", "other").index(why)] += 1
            self.events.append({"what": "fed", "uid": int(self.uid[s]), "young": int(self.uid[o]),
                                "relation": why, "x": float(self.item_x[h]), "y": float(self.item_y[h])})
            return
        if self.impress_by[o] != self.uid[s]:
            self.impress[o], self.impress_by[o] = 0.0, self.uid[s]
        self.impress[o] = min(4.0, self.impress[o] + 2.0)
        self.counts["gifts"] += 1
        self.events.append({"what": "gift", "uid": int(self.uid[s]), "to": int(self.uid[o]),
                            "x": float(self.item_x[h]), "y": float(self.item_y[h])})

    def _sprout(self) -> None:
        """A berry that lies on open ground long enough grows into a plant there; none takes root
        in winter (a store laid down for the winter keeps)."""
        r = self.rules
        if self.winter():
            return
        wait = int(r.sprout / r.pace / r.dt)
        old = np.flatnonzero((self.item_kind == BERRY) & (self.item_by < 0) & (self.tick - self.item_at >= wait))
        if len(old) and len(self.cave_x):  # no light under rock: nothing grows in a cave
            old = old[self.in_cave(self.item_x[old], self.item_y[old]) < 0]
        if not len(old) or len(self.plant_x) >= r.plants_most:
            return
        gone = np.zeros(len(self.item_kind), dtype=bool)
        hues = np.array(r.plant_hues)
        for h in old:
            if len(self.plant_x) >= r.plants_most:
                break
            kind = int(np.argmin(circular(hues, self.item_hue[h])))
            self.plant_x = np.append(self.plant_x, self.item_x[h])
            self.plant_y = np.append(self.plant_y, self.item_y[h])
            self.plant_kind = np.append(self.plant_kind, kind)
            self.plant_energy = np.append(self.plant_energy, r.plant_energy[kind])
            self.plant_ripe_at = np.append(self.plant_ripe_at, self.tick + int(self._regrow() / r.dt))
            self._planted(len(self.plant_x) - 1)
            gone[h] = True
            self.counts["sprouted"] += 1
            self.events.append({"what": "sprout", "x": float(self.item_x[h]), "y": float(self.item_y[h])})
        self._remove_items(gone)

    def gene_draws(self) -> int:
        """The genes a birth draws and mutates: all of them with ``rules.v2_genes``, else those
        before v2 (the rest stay at their starts)."""
        return G.COUNT if self.rules.v2_genes else G.V1

    def _mutate(self, genome: np.ndarray) -> np.ndarray:
        r = self.rules
        return G.mutate(self.rng, genome, r.mutation, genes=self.gene_draws(),
                        jump=r.look_jump if r.v2_genes else 0.0)

    def youth(self) -> float:
        """The seconds a young one is young (the filial drive, watching): ``youth_span``, else
        its maturity."""
        r = self.rules
        return (r.youth_span if r.youth_span > 0.0 else r.maturity) / r.pace

    def _watched(self, slots: np.ndarray, living: np.ndarray, hits: np.ndarray,
                 first_body: int) -> tuple[np.ndarray, np.ndarray]:
        """Watching (``rules.watching``): each young one of ``slots`` that one of its rays
        meets a parent with (its bearer first, then its second parent) is shown that parent's
        action of the moment, with the weight of its gene ``imitate``, fading to nothing at the
        end of its youth. Nothing chooses for it: its brain takes the action as a lesson. The
        parent watched and the action are kept for the page (``extra/watching``: ``of``,
        ``copied``)."""
        r = self.rules
        n = len(slots)
        observed, weight = np.full(n, -1, dtype=np.int64), np.zeros(n)
        youth = self.youth()
        age = (self.tick - self.born[slots]) * r.dt
        slot_of = dict(zip(self.uid[living].tolist(), living.tolist(), strict=True))
        kept = self.extra.setdefault("watching", {"of": np.full(len(self.alive), -1, dtype=np.int64),
                                                  "copied": np.full(len(self.alive), -1, dtype=np.int64)})
        for i, s in enumerate(slots):
            kept["of"][s] = kept["copied"][s] = -1
            if self.parent[s] < 0 or age[i] >= youth:
                continue
            for uid in (int(self.parent[s]), int(self.parent2[s])):
                p = slot_of.get(uid)
                if p is None:
                    continue
                if (hits[i] == first_body + int(np.searchsorted(living, p))).any():
                    observed[i] = self.action[p]
                    weight[i] = float(G.value(self.genome[s], "imitate")) * (1.0 - age[i] / youth)
                    kept["of"][s], kept["copied"][s] = uid, self.action[p]
                    break
        return observed, weight

    def _nurses(self, s: int, v: int, gained: np.ndarray) -> bool:
        """Nursing (``rules.nursing``): a young one that bites its own parent (bearer or second
        parent) while young takes milk, no harm: up to ``nursing`` energy moves to it, no more
        than the parent holds above ``nurse_keep`` of its store. The parent decides nothing; it
        may walk away. Gives whether it nursed."""
        r = self.rules
        if int(self.uid[v]) not in (int(self.parent[s]), int(self.parent2[s])) or self.parent[s] < 0:
            return False
        if (self.tick - self.born[s]) * r.dt >= self.youth():
            return False
        milk = min(r.nursing, max(0.0, float(self.energy[v]) - r.nurse_keep * float(self.store(v))))
        if milk > 0.0:
            self.energy[v] -= milk
            gained[self._index[s]] += milk  # eaten: the young's body feels it as food
        self.events.append({"what": "nursed", "uid": int(self.uid[s]), "young": int(self.uid[s]),
                            "parent": int(self.uid[v]), "energy": round(milk, 4),
                            "x": float(self.x[s]), "y": float(self.y[s])})
        return True

    def looks(self, slots: np.ndarray) -> np.ndarray:
        """What the eyes take of a body's look (``rules.seen_looks``): its markings' hue, its
        pattern, its length over width and its ornament (the mean of its ears', horns', tails'
        and crests' sizes, its spikes and its eye stalks)."""
        g = self.genome[slots]
        ornament = np.mean([G.value(g, n) for n in ("ear_size", "horn_size", "tail_size", "crest_size",
                                                     "spikes", "stalks")], axis=0)
        return np.stack([G.value(g, "hue2"), G.value(g, "pattern"), G.value(g, "body"), ornament], axis=-1)

    def _maturity(self, slots: np.ndarray) -> np.ndarray:
        """The seconds until each body can breed: ``maturity``, a hunter's ``hunter_maturity``
        where set, by the world's pace."""
        r = self.rules
        if r.hunter_maturity <= 0.0:
            return np.full(len(slots), r.maturity / r.pace)
        return np.where(self.species[slots] == 1, r.hunter_maturity, r.maturity) / r.pace

    def _unharmed(self, slots: np.ndarray) -> np.ndarray:
        """Bodies whose last harm is ``hurt_rest`` seconds behind them (all, without the rule)."""
        r = self.rules
        if r.hurt_rest <= 0.0:
            return np.ones(len(slots), dtype=bool)
        harmed = self.extra["selection"]["harmed"][slots]
        return (harmed < 0) | ((self.tick - harmed) * r.dt >= r.hurt_rest)

    def _family(self, a: int, b: int) -> bool:
        """Parent and young, or siblings (a parent shared): always able to bear young together."""
        pa = {int(self.parent[a]), int(self.parent2[a])} - {-1}
        pb = {int(self.parent[b]), int(self.parent2[b])} - {-1}
        return int(self.uid[a]) in pb or int(self.uid[b]) in pa or bool(pa & pb)

    def _compatible(self, a: int, b: int) -> float:
        """The chance two animals bear young (``rules.mate_distance``): 1 for family and for
        genomes nearer than (1 - mate_edge) mate_distance, falling to 0 at mate_distance."""
        r = self.rules
        if self._family(a, b):
            return 1.0
        d = float(G.distance(self.genome[a], self.genome[b], self.gene_draws()))
        edge = (1.0 - r.mate_edge) * r.mate_distance
        if d <= edge:
            return 1.0
        return 0.0 if d >= r.mate_distance else (r.mate_distance - d) / (r.mate_distance - edge)

    def _lineages_apart(self, a: int, b: int) -> bool:
        """Whether two bodies are of two lineages (two species from files)."""
        lineage = self.extra.get("lineage")
        if lineage is None:
            return False
        la, lb = int(lineage["of"][a]), int(lineage["of"][b])
        return la >= 0 and lb >= 0 and la != lb

    def _refused(self, a: int, b: int, reason: str) -> None:
        if self.rules.refusals:
            self.events.append({"what": "refused", "uid": int(self.uid[a]), "partner": int(self.uid[b]),
                                "reason": reason, "x": float(self.x[a]), "y": float(self.y[a])})

    def _census(self) -> None:
        """A census (``rules.census``): the living genomes clustered (single linkage: two nearer
        than census_link x mate_distance, genes.distance, share a clade). A clade keeps the id
        most of its members held, unless a larger clade took it first; else it is new, from the
        clade its members held, named in syllables of its own (no draw). An event lists them."""
        r = self.rules
        c = self.extra["census"]
        living = np.flatnonzero(self.alive)
        n = len(living)
        genes = self.gene_draws()
        near = r.census_link * (r.mate_distance if r.mate_distance > 0.0 else 8.0)
        root = list(range(n))

        def find(i: int) -> int:
            while root[i] != i:
                root[i] = root[root[i]]
                i = root[i]
            return i

        g = self.genome[living]
        for i in range(n - 1):
            for j in np.flatnonzero(G.distance(g[i], g[i + 1:], genes) < near) + i + 1:
                ri, rj = find(i), find(int(j))
                if ri != rj:
                    root[max(ri, rj)] = min(ri, rj)
        groups: dict[int, list[int]] = {}
        for i in range(n):
            groups.setdefault(find(i), []).append(i)
        # a cluster of fewer than clade_min (odd bodies, a stray) is no species: each of its
        # animals joins the cluster of its nearest animal in a cluster big enough, an outlier
        big = [m for m in groups.values() if len(m) >= r.clade_min]
        outlier = np.zeros(n, dtype=bool)
        if big and len(big) < len(groups):
            members = np.array(sorted(i for m in big for i in m))
            home = {i: k for k, m in enumerate(big) for i in m}
            for m in [m for m in groups.values() if len(m) < r.clade_min]:
                for i in m:
                    nearest = int(members[int(np.argmin(G.distance(g[i], g[members], genes)))])
                    big[home[nearest]].append(i)
                    outlier[i] = True
            groups = {m[0]: sorted(m) for m in big}
        held = c["clade"][living]
        clade = np.full(n, -1, dtype=np.int64)
        claimed: set[int] = set()
        for members in sorted(groups.values(), key=lambda m: (-len(m), m[0])):
            had = held[members]
            had = had[had >= 0]
            top = -1
            if len(had):
                ids, counts = np.unique(had, return_counts=True)
                top = int(ids[int(np.argmax(counts))])
            if top >= 0 and top not in claimed:
                cid = top
            else:
                cid = len(c["id"])
                c["id"] = np.append(c["id"], cid)
                c["from"] = np.append(c["from"], top)
                c["born"] = np.append(c["born"], self.tick)
                c["count"] = np.append(c["count"], 0)
                c["name"] = np.concatenate([c["name"], self._clade_name(cid)[None]])
            claimed.add(cid)
            clade[members] = cid
        c["clade"][living] = clade
        if "outlier" not in c:
            c["outlier"] = np.zeros(len(self.alive), dtype=bool)
        c["outlier"][:] = False
        c["outlier"][living] = outlier
        c["count"] = np.bincount(clade, minlength=len(c["id"])).astype(np.int64)
        c["at"] = np.array([self.tick], dtype=np.int64)
        self.events.append({"what": "census", "outliers": int(outlier.sum()), "clades": [
            {"id": int(k), "name": V.spell([int(v) for v in c["name"][k] if v >= 0]),
             "count": int(c["count"][k]), "from": int(c["from"][k])}
            for k in range(len(c["id"])) if c["count"][k] > 0]})

    def _clade_name(self, cid: int) -> np.ndarray:
        """A clade's name: two or three syllables from its id and the world's seed (no draw)."""
        h = (cid * 2654435761 + self.seed * 40503 + 12345) % (1 << 32)
        out = np.full(NOTES, -1, dtype=np.int64)
        for k in range(2 + h % 2):
            out[k] = (h >> (3 + 9 * k)) % SYLLABLES
        return out

    def _drives(self, slots: np.ndarray, gained: np.ndarray) -> None:
        """The drives in the genes (``rules.drives``), felt at the moment's end with the food: a
        young one within ``filial_reach`` of a parent feels its gene ``filial``; a parent within
        ``care_reach`` of its own young feels its ``care_drive`` times the food each gained (on
        the reward's scale, food / 8)."""
        r = self.rules
        age = (self.tick - self.born[slots]) * r.dt
        young = np.flatnonzero((self.parent[slots] >= 0) & (age < self.youth()))
        if not len(young):
            return
        living = np.flatnonzero(self.alive)
        slot_of = dict(zip(self.uid[living].tolist(), living.tolist(), strict=True))
        food = np.maximum(gained, 0.0)
        for i in young:
            y = int(slots[i])
            near = False
            for uid in (int(self.parent[y]), int(self.parent2[y])):
                p = slot_of.get(uid)
                if p is None:
                    continue
                d = float(np.hypot(self.x[p] - self.x[y], self.y[p] - self.y[y]))
                near = near or d < r.filial_reach
                if food[i] > 0.0 and d < r.care_reach:
                    self.joy[p] += float(G.value(self.genome[p], "care_drive")) * float(food[i]) / 8.0
            if near:
                self.joy[y] += float(G.value(self.genome[y], "filial"))

    def _regrow(self) -> float:
        """The mean seconds a plant takes to bear fruit again: shorter in a faster world and in
        rain, endless in a drought."""
        r = self.rules
        wait = r.regrow / r.pace
        if self.tick < self.lush_until:
            wait *= 0.2
        if self.tick < self.dry_until:
            wait += (self.dry_until - self.tick) * r.dt
        return wait

    def _scenarios(self) -> list:
        from . import scenarios

        return scenarios.active(self) if self.rules.scenarios else []

    def _on_land(self, x: float, y: float) -> bool:
        """Whether a body may be put at a place: every scenario with a ``land`` hook (and its
        state made) agrees."""
        if not self.rules.scenarios:
            return True
        for module, cfg in self._scenarios():
            if hasattr(module, "land") and module.NAME in getattr(self, "extra", {}):
                if not module.land(self, x, y, cfg):
                    return False
        return True

    def _planted(self, k: int) -> None:
        """Plant ``k`` added to the world: each scenario that keeps state per plant grows it."""
        for module, cfg in self._scenarios():
            if hasattr(module, "plant"):
                module.plant(self, k, cfg)

    def _may_bite(self, slot: int, plant: int) -> bool:
        for module, cfg in self._scenarios():
            if hasattr(module, "bite") and not module.bite(self, slot, plant, cfg):
                return False
        return True

    def _breed(self, s: int) -> None:
        r, dt = self.rules, self.rules.dt
        if self.alive.sum() >= r.cap:
            return
        grown = (self.tick - self.born[s]) * dt >= self._maturity(np.array([s]))[0]
        rested = (self.tick - self.last_birth[s]) * dt >= r.rest_between_births / r.pace
        store = float(self.store(s))
        at = r.hunter_breed_at if r.hunter_breed_at > 0.0 and self.species[s] == 1 else r.breed_at
        if not (grown and rested and self.energy[s] >= at * store) or not self._unharmed(np.array([s]))[0]:
            return
        each = r.endowment + r.birth_cost
        litter = int(min(r.litter, max(1.0, (self.energy[s] - r.keep * store) // each)))
        others = np.flatnonzero(self.alive & (self.mind == self.mind[s]))
        others = others[others != s]
        partner = -1
        if len(others):
            d = np.hypot(self.x[others] - self.x[s], self.y[others] - self.y[s])
            fed = (d <= r.partner) & (self.energy[others] >= 0.5 * self.store(others))
            if r.mate_distance > 0.0 and fed.any():  # v2: a partner it could bear young with
                fed[fed] = [self._compatible(s, int(o)) > 0.0 for o in others[fed]]
            if not r.species_mate and fed.any():  # no partner of another species
                fed[fed] = [not self._lineages_apart(s, int(o)) for o in others[fed]]
            if fed.any():
                partner = int(others[fed][int(d[fed].argmin())])
        if r.bud_alone > 0.0:  # v2: it bears alone only after a long time with no partner near
            alone = self.extra["selection"]["alone_since"]
            if partner >= 0 or alone[s] < 0:
                alone[s] = self.tick
            if partner >= 0 or (self.tick - alone[s]) * dt < r.bud_alone / r.pace:
                return
            each = each * r.bud_cost
        elif partner >= 0:  # a fed partner within reach: young come from mating
            return
        self.last_birth[s] = self.tick
        for _ in range(litter):
            if self.alive.sum() >= r.cap:
                break
            child = self._held(self._mutate(self.genome[s]))
            self.energy[s] -= each
            uid = self._bear(child, self._free_place((self.x[s], self.y[s]), room=0.3 * float(G.value(child, "size")) + 0.02),
                             kind=int(self.mind[s]), parent=int(self.uid[s]),
                             family=int(self.family[s]), generation=int(self.generation[s]) + 1,
                             energy=r.endowment, species=int(self.species[s]))
            self.events[-1]["partner"] = -1
            del uid
        self.counts["litters"] += 1
        self.counts["budded"] += 1

    def kin(self, a: int, b: int) -> float:
        """How far apart two genomes are: the mean of each gene's difference over its range (the
        genes a birth draws, ``gene_draws``)."""
        n = self.gene_draws()
        span = G.HIGH[:n] - G.LOW[:n]
        return float(np.mean(np.abs(self.genome[a][:n] - self.genome[b][:n]) / span))

    def _mating(self, slots: np.ndarray, actions: np.ndarray) -> None:
        """A courtship begins when an animal does MATE while it touches a grown, fed partner of
        its kind with near enough genes; the partner joins with the chance of its gene
        ``willing`` times how fed it is (an innate drive, evolving). The two stay still together
        for the mean of their genes ``court`` (seconds); either breaks it off by running or by
        biting the other. Then they bear 1 to ``litter`` young, more the longer they stayed, each parent
        giving its gene ``invest`` share of its energy, each gene of a young from one parent at
        random."""
        r, dt = self.rules, self.rules.dt
        act = {int(s): int(a) for s, a in zip(slots, actions, strict=True)}
        for s in slots[self.mate[slots] >= 0]:  # running away breaks a courtship off
            other = int(self.mate[s])
            if other >= 0 and (act.get(int(s)) == RUN or act.get(other) == RUN):
                self.mate[s] = self.mate[other] = -1
                self.counts["broken"] += 1
        for s in slots[(self.mate[slots] >= 0) & (self.mate_until[slots] <= self.tick)]:
            other = int(self.mate[s])
            if other < 0 or (s > other and self.mate[other] == s and self.alive[other]):
                continue  # the pair is born once, from its lower slot
            self._bear_pair(int(s), other)
        grown = (self.tick - self.born[slots]) * dt >= self._maturity(slots)
        fed = self.energy[slots] >= r.mate_at * self.store(slots)
        free = slots[grown & fed & (self.mate[slots] < 0) & self.alive[slots] & self._unharmed(slots)]
        asking = set(int(v) for v in free[actions[np.isin(slots, free)] == MATE]) if len(free) else set()
        # the mating urge (an innate drive, its strength the gene ``lust``): it grows while a grown,
        # fed body touches a partner of its kind, fades otherwise, and when it fires the body asks
        self.urge[slots] *= 0.98
        if len(free) > 1:
            px, py, pr = self.x[free], self.y[free], self.radius(free)
            d = np.hypot(px[:, None] - px[None, :], py[:, None] - py[None, :])
            near = (d <= pr[:, None] + pr[None, :] + r.contact) & (self.mind[free][:, None] == self.mind[free][None, :])
            np.fill_diagonal(near, False)
            touching = free[near.any(axis=1)]
            if len(touching):
                self.urge[touching] += dt * self.gene("lust", touching)
                fire = touching[self.rng.random(len(touching)) < self.urge[touching] * dt]
                for f in fire:
                    asking.add(int(f))
                    self.urge[f] = 0.0
        for a in sorted(asking):
            if self.mate[a] >= 0:
                continue
            others = free[(free != a) & (self.mind[free] == self.mind[a]) & (self.mate[free] < 0)]
            if not len(others):
                continue
            d = np.hypot(self.x[others] - self.x[a], self.y[others] - self.y[a])
            touch = d <= self.radius(others) + float(self.radius(a)) + r.contact
            for b in others[touch][np.argsort(d[touch])]:
                if self.kin(int(a), int(b)) > r.kin or self.species[a] != self.species[b]:
                    continue
                if not r.species_mate and self._lineages_apart(int(a), int(b)):  # two species: no young
                    self.counts["refused"] += 1
                    self._refused(int(a), int(b), "species")
                    break
                if r.mate_distance > 0.0:  # v2: a genome too far bears no young with it
                    chance = self._compatible(int(a), int(b))
                    if chance < 1.0 and self.rng.random() >= chance:
                        self.counts["refused"] += 1
                        self._refused(int(a), int(b), "incompatible")
                        break
                level = float(min(1.0, self.energy[b] / self.store(b)))
                choosy = float(G.value(self.genome[b], "choosy"))
                taken = min(1.0, self.impress[b] / 2.0) if self.impress_by[b] == self.uid[a] else 0.0
                draw, willing = self.rng.random(), float(G.value(self.genome[b], "willing")) * level
                if draw >= willing * (1.0 - choosy + choosy * taken):
                    self.counts["refused"] += 1
                    self._refused(int(a), int(b), "choosy" if draw < willing else "unwilling")
                    break
                court = 0.5 * (G.value(self.genome[a], "court") + G.value(self.genome[b], "court"))
                until = self.tick + max(1, int(court / dt))
                self.mate[a], self.mate[b] = b, a
                self.mate_until[a] = self.mate_until[b] = until
                self.events.append({"what": "mate", "uid": int(self.uid[a]),
                                    "partner": int(self.uid[b]),
                                    "x": float(self.x[a]), "y": float(self.y[a])})
                break

    def _bear_pair(self, a: int, b: int) -> None:
        r = self.rules
        self.mate[a] = self.mate[b] = -1
        if not (self.alive[a] and self.alive[b]):
            return
        court = 0.5 * (G.value(self.genome[a], "court") + G.value(self.genome[b], "court"))
        give = [float(G.value(self.genome[p], "invest")) * max(0.0, float(self.energy[p]))
                for p in (a, b)]
        pooled = sum(give)
        litter = int(np.clip(round(court / 2.0), 1, r.litter))
        litter = max(0, min(litter, int(pooled // (r.endowment * 0.5))))
        if litter == 0:
            return
        self.energy[a] -= give[0] + r.birth_cost
        self.energy[b] -= give[1] + r.birth_cost
        self.last_birth[a] = self.last_birth[b] = self.tick
        each = pooled / litter
        if r.mate_distance > 0.0 and r.hybrid_cost > 0.0 and not self._family(a, b):
            far = min(1.0, float(G.distance(self.genome[a], self.genome[b], self.gene_draws())) / r.mate_distance)
            each *= 1.0 - r.hybrid_cost * far * far  # young of distant parents start weaker
        for _ in range(litter):
            if self.alive.sum() >= r.cap:
                break
            n = self.gene_draws()
            genes = self.genome[a].copy()
            genes[:n] = np.where(self.rng.random(n) < 0.5, self.genome[a][:n], self.genome[b][:n])
            child = self._held(self._mutate(genes))
            bearer, other = (a, b) if self.rng.random() < 0.5 else (b, a)
            mid = (0.5 * (self.x[a] + self.x[b]), 0.5 * (self.y[a] + self.y[b]))
            slot = self._bear(child, self._free_place(mid, room=0.3 * float(G.value(child, "size")) + 0.02), kind=int(self.mind[bearer]),
                              parent=int(self.uid[bearer]), family=int(self.family[bearer]),
                              generation=int(max(self.generation[a], self.generation[b])) + 1,
                              energy=each, species=int(self.species[bearer]))
            self.parent2[slot] = self.uid[other]
            self.events[-1]["partner"] = int(self.uid[other])
            if self._lineages_apart(a, b):  # young of two species: rare, and told
                lineage = self.extra["lineage"]
                self.events.append({"what": "hybrid", "uid": int(self.uid[slot]), "a": int(lineage["of"][a]),
                                    "b": int(lineage["of"][b]), "x": float(self.x[slot]), "y": float(self.y[slot])})
        self.joy[a] += r.joy
        self.joy[b] += r.joy
        self.counts["litters"] += 1
        self.counts["mated"] += 1

    def _attack(self, s: int, strength: float, heading: float, x: float, y: float,
                radius: float, pain: np.ndarray, slots: np.ndarray, gained: np.ndarray | None = None) -> None:
        """A bite with no food in reach lands on the nearest living body in front, if any: it
        takes health by the biter's size, jaw and hunger, less the bitten body's armour, and
        hurts it. With ``rules.nursing`` a young one's bite on its own parent takes milk."""
        r = self.rules
        others = slots[(slots != s) & self.alive[slots]]
        if not len(others):
            return
        dx, dy = self.x[others] - x, self.y[others] - y
        d = np.hypot(dx, dy)
        ahead = np.abs(wrap(np.arctan2(dy, dx) - heading)) < r.bite_cone
        can = ahead & (d < radius + self.radius(others) + r.reach)
        if not can.any():
            return
        v = int(others[np.where(can, d, np.inf).argmin()])
        if r.nursing > 0.0 and gained is not None and self._nurses(s, v, gained):
            return
        if self.mate[s] == v:  # a bite on its partner breaks the courtship off
            self.mate[s] = self.mate[v] = -1
            self.counts["broken"] += 1
        armour = min(0.95, float(self.gene("armour", v)) + (r.guard if self.action[v] == GUARD else 0.0))
        harm = (r.damage * float(self.gene("size", s)) * float(self.gene("jaw", s)) * strength
                * (1.0 - armour))
        venom = float(self.gene("venom", s))
        if venom > 0.0:  # venom: more harm, and the bitten body sickens
            harm += r.venom_harm * venom * (1.0 - armour)
            self.sick_until[v] = max(self.sick_until[v], self.tick + int(r.sick * venom / r.dt))
        self.life[v] -= harm
        pain[self._index[v]] += harm / max(r.health, 1e-9)
        self.counts["attacks"] += 1
        tally = self.extra.get("tally")
        if tally is not None:  # the last that bit it: its kill if it dies of it
            tally["by"][v] = self.uid[s]
        if self._lineages_apart(s, v):  # a bite across species
            lineage = self.extra["lineage"]
            self.events.append({"what": "raid", "uid": int(self.uid[s]), "victim": int(self.uid[v]),
                                "by": int(lineage["of"][s]), "on": int(lineage["of"][v]),
                                "killed": bool(self.life[v] <= 0.0), "x": float(self.x[v]), "y": float(self.y[v])})
        if r.attack_cost > 0.0:  # v2: a fight costs the biter too
            self.energy[s] -= r.attack_cost
        self.events.append({"what": "attack", "uid": int(self.uid[s]), "victim": int(self.uid[v]),
                            "harm": round(harm, 3), "x": float(self.x[v]), "y": float(self.y[v])})
        self.events.append({"what": "hurt", "uid": int(self.uid[v]), "harm": round(harm, 3),
                            "by": "bite", "x": float(self.x[v]), "y": float(self.y[v])})

    @staticmethod
    def floor_room(rules: Rules) -> int:
        """The slots past the cap that only a species' floor reseed takes (where two species live
        and the floor reseeds): a world full of one species never starves the other below its
        floor."""
        return int(rules.floor) if rules.hunters > 0 and rules.reseed > 0 else 0

    def _reseed(self, species: int | None = None) -> None:
        """A world (or, where two live, a species) down to a few animals takes ``reseed`` more,
        from the survivors' genomes where any live, else from the founders'; a species may go
        past the cap into the floor's room (``floor_room``). The event is logged and counted
        where an animal is born."""
        r = self.rules
        mine = self.alive if species is None else self.alive & (self.species == species)
        living = np.flatnonzero(mine)
        founders = (np.ones(len(self.founder_genomes), dtype=bool) if species is None
                    else self.founder_species == species)
        source = self.genome[living] if len(living) else self.founder_genomes[founders]
        kinds = self.mind[living] if len(living) else self.founder_minds[founders]
        if not len(source):
            return
        top = r.cap if species is None else min(len(self.alive), r.cap + self.floor_room(r))
        room = top - int(self.alive.sum())
        if room <= 0:
            return
        for i in range(min(r.reseed, room)):
            k = i % len(source)
            child = self._held(self._mutate(source[k]))
            self._bear(child, self._free_place(room=0.3 * float(G.value(child, "size")) + 0.02), kind=int(kinds[k]), parent=-1, family=-1,
                       generation=0, energy=r.newborn, species=0 if species is None else int(species))
        self.counts["reseeds"] += 1
        self.events.append({"what": "reseed", "survivors": int(len(living)), "species": species,
                            "from": "survivors" if len(living) else "founders"})

    def _die(self, slot: int, cause: str) -> None:
        r = self.rules
        if r.care > 0 and self.young([slot])[0]:
            self.counts["young_died"] += 1
        self.alive[slot] = False
        h = int(self.holding[slot])
        if h >= 0:  # what it held falls where it dies
            self.item_by[h] = -1
            self.holding[slot] = -1
        self.counts["deaths"][cause] += 1
        self.counts["ages"].append(float((self.tick - self.born[slot]) * r.dt))
        tally = self.extra.get("tally")
        if tally is not None and cause == "killed" and tally["by"][slot] >= 0:  # the killer's kill
            killer = np.flatnonzero(self.alive & (self.uid == tally["by"][slot]))
            if len(killer):
                tally["kills"][killer[0]] += 1
        self.events.append({"what": "death", "uid": int(self.uid[slot]), "cause": cause,
                            "heading": float(self.heading[slot]),
                            "slot": slot, "x": float(self.x[slot]), "y": float(self.y[slot]),
                            "age": float((self.tick - self.born[slot]) * r.dt)})
        left = r.meat * float(self.store(slot)) + 0.5 * max(0.0, float(self.energy[slot]))
        if self.mate[slot] >= 0:
            self.mate[self.mate[slot]] = -1
            self.mate[slot] = -1
        self.meat_x = np.append(self.meat_x, self.x[slot])
        self.meat_y = np.append(self.meat_y, self.y[slot])
        self.meat_energy = np.append(self.meat_energy, left)
        self.meat_until = np.append(self.meat_until, self.tick + int(r.meat_lasts / r.pace / r.dt))

    # -- readings ---------------------------------------------------------------------------

    def _zero_counts(self) -> dict[str, Any]:
        kinds = len(self.rules.plant_hues)
        return {"births": 0, "deaths": {c: 0 for c in CAUSES}, "ages": [], "litters": 0,
                "mated": 0, "budded": 0, "reseeds": 0, "attacks": 0, "grabs": 0, "drops": 0,
                "pushes": 0, "shoves": 0, "broken": 0, "refused": 0, "food_carried_m": 0.0, "kicks": 0,
                "hits": 0, "pits": 0, "trapped": 0, "falls": 0, "sprouted": 0, "nuts_tried": 0,
                "nuts_opened": 0, "gifts": 0, "displays": 0, "flung": 0, "marks": 0, "reads": 0,
                "young_born": 0, "young_grown": 0, "young_died": 0, "fed_young": np.zeros(3, dtype=np.int64),
                "calls_near_kin": 0, "calls_far_from_kin": 0, "herd_bites": 0, "felled": 0,
                "food_carried_far": 0, "eaten_held": 0, "eaten_from_ground": 0,
                "eaten_stored_in_winter": 0, "night_rest": 0, "night_rest_enclosed": 0.0,
                "income": np.zeros(3), "spent": np.zeros(3), "moments": np.zeros(3, dtype=np.int64),
                "species_income": np.zeros(2), "species_moments": np.zeros(2, dtype=np.int64),
                "calls": np.zeros(3, dtype=np.int64), "poisoned": np.zeros(3, dtype=np.int64),
                "bites": np.zeros((3, kinds), dtype=np.int64),
                "actions": np.zeros((3, len(ACTIONS)), dtype=np.int64)}

    def take_counts(self) -> dict[str, Any]:
        """What happened since the counts were last taken, as plain numbers."""
        c, self.counts = self.counts, self._zero_counts()
        return {"births": int(c["births"]), "deaths": dict(c["deaths"]),
                "litters": int(c["litters"]), "mated": int(c["mated"]),
                "budded": int(c["budded"]), "reseeds": int(c["reseeds"]),
                "attacks": int(c["attacks"]), "grabs": int(c["grabs"]), "drops": int(c["drops"]),
                "pushes": int(c["pushes"]), "shoves": int(c["shoves"]), "courtships_broken": int(c["broken"]),
                **{k: int(c[k]) for k in ("kicks", "hits", "pits", "trapped", "falls", "sprouted",
                                          "nuts_tried", "nuts_opened", "gifts", "displays", "flung", "marks", "reads", "young_born",
                                          "young_grown", "young_died", "calls_near_kin",
                                          "calls_far_from_kin", "herd_bites", "felled")},
                "fed_young": dict(zip(("own", "kin", "other"), c["fed_young"].tolist(), strict=True)),
                "courtships_refused": int(c["refused"]),
                "food_carried_m": round(float(c["food_carried_m"]), 2),
                "food_carried_far": int(c["food_carried_far"]), "eaten_held": int(c["eaten_held"]),
                "eaten_from_ground": int(c["eaten_from_ground"]),
                "eaten_stored_in_winter": int(c["eaten_stored_in_winter"]),
                "night_rest": int(c["night_rest"]),
                "night_rest_enclosed": round(float(c["night_rest_enclosed"]), 3),
                "mean_age_at_death": float(np.mean(c["ages"])) if c["ages"] else None,
                "species_income": c["species_income"].round(3).tolist(),
                "species_moments": c["species_moments"].tolist(),
                "income": c["income"].tolist(), "spent": c["spent"].tolist(),
                "moments": c["moments"].tolist(), "calls": c["calls"].tolist(),
                "poisoned": c["poisoned"].tolist(), "bites": c["bites"].tolist(),
                "actions": c["actions"].tolist()}

    def take_events(self) -> list[dict[str, Any]]:
        e, self.events = self.events, []
        return e

    def census(self) -> dict[str, Any]:
        """The living: how many of each mind, and each gene's mean and deviation among the
        learners."""
        slots = np.flatnonzero(self.alive)
        out: dict[str, Any] = {
            "tick": int(self.tick), "seconds": float(self.tick * self.rules.dt),
            "alive": int(len(slots)), "light": self.light(),
            "by_mind": [int((self.mind[slots] == k).sum()) for k in range(3)],
            "by_species": [int((self.species[slots] == k).sum()) for k in range(2)],
            "ripe": int((self.plant_ripe_at <= self.tick).sum()),
            "food": float(self.plant_energy[self.plant_ripe_at <= self.tick].sum()),
            "stored": float(self.item_energy[self.item_kind <= CHUNK].sum()),
            "carried": int((self.holding[self.alive] >= 0).sum()), "winter": self.winter(),
            "plants": int(len(self.plant_x)),
        }
        learners = slots[self.mind[slots] == LEARNER]
        pool = learners if len(learners) else slots
        if len(pool):
            g = np.stack([G.value(self.genome[pool], name) for name in G.NAMES], axis=1)
            out["genes"] = {name: [float(g[:, i].mean()), float(g[:, i].std())]
                            for i, name in enumerate(G.NAMES)}
            out["generation"] = float(self.generation[pool].mean())
            out["generation_max"] = int(self.generation[pool].max())
            out["lineages"] = int(len(np.unique(self.family[pool])))
            out["energy"] = float((self.energy[pool] / self.store(pool)).mean())
        return out

    # -- the whole state, to save and to go on from --------------------------------------------

    ARRAYS = ("grass", "rock_x", "rock_y", "rock_r", "plant_x", "plant_y", "plant_kind",
              "plant_energy", "plant_ripe_at", "poison", "alive", "uid", "parent", "family",
              "generation", "mind", "genome", "x", "y", "heading", "speed", "energy", "born",
              "dies", "last_birth", "hurt", "bump", "fed", "life", "joy", "mate", "mate_until", "urge",
              "parent2", "sick_until", "action", "decided_at", "next_decide", "hold",
              "records", "sound_slot", "sound_x", "sound_y", "calling",
              "call_at", "echo", "echo_until", "eaten", "meat_x", "meat_y", "meat_energy",
              "meat_until", "founder_genomes", "founder_minds", "item_kind", "item_x", "item_y",
              "item_energy", "item_hue", "item_by", "holding", "item_ox", "item_oy", "item_vx",
              "item_vy", "item_at", "item_by_kick", "nut_first", "nut_at", "pit_x", "pit_y",
              "pit_full", "held_until", "impress", "impress_by", "plateau_x", "plateau_y",
              "plateau_r", "cloned", "cave_x", "cave_y", "cave_door", "said", "marked_at", "sign_x",
              "sign_y", "sign_word", "sign_by", "sign_at", "sign_until", "species",
              "founder_species")

    def state(self) -> dict[str, np.ndarray]:
        out = {name: np.array(getattr(self, name)) for name in self.ARRAYS}
        for scenario, arrays in self.extra.items():
            for name, value in arrays.items():
                out[f"extra/{scenario}/{name}"] = np.array(value)
        record = {"rules": self.rules.to_dict(), "seed": self.seed, "tick": self.tick,
                  "lush_until": int(self.lush_until), "dry_until": int(self.dry_until),
                  "season_shift": int(self.season_shift),
                  "genes": list(G.NAMES),
                  "next_uid": self.next_uid, "garden": self.garden, "edits": self.edits,
                  "rng": self.rng.bit_generator.state}
        out["record"] = np.frombuffer(json.dumps(record).encode(), dtype=np.uint8)
        return out

    @classmethod
    def from_state(cls, state: dict[str, np.ndarray]) -> World:
        record = json.loads(bytes(np.asarray(state["record"], dtype=np.uint8)).decode())
        rules = record["rules"]
        for name in ("plant_hues", "plant_energy", "plant_poison"):
            rules[name] = tuple(rules[name])
        world = cls.__new__(cls)
        known = set(Rules.__dataclass_fields__)
        world.rules = Rules(**{k: v for k, v in rules.items() if k in known})
        world.seed, world.tick, world.next_uid = record["seed"], record["tick"], record["next_uid"]
        world.garden = None if record["garden"] is None else tuple(record["garden"])
        world.rng = np.random.default_rng(0)
        world.rng.bit_generator.state = record["rng"]
        for name in cls.ARRAYS:
            if name in state:
                setattr(world, name, np.array(state[name]))
        names = record.get("genes")
        world.genome = G.remap(world.genome, names)
        world.founder_genomes = G.remap(world.founder_genomes, names) if len(
            getattr(world, "founder_genomes", [])) else getattr(world, "founder_genomes", np.zeros((0, G.COUNT)))
        cap = len(world.alive)
        defaults = {"item_kind": np.zeros(0, dtype=np.int64), "item_x": np.zeros(0),
                    "item_y": np.zeros(0), "item_energy": np.zeros(0), "item_hue": np.zeros(0),
                    "item_by": np.zeros(0, dtype=np.int64), "holding": np.full(cap, -1, dtype=np.int64),
                    "item_ox": None, "item_oy": None,"life": np.full(cap, world.rules.health), "joy": np.zeros(cap),
                    "mate": np.full(cap, -1, dtype=np.int64), "mate_until": np.zeros(cap, dtype=np.int64),
                    "urge": np.zeros(cap),
                    "parent2": np.full(cap, -1, dtype=np.int64)}
        for name, value in defaults.items():
            if name not in state:
                setattr(world, name, value)
        if world.item_ox is None:  # a file written before items kept their origin
            world.item_ox, world.item_oy = world.item_x.copy(), world.item_y.copy()
        k = len(world.item_x)  # a file written before the richer world
        later = {"item_vx": np.zeros(k), "item_vy": np.zeros(k), "item_at": np.zeros(k, dtype=np.int64),
                 "item_by_kick": np.full(k, -1, dtype=np.int64), "nut_first": np.full(k, -1, dtype=np.int64),
                 "nut_at": np.zeros(k, dtype=np.int64), "pit_x": np.zeros(0), "pit_y": np.zeros(0),
                 "pit_full": np.zeros(0, dtype=bool), "held_until": np.zeros(cap, dtype=np.int64),
                 "impress": np.zeros(cap), "impress_by": np.full(cap, -1, dtype=np.int64),
                 "plateau_x": np.zeros(0), "plateau_y": np.zeros(0), "plateau_r": np.zeros(0),
                 "cloned": np.zeros(cap, dtype=bool), "next_decide": None,
                 "cave_x": np.zeros(0), "cave_y": np.zeros(0), "cave_door": np.zeros(0),
                 "said": np.full((cap, NOTES), -1, dtype=np.int64),
                 "marked_at": np.full(cap, -1, dtype=np.int64), "sign_x": np.zeros(0),
                 "sign_y": np.zeros(0), "sign_word": np.zeros((0, NOTES), dtype=np.int64),
                 "sign_by": np.zeros(0, dtype=np.int64), "sign_at": np.zeros(0, dtype=np.int64),
                 "sign_until": np.zeros(0, dtype=np.int64), "species": np.zeros(cap, dtype=np.int64),
                 "founder_species": None,
                 "hold": np.ones(cap, dtype=np.int64)}
        for name, value in later.items():
            if name not in state:
                setattr(world, name, value)
        if world.next_decide is None:  # a file written before decisions every k moments
            world.next_decide = world.decided_at + 1
        if "founder_genomes" not in state:  # a file written before the reseeding floor
            world.founder_genomes = world.genome[world.alive].copy()
            world.founder_minds = world.mind[world.alive].copy()
        if world.founder_species is None:  # a file written before two species
            world.founder_species = np.zeros(len(world.founder_genomes), dtype=np.int64)
        world.events = []
        world.counts = world._zero_counts()
        world._eyes = {}
        world.edits = list(record.get("edits", []))
        world.lush_until = int(record.get("lush_until", 0))
        world.dry_until = int(record.get("dry_until", 0))
        world.season_shift = int(record.get("season_shift", 0))
        world.extra = {}
        for key, value in state.items():
            if key.startswith("extra/"):
                _, scenario, name = key.split("/", 2)
                world.extra.setdefault(scenario, {})[name] = np.array(value)
        for scenario in world.rules.scenarios or {}:
            world.extra.setdefault(scenario, {})
        return world

    def digest(self) -> str:
        """A hash of the whole state: two worlds with one digest are the same world."""
        import hashlib

        h = hashlib.sha256()
        state = self.state()
        for name in sorted(state):
            h.update(name.encode())
            h.update(np.ascontiguousarray(state[name]).tobytes())
        return h.hexdigest()
