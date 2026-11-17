//! `wild/scenarios/two_to_open.py`'s plant hook (its bite hook is the spine's `World::may_bite`):
//! a plant added to the world (a berry sprouted) is shut by the same share, one
//! ``rng.random()`` drawn.

use super::super::rules::Scenario;
use super::super::World;

/// `plant(world, k, cfg)`: ``shut``, ``first`` and ``at`` grown by one, for plant ``k`` (the
/// last), whether it is shut drawn by ``share``.
pub fn plant(world: &mut World, _k: usize, cfg: &Scenario) {
    let shut = world.rng.random() < cfg.get("share");
    world.push_b("extra/two_to_open/shut", shut);
    world.push_i("extra/two_to_open/first", -1);
    world.push_i("extra/two_to_open/at", -1_000_000_000);
}
