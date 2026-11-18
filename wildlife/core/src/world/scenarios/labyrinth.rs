//! `wild/scenarios/labyrinth.py`: the labyrinth. Its doors open and shut on their timers (their
//! stones parked off the ground and set back), its garden moves now and then, its minotaurs walk
//! the corridors cell by cell and bite in their own cell, and each body is followed from cell to
//! cell (deaths, goal arrivals, trips, routes, the young). Its draws, in the module's order: when
//! the garden moves ``rng.random()`` for its cell and two for each of its plants; for each
//! minotaur that chooses its next cell, one. Its setup is `make::labyrinth_setup`; its eyes and
//! ears (`bodies`, `sense`) and its frame (`draw`) are here.

use std::collections::BTreeMap;

use cadence_core::np;
use cadence_core::rng::Pcg64;
use serde_json::{json, Value};

use super::super::consts::GUARD;
use super::super::genes::at;
use super::super::rules::Scenario;
use super::super::sense::{Bodies, View, BANDS};
use super::super::shared::{round_to, wrap};
use super::super::World;

pub const HUE: f64 = 0.02;
pub const COLOUR: [f64; 3] = [0.42, 0.14, 0.1];
pub const STEPS: [f64; BANDS] = [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4,
                                 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.8, 0.3, 0.0];
pub const WALL: i64 = 0;
pub const OPEN: i64 = 1;
pub const TUNNEL: i64 = 2;
pub const DOOR: i64 = 3;
const PARK: f64 = -5.0;
const GENS: usize = 8;

// `labyrinth.TALLY`'s places
const FIRST_N: usize = 0;
const FIRST_SUM: usize = 1;
const TRIPS_N: usize = 2; // four
const TRIPS_SUM: usize = 6; // four
const STEPS_N: usize = 10;
const STEPS_AGAIN: usize = 11;
const EXP_BORN: usize = 12;
const EXP_REACHED: usize = 13;
const EXP_SUM: usize = 14;
const NAIVE_BORN: usize = 15;
const NAIVE_REACHED: usize = 16;
const NAIVE_SUM: usize = 17;
const STARVED_CORRIDOR: usize = 18;
const STARVED_GOAL: usize = 19;
const LOST: usize = 20;
const FOLLOW: usize = 21;
const SHORTCUT: usize = 22;
const GORED: usize = 23;
const GORED_KILLED: usize = 24;
const DOORS: usize = 25;
pub const TALLY_LEN: usize = 26;

fn key(name: &str) -> String {
    format!("extra/labyrinth/{name}")
}

/// `edges(n)`: the walls between cells, in their order.
pub fn edges(n: usize) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    for j in 0..n {
        for i in 0..n - 1 {
            out.push((j * n + i, j * n + i + 1));
        }
    }
    for j in 0..n - 1 {
        for i in 0..n {
            out.push((j * n + i, (j + 1) * n + i));
        }
    }
    out
}

/// `segment(n, size, e)`.
pub fn segment(n: usize, size: f64, e: usize) -> (f64, f64, f64, f64) {
    if e < n * (n - 1) {
        let (j, i) = (e / (n - 1), e % (n - 1));
        return ((i + 1) as f64 * size, j as f64 * size, (i + 1) as f64 * size, (j + 1) as f64 * size);
    }
    let e = e - n * (n - 1);
    let (j, i) = (e / n, e % n);
    (i as f64 * size, (j + 1) as f64 * size, (i + 1) as f64 * size, (j + 1) as f64 * size)
}

/// `chamber(n)`.
pub fn chamber(n: usize) -> Vec<usize> {
    let h = n / 2;
    if n % 2 == 1 {
        return vec![h * n + h];
    }
    vec![(h - 1) * n + h - 1, (h - 1) * n + h, h * n + h - 1, h * n + h]
}

/// `run(x0, y0, x1, y1, spacing)`.
pub fn run(x0: f64, y0: f64, x1: f64, y1: f64, spacing: f64) -> Vec<(f64, f64)> {
    let length = np::hypot(x1 - x0, y1 - y0);
    let count = (length / spacing).ceil() as i64 + 1;
    (0..count)
        .map(|k| (x0 + (x1 - x0) * k as f64 / (count - 1) as f64, y0 + (y1 - y0) * k as f64 / (count - 1) as f64))
        .collect()
}

/// `_in_cell(rng, c, n, size, wall_r)`.
pub fn in_cell(rng: &mut Pcg64, c: usize, n: usize, size: f64, wall_r: f64) -> (f64, f64) {
    let inner = size / 2.0 - wall_r - 0.5;
    let a = rng.random() * 2.0 * std::f64::consts::PI;
    let d = inner * rng.random();
    (((c % n) as f64 + 0.5) * size + d * np::cos(a), ((c / n) as f64 + 0.5) * size + d * np::sin(a))
}

/// `cell_of(n, size, x, y)`.
pub fn cell_of(n: usize, size: f64, x: f64, y: f64) -> usize {
    let i = ((x / size) as i64).max(0).min(n as i64 - 1) as usize;
    let j = ((y / size) as i64).max(0).min(n as i64 - 1) as usize;
    j * n + i
}

/// `_wall_between(n, a, b)`.
fn wall_between(n: usize, a: usize, b: usize) -> i64 {
    let (lo, hi) = (a.min(b), a.max(b));
    if hi == lo + 1 && lo / n == hi / n {
        return ((lo / n) * (n - 1) + lo % n) as i64;
    }
    if hi == lo + n {
        return (n * (n - 1) + lo) as i64;
    }
    -1
}

/// Neighbouring cells in the module's order: east, north, west, south.
fn around(n: usize, c: usize) -> Vec<usize> {
    let (i, j) = (c % n, c / n);
    let mut out = Vec::new();
    if i < n - 1 {
        out.push(c + 1);
    }
    if j < n - 1 {
        out.push(c + n);
    }
    if i > 0 {
        out.push(c - 1);
    }
    if j > 0 {
        out.push(c - n);
    }
    out
}

struct State {
    ints: BTreeMap<&'static str, Vec<i64>>,
    floats: BTreeMap<&'static str, Vec<f64>>,
    used: Vec<bool>,
}

const INTS: [&str; 22] = ["state", "exits", "goal", "garden", "doors", "door_first", "door_count", "door_open",
                          "tunnel_used", "mcell", "mnext", "mprev", "mrest", "who", "cell", "reached", "left_at",
                          "exp", "dead_since", "told", "streak", "tally"];
const MORE_INTS: [&str; 2] = ["gen_n", "gen_sum"];
const FLOATS: [&str; 5] = ["door_x", "door_y", "mx", "my", "mh"];

impl State {
    fn read(world: &World) -> State {
        let mut ints = BTreeMap::new();
        for n in INTS.iter().chain(MORE_INTS.iter()) {
            ints.insert(*n, world.i(&key(n)).to_vec());
        }
        let mut floats = BTreeMap::new();
        for n in FLOATS {
            floats.insert(n, world.f(&key(n)).to_vec());
        }
        State { ints, floats, used: world.b(&key("used")).to_vec() }
    }
    fn write(self, world: &mut World) {
        for (n, v) in self.ints {
            world.set_i(&key(n), v);
        }
        for (n, v) in self.floats {
            *world.f_mut(&key(n)) = v;
        }
        *world.b_mut(&key("used")) = self.used;
    }
    fn i(&self, n: &str) -> &Vec<i64> {
        &self.ints[n]
    }
    fn im(&mut self, n: &str) -> &mut Vec<i64> {
        self.ints.get_mut(n).unwrap()
    }
    fn f(&self, n: &str) -> &Vec<f64> {
        &self.floats[n]
    }
    fn fm(&mut self, n: &str) -> &mut Vec<f64> {
        self.floats.get_mut(n).unwrap()
    }
}

/// `labyrinth.moment`.
pub fn moment(world: &mut World, slots: &[usize], pain: &mut [f64], cfg: &Scenario) {
    let mut f = State::read(world);
    let (dt, tick) = (world.rules.dt, world.tick);
    let n = cfg.get("cells") as i64 as usize;
    let size = world.rules.width / n as f64;
    // the doors
    let every = ((cfg.get("door_every") / dt) as i64).max(1);
    let nd = f.i("doors").len();
    for d in 0..nd {
        let phase = (tick + (d as i64) * every / (nd as i64).max(1)).rem_euclid(every);
        let want = if phase < (cfg.get("door_open") * every as f64) as i64 { 1 } else { 0 };
        if want == f.i("door_open")[d] {
            continue;
        }
        f.im("door_open")[d] = want;
        let (first, count, base) = (f.i("door_first")[d] as usize, f.i("door_count")[d] as usize, f.i("door_first")[0] as usize);
        for k in 0..count {
            let q = first + k;
            let home = first - base + k;
            let (hx, hy) = (f.f("door_x")[home], f.f("door_y")[home]);
            world.f_mut("rock_x")[q] = if want == 1 { PARK } else { hx };
            world.f_mut("rock_y")[q] = if want == 1 { PARK } else { hy };
        }
        f.im("tally")[DOORS] += 1;
        let (x0, y0, x1, y1) = segment(n, size, f.i("doors")[d] as usize);
        world.log.event(vec![("what", json!("door")), ("door", json!(d)), ("open", json!(want == 1)),
                             ("x", json!((x0 + x1) / 2.0)), ("y", json!((y0 + y1) / 2.0))]);
    }
    // the garden moves now and then
    if cfg.get("move_every") > 0.0 && tick > 0 && tick % ((cfg.get("move_every") / dt) as i64).max(1) == 0 {
        let c = (world.rng.random() * (n * n) as f64) as usize;
        *f.im("goal") = vec![c as i64];
        let (first, count) = (f.i("garden")[0] as usize, f.i("garden")[1] as usize);
        for k in 0..count {
            let (x, y) = in_cell(&mut world.rng, c, n, size, cfg.get("wall_r"));
            world.f_mut("plant_x")[first + k] = x;
            world.f_mut("plant_y")[first + k] = y;
        }
        world.log.event(vec![("what", json!("garden")), ("cell", json!(c)), ("x", json!(((c % n) as f64 + 0.5) * size)),
                             ("y", json!(((c / n) as f64 + 0.5) * size))]);
    }
    let cells: Vec<usize> = {
        let (x, y) = (world.f("x"), world.f("y"));
        slots.iter().map(|&s| cell_of(n, size, x[s], y[s])).collect()
    };
    minotaurs(world, &mut f, slots, &cells, pain, cfg, n, size);
    track(world, &mut f, slots, &cells, cfg, n);
    f.write(world);
}

fn passable(f: &State, n: usize, a: usize, b: usize) -> bool {
    let e = wall_between(n, a, b);
    if e < 0 {
        return false;
    }
    let s = f.i("state")[e as usize];
    if s == OPEN {
        return true;
    }
    if s == DOOR {
        let d = f.i("doors").iter().position(|&v| v == e).unwrap();
        return f.i("door_open")[d] != 0;
    }
    false
}

#[allow(clippy::too_many_arguments)]
fn minotaurs(world: &mut World, f: &mut State, slots: &[usize], cells: &[usize], pain: &mut [f64], cfg: &Scenario,
             n: usize, size: f64) {
    let (dt, tick) = (world.rules.dt, world.tick);
    let step = cfg.get("mino_speed") * dt;
    let rad = cfg.get("mino_radius");
    let health = if 1e-9 > world.rules.health { 1e-9 } else { world.rules.health };
    let count = f.f("mx").len();
    for m in 0..count {
        if tick < f.i("mrest")[m] {
            continue;
        }
        let (mut mx, mut my) = (f.f("mx")[m], f.f("my")[m]);
        let here = cell_of(n, size, mx, my);
        let (mut best, mut bd) = (usize::MAX, f64::INFINITY);
        {
            let (x, y, alive, life) = (world.f("x"), world.f("y"), world.b("alive"), world.f("life"));
            for (i, &s) in slots.iter().enumerate() {
                if cells[i] != here || !alive[s] || life[s] <= 0.0 {
                    continue;
                }
                let d = np::hypot(x[s] - mx, y[s] - my);
                if d < cfg.get("mino_sight") && d < bd {
                    best = i;
                    bd = d;
                }
            }
        }
        if best != usize::MAX {
            let s = slots[best];
            let (sx, sy) = (world.f("x")[s], world.f("y")[s]);
            f.fm("mh")[m] = np::atan2(sy - my, sx - mx);
            if bd < rad + world.radius(s) + 0.25 {
                let guard = if world.i("action")[s] == GUARD { world.rules.guard } else { 0.0 };
                let armour = world.gene(s, at::ARMOUR) + guard;
                let armour = if armour < 0.95 { armour } else { 0.95 };
                let harm = cfg.get("mino_harm") * (1.0 - armour);
                world.f_mut("life")[s] -= harm;
                pain[best] += harm / health;
                f.im("mrest")[m] = tick + (cfg.get("mino_rest") / dt) as i64;
                let killed = world.f("life")[s] <= 0.0;
                f.im("tally")[GORED] += 1;
                f.im("tally")[GORED_KILLED] += killed as i64;
                let uid = world.i("uid")[s];
                world.log.event(vec![("what", json!("gored")), ("uid", json!(uid)), ("killed", json!(killed)),
                                     ("x", json!(sx)), ("y", json!(sy))]);
                world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(round_to(harm, 3))),
                                     ("by", json!("minotaur")), ("x", json!(sx)), ("y", json!(sy))]);
                continue;
            }
        } else {
            let mut nxt = f.i("mnext")[m] as usize;
            let mut tx = ((nxt % n) as f64 + 0.5) * size;
            let mut ty = ((nxt / n) as f64 + 0.5) * size;
            if np::hypot(tx - mx, ty - my) < step {
                f.fm("mx")[m] = tx;
                f.fm("my")[m] = ty;
                mx = tx;
                my = ty;
                let prev = f.i("mcell")[m];
                f.im("mcell")[m] = nxt as i64;
                let ways: Vec<usize> = around(n, nxt).into_iter().filter(|&d| passable(f, n, nxt, d)).collect();
                let back: Vec<usize> = ways.iter().copied().filter(|&d| d as i64 != prev).collect();
                let ways = if back.is_empty() { ways } else { back };
                if !ways.is_empty() {
                    f.im("mprev")[m] = prev;
                    let k = (world.rng.random() * ways.len() as f64) as usize;
                    f.im("mnext")[m] = ways[k] as i64;
                }
                nxt = f.i("mnext")[m] as usize;
                tx = ((nxt % n) as f64 + 0.5) * size;
                ty = ((nxt / n) as f64 + 0.5) * size;
            }
            f.fm("mh")[m] = np::atan2(ty - my, tx - mx);
        }
        let h = f.f("mh")[m];
        f.fm("mx")[m] = mx + step * np::cos(h);
        f.fm("my")[m] = my + step * np::sin(h);
    }
    if count > 0 {
        let near: Vec<usize> = {
            let (x, y) = (world.f("x"), world.f("y"));
            slots.iter().copied()
                .filter(|&s| (0..count).any(|m| np::hypot(x[s] - f.f("mx")[m], y[s] - f.f("my")[m]) < 5.0))
                .collect()
        };
        world.wake(&near);
    }
}

fn track(world: &mut World, f: &mut State, slots: &[usize], cells: &[usize], cfg: &Scenario, n: usize) {
    let (dt, tick) = (world.rules.dt, world.tick);
    let goal: Vec<usize> = f.i("goal").iter().map(|&c| c as usize).collect();
    let in_goal = |c: i64| c >= 0 && goal.contains(&(c as usize));
    let cap = f.i("who").len();
    let edges2 = f.used.len() / cap.max(1);
    for s in 0..cap {
        if f.i("who")[s] >= 0 && !world.b("alive")[s] {
            if world.f("energy")[s] <= 0.0 && world.f("life")[s] > 0.0 {
                let k = if in_goal(f.i("cell")[s]) { STARVED_GOAL } else { STARVED_CORRIDOR };
                f.im("tally")[k] += 1;
            }
            f.im("who")[s] = -1;
        }
    }
    let living: BTreeMap<i64, usize> = slots.iter().map(|&s| (world.i("uid")[s], s)).collect();
    let youth = world.youth();
    for (i, &s) in slots.iter().enumerate() {
        let uid = world.i("uid")[s];
        let now = cells[i];
        let (x, y) = (world.f("x")[s], world.f("y")[s]);
        let parent = world.i("parent")[s];
        if f.i("who")[s] != uid {
            f.im("who")[s] = uid;
            f.im("cell")[s] = now as i64;
            f.im("reached")[s] = 0;
            f.im("left_at")[s] = -1;
            f.im("dead_since")[s] = -1;
            f.im("told")[s] = 0;
            f.im("streak")[s] = 0;
            for v in &mut f.used[s * edges2..(s + 1) * edges2] {
                *v = false;
            }
            if parent < 0 {
                f.im("exp")[s] = -1;
            } else {
                let p = living.get(&parent).copied();
                let exp = if p.is_some_and(|p| f.i("reached")[p] > 0) { 1 } else { 0 };
                f.im("exp")[s] = exp;
                f.im("tally")[if exp == 1 { EXP_BORN } else { NAIVE_BORN }] += 1;
            }
            if in_goal(now as i64) {
                f.im("reached")[s] = 1;
                let exp = f.i("exp")[s];
                if exp >= 0 {
                    f.im("tally")[if exp == 1 { EXP_BORN } else { NAIVE_BORN }] -= 1;
                    f.im("exp")[s] = -1;
                }
            }
            continue;
        }
        let was = f.i("cell")[s] as usize;
        if now == was {
            dead_end(world, f, s, now, cfg, tick, dt);
            continue;
        }
        f.im("cell")[s] = now as i64;
        f.im("dead_since")[s] = -1;
        f.im("told")[s] = 0;
        let e = wall_between(n, was, now);
        if e >= 0 {
            let way = 2 * e as usize + if was < now { 0 } else { 1 };
            f.im("tally")[STEPS_N] += 1;
            if f.used[s * edges2 + way] {
                f.im("tally")[STEPS_AGAIN] += 1;
            }
            f.used[s * edges2 + way] = true;
            if f.i("state")[e as usize] == TUNNEL && f.i("tunnel_used")[e as usize] == 0 {
                f.im("tunnel_used")[e as usize] = 1;
                f.im("tally")[SHORTCUT] += 1;
                world.log.event(vec![("what", json!("shortcut")), ("uid", json!(uid)), ("x", json!(x)), ("y", json!(y))]);
            }
        }
        let age = tick - world.i("born")[s];
        if parent >= 0 && (age as f64) * dt < youth {
            let p = living.get(&parent).copied();
            let near = p.is_some_and(|p| np::hypot(world.f("x")[p] - x, world.f("y")[p] - y) < cfg.get("near"));
            if near {
                f.im("streak")[s] += 1;
                if f.i("streak")[s] == cfg.get("follow") as i64 {
                    f.im("tally")[FOLLOW] += 1;
                    world.log.event(vec![("what", json!("follow")), ("uid", json!(uid)), ("parent", json!(parent)),
                                         ("x", json!(x)), ("y", json!(y))]);
                }
            } else {
                f.im("streak")[s] = 0;
            }
        }
        if in_goal(was as i64) && !in_goal(now as i64) {
            f.im("left_at")[s] = tick;
        } else if in_goal(now as i64) && !in_goal(was as i64) {
            f.im("reached")[s] += 1;
            if f.i("reached")[s] == 1 {
                let first = f.i("tally")[FIRST_N] == 0;
                f.im("tally")[FIRST_N] += 1;
                f.im("tally")[FIRST_SUM] += age;
                let g = (world.i("generation")[s] as usize).min(GENS - 1);
                f.im("gen_n")[g] += 1;
                f.im("gen_sum")[g] += age;
                let exp = f.i("exp")[s];
                if exp >= 0 {
                    let (r, sum) = if exp == 1 { (EXP_REACHED, EXP_SUM) } else { (NAIVE_REACHED, NAIVE_SUM) };
                    f.im("tally")[r] += 1;
                    f.im("tally")[sum] += age;
                }
                world.log.event(vec![("what", json!("goal")), ("uid", json!(uid)), ("age", json!(round_to(age as f64 * dt, 1))),
                                     ("first", json!(first)), ("x", json!(x)), ("y", json!(y))]);
            } else if f.i("left_at")[s] >= 0 {
                let b = ((f.i("reached")[s] - 2) as usize).min(3);
                let left = f.i("left_at")[s];
                f.im("tally")[TRIPS_N + b] += 1;
                f.im("tally")[TRIPS_SUM + b] += tick - left;
            }
        }
    }
}

fn dead_end(world: &mut World, f: &mut State, s: usize, c: usize, cfg: &Scenario, tick: i64, dt: f64) {
    if f.i("exits")[c] != 1 || world.f("energy")[s] >= cfg.get("hungry") * world.store(s) {
        f.im("dead_since")[s] = -1;
        return;
    }
    if f.i("dead_since")[s] < 0 {
        f.im("dead_since")[s] = tick;
    } else if f.i("told")[s] == 0 && tick - f.i("dead_since")[s] >= (cfg.get("lost") / dt) as i64 {
        f.im("told")[s] = 1;
        f.im("tally")[LOST] += 1;
        let (uid, x, y) = (world.i("uid")[s], world.f("x")[s], world.f("y")[s]);
        world.log.event(vec![("what", json!("lost")), ("uid", json!(uid)), ("x", json!(x)), ("y", json!(y))]);
    }
}

/// `labyrinth.bodies`.
pub fn bodies(world: &World, cfg: &Scenario) -> Bodies {
    let (mx, my) = (world.f(&key("mx")), world.f(&key("my")));
    let mut b = Bodies::default();
    for m in 0..mx.len() {
        b.x.push(mx[m]);
        b.y.push(my[m]);
        b.r.push(cfg.get("mino_radius"));
        b.hue.push(HUE);
        b.rgb.extend(COLOUR);
        b.far.push(cfg.get("mino_seen"));
    }
    b
}

/// `labyrinth.sense`.
pub fn sense(world: &World, slots: &[usize], view: &mut View, cfg: &Scenario) {
    if slots.is_empty() {
        return;
    }
    let (mx, my) = (world.f(&key("mx")), world.f(&key("my")));
    let (x, y, heading) = (world.f("x"), world.f("y"), world.f("heading"));
    let reach = cfg.get("mino_reach");
    for m in 0..mx.len() {
        for (i, &s) in slots.iter().enumerate() {
            let d = np::hypot(mx[m] - x[s], my[m] - y[s]);
            let loud = 0.6 * np::maximum(0.0, 1.0 - d / reach);
            let side = np::sin(wrap(np::atan2(my[m] - y[s], mx[m] - x[s]) - heading[s]));
            for (ear, sign) in [(0usize, 1.0f64), (1, -1.0)] {
                let level = loud * (0.65 + 0.35 * sign * side);
                let row = &mut view.ears[(2 * i + ear) * BANDS..(2 * i + ear + 1) * BANDS];
                for (e, p) in row.iter_mut().zip(STEPS) {
                    *e += level * p;
                }
            }
        }
    }
}

/// `labyrinth.draw`.
pub fn draw(world: &World, cfg: &Scenario) -> Value {
    let n = cfg.get("cells") as i64 as usize;
    let size = world.rules.width / n as f64;
    let state = world.i(&key("state"));
    let mut walls = Vec::new();
    for (e, &s) in state.iter().enumerate() {
        if s == OPEN {
            continue;
        }
        let (x0, y0, x1, y1) = segment(n, size, e);
        let kind = if s == WALL { 0 } else if s == TUNNEL { 1 } else { 2 };
        walls.push(json!([round_to(x0, 3), round_to(y0, 3), round_to(x1, 3), round_to(y1, 3), kind]));
    }
    let tick = world.tick;
    let (mx, my, mh, rest) = (world.f(&key("mx")), world.f(&key("my")), world.f(&key("mh")), world.i(&key("mrest")));
    let (doors, open) = (world.i(&key("doors")), world.i(&key("door_open")));
    json!({"labyrinth": {
        "cells": n, "size": round_to(size, 4), "walls": walls, "goal": world.i(&key("goal")),
        "doors": (0..doors.len()).map(|d| json!([doors[d], open[d]])).collect::<Vec<_>>(),
        "minotaurs": (0..mx.len()).map(|m| json!([round_to(mx[m], 3), round_to(my[m], 3), round_to(mh[m], 3), (tick < rest[m]) as i64])).collect::<Vec<_>>(),
        "minotaur_radius": cfg.get("mino_radius"), "tunnel_gap": cfg.get("tunnel_gap")}})
}
