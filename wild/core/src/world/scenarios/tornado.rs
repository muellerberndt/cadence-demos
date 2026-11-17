//! `wild/scenarios/tornado.py`'s moment: a funnel forms at the ground's edge now and then,
//! wanders and dies down; in its wind it flings bodies (and what they carry), sets loose things
//! flying, knocks signs over and tears plants up; nothing in a cave is touched. Its draws, in its
//! order: at a forming ``rng.random()`` for the side, the place along it, the heading's turn and
//! how long it lasts; each moment it lives ``rng.normal()`` for its wander, then for each plant in
//! its wind ``rng.random()`` (torn up or not) and for each torn up ``rng.random()`` for where it
//! lands; at its end ``rng.random()`` for the wait until the next.

use std::f64::consts::PI;

use cadence_core::np;
use serde_json::json;

use super::super::consts::{GUARD, STONE};
use super::super::genes::at;
use super::super::rules::Scenario;
use super::super::shared::round_to;
use super::super::World;

const X: &str = "extra/tornado/x";
const Y: &str = "extra/tornado/y";
const HEADING: &str = "extra/tornado/heading";
const ALIVE: &str = "extra/tornado/alive";
const BORN: &str = "extra/tornado/born";
const UNTIL: &str = "extra/tornado/until";
const NEXT: &str = "extra/tornado/next";

pub fn moment(world: &mut World, slots: &[usize], pain: &mut [f64], cfg: &Scenario) {
    let (dt, width, height) = (world.rules.dt, world.rules.width, world.rules.height);
    let tick = world.tick;
    if world.i(ALIVE)[0] == 0 {
        if tick < world.i(NEXT)[0] {
            return;
        }
        let side = (world.rng.random() * 4.0) as usize;
        let along = world.rng.random();
        let (x, y) = [(0.5, along * height), (width - 0.5, along * height), (along * width, 0.5),
                      (along * width, height - 0.5)][side];
        let inward = [0.0, PI, PI / 2.0, -PI / 2.0][side];
        let heading = inward + (world.rng.random() - 0.5) * 1.2;
        world.f_mut(X)[0] = x;
        world.f_mut(Y)[0] = y;
        world.f_mut(HEADING)[0] = heading;
        world.i_mut(ALIVE)[0] = 1;
        world.i_mut(BORN)[0] = tick;
        let lasts = (cfg.get("lasts") * (0.7 + 0.6 * world.rng.random()) / dt) as i64;
        world.i_mut(UNTIL)[0] = tick + lasts;
        world.log.event(vec![("what", json!("tornado")), ("x", json!(x)), ("y", json!(y)), ("formed", json!(true))]);
        return;
    }
    if tick >= world.i(UNTIL)[0] {
        world.i_mut(ALIVE)[0] = 0;
        let wait = (cfg.get("every") * (0.5 + world.rng.random()) / dt) as i64;
        world.i_mut(NEXT)[0] = tick + wait;
        let (x, y) = (world.f(X)[0], world.f(Y)[0]);
        world.log.event(vec![("what", json!("tornado")), ("x", json!(x)), ("y", json!(y)), ("formed", json!(false))]);
        return;
    }
    // it wanders, turned back from the ground's edge
    let mut heading = world.f(HEADING)[0] + world.rng.normal(0.0, 0.12);
    let (tx, ty) = (world.f(X)[0], world.f(Y)[0]);
    let speed = cfg.get("speed");
    let mut x = tx + speed * dt * np::cos(heading);
    let mut y = ty + speed * dt * np::sin(heading);
    if !(0.5 < x && x < width - 0.5 && 0.5 < y && y < height - 0.5) {
        heading = np::atan2(height / 2.0 - ty, width / 2.0 - tx);
        x = np::clip(x, 0.5, width - 0.5);
        y = np::clip(y, 0.5, height - 0.5);
    }
    world.f_mut(HEADING)[0] = heading;
    world.f_mut(X)[0] = x;
    world.f_mut(Y)[0] = y;
    let power = strength(world, cfg);
    let wind = cfg.get("radius") * if 0.3 > power { 0.3 } else { power };
    // bodies in the open within its wind: thrown outward and around, hurt by how hard
    let n = slots.len();
    let (d, open): (Vec<f64>, Vec<bool>) = {
        let (bx, by) = (world.f("x"), world.f("y"));
        slots.iter().map(|&s| (np::hypot(bx[s] - x, by[s] - y), world.in_cave(bx[s], by[s]) < 0)).unzip()
    };
    let health = if 1e-9 > world.rules.health { 1e-9 } else { world.rules.health };
    for i in 0..n {
        if !(d[i] < wind && open[i]) {
            continue;
        }
        let s = slots[i];
        let close = 1.0 - d[i] / wind;
        let throw = cfg.get("fling") * power * (0.4 + 0.6 * close);
        let (x0, y0) = (world.f("x")[s], world.f("y")[s]);
        let away = np::atan2(y0 - y, x0 - x) + 0.9; // outward, and around
        let (nx, ny) = land(world, x0, y0, away, throw, world.radius(s));
        world.f_mut("x")[s] = nx;
        world.f_mut("y")[s] = ny;
        let guard = if world.i("action")[s] == GUARD { world.rules.guard } else { 0.0 };
        let armour = world.gene(s, at::ARMOUR) + guard;
        let armour = if armour < 0.95 { armour } else { 0.95 };
        let harm = cfg.get("harm") * power * (0.3 + 0.7 * close) * (1.0 - armour);
        world.f_mut("life")[s] -= harm;
        pain[i] += harm / health;
        let h = world.i("holding")[s];
        if h >= 0 {
            // what it carried flies off on its own
            let h = h as usize;
            world.i_mut("holding")[s] = -1;
            world.i_mut("item_by")[h] = -1;
            world.f_mut("item_x")[h] = nx;
            world.f_mut("item_y")[h] = ny;
            fly_off(world, h, away, 5.0 * power);
        }
        let uid = world.i("uid")[s];
        let harm = round_to(harm, 3);
        world.log.event(vec![("what", json!("flung")), ("uid", json!(uid)), ("x0", json!(x0)), ("y0", json!(y0)),
                             ("x", json!(nx)), ("y", json!(ny)), ("harm", json!(harm))]);
        world.log.event(vec![("what", json!("hurt")), ("uid", json!(uid)), ("harm", json!(harm)),
                             ("by", json!("tornado")), ("x", json!(nx)), ("y", json!(ny))]);
        world.log.add("flung", 1);
    }
    // things on the ground: they fly, the heavier the slower
    let loose: Vec<usize> = {
        let (by, ix, iy) = (world.i("item_by"), world.f("item_x"), world.f("item_y"));
        let (vx, vy) = (world.f("item_vx"), world.f("item_vy"));
        (0..by.len())
            .filter(|&h| by[h] < 0 && np::hypot(ix[h] - x, iy[h] - y) < wind && np::hypot(vx[h], vy[h]) == 0.0)
            .filter(|&h| world.in_cave(ix[h], iy[h]) < 0)
            .collect()
    };
    for h in loose {
        let away = np::atan2(world.f("item_y")[h] - y, world.f("item_x")[h] - x) + 0.9;
        let speed = 8.0 * power / (1.0 + if world.i("item_kind")[h] == STONE { 2.0 } else { 0.0 });
        fly_off(world, h, away, speed);
    }
    world.knock(x, y, wind, "wind"); // signs in its wind go over
    // plants: torn up, thrown down where there is room, their fruit lost
    let near: Vec<usize> = {
        let (px, py) = (world.f("plant_x"), world.f("plant_y"));
        (0..px.len()).filter(|&k| np::hypot(px[k] - x, py[k] - y) < wind).collect()
    };
    let tear = cfg.get("tear") * power;
    for k in near {
        if world.rng.random() >= tear {
            continue;
        }
        let (x0, y0) = (world.f("plant_x")[k], world.f("plant_y")[k]);
        let away = np::atan2(y0 - y, x0 - x) + 0.9;
        let throw = 2.0 + 4.0 * world.rng.random();
        let (nx, ny) = land(world, x0, y0, away, throw, 0.3);
        world.f_mut("plant_x")[k] = nx;
        world.f_mut("plant_y")[k] = ny;
        let ripe = tick + (world.regrow() / dt) as i64;
        world.i_mut("plant_ripe_at")[k] = ripe;
        world.log.event(vec![("what", json!("uprooted")), ("plant", json!(k)), ("x0", json!(x0)), ("y0", json!(y0)),
                             ("x", json!(nx)), ("y", json!(ny))]);
    }
    // who hears it loud, or stands in its wind, decides at once
    let loud = roar(world, slots, cfg);
    let woken: Vec<usize> = (0..n).filter(|&i| loud[i] > 0.3 || d[i] < wind * 1.5).map(|i| slots[i]).collect();
    world.wake(&woken);
}

/// `_land`: where a thing thrown from ``x0, y0`` comes down: along its path in steps of a tenth
/// of a metre, stopped by the ground's edge, a rock or a cave's ring.
fn land(world: &World, x0: f64, y0: f64, angle: f64, throw: f64, radius: f64) -> (f64, f64) {
    let (width, height) = (world.rules.width, world.rules.height);
    let (c, s) = (np::cos(angle), np::sin(angle));
    let (rx, ry, rr) = (world.f("rock_x"), world.f("rock_y"), world.f("rock_r"));
    let caves = !world.f("cave_x").is_empty();
    let (mut x, mut y) = (x0, y0);
    for k in 1..=((throw / 0.1) as i64) {
        let nx = x0 + 0.1 * k as f64 * c;
        let ny = y0 + 0.1 * k as f64 * s;
        if !(radius < nx && nx < width - radius && radius < ny && ny < height - radius) {
            break;
        }
        if (0..rx.len()).any(|j| np::hypot(rx[j] - nx, ry[j] - ny) < rr[j] + radius) {
            break;
        }
        if caves && world.in_cave(nx, ny) >= 0 {
            break;
        }
        x = nx;
        y = ny;
    }
    (x, y)
}

/// `_fly_off`: a thing set flying; it may hit any body, the thrower's own.
fn fly_off(world: &mut World, h: usize, angle: f64, speed: f64) {
    world.f_mut("item_vx")[h] = speed * np::cos(angle);
    world.f_mut("item_vy")[h] = speed * np::sin(angle);
    world.i_mut("item_by_kick")[h] = -1;
    let tick = world.tick;
    world.i_mut("item_at")[h] = tick - 3;
}

/// `strength(world, cfg)`: 0 with none alive; rising from its forming over ``grow`` seconds,
/// falling as it dies.
fn strength(world: &World, cfg: &Scenario) -> f64 {
    if world.i(ALIVE)[0] == 0 {
        return 0.0;
    }
    let grow = ((cfg.get("grow") / world.rules.dt) as i64).max(1) as f64;
    let (born, until) = (world.i(BORN)[0], world.i(UNTIL)[0]);
    let mut out = 1.0; // Python's min: the first of the smallest
    for v in [(world.tick - born) as f64 / grow, (until - world.tick) as f64 / grow] {
        if v < out {
            out = v;
        }
    }
    out
}

/// `_roar(world, slots, cfg)`: how loud each of ``slots`` hears the roar: its strength, less
/// with distance, none past ``reach``, halved in a cave.
fn roar(world: &World, slots: &[usize], cfg: &Scenario) -> Vec<f64> {
    let power = strength(world, cfg);
    if power == 0.0 || slots.is_empty() {
        return vec![0.0; slots.len()];
    }
    let (tx, ty) = (world.f(X)[0], world.f(Y)[0]);
    let reach = cfg.get("reach");
    let (x, y) = (world.f("x"), world.f("y"));
    slots
        .iter()
        .map(|&s| {
            let d = np::hypot(x[s] - tx, y[s] - ty);
            let loud = power * np::maximum(0.0, 1.0 - d / reach);
            if world.in_cave(x[s], y[s]) >= 0 { 0.5 * loud } else { loud }
        })
        .collect()
}
