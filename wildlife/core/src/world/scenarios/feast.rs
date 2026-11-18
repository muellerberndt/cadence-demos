//! `wild/scenarios/feast.py`: Feast and Fear. Feeding sites that fruit in bursts on their own
//! schedules; raids by huge designed beasts, telegraphed by a rumble from their edge; the huts
//! (the world's caves) that no beast enters; and the readings a run keeps (arrivals before a
//! burst, shelter, alarm calls, hoarding, shoves out of a full hut and places given up, kin in
//! huts). Its draws, in the module's order: at a rumble ``rng.random()`` for the side and for the
//! place along it; when the beasts arrive ``rng.random()`` for how long they hunt; each moment of
//! the hunt, for each beast that notices no body and is not resting, ``rng.normal(0, 0.3)``; when
//! the last has left ``rng.random()`` for the wait until the next raid. Its setup is
//! `make::feast_setup`; its eyes and ears (`bodies`, `sense`) and its frame (`draw`) are here.

use std::f64::consts::PI;

use cadence_core::np;
use serde_json::{json, Value};

use super::super::consts::{BERRY, CHUNK, GUARD, NOTES};
use super::super::genes::at;
use super::super::rules::Scenario;
use super::super::sense::{Bodies, View, BANDS};
use super::super::shared::{round_to, wrap};
use super::super::World;

/// `feast.HUE` and `feast.COLOUR`: a beast's dark purple.
pub const HUE: f64 = 0.78;
pub const COLOUR: [f64; 3] = [0.28, 0.12, 0.32];
/// `feast.RUMBLE`: a deep rush, very low.
pub const RUMBLE: [f64; BANDS] = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
                                  0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 1.0, 0.15, 0.0, 0.0];
/// `feast.GROWL`: rough, voiced, low.
pub const GROWL: [f64; BANDS] = [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6,
                                 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.3, 0.7, 0.2, 0.0];

// `feast.TALLY`'s places
const RAIDS: usize = 0;
const BITES: usize = 1;
const KILLS: usize = 2;
const ALARM_CALLS: usize = 3;
const ALARM_MOMENTS: usize = 4;
const CALM_CALLS: usize = 5;
const CALM_MOMENTS: usize = 6;
const HEARD_IN: usize = 7;
const HEARD_OUT: usize = 8;
const QUIET_IN: usize = 9;
const QUIET_OUT: usize = 10;
const HOARDED: usize = 11;
const SHOVED_OUT: usize = 12;
const LET_IN: usize = 13;
const SHELTERED: usize = 14;
const CROWDS: usize = 15;
const HUT_PAIRS: usize = 16;
const HUT_KIN: usize = 17;
const HUT_CLOSE: usize = 18;
const POP_PAIRS: usize = 19;
const POP_KIN: usize = 20;
const POP_CLOSE: usize = 21;

const CALM: i64 = 0;
const RUMBLING: i64 = 1;
const HUNTING: i64 = 2;
const LEAVING: i64 = 3;
const PHASES: [&str; 5] = ["calm", "rumble", "arrive", "leave", "gone"];

/// The raids' rows (`feast.RAIDS`), one a raid.
const ROWS: [&str; 7] = ["raid_t0", "raid_alive", "raid_in0", "raid_in5", "raid_kills", "raid_calls", "raid_gen"];

fn key(name: &str) -> String {
    format!("extra/feast/{name}")
}

/// The scenario's state, read from the world's arrays and written back after the moment.
struct State {
    site_x: Vec<f64>,
    site_y: Vec<f64>,
    period: Vec<i64>,
    offset: Vec<i64>,
    first_plant: i64,
    pre: Vec<i64>,
    off: Vec<i64>,
    during: Vec<i64>,
    raid: Vec<i64>,
    entry: Vec<f64>,
    bx: Vec<f64>,
    by: Vec<f64>,
    bh: Vec<f64>,
    alive: Vec<i64>,
    rest: Vec<i64>,
    who: Vec<i64>,
    site: Vec<i64>,
    hut: Vec<i64>,
    heard: Vec<i64>,
    out0: Vec<i64>,
    left_uid: Vec<i64>,
    left_at: Vec<i64>,
    in_uid: Vec<i64>,
    in_at: Vec<i64>,
    tally: Vec<i64>,
    rows: Vec<Vec<i64>>,
}

impl State {
    fn read(world: &World) -> State {
        let f = |n: &str| world.f(&key(n)).to_vec();
        let i = |n: &str| world.i(&key(n)).to_vec();
        State {
            site_x: f("site_x"), site_y: f("site_y"), period: i("period"), offset: i("offset"),
            first_plant: world.i(&key("first_plant"))[0], pre: i("pre"), off: i("off"), during: i("during"),
            raid: i("raid"), entry: f("entry"), bx: f("bx"), by: f("by"), bh: f("bh"), alive: i("alive"),
            rest: i("rest"), who: i("who"), site: i("site"), hut: i("hut"), heard: i("heard"), out0: i("out0"),
            left_uid: i("left_uid"), left_at: i("left_at"), in_uid: i("in_uid"), in_at: i("in_at"),
            tally: i("tally"), rows: ROWS.iter().map(|n| i(n)).collect(),
        }
    }

    fn write(self, world: &mut World) {
        for (n, v) in [("pre", self.pre), ("off", self.off), ("during", self.during), ("raid", self.raid),
                       ("alive", self.alive), ("rest", self.rest), ("who", self.who), ("site", self.site),
                       ("hut", self.hut), ("heard", self.heard), ("out0", self.out0), ("left_uid", self.left_uid),
                       ("left_at", self.left_at), ("in_uid", self.in_uid), ("in_at", self.in_at),
                       ("tally", self.tally)] {
            *world.i_mut(&key(n)) = v;
        }
        for (n, v) in [("entry", self.entry), ("bx", self.bx), ("by", self.by), ("bh", self.bh)] {
            *world.f_mut(&key(n)) = v;
        }
        for (n, v) in ROWS.iter().zip(self.rows) {
            world.set_i(&key(n), v);
        }
    }

    /// `phase_of`: moments since site ``k``'s burst began, or -1 before its first.
    fn phase_of(&self, k: usize, tick: i64) -> i64 {
        let (off, period) = (self.offset[k], self.period[k]);
        if tick >= off { (tick - off).rem_euclid(period) } else { -1 }
    }

    /// `wait_of`: moments until site ``k`` next begins a burst.
    fn wait_of(&self, k: usize, tick: i64) -> i64 {
        let (off, period) = (self.offset[k], self.period[k]);
        if tick < off {
            return off - tick;
        }
        let p = (tick - off).rem_euclid(period);
        if p == 0 { 0 } else { period - p }
    }
}

/// `feast.moment`.
pub fn moment(world: &mut World, slots: &[usize], pain: &mut [f64], cfg: &Scenario) {
    let mut f = State::read(world);
    let (dt, width, height) = (world.rules.dt, world.rules.width, world.rules.height);
    let tick = world.tick;
    let burst = (cfg.get("burst") / dt) as i64;
    let first = f.first_plant as usize;
    let per = cfg.get("site_plants") as i64 as usize;
    let nsites = f.site_x.len();
    let crowd_at = (cfg.get("crowd_at") / dt) as i64;
    let arrive = cfg.get("arrive_r");
    for k in 0..nsites {
        let p = f.phase_of(k, tick);
        if p == 0 {
            for q in first + k * per..first + (k + 1) * per {
                world.i_mut("plant_ripe_at")[q] = tick;
                let kind = world.i("plant_kind")[q] as usize;
                let full = world.rules.plant_energy[kind];
                world.f_mut("plant_energy")[q] = full;
            }
            world.log.event(vec![("what", json!("fruit")), ("site", json!(k)), ("on", json!(true)),
                                 ("x", json!(f.site_x[k])), ("y", json!(f.site_y[k]))]);
        } else if p == burst {
            for q in first + k * per..first + (k + 1) * per {
                world.i_mut("plant_ripe_at")[q] = tick + f.period[k] - burst;
            }
            world.log.event(vec![("what", json!("fruit")), ("site", json!(k)), ("on", json!(false)),
                                 ("x", json!(f.site_x[k])), ("y", json!(f.site_y[k]))]);
        }
        if f.wait_of(k, tick) == crowd_at {
            let (x, y) = (world.f("x"), world.f("y"));
            let count = slots.iter().filter(|&&s| np::hypot(x[s] - f.site_x[k], y[s] - f.site_y[k]) < arrive).count();
            if count as f64 >= cfg.get("crowd") {
                f.tally[CROWDS] += 1;
                world.log.event(vec![("what", json!("crowd")), ("site", json!(k)), ("count", json!(count)),
                                     ("x", json!(f.site_x[k])), ("y", json!(f.site_y[k]))]);
            }
        }
    }
    let hut: Vec<i64> = {
        let (x, y) = (world.f("x"), world.f("y"));
        slots.iter().map(|&s| world.in_cave(x[s], y[s])).collect()
    };
    // the raid: calm, the rumble, the hunt, the leaving
    let nb = f.bx.len();
    let rad = cfg.get("radius");
    if f.raid[0] == CALM && tick >= f.raid[3] {
        let side = (world.rng.random() * 4.0) as usize;
        let along = 0.2 + 0.6 * world.rng.random();
        let (ex, ey) = [(0.5, along * height), (width - 0.5, along * height), (along * width, 0.5),
                        (along * width, height - 0.5)][side];
        let inward = [0.0, PI, PI / 2.0, -PI / 2.0][side];
        f.entry[0] = ex;
        f.entry[1] = ey;
        for j in 0..nb {
            let o = (j as f64 - (nb as f64 - 1.0) / 2.0) * 2.0;
            f.bx[j] = np::clip(ex + 1.0 * np::cos(inward) - o * np::sin(inward), 0.6, width - 0.6);
            f.by[j] = np::clip(ey + 1.0 * np::sin(inward) + o * np::cos(inward), 0.6, height - 0.6);
            f.bh[j] = inward;
            f.rest[j] = 0;
        }
        f.raid[0] = RUMBLING;
        f.raid[1] = tick;
        f.raid[2] = tick + (cfg.get("warn") / dt) as i64;
        f.raid[4] = side as i64;
        f.tally[RAIDS] += 1;
        let (mut inside, mut generations) = (0i64, 0i64);
        for (i, &s) in slots.iter().enumerate() {
            f.out0[s] = if hut[i] < 0 { 1 } else { 0 };
            f.heard[s] = 0;
            inside += (hut[i] >= 0) as i64;
            generations += world.i("generation")[s];
        }
        for (row, v) in f.rows.iter_mut().zip([tick, slots.len() as i64, inside, 0, 0, 0, generations]) {
            row.push(v);
        }
        world.log.event(vec![("what", json!("raid")), ("phase", json!("rumble")), ("x", json!(ex)), ("y", json!(ey))]);
        world.wake(slots);
    } else if f.raid[0] == RUMBLING && tick >= f.raid[2] {
        for a in f.alive.iter_mut() {
            *a = 1;
        }
        f.raid[0] = HUNTING;
        f.raid[1] = tick;
        f.raid[2] = tick + (cfg.get("hunt") * (0.8 + 0.4 * world.rng.random()) / dt) as i64;
        world.log.event(vec![("what", json!("raid")), ("phase", json!("arrive")), ("x", json!(f.entry[0])),
                             ("y", json!(f.entry[1]))]);
    } else if f.raid[0] == HUNTING && tick >= f.raid[2] {
        f.raid[0] = LEAVING;
        f.raid[1] = tick;
        world.log.event(vec![("what", json!("raid")), ("phase", json!("leave")), ("x", json!(f.entry[0])),
                             ("y", json!(f.entry[1]))]);
    } else if f.raid[0] == LEAVING && !f.alive.iter().any(|&a| a != 0) {
        f.raid[0] = CALM;
        f.raid[1] = tick;
        f.raid[3] = tick + (cfg.get("every") * (0.5 + world.rng.random()) / dt) as i64;
        world.log.event(vec![("what", json!("raid")), ("phase", json!("gone")), ("x", json!(f.entry[0])),
                             ("y", json!(f.entry[1]))]);
    }
    if f.raid[0] == HUNTING {
        let (sight, still, noise) = (cfg.get("sight"), cfg.get("still"), cfg.get("noise"));
        let health = if 1e-9 > world.rules.health { 1e-9 } else { world.rules.health };
        for k in 0..nb {
            if world.tick < f.rest[k] {
                continue;
            }
            let (bx, by) = (f.bx[k], f.by[k]);
            let (mut best, mut bd) = (usize::MAX, f64::INFINITY);
            {
                let (x, y, speed, alive, life) = (world.f("x"), world.f("y"), world.f("speed"), world.b("alive"), world.f("life"));
                let calling = world.i("calling");
                for (i, &s) in slots.iter().enumerate() {
                    if hut[i] >= 0 || !alive[s] || life[s] <= 0.0 {
                        continue;
                    }
                    let d = np::hypot(x[s] - bx, y[s] - by);
                    let mut notice = if speed[s] > world.rules.still { sight } else { sight * still };
                    if calling[s * NOTES as usize] >= 0 && noise > notice {
                        notice = noise;
                    }
                    if d < notice && d < bd {
                        best = i;
                        bd = d;
                    }
                }
            }
            let step;
            if best != usize::MAX {
                let s = slots[best];
                let (sx, sy) = (world.f("x")[s], world.f("y")[s]);
                f.bh[k] = np::atan2(sy - by, sx - bx);
                if bd < rad + world.radius(s) + 0.25 {
                    // a bite
                    let guard = if world.i("action")[s] == GUARD { world.rules.guard } else { 0.0 };
                    let armour = world.gene(s, at::ARMOUR) + guard;
                    let armour = if armour < 0.95 { armour } else { 0.95 };
                    let harm = cfg.get("harm") * (1.0 - armour);
                    world.f_mut("life")[s] -= harm;
                    pain[best] += harm / health;
                    f.rest[k] = tick + (cfg.get("rest") / dt) as i64;
                    let killed = world.f("life")[s] <= 0.0;
                    f.tally[BITES] += 1;
                    if killed {
                        f.tally[KILLS] += 1;
                        if let Some(v) = f.rows[4].last_mut() {
                            *v += 1;
                        }
                    }
                    let uid = world.i("uid")[s];
                    world.log.event(vec![("what", json!("mauled")), ("uid", json!(uid)), ("beast", json!(k)),
                                         ("killed", json!(killed)), ("x", json!(sx)), ("y", json!(sy))]);
                    world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(round_to(harm, 3))),
                                         ("by", json!("beast")), ("x", json!(sx)), ("y", json!(sy))]);
                    continue;
                }
                step = cfg.get("speed") * dt;
            } else {
                // it prowls
                f.bh[k] += world.rng.normal(0.0, 0.3);
                step = 0.5 * cfg.get("speed") * dt;
            }
            walk(world, &mut f, k, step, cfg);
        }
    } else if f.raid[0] == LEAVING {
        for k in 0..nb {
            if f.alive[k] == 0 {
                continue;
            }
            let (bx, by) = (f.bx[k], f.by[k]);
            let edges = [bx, width - bx, by, height - by];
            let mut e = 0usize;
            for (j, &v) in edges.iter().enumerate() {
                if v < edges[e] {
                    e = j;
                }
            }
            f.bh[k] = [PI, 0.0, -PI / 2.0, PI / 2.0][e];
            if edges[e] < 0.7 {
                f.alive[k] = 0;
                continue;
            }
            walk(world, &mut f, k, cfg.get("speed") * dt, cfg);
        }
    }
    if f.raid[0] == HUNTING {
        // those near a beast decide at once
        let near: Vec<usize> = {
            let (x, y) = (world.f("x"), world.f("y"));
            slots.iter().copied().filter(|&s| (0..nb).any(|k| np::hypot(x[s] - f.bx[k], y[s] - f.by[k]) < 6.0)).collect()
        };
        world.wake(&near);
    }
    track(world, &mut f, slots, &hut, cfg);
    f.write(world);
}

/// `_walk`: beast ``k`` a step along its heading, turned back at the ground's edge, kept out of
/// every hut's ring.
fn walk(world: &World, f: &mut State, k: usize, step: f64, cfg: &Scenario) {
    let (width, height) = (world.rules.width, world.rules.height);
    let h = f.bh[k];
    let mut x = f.bx[k] + step * np::cos(h);
    let mut y = f.by[k] + step * np::sin(h);
    if !(0.6 <= x && x <= width - 0.6 && 0.6 <= y && y <= height - 0.6) {
        f.bh[k] = np::atan2(height / 2.0 - f.by[k], width / 2.0 - f.bx[k]);
        x = np::clip(x, 0.6, width - 0.6);
        y = np::clip(y, 0.6, height - 0.6);
    }
    let out = world.rules.cave_r + 0.45 + cfg.get("radius");
    let (cx, cy) = (world.f("cave_x"), world.f("cave_y"));
    for c in 0..cx.len() {
        let d = np::hypot(x - cx[c], y - cy[c]);
        if d < out && d > 1e-9 {
            x = cx[c] + (x - cx[c]) / d * out;
            y = cy[c] + (y - cy[c]) / d * out;
        }
    }
    f.bx[k] = x;
    f.by[k] = y;
}

/// `_track`: each animal's site and hut followed from moment to moment.
fn track(world: &mut World, f: &mut State, slots: &[usize], hut: &[i64], cfg: &Scenario) {
    let dt = world.rules.dt;
    let tick = world.tick;
    let burst = (cfg.get("burst") / dt) as i64;
    let before = (cfg.get("before") / dt) as i64;
    let swap = (cfg.get("swap") / dt) as i64;
    let full = cfg.get("full") as i64;
    let arrive = cfg.get("arrive_r");
    let judge_m = (cfg.get("judge") / dt) as i64;
    let nsites = f.site_x.len();
    let ncaves = world.f("cave_x").len();
    let mut held = vec![0i64; ncaves];
    {
        let uid = world.i("uid");
        for &s in slots {
            if f.who[s] == uid[s] && f.hut[s] >= 0 {
                held[f.hut[s] as usize] += 1;
            }
        }
    }
    let t0 = if f.raid[0] != CALM && !f.rows[0].is_empty() { *f.rows[0].last().unwrap() } else { -1 };
    let window = t0 >= 0 && tick - t0 < (cfg.get("window") / dt) as i64;
    let judge = t0 >= 0 && tick - t0 == judge_m;
    let near_site = |f: &State, x: f64, y: f64, k: usize| np::hypot(x - f.site_x[k], y - f.site_y[k]);
    for (i, &s) in slots.iter().enumerate() {
        let uid = world.i("uid")[s];
        let now = hut[i];
        let (x, y) = (world.f("x")[s], world.f("y")[s]);
        if f.who[s] != uid {
            // a new body in this slot: followed from here, nothing counted
            f.who[s] = uid;
            f.hut[s] = now;
            f.heard[s] = 0;
            f.out0[s] = 0;
            f.site[s] = -1;
            for k in 0..nsites {
                if near_site(f, x, y, k) < arrive {
                    f.site[s] = k as i64;
                    break;
                }
            }
            continue;
        }
        // the sites: an arrival, timed against the site's burst
        let k = f.site[s];
        if k >= 0 && near_site(f, x, y, k as usize) > arrive + 1.0 {
            f.site[s] = -1;
        }
        if f.site[s] < 0 {
            for k in 0..nsites {
                if near_site(f, x, y, k) < arrive {
                    f.site[s] = k as i64;
                    let p = f.phase_of(k, tick);
                    if 0 <= p && p < burst {
                        f.during[k] += 1;
                    } else {
                        f.off[k] += 1;
                        if f.wait_of(k, tick) <= before {
                            f.pre[k] += 1;
                        }
                    }
                    break;
                }
            }
        }
        // the huts
        let was = f.hut[s];
        if was < 0 && now >= 0 {
            // in
            let nu = now as usize;
            let h = world.i("holding")[s];
            if h >= 0 {
                let kind = world.i("item_kind")[h as usize];
                if kind == BERRY || kind == CHUNK {
                    f.tally[HOARDED] += 1;
                    world.log.event(vec![("what", json!("hoard")), ("uid", json!(uid)), ("hut", json!(now)),
                                         ("item", json!(kind)), ("x", json!(x)), ("y", json!(y))]);
                }
            }
            if f.raid[0] == HUNTING {
                let mut nearest = f64::INFINITY;
                for b in 0..f.bx.len() {
                    if f.alive[b] != 0 {
                        let d = np::hypot(x - f.bx[b], y - f.by[b]);
                        nearest = if d < nearest { d } else { nearest };
                    }
                }
                if nearest < cfg.get("close") {
                    f.tally[SHELTERED] += 1;
                    world.log.event(vec![("what", json!("sheltered")), ("uid", json!(uid)), ("hut", json!(now)),
                                         ("beast", json!(round_to(nearest, 2))), ("x", json!(x)), ("y", json!(y))]);
                }
            }
            if f.left_uid[nu] >= 0 && f.left_uid[nu] != uid && tick - f.left_at[nu] <= swap {
                f.tally[LET_IN] += 1;
                world.log.event(vec![("what", json!("let_in")), ("uid", json!(f.left_uid[nu])), ("to", json!(uid)),
                                     ("hut", json!(now)), ("x", json!(x)), ("y", json!(y))]);
                f.left_uid[nu] = -1;
            }
            f.in_uid[nu] = uid;
            f.in_at[nu] = tick;
        } else if was >= 0 && now != was {
            // out
            let wu = was as usize;
            if world.f("bump")[s] > 0.0 && f.in_uid[wu] >= 0 && f.in_uid[wu] != uid && tick - f.in_at[wu] <= swap {
                f.tally[SHOVED_OUT] += 1;
                world.log.event(vec![("what", json!("shoved_out")), ("uid", json!(uid)), ("by", json!(f.in_uid[wu])),
                                     ("hut", json!(was)), ("x", json!(x)), ("y", json!(y))]);
            } else if held[wu] >= full {
                f.left_uid[wu] = uid;
                f.left_at[wu] = tick;
            }
        }
        f.hut[s] = now;
        // the raid: calls in its window, calls heard by those outside at its start
        if world.i("calling")[s * NOTES as usize] >= 0 && world.i("call_at")[s] < 0 {
            if window {
                f.tally[ALARM_CALLS] += 1;
                if let Some(v) = f.rows[5].last_mut() {
                    *v += 1;
                }
                world.log.event(vec![("what", json!("alarm")), ("uid", json!(uid)), ("x", json!(x)), ("y", json!(y))]);
            } else {
                f.tally[CALM_CALLS] += 1;
            }
        }
        if t0 >= 0 && tick - t0 < judge_m && f.out0[s] != 0 && world.i("echo_until")[s] > tick {
            f.heard[s] = 1;
        }
    }
    f.tally[if window { ALARM_MOMENTS } else { CALM_MOMENTS }] += slots.len() as i64;
    if judge {
        // five seconds into the raid: who is inside, who heard a call, who shares a hut
        let mut inside = 0i64;
        for (i, &s) in slots.iter().enumerate() {
            inside += (hut[i] >= 0) as i64;
            if f.out0[s] != 0 {
                let place = match (f.heard[s] != 0, hut[i] >= 0) {
                    (true, true) => HEARD_IN,
                    (true, false) => HEARD_OUT,
                    (false, true) => QUIET_IN,
                    (false, false) => QUIET_OUT,
                };
                f.tally[place] += 1;
            }
        }
        if let Some(v) = f.rows[3].last_mut() {
            *v = inside;
        }
        pairs(world, f, slots, hut);
    }
}

/// `_pairs`: every two living bodies, of one line or close kin, and those that share a hut.
fn pairs(world: &World, f: &mut State, slots: &[usize], hut: &[i64]) {
    let (family, parent, parent2, uid) = (world.i("family"), world.i("parent"), world.i("parent2"), world.i("uid"));
    let n = slots.len();
    for i in 0..n {
        for j in i + 1..n {
            let (a, b) = (slots[i], slots[j]);
            let line = family[a] == family[b];
            let (pa, pb, ua, ub) = (parent[a], parent[b], uid[a], uid[b]);
            let close = pa == ub || pb == ua || parent2[a] == ub || parent2[b] == ua || (pa >= 0 && pa == pb);
            f.tally[POP_PAIRS] += 1;
            f.tally[POP_KIN] += line as i64;
            f.tally[POP_CLOSE] += close as i64;
            if hut[i] >= 0 && hut[i] == hut[j] {
                f.tally[HUT_PAIRS] += 1;
                f.tally[HUT_KIN] += line as i64;
                f.tally[HUT_CLOSE] += close as i64;
            }
        }
    }
}

/// `feast.bodies`: the beasts on the ground, for the eyes.
pub fn bodies(world: &World, cfg: &Scenario) -> Bodies {
    let alive = world.i(&key("alive"));
    let (bx, by) = (world.f(&key("bx")), world.f(&key("by")));
    let mut b = Bodies::default();
    for (k, &a) in alive.iter().enumerate() {
        if a > 0 {
            b.x.push(bx[k]);
            b.y.push(by[k]);
            b.r.push(cfg.get("radius"));
            b.hue.push(HUE);
            b.rgb.extend(COLOUR);
            b.far.push(cfg.get("seen"));
        }
    }
    b
}

/// `feast.sense`: the rumble while the raiders come, then each beast's growl.
pub fn sense(world: &World, slots: &[usize], view: &mut View, cfg: &Scenario) {
    if slots.is_empty() {
        return;
    }
    let raid = world.i(&key("raid"));
    let (x, y, heading) = (world.f("x"), world.f("y"), world.f("heading"));
    let mut add = |i: usize, loud: f64, side: f64, pattern: &[f64; BANDS]| {
        for (ear, sign) in [(0usize, 1.0f64), (1, -1.0)] {
            let level = loud * (0.65 + 0.35 * sign * side);
            let row = &mut view.ears[(2 * i + ear) * BANDS..(2 * i + ear + 1) * BANDS];
            for (e, p) in row.iter_mut().zip(pattern) {
                *e += level * p;
            }
        }
    };
    if raid[0] == RUMBLING {
        let warn = (raid[2] - raid[1]).max(1);
        let v = (world.tick - raid[1]) as f64 / warn as f64;
        let ramp = 0.3 + 0.7 * if v < 1.0 { v } else { 1.0 };
        let entry = world.f(&key("entry"));
        let (ex, ey) = (entry[0], entry[1]);
        let reach = cfg.get("rumble");
        for (i, &s) in slots.iter().enumerate() {
            let d = np::hypot(ex - x[s], ey - y[s]);
            let loud = 0.8 * ramp * np::maximum(0.0, 1.0 - d / reach);
            let side = np::sin(wrap(np::atan2(ey - y[s], ex - x[s]) - heading[s]));
            add(i, loud, side, &RUMBLE);
        }
    }
    let alive = world.i(&key("alive"));
    let (bx, by) = (world.f(&key("bx")), world.f(&key("by")));
    let reach = cfg.get("reach");
    for k in 0..alive.len() {
        if alive[k] == 0 {
            continue;
        }
        for (i, &s) in slots.iter().enumerate() {
            let d = np::hypot(bx[k] - x[s], by[k] - y[s]);
            let loud = 0.7 * np::maximum(0.0, 1.0 - d / reach);
            let side = np::sin(wrap(np::atan2(by[k] - y[s], bx[k] - x[s]) - heading[s]));
            add(i, loud, side, &GROWL);
        }
    }
}

/// `feast.draw`: the sites, the raid, the beasts on the ground.
pub fn draw(world: &World, cfg: &Scenario) -> Value {
    let f = State::read(world);
    let (tick, dt) = (world.tick, world.rules.dt);
    let burst = (cfg.get("burst") / dt) as i64;
    let sites: Vec<Value> = (0..f.site_x.len())
        .map(|k| {
            let p = f.phase_of(k, tick);
            json!([round_to(f.site_x[k], 2), round_to(f.site_y[k], 2), cfg.get("site_r"), 0 <= p && p < burst,
                   round_to(f.wait_of(k, tick) as f64 * dt, 1)])
        })
        .collect();
    let beasts: Vec<Value> = (0..f.bx.len())
        .filter(|&k| f.alive[k] != 0)
        .map(|k| json!([round_to(f.bx[k], 3), round_to(f.by[k], 3), round_to(f.bh[k], 3), (tick < f.rest[k]) as i64]))
        .collect();
    json!({"feast": {
        "sites": sites,
        "raid": {"phase": PHASES[f.raid[0] as usize], "x": round_to(f.entry[0], 2), "y": round_to(f.entry[1], 2),
                 "since": round_to((tick - f.raid[1]) as f64 * dt, 2), "warn": cfg.get("warn"),
                 "next": round_to((f.raid[3] - tick).max(0) as f64 * dt, 1)},
        "beasts": beasts,
        "beast_radius": cfg.get("radius"), "full": cfg.get("full") as i64}})
}
