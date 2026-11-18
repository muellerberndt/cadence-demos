//! The step's first phase (`World._phase_move`): every living body moves at its top speed for
//! its action (legs, size, grass, sickness, a young one's pace, hunger, armour, load, mating,
//! guard, a pit), turns by its held turn, is kept inside the ground's edge, pushes the medium
//! stones it is strong enough for (`_push`, `_on_plateau`, `_fall`, `knock`), is pushed out of
//! the rocks and stones in two rounds or stays where it stood (the stuck rule), may be taken by
//! an open pit (`_pits`), and is pushed apart from the bodies it overlaps (`_bodies`: the stable
//! sweep `_near_pairs`, thirty rounds at once, pairs one at a time, the revert by
//! `_overlapping`); a held thing follows its holder. No draw.
//!
//! The arithmetic is the Python's, in its order: each NumPy expression is written out element
//! by element, `np.add.at` as its sequential sums, `np.argmax` as its first largest entry.
//! A negated comparison is the Python's `not a > b` (or a mask's `~`), true where a value is NaN.
//! What the Python measures and then drops is left unmeasured where the answer is sure without
//! it: a pair or a block farther apart along x or y than the two radii (`apart`), a block
//! outside the cells around a body (`Blocks`); the sweep's sort starts from its last order and
//! keeps no pair apart along y (`Sweep`). None changes a bit.
#![allow(clippy::neg_cmp_op_on_partial_ord)]

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::json;

use super::consts::{GUARD, ITEMS, ITEM_RADIUS, ITEM_WEIGHT, LEFT, PEBBLE, RIGHT, RUN, SIGN_RADIUS, STONE, WALK};
use super::genes::at;
use super::shared::{round_to, wrap};
use super::step::Scratch;
use super::World;

/// The rules the phase reads.
#[derive(Clone, Copy)]
struct Bounds {
    width: f64,
    height: f64,
}

/// `World._phase_move`: the moment's scratch made, the bodies moved.
pub fn phase(w: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let r = &w.rules;
    let (dt, tick) = (r.dt, w.tick);
    let (speed_rule, care_speed, weak, weakest, turn_rule) = (r.speed, r.care_speed, r.weak, r.weakest, r.turn);
    let bounds = Bounds { width: r.width, height: r.height };
    let slots = w.living();
    let n = slots.len();
    let action = w.i("action");
    let actions: Vec<i64> = slots.iter().map(|&s| action[s]).collect();
    let size: Vec<f64> = slots.iter().map(|&s| w.gene(s, at::SIZE)).collect();
    let legs: Vec<f64> = slots.iter().map(|&s| w.gene(s, at::LEGS)).collect();
    let agility: Vec<f64> = slots.iter().map(|&s| w.gene(s, at::AGILITY)).collect();
    let armour: Vec<f64> = slots.iter().map(|&s| w.gene(s, at::ARMOUR)).collect();
    let radius: Vec<f64> = size.iter().map(|&z| 0.3 * z).collect();
    let held: Vec<i64> = slots.iter().map(|&s| w.i("holding")[s]).collect();
    let weight: Vec<f64> = {
        let kind = w.i("item_kind");
        held.iter()
            .map(|&h| if h >= 0 && !kind.is_empty() { ITEM_WEIGHT[kind[h.max(0) as usize] as usize] } else { 0.0 })
            .collect()
    };
    let young: Vec<bool> = slots.iter().map(|&s| w.young(s)).collect();
    let (x_now, y_now) = (w.f("x"), w.f("y"));
    let (sick_until, held_until, mate) = (w.i("sick_until"), w.i("held_until"), w.i("mate"));
    let (energy, hold, heading_now) = (w.f("energy"), w.i("hold"), w.f("heading"));
    let x0: Vec<f64> = slots.iter().map(|&s| x_now[s]).collect();  // where each stood at the start
    let y0: Vec<f64> = slots.iter().map(|&s| y_now[s]).collect();
    let mut strength = Vec::with_capacity(n);
    let mut heading = Vec::with_capacity(n);
    let mut x = Vec::with_capacity(n);
    let mut y = Vec::with_capacity(n);
    for (i, &s) in slots.iter().enumerate() {
        let a = actions[i];
        let grass = w.in_grass(x_now[s], y_now[s]);
        let mut top = speed_rule * legs[i] / np::sqrt(size[i]);
        top *= if grass { 1.0 / (1.0 + 0.6 * np::maximum(size[i] - 0.5, 0.0)) } else { 1.0 };
        top *= if sick_until[s] > tick { 0.5 } else { 1.0 };
        if young[i] {
            top *= care_speed;
        }
        // hunger: below ``weak`` of its store a body grows slower and its bite weaker, smoothly
        let level = np::clip(energy[s] / (weak * w.store(s)), 0.0, 1.0);
        let strong = weakest + (1.0 - weakest) * level;
        top = top * strong / (1.0 + 0.5 * armour[i]);
        top /= 1.0 + weight[i] / (2.0 * size[i] * strong);  // a load slows
        if mate[s] >= 0 {
            top = 0.0;  // mating: held together
        }
        if a == GUARD {
            top /= 3.0;  // on guard: armoured and slow
        }
        if held_until[s] > tick {
            top = 0.0;  // held in a pit
        }
        let pace = match a {
            WALK => 0.5,
            RUN => 1.0,
            LEFT | RIGHT => 0.25,
            GUARD => 0.5,
            _ => 0.0,
        };
        let speed = top * pace;
        // a held turn is spread over the moments it holds for
        let side = (a == LEFT) as i64 as f64 - (a == RIGHT) as i64 as f64;
        let mut turn = turn_rule * agility[i] * side / hold[s] as f64;
        if mate[s] >= 0 {
            turn = 0.0;
        }
        let h = wrap(heading_now[s] + turn);
        x.push(x_now[s] + speed * dt * np::cos(h));
        y.push(y_now[s] + speed * dt * np::sin(h));
        heading.push(h);
        strength.push(strong);
    }
    let mut bump = vec![0.0f64; n];
    // the wall, then the rocks: a body that would overlap one is pushed back out, and one that
    // fits no gap stays where it was
    for i in 0..n {
        let cx = np::clip(x[i], radius[i], bounds.width - radius[i]);
        let cy = np::clip(y[i], radius[i], bounds.height - radius[i]);
        if cx != x[i] || cy != y[i] {
            bump[i] = 1.0;
        }
        x[i] = cx;
        y[i] = cy;
    }
    let force: Vec<f64> = (0..n).map(|i| size[i] * strength[i]).collect();
    push(w, &slots, &x, &y, &radius, &force, &heading);
    let (bx, by, br) = w.blocks();
    let blocks = Blocks::new(bx, by, br, if n > 0 { np::max(&radius) } else { 0.0 });
    let (bx, by) = (&blocks.x, &blocks.y);
    if !blocks.x.is_empty() {
        for i in 0..n {
            // each body alone: a round moves only its own place
            for _ in 0..2 {
                let Some((worst, deep, d)) = blocks.deepest(x[i], y[i], radius[i]) else { break };
                if !(deep > 0.0) {
                    break;
                }
                let (ax, ay) = (x[i] - bx[worst], y[i] - by[worst]);
                let dd = np::maximum(d, 1e-9);
                x[i] += ax / dd * deep;
                y[i] += ay / dd * deep;
                bump[i] = 1.0;
            }
        }
        for i in 0..n {
            if blocks.inside(x[i], y[i], radius[i], 1e-6) {
                x[i] = x0[i];
                y[i] = y0[i];
            }
            x[i] = np::clip(x[i], radius[i], bounds.width - radius[i]);
            y[i] = np::clip(y[i], radius[i], bounds.height - radius[i]);
        }
    }
    pits(w, &slots, &mut x, &mut y, &size);
    bodies(w, &slots, &mut x, &mut y, &radius, &size, &mut bump, &x0, &y0, &blocks, bounds);
    let moved: Vec<f64> = (0..n).map(|i| np::hypot(x[i] - x0[i], y[i] - y0[i]) / dt).collect();
    for (name, v) in [("x", &x), ("y", &y), ("heading", &heading), ("speed", &moved)] {
        let column = w.f_mut(name);
        for (i, &s) in slots.iter().enumerate() {
            column[s] = v[i];
        }
    }
    let column = w.f_mut("bump");
    for (i, &s) in slots.iter().enumerate() {
        column[s] = np::maximum(column[s], bump[i]);
    }
    for (name, v) in [("item_x", &x), ("item_y", &y)] {
        let column = w.f_mut(name);
        for i in 0..n {
            if held[i] >= 0 {  // a held thing goes with its holder
                column[held[i] as usize] = v[i];
            }
        }
    }
    *m = Some(Scratch {
        slots: slots.iter().map(|&s| s as i64).collect(),
        actions,
        n: n as i64,
        size,
        legs,
        agility,
        radius,
        strength,
        weight,
        held,
        young,
        x,
        y,
        heading,
        moved,
        gained: vec![0.0; n],
        pain: vec![0.0; n],
    });
    Ok(())
}

/// Two things farther apart along x or along y than ``reach`` (their two radii) and a margin
/// beyond any rounding: every overlap the phase tests (``r - hypot > eps``, ``eps`` not below
/// zero) is false for them, for ``hypot`` is never below its longer leg, so their ``hypot`` is
/// not taken. Never where a leg or ``reach`` is not finite (NaN and the infinities go the
/// Python's way).
#[inline]
fn apart(dx: f64, dy: f64, reach: f64) -> bool {
    let reach = reach + 0.01;
    (dx.abs() > reach || dy.abs() > reach) && dx.is_finite() && dy.is_finite()
}

/// The blocks (`_blocks()`: the rocks, then each stone on the ground) and a coarse grid of
/// them, so a body measures only the blocks near it. A block outside the 3 by 3 cells around a
/// body is `apart` from it (a cell is wider than the widest block's radius and the widest
/// body's, with room for rounding), so leaving it out changes no answer: `deepest` and `inside`
/// give what a pass over every block gives (`deepest` breaks ties by index as `argmax` does).
/// Where a place, a radius or the grid is not finite, every block is measured.
struct Blocks {
    x: Vec<f64>,
    y: Vec<f64>,
    r: Vec<f64>,
    x0: f64,
    y0: f64,
    cell: f64,
    cols: i64,
    rows: i64,
    body: f64,
    start: Vec<usize>,  // each cell's blocks: items[start[c]..start[c + 1]], in index order
    items: Vec<usize>,
}

impl Blocks {
    fn new(x: Vec<f64>, y: Vec<f64>, r: Vec<f64>, body: f64) -> Blocks {
        let mut b = Blocks { x, y, r, x0: 0.0, y0: 0.0, cell: 0.0, cols: 0, rows: 0, body, start: Vec::new(), items: Vec::new() };
        if b.x.is_empty() {
            return b;
        }
        let widest = b.r.iter().fold(f64::NEG_INFINITY, |m, &v| if v > m { v } else { m });
        let cell = 1.01 * (widest + body + 0.01) + 1e-6;
        let fold = |v: &[f64], low: bool| v.iter().fold(if low { f64::INFINITY } else { f64::NEG_INFINITY },
                                                      |m, &a| if (a < m) == low { a } else { m });
        let (x0, x1, y0, y1) = (fold(&b.x, true), fold(&b.x, false), fold(&b.y, true), fold(&b.y, false));
        if !(cell.is_finite() && cell > 0.0 && x0.is_finite() && x1.is_finite() && y0.is_finite() && y1.is_finite()) {
            return b;  // no grid: every block measured
        }
        let cols = ((x1 - x0) / cell).floor() as i64 + 1;
        let rows = ((y1 - y0) / cell).floor() as i64 + 1;
        if cols * rows > 1 << 16 {
            return b;
        }
        let at = |k: usize| (((b.x[k] - x0) / cell).floor() as i64 * rows + ((b.y[k] - y0) / cell).floor() as i64) as usize;
        let mut count = vec![0usize; (cols * rows) as usize + 1];
        for k in 0..b.x.len() {
            count[at(k) + 1] += 1;
        }
        for c in 1..count.len() {
            count[c] += count[c - 1];
        }
        let mut fill = count.clone();
        let mut items = vec![0usize; b.x.len()];
        for k in 0..b.x.len() {
            let c = at(k);
            items[fill[c]] = k;
            fill[c] += 1;
        }
        b.x0 = x0;
        b.y0 = y0;
        b.cell = cell;
        b.cols = cols;
        b.rows = rows;
        b.start = count;
        b.items = items;
        b
    }

    /// Each block that may be near a body at a place (every block where the grid cannot say),
    /// until ``f`` says stop.
    #[inline]
    fn each(&self, x: f64, y: f64, radius: f64, mut f: impl FnMut(usize) -> bool) {
        if self.cols == 0 || !(x.is_finite() && y.is_finite() && radius.is_finite() && radius <= self.body) {
            for k in 0..self.x.len() {
                if f(k) {
                    return;
                }
            }
            return;
        }
        let cx = ((x - self.x0) / self.cell).floor() as i64;
        let cy = ((y - self.y0) / self.cell).floor() as i64;
        for i in (cx - 1).max(0)..=(cx + 1).min(self.cols - 1) {
            for j in (cy - 1).max(0)..=(cy + 1).min(self.rows - 1) {
                let c = (i * self.rows + j) as usize;
                for &k in &self.items[self.start[c]..self.start[c + 1]] {
                    if f(k) {
                        return;
                    }
                }
            }
        }
    }

    /// The block a body at a place overlaps most, as `(r + radius - hypot).argmax()` finds it
    /// (the first largest, or the first NaN), with that overlap and the distance: where the
    /// overlap is above zero or NaN, the only cases a caller acts on; else None. A block
    /// `apart` overlaps below zero and is not measured.
    #[inline]
    fn deepest(&self, x: f64, y: f64, radius: f64) -> Option<(usize, f64, f64)> {
        let mut best: Option<(usize, f64, f64)> = None;
        let mut nan: Option<(usize, f64, f64)> = None;
        self.each(x, y, radius, |k| {
            let (ax, ay) = (x - self.x[k], y - self.y[k]);
            if apart(ax, ay, self.r[k] + radius) {
                return false;
            }
            let d = np::hypot(ax, ay);
            let over = self.r[k] + radius - d;
            if over.is_nan() {
                if nan.is_none_or(|(j, _, _)| k < j) {
                    nan = Some((k, over, d));
                }
            } else if best.is_none_or(|(j, top, _)| over > top || (over == top && k < j)) {
                best = Some((k, over, d));
            }
            false
        });
        nan.or(best.filter(|&(_, over, _)| over > 0.0))
    }

    /// Whether a body at a place overlaps a block by more than ``eps`` (`(r + radius - hypot >
    /// eps).any()`).
    #[inline]
    fn inside(&self, x: f64, y: f64, radius: f64, eps: f64) -> bool {
        let mut found = false;
        self.each(x, y, radius, |k| {
            let (ax, ay) = (x - self.x[k], y - self.y[k]);
            found = !apart(ax, ay, self.r[k] + radius) && self.r[k] + radius - np::hypot(ax, ay) > eps;
            found
        });
        found
    }
}

/// `_on_plateau(x, y)`: the plateau a place lies on, or -1.
fn on_plateau(w: &World, x: f64, y: f64) -> i64 {
    let (px, py, pr) = (w.f("plateau_x"), w.f("plateau_y"), w.f("plateau_r"));
    if px.is_empty() {
        return -1;
    }
    let d: Vec<f64> = (0..px.len()).map(|k| np::hypot(px[k] - x, py[k] - y) - pr[k]).collect();
    let k = np::argmin(&d);
    if d[k] < 0.0 { k as i64 } else { -1 }
}

/// `_push`: a body strong enough that walks into a medium stone pushes it before it, where the
/// stone has room; a weaker body is stopped by it as by a rock.
fn push(w: &mut World, slots: &[usize], x: &[f64], y: &[f64], radius: &[f64], force: &[f64], heading: &[f64]) {
    let stones: Vec<usize> = {
        let (by, kind) = (w.i("item_by"), w.i("item_kind"));
        (0..kind.len()).filter(|&h| by[h] < 0 && kind[h] == STONE).collect()
    };
    if stones.is_empty() {
        return;
    }
    let (push_at, width, height) = (w.rules.push, w.rules.width, w.rules.height);
    let rad = ITEM_RADIUS[STONE as usize];
    let mut over = vec![0.0f64; stones.len()];
    for i in 0..x.len() {
        if !(force[i] >= push_at) {
            continue;
        }
        {
            let (ix, iy) = (w.f("item_x"), w.f("item_y"));
            for (k, &s) in stones.iter().enumerate() {
                over[k] = rad + radius[i] - np::hypot(ix[s] - x[i], iy[s] - y[i]);
            }
        }
        let k = np::argmax(&over);
        if over[k] <= 0.0 {
            continue;
        }
        let s = stones[k];
        let (sx, sy) = (w.f("item_x")[s], w.f("item_y")[s]);
        let nx = sx + np::cos(heading[i]) * over[k];
        let ny = sy + np::sin(heading[i]) * over[k];
        let touching = {
            let (rx, ry, rr) = (w.f("rock_x"), w.f("rock_y"), w.f("rock_r"));
            (0..rx.len()).filter(|&j| np::hypot(rx[j] - sx, ry[j] - sy) < rr[j] + rad + 0.08).count()
        };
        if touching >= 2 {  // wedged between two rocks: it stays where it is
            continue;
        }
        let was_on = on_plateau(w, sx, sy);
        let now_on = on_plateau(w, nx, ny);
        if now_on >= 0 && was_on < 0 {  // no stone is pushed up onto a plateau
            continue;
        }
        if was_on >= 0 && now_on < 0 {  // over the edge: it falls on what is below
            fall(w, slots[i], s, was_on as usize);
            continue;
        }
        if !(rad < nx && nx < width - rad && rad < ny && ny < height - rad) {
            continue;
        }
        let clear = {
            let (rx, ry, rr) = (w.f("rock_x"), w.f("rock_y"), w.f("rock_r"));
            let (ix, iy, by, kind) = (w.f("item_x"), w.f("item_y"), w.i("item_by"), w.i("item_kind"));
            let clear_rocks = (0..rx.len()).all(|j| np::hypot(rx[j] - nx, ry[j] - ny) >= rr[j] + rad);
            let clear_items = (0..kind.len()).filter(|&o| by[o] < 0 && kind[o] >= PEBBLE && o != s)
                .all(|o| np::hypot(ix[o] - nx, iy[o] - ny) >= ITEM_RADIUS[kind[o] as usize] + rad);
            clear_rocks && clear_items
        };
        if clear {
            w.f_mut("item_x")[s] = nx;
            w.f_mut("item_y")[s] = ny;
            w.knock(nx, ny, SIGN_RADIUS + rad, "pushed");
            w.log.add("pushes", 1);
            let uid = w.i("uid")[slots[i]];
            w.log.event(vec![("what", json!("push")), ("uid", json!(uid)), ("item", json!(s)),
                             ("kind", json!(ITEMS[STONE as usize])), ("x0", json!(sx)), ("y0", json!(sy)),
                             ("x", json!(nx)), ("y", json!(ny))]);
        }
    }
}

/// `_fall`: a medium stone pushed off a plateau's edge falls and lands below, a little beyond
/// the edge; a body it lands on is hurt, and may be killed.
fn fall(w: &mut World, pusher: usize, s: usize, plateau: usize) {
    let (width, height, guard, fall_harm, health) =
        (w.rules.width, w.rules.height, w.rules.guard, w.rules.fall_harm, w.rules.health);
    let (cx, cy, rad) = (w.f("plateau_x")[plateau], w.f("plateau_y")[plateau], w.f("plateau_r")[plateau]);
    let (x0, y0) = (w.f("item_x")[s], w.f("item_y")[s]);
    let a = np::atan2(y0 - cy, x0 - cx);
    let lx = np::clip(cx + (rad + 0.7) * np::cos(a), 0.5, width - 0.5);
    let ly = np::clip(cy + (rad + 0.7) * np::sin(a), 0.5, height - 0.5);
    w.f_mut("item_x")[s] = lx;
    w.f_mut("item_y")[s] = ly;
    w.log.add("falls", 1);
    let uid = w.i("uid")[pusher];
    w.log.event(vec![("what", json!("fall")), ("uid", json!(uid)), ("item", json!(s)),
                     ("kind", json!(ITEMS[STONE as usize])), ("x0", json!(x0)), ("y0", json!(y0)),
                     ("x", json!(lx)), ("y", json!(ly))]);
    let under: Vec<usize> = w.living().into_iter()
        .filter(|&v| np::hypot(w.f("x")[v] - lx, w.f("y")[v] - ly) < 0.4 + w.radius(v))
        .collect();
    for v in under {
        let worn = w.gene(v, at::ARMOUR) + if w.i("action")[v] == GUARD { guard } else { 0.0 };
        let armour = if worn < 0.95 { worn } else { 0.95 };  // Python's min(0.95, worn)
        let harm = fall_harm * (1.0 - armour);
        w.f_mut("life")[v] -= harm;
        w.f_mut("hurt")[v] += harm / if 1e-9 > health { 1e-9 } else { health };
        w.wake(&[v]);
        let (uid, vx, vy) = (w.i("uid")[v], w.f("x")[v], w.f("y")[v]);
        w.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(round_to(harm, 3))),
                         ("by", json!("stone")), ("x", json!(vx)), ("y", json!(vy))]);
    }
}

/// `_pits`: a heavy body that walks into an open pit is held there for a while; the pit is then
/// filled.
fn pits(w: &mut World, slots: &[usize], x: &mut [f64], y: &mut [f64], size: &[f64]) {
    if w.f("pit_x").is_empty() || w.b("pit_full").iter().all(|&f| f) {
        return;
    }
    let (heavy, hold) = (w.rules.pit_heavy, (w.rules.pit_hold / w.rules.dt) as i64);
    let tick = w.tick;
    for i in 0..slots.len() {
        if !(size[i] >= heavy) {
            continue;
        }
        let s = slots[i];
        if w.i("held_until")[s] > tick {
            continue;
        }
        let open = {
            let (px, py, full) = (w.f("pit_x"), w.f("pit_y"), w.b("pit_full"));
            (0..px.len()).find(|&k| !full[k] && np::hypot(px[k] - x[i], py[k] - y[i]) < 0.35)
        };
        if let Some(k) = open {
            w.b_mut("pit_full")[k] = true;
            w.i_mut("held_until")[s] = tick + hold;
            x[i] = w.f("pit_x")[k];
            y[i] = w.f("pit_y")[k];
            w.log.add("trapped", 1);
            let uid = w.i("uid")[s];
            w.log.event(vec![("what", json!("trapped")), ("uid", json!(uid)), ("x", json!(x[i])), ("y", json!(y[i]))]);
        }
    }
}

/// NumPy's order of floats in a sort: a NaN above every number.
#[inline]
fn less(a: f64, b: f64) -> bool {
    a < b || (b.is_nan() && !a.is_nan())
}

/// `_near_pairs(x, reach)`, the sweep: every two bodies whose x lie within ``reach``, by one
/// stable sort along x (`np.argsort(x, kind="stable")`: by value, equal values by index) and a
/// sweep (`np.searchsorted(xs, xs + reach, side="right")` of a sorted run is the count of those
/// not above its key), in the sweep's order. The sort starts from the order the last call left
/// (the bodies move little between calls), so it is a few steps of an insertion sort; a stable
/// sort's result is one, whatever the start.
struct Sweep {
    order: Vec<usize>,
    xs: Vec<f64>,
    ia: Vec<usize>,
    ib: Vec<usize>,
}

impl Sweep {
    fn new(x: &[f64]) -> Sweep {
        Sweep { order: np::argsort_stable(x), xs: Vec::with_capacity(x.len()), ia: Vec::new(), ib: Vec::new() }
    }

    /// The pairs, in the sweep's order, of those not `apart` along y for the widest two bodies
    /// (``reach``): every test that reads the sweep tests `apart` by its own two radii, which
    /// ``reach`` holds, so a pair left out is one each test passes over.
    fn pairs(&mut self, x: &[f64], y: &[f64], reach: f64) {
        let o = &mut self.order;
        for i in 1..o.len() {
            let cur = o[i];
            let mut j = i;
            while j > 0 && {
                let prev = o[j - 1];
                less(x[cur], x[prev]) || (!less(x[prev], x[cur]) && cur < prev)
            } {
                o[j] = o[j - 1];
                j -= 1;
            }
            o[j] = cur;
        }
        self.xs.clear();
        self.xs.extend(o.iter().map(|&k| x[k]));
        self.ia.clear();
        self.ib.clear();
        let n = o.len();
        for i in 0..n {
            let key = self.xs[i] + reach;
            let mut j = i + 1;
            while j < n && !less(key, self.xs[j]) {
                let (a, b) = (o[i], o[j]);
                if !apart(0.0, y[b] - y[a], reach) {
                    self.ia.push(a);
                    self.ib.push(b);
                }
                j += 1;
            }
        }
    }
}

/// `_overlapping`: each body that overlaps another, or a block (none where ``blocks`` is
/// empty), into ``bad``.
fn overlapping(x: &[f64], y: &[f64], radius: &[f64], reach: f64, blocks: Option<&Blocks>,
               sweep: &mut Sweep, bad: &mut Vec<bool>) {
    bad.clear();
    bad.resize(x.len(), false);
    sweep.pairs(x, y, reach);
    for k in 0..sweep.ia.len() {
        let (a, b) = (sweep.ia[k], sweep.ib[k]);
        let (dx, dy) = (x[b] - x[a], y[b] - y[a]);
        if !apart(dx, dy, radius[a] + radius[b]) && radius[a] + radius[b] - np::hypot(dx, dy) > 1e-9 {
            bad[a] = true;
            bad[b] = true;
        }
    }
    if let Some(blocks) = blocks.filter(|b| !b.x.is_empty()) {
        for i in 0..x.len() {
            bad[i] |= blocks.inside(x[i], y[i], radius[i], 1e-6);
        }
    }
}

/// A pair that touches in a round: its bodies, its legs, distance and overlap.
#[derive(Clone, Copy)]
struct Touch {
    a: usize,
    b: usize,
    dx: f64,
    dy: f64,
    d: f64,
    over: f64,
}

/// `_bodies`: no two bodies overlap. Up to thirty rounds over the pairs one sweep finds, all at
/// once, each round then pushing the bodies it moved out of the blocks and inside the edge; then
/// up to twenty passes a pair at a time in the sweep's order; then a body left overlapping goes
/// back to where it stood at the moment's start, until none that moved does. Each shove of a
/// body moved more than a centimetre by one that came at it is an event.
#[allow(clippy::too_many_arguments)]
fn bodies(w: &mut World, slots: &[usize], x: &mut [f64], y: &mut [f64], radius: &[f64], size: &[f64],
          bump: &mut [f64], x0: &[f64], y0: &[f64], blocks: &Blocks, bounds: Bounds) {
    let n = slots.len();
    if n < 2 {
        return;
    }
    let (bx, by) = (&blocks.x, &blocks.y);
    let (before_x, before_y) = (x.to_vec(), y.to_vec());  // where each went by itself
    let mass = size;
    let mut pinned = vec![false; n];  // held by a rock or the edge: it gives no more
    let reach = 2.0 * np::max(radius);
    let mut shover = vec![-1i64; n];  // for each body, the one that came at it
    let mut sweep = Sweep::new(x);
    let mut hit: Vec<Touch> = Vec::new();
    let (mut ux, mut uy, mut share_a, mut share_b) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut mx, mut my) = (vec![0.0f64; n], vec![0.0f64; n]);
    for round in 0..30 {
        sweep.pairs(x, y, reach);
        if sweep.ia.is_empty() {
            break;
        }
        hit.clear();
        for k in 0..sweep.ia.len() {
            let (a, b) = (sweep.ia[k], sweep.ib[k]);
            let (dx, dy) = (x[b] - x[a], y[b] - y[a]);
            if apart(dx, dy, radius[a] + radius[b]) {
                continue;  // its overlap is below zero: no hit
            }
            let d = np::hypot(dx, dy);
            let over = radius[a] + radius[b] - d;
            if over > 1e-9 {
                hit.push(Touch { a, b, dx, dy, d, over });
            }
        }
        if hit.is_empty() {
            break;
        }
        ux.clear();
        uy.clear();
        share_a.clear();
        share_b.clear();
        for t in &hit {
            let same = t.d < 1e-9;  // one on top of the other: apart along x
            ux.push(if same { 1.0 } else { t.dx / t.d });
            uy.push(if same { 0.0 } else { t.dy / t.d });
            let ma = if pinned[t.a] { 1e9 } else { mass[t.a] };
            let mb = if pinned[t.b] { 1e9 } else { mass[t.b] };
            if pinned[t.a] && pinned[t.b] {
                share_a.push(0.5);
                share_b.push(0.5);
            } else {
                share_a.push(mb / (ma + mb));
                share_b.push(ma / (ma + mb));
            }
        }
        if round == 0 {  // who came at whom: the one whose own motion runs more into the other
            let mut came_a = Vec::with_capacity(hit.len());
            let mut came_b = Vec::with_capacity(hit.len());
            for (q, t) in hit.iter().enumerate() {
                let (a, b) = (t.a, t.b);
                came_a.push((before_x[a] - x0[a]) * ux[q] + (before_y[a] - y0[a]) * uy[q]);
                came_b.push(-((before_x[b] - x0[b]) * ux[q] + (before_y[b] - y0[b]) * uy[q]));
            }
            let minus: Vec<f64> = hit.iter().map(|t| -t.over).collect();
            for q in np::argsort_stable(&minus) {
                let (a, b) = (hit[q].a, hit[q].b);
                if came_a[q] > came_b[q] && came_a[q] > 1e-3 && shover[b] < 0 {
                    shover[b] = a as i64;
                } else if came_b[q] > came_a[q] && came_b[q] > 1e-3 && shover[a] < 0 {
                    shover[a] = b as i64;
                }
            }
        }
        mx.iter_mut().for_each(|v| *v = 0.0);
        my.iter_mut().for_each(|v| *v = 0.0);
        // np.add.at: the a sides in order, then the b sides
        for (q, t) in hit.iter().enumerate() {
            mx[t.a] += -ux[q] * t.over * share_a[q];
            my[t.a] += -uy[q] * t.over * share_a[q];
        }
        for (q, t) in hit.iter().enumerate() {
            mx[t.b] += ux[q] * t.over * share_b[q];
            my[t.b] += uy[q] * t.over * share_b[q];
        }
        for t in &hit {
            bump[t.a] = 1.0;
            bump[t.b] = 1.0;
        }
        for i in 0..n {
            let moved = mx[i] != 0.0 || my[i] != 0.0;
            x[i] += mx[i];
            y[i] += my[i];
            // out of the rocks and stones, and inside the ground's edge, as a body walking is
            if moved && !bx.is_empty() {
                if let Some((worst, deep, d)) = blocks.deepest(x[i], y[i], radius[i]) {
                    if deep > 0.0 {
                        let (ax, ay) = (x[i] - bx[worst], y[i] - by[worst]);
                        let gap = np::maximum(d, 1e-9);
                        x[i] += ax / gap * deep;
                        y[i] += ay / gap * deep;
                        pinned[i] = true;
                    }
                }
            }
        }
        for i in 0..n {
            let cx = np::clip(x[i], radius[i], bounds.width - radius[i]);
            let cy = np::clip(y[i], radius[i], bounds.height - radius[i]);
            pinned[i] |= cx != x[i] || cy != y[i];
            x[i] = cx;
            y[i] = cy;
        }
    }
    // a pair at a time where the rounds left some (a crowd that rings): each pair pushed apart
    // in the order of the sweep, each body out of the rocks after its push
    let mut left = Vec::new();
    for _ in 0..20 {
        sweep.pairs(x, y, reach);
        if sweep.ia.is_empty() {
            break;
        }
        left.clear();
        for k in 0..sweep.ia.len() {
            let (a, b) = (sweep.ia[k], sweep.ib[k]);
            let (dx, dy) = (x[b] - x[a], y[b] - y[a]);
            if !apart(dx, dy, radius[a] + radius[b]) && radius[a] + radius[b] - np::hypot(dx, dy) > 1e-9 {
                left.push((a, b));
            }
        }
        if left.is_empty() {
            break;
        }
        for &(a, b) in &left {
            let (ddx, ddy) = (x[b] - x[a], y[b] - y[a]);
            let d = np::hypot(ddx, ddy);
            let o = radius[a] + radius[b] - d;
            if o <= 1e-9 {
                continue;
            }
            let (ux, uy) = if d > 1e-9 { (ddx / d, ddy / d) } else { (1.0, 0.0) };
            let ma = if pinned[a] { 1e9 } else { mass[a] };
            let mb = if pinned[b] { 1e9 } else { mass[b] };
            let (sa, sb) = if pinned[a] && pinned[b] { (0.5, 0.5) } else { (mb / (ma + mb), ma / (ma + mb)) };
            x[a] -= ux * o * sa;
            y[a] -= uy * o * sa;
            x[b] += ux * o * sb;
            y[b] += uy * o * sb;
            for c in [a, b] {
                if !bx.is_empty() {
                    if let Some((k, deep, d)) = blocks.deepest(x[c], y[c], radius[c]) {
                        if deep > 0.0 {
                            let (cx, cy) = (x[c] - bx[k], y[c] - by[k]);
                            let gap = if 1e-9 > d { 1e-9 } else { d };  // Python's max(d, 1e-9)
                            x[c] += cx / gap * deep;
                            y[c] += cy / gap * deep;
                            pinned[c] = true;
                        }
                    }
                }
                // Python's min(max(v, lo), hi)
                let (lo, hx, hy) = (radius[c], bounds.width - radius[c], bounds.height - radius[c]);
                let nx = { let v = if lo > x[c] { lo } else { x[c] }; if hx < v { hx } else { v } };
                let ny = { let v = if lo > y[c] { lo } else { y[c] }; if hy < v { hy } else { v } };
                pinned[c] |= nx != x[c] || ny != y[c];
                x[c] = nx;
                y[c] = ny;
            }
        }
    }
    // a body still overlapping, or in a rock, goes back to where it stood at the moment's start,
    // until none that moved does; one that stood overlapping already (a newborn, a body thrown)
    // keeps its push, and the next moments go on with it
    let (mut stood_bad, mut bad) = (Vec::new(), Vec::new());
    overlapping(x0, y0, radius, reach, None, &mut sweep, &mut stood_bad);
    for _ in 0..n {
        overlapping(x, y, radius, reach, Some(blocks), &mut sweep, &mut bad);
        let mut any = false;
        for i in 0..n {
            if bad[i] && !stood_bad[i] && (x[i] != x0[i] || y[i] != y0[i]) {
                x[i] = x0[i];
                y[i] = y0[i];
                any = true;
            }
        }
        if !any {
            break;
        }
    }
    for b in 0..n {
        if shover[b] < 0 {
            continue;
        }
        let (ddx, ddy) = (x[b] - before_x[b], y[b] - before_y[b]);
        if ddx * ddx + ddy * ddy < 1e-4 {
            continue;
        }
        w.log.add("shoves", 1);
        let (uid, other) = (w.i("uid")[slots[shover[b] as usize]], w.i("uid")[slots[b]]);
        w.log.event(vec![("what", json!("shove")), ("uid", json!(uid)), ("other", json!(other)),
                         ("x", json!(x[b])), ("y", json!(y[b])),
                         ("dx", json!(round_to(ddx, 4))), ("dy", json!(round_to(ddy, 4)))]);
    }
}
