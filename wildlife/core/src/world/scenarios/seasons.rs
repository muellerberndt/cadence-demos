//! `wild/scenarios/seasons.py`: in winter one plant colour turns poisonous, in summer it is
//! wholesome again. No draw.

use super::super::rules::Scenario;
use super::super::World;
use crate::senses::remainder;

/// `winter(world, cfg)`: the scenario's own year (``year`` seconds, its last ``winter`` share).
pub fn winter(world: &World, cfg: &Scenario) -> bool {
    let t = world.tick as f64 * world.rules.dt;
    let year = cfg.get("year");
    remainder(t, year) >= (1.0 - cfg.get("winter")) * year
}

/// `moment`: the poison of the scenario's plant kind set by the season.
pub fn moment(world: &mut World, cfg: &Scenario) {
    let harm = if winter(world, cfg) { cfg.get("harm") } else { 0.0 };
    world.f_mut("poison")[cfg.get("kind") as usize] = harm;
}
