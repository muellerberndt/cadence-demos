//! `wild/scenarios/hazards.py`: fixed patches and wandering ones; a body inside one loses
//! energy and feels pain every moment it stays. Draws: ``rng.normal(0, 0.3)`` for each wanderer
//! (in their order) as their headings turn.

use cadence_core::np;
use serde_json::json;

use super::super::rules::Scenario;
use super::super::World;

const SPOTS: &str = "extra/hazards/spots";
const MOVING: &str = "extra/hazards/moving";
const HEADING: &str = "extra/hazards/heading";

pub fn moment(world: &mut World, slots: &[usize], gained: &mut [f64], pain: &mut [f64], cfg: &Scenario) {
    let (dt, width, height) = (world.rules.dt, world.rules.width, world.rules.height);
    let moving: Vec<usize> = world.f(MOVING).iter().enumerate().filter(|(_, &v)| v > 0.0).map(|(k, _)| k).collect();
    if !moving.is_empty() {
        let turns: Vec<f64> = moving.iter().map(|_| world.rng.normal(0.0, 0.3)).collect();
        let heading = world.f_mut(HEADING);
        for (&k, &t) in moving.iter().zip(&turns) {
            heading[k] += t;
        }
        let heading: Vec<f64> = world.f(HEADING).to_vec();
        let step = cfg.get("speed") * dt;
        let spots = world.f_mut(SPOTS);
        for &k in &moving {
            spots[3 * k] = np::clip(spots[3 * k] + step * np::cos(heading[k]), 1.0, width - 1.0);
        }
        for &k in &moving {
            spots[3 * k + 1] = np::clip(spots[3 * k + 1] + step * np::sin(heading[k]), 1.0, height - 1.0);
        }
    }
    let spots = world.f(SPOTS);
    let (x, y) = (world.f("x"), world.f("y"));
    let inside: Vec<usize> = (0..slots.len())
        .filter(|&i| {
            let s = slots[i];
            (0..spots.len() / 3).any(|k| np::hypot(x[s] - spots[3 * k], y[s] - spots[3 * k + 1]) < spots[3 * k + 2])
        })
        .collect();
    let (damage, hurt) = (cfg.get("damage"), cfg.get("pain"));
    let (lost, felt) = (damage * dt, hurt * dt);
    for &i in &inside {
        gained[i] -= lost;
    }
    for &i in &inside {
        pain[i] += felt;
    }
    if world.tick.rem_euclid(5) == 0 {
        // a hurt the page can show, once a second
        for &i in &inside {
            let s = slots[i];
            let (uid, sx, sy) = (world.i("uid")[s], world.f("x")[s], world.f("y")[s]);
            world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(damage)),
                                 ("by", json!("hazard")), ("x", json!(sx)), ("y", json!(sy))]);
        }
    }
}
