//! `World.sense` (R3.8): what the eyes, ears and body of the animals due report at a moment, as
//! `wild.world.Sensed` holds it, and the requests' rows a herd's minds take (`wild.sim.rows`,
//! `crate::senses::Request`), so the world hands its senses to the brains without Python.
//!
//! In the Python's order: the eyes' geometry (`World::eyes` of the spine, by the light and a
//! cave's dark); the targets (rocks, ripe plants, meat, things on the ground, signs, hunters and
//! a scenario's bodies, the living bodies), each seen from as far as `seen_from` says; the rays
//! (`cast`, the arithmetic of `wild.world.cast` and of its compiled ports `wild/cast`,
//! `wild/cast_numba.py`); the colours; the things seen, one row each (`np.unique` and the
//! `bincount` means); the ears (each syllable sounding, by each listener's hearing and side); the
//! scenarios' sights and sounds (`tornado.sense`, `herd.sense`); the heard word, the calls heard,
//! the body, the reward and what is held; and with `take`, what the sense takes from the body.
//!
//! The ear is R3.5's (`ear.rs`: `World::loudness`, `World::heard_as`, whose unit lengths sum in
//! order). The ears' sum over the callers is in order too, as NumPy's matmul without BLAS
//! (Pyodide's); natively NumPy sums both in its BLAS's order, so the ears are held within 1e-9
//! of the native Python and to the bit under Pyodide.

use cadence_core::np;
use cadence_core::state::{Array, Error, Named};

use super::consts::{self, ANIMAL, BERRY, CHUNK, GRASS, ITEM_RADIUS, MEAT, NOTHING, NUT, PLANT, ROCK, SAND,
                    SIGN_HUE, SIGN_RADIUS, WALL};
use super::genes::{at, RAYS};
use super::named::int;
use super::rules::Scenario;
use super::shared::{circular, rgb, wrap, Eyes};
use super::World;
use crate::senses::Request;

/// v2's watching, in the state (`extra/watching`): the parent each young one watched, its action.
const WATCHED_OF: &str = "extra/watching/of";
const WATCHED_COPIED: &str = "extra/watching/copied";

pub const BANDS: usize = consts::BANDS as usize;
pub const HEARD: usize = consts::HEARD as usize;
/// The kinds of thing a body holds (`ITEMS`), one column each in `Sensed.holding`.
pub const ITEMS: usize = consts::ITEMS.len();
/// The body's senses: hunger, fullness, pain, bump, speed, light, sickness, the last meal.
pub const BODY: usize = 8;

// -- the scenarios' sights and sounds (`wild/scenarios/tornado.py`, `herd.py`) -----------------

/// `tornado.FUNNEL`: a dark grey.
pub const FUNNEL: [f64; 3] = [0.18, 0.18, 0.22];
/// `tornado.ROAR`: a rush in every consonant band, little vowel, low in pitch.
pub const ROAR: [f64; BANDS] = [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8,
                                0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.9, 0.2, 0.0, 0.0];
/// `herd.HUE` and `herd.COLOUR`: a beast's brown.
pub const HERD_HUE: f64 = 0.07;
pub const HERD_COLOUR: [f64; 3] = [0.45, 0.3, 0.18];
/// `herd.HOOVES`: a dull thud, low in pitch.
pub const HOOVES: [f64; BANDS] = [0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35,
                                  0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.0, 0.9, 0.3, 0.0];

/// What a scenario's `sense` hook reads and adds to, for the slots sensed: the colour each ray
/// gives (slots x rays x 3), the ears (slots x 2 x `BANDS`), each ray's angle in the world, its
/// spacing and the distance it met (inf for nothing), and each body's cave dark.
pub struct View<'a> {
    pub colour: &'a mut [f64],
    pub ears: &'a mut [f64],
    pub angle: &'a [f64],
    pub dist: &'a [f64],
    pub dark: &'a [f64],
    pub spacing: &'a [f64],
}

/// The bodies a scenario designs (`bodies(world, cfg)`), seen as animals: places, radii, hues,
/// colours (three a body) and how far each is seen.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Bodies {
    pub x: Vec<f64>,
    pub y: Vec<f64>,
    pub r: Vec<f64>,
    pub hue: Vec<f64>,
    pub rgb: Vec<f64>,
    pub far: Vec<f64>,
}

/// An int array of a scenario's state (`extra/<scenario>/<name>`), a bool one read as 0 and 1.
fn ints(world: &World, name: &str) -> Vec<i64> {
    match &world.columns[name].data {
        super::Data::I64(v) => v.clone(),
        super::Data::Bool(v) => v.iter().map(|&b| b as i64).collect(),
        super::Data::F64(v) => v.iter().map(|&x| x as i64).collect(),
    }
}

/// `tornado.strength`: 0 with none alive; rising from its forming over ``grow`` seconds, falling
/// as it dies.
pub fn tornado_strength(world: &World, cfg: &Scenario) -> f64 {
    if ints(world, "extra/tornado/alive")[0] == 0 {
        return 0.0;
    }
    let grow = ((cfg.get("grow") / world.rules.dt) as i64).max(1);
    let born = ints(world, "extra/tornado/born")[0];
    let until = ints(world, "extra/tornado/until")[0];
    let rising = (world.tick - born) as f64 / grow as f64;
    let falling = (until - world.tick) as f64 / grow as f64;
    let mut out = 1.0; // Python's min: the first of the least
    if rising < out {
        out = rising;
    }
    if falling < out {
        out = falling;
    }
    out
}

/// `tornado._roar`: how loud each of ``slots`` hears the roar: its strength, less with
/// distance, none past ``reach`` (a cave dulls it by half).
pub fn tornado_roar(world: &World, slots: &[usize], cfg: &Scenario) -> Vec<f64> {
    let power = tornado_strength(world, cfg);
    if power == 0.0 || slots.is_empty() {
        return vec![0.0; slots.len()];
    }
    let (tx, ty) = (world.f("extra/tornado/x")[0], world.f("extra/tornado/y")[0]);
    let (x, y) = (world.f("x"), world.f("y"));
    let reach = cfg.get("reach");
    slots.iter().map(|&s| {
        let d = np::hypot(x[s] - tx, y[s] - ty);
        let loud = power * np::maximum(0.0, 1.0 - d / reach);
        if world.in_cave(x[s], y[s]) >= 0 { 0.5 * loud } else { loud }
    }).collect()
}

/// `tornado.sense`: the funnel on the rays that look its way and meet nothing nearer; the roar
/// in the ears.
pub fn tornado_sense(world: &World, slots: &[usize], view: &mut View, cfg: &Scenario) {
    let power = tornado_strength(world, cfg);
    if power == 0.0 || slots.is_empty() {
        return;
    }
    let (tx, ty) = (world.f("extra/tornado/x")[0], world.f("extra/tornado/y")[0]);
    let (x, y, heading) = (world.f("x"), world.f("y"), world.f("heading"));
    let sight = cfg.get("sight");
    let lit = 0.35 + 0.65 * world.light(world.tick);
    let loud = tornado_roar(world, slots, cfg);
    for (i, &s) in slots.iter().enumerate() {
        let (dx, dy) = (tx - x[s], ty - y[s]);
        let d = np::hypot(dx, dy);
        let bearing = np::atan2(dy, dx);
        let width = np::atan2(0.6 + 0.6 * power, np::maximum(d, 0.5)); // half its width, as an angle
        let near_enough = d < sight * power;
        let clear = np::clip(1.0 - d / sight, 0.2, 1.0);
        for j in 0..RAYS {
            let a = i * RAYS + j;
            let off = wrap(view.angle[a] - bearing).abs();
            if off < width + 0.5 * view.spacing[a] && view.dist[a] > d && near_enough {
                for (c, funnel) in FUNNEL.iter().enumerate() {
                    let tint = funnel * lit * view.dark[i];
                    let was = view.colour[3 * a + c];
                    view.colour[3 * a + c] = tint * clear + (1.0 - clear) * was;
                }
            }
        }
        let side = np::sin(wrap(bearing - heading[s]));
        for (ear, sign) in [(0usize, 1.0f64), (1, -1.0)] {
            let level = loud[i] * (0.65 + 0.35 * sign * side);
            let row = &mut view.ears[(2 * i + ear) * BANDS..(2 * i + ear + 1) * BANDS];
            for (e, r) in row.iter_mut().zip(ROAR) {
                *e += level * r;
            }
        }
    }
}

/// `herd.bodies`: the beasts on the ground, for the eyes: big animals of their own brown, seen
/// from far.
pub fn herd_bodies(world: &World, cfg: &Scenario) -> Bodies {
    let alive = ints(world, "extra/herd/alive");
    let (hx, hy) = (world.f("extra/herd/x"), world.f("extra/herd/y"));
    let mut b = Bodies::default();
    for (i, &a) in alive.iter().enumerate() {
        if a > 0 {
            b.x.push(hx[i]);
            b.y.push(hy[i]);
            b.r.push(cfg.get("radius"));
            b.hue.push(HERD_HUE);
            b.rgb.extend(HERD_COLOUR);
            b.far.push(cfg.get("sight"));
        }
    }
    b
}

/// `herd.sense`: hoofbeats in the ears, from ``reach`` away, louder in the nearer ear.
pub fn herd_sense(world: &World, slots: &[usize], view: &mut View, cfg: &Scenario) {
    let alive = ints(world, "extra/herd/alive");
    if !alive.iter().any(|&a| a > 0) || slots.is_empty() {
        return;
    }
    let (hx, hy) = (world.f("extra/herd/x"), world.f("extra/herd/y"));
    let (x, y, heading) = (world.f("x"), world.f("y"), world.f("heading"));
    let reach = cfg.get("reach");
    for (b, &a) in alive.iter().enumerate() {
        if a <= 0 {
            continue;
        }
        for (i, &s) in slots.iter().enumerate() {
            let d = np::hypot(hx[b] - x[s], hy[b] - y[s]);
            let loud = 0.6 * np::maximum(0.0, 1.0 - d / reach);
            let side = np::sin(wrap(np::atan2(hy[b] - y[s], hx[b] - x[s]) - heading[s]));
            for (ear, sign) in [(0usize, 1.0f64), (1, -1.0)] {
                let level = loud * (0.65 + 0.35 * sign * side);
                let row = &mut view.ears[(2 * i + ear) * BANDS..(2 * i + ear + 1) * BANDS];
                for (e, h) in row.iter_mut().zip(HOOVES) {
                    *e += level * h;
                }
            }
        }
    }
}

// -- the eyes' rays (`wild.world.cast`) ------------------------------------------------------

/// What `cast` gives: per observer and ray, the target the argmin found (where a target is met:
/// elsewhere no output reads it), the target met (or `WALL`, `NOTHING`), the distance met, the
/// distance as the eyes judge it, how near, and whether a target was met.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Cast {
    pub target: Vec<i64>,
    pub hits: Vec<i64>,
    pub dist: Vec<f64>,
    pub judged: Vec<f64>,
    pub near: Vec<f64>,
    pub thing: Vec<bool>,
}

impl From<Vec<Ray>> for Cast {
    fn from(rays: Vec<Ray>) -> Cast {
        Cast {
            target: rays.iter().map(|r| r.target).collect(),
            hits: rays.iter().map(|r| r.hits).collect(),
            dist: rays.iter().map(|r| r.dist).collect(),
            judged: rays.iter().map(|r| r.judged).collect(),
            near: rays.iter().map(|r| r.near).collect(),
            thing: rays.iter().map(|r| r.thing).collect(),
        }
    }
}

/// One ray's answer, as the binned walk gives it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Ray {
    pub target: i64,
    pub hits: i64,
    pub dist: f64,
    pub judged: f64,
    pub near: f64,
    pub thing: bool,
}

/// How many bins an observer's targets fall into by how near a ray could first meet them.
const BINS: usize = 32;
/// The fewest targets within an observer's horizon for which its rays walk them by bins; with
/// fewer, its rays walk them in their order (the same answer either way).
const BINNED: usize = 32;
/// On one thread the observers walk their targets by bins where the moment has at least
/// `CROWD` observers, each expected to hold at least `CROWDED` targets within its horizon (the
/// targets on the ground times the share of it a horizon covers); elsewhere `cast_in_order`
/// casts every ray, which is the faster there (a sparse moment's rays seldom stop early).
const CROWD: usize = 64;
const CROWDED: f64 = 48.0;
/// The fewest observers a thread takes.
#[cfg_attr(target_arch = "wasm32", allow(dead_code))]
const MANY: usize = 24;

/// A target within an observer's horizon: its index, offset from the observer, squared
/// distance, squared radius, how far it is seen.
#[derive(Clone, Copy, Debug, Default)]
struct Cand {
    j: usize,
    ocx: f64,
    ocy: f64,
    square: f64,
    rr: f64,
    far: f64,
}

/// An observer's targets within its horizon (in their order), the bin of each, and the same by
/// bin (each bin in their order).
#[derive(Default)]
struct Near {
    cands: Vec<Cand>,
    bin: Vec<u8>,
    sorted: Vec<Cand>,
}

/// What a ray's walk over the targets ends with, after `cast`'s own conditions: the wall
/// (the nearest of the four sides along the ray), what is met, how far and how it is judged.
#[allow(clippy::too_many_arguments)]
#[inline]
fn ray_end(best: f64, index: usize, x0: f64, y0: f64, ddx: f64, ddy: f64, rk: f64, used: bool, partner: f64,
           width: f64, height: f64) -> Ray {
    let wall = wall(x0, y0, ddx, ddy, width, height);
    let wall_first = wall < best && wall <= rk;
    let is_thing = best.is_finite() && !wall_first && used;
    let hits = if is_thing {
        index as i64
    } else if wall_first && used {
        WALL
    } else {
        NOTHING
    };
    let mut d = if is_thing { best } else if wall_first { wall } else { f64::INFINITY };
    if !used {
        d = f64::INFINITY;
    }
    let both = partner >= d;
    let safe = if rk > 0.0 { rk } else { 1.0 };
    let share = if d.is_finite() { d / safe } else { 1.0 };
    let coarse = (np::minimum((share * 3.0).floor(), 2.0) + 0.5) / 3.0;
    let seen = if both { share } else { coarse };
    Ray { target: index as i64, hits, dist: d, judged: seen, near: if d.is_finite() { 1.0 - seen } else { 0.0 }, thing: is_thing }
}

/// The wall around the ground along a ray: `cast`'s ``np.minimum(wx, wy)``.
#[inline]
fn wall(x0: f64, y0: f64, ddx: f64, ddy: f64, width: f64, height: f64) -> f64 {
    let wx = if ddx > 0.0 {
        (width - x0) / ddx
    } else if ddx < 0.0 {
        -x0 / ddx
    } else {
        f64::INFINITY
    };
    let wy = if ddy > 0.0 {
        (height - y0) / ddy
    } else if ddy < 0.0 {
        -y0 / ddy
    } else {
        f64::INFINITY
    };
    np::minimum(wx, wy)
}

/// One target against one ray, as `cast` reads it: where the ray enters it, where that counts
/// (`inside > 0`, `hit > 0`, within the ray's reach and the target's far). The root is taken
/// only where a ray points at the disc and passes through it (``along > 0`` and ``inside > 0``,
/// one test, seldom met: ``hit > 0`` and ``inside > 0`` hold only where ``along > 0`` does, and
/// ``max(inside, 0)`` is ``inside`` there).
#[allow(clippy::too_many_arguments)]
#[inline(always)]
fn enters(ocx: f64, ocy: f64, square: f64, rr: f64, far: f64, ddx: f64, ddy: f64, rk: f64) -> Option<f64> {
    let along = ocx * ddx + ocy * ddy;
    let off2 = square - along * along;
    let inside = rr - off2;
    if (along > 0.0) & (inside > 0.0) {
        let hit = along - np::sqrt(inside);
        if (hit > 0.0) & (hit <= rk) & (hit <= far) {
            return Some(hit);
        }
    }
    None
}

/// The targets within an observer's horizon, in their order (its own body left out). `cast`'s
/// horizon is ``sqrt(square) - r > horizon``; this one, without the root, leaves out only
/// targets that one leaves out too (a margin of a millionth over any rounding).
#[allow(clippy::too_many_arguments)]
#[inline(never)]
fn gather(cands: &mut Vec<Cand>, x0: f64, y0: f64, horizon: f64, me: i64, tx: &[f64], ty: &[f64], tr: &[f64],
          far: &[f64]) {
    cands.clear();
    cands.reserve(tx.len());
    let me = if me >= 0 { me as usize } else { usize::MAX };
    for (j, (((&x, &y), &r), &f)) in tx.iter().zip(ty).zip(tr).zip(far).enumerate() {
        let ocx = x - x0;
        let ocy = y - y0;
        let square = ocx * ocx + ocy * ocy;
        let limit = (horizon + r) * (1.0 + 1e-6);
        if square <= limit * limit && j != me {
            cands.push(Cand { j, ocx, ocy, square, rr: r * r, far: f });
        }
    }
}

/// The targets by bin (`near.sorted`, each bin in their order) by ``low``, a bound below the
/// distance at which any ray could first meet each: the disc's nearest point, ``d - r``, less a
/// margin (a millionth of ``d + r`` and 1e-9) over the rounding of the ray's arithmetic (well
/// under 1e-10 m on a ground of tens of metres; a ray that grazes a disc meets it near ``d``,
/// far beyond ``d - r``). Gives the last bin that holds a target; `start` where each begins.
#[inline(never)]
fn sort_by_bins(near: &mut Near, tr: &[f64], width_of_bin: f64, start: &mut [usize; BINS + 1]) -> usize {
    let mut count = [0usize; BINS];
    near.bin.clear();
    for c in &near.cands {
        let d = np::sqrt(c.square);
        let r = tr[c.j];
        let low = d - r - (1e-6 * (d + r) + 1e-9);
        let bin = if low > 0.0 { ((low / width_of_bin) as usize).min(BINS - 1) } else { 0 };
        count[bin] += 1;
        near.bin.push(bin as u8);
    }
    let mut last = 0;
    start[0] = 0;
    for b in 0..BINS {
        start[b + 1] = start[b] + count[b];
        if count[b] > 0 {
            last = b;
        }
    }
    let mut at = *start;
    near.sorted.clear();
    near.sorted.resize(near.cands.len(), Cand::default());
    for (c, &b) in near.cands.iter().zip(&near.bin) {
        near.sorted[at[b as usize]] = *c;
        at[b as usize] += 1;
    }
    last
}

/// A ray over the targets in their order: the nearest it meets (`hit < best`: a tie goes to
/// the first), as `cast`'s argmin.
#[inline(never)]
fn walk_in_order(cands: &[Cand], ddx: f64, ddy: f64, rk: f64) -> (f64, usize) {
    let (mut best, mut index) = (f64::INFINITY, 0usize);
    for c in cands {
        if let Some(hit) = enters(c.ocx, c.ocy, c.square, c.rr, c.far, ddx, ddy, rk) {
            if hit < best {
                best = hit;
                index = c.j;
            }
        }
    }
    (best, index)
}

/// A ray over the targets bin by bin from the nearest, stopping at the first bin whose bound
/// passes the nearest meeting found or ``bound`` (its reach, or its wall where that is nearer):
/// no target further on could meet it nearer, or within its reach, or before the wall. Where
/// the wall comes first the ray reports the wall, whatever target the argmin would name;
/// elsewhere the nearest meeting is the argmin's, a tie going to the lower index.
#[inline(never)]
fn walk_bins(sorted: &[Cand], start: &[usize], width_of_bin: f64, bound: f64, ddx: f64, ddy: f64, rk: f64)
             -> (f64, usize) {
    let (mut best, mut index) = (f64::INFINITY, 0usize);
    for b in 0..start.len() - 1 {
        // every target of this bin and the ones after lies beyond (b - 0.01) bins' width
        let edge = (b as f64 - 0.01) * width_of_bin;
        if edge > best || edge > bound {
            break;
        }
        for c in &sorted[start[b]..start[b + 1]] {
            if let Some(hit) = enters(c.ocx, c.ocy, c.square, c.rr, c.far, ddx, ddy, rk) {
                if hit < best || (hit == best && c.j < index) {
                    best = hit;
                    index = c.j;
                }
            }
        }
    }
    (best, index)
}

/// The horizon of observer `i`'s rays: its longest reach and a margin over any rounding; inf
/// where a reach is not a number.
fn horizon(reach: &[f64], i: usize) -> f64 {
    let mut longest = 0.0f64;
    for k in 0..RAYS {
        let r = reach[i * RAYS + k];
        if r > longest || r.is_nan() {
            longest = r;
        }
    }
    if longest.is_nan() { f64::INFINITY } else { longest * (1.0 + 1e-9) + 1e-9 }
}

/// One observer's rays (`cast` for observer `i`) into `out`: its targets within its horizon;
/// with many, each ray walks them by bins (`sort_by_bins`, `walk_bins`), else in their order.
#[allow(clippy::too_many_arguments)]
fn observe(i: usize, near: &mut Near, out: &mut [Ray], ox: &[f64], oy: &[f64], dx: &[f64], dy: &[f64], reach: &[f64],
           used: &[bool], partner: &[f64], tx: &[f64], ty: &[f64], tr: &[f64], far: &[f64], own: &[i64], width: f64,
           height: f64) {
    let m = tx.len();
    let mut me = own[i];
    if me < 0 {
        me += m as i64;
    }
    let (x0, y0) = (ox[i], oy[i]);
    let horizon = horizon(reach, i);
    gather(&mut near.cands, x0, y0, horizon, me, tx, ty, tr, far);
    let binned = near.cands.len() >= BINNED && horizon.is_finite();
    let width_of_bin = horizon / BINS as f64;
    let mut start = [0usize; BINS + 1];
    let last = if binned { sort_by_bins(near, tr, width_of_bin, &mut start) } else { 0 };
    for (k, ray) in out.iter_mut().enumerate() {
        let a = i * RAYS + k;
        let (ddx, ddy, rk) = (dx[a], dy[a], reach[a]);
        let (best, index) = if binned {
            let wall = wall(x0, y0, ddx, ddy, width, height);
            let bound = if wall < rk { wall } else { rk };
            walk_bins(&near.sorted, &start[..=last + 1], width_of_bin, bound, ddx, ddy, rk)
        } else {
            walk_in_order(&near.cands, ddx, ddy, rk)
        };
        *ray = ray_end(best, index, x0, y0, ddx, ddy, rk, used[a], partner[a], width, height);
    }
}

/// How many targets the observers are expected to hold within their horizons, one with another:
/// the targets on the ground times the share of it the mean horizon's disc covers.
fn crowd(reach: &[f64], n: usize, m: usize, width: f64, height: f64) -> f64 {
    if n == 0 {
        return 0.0;
    }
    let mean = (0..n).map(|i| horizon(reach, i)).sum::<f64>() / n as f64;
    m as f64 * (std::f64::consts::PI * mean * mean / (width * height)).min(1.0)
}

/// `wild.world.cast`: the eyes' rays with occlusion, `n` observers of `RAYS` rays each against
/// `m` round targets, every output but the argmin's `target` where nothing is met the same bits
/// as the Python's float64 operations in their order (`wild/cast/src/lib.rs`,
/// `wild/cast_numba.py`). On one thread a moment of few observers, or of few targets within
/// their reach, casts every ray over them in their order (`cast_in_order`); a crowded one walks
/// each observer's targets nearest first, stopping where no further target could change the
/// answer (`observe`). Natively, with more than one thread in the pool the call is in (rayon), runs of
/// observers go to the threads, each writing its own rays; in WebAssembly one after another.
#[allow(clippy::too_many_arguments)]
pub fn cast(ox: &[f64], oy: &[f64], dx: &[f64], dy: &[f64], reach: &[f64], used: &[bool], partner: &[f64],
            tx: &[f64], ty: &[f64], tr: &[f64], far: &[f64], own: &[i64], width: f64, height: f64) -> Cast {
    let n = ox.len();
    // a run of observers, from `first`, into its own rays
    let run = |first: usize, chunk: &mut [Ray]| {
        let mut near = Near::default();
        for (k, out) in chunk.chunks_mut(RAYS).enumerate() {
            observe(first + k, &mut near, out, ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, width, height);
        }
    };
    #[cfg(not(target_arch = "wasm32"))]
    if rayon::current_num_threads() > 1 && n >= 2 * MANY {
        use rayon::prelude::*;
        // one run of observers a thread, each with its own scratch, each writing its own rays
        let mut rays = vec![Ray::default(); n * RAYS];
        let per = n.div_ceil(rayon::current_num_threads().min(n / MANY));
        rays.par_chunks_mut(per * RAYS).enumerate().for_each(|(r, chunk)| run(r * per, chunk));
        return rays.into();
    }
    if n < CROWD || crowd(reach, n, tx.len(), width, height) < CROWDED {
        return cast_in_order(ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, width, height);
    }
    let mut rays = vec![Ray::default(); n * RAYS];
    run(0, &mut rays);
    rays.into()
}

/// `cast` as `wild/cast/src/lib.rs` and `wild/cast_numba.py` loop it: each ray over every target
/// within the observer's horizon, in their order. The reference `cast` is held to
/// (`tests` below), its `target` the argmin's on every ray.
#[allow(clippy::too_many_arguments)]
pub fn cast_in_order(ox: &[f64], oy: &[f64], dx: &[f64], dy: &[f64], reach: &[f64], used: &[bool], partner: &[f64],
            tx: &[f64], ty: &[f64], tr: &[f64], far: &[f64], own: &[i64], width: f64, height: f64) -> Cast {
    let n = ox.len();
    let m = tx.len();
    let total = n * RAYS;
    let mut out = Cast {
        target: vec![0; total], hits: vec![0; total], dist: vec![0.0; total], judged: vec![0.0; total],
        near: vec![0.0; total], thing: vec![false; total],
    };
    // the targets within an observer's horizon: index, offset, squared distance, radius, far
    let mut near_ones: Vec<(usize, f64, f64, f64, f64, f64)> = Vec::with_capacity(m);
    for i in 0..n {
        let mut me = own[i];
        if me < 0 {
            me += m as i64;
        }
        let (x0, y0) = (ox[i], oy[i]);
        let mut longest = 0.0f64;
        for k in 0..RAYS {
            let r = reach[i * RAYS + k];
            if r > longest || r.is_nan() {
                longest = r;
            }
        }
        let horizon = if longest.is_nan() { f64::INFINITY } else { longest * (1.0 + 1e-9) + 1e-9 };
        near_ones.clear();
        for j in 0..m {
            if j as i64 == me {
                continue;
            }
            let ocx = tx[j] - x0;
            let ocy = ty[j] - y0;
            let square = ocx * ocx + ocy * ocy;
            // cast's own horizon is ``sqrt(square) - r > horizon``; this one, without the root,
            // leaves out only targets that one leaves out too (a margin of a millionth over any
            // rounding), so the rays run over at least its targets and the argmin is the same
            let limit = (horizon + tr[j]) * (1.0 + 1e-6);
            if square > limit * limit {
                continue;
            }
            near_ones.push((j, ocx, ocy, square, tr[j], far[j]));
        }
        for k in 0..RAYS {
            let a = i * RAYS + k;
            let (ddx, ddy, rk) = (dx[a], dy[a], reach[a]);
            let mut best = f64::INFINITY;
            let mut index = 0usize;
            for &(j, ocx, ocy, square, r, f) in &near_ones {
                // a ray that does not point at a disc, or passes it by, meets it nowhere: hit is
                // then no more than along (not above 0) or inside is not above 0, as cast's
                // conditions read, so the root is taken where it can count (max(inside, 0) is
                // inside there)
                let along = ocx * ddx + ocy * ddy;
                if along.is_nan() || along <= 0.0 {
                    continue;
                }
                let off2 = square - along * along;
                let inside = r * r - off2;
                if inside.is_nan() || inside <= 0.0 {
                    continue;
                }
                let hit = along - np::sqrt(inside);
                if hit > 0.0 && hit <= rk && hit <= f && hit < best {
                    best = hit;
                    index = j;
                }
            }
            out.target[a] = index as i64;
            let wx = if ddx > 0.0 {
                (width - x0) / ddx
            } else if ddx < 0.0 {
                -x0 / ddx
            } else {
                f64::INFINITY
            };
            let wy = if ddy > 0.0 {
                (height - y0) / ddy
            } else if ddy < 0.0 {
                -y0 / ddy
            } else {
                f64::INFINITY
            };
            let wall = np::minimum(wx, wy);
            let wall_first = wall < best && wall <= rk;
            let is_thing = best.is_finite() && !wall_first && used[a];
            out.hits[a] = if is_thing {
                index as i64
            } else if wall_first && used[a] {
                WALL
            } else {
                NOTHING
            };
            let mut d = if is_thing { best } else if wall_first { wall } else { f64::INFINITY };
            if !used[a] {
                d = f64::INFINITY;
            }
            let both = partner[a] >= d;
            let safe = if rk > 0.0 { rk } else { 1.0 };
            let share = if d.is_finite() { d / safe } else { 1.0 };
            let coarse = (np::minimum((share * 3.0).floor(), 2.0) + 0.5) / 3.0;
            let seen = if both { share } else { coarse };
            out.dist[a] = d;
            out.judged[a] = seen;
            out.near[a] = if d.is_finite() { 1.0 - seen } else { 0.0 };
            out.thing[a] = is_thing;
        }
    }
    out
}

// -- the sense pass ---------------------------------------------------------------------------

/// What the animals sensed report (`wild.world.Sensed`): one row an animal, in slot order;
/// `seen` one row a thing an eye reports (row, kind, x, y, hue; with `rules.seen_looks` also
/// hue2, pattern, body, ornament), `sounds` one row a call heard (row, x, y).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Sensed {
    pub slots: Vec<i64>,
    pub uids: Vec<i64>,
    /// rays a row
    pub near: Vec<f64>,
    /// rays x 3 a row
    pub colour: Vec<f64>,
    /// 2 x `BANDS` a row
    pub ears: Vec<f64>,
    /// `HEARD` a row
    pub heard: Vec<f64>,
    /// `BODY` a row
    pub body: Vec<f64>,
    pub reward: Vec<f64>,
    /// x, y, heading a row
    pub pose: Vec<f64>,
    /// rays x (angle, how far it saw, spacing) a row
    pub rays: Vec<f64>,
    /// `seen_width` a row
    pub seen: Vec<f64>,
    /// five, or nine with `rules.seen_looks`
    pub seen_width: usize,
    /// three a row
    pub sounds: Vec<f64>,
    /// rays a row
    pub hits: Vec<i64>,
    /// `ITEMS` a row
    pub holding: Vec<f64>,
    /// With `rules.watching`: the action of a parent each young one sees (-1: none), and the
    /// lesson's weight; empty without the rule.
    pub observed: Vec<i64>,
    pub observed_weight: Vec<f64>,
    /// With the scenarios taught_words or born_calls: each animal's word and lessons
    /// (`world::scenarios::talk`); empty without them.
    pub taught: Vec<Taught>,
}

/// A word to say and its lessons (`wild.sim`'s request ``taught``): the word's notes (empty for
/// none), the probability it is said now and the naming lesson's weight, whether a lesson goes
/// with it, the response to a word heard (-1 for none) and its weight.
#[derive(Clone, Debug, PartialEq)]
pub struct Taught {
    pub say: Vec<i64>,
    pub strength: f64,
    pub lesson: bool,
    pub hear: i64,
    pub listen: f64,
}

impl Default for Taught {
    fn default() -> Taught {
        Taught { say: Vec::new(), strength: 0.0, lesson: true, hear: -1, listen: 0.0 }
    }
}

/// The looks of a body the eyes take with `rules.seen_looks` (`World.looks`).
pub const LOOKS: usize = 4;

impl World {
    /// `looks(slot)` (v2, `rules.seen_looks`): what the eyes take of a body's look: its
    /// markings' hue, its pattern, its length over width and its ornament (the mean of its ears',
    /// horns', tails' and crests' sizes, its spikes and its eye stalks).
    pub fn looks(&self, slot: usize) -> [f64; LOOKS] {
        let ornament = [at::EAR_SIZE, at::HORN_SIZE, at::TAIL_SIZE, at::CREST_SIZE, at::SPIKES, at::STALKS]
            .map(|g| self.gene(slot, g));
        [self.gene(slot, at::HUE2), self.gene(slot, at::PATTERN), self.gene(slot, at::BODY),
         np::sum(&ornament) / ornament.len() as f64]
    }

    /// `_watched` (v2, `rules.watching`): each young one of ``slots`` that one of its rays meets
    /// a parent with (its bearer first, then its second parent) is shown that parent's action
    /// of the moment, with the weight of its gene ``imitate``, fading to nothing at the end of
    /// its youth. Gives the actions, the weights, and for each slot the parent watched and the
    /// action, which `World::keep_watched` keeps for the page.
    #[allow(clippy::type_complexity)]
    pub fn watched(&self, slots: &[usize], living: &[usize], hits: &[i64], first_body: usize)
                   -> (Vec<i64>, Vec<f64>, Vec<(usize, i64, i64)>) {
        let n = slots.len();
        let (mut observed, mut weight) = (vec![-1i64; n], vec![0.0f64; n]);
        let youth = self.youth();
        let (uid, parent, parent2) = (self.i("uid"), self.i("parent"), self.i("parent2"));
        let (born, action) = (self.i("born"), self.i("action"));
        let slot_of: std::collections::HashMap<i64, usize> = living.iter().map(|&l| (uid[l], l)).collect();
        let mut marks = Vec::new();
        for (i, &s) in slots.iter().enumerate() {
            marks.push((s, -1, -1));
            let age = (self.tick - born[s]) as f64 * self.rules.dt;
            if parent[s] < 0 || age >= youth {
                continue;
            }
            for who in [parent[s], parent2[s]] {
                let Some(&p) = slot_of.get(&who) else { continue };
                let body = (first_body + living.partition_point(|&l| l < p)) as i64;
                if hits[i * RAYS..(i + 1) * RAYS].contains(&body) {
                    observed[i] = action[p];
                    weight[i] = self.gene(s, at::IMITATE) * (1.0 - age / youth);
                    *marks.last_mut().unwrap() = (s, who, action[p]);
                    break;
                }
            }
        }
        (observed, weight, marks)
    }

    /// `extra/watching` as `_watched` leaves it (``of``: the parent each young one watched,
    /// ``copied``: its action; -1 for none): made in the state at the first watch where the world
    /// was made without it, each slot sensed marked.
    pub fn keep_watched(&mut self, marks: &[(usize, i64, i64)]) {
        let cap = self.b("alive").len();
        for name in [WATCHED_OF, WATCHED_COPIED] {
            if !self.columns.contains_key(name) {
                self.columns.insert(name.into(), super::Column { shape: vec![cap], data: super::Data::I64(vec![-1; cap]) });
                self.order.push(name.into());
            }
        }
        for &(s, who, act) in marks {
            self.i_mut(WATCHED_OF)[s] = who;
            self.i_mut(WATCHED_COPIED)[s] = act;
        }
    }

    /// `sight()`: how far the eyes see, as a share of their reach in full light.
    pub fn sight(&self) -> f64 {
        let r = &self.rules;
        r.night_sight + (1.0 - r.night_sight) * self.light(self.tick)
    }

    /// `seen_from(slots)`: how far off each body is seen, by its size, its colour against the
    /// ground it stands on, and the tall grass that hides a small body; a body that keeps still
    /// in tall grass is seen from no further than ``lying`` m a unit of size.
    pub fn seen_from(&self, slots: &[usize]) -> Vec<f64> {
        let r = &self.rules;
        let (x, y, speed) = (self.f("x"), self.f("y"), self.f("speed"));
        slots.iter().map(|&s| {
            let (size, hue) = (self.gene(s, at::SIZE), self.gene(s, at::HUE));
            let grass = self.in_grass(x[s], y[s]);
            let ground = if grass { GRASS } else { SAND };
            let contrast = np::minimum(1.0, circular(hue, ground) / 0.25);
            let hidden = if grass { 0.6 * np::minimum(1.0, size / 1.5) } else { 1.0 };
            let far = r.seen_from * size * (0.3 + 0.7 * contrast) * hidden;
            if grass && speed[s] < r.still { np::minimum(far, r.lying * size) } else { far }
        }).collect()
    }

    /// `sense(slots, take)`: what the eyes, ears and body of ``slots`` (every living animal
    /// where None; the dead among them passed over) report at this moment. With ``take`` the
    /// sense takes the calls heard and what the body felt since its last sense.
    pub fn sense(&mut self, slots: Option<&[i64]>, take: bool) -> Result<Sensed, Error> {
        let eyes = self.kept_eyes();
        self.sense_by(slots, take, &eyes)
    }

    /// `sense` with every slot's eyes given (`World::eyes`), as a world keeps them between its
    /// births (the Python's ``_eyes``).
    pub fn sense_by(&mut self, slots: Option<&[i64]>, take: bool, eyes: &Eyes) -> Result<Sensed, Error> {
        let living = self.living();
        let cap = self.b("alive").len();
        let slots: Vec<usize> = match slots {
            None => living.clone(),
            Some(given) => {
                let alive = self.b("alive");
                let mut out = Vec::with_capacity(given.len());
                for &s in given {
                    let k = if s < 0 { s + cap as i64 } else { s };
                    if k < 0 || k as usize >= cap {
                        return Err(Error::Shape(format!("index {s} is out of bounds for axis 0 with size {cap}")));
                    }
                    if alive[k as usize] {
                        out.push(k as usize);
                    }
                }
                out
            }
        };
        if eyes.count.len() != cap {
            return Err(Error::Shape(format!("eyes of {} slots for a world of {cap}", eyes.count.len())));
        }
        let n = slots.len();
        let r = &self.rules;
        let tick = self.tick;
        let light = self.light(tick);
        let factor = self.sight();
        let (x, y, heading) = (self.f("x"), self.f("y"), self.f("heading"));
        let caves = !self.f("cave_x").is_empty();
        let dark: Vec<f64> = slots.iter()
            .map(|&s| if caves && self.in_cave(x[s], y[s]) >= 0 { r.cave_dark } else { 1.0 })
            .collect();
        let total = n * RAYS;
        let (mut reach, mut partner, mut angle) = (vec![0.0; total], vec![0.0; total], vec![0.0; total]);
        let (mut dx, mut dy, mut used, mut spacing) = (vec![0.0; total], vec![0.0; total], vec![false; total], vec![0.0; total]);
        for (i, &s) in slots.iter().enumerate() {
            for j in 0..RAYS {
                let (a, e) = (i * RAYS + j, s * RAYS + j);
                reach[a] = eyes.reach[e] * factor * dark[i];
                angle[a] = heading[s] + eyes.angle[e];
                dx[a] = np::cos(angle[a]);
                dy[a] = np::sin(angle[a]);
                used[a] = eyes.used[e];
                partner[a] = eyes.partner[e] * factor * dark[i];
                spacing[a] = eyes.spacing[e];
            }
        }
        let (ox, oy): (Vec<f64>, Vec<f64>) = slots.iter().map(|&s| (x[s], y[s])).unzip();

        // everything a ray can meet: rocks, ripe plants, meat, things on the ground, signs,
        // hunters and a scenario's bodies, the living bodies
        let ripe: Vec<usize> = self.i("plant_ripe_at").iter().enumerate().filter(|(_, &t)| t <= tick).map(|(p, _)| p).collect();
        let ground: Vec<usize> = self.i("item_by").iter().enumerate().filter(|(_, &b)| b < 0).map(|(h, _)| h).collect();
        let item_kinds = self.i("item_kind");
        let item_hues = self.f("item_hue");
        let mut hunters = Bodies::default();
        if self.columns.contains_key("extra/predators/x") {
            // hunters: seen as animals of their own red, hardly at all in tall grass
            let (hx, hy) = (self.f("extra/predators/x"), self.f("extra/predators/y"));
            for k in 0..hx.len() {
                hunters.x.push(hx[k]);
                hunters.y.push(hy[k]);
                hunters.r.push(0.4);
                hunters.hue.push(0.98);
                hunters.rgb.extend([0.6, 0.1, 0.12]);
                hunters.far.push(if self.in_grass(hx[k], hy[k]) { 2.5 } else { 14.0 });
            }
        }
        for s in &r.scenarios {
            if s.name == "herd" || s.name == "feast" || s.name == "labyrinth" {
                let b = match s.name.as_str() {
                    "herd" => herd_bodies(self, s),
                    "feast" => super::scenarios::feast::bodies(self, s),
                    _ => super::scenarios::labyrinth::bodies(self, s),
                };
                hunters.x.extend(b.x);
                hunters.y.extend(b.y);
                hunters.r.extend(b.r);
                hunters.hue.extend(b.hue);
                hunters.rgb.extend(b.rgb);
                hunters.far.extend(b.far);
            }
        }
        let (rock_x, rock_y, rock_r) = (self.f("rock_x"), self.f("rock_y"), self.f("rock_r"));
        let (plant_x, plant_y, plant_kind) = (self.f("plant_x"), self.f("plant_y"), self.i("plant_kind"));
        let (meat_x, meat_y) = (self.f("meat_x"), self.f("meat_y"));
        let (item_x, item_y) = (self.f("item_x"), self.f("item_y"));
        let (sign_x, sign_y) = (self.f("sign_x"), self.f("sign_y"));
        let m = rock_x.len() + ripe.len() + meat_x.len() + ground.len() + sign_x.len() + hunters.x.len() + living.len();
        let (mut tx, mut ty, mut tr, mut tk) = (Vec::with_capacity(m), Vec::with_capacity(m), Vec::with_capacity(m), Vec::with_capacity(m));
        let (mut th, mut tc, mut far) = (Vec::with_capacity(m), Vec::with_capacity(3 * m), Vec::with_capacity(m));
        for k in 0..rock_x.len() {
            tx.push(rock_x[k]);
            ty.push(rock_y[k]);
            tr.push(rock_r[k]);
            tk.push(ROCK);
            th.push(-1.0);
            tc.extend([0.5, 0.5, 0.5]);
            far.push(f64::INFINITY);
        }
        for &p in &ripe {
            let hue = r.plant_hues[plant_kind[p] as usize];
            tx.push(plant_x[p]);
            ty.push(plant_y[p]);
            tr.push(0.3);
            tk.push(PLANT);
            th.push(hue);
            tc.extend(rgb(hue));
            far.push(f64::INFINITY);
        }
        for k in 0..meat_x.len() {
            tx.push(meat_x[k]);
            ty.push(meat_y[k]);
            tr.push(0.3);
            tk.push(MEAT);
            th.push(0.04);
            tc.extend([0.55, 0.2, 0.15]);
            far.push(f64::INFINITY);
        }
        for &h in &ground {
            let ik = item_kinds[h];
            let food = ik == BERRY || ik == NUT;
            let hue = if food { item_hues[h] } else if ik == CHUNK { 0.04 } else { -1.0 };
            tx.push(item_x[h]);
            ty.push(item_y[h]);
            tr.push(ITEM_RADIUS[ik as usize]);
            tk.push(if food { PLANT } else if ik == CHUNK { MEAT } else { ROCK });
            th.push(hue);
            tc.extend(if ik == BERRY {
                rgb(np::maximum(hue, 0.0))
            } else if ik == CHUNK {
                [0.55, 0.2, 0.15]
            } else if ik == NUT {
                [0.45, 0.3, 0.15]
            } else {
                [0.62, 0.62, 0.6]
            });
            far.push(f64::INFINITY);
        }
        // signs: small posts of pale wood
        for k in 0..sign_x.len() {
            tx.push(sign_x[k]);
            ty.push(sign_y[k]);
            tr.push(SIGN_RADIUS);
            tk.push(ROCK);
            th.push(SIGN_HUE);
            tc.extend([0.85, 0.74, 0.52]);
            far.push(f64::INFINITY);
        }
        for k in 0..hunters.x.len() {
            tx.push(hunters.x[k]);
            ty.push(hunters.y[k]);
            tr.push(hunters.r[k]);
            tk.push(ANIMAL);
            th.push(hunters.hue[k]);
            tc.extend(&hunters.rgb[3 * k..3 * k + 3]);
            far.push(hunters.far[k]);
        }
        let first_body = tx.len();
        let seen_from = self.seen_from(&living);
        for (k, &s) in living.iter().enumerate() {
            let hue = self.gene(s, at::HUE);
            tx.push(x[s]);
            ty.push(y[s]);
            tr.push(self.radius(s));
            tk.push(ANIMAL);
            th.push(hue);
            tc.extend(rgb(hue));
            far.push(seen_from[k]);
        }
        if r.grass_hides > 0.0 && !ground.is_empty() {
            // v2: a thing lying in tall grass is seen only near
            let at = rock_x.len() + ripe.len() + meat_x.len();
            for (k, &h) in ground.iter().enumerate() {
                far[at + k] = if self.in_grass(item_x[h], item_y[h]) { r.grass_hides } else { f64::INFINITY };
            }
        }
        let own: Vec<i64> = slots.iter()
            .map(|s| (first_body + living.partition_point(|l| l < s)) as i64)
            .collect();
        let c = cast(&ox, &oy, &dx, &dy, &reach, &used, &partner, &tx, &ty, &tr, &far, &own, r.width, r.height);

        // the colours, dimmed by the light and a cave's dark
        let lit = 0.35 + 0.65 * light;
        let mut colour = vec![0.0; total * 3];
        for a in 0..total {
            if c.thing[a] {
                let t = c.target[a] as usize;
                colour[3 * a..3 * a + 3].copy_from_slice(&tc[3 * t..3 * t + 3]);
            }
            if c.hits[a] == WALL {
                colour[3 * a..3 * a + 3].fill(0.25);
            }
        }
        for i in 0..n {
            let dim = lit * dark[i];
            for v in &mut colour[i * RAYS * 3..(i + 1) * RAYS * 3] {
                *v *= dim;
            }
        }

        // each thing an eye reports, once: its kind, where the eyes judge it to be, its hue
        let mut seen = Vec::new();
        let mut met: Vec<(usize, f64, f64)> = Vec::with_capacity(RAYS);
        for i in 0..n {
            met.clear();
            for j in 0..RAYS {
                let a = i * RAYS + j;
                if c.thing[a] {
                    let t = c.target[a] as usize;
                    let d = c.judged[a] * reach[a] + tr[t];
                    met.push((t, ox[i] + d * dx[a], oy[i] + d * dy[a]));
                }
            }
            met.sort_by_key(|&(t, _, _)| t); // stable: each target's rays in their order
            let mut k = 0;
            while k < met.len() {
                let t = met[k].0;
                let (mut sx, mut sy, mut many) = (0.0f64, 0.0f64, 0usize);
                while k < met.len() && met[k].0 == t {
                    sx += met[k].1;
                    sy += met[k].2;
                    many += 1;
                    k += 1;
                }
                seen.extend([i as f64, tk[t] as f64, sx / many as f64, sy / many as f64, th[t]]);
                if r.seen_looks {
                    // v2: what an animal seen looks like (other things show zeros)
                    seen.extend(if t >= first_body { self.looks(living[t - first_body]) } else { [0.0; LOOKS] });
                }
            }
        }

        // the ears: the syllable every word sounds at this moment, louder in the nearer ear
        let mut ears = vec![0.0; n * 2 * BANDS];
        let (calling, call_at) = (self.i("calling"), self.i("call_at"));
        let notes = calling.len() / cap.max(1);
        let callers: Vec<usize> = living.iter().copied()
            .filter(|&s| calling[s * notes] >= 0 && call_at[s] >= 0)
            .collect();
        if !callers.is_empty() && n > 0 {
            // each caller's syllable sounding now, as an ear gets it, and how far its voice carries
            let k = callers.len();
            let mut bands = Vec::with_capacity(k * BANDS);
            let mut loudness = Vec::with_capacity(k);
            for &cs in &callers {
                let syllable = calling[cs * notes + call_at[cs] as usize];
                bands.extend_from_slice(&self.heard_as(&[syllable], cs)?[..BANDS]);
                loudness.push(self.loudness(cs));
            }
            let mut loud = vec![0.0; n * k];
            let mut side = vec![0.0; n * k];
            for (i, &s) in slots.iter().enumerate() {
                let hearing = self.gene(s, at::HEARING);
                for (q, &cs) in callers.iter().enumerate() {
                    let (sx, sy) = (x[cs], y[cs]);
                    let away = np::hypot(sx - ox[i], sy - oy[i]);
                    loud[i * k + q] = if s == cs {
                        0.0 // its own call is its voice's
                    } else {
                        loudness[q] * np::maximum(0.0, 1.0 - away / hearing)
                    };
                    side[i * k + q] = np::sin(wrap(np::atan2(sy - oy[i], sx - ox[i]) - heading[s]));
                }
            }
            for (ear, sign) in [(0usize, 1.0f64), (1, -1.0)] {
                let part: Vec<f64> = (0..n * k).map(|a| loud[a] * (0.65 + 0.35 * sign * side[a])).collect();
                let sum = np::matmul(&part, n, k, &bands, BANDS);
                for i in 0..n {
                    let row = &mut ears[(2 * i + ear) * BANDS..(2 * i + ear + 1) * BANDS];
                    for (e, v) in row.iter_mut().zip(&sum[i * BANDS..(i + 1) * BANDS]) {
                        *e += v;
                    }
                }
            }
        }
        // a scenario's sights and sounds (a funnel, a roar, hoofbeats)
        {
            let mut view = View { colour: &mut colour, ears: &mut ears, angle: &angle, dist: &c.dist, dark: &dark, spacing: &spacing };
            for s in &r.scenarios {
                match s.name.as_str() {
                    "tornado" => tornado_sense(self, &slots, &mut view, s),
                    "herd" => herd_sense(self, &slots, &mut view, s),
                    "feast" => super::scenarios::feast::sense(self, &slots, &mut view, s),
                    "tides" => super::scenarios::tides::sense(self, &slots, &mut view, s),
                    "labyrinth" => super::scenarios::labyrinth::sense(self, &slots, &mut view, s),
                    _ => {}
                }
            }
        }

        // the word heard last, while it echoes
        let (echo, echo_until) = (self.f("echo"), self.i("echo_until"));
        let mut heard = vec![0.0; n * HEARD];
        for (i, &s) in slots.iter().enumerate() {
            if echo_until[s] > tick {
                heard[i * HEARD..(i + 1) * HEARD].copy_from_slice(&echo[s * HEARD..(s + 1) * HEARD]);
            }
        }
        // the calls heard end since the last sense, each where the ears judged it
        let mut sounds = Vec::new();
        let mut row_of = vec![usize::MAX; cap];
        for (i, &s) in slots.iter().enumerate() {
            row_of[s] = i;
        }
        let (sound_slot, sound_x, sound_y) = (self.i("sound_slot"), self.f("sound_x"), self.f("sound_y"));
        let mine: Vec<bool> = sound_slot.iter().map(|&v| v >= 0 && (v as usize) < cap && row_of[v as usize] != usize::MAX).collect();
        for (k, &v) in sound_slot.iter().enumerate() {
            if mine[k] {
                sounds.extend([row_of[v as usize] as f64, sound_x[k], sound_y[k]]);
            }
        }

        // the body
        let (energy, hurt, bump, speed) = (self.f("energy"), self.f("hurt"), self.f("bump"), self.f("speed"));
        let (fed, joy, sick_until) = (self.f("fed"), self.f("joy"), self.i("sick_until"));
        let mut body = Vec::with_capacity(n * BODY);
        let mut reward = Vec::with_capacity(n);
        for &s in &slots {
            let level = np::clip(energy[s] / self.store(s), 0.0, 1.0);
            body.extend([1.0 - level, level, np::minimum(hurt[s], 1.0), bump[s], speed[s] / (r.speed * 2.0), light,
                         if sick_until[s] > tick { 1.0 } else { 0.0 }, np::clip(fed[s] / 8.0, 0.0, 1.0)]);
            // v2: harm felt by the gene pain, with drives
            let felt = if r.drives { self.gene(s, at::PAIN) } else { 1.0 };
            reward.push(fed[s] / 8.0 - felt * hurt[s] + joy[s]);
        }
        let (observed, observed_weight, marks) = if r.watching {
            self.watched(&slots, &living, &c.hits, first_body)
        } else {
            (Vec::new(), Vec::new(), Vec::new())
        };
        let uid = self.i("uid");
        let uids: Vec<i64> = slots.iter().map(|&s| uid[s]).collect();
        let mut pose = Vec::with_capacity(n * 3);
        for (i, &s) in slots.iter().enumerate() {
            pose.extend([ox[i], oy[i], heading[s]]);
        }
        let mut rays = Vec::with_capacity(total * 3);
        for a in 0..total {
            rays.extend([angle[a], if used[a] { np::minimum(c.dist[a], reach[a]) } else { 0.0 }, spacing[a]]);
        }
        let holding_at = self.i("holding");
        let mut holding = vec![0.0; n * ITEMS];
        for (i, &s) in slots.iter().enumerate() {
            if holding_at[s] >= 0 && !item_kinds.is_empty() {
                holding[i * ITEMS + item_kinds[holding_at[s] as usize] as usize] = 1.0;
            }
        }

        if take {
            let keep: Vec<bool> = mine.iter().map(|&m| !m).collect();
            let kept = |v: &[f64]| -> Vec<f64> { v.iter().zip(&keep).filter(|(_, &k)| k).map(|(&x, _)| x).collect() };
            let slot: Vec<i64> = sound_slot.iter().zip(&keep).filter(|(_, &k)| k).map(|(&v, _)| v).collect();
            let (sx, sy) = (kept(sound_x), kept(sound_y));
            self.set_i("sound_slot", slot);
            self.set_f("sound_x", sx);
            self.set_f("sound_y", sy);
            for name in ["fed", "hurt", "bump", "joy"] {
                let v = self.f_mut(name);
                for &s in &slots {
                    v[s] = 0.0;
                }
            }
        }
        if self.rules.watching {
            self.keep_watched(&marks);
        }
        Ok(Sensed {
            slots: slots.iter().map(|&s| s as i64).collect(), uids, near: c.near, colour, ears, heard, body,
            reward, pose, rays, seen, sounds, hits: c.hits, holding, observed, observed_weight, taught: Vec::new(),
            seen_width: if self.rules.seen_looks { 5 + LOOKS } else { 5 },
        })
    }
}

impl Sensed {
    /// `wild.sim.rows`: one request an animal, its things seen and calls heard among it.
    pub fn rows(&self) -> Vec<Request> {
        let n = self.slots.len();
        let mut seen: Vec<Vec<f64>> = vec![Vec::new(); n];
        for row in self.seen.chunks_exact(self.seen_width) {
            seen[row[0] as i64 as usize].extend_from_slice(&row[1..]);
        }
        let mut sounds: Vec<Vec<f64>> = vec![Vec::new(); n];
        for row in self.sounds.chunks_exact(3) {
            sounds[row[0] as i64 as usize].extend_from_slice(&row[1..]);
        }
        let cut = |v: &[f64], width: usize, i: usize| v[i * width..(i + 1) * width].to_vec();
        (0..n).map(|i| Request {
            uid: self.uids[i],
            near: cut(&self.near, RAYS, i),
            colour: cut(&self.colour, RAYS * 3, i),
            ears: cut(&self.ears, 2 * BANDS, i),
            heard: cut(&self.heard, HEARD, i),
            body: cut(&self.body, BODY, i),
            reward: self.reward[i],
            pose: [self.pose[3 * i], self.pose[3 * i + 1], self.pose[3 * i + 2]],
            rays: cut(&self.rays, RAYS * 3, i),
            seen: std::mem::take(&mut seen[i]),
            sounds: std::mem::take(&mut sounds[i]),
            holding: cut(&self.holding, ITEMS, i),
            seen_width: self.seen_width - 1,  // a request's rows carry no row number
            observed: self.observed.get(i).copied().unwrap_or(-1),
            observed_weight: self.observed_weight.get(i).copied().unwrap_or(0.0),
            taught_say: self.taught.get(i).map_or(Vec::new(), |t| t.say.clone()),
            taught_strength: self.taught.get(i).map_or(0.0, |t| t.strength),
            taught_lesson: self.taught.get(i).is_none_or(|t| t.lesson),
            taught_hear: self.taught.get(i).map_or(-1, |t| t.hear),
            taught_listen: self.taught.get(i).map_or(0.0, |t| t.listen),
        }).collect()
    }

    /// The fields as `World.sense` gives them, each with its shape, under ``prefix``.
    pub fn write(&self, out: &mut Named, prefix: &str) {
        let n = self.slots.len();
        let f = |out: &mut Named, k: &str, shape: &[usize], v: &[f64]| out.put(&format!("{prefix}{k}"), Array::from_f64(shape, v));
        out.put(&format!("{prefix}slots"), Array::from_i64(&[n], &self.slots));
        out.put(&format!("{prefix}uids"), Array::from_i64(&[n], &self.uids));
        f(out, "near", &[n, RAYS], &self.near);
        f(out, "colour", &[n, RAYS * 3], &self.colour);
        f(out, "ears", &[n, 2 * BANDS], &self.ears);
        f(out, "heard", &[n, HEARD], &self.heard);
        f(out, "body", &[n, BODY], &self.body);
        f(out, "reward", &[n], &self.reward);
        f(out, "pose", &[n, 3], &self.pose);
        f(out, "rays", &[n, RAYS, 3], &self.rays);
        f(out, "seen", &[self.seen.len() / self.seen_width, self.seen_width], &self.seen);
        f(out, "sounds", &[self.sounds.len() / 3, 3], &self.sounds);
        out.put(&format!("{prefix}hits"), Array::from_i64(&[n, RAYS], &self.hits));
        f(out, "holding", &[n, ITEMS], &self.holding);
        out.put(&format!("{prefix}observed"), Array::from_i64(&[self.observed.len()], &self.observed));
        f(out, "observed_weight", &[self.observed_weight.len()], &self.observed_weight);
    }
}

/// Requests as a herd's batch reads them (`wild.core.batch_of`, `crate::herd::requests`):
/// ``uid``, and each field one run of all the animals' values with where each begins.
pub fn batch(requests: &[Request], out: &mut Named, prefix: &str) {
    let n = requests.len();
    out.put(&format!("{prefix}uid"), Array::from_i64(&[n], &requests.iter().map(|r| r.uid).collect::<Vec<_>>()));
    for field in crate::herd::FIELDS {
        let mut data = Vec::new();
        let mut at = vec![0i64];
        for r in requests {
            match field {
                "near" => data.extend_from_slice(&r.near),
                "colour" => data.extend_from_slice(&r.colour),
                "ears" => data.extend_from_slice(&r.ears),
                "heard" => data.extend_from_slice(&r.heard),
                "body" => data.extend_from_slice(&r.body),
                "pose" => data.extend_from_slice(&r.pose),
                "rays" => data.extend_from_slice(&r.rays),
                "seen" => data.extend_from_slice(&r.seen),
                "sounds" => data.extend_from_slice(&r.sounds),
                "holding" => data.extend_from_slice(&r.holding),
                "reward" => data.push(r.reward),
                _ => {}
            }
            at.push(data.len() as i64);
        }
        out.put(&format!("{prefix}{field}"), Array::from_f64(&[data.len()], &data));
        out.put(&format!("{prefix}{field}.at"), Array::from_i64(&[n + 1], &at));
    }
    let more = |f: fn(&Request) -> f64| requests.iter().map(f).collect::<Vec<f64>>();
    out.put(&format!("{prefix}seen_width"), Array::from_f64(&[n], &more(|r| r.seen_width as f64)));
    out.put(&format!("{prefix}observed"), Array::from_f64(&[n], &more(|r| r.observed as f64)));
    out.put(&format!("{prefix}observed_weight"), Array::from_f64(&[n], &more(|r| r.observed_weight)));
    if requests.iter().any(|r| r.taught()) {  // a word and its lessons (crate::herd::TAUGHT)
        out.put(&format!("{prefix}taught_strength"), Array::from_f64(&[n], &more(|r| r.taught_strength)));
        out.put(&format!("{prefix}taught_lesson"), Array::from_f64(&[n], &more(|r| if r.taught_lesson { 1.0 } else { 0.0 })));
        out.put(&format!("{prefix}taught_hear"), Array::from_f64(&[n], &more(|r| r.taught_hear as f64)));
        out.put(&format!("{prefix}taught_listen"), Array::from_f64(&[n], &more(|r| r.taught_listen)));
        let mut data = Vec::new();
        let mut at = vec![0i64];
        for r in requests {
            data.extend(r.taught_say.iter().map(|&v| v as f64));
            at.push(data.len() as i64);
        }
        out.put(&format!("{prefix}taught_say"), Array::from_f64(&[data.len()], &data));
        out.put(&format!("{prefix}taught_say.at"), Array::from_i64(&[n + 1], &at));
    }
}

/// The sense pass on named arrays: the world, ``slots`` (the slots due; every living one where
/// left out) and ``take`` (1 where left out). Gives what the
/// pass sensed (``sense/<field>``), the requests' rows as a herd's batch (``rows/...``) and the
/// world after it (it takes the calls heard and what the bodies felt). With ``repeat`` the pass
/// runs that many times more on the world as it was given, and ``time/sense``, ``time/rows``
/// give the mean nanoseconds of the pass and of its rows, ``time/sense_kept`` of the pass with
/// the eyes kept (as a world keeps them between its births).
pub fn call_sense(input: &Named) -> Result<Named, Error> {
    let mut world = World::read(input, "")?;
    let slots = if input.has("slots") { Some(input.i64s("slots")?) } else { None };
    let take = !input.has("take") || int(input, "take")? != 0;
    let repeat = if input.has("repeat") { int(input, "repeat")?.max(0) as usize } else { 0 };
    let mut out = Named::new();
    if repeat > 0 {
        timed(&world, slots.as_deref(), take, repeat, &mut out)?;
    }
    let sensed = world.sense(slots.as_deref(), take)?;
    sensed.write(&mut out, "sense/");
    for (name, column) in [("watching_of", WATCHED_OF), ("copied_of", WATCHED_COPIED)] {
        if world.columns.contains_key(column) {
            out.put(&format!("watch/{name}"), world.columns[column].write());
        }
    }
    batch(&sensed.rows(), &mut out, "rows/");
    world.write(&mut out, "");
    Ok(out)
}

#[cfg(not(target_arch = "wasm32"))]
fn timed(world: &World, slots: Option<&[i64]>, take: bool, repeat: usize, out: &mut Named) -> Result<(), Error> {
    let (mut sense, mut kept, mut rows) = (0u128, 0u128, 0u128);
    let eyes = world.eyes();
    for _ in 0..repeat {
        let mut w = world.clone();
        let begin = std::time::Instant::now();
        let s = w.sense(slots, take)?;
        let mid = std::time::Instant::now();
        let r = s.rows();
        let end = std::time::Instant::now();
        std::hint::black_box(&r);
        sense += (mid - begin).as_nanos();
        rows += (end - mid).as_nanos();
        let mut w = world.clone();
        let begin = std::time::Instant::now();
        std::hint::black_box(w.sense_by(slots, take, &eyes)?);
        kept += begin.elapsed().as_nanos();
    }
    out.put("time/sense", Array::scalar_f64(sense as f64 / repeat as f64));
    out.put("time/sense_kept", Array::scalar_f64(kept as f64 / repeat as f64));
    out.put("time/rows", Array::scalar_f64(rows as f64 / repeat as f64));
    Ok(())
}

#[cfg(target_arch = "wasm32")]
fn timed(_: &World, _: Option<&[i64]>, _: bool, _: usize, _: &mut Named) -> Result<(), Error> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use cadence_core::rng::Pcg64;

    /// A scene for the rays: observers, their rays and the targets, drawn; ties forced by
    /// targets laid twice, rays aimed at a centre, observers inside a disc, rays no eye has.
    #[allow(clippy::type_complexity)]
    fn scene(g: &mut Pcg64) -> (Vec<f64>, Vec<f64>, Vec<f64>, Vec<f64>, Vec<f64>, Vec<bool>, Vec<f64>, Vec<f64>, Vec<f64>,
                                Vec<f64>, Vec<f64>, Vec<i64>, f64, f64) {
        let (w, h) = (10.0 + 40.0 * g.random(), 10.0 + 40.0 * g.random());
        let big = g.random() < 0.3;
        let n = 1 + g.integers(0, if big { 160 } else { 40 }) as usize;
        let m = g.integers(0, if big { 700 } else { 300 }) as usize;
        let (mut tx, mut ty, mut tr, mut far) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for k in 0..m {
            if k > 0 && g.random() < 0.1 {
                let c = g.integers(0, k as i64) as usize; // the same disc again: a tie for every ray
                let (x, y, r, f) = (tx[c], ty[c], tr[c], far[c]);
                tx.push(x);
                ty.push(y);
                tr.push(r);
                far.push(f);
                continue;
            }
            tx.push(w * g.random());
            ty.push(h * g.random());
            tr.push(if g.random() < 0.1 { 0.5 + 2.5 * g.random() } else { 0.1 + 0.5 * g.random() });
            far.push(if g.random() < 0.5 { f64::INFINITY } else { 20.0 * g.random() });
        }
        let (mut ox, mut oy, mut own) = (Vec::new(), Vec::new(), Vec::new());
        for _ in 0..n {
            if m > 0 && g.random() < 0.3 {
                let c = g.integers(0, m as i64) as usize; // an observer standing on a target
                ox.push(tx[c] + 0.5 * tr[c] * (g.random() - 0.5));
                oy.push(ty[c] + 0.5 * tr[c] * (g.random() - 0.5));
                own.push(if g.random() < 0.5 { c as i64 } else { g.integers(-(m as i64), m as i64) });
            } else {
                ox.push(w * g.random());
                oy.push(h * g.random());
                own.push(if m > 0 { g.integers(0, m as i64) } else { 0 });
            }
        }
        let total = n * RAYS;
        let (mut dx, mut dy, mut reach, mut used, mut partner) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for a in 0..total {
            let i = a / RAYS;
            let angle = if m > 0 && g.random() < 0.2 {
                let c = g.integers(0, m as i64) as usize; // straight at a centre
                np::atan2(ty[c] - oy[i], tx[c] - ox[i])
            } else {
                2.0 * std::f64::consts::PI * g.random() - std::f64::consts::PI
            };
            dx.push(np::cos(angle));
            dy.push(np::sin(angle));
            let has = g.random() < 0.9;
            used.push(has);
            reach.push(if has { 16.0 * g.random() } else { 0.0 });
            partner.push(if g.random() < 0.5 { 0.0 } else { 16.0 * g.random() });
        }
        (ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, w, h)
    }

    #[test]
    fn the_cast_by_bins_is_the_cast_in_order() {
        let mut g = Pcg64::from_entropy(&[8, 3]);
        let (mut rays, mut met) = (0usize, 0usize);
        let scenes: usize = std::env::var("WILD_CAST_SCENES").ok().and_then(|v| v.parse().ok()).unwrap_or(3000);
        for _ in 0..scenes {
            let (ox, oy, dx, dy, reach, used, partner, tx, ty, tr, far, own, w, h) = scene(&mut g);
            let a = cast(&ox, &oy, &dx, &dy, &reach, &used, &partner, &tx, &ty, &tr, &far, &own, w, h);
            let b = cast_in_order(&ox, &oy, &dx, &dy, &reach, &used, &partner, &tx, &ty, &tr, &far, &own, w, h);
            assert_eq!(a.hits, b.hits);
            assert_eq!(a.thing, b.thing);
            for k in 0..a.hits.len() {
                assert_eq!(a.dist[k].to_bits(), b.dist[k].to_bits());
                assert_eq!(a.judged[k].to_bits(), b.judged[k].to_bits());
                assert_eq!(a.near[k].to_bits(), b.near[k].to_bits());
                if a.thing[k] {
                    assert_eq!(a.target[k], b.target[k]);
                    met += 1;
                }
            }
            rays += a.hits.len();
        }
        assert!(met > rays / 20, "{met} of {rays} rays met a target");
    }
}
