//! The scenarios' moment (`World._phase_scenarios`, `wild/scenarios/`): each scenario's
//! `moment` hook in the order the rules name them, and the plant hooks a sprouting calls
//! (`World::planted`; the bite hook, `World::may_bite`, is the spine's; the sense hooks are the
//! sense pass's). A scenario's state is its `extra/<name>/<key>` arrays; its setup runs where the
//! world is made, in Python. Each module's docstring gives its draws; the ports draw them in
//! that order.

pub mod arena;
pub mod feast;
pub mod hazards;
pub mod herd;
pub mod labyrinth;
pub mod predators;
pub mod seasons;
pub mod talk;
pub mod tides;
pub mod tornado;
pub mod two_to_open;

use cadence_core::state::Error;

use super::step::Scratch;
use super::World;

/// `World._phase_scenarios`: the moment hooks, in the rules' order, on the moment's living
/// slots, their energy gained and their pain.
pub fn phase(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let m = m.as_mut().ok_or_else(|| Error::Missing("the moment's scratch".into()))?;
    let slots: Vec<usize> = m.slots.iter().map(|&s| s as usize).collect();
    for k in 0..world.rules.scenarios.len() {
        let cfg = world.rules.scenarios[k].clone();
        match cfg.name.as_str() {
            "hazards" => hazards::moment(world, &slots, &mut m.gained, &mut m.pain, &cfg),
            "seasons" => seasons::moment(world, &cfg),
            "predators" => predators::moment(world, &slots, &mut m.gained, &mut m.pain, &cfg),
            "tornado" => tornado::moment(world, &slots, &mut m.pain, &cfg),
            "herd" => herd::moment(world, &slots, &mut m.pain, &cfg),
            "feast" => feast::moment(world, &slots, &mut m.pain, &cfg),
            "tides" => tides::moment(world, &slots, &mut m.gained, &mut m.pain, &cfg),
            "arena" => arena::moment(world, &slots, &cfg),
            "labyrinth" => labyrinth::moment(world, &slots, &mut m.pain, &cfg),
            "darkness" | "two_to_open" | "taught_words" | "born_calls" => {} // no moment hook
            name => return Err(Error::Missing(format!("the scenario {name}"))),
        }
    }
    Ok(())
}

impl World {
    /// `World._on_land(x, y)`: whether a body may be put at a place: every scenario with a
    /// ``land`` hook agrees (tides' sea is not).
    pub fn on_land(&self, x: f64, y: f64) -> bool {
        for cfg in &self.rules.scenarios {
            let ok = match cfg.name.as_str() {
                "tides" if self.columns.contains_key("extra/tides/cx") => tides::land(self, x, y, cfg),
                _ => true,
            };
            if !ok {
                return false;
            }
        }
        true
    }

    /// `World._planted(k)`: plant ``k`` added to the world (a berry sprouted); each scenario's
    /// plant hook, in the rules' order (two_to_open's alone has one, with one draw).
    pub fn planted(&mut self, k: usize) {
        for i in 0..self.rules.scenarios.len() {
            if self.rules.scenarios[i].name == "two_to_open" {
                let cfg = self.rules.scenarios[i].clone();
                two_to_open::plant(self, k, &cfg);
            }
        }
    }
}
