//! R3.3, things on the ground (`World._phase_things`): grab and drop (`_grab_and_drop`: a small
//! stone dropped in grass sinks and leaves a pit, food set down before another is a gift
//! (`_gift`) and feeds a young one at once, food carried far is counted, a berry picked from a
//! ripe plant or a chunk torn from a carcass), kicks (`_kick`: a sign knocked over, a small stone
//! sent flying), stones in flight (`_fly`: a body hit, a sign hit), displays (`_display`), signs
//! set (`_mark`), read (`_read`) and weathered (`_weather`), berries that sprout (`_sprout`), and
//! rot (`_rot`).
//!
//! The arithmetic is the Python's, in its order; where the Python takes a builtin `min` or `max`
//! of two floats, the first is kept unless the second is strictly smaller (larger), as Python
//! keeps it. A plant picked bare draws ``rng.random()`` once, for its regrowth; a berry that
//! sprouts in a two_to_open world draws ``rng.random()`` once, whether the new plant is shut. A
//! sign read is heard by the ear (`ear::ear`, in no one's voice: ``Voice()``).

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::json;

use super::consts::{
    BERRY, CHUNK, DISPLAY, DROP, GRAB, GUARD, HEARD, ITEMS, ITEM_RADIUS, ITEM_WEIGHT, KICK, MARK, NOTES, NUT,
    PEBBLE, SIGN_RADIUS, STONE,
};
use super::genes::at;
use super::ear::{self, Voice};
use super::shared::{circular, round_to, wrap};
use super::step::Scratch;
use super::World;

const NOTES_U: usize = NOTES as usize;
const HEARD_U: usize = HEARD as usize;

/// `World._phase_things`: grab and drop, kicks, flying stones, displays, signs, sprouting, rot.
pub fn phase(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let m = m.as_mut().ok_or_else(|| Error::Missing("the moment's scratch".into()))?;
    let slots: Vec<usize> = m.slots.iter().map(|&s| s as usize).collect();
    let mut index = vec![None; world.b("alive").len()];  // a slot's place in the scratch
    for (i, &s) in slots.iter().enumerate() {
        index[s] = Some(i);
    }
    grab_and_drop(world, &slots, &m.actions, &m.x, &m.y, &m.heading, &m.radius)?;
    let force: Vec<f64> = m.size.iter().zip(&m.strength).map(|(a, b)| a * b).collect();
    kick(world, &slots, &m.actions, &m.x, &m.y, &m.heading, &m.radius, &force);
    fly(world, &slots, &index, &mut m.pain);
    display(world, &slots, &m.actions);
    mark(world, &slots, &m.actions)?;
    read(world, &slots)?;
    weather(world);
    sprout(world);
    rot(world);
    Ok(())
}

// -- grab and drop -----------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq)]
enum Found {
    Item,
    Plant,
    Meat,
}

/// The nearest of ``places`` within ``reach`` ahead of a body (and ``open``), as `np.where(ok,
/// d, inf).argmin()` finds it: the first of the nearest; with its distance.
fn nearest(places: impl Iterator<Item = (usize, f64, f64, bool)>, x: f64, y: f64, heading: f64, reach: f64,
           cone: f64) -> Option<(usize, f64)> {
    let mut best: Option<(usize, f64)> = None;
    for (id, px, py, open) in places {
        let (dx, dy) = (px - x, py - y);
        let d = np::hypot(dx, dy);
        let ok = d < reach && wrap(np::atan2(dy, dx) - heading).abs() < cone && open;
        if ok && best.is_none_or(|(_, low)| d < low) {
            best = Some((id, d));
        }
    }
    best
}

/// `_grab_and_drop`: DROP sets the held thing down in front of the body; GRAB with nothing held
/// takes the nearest thing in reach ahead (a berry, chunk, small stone or nut on the ground, a
/// berry picked from a ripe plant, a chunk torn from a carcass).
fn grab_and_drop(world: &mut World, slots: &[usize], actions: &[i64], x: &[f64], y: &[f64], heading: &[f64],
                 radius: &[f64]) -> Result<(), Error> {
    let (width, height, pits) = (world.rules.width, world.rules.height, world.rules.pits);
    let mut fed_items: Vec<usize> = Vec::new();
    for i in 0..slots.len() {
        if actions[i] != DROP {
            continue;
        }
        let s = slots[i];
        let h = world.i("holding")[s];
        if h < 0 {
            continue;
        }
        let h = h as usize;
        world.i_mut("holding")[s] = -1;
        world.i_mut("item_by")[h] = -1;
        let kind = world.i("item_kind")[h];
        let gap = radius[i] + ITEM_RADIUS[kind as usize] + 0.05;
        let ix = np::clip(x[i] + gap * np::cos(heading[i]), 0.2, width - 0.2);
        let iy = np::clip(y[i] + gap * np::sin(heading[i]), 0.2, height - 0.2);
        world.f_mut("item_x")[h] = ix;
        world.f_mut("item_y")[h] = iy;
        world.log.add("drops", 1);
        let tick = world.tick;
        world.i_mut("item_at")[h] = tick;
        let uid = world.i("uid")[s];
        if pits && kind == PEBBLE && world.in_grass(ix, iy) {
            world.push_f("pit_x", ix);  // it sinks: a pit is left
            world.push_f("pit_y", iy);
            world.push_b("pit_full", false);
            world.f_mut("item_energy")[h] = -1.0;  // marked to go
            world.log.add("pits", 1);
            world.log.event(vec![("what", json!("pit")), ("uid", json!(uid)), ("x", json!(ix)), ("y", json!(iy))]);
        }
        if kind == BERRY || kind == CHUNK || kind == NUT {  // a gift, where another stands in front
            gift(world, s, h, &mut fed_items);
        }
        if kind <= CHUNK {  // food set down: how far from where it was taken
            let far = np::hypot(ix - world.f("item_ox")[h], iy - world.f("item_oy")[h]);
            world.log.add_f("food_carried_m", far);
            world.log.add("food_carried_far", (far > 3.0) as i64);
        }
        world.log.event(vec![("what", json!("drop")), ("uid", json!(uid)), ("item", json!(ITEMS[kind as usize])),
                             ("x", json!(ix)), ("y", json!(iy))]);
    }
    let mut sunk: Vec<bool> = {
        let (kind, energy) = (world.i("item_kind"), world.f("item_energy"));
        (0..kind.len()).map(|h| kind[h] == PEBBLE && energy[h] < 0.0).collect()
    };
    for &h in &fed_items {  // food a young one ate from the giver's mouth
        sunk[h] = true;
    }
    if sunk.iter().any(|&g| g) {
        world.remove_items(&sunk);
    }
    let tick = world.tick;
    let ripe: Vec<usize> = world.i("plant_ripe_at").iter().enumerate().filter(|(_, &t)| t <= tick).map(|(k, _)| k).collect();
    let (reach, cone) = (world.rules.reach, world.rules.bite_cone);
    for i in 0..slots.len() {
        if actions[i] != GRAB {
            continue;
        }
        let s = slots[i];
        if world.i("holding")[s] >= 0 {
            continue;
        }
        let reach = radius[i] + reach + 0.3;
        let mut best = f64::INFINITY;
        let mut choice: Option<(Found, usize)> = None;
        {
            let (by, kind) = (world.i("item_by"), world.i("item_kind"));
            let (vx, vy, ix, iy) = (world.f("item_vx"), world.f("item_vy"), world.f("item_x"), world.f("item_y"));
            let loose = (0..kind.len())
                .filter(|&h| by[h] < 0 && (kind[h] <= PEBBLE || kind[h] == NUT) && np::hypot(vx[h], vy[h]) == 0.0)
                .map(|h| (h, ix[h], iy[h], true));
            if let Some((k, d)) = nearest(loose, x[i], y[i], heading[i], reach, cone) {
                if d < best {
                    (best, choice) = (d, Some((Found::Item, k)));
                }
            }
            let (px, py) = (world.f("plant_x"), world.f("plant_y"));
            if let Some((k, d)) = nearest(ripe.iter().map(|&k| (k, px[k], py[k], true)), x[i], y[i], heading[i], reach, cone) {
                if d < best {
                    (best, choice) = (d, Some((Found::Plant, k)));
                }
            }
            let (mx, my, me) = (world.f("meat_x"), world.f("meat_y"), world.f("meat_energy"));
            let meat = (0..mx.len()).map(|k| (k, mx[k], my[k], me[k] > 0.0));
            if let Some((k, d)) = nearest(meat, x[i], y[i], heading[i], reach, cone) {
                if d < best {
                    choice = Some((Found::Meat, k));
                }
            }
        }
        let Some((found, k)) = choice else { continue };
        let h = match found {
            Found::Item => k,
            Found::Plant => {
                if !world.may_bite(s, k) || world.young(s) {
                    continue;
                }
                let have = world.f("plant_energy")[k];
                let berry = world.rules.berry;
                let mut took = if have < berry { have } else { berry };
                world.f_mut("plant_energy")[k] -= took;
                let kind = world.i("plant_kind")[k] as usize;
                if world.f("plant_energy")[k] <= 1e-9 {
                    let wait = world.regrow() * (0.5 + world.rng.random());
                    let dt = world.rules.dt;
                    world.i_mut("plant_ripe_at")[k] = tick + 1 + (wait / dt) as i64;
                    world.f_mut("plant_energy")[k] = world.rules.plant_energy[kind];
                }
                let hue = world.rules.plant_hues[kind];
                let poison = world.f("poison")[kind];
                if poison > 0.0 {
                    took = -poison;  // a poisonous berry
                }
                let (px, py) = (world.f("plant_x")[k], world.f("plant_y")[k]);
                world.add_item(BERRY, px, py, took, hue)
            }
            Found::Meat => {
                if world.young(s) {  // the young pick no meat: it is set down for them
                    continue;
                }
                let have = world.f("meat_energy")[k];
                let chunk = world.rules.chunk;
                let took = if have < chunk { have } else { chunk };
                world.f_mut("meat_energy")[k] -= took;
                let (mx, my) = (world.f("meat_x")[k], world.f("meat_y")[k]);
                world.add_item(CHUNK, mx, my, took, 0.04)
            }
        };
        world.i_mut("holding")[s] = h as i64;
        world.i_mut("item_by")[h] = s as i64;
        world.f_mut("item_x")[h] = x[i];
        world.f_mut("item_y")[h] = y[i];
        world.log.add("grabs", 1);
        let (uid, kind) = (world.i("uid")[s], world.i("item_kind")[h]);
        world.log.event(vec![("what", json!("grab")), ("uid", json!(uid)), ("item", json!(ITEMS[kind as usize])),
                             ("x", json!(x[i])), ("y", json!(y[i]))]);
    }
    Ok(())
}

/// `relation(giver, other)`: ``own`` where the giver bore or sired the other, ``kin`` where
/// they share a family, else ``other``; with its place in the ``fed_young`` count.
fn relation(world: &World, giver: usize, other: usize) -> (&'static str, usize) {
    let (parent, parent2, family, uid) = (world.i("parent"), world.i("parent2"), world.i("family"), world.i("uid"));
    if parent[other] == uid[giver] || parent2[other] == uid[giver] {
        ("own", 0)
    } else if family[other] == family[giver] && family[other] >= 0 {
        ("kin", 1)
    } else {
        ("other", 2)
    }
}

/// `_gift(s, h)`: food set down right in front of another animal of its kind is a gift; a young
/// one that needs care eats it at once.
fn gift(world: &mut World, s: usize, h: usize, fed_items: &mut Vec<usize>) {
    let (ix, iy) = (world.f("item_x")[h], world.f("item_y")[h]);
    let o = {
        let (alive, mind, x, y) = (world.b("alive"), world.i("mind"), world.f("x"), world.f("y"));
        let mut best: Option<(usize, f64)> = None;  // the nearest, the first of the nearest
        for o in 0..alive.len() {
            if !alive[o] || mind[o] != mind[s] || o == s {
                continue;
            }
            let d = np::hypot(x[o] - ix, y[o] - iy);
            if d < 0.3 + world.radius(o) + 0.4 && best.is_none_or(|(_, low)| d < low) {
                best = Some((o, d));
            }
        }
        match best {
            Some((o, _)) => o,
            None => return,
        }
    };
    let kind = world.i("item_kind")[h];
    let (uid_s, uid_o) = (world.i("uid")[s], world.i("uid")[o]);
    if world.rules.care > 0.0 && world.young(o) && (kind == BERRY || kind == CHUNK) {
        let (plant, meat) = world.diet(o);  // its own share: a young grazer gets no meat
        let food = world.f("item_energy")[h] * if kind == BERRY { plant } else { meat };
        let (full, store) = (world.f("energy")[o] + food, world.store(o));
        world.f_mut("energy")[o] = if store < full { store } else { full };
        world.f_mut("fed")[o] += if 0.0 > food { 0.0 } else { food };
        world.f_mut("item_energy")[h] = 0.0;
        fed_items.push(h);
        let (why, at) = relation(world, s, o);
        world.log.add_at("fed_young", &[at], 1.0);
        world.log.event(vec![("what", json!("fed")), ("uid", json!(uid_s)), ("young", json!(uid_o)),
                             ("relation", json!(why)), ("x", json!(ix)), ("y", json!(iy))]);
        return;
    }
    if world.i("impress_by")[o] != uid_s {
        world.f_mut("impress")[o] = 0.0;
        world.i_mut("impress_by")[o] = uid_s;
    }
    let taken = world.f("impress")[o] + 2.0;
    world.f_mut("impress")[o] = if taken < 4.0 { taken } else { 4.0 };
    world.log.add("gifts", 1);
    world.log.event(vec![("what", json!("gift")), ("uid", json!(uid_s)), ("to", json!(uid_o)), ("x", json!(ix)),
                         ("y", json!(iy))]);
}

// -- kicks and stones in flight ----------------------------------------------------------------

/// `_kick`: KICK knocks over a sign in reach ahead, and sends the nearest small stone in reach
/// ahead flying along the heading, faster for a bigger, stronger body.
#[allow(clippy::too_many_arguments)]
fn kick(world: &mut World, slots: &[usize], actions: &[i64], x: &[f64], y: &[f64], heading: &[f64],
        radius: &[f64], force: &[f64]) {
    let (reach, cone, kick_speed) = (world.rules.reach, world.rules.bite_cone, world.rules.kick_speed);
    for i in 0..slots.len() {
        if actions[i] != KICK {
            continue;
        }
        if !world.f("sign_x").is_empty() {
            let ahead: Vec<usize> = {
                let (sx, sy) = (world.f("sign_x"), world.f("sign_y"));
                (0..sx.len())
                    .filter(|&k| {
                        let (dx, dy) = (sx[k] - x[i], sy[k] - y[i]);
                        np::hypot(dx, dy) < radius[i] + reach + 0.2 && wrap(np::atan2(dy, dx) - heading[i]).abs() < cone
                    })
                    .collect()
            };
            for &k in ahead.iter().rev() {
                world.unsign(k, "kicked");
            }
        }
        let found = {
            let (by, kind) = (world.i("item_by"), world.i("item_kind"));
            let (vx, vy, ix, iy) = (world.f("item_vx"), world.f("item_vy"), world.f("item_x"), world.f("item_y"));
            let pebbles: Vec<usize> = (0..kind.len())
                .filter(|&h| by[h] < 0 && kind[h] == PEBBLE && np::hypot(vx[h], vy[h]) == 0.0)
                .collect();
            if pebbles.is_empty() {
                continue;
            }
            nearest(pebbles.iter().map(|&h| (h, ix[h], iy[h], true)), x[i], y[i], heading[i], radius[i] + reach + 0.3, cone)
        };
        let Some((h, _)) = found else { continue };
        let speed = kick_speed * force[i];
        world.f_mut("item_vx")[h] = speed * np::cos(heading[i]);
        world.f_mut("item_vy")[h] = speed * np::sin(heading[i]);
        world.i_mut("item_by_kick")[h] = slots[i] as i64;
        let tick = world.tick;
        world.i_mut("item_at")[h] = tick;
        world.log.add("kicks", 1);
        let (uid, hx, hy) = (world.i("uid")[slots[i]], world.f("item_x")[h], world.f("item_y")[h]);
        world.log.event(vec![("what", json!("kick")), ("uid", json!(uid)), ("item", json!(h)),
                             ("kind", json!(ITEMS[PEBBLE as usize])), ("x0", json!(hx)), ("y0", json!(hy)),
                             ("x", json!(hx)), ("y", json!(hy)), ("speed", json!(round_to(speed, 3)))]);
    }
}

/// `_fly`: kicked stones fly on, slowing; one that meets a body hurts it by its weight times its
/// speed (less armour) and stops; one that meets a rock, a stone or the wall stops; each lies
/// where it stops, and one that flies on knocks over the signs it passes.
fn fly(world: &mut World, slots: &[usize], index: &[Option<usize>], pain: &mut [f64]) {
    let r = &world.rules;
    let (dt, width, height, guard, kick_harm, health, kick_drag) =
        (r.dt, r.width, r.height, r.guard, r.kick_harm, r.health, r.kick_drag);
    let flying: Vec<usize> = {
        let (vx, vy) = (world.f("item_vx"), world.f("item_vy"));
        (0..vx.len()).filter(|&h| np::hypot(vx[h], vy[h]) > 0.0).collect()
    };
    for h in flying {
        let (vx, vy) = (world.f("item_vx")[h], world.f("item_vy")[h]);
        let speed = np::hypot(vx, vy);
        let (x0, y0) = (world.f("item_x")[h], world.f("item_y")[h]);
        let (nx, ny) = (x0 + vx * dt, y0 + vy * dt);
        let mut stop = !(0.2 < nx && nx < width - 0.2 && 0.2 < ny && ny < height - 0.2);
        let kind = world.i("item_kind")[h] as usize;
        let (size, weight) = (ITEM_RADIUS[kind], ITEM_WEIGHT[kind]);
        if !stop {
            let (rx, ry, rr) = (world.f("rock_x"), world.f("rock_y"), world.f("rock_r"));
            stop = (0..rx.len()).any(|k| np::hypot(rx[k] - nx, ry[k] - ny) < rr[k] + size);
        }
        if !stop {
            let (by, kinds, ix, iy) = (world.i("item_by"), world.i("item_kind"), world.f("item_x"), world.f("item_y"));
            stop = (0..kinds.len()).any(|o| {
                by[o] < 0 && kinds[o] == STONE && o != h && np::hypot(ix[o] - nx, iy[o] - ny) < ITEM_RADIUS[STONE as usize] + size
            });
        }
        let kicker = world.i("item_by_kick")[h];
        let hit = {
            let fresh = world.tick - world.i("item_at")[h] < 3;  // its kicker is passed by a stone just kicked
            let (x, y) = (world.f("x"), world.f("y"));
            slots.iter().copied().find(|&s| {
                !(fresh && s as i64 == kicker) && np::hypot(x[s] - nx, y[s] - ny) < world.radius(s) + size
            })
        };
        if let Some(v) = hit {
            let shield = world.gene(v, at::ARMOUR) + if world.i("action")[v] == GUARD { guard } else { 0.0 };
            let armour = if shield < 0.95 { shield } else { 0.95 };
            let harm = kick_harm * weight * speed * (1.0 - armour);
            world.f_mut("life")[v] -= harm;
            if let Some(i) = index[v] {
                pain[i] += harm / if 1e-9 > health { 1e-9 } else { health };
            }
            world.log.add("hits", 1);
            let by = if kicker >= 0 { world.i("uid")[kicker as usize] } else { -1 };
            let (victim, vx_, vy_) = (world.i("uid")[v], world.f("x")[v], world.f("y")[v]);
            let harm = round_to(harm, 3);
            world.log.event(vec![("what", json!("hit")), ("uid", json!(by)), ("victim", json!(victim)),
                                 ("harm", json!(harm)), ("x", json!(vx_)), ("y", json!(vy_))]);
            world.log.event(vec![("what", json!("hurt")), ("uid", json!(victim)), ("harm", json!(harm)),
                                 ("by", json!("stone")), ("x", json!(vx_)), ("y", json!(vy_))]);
            stop = true;
        }
        let tick = world.tick;
        if stop {
            world.f_mut("item_vx")[h] = 0.0;
            world.f_mut("item_vy")[h] = 0.0;
            world.i_mut("item_at")[h] = tick;
            continue;
        }
        world.f_mut("item_x")[h] = nx;
        world.f_mut("item_y")[h] = ny;
        world.knock(nx, ny, SIGN_RADIUS + size, "hit");
        let left = speed - kick_drag * dt;
        let slower = if left > 0.0 { left } else { 0.0 };
        world.f_mut("item_vx")[h] *= slower / speed;
        world.f_mut("item_vy")[h] *= slower / speed;
        if slower == 0.0 {
            world.i_mut("item_at")[h] = tick;
        }
    }
}

// -- displays and signs ------------------------------------------------------------------------

/// `_display`: any being taken fades a little each moment; DISPLAY takes the animals of its kind
/// within reach, each more with this suitor.
fn display(world: &mut World, slots: &[usize], actions: &[i64]) {
    {
        let impress = world.f_mut("impress");
        for &s in slots {
            impress[s] *= 0.995;
        }
    }
    for i in 0..slots.len() {
        if actions[i] != DISPLAY {
            continue;
        }
        let s = slots[i];
        let near: Vec<usize> = {
            let (mind, x, y) = (world.i("mind"), world.f("x"), world.f("y"));
            slots.iter().copied()
                .filter(|&o| o != s && mind[o] == mind[s] && np::hypot(x[o] - x[s], y[o] - y[s]) < 2.5)
                .collect()
        };
        let uid = world.i("uid")[s];
        for o in near {
            if world.i("impress_by")[o] != uid {
                world.f_mut("impress")[o] = 0.0;
                world.i_mut("impress_by")[o] = uid;
            }
            let taken = world.f("impress")[o] + 0.1;
            world.f_mut("impress")[o] = if taken < 4.0 { taken } else { 4.0 };
        }
        world.log.add("displays", 1);
    }
}

/// `_mark`: MARK (once a decision) sets a sign where the body stands, with the word it is
/// saying, else the word it said last; an animal's ``signs_each``-th sign takes its oldest's
/// place, the world's ``signs_most``-th the world's oldest's; a sign costs ``sign_cost``.
fn mark(world: &mut World, slots: &[usize], actions: &[i64]) -> Result<(), Error> {
    let r = &world.rules;
    if r.signs_each <= 0 || r.signs_most <= 0 {
        return Ok(());
    }
    let (signs_each, signs_most) = (r.signs_each as usize, r.signs_most as usize);
    let (lasts, cost) = ((r.sign_lasts / r.pace / r.dt) as i64, r.sign_cost);
    for i in 0..slots.len() {
        if actions[i] != MARK {
            continue;
        }
        let s = slots[i];
        let decided = world.i("decided_at")[s];
        if world.i("marked_at")[s] == decided {
            continue;  // one sign a decision, however long it holds
        }
        let word: Vec<i64> = {
            let calling = &world.i("calling")[s * NOTES_U..(s + 1) * NOTES_U];
            if calling[0] >= 0 { calling.to_vec() } else { world.i("said")[s * NOTES_U..(s + 1) * NOTES_U].to_vec() }
        };
        if word[0] < 0 {
            continue;
        }
        world.i_mut("marked_at")[s] = decided;
        let uid = world.i("uid")[s];
        let oldest_mine = {
            let (by, at) = (world.i("sign_by"), world.i("sign_at"));
            let mine: Vec<usize> = (0..by.len()).filter(|&k| by[k] == uid).collect();
            (!mine.is_empty() && mine.len() >= signs_each).then(|| mine[first_least(mine.iter().map(|&k| at[k]))])
        };
        if let Some(k) = oldest_mine {
            world.unsign(k, "replaced");
        }
        let count = world.f("sign_x").len();
        if count > 0 && count >= signs_most {
            let k = first_least(world.i("sign_at").iter().copied());
            world.unsign(k, "replaced");
        }
        let (x, y, tick) = (world.f("x")[s], world.f("y")[s], world.tick);
        world.push_f("sign_x", x);
        world.push_f("sign_y", y);
        world.push_row_i("sign_word", &word);
        world.push_i("sign_by", uid);
        world.push_i("sign_at", tick);
        world.push_i("sign_until", tick + lasts);
        world.f_mut("energy")[s] -= cost;
        world.log.add("marks", 1);
        let notes: Vec<i64> = word.iter().copied().filter(|&v| v >= 0).collect();
        world.log.event(vec![("what", json!("mark")), ("uid", json!(uid)), ("notes", json!(notes)),
                             ("spelled", json!(ear::spell(&notes)?)), ("x", json!(x)), ("y", json!(y))]);
    }
    Ok(())
}

/// The place of the first least of some ints (`np.argmin`).
fn first_least(values: impl Iterator<Item = i64>) -> usize {
    let mut best: Option<(usize, i64)> = None;
    for (k, v) in values.enumerate() {
        if best.is_none_or(|(_, low)| v < low) {
            best = Some((k, v));
        }
    }
    best.map_or(0, |(k, _)| k)
}

/// `_read`: a body that faces a standing sign within ``read_reach`` (its nearest, within its
/// bite's cone) hears the word on it, whole and in no one's voice, as a heard word: it stays in
/// the ears for ``echo`` moments, from the sign's place. A sign is read again once the word has
/// left the ear.
fn read(world: &mut World, slots: &[usize]) -> Result<(), Error> {
    if world.f("sign_x").is_empty() {
        return Ok(());
    }
    let tick = world.tick;
    let r = &world.rules;
    let (reach, cone, echo, wakes) = (r.read_reach, r.bite_cone, r.echo, r.decide_every > 1 || r.rest_every > 1);
    let reads: Vec<(usize, usize)> = {
        let until = world.i("echo_until");
        let (x, y, heading) = (world.f("x"), world.f("y"), world.f("heading"));
        let (sx, sy) = (world.f("sign_x"), world.f("sign_y"));
        slots.iter().copied()
            .filter(|&s| until[s] <= tick)
            .filter_map(|s| {
                let mut best: Option<(usize, f64)> = None;
                for k in 0..sx.len() {
                    let (dx, dy) = (sx[k] - x[s], sy[k] - y[s]);
                    let d = np::hypot(dx, dy);
                    if d < reach && wrap(np::atan2(dy, dx) - heading[s]).abs() < cone && best.is_none_or(|(_, low)| d < low) {
                        best = Some((k, d));
                    }
                }
                best.map(|(k, _)| (s, k))
            })
            .collect()
    };
    for (s, sign) in reads {
        let notes: Vec<i64> = world.i("sign_word")[sign * NOTES_U..(sign + 1) * NOTES_U].iter().copied().filter(|&v| v >= 0).collect();
        let heard = ear::ear(&notes, &Voice::default())?;
        let row = &mut world.f_mut("echo")[s * HEARD_U..(s + 1) * HEARD_U];
        row[..heard.len()].copy_from_slice(&heard);
        row[heard.len()..].fill(0.0);
        world.i_mut("echo_until")[s] = tick + 1 + echo;
        let (sx, sy, by) = (world.f("sign_x")[sign], world.f("sign_y")[sign], world.i("sign_by")[sign]);
        world.push_i("sound_slot", s as i64);
        world.push_f("sound_x", sx);
        world.push_f("sound_y", sy);
        world.log.add("reads", 1);
        let uid = world.i("uid")[s];
        world.log.event(vec![("what", json!("read")), ("uid", json!(uid)), ("by", json!(by)), ("notes", json!(notes)),
                             ("x", json!(sx)), ("y", json!(sy))]);
        if wakes {
            world.wake(&[s]);
        }
    }
    Ok(())
}

/// `_weather`: signs weather away when their time is up; rain wears them three times as fast.
fn weather(world: &mut World) {
    if world.f("sign_x").is_empty() {
        return;
    }
    let tick = world.tick;
    if tick < world.lush_until {
        for v in world.i_mut("sign_until").iter_mut() {
            *v -= 2;
        }
    }
    let gone: Vec<usize> = world.i("sign_until").iter().enumerate().filter(|(_, &t)| t <= tick).map(|(k, _)| k).collect();
    for &k in gone.iter().rev() {
        world.unsign(k, "weathered");
    }
}

// -- sprouting and rot -------------------------------------------------------------------------

/// `_sprout`: a berry that lies on open ground long enough grows into a plant there (of the kind
/// nearest its hue); none takes root in winter, nor in a cave, nor past ``plants_most``.
fn sprout(world: &mut World) {
    if world.winter() {
        return;
    }
    let r = &world.rules;
    let (wait, most, dt) = ((r.sprout / r.pace / r.dt) as i64, r.plants_most, r.dt);
    let tick = world.tick;
    let mut old: Vec<usize> = {
        let (kind, by, at) = (world.i("item_kind"), world.i("item_by"), world.i("item_at"));
        (0..kind.len()).filter(|&h| kind[h] == BERRY && by[h] < 0 && tick - at[h] >= wait).collect()
    };
    if !old.is_empty() && !world.f("cave_x").is_empty() {  // no light under rock: nothing grows in a cave
        let (ix, iy) = (world.f("item_x"), world.f("item_y"));
        old.retain(|&h| world.in_cave(ix[h], iy[h]) < 0);
    }
    if old.is_empty() || world.f("plant_x").len() as i64 >= most {
        return;
    }
    let mut gone = vec![false; world.i("item_kind").len()];
    let hues = world.rules.plant_hues.clone();
    for h in old {
        if world.f("plant_x").len() as i64 >= most {
            break;
        }
        let hue = world.f("item_hue")[h];
        let near: Vec<f64> = hues.iter().map(|&k| circular(k, hue)).collect();
        let kind = np::argmin(&near);
        let (x, y) = (world.f("item_x")[h], world.f("item_y")[h]);
        world.push_f("plant_x", x);
        world.push_f("plant_y", y);
        world.push_i("plant_kind", kind as i64);
        let energy = world.rules.plant_energy[kind];
        world.push_f("plant_energy", energy);
        let ripe = tick + (world.regrow() / dt) as i64;
        world.push_i("plant_ripe_at", ripe);
        let k = world.f("plant_x").len() - 1;
        world.planted(k);
        gone[h] = true;
        world.log.add("sprouted", 1);
        world.log.event(vec![("what", json!("sprout")), ("x", json!(x)), ("y", json!(y))]);
    }
    world.remove_items(&gone);
}

/// `_rot`: picked berries rot slowly (one keeps a season), chunks of meat fast; a piece rotted
/// away is gone.
fn rot(world: &mut World) {
    let r = &world.rules;
    let (berry_rot, chunk_rot, dt, pace) = (r.berry_rot, r.chunk_rot, r.dt, r.pace);
    let kind = world.i("item_kind").to_vec();
    if !kind.iter().any(|&k| k <= CHUNK) {
        return;
    }
    let mut gone = vec![false; kind.len()];
    let energy = world.f_mut("item_energy");
    for h in 0..kind.len() {
        if kind[h] <= CHUNK && energy[h] > 0.0 {
            let rate = (if kind[h] == BERRY { berry_rot } else { chunk_rot }) * dt * pace;
            energy[h] = np::maximum(energy[h] - rate, 0.0);
            gone[h] = energy[h] <= 0.0;
        }
    }
    world.remove_items(&gone);
}
