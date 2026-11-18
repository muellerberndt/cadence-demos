//! `wild/scenarios/tides.py`: Tides and islands. Islands on a ring, joined by land bridges that
//! are dry while the tide is below their heights; the sea slows a body, tires it, and drowns it
//! after a while; and the readings a run keeps (crossings, starts and late starts onto a bridge,
//! bodies caught as a bridge floods, drownings, families split by the tide). Its moment draws
//! nothing; its setup is `make::tides_setup`; its eyes (`sense`), its frame (`draw`) and the
//! ground no body is put on (`land`, `World::on_land`) are here.

use cadence_core::np;
use serde_json::{json, Value};

use super::super::rules::Scenario;
use super::super::sense::View;
use super::super::shared::round_to;
use super::super::World;

/// `tides.WATER`: the sea as the eyes get it.
pub const WATER: [f64; 3] = [0.12, 0.32, 0.62];

// `tides.TALLY`'s places
const CROSSINGS: usize = 0;
const SWAM: usize = 1;
const STARTS: usize = 2;
const LATE_STARTS: usize = 3;
const CAUGHT: usize = 4;
const DROWNED: usize = 5;
const SPLITS: usize = 6;
const SWIMS: usize = 7;
const LOWS: usize = 8;

fn key(name: &str) -> String {
    format!("extra/tides/{name}")
}

/// The islands and the bridges: the ground the tide uncovers and covers.
pub struct Ground {
    cx: Vec<f64>,
    cy: Vec<f64>,
    cr: Vec<f64>,
    ba: Vec<i64>,
    bb: Vec<i64>,
    height: Vec<f64>,
}

impl Ground {
    pub fn read(world: &World) -> Ground {
        Ground {
            cx: world.f(&key("cx")).to_vec(), cy: world.f(&key("cy")).to_vec(), cr: world.f(&key("cr")).to_vec(),
            ba: world.i(&key("ba")).to_vec(), bb: world.i(&key("bb")).to_vec(),
            height: world.f(&key("height")).to_vec(),
        }
    }

    /// `tides.island_of`: the island under a place, or -1.
    pub fn island_of(&self, x: f64, y: f64) -> i64 {
        for k in 0..self.cx.len() {
            if np::hypot(x - self.cx[k], y - self.cy[k]) < self.cr[k] {
                return k as i64;
            }
        }
        -1
    }

    /// `tides.bridge_of`: the bridge whose band holds a place (open or not), or -1.
    pub fn bridge_of(&self, x: f64, y: f64, width: f64) -> i64 {
        for k in 0..self.ba.len() {
            let (a, b) = (self.ba[k] as usize, self.bb[k] as usize);
            let (ax, ay, bx, by) = (self.cx[a], self.cy[a], self.cx[b], self.cy[b]);
            let (dx, dy) = (bx - ax, by - ay);
            let t = np::clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0.0, 1.0);
            if np::hypot(x - (ax + t * dx), y - (ay + t * dy)) <= 0.5 * width {
                return k as i64;
            }
        }
        -1
    }

    /// `tides.dry`: land at the tide ``level``: an island, or a bridge above the water.
    pub fn dry(&self, x: f64, y: f64, width: f64, level: f64) -> bool {
        if self.island_of(x, y) >= 0 {
            return true;
        }
        let k = self.bridge_of(x, y, width);
        k >= 0 && level < self.height[k as usize]
    }
}

/// `tides.period_moments`.
pub fn period_moments(world: &World, cfg: &Scenario) -> i64 {
    ((cfg.get("period") / world.rules.dt) as i64).max(2)
}

/// `tides.level`: the tide, 1 at high water, 0 at low, evenly down and up again.
pub fn level(world: &World, cfg: &Scenario, tick: i64) -> f64 {
    let period = period_moments(world, cfg);
    let p = tick.rem_euclid(period);
    (2.0 * p as f64 / period as f64 - 1.0).abs()
}

/// `tides.land`: a place bodies may be put (`World::free_place`): land at this moment's tide.
pub fn land(world: &World, x: f64, y: f64, cfg: &Scenario) -> bool {
    let lvl = level(world, cfg, world.tick);
    Ground::read(world).dry(x, y, cfg.get("bridge_w"), lvl)
}

pub fn moment(world: &mut World, slots: &[usize], gained: &mut [f64], pain: &mut [f64], cfg: &Scenario) {
    let g = Ground::read(world);
    let (dt, tick) = (world.rules.dt, world.tick);
    let mut tally = world.i(&key("tally")).to_vec();
    let mut open = world.i(&key("open")).to_vec();
    let lvl = level(world, cfg, tick);
    let period = period_moments(world, cfg);
    let width = cfg.get("bridge_w");
    // the bridges: one opens as the tide falls below it, floods as it rises above
    let was_open = open.clone();
    for k in 0..g.ba.len() {
        let now = if lvl < g.height[k] { 1 } else { 0 };
        if now != open[k] {
            open[k] = now;
            let (a, b) = (g.ba[k] as usize, g.bb[k] as usize);
            world.log.event(vec![("what", json!("bridge")), ("bridge", json!(k)), ("open", json!(now != 0)),
                                 ("x", json!((g.cx[a] + g.cx[b]) / 2.0)), ("y", json!((g.cy[a] + g.cy[b]) / 2.0))]);
        }
    }
    let any = |v: &[i64]| v.iter().any(|&o| o != 0);
    if !any(&was_open) && any(&open) {
        tally[LOWS] += 1;
        world.log.event(vec![("what", json!("tide")), ("phase", json!("low")), ("level", json!(round_to(lvl, 3)))]);
    }
    let closing: Vec<i64> = (0..g.ba.len()).filter(|&k| was_open[k] != 0 && open[k] == 0).map(|k| k as i64).collect();
    let last_flood = any(&was_open) && !any(&open);
    let swim = cfg.get("swim");
    let breath = (cfg.get("breath") / dt) as i64;
    let drown = cfg.get("drown") * dt;
    let late = (cfg.get("late") / dt) as i64;
    let health = world.rules.health;
    let mut who = world.i(&key("who")).to_vec();
    let mut island = world.i(&key("island")).to_vec();
    let mut px = world.f(&key("px")).to_vec();
    let mut py = world.f(&key("py")).to_vec();
    let mut wet_at = world.i(&key("wet")).to_vec();
    let mut swam = world.i(&key("swam")).to_vec();
    let mut on = world.i(&key("on")).to_vec();
    let mut gone = world.i(&key("gone")).to_vec();
    for (i, &s) in slots.iter().enumerate() {
        let uid = world.i("uid")[s];
        if who[s] != uid {
            // a new body in this slot: followed from here
            who[s] = uid;
            island[s] = g.island_of(world.f("x")[s], world.f("y")[s]);
            px[s] = world.f("x")[s];
            py[s] = world.f("y")[s];
            wet_at[s] = -1;
            swam[s] = 0;
            on[s] = -1;
        }
        let (mut x, mut y) = (world.f("x")[s], world.f("y")[s]);
        if !g.dry(x, y, width, lvl) {
            // in the sea: it swims, slowly
            x = px[s] + (x - px[s]) * swim;
            y = py[s] + (y - py[s]) * swim;
            world.f_mut("x")[s] = x;
            world.f_mut("y")[s] = y;
        }
        let isl = g.island_of(x, y);
        let wet = !g.dry(x, y, width, lvl);
        let k = if isl < 0 { g.bridge_of(x, y, width) } else { -1 };
        if wet {
            if wet_at[s] < 0 {
                wet_at[s] = tick;
                tally[SWIMS] += 1;
            }
            swam[s] = 1;
            gained[i] -= cfg.get("drain") * dt;
            pain[i] += cfg.get("pain") * dt;
            if tick - wet_at[s] >= breath {
                world.f_mut("life")[s] -= drown * health;
                if world.f("life")[s] <= 0.0 && gone[s] != uid {
                    // once a body
                    gone[s] = uid;
                    tally[DROWNED] += 1;
                    world.log.event(vec![("what", json!("drowned")), ("uid", json!(uid)), ("x", json!(x)), ("y", json!(y))]);
                }
            }
        } else {
            wet_at[s] = -1;
        }
        if k >= 0 && closing.contains(&k) {
            // the bridge floods under it
            tally[CAUGHT] += 1;
            world.log.event(vec![("what", json!("caught")), ("uid", json!(uid)), ("bridge", json!(k)),
                                 ("x", json!(x)), ("y", json!(y))]);
        }
        if isl < 0 && !wet && k >= 0 && on[s] != k && island[s] >= 0 {
            // a start onto a bridge from an island: late if it floods soon
            on[s] = k;
            tally[STARTS] += 1;
            let p = tick.rem_euclid(period);
            let closes = (0.5 * period as f64 * (1.0 + g.height[k as usize])) as i64;
            if 0 <= closes - p && closes - p <= late {
                tally[LATE_STARTS] += 1;
            }
        }
        if isl >= 0 {
            if island[s] >= 0 && isl != island[s] {
                tally[CROSSINGS] += 1;
                tally[SWAM] += swam[s];
                world.log.event(vec![("what", json!("crossing")), ("uid", json!(uid)), ("from", json!(island[s])),
                                     ("to", json!(isl)), ("swam", json!(swam[s] != 0)), ("x", json!(x)), ("y", json!(y))]);
            }
            island[s] = isl;
            swam[s] = 0;
            on[s] = -1;
        }
        px[s] = x;
        py[s] = y;
    }
    if last_flood {
        // high water: families the tide has split
        split(world, &island, slots, &mut tally);
        world.log.event(vec![("what", json!("tide")), ("phase", json!("high")), ("level", json!(round_to(lvl, 3)))]);
    }
    for (n, v) in [("tally", tally), ("open", open), ("who", who), ("island", island), ("wet", wet_at), ("swam", swam),
                   ("on", on), ("gone", gone)] {
        *world.i_mut(&key(n)) = v;
    }
    *world.f_mut(&key("px")) = px;
    *world.f_mut(&key("py")) = py;
}

/// `tides.tally_split`: each parent and its young on two different islands as the last bridge
/// floods (three of them told).
fn split(world: &mut World, island: &[i64], slots: &[usize], tally: &mut [i64]) {
    let alive = world.b("alive").to_vec();
    let uid = world.i("uid").to_vec();
    let parent = world.i("parent").to_vec();
    let mut where_: std::collections::HashMap<i64, i64> = std::collections::HashMap::new();
    for &s in slots {
        if alive[s] {
            where_.insert(uid[s], island[s]);
        }
    }
    let mut told = 0;
    for &s in slots {
        if !alive[s] {
            continue;
        }
        let p = parent[s];
        if let Some(&a) = where_.get(&p) {
            let b = island[s];
            if a >= 0 && b >= 0 && a != b {
                tally[SPLITS] += 1;
                if told < 3 {
                    told += 1;
                    let (x, y) = (world.f("x")[s], world.f("y")[s]);
                    world.log.event(vec![("what", json!("split")), ("uid", json!(p)), ("young", json!(uid[s])),
                                         ("a", json!(a)), ("b", json!(b)), ("x", json!(x)), ("y", json!(y))]);
                }
            }
        }
    }
}

/// `tides.sense`: the sea on the rays that meet nothing within ``look`` metres and find water there.
pub fn sense(world: &World, slots: &[usize], view: &mut View, cfg: &Scenario) {
    if slots.is_empty() {
        return;
    }
    let g = Ground::read(world);
    let lvl = level(world, cfg, world.tick);
    let (look, width) = (cfg.get("look"), cfg.get("bridge_w"));
    let lit = 0.35 + 0.65 * world.light(world.tick);
    let (x, y) = (world.f("x"), world.f("y"));
    let rays = view.angle.len() / slots.len();
    for (i, &s) in slots.iter().enumerate() {
        for j in 0..rays {
            let a = i * rays + j;
            if !(view.dist[a] > look) {
                continue;
            }
            let qx = x[s] + look * np::cos(view.angle[a]);
            let qy = y[s] + look * np::sin(view.angle[a]);
            if !g.dry(qx, qy, width, lvl) {
                for (c, water) in WATER.iter().enumerate() {
                    let was = view.colour[3 * a + c];
                    view.colour[3 * a + c] = water * lit * view.dark[i] * 0.6 + 0.4 * was;
                }
            }
        }
    }
}

/// `tides.draw`.
pub fn draw(world: &World, cfg: &Scenario) -> Value {
    let g = Ground::read(world);
    let lvl = level(world, cfg, world.tick);
    let period = period_moments(world, cfg);
    let p = world.tick.rem_euclid(period);
    let dt = world.rules.dt;
    let food = world.f(&key("food"));
    let open = world.i(&key("open"));
    let islands: Vec<Value> = (0..g.cx.len())
        .map(|k| json!([round_to(g.cx[k], 3), round_to(g.cy[k], 3), round_to(g.cr[k], 3), round_to(food[k], 3)]))
        .collect();
    let bridges: Vec<Value> = (0..g.ba.len())
        .map(|k| json!([g.ba[k], g.bb[k], round_to(g.height[k], 4), open[k] != 0]))
        .collect();
    json!({"tides": {"level": round_to(lvl, 4), "period": cfg.get("period"), "phase": round_to(p as f64 * dt, 2),
                     "islands": islands, "bridges": bridges, "width": cfg.get("bridge_w")}})
}
