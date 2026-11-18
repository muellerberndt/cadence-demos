//! Phase bites (`World._phase_bites`, R3.2): held food eaten, food on the ground (a nut opens
//! only to a second biter within ``nut_window``), the young leaving the biters, then plants,
//! meat and bodies bitten in a drawn order (`rng.permutation`; an eaten-up plant draws its
//! regrowth). A bite with nothing to eat in reach lands on a body (`_attack`). The arithmetic
//! and the draws are the Python's, in its order.

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::{json, Value};

use super::consts::{BERRY, BITE, CHUNK, GUARD, NUT};
use super::genes::at;
use super::shared::{round_to, wrap};
use super::step::Scratch;
use super::World;

/// Python's ``min(a, b)``: ``b`` only where it is smaller.
#[inline]
pub(crate) fn py_min(a: f64, b: f64) -> f64 {
    if b < a { b } else { a }
}

/// Python's ``max(a, b)``: ``b`` only where it is larger.
#[inline]
pub(crate) fn py_max(a: f64, b: f64) -> f64 {
    if b > a { b } else { a }
}

/// A side of a distance longer than this share of a reach puts it surely out of reach: `hypot`
/// is never shorter than a side by a relative 1e-9.
pub(crate) const SURE: f64 = 1.0 + 1e-9;

/// A slot's place in the moment's scratch (``World._index``), or none.
fn index_of(slots: &[usize], cap: usize) -> Vec<usize> {
    let mut index = vec![usize::MAX; cap];
    for (i, &s) in slots.iter().enumerate() {
        index[s] = i;
    }
    index
}

/// `World._phase_bites`.
pub fn bites(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let m = m.as_mut().ok_or_else(|| Error::Missing("the scratch movement leaves".into()))?;
    let r = world.rules.clone();
    let dt = r.dt;
    let tick = world.tick;
    let slots: Vec<usize> = m.slots.iter().map(|&s| s as usize).collect();
    let n = slots.len();
    let ripe: Vec<usize> = world.i("plant_ripe_at").iter().enumerate()
        .filter(|(_, &t)| t <= tick).map(|(p, _)| p).collect();
    let mut biters: Vec<usize> = (0..n).filter(|&b| m.actions[b] == BITE).collect();
    let index = index_of(&slots, world.b("alive").len());
    let (plant_share, meat_share): (Vec<f64>, Vec<f64>) = slots.iter().map(|&s| world.diet(s)).unzip();
    let mut eaten = vec![false; world.i("item_kind").len()];
    let winter = world.winter() as i64;

    // a body holding food eats it
    for b in biters.clone() {
        let s = slots[b];
        let h = world.i("holding")[s];
        if h < 0 {
            continue;
        }
        let h = h as usize;
        let kind = world.i("item_kind")[h];
        if kind != BERRY && kind != CHUNK {
            continue;
        }
        world.log.add("eaten_held", 1);
        world.log.add("eaten_stored_in_winter", winter);
        let food = world.f("item_energy")[h];
        m.gained[b] += food * if kind == BERRY { plant_share[b] } else { meat_share[b] };
        eaten[h] = true;
        world.i_mut("holding")[s] = -1;
        world.i_mut("item_by")[h] = -1;
        let uid = world.i("uid")[s];
        world.log.event(vec![("what", json!("eat")), ("uid", json!(uid)), ("kind", json!(-2)),
                             ("poison", json!(false)), ("x", json!(m.x[b])), ("y", json!(m.y[b]))]);
        biters.retain(|&v| v != b);
    }

    // food on the ground, in reach ahead
    let loose: Vec<usize> = {
        let (by, kind) = (world.i("item_by"), world.i("item_kind"));
        (0..kind.len()).filter(|&h| by[h] < 0 && (kind[h] <= CHUNK || kind[h] == NUT) && !eaten[h]).collect()
    };
    for b in biters.clone() {
        if loose.is_empty() {
            break;
        }
        let reach = m.radius[b] + r.reach + 0.3;
        let found = {
            let (ix, iy) = (world.f("item_x"), world.f("item_y"));
            loose.iter().copied().find(|&h| {
                let (dx, dy) = (ix[h] - m.x[b], iy[h] - m.y[b]);
                !eaten[h] && dx.abs() <= reach * SURE && dy.abs() <= reach * SURE && np::hypot(dx, dy) < reach
                    && wrap(np::atan2(dy, dx) - m.heading[b]).abs() < r.bite_cone
            })
        };
        let Some(h) = found else { continue };
        let s = slots[b];
        if world.i("item_kind")[h] == NUT {  // a nut opens only to a second animal within the window
            biters.retain(|&v| v != b);
            let window = (r.nut_window / dt) as i64;
            let first = world.i("nut_first")[h];
            let opens = first >= 0 && first != s as i64 && world.b("alive")[first as usize]
                && tick - world.i("nut_at")[h] <= window;
            let (hx, hy) = (world.f("item_x")[h], world.f("item_y")[h]);
            let uid = world.i("uid")[s];
            if opens {
                let first = first as usize;
                let share = 0.5 * world.f("item_energy")[h];
                m.gained[b] += share * plant_share[b];
                if index[first] != usize::MAX {
                    let k = index[first];
                    m.gained[k] += share * plant_share[k];
                } else {
                    let store = world.store(first);
                    let e = &mut world.f_mut("energy")[first];
                    *e = py_min(*e + share, store);
                    world.f_mut("fed")[first] += share;
                }
                eaten[h] = true;
                world.log.add("nuts_opened", 1);
                let partner = world.i("uid")[first];
                world.log.event(vec![("what", json!("eat")), ("uid", json!(uid)), ("kind", json!(-3)),
                                     ("partner", json!(partner)), ("poison", json!(false)),
                                     ("x", json!(hx)), ("y", json!(hy))]);
            } else {
                world.i_mut("nut_first")[h] = s as i64;
                world.i_mut("nut_at")[h] = tick;
                world.log.add("nuts_tried", 1);
                world.log.event(vec![("what", json!("nut")), ("uid", json!(uid)), ("item", json!(h)),
                                     ("x", json!(hx)), ("y", json!(hy))]);
            }
            continue;
        }
        let food = world.f("item_energy")[h];
        world.log.add("eaten_from_ground", 1);
        world.log.add("eaten_stored_in_winter", winter);
        let kind = world.i("item_kind")[h];
        m.gained[b] += food * if kind == BERRY { plant_share[b] } else { meat_share[b] };
        eaten[h] = true;
        let uid = world.i("uid")[s];
        let (hx, hy) = (world.f("item_x")[h], world.f("item_y")[h]);
        world.log.event(vec![("what", json!("eat")), ("uid", json!(uid)), ("kind", json!(-2)),
                             ("poison", json!(false)), ("x", json!(hx)), ("y", json!(hy))]);
        biters.retain(|&v| v != b);
    }
    world.remove_items(&eaten);

    // the young bite no plant, no meat, no body
    if m.young.iter().any(|&y| y) {
        biters.retain(|&b| !m.young[b]);
    }
    if biters.is_empty() {
        return Ok(());
    }
    let nr = ripe.len();
    let (fx, fy): (Vec<f64>, Vec<f64>) = {
        let (px, py) = (world.f("plant_x"), world.f("plant_y"));
        let mut fx: Vec<f64> = ripe.iter().map(|&p| px[p]).collect();
        let mut fy: Vec<f64> = ripe.iter().map(|&p| py[p]).collect();
        fx.extend_from_slice(world.f("meat_x"));
        fy.extend_from_slice(world.f("meat_y"));
        (fx, fy)
    };
    let rad: Vec<f64> = slots.iter().map(|&s| world.radius(s)).collect();  // `radius(others)`
    let order = world.rng.permutation(biters.len());  // who bites first is a draw
    let mut near = vec![0.0f64; fx.len()];
    for o in order {
        let b = biters[o as usize];
        let s = slots[b];
        if fx.is_empty() {
            attack(world, s, m.strength[b], m.heading[b], m.x[b], m.y[b], m.radius[b], &mut m.pain, &mut m.gained, &slots, &index, &rad);
            continue;
        }
        let reach = m.radius[b] + r.reach + 0.3;
        let mut any = false;
        {
            // each food's distance, whether it lies ahead, ripe or left; where a food is surely
            // out of reach (a side alone longer, hypot never under it) or not near, the rest is
            // not computed: no other value is read
            let (ripe_at, meat) = (world.i("plant_ripe_at"), world.f("meat_energy"));
            let far = reach * SURE;
            for k in 0..fx.len() {
                near[k] = f64::INFINITY;
                let (ddx, ddy) = (fx[k] - m.x[b], fy[k] - m.y[b]);
                if ddx.abs() > far || ddy.abs() > far {
                    continue;
                }
                let d = np::hypot(ddx, ddy);
                let can = d < reach && if k < nr { ripe_at[ripe[k]] <= tick } else { meat[k - nr] > 0.0 };
                if !can {
                    continue;
                }
                if wrap(np::atan2(ddy, ddx) - m.heading[b]).abs() < r.bite_cone {
                    any = true;
                    near[k] = d;
                }
            }
        }
        if !any {
            attack(world, s, m.strength[b], m.heading[b], m.x[b], m.y[b], m.radius[b], &mut m.pain, &mut m.gained, &slots, &index, &rad);
            continue;
        }
        let k = np::argmin(&near);
        let bite = r.bite * m.size[b] * m.strength[b];
        if k < nr && !world.may_bite(s, ripe[k]) {
            continue;
        }
        let uid = world.i("uid")[s];
        if k < nr {
            let p = ripe[k];
            let kind = world.i("plant_kind")[p] as usize;
            let took = py_min(bite, world.f("plant_energy")[p]);
            world.f_mut("plant_energy")[p] -= took;
            if world.f("plant_energy")[p] <= 1e-9 {
                let wait = world.regrow() * (0.5 + world.rng.random());
                world.i_mut("plant_ripe_at")[p] = tick + 1 + (wait / dt) as i64;
                world.f_mut("plant_energy")[p] = r.plant_energy[kind];
            }
            let harm = world.f("poison")[kind];
            let mind = world.i("mind")[s] as usize;
            if harm > 0.0 {
                m.gained[b] -= harm;
                if r.poison_feeds {  // v2: a cost, not a famine: the bite's food, less the harm
                    m.gained[b] += took * plant_share[b];
                }
                m.pain[b] += r.pain;
                world.i_mut("sick_until")[s] = tick + (r.sick / dt) as i64;
                world.log.add_at("poisoned", &[mind], 1.0);
            } else {
                m.gained[b] += took * plant_share[b];
            }
            world.log.add_at("bites", &[mind, kind], 1.0);
            world.log.event(vec![("what", json!("eat")), ("uid", json!(uid)), ("kind", json!(kind)),
                                 ("poison", json!(harm > 0.0)), ("x", json!(fx[k])), ("y", json!(fy[k]))]);
        } else {
            let j = k - nr;
            let took = py_min(bite, world.f("meat_energy")[j]);
            world.f_mut("meat_energy")[j] -= took;
            m.gained[b] += took * meat_share[b];
            world.log.event(vec![("what", json!("eat")), ("uid", json!(uid)), ("kind", json!(-1)),
                                 ("poison", json!(false)), ("x", json!(fx[k])), ("y", json!(fy[k]))]);
        }
    }
    Ok(())
}

/// `World._attack`: a bite with no food in reach lands on the nearest living body in front; with
/// ``nursing`` a young one's bite on its own parent takes milk (`_nurses`), and with
/// ``attack_cost`` a fight costs the biter. ``rad`` holds each slot's radius in the scratch's
/// order.
#[allow(clippy::too_many_arguments)]
fn attack(world: &mut World, s: usize, strength: f64, heading: f64, x: f64, y: f64, radius: f64,
          pain: &mut [f64], gained: &mut [f64], slots: &[usize], index: &[usize], rad: &[f64]) {
    let r = &world.rules;
    let (alive, wx, wy) = (world.b("alive"), world.f("x"), world.f("y"));
    // np.where(can, d, inf).argmin() where any can: the first smallest distance of those that
    // can; a body surely out of reach (a side alone longer) or not near is not looked at further
    let mut best = usize::MAX;
    let mut low = f64::INFINITY;
    for (i, &o) in slots.iter().enumerate() {
        if o == s || !alive[o] {
            continue;
        }
        let lim = radius + rad[i] + r.reach;
        let (dx, dy) = (wx[o] - x, wy[o] - y);
        if dx.abs() > lim * SURE || dy.abs() > lim * SURE {
            continue;
        }
        let d = np::hypot(dx, dy);
        let nearer = d < lim && (best == usize::MAX || d < low);
        if !nearer {
            continue;
        }
        if wrap(np::atan2(dy, dx) - heading).abs() < r.bite_cone {
            low = d;
            best = o;
        }
    }
    if best == usize::MAX {
        return;
    }
    let v = best;
    let (guard, damage, venom_harm, sick, dt, health) = (r.guard, r.damage, r.venom_harm, r.sick, r.dt, r.health);
    let attack_cost = r.attack_cost;
    if r.nursing > 0.0 && nurses(world, s, v, gained, index) {
        return;
    }
    if world.i("mate")[s] == v as i64 {  // a bite on its partner breaks the courtship off
        world.i_mut("mate")[s] = -1;
        world.i_mut("mate")[v] = -1;
        world.log.add("broken", 1);
    }
    let armour = py_min(0.95, world.gene(v, at::ARMOUR) + if world.i("action")[v] == GUARD { guard } else { 0.0 });
    let mut harm = damage * world.gene(s, at::SIZE) * world.gene(s, at::JAW) * strength * (1.0 - armour);
    let venom = world.gene(s, at::VENOM);
    if venom > 0.0 {  // venom: more harm, and the bitten body sickens
        harm += venom_harm * venom * (1.0 - armour);
        let until = world.tick + (sick * venom / dt) as i64;
        let su = &mut world.i_mut("sick_until")[v];
        *su = (*su).max(until);
    }
    world.f_mut("life")[v] -= harm;
    pain[index[v]] += harm / py_max(health, 1e-9);
    world.log.add("attacks", 1);
    if world.columns.contains_key("extra/tally/by") {  // the last that bit it: its kill if it dies of it
        let us = world.i("uid")[s];
        world.i_mut("extra/tally/by")[v] = us;
    }
    if super::life::lineages_apart(world, s, v) {  // a bite across species
        let (us, uv) = (world.i("uid")[s], world.i("uid")[v]);
        let (ls, lv) = (world.i("extra/lineage/of")[s], world.i("extra/lineage/of")[v]);
        let killed = world.f("life")[v] <= 0.0;
        let (vx, vy) = (world.f("x")[v], world.f("y")[v]);
        world.log.event(vec![("what", json!("raid")), ("uid", json!(us)), ("victim", json!(uv)), ("by", json!(ls)),
                             ("on", json!(lv)), ("killed", json!(killed)), ("x", json!(vx)), ("y", json!(vy))]);
    }
    if attack_cost > 0.0 {  // a fight costs the biter too
        world.f_mut("energy")[s] -= attack_cost;
    }
    let (us, uv) = (world.i("uid")[s], world.i("uid")[v]);
    let (vx, vy) = (world.f("x")[v], world.f("y")[v]);
    let shown = round_to(harm, 3);
    world.log.event(vec![("what", json!("attack")), ("uid", json!(us)), ("victim", json!(uv)),
                         ("harm", json!(shown)), ("x", json!(vx)), ("y", json!(vy))]);
    world.log.event(vec![("what", json!("hurt")), ("uid", json!(uv)), ("harm", json!(shown)),
                         ("by", Value::from("bite")), ("x", json!(vx)), ("y", json!(vy))]);
}


/// `World._nurses`: a young one (younger than `youth`) biting its own parent, bearer or second,
/// takes milk and does no harm: up to ``nursing`` energy, no more than the parent holds above
/// ``nurse_keep`` of its store. Gives whether it nursed.
fn nurses(world: &mut World, s: usize, v: usize, gained: &mut [f64], index: &[usize]) -> bool {
    let (parent, parent2, uv) = (world.i("parent")[s], world.i("parent2")[s], world.i("uid")[v]);
    if (uv != parent && uv != parent2) || parent < 0 {
        return false;
    }
    let r = &world.rules;
    if ((world.tick - world.i("born")[s]) as f64) * r.dt >= world.youth() {
        return false;
    }
    let (nursing, keep) = (r.nursing, r.nurse_keep);
    let milk = py_min(nursing, py_max(0.0, world.f("energy")[v] - keep * world.store(v)));
    if milk > 0.0 {
        world.f_mut("energy")[v] -= milk;
        gained[index[s]] += milk;  // eaten: the young's body feels it as food
    }
    let us = world.i("uid")[s];
    let (x, y) = (world.f("x")[s], world.f("y")[s]);
    world.log.event(vec![("what", json!("nursed")), ("uid", json!(us)), ("young", json!(us)), ("parent", json!(uv)),
                         ("energy", json!(round_to(milk, 4))), ("x", json!(x)), ("y", json!(y))]);
    true
}


