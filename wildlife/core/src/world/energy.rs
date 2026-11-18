//! R3.6, the energy budget (`World._phase_energy`): what a moment costs each living body (rest
//! by size, jaw and armour; legs; agility; moving; eyes and hearing; the brain's neurons and
//! records; a bite, a load, venom, a display, a young one's keep, a cold night in the open), what
//! it gained and the pain it took, healing, the counts, the tick, and the season (`_season`: at
//! winter's start every plant's fruit falls, ``rng.random(plants)`` spreading its return).
//!
//! Evolution v2's rules, each off by default: the drives (``rules.drives``: a young one near a
//! parent feels its gene ``filial``, a parent near its own young eating feels its ``care_drive``),
//! a harmed body's moment kept (``rules.hurt_rest``, ``extra/selection/harmed``), and the poison
//! moving to the next plant colour at each summer (``rules.poison_moves``).
//!
//! The arithmetic is the Python's, in its order: each array expression is written per body as
//! NumPy evaluates it, left to right, and each `np.add.at` adds in slot order.

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::{json, Value};

use super::consts::{BITE, DISPLAY, RANDOM, REST};
use super::genes::{at, COUNT, EYES};
use super::shared::{eye_fields, value};
use super::step::Scratch;
use super::World;

const PI: f64 = std::f64::consts::PI;

/// When each body was last harmed (v2's selection: ``rules.hurt_rest``).
const HARMED: &str = "extra/selection/harmed";

/// `World._phase_energy`: the energy budget, the tick, the season.
pub fn phase(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let m = m.as_ref().ok_or_else(|| Error::Missing("the moment's scratch".into()))?;
    let r = &world.rules;
    let dt = r.dt;
    let n = m.slots.len();
    let slots: Vec<usize> = m.slots.iter().map(|&s| s as usize).collect();
    let actions = &m.actions;
    // the energy budget of the moment; the eyes paid for are `World::eyes`'s, before their rays
    let (genome, mind, records) = (world.f("genome"), world.i("mind"), world.f("records"));
    let mut spent = Vec::with_capacity(n);
    for (i, &s) in slots.iter().enumerate() {
        let g = &genome[s * COUNT..(s + 1) * COUNT];
        let eyes = eye_fields(g);
        let mut row = [0.0f64; EYES];
        for (k, v) in row.iter_mut().enumerate() {
            let (range, width) = if eyes.has[k] { (eyes.range[k], eyes.width[k]) } else { (0.0, 0.0) };
            *v = range / 8.0 * (0.5 + width / 2.2);
        }
        let sensing = r.cost_eye * np::sum(&row) + r.cost_hearing * value(g, at::HEARING);
        let neurons = 128.0 + 3.0 * value(g, at::WIDTH);
        let brain = if mind[s] == RANDOM { 0.0 } else { r.cost_neuron * neurons + r.cost_record * records[s] };
        let size = m.size[i];
        let moved = m.moved[i];
        let mut cost = dt * (r.cost_rest * np::pow(size, 1.5) * (1.0 + 0.3 * value(g, at::JAW)
                                                                    + 0.5 * value(g, at::ARMOUR))
                             + r.cost_legs * m.legs[i] + r.cost_agility * m.agility[i]
                             + r.cost_move * size * (moved * moved) + sensing + brain);
        cost = cost + r.cost_bite * flag(actions[i] == BITE) + dt * r.cost_carry * m.weight[i];
        cost = cost + dt * r.venom_cost * value(g, at::VENOM) + r.display_cost * flag(actions[i] == DISPLAY);
        cost += dt * r.young_cost * flag(m.young[i]);
        spent.push(cost);
    }
    if r.care > 0.0 {  // the young that grow up at this moment
        let grown_at = (r.care / r.pace / dt) as i64;
        let (born, parent) = (world.i("born"), world.i("parent"));
        let grown = slots.iter().filter(|&&s| parent[s] >= 0 && world.tick + 1 - born[s] == grown_at).count();
        world.log.add("young_grown", grown as i64);
    }
    let dark = world.light(world.tick) < 0.3;
    let resting: Vec<usize> = (0..n).filter(|&i| actions[i] == REST && dark).collect();
    // how closed in each body resting at night is, where a count or the cold asks it
    let mut closed: Vec<f64> = Vec::new();
    if !resting.is_empty() && (world.tick.rem_euclid(25) == 0 || r.cold > 0.0) {
        let ss: Vec<usize> = resting.iter().map(|&i| slots[i]).collect();
        closed = enclosed(world, &ss);
        world.log.add("night_rest", resting.len() as i64);
        world.log.add_f("night_rest_enclosed", np::sum(&closed));
    }
    let r = &world.rules;
    if r.cold > 0.0 && dark {  // a cold night: only a body resting in shelter is spared
        let winter = 1.0 + flag(world.winter());
        let (x, y) = (world.f("x"), world.f("y"));
        let mut closed = closed.iter();  // the resting, in order: `resting` holds every one here
        for i in 0..n {
            let s = slots[i];
            let sheltered = actions[i] == REST && {
                let c = *closed.next().expect("each resting body's enclosure");
                c >= r.shelter || world.in_cave(x[s], y[s]) >= 0
            };
            spent[i] += dt * r.cold * (if sheltered { 0.0 } else { m.size[i] }) * winter;
        }
    }
    if r.hunter_spend != 1.0 {  // v2: hunters live on less between kills
        let species = world.i("species");
        for i in 0..n {
            spent[i] *= if species[slots[i]] == 1 { r.hunter_spend } else { 1.0 };
        }
    }
    let store: Vec<f64> = slots.iter().map(|&s| world.store(s)).collect();
    let (heal, health, weak) = (r.heal * dt, r.health, r.weak);
    let wakes = r.decide_every > 1 || r.rest_every > 1;
    {
        let energy = world.f_mut("energy");
        for i in 0..n {
            let s = slots[i];
            energy[s] = np::minimum(energy[s] - spent[i] + m.gained[i], store[i]);
        }
    }
    {
        let fed = world.f_mut("fed");
        for i in 0..n {
            fed[slots[i]] += np::maximum(m.gained[i], 0.0);
        }
    }
    if world.rules.drives {
        drives(world, &slots, &m.gained);
    }
    {
        let hurt = world.f_mut("hurt");
        for i in 0..n {
            hurt[slots[i]] += m.pain[i];
        }
    }
    if world.rules.hurt_rest > 0.0 && m.pain.iter().any(|&p| p > 0.0) {  // v2: a harmed body rests from breeding
        if !world.columns.contains_key(HARMED) {
            return Err(Error::Missing(HARMED.into()));
        }
        let tick = world.tick;
        let harmed = world.i_mut(HARMED);
        for i in 0..n {
            if m.pain[i] > 0.0 {
                harmed[slots[i]] = tick;
            }
        }
    }
    if wakes {
        let pained: Vec<usize> = (0..n).filter(|&i| m.pain[i] > 0.0).map(|i| slots[i]).collect();
        world.wake(&pained);
    }
    let fedenough: Vec<bool> = {
        let energy = world.f("energy");
        (0..n).map(|i| energy[slots[i]] > weak * store[i]).collect()
    };
    {
        let life = world.f_mut("life");
        for i in 0..n {
            let s = slots[i];
            if fedenough[i] {
                life[s] = np::minimum(life[s] + heal, health * m.size[i]);
            }
        }
    }
    {
        let eaten = world.f_mut("eaten");
        for i in 0..n {
            eaten[slots[i]] += np::maximum(m.gained[i], 0.0);
        }
    }
    // the counts, as `np.add.at` adds: one entry at a time, in slot order
    let (mind, species) = (world.i("mind"), world.i("species"));
    let kinds: Vec<usize> = slots.iter().map(|&s| mind[s] as usize).collect();
    let species: Vec<usize> = slots.iter().map(|&s| species[s] as usize).collect();
    let c = &mut world.log.counts;
    add_f(c, "income", (0..n).map(|i| (kinds[i], np::maximum(m.gained[i], 0.0))));
    add_f(c, "species_income", (0..n).map(|i| (species[i], np::maximum(m.gained[i], 0.0))));
    add_i(c, "species_moments", (0..n).map(|i| (species[i], 1)));
    add_f(c, "spent", (0..n).map(|i| (kinds[i], spent[i])));
    add_i(c, "moments", (0..n).map(|i| (kinds[i], 1)));
    {
        let rows = c["actions"].as_array_mut().expect("the actions' counts");
        let mut table: Vec<Vec<i64>> = rows.iter().map(|row| row.as_array().unwrap().iter().map(|v| v.as_i64().unwrap()).collect()).collect();
        for i in 0..n {
            table[kinds[i]][actions[i] as usize] += 1;
        }
        *rows = table.into_iter().map(|row| json!(row)).collect();
    }
    world.tick += 1;
    season(world);
    Ok(())
}

/// A bool as NumPy casts it into a float's arithmetic.
#[inline]
fn flag(b: bool) -> f64 {
    if b { 1.0 } else { 0.0 }
}

/// `np.add.at(counts[name], index, values)` on a float count: each value added in turn.
fn add_f(counts: &mut Value, name: &str, values: impl Iterator<Item = (usize, f64)>) {
    let entry = counts[name].as_array_mut().expect("a count the Python keeps");
    let mut v: Vec<f64> = entry.iter().map(|x| x.as_f64().unwrap()).collect();
    for (k, by) in values {
        v[k] += by;
    }
    *entry = v.into_iter().map(|x| json!(x)).collect();
}

/// `np.add.at(counts[name], index, values)` on an int count.
fn add_i(counts: &mut Value, name: &str, values: impl Iterator<Item = (usize, i64)>) {
    let entry = counts[name].as_array_mut().expect("a count the Python keeps");
    let mut v: Vec<i64> = entry.iter().map(|x| x.as_i64().unwrap()).collect();
    for (k, by) in values {
        v[k] += by;
    }
    *entry = v.into_iter().map(|x| json!(x)).collect();
}

/// `World.enclosed(slots)`: for each body, the share of eight directions around it in which a
/// stone or a rock lies within a body's length and a half (or the wall), 1 where it is closed in
/// on every side.
pub fn enclosed(world: &World, slots: &[usize]) -> Vec<f64> {
    let (bx, by, br) = world.blocks();
    let mut out = vec![0.0; slots.len()];
    if bx.is_empty() {
        return out;
    }
    let turns: [f64; 8] = std::array::from_fn(|k| k as f64 * PI / 4.0);
    let cos = turns.map(np::cos);
    let sin = turns.map(np::sin);
    let (x, y) = (world.f("x"), world.f("y"));
    let (w, h) = (world.rules.width - 0.3, world.rules.height - 0.3);
    for (k, &s) in slots.iter().enumerate() {
        let reach = 0.3 * world.gene(s, at::SIZE) + 0.6;
        let mut closed = 0usize;
        for j in 0..8 {
            let px = x[s] + reach * cos[j];
            let py = y[s] + reach * sin[j];
            let hit = (0..bx.len()).any(|b| np::hypot(px - bx[b], py - by[b]) < br[b] + 0.15);
            let edge = px < 0.3 || py < 0.3 || px > w || py > h;
            closed += (hit || edge) as usize;
        }
        out[k] = closed as f64 / 8.0;
    }
    out
}

/// `World._season`: with a year, at the first moment of winter the ripe fruit falls and every
/// plant ripens again from the end of winter on (``rng.random(plants)`` spreads it); at the
/// first moment of a year after the first, summer.
pub fn season(world: &mut World) {
    let r = &world.rules;
    if r.year <= 0.0 {
        return;
    }
    let moments = world.year_moments();
    let at = (world.tick + world.season_shift).rem_euclid(moments);
    let start = ((1.0 - r.winter) * moments as f64).round_ties_even() as i64;
    if at == start {
        let end = world.tick + (moments - start);
        let (regrow, pace, dt) = (r.regrow, r.pace, r.dt);
        let plants = world.f("plant_x").len();
        let draw: Vec<f64> = (0..plants).map(|_| world.rng.random()).collect();
        let spread: Vec<i64> = draw.iter().map(|&u| (u * regrow / pace / dt) as i64).collect();
        let fruiting = world.rules.winter_fruit;  // v2: a share of the plants fruits on through winter
        let ripe = world.i_mut("plant_ripe_at");
        for (k, v) in ripe.iter_mut().enumerate() {
            if !(fruiting > 0.0 && draw[k] < fruiting) {
                *v = (*v).max(end + spread[k]);
            }
        }
        let kind: Vec<usize> = world.i("plant_kind").iter().map(|&k| k as usize).collect();
        let full: Vec<f64> = kind.iter().map(|&k| world.rules.plant_energy[k]).collect();
        world.f_mut("plant_energy").copy_from_slice(&full);
        world.log.event(vec![("what", json!("winter"))]);
    } else if at == 0 && world.tick > 0 {
        world.log.event(vec![("what", json!("summer"))]);
        let full = world.rules.plant_poison.clone();
        let top = full.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        if world.rules.poison_grace != 0.0 && top > 0.0 && (world.tick + world.season_shift).div_euclid(moments) == 1 {
            world.set_f("poison", full);  // the grace year is over: the poison at its full harm
        }
        if world.rules.poison_moves {  // v2: last year's safe colour may be this year's poison
            let poison = world.f_mut("poison");
            if !poison.is_empty() {
                poison.rotate_right(1);  // np.roll(poison, 1)
            }
            let kinds = poison.clone();
            world.log.event(vec![("what", json!("poison")), ("kinds", json!(kinds))]);
        }
    }
}

/// `World.youth()`: the seconds a young one is young (the filial drive, watching):
/// ``youth_span``, else its maturity.
fn youth(world: &World) -> f64 {
    let r = &world.rules;
    (if r.youth_span > 0.0 { r.youth_span } else { r.maturity }) / r.pace
}

/// `World._drives(slots, gained)`: the drives in the genes, felt at the moment's end with the
/// food. A young one within ``filial_reach`` of a parent (its bearer, then its second parent,
/// each found among the living by its uid) feels its gene ``filial``; a parent within
/// ``care_reach`` of its own young feels its ``care_drive`` times the food the young one gained,
/// over 8.
fn drives(world: &mut World, slots: &[usize], gained: &[f64]) {
    let r = &world.rules;
    let (dt, filial_reach, care_reach) = (r.dt, r.filial_reach, r.care_reach);
    let span = youth(world);
    let young: Vec<usize> = {
        let (born, parent) = (world.i("born"), world.i("parent"));
        (0..slots.len())
            .filter(|&i| parent[slots[i]] >= 0 && ((world.tick - born[slots[i]]) as f64 * dt) < span)
            .collect()
    };
    if young.is_empty() {
        return;
    }
    let slot_of: std::collections::HashMap<i64, usize> = {
        let (alive, uid) = (world.b("alive"), world.i("uid"));
        (0..alive.len()).filter(|&s| alive[s]).map(|s| (uid[s], s)).collect()
    };
    for i in young {
        let y = slots[i];
        let food = np::maximum(gained[i], 0.0);
        let mut near = false;
        for uid in [world.i("parent")[y], world.i("parent2")[y]] {
            let Some(&p) = slot_of.get(&uid) else { continue };
            let (x, yy) = (world.f("x"), world.f("y"));
            let d = np::hypot(x[p] - x[y], yy[p] - yy[y]);
            near = near || d < filial_reach;
            if food > 0.0 && d < care_reach {
                let care = world.gene(p, at::CARE_DRIVE);
                world.f_mut("joy")[p] += care * food / 8.0;
            }
        }
        if near {
            let filial = world.gene(y, at::FILIAL);
            world.f_mut("joy")[y] += filial;
        }
    }
}
