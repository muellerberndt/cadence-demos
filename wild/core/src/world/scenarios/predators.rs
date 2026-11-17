//! `wild/scenarios/predators.py`: designed hunters, no Cadence brain. Each walks toward the
//! nearest animal it sees, bites one within reach and rests after; with none in sight it lies in
//! wait in tall grass, or wanders. Draws: ``rng.normal(0, 0.4)`` for a hunter that wanders, in
//! the hunters' order.

use cadence_core::np;
use serde_json::json;

use super::super::genes::at;
use super::super::rules::Scenario;
use super::super::World;

const X: &str = "extra/predators/x";
const Y: &str = "extra/predators/y";
const HEADING: &str = "extra/predators/heading";
const UNTIL: &str = "extra/predators/until";

pub fn moment(world: &mut World, slots: &[usize], gained: &mut [f64], pain: &mut [f64], cfg: &Scenario) {
    let (dt, width, height) = (world.rules.dt, world.rules.width, world.rules.height);
    let (mut px, mut py) = (world.f(X).to_vec(), world.f(Y).to_vec());
    let (mut heading, mut until) = (world.f(HEADING).to_vec(), world.i(UNTIL).to_vec());
    let step = cfg.get("speed") * dt;
    for k in 0..px.len() {
        if world.tick < until[k] {
            continue;
        }
        let (x, y) = (world.f("x"), world.f("y"));
        let d: Vec<f64> = slots.iter().map(|&s| np::hypot(x[s] - px[k], y[s] - py[k])).collect();
        let within = cfg.get("sight") * sight(world);
        let mut j: Option<usize> = None; // the first of the nearest seen
        for (i, &v) in d.iter().enumerate() {
            if v < within && j.is_none_or(|j| v < d[j]) {
                j = Some(i);
            }
        }
        if let Some(j) = j {
            let s = slots[j];
            heading[k] = np::atan2(y[s] - py[k], x[s] - px[k]);
            if d[j] < 0.5 + 0.3 * world.gene(s, at::SIZE) {
                let (damage, hurt) = (cfg.get("damage"), cfg.get("pain"));
                gained[j] -= damage;
                pain[j] += hurt;
                until[k] = world.tick + (cfg.get("rest") / dt) as i64;
                let (uid, sx, sy) = (world.i("uid")[s], x[s], y[s]);
                world.log.event(vec![("what", json!("hunted")), ("uid", json!(uid)), ("x", json!(sx)), ("y", json!(sy))]);
                world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(damage)),
                                     ("by", json!("hunter")), ("x", json!(sx)), ("y", json!(sy))]);
                continue;
            }
        } else {
            // nothing in sight: it lies in wait in tall grass, or wanders to find some
            if world.in_grass(px[k], py[k]) {
                continue;
            }
            heading[k] += world.rng.normal(0.0, 0.4);
        }
        px[k] = np::clip(px[k] + step * np::cos(heading[k]), 0.5, width - 0.5);
        py[k] = np::clip(py[k] + step * np::sin(heading[k]), 0.5, height - 0.5);
    }
    *world.f_mut(X) = px;
    *world.f_mut(Y) = py;
    *world.f_mut(HEADING) = heading;
    *world.i_mut(UNTIL) = until;
}

/// `World.sight()`: the share of their reach the eyes see by the light (the sense pass's, kept
/// here until it lands).
fn sight(world: &World) -> f64 {
    let r = &world.rules;
    r.night_sight + (1.0 - r.night_sight) * world.light(world.tick)
}
