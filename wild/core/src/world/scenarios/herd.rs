//! `wild/scenarios/herd.py`'s moment: big designed beasts that come through on one route every
//! ``every`` seconds, push aside the bodies in their way, fall only to ``need`` biters within
//! ``window`` seconds (a carcass where they fall) and kick a lone biter now and then. Draws: for
//! each bite on a beast that does not fell it, ``rng.random()`` for the kick.

use cadence_core::np;
use serde_json::json;

use super::super::consts::{BITE, GUARD};
use super::super::genes::at;
use super::super::rules::Scenario;
use super::super::shared::{round_to, wrap};
use super::super::World;

const ROUTE_X: &str = "extra/herd/route_x";
const ROUTE_Y: &str = "extra/herd/route_y";
const X: &str = "extra/herd/x";
const Y: &str = "extra/herd/y";
const HEADING: &str = "extra/herd/heading";
const LEG: &str = "extra/herd/leg";
const ALIVE: &str = "extra/herd/alive";
const BIT_UID: &str = "extra/herd/bit_uid";
const BIT_AT: &str = "extra/herd/bit_at";
const NEXT: &str = "extra/herd/next";

/// The herd's arrays, held while its moment runs.
struct Herd {
    route_x: Vec<f64>,
    route_y: Vec<f64>,
    x: Vec<f64>,
    y: Vec<f64>,
    heading: Vec<f64>,
    leg: Vec<i64>,
    alive: Vec<i64>,
    bit_uid: Vec<i64>,
    bit_at: Vec<i64>,
    /// the bites a beast remembers (``bit_uid``'s columns)
    cols: usize,
}

impl Herd {
    fn read(world: &World) -> Herd {
        Herd {
            route_x: world.f(ROUTE_X).to_vec(), route_y: world.f(ROUTE_Y).to_vec(),
            x: world.f(X).to_vec(), y: world.f(Y).to_vec(), heading: world.f(HEADING).to_vec(),
            leg: world.i(LEG).to_vec(), alive: world.i(ALIVE).to_vec(),
            bit_uid: world.i(BIT_UID).to_vec(), bit_at: world.i(BIT_AT).to_vec(),
            cols: world.shape(BIT_UID).get(1).copied().unwrap_or(1),
        }
    }

    fn write(self, world: &mut World) {
        *world.f_mut(X) = self.x;
        *world.f_mut(Y) = self.y;
        *world.f_mut(HEADING) = self.heading;
        *world.i_mut(LEG) = self.leg;
        *world.i_mut(ALIVE) = self.alive;
        *world.i_mut(BIT_UID) = self.bit_uid;
        *world.i_mut(BIT_AT) = self.bit_at;
    }

    fn on(&self) -> Vec<usize> {
        (0..self.alive.len()).filter(|&i| self.alive[i] != 0).collect()
    }

    /// `_arrive`: the herd at the route's first point, in a loose file behind the leader.
    fn arrive(&mut self, world: &mut World) {
        let (dx, dy) = (self.route_x[1] - self.route_x[0], self.route_y[1] - self.route_y[0]);
        let d = np::hypot(dx, dy);
        let d = if 1e-9 > d { 1e-9 } else { d };
        for i in 0..self.x.len() {
            let back = 1.8 * i as f64;
            self.x[i] = self.route_x[0] - back * dx / d;
            self.y[i] = self.route_y[0] - back * dy / d;
            self.heading[i] = np::atan2(dy, dx);
        }
        self.leg.iter_mut().for_each(|v| *v = 1);
        self.alive.iter_mut().for_each(|v| *v = 1);
        self.bit_uid.iter_mut().for_each(|v| *v = -1);
        world.log.event(vec![("what", json!("herd")), ("arrived", json!(true)), ("x", json!(self.route_x[0])),
                             ("y", json!(self.route_y[0]))]);
    }
}

pub fn moment(world: &mut World, slots: &[usize], pain: &mut [f64], cfg: &Scenario) {
    let r = &world.rules;
    let (dt, pace, width, height) = (r.dt, r.pace, r.width, r.height);
    let (bite_cone, reach, guard, meat_lasts) = (r.bite_cone, r.reach, r.guard, r.meat_lasts);
    let health = if 1e-9 > r.health { 1e-9 } else { r.health };
    let tick = world.tick;
    let mut h = Herd::read(world);
    if h.on().is_empty() {
        if tick >= world.i(NEXT)[0] {
            h.arrive(world);
            world.i_mut(NEXT)[0] = tick + (cfg.get("every") / pace / dt) as i64;
        }
        h.write(world);
        return;
    }
    let step = cfg.get("speed") * dt;
    let last = h.route_x.len() - 1;
    for i in h.on() {
        // along the route, waypoint by waypoint
        let leg = h.leg[i] as usize;
        let (dx, dy) = (h.route_x[leg] - h.x[i], h.route_y[leg] - h.y[i]);
        let d = np::hypot(dx, dy);
        if d < step {
            if leg >= last {
                // off the ground: this beast has passed
                h.alive[i] = 0;
                continue;
            }
            h.leg[i] = leg as i64 + 1;
        }
        h.heading[i] = np::atan2(dy, dx);
        h.x[i] += step * np::cos(h.heading[i]);
        h.y[i] += step * np::sin(h.heading[i]);
    }
    if h.on().is_empty() {
        world.log.event(vec![("what", json!("herd")), ("arrived", json!(false))]);
    }
    let rad = cfg.get("radius");
    // bodies in a beast's way are pushed aside
    for i in h.on() {
        for &s in slots {
            let (sx, sy) = (world.f("x")[s], world.f("y")[s]);
            let d = np::hypot(sx - h.x[i], sy - h.y[i]);
            let rs = world.radius(s);
            let over = rad + rs - d;
            if over > 0.0 {
                let dd = if 1e-9 > d { 1e-9 } else { d };
                let (ux, uy) = ((sx - h.x[i]) / dd, (sy - h.y[i]) / dd);
                world.f_mut("x")[s] = np::clip(sx + ux * over, rs, width - rs);
                world.f_mut("y")[s] = np::clip(sy + uy * over, rs, height - rs);
                world.f_mut("bump")[s] = 1.0;
            }
        }
    }
    // bites: each animal that bites a beast in reach ahead is remembered with its moment
    let window = (cfg.get("window") / dt) as i64;
    let need = cfg.get("need") as i64;
    let biters: Vec<usize> = (0..slots.len()).filter(|&k| world.i("action")[slots[k]] == BITE).collect();
    for k in biters {
        let s = slots[k];
        let (sx, sy, sh) = (world.f("x")[s], world.f("y")[s], world.f("heading")[s]);
        let within = rad + world.radius(s) + reach;
        let mut best: Option<(usize, f64)> = None; // the first of the nearest hit
        for i in 0..h.x.len() {
            let d = np::hypot(h.x[i] - sx, h.y[i] - sy);
            let ahead = wrap(np::atan2(h.y[i] - sy, h.x[i] - sx) - sh).abs() < bite_cone;
            if h.alive[i] > 0 && ahead && d < within && best.is_none_or(|(_, b)| d < b) {
                best = Some((i, d));
            }
        }
        let Some((i, _)) = best else { continue };
        let uid = world.i("uid")[s];
        let row = i * h.cols..(i + 1) * h.cols;
        let j = match h.bit_uid[row.clone()].iter().position(|&u| u == uid) {
            Some(j) => j,
            None => {
                let at = &h.bit_at[row.clone()];
                (0..h.cols).fold(0, |m, j| if at[j] < at[m] { j } else { m })
            }
        };
        h.bit_uid[i * h.cols + j] = uid;
        h.bit_at[i * h.cols + j] = tick;
        world.log.add("herd_bites", 1);
        let fresh: Vec<i64> = row.clone()
            .filter(|&c| h.bit_uid[c] >= 0 && tick - h.bit_at[c] <= window)
            .map(|c| h.bit_uid[c])
            .collect();
        if fresh.len() as i64 >= need {
            // brought down by many at once
            h.alive[i] = 0;
            world.push_f("meat_x", h.x[i]);
            world.push_f("meat_y", h.y[i]);
            world.push_f("meat_energy", cfg.get("meat"));
            world.push_i("meat_until", tick + (meat_lasts * 3.0 / pace / dt) as i64);
            world.log.add("felled", 1);
            world.log.event(vec![("what", json!("felled")), ("by", json!(fresh)), ("x", json!(h.x[i])),
                                 ("y", json!(h.y[i]))]);
            h.bit_uid[row].iter_mut().for_each(|v| *v = -1);
            continue;
        }
        if world.rng.random() < cfg.get("kick") {
            // a beast kicks back at its biter
            let g = if world.i("action")[s] == GUARD { guard } else { 0.0 };
            let armour = world.gene(s, at::ARMOUR) + g;
            let armour = if armour < 0.95 { armour } else { 0.95 };
            let harm = cfg.get("harm") * (1.0 - armour);
            world.f_mut("life")[s] -= harm;
            pain[k] += harm / health;
            world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(round_to(harm, 3))),
                                 ("by", json!("herd")), ("x", json!(sx)), ("y", json!(sy))]);
        }
    }
    let on = h.on();
    if !on.is_empty() {
        // those that hear the hoofbeats loud decide at once
        let far = 0.5 * cfg.get("reach");
        let (x, y) = (world.f("x"), world.f("y"));
        let woken: Vec<usize> = slots
            .iter()
            .copied()
            .filter(|&s| on.iter().map(|&i| np::hypot(x[s] - h.x[i], y[s] - h.y[i])).fold(f64::INFINITY, f64::min) < far)
            .collect();
        world.wake(&woken);
    }
    h.write(world);
}
