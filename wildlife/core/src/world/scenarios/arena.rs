//! `wild/scenarios/arena.py` and `wild/arena.py`'s `place`: species from files put together on
//! one ground, each from its own corner; the standings (each species alive, at its most, its young
//! and kills, last seen, out), first contacts, a species' last animal, and the end of the match.
//! Its moment draws nothing; `place` draws each placed animal's x, y and heading, in order, after
//! the world is made. Its setup is `make` (the empty table); its frame is `draw`.

use std::f64::consts::PI;

use cadence_core::np;
use serde_json::{json, Value};

use super::super::genes::{at, COUNT};
use super::super::rules::Scenario;
use super::super::shared::round_to;
use super::super::{Column, Data, World};

const COLS: usize = 6; // `arena.TALLY`: alive, peak, young, kills, last_seen, out_at
const ALIVE: usize = 0;
const PEAK: usize = 1;
const YOUNG: usize = 2;
const KILLS: usize = 3;
const LAST_SEEN: usize = 4;
const OUT_AT: usize = 5;
/// `arena.CORNERS`: the first two at opposite corners, then the other two.
const CORNERS: [(i64, i64); 4] = [(0, 0), (1, 1), (0, 1), (1, 0)];
/// A name's width in the lineage table (`species.name_codes`).
pub const NAME: usize = 24;

fn key(name: &str) -> String {
    format!("extra/arena/{name}")
}

/// A column set whole, shape and all (added at the end of the world's order where it is new).
pub fn put(world: &mut World, name: &str, shape: Vec<usize>, data: Data) {
    if !world.columns.contains_key(name) {
        world.order.push(name.to_string());
    }
    world.columns.insert(name.to_string(), Column { shape, data });
}

/// One species from a file, as `place` takes it: its id (the 12 hex as an int), name, hue, and
/// its sample's rows.
pub struct Sample {
    pub id: i64,
    pub name: Vec<i64>,
    pub hue: f64,
    pub genome: Vec<f64>,
    pub mind: Vec<i64>,
    pub species: Vec<i64>,
    pub generation: Vec<i64>,
}

/// `species.add_lineage`: a lineage in the world's table; gives its index.
pub fn add_lineage(world: &mut World, id: i64, name: &[i64], hue: f64, parent: i64) -> usize {
    let cap = world.b("alive").len();
    if !world.columns.contains_key("extra/lineage/of") {
        put(world, "extra/lineage/of", vec![cap], Data::I64(vec![-1; cap]));
        put(world, "extra/lineage/id", vec![0], Data::I64(vec![]));
        put(world, "extra/lineage/hue", vec![0], Data::F64(vec![]));
        put(world, "extra/lineage/name", vec![0, NAME], Data::I64(vec![]));
        put(world, "extra/lineage/parent", vec![0], Data::I64(vec![]));
    }
    let mut parents = world.i("extra/lineage/parent").to_vec();
    parents.push(parent);
    world.set_i("extra/lineage/parent", parents);
    let mut ids = world.i("extra/lineage/id").to_vec();
    ids.push(id);
    let k = ids.len();
    world.set_i("extra/lineage/id", ids);
    let mut hues = world.f("extra/lineage/hue").to_vec();
    hues.push(hue);
    world.set_f("extra/lineage/hue", hues);
    let mut names = world.i("extra/lineage/name").to_vec();
    names.extend((0..NAME).map(|c| name.get(c).copied().unwrap_or(0)));
    world.set_i("extra/lineage/name", names);
    k - 1
}

/// `arena.place`: the samples in the founders' slots, each species in its corner square; the
/// standings' rows (`arena.start`).
pub fn place(world: &mut World, cfg: &Scenario, samples: &[Sample], counts: &[usize]) {
    let (width, height, health) = (world.rules.width, world.rules.height, world.rules.health);
    let side = cfg.get("zone") * if width < height { width } else { height };
    for sp in samples {
        add_lineage(world, sp.id, &sp.name, sp.hue, 0);
    }
    let slots = world.living();
    let g = COUNT;
    let mut k = 0usize;
    for (j, (sp, &n)) in samples.iter().zip(counts).enumerate() {
        let (cx, cy) = CORNERS[j];
        let x0 = if cx == 0 { 1.0 } else { width - 1.0 - side };
        let y0 = if cy == 0 { 1.0 } else { height - 1.0 - side };
        for i in 0..n {
            let s = slots[k];
            let uid = k as i64;
            k += 1;
            world.i_mut("uid")[s] = uid;
            world.f_mut("genome")[s * g..(s + 1) * g].copy_from_slice(&sp.genome[i * g..(i + 1) * g]);
            world.i_mut("mind")[s] = sp.mind[i];
            world.i_mut("species")[s] = sp.species[i];
            world.i_mut("generation")[s] = sp.generation[i];
            world.i_mut("parent")[s] = -1;
            world.i_mut("parent2")[s] = -1;
            world.i_mut("family")[s] = uid;
            let x = x0 + side * world.rng.random();
            let y = y0 + side * world.rng.random();
            let heading = world.rng.random() * 2.0 * PI - PI;
            world.f_mut("x")[s] = x;
            world.f_mut("y")[s] = y;
            world.f_mut("heading")[s] = heading;
            let life = health * world.gene(s, at::SIZE);
            world.f_mut("life")[s] = life;
            world.i_mut("extra/lineage/of")[s] = j as i64;
        }
    }
    world.next_uid = k as i64;
    let living = world.living();
    let genome = world.f("genome").to_vec();
    let founders: Vec<f64> = living.iter().flat_map(|&s| genome[s * g..(s + 1) * g].iter().copied()).collect();
    world.set_f("founder_genomes", founders);
    let minds: Vec<i64> = living.iter().map(|&s| world.i("mind")[s]).collect();
    world.set_i("founder_minds", minds);
    let species: Vec<i64> = living.iter().map(|&s| world.i("species")[s]).collect();
    world.set_i("founder_species", species);
    start(world);
    world.eyes_kept = None;
}

/// The species an arena takes, from named arrays (``arena/count``; for each species ``j`` in
/// placement order ``arena/<j>/id``, ``name`` (24 code points), ``hue``, ``genome`` (its sample's
/// rows), ``mind``, ``species``, ``generation`` and ``founders``, how many of its sample start).
pub fn samples(input: &cadence_core::state::Named) -> Result<(Vec<Sample>, Vec<usize>), cadence_core::state::Error> {
    let k = input.i64("arena/count")? as usize;
    let (mut out, mut counts) = (Vec::new(), Vec::new());
    for j in 0..k {
        let p = |n: &str| format!("arena/{j}/{n}");
        out.push(Sample {
            id: input.i64(&p("id"))?, name: input.i64s(&p("name"))?, hue: input.f64(&p("hue"))?,
            genome: input.f64s(&p("genome"))?, mind: input.i64s(&p("mind"))?, species: input.i64s(&p("species"))?,
            generation: input.i64s(&p("generation"))?,
        });
        counts.push(input.i64(&p("founders"))? as usize);
    }
    Ok((out, counts))
}

/// `arena.start`: the standings' rows, once the species are placed.
pub fn start(world: &mut World) {
    let k = world.i("extra/lineage/id").len();
    let mut table = vec![0i64; k * COLS];
    for j in 0..k {
        table[j * COLS + OUT_AT] = -1;
    }
    put(world, &key("table"), vec![k, COLS], Data::I64(table));
    put(world, &key("contact"), vec![k, k], Data::I64(vec![0; k * k]));
    put(world, &key("last_uid"), vec![k], Data::I64(vec![-1; k]));
}

pub fn moment(world: &mut World, slots: &[usize], cfg: &Scenario) {
    let over = world.i(&key("over")).to_vec();
    if !world.columns.contains_key("extra/lineage/of") || world.shape(&key("table"))[0] == 0 || over[0] != 0 {
        return;
    }
    let tick = world.tick;
    let of = world.i("extra/lineage/of").to_vec();
    let k = world.shape(&key("table"))[0];
    let mut table = world.i(&key("table")).to_vec();
    let mut last_uid = world.i(&key("last_uid")).to_vec();
    let mut who = world.i(&key("who")).to_vec();
    let mut seen_young = world.i(&key("young")).to_vec();
    let mut seen_kills = world.i(&key("kills")).to_vec();
    let tally = world.columns.contains_key("extra/tally/young");
    let (alive_b, uid) = (world.b("alive").to_vec(), world.i("uid").to_vec());
    let mut alive = vec![0i64; k];
    for &s in slots {
        if alive_b[s] && of[s] >= 0 {
            let j = of[s] as usize;
            alive[j] += 1;
            last_uid[j] = uid[s];
            if tally {
                // its young and kills since the last moment, to its species
                if who[s] != uid[s] {
                    who[s] = uid[s];
                    seen_young[s] = 0;
                    seen_kills[s] = 0;
                }
                let (young, kills) = (world.i("extra/tally/young")[s], world.i("extra/tally/kills")[s]);
                table[j * COLS + YOUNG] += young - seen_young[s];
                table[j * COLS + KILLS] += kills - seen_kills[s];
                seen_young[s] = young;
                seen_kills[s] = kills;
            }
        }
    }
    for j in 0..k {
        if table[j * COLS + ALIVE] > 0 && alive[j] == 0 && table[j * COLS + OUT_AT] < 0 {
            table[j * COLS + OUT_AT] = tick;
            world.log.event(vec![("what", json!("last")), ("lineage", json!(j)), ("uid", json!(last_uid[j]))]);
        }
        table[j * COLS + ALIVE] = alive[j];
        if alive[j] > table[j * COLS + PEAK] {
            table[j * COLS + PEAK] = alive[j];
        }
        if alive[j] > 0 {
            table[j * COLS + LAST_SEEN] = tick;
        }
    }
    // the first contacts between two species
    let near = cfg.get("contact");
    let mut contact = world.i(&key("contact")).to_vec();
    let (x, y) = (world.f("x").to_vec(), world.f("y").to_vec());
    for i in 0..k {
        for j in i + 1..k {
            if contact[i * k + j] != 0 {
                continue;
            }
            let si: Vec<usize> = slots.iter().copied().filter(|&s| of[s] == i as i64).collect();
            let sj: Vec<usize> = slots.iter().copied().filter(|&s| of[s] == j as i64).collect();
            let mut hit = None;
            'outer: for &p in &si {
                for &q in &sj {
                    if np::hypot(x[p] - x[q], y[p] - y[q]) < near {
                        hit = Some((p, q));
                        break 'outer;
                    }
                }
            }
            if let Some((p, q)) = hit {
                contact[i * k + j] = 1;
                contact[j * k + i] = 1;
                world.log.event(vec![("what", json!("contact")), ("a", json!(i)), ("b", json!(j)), ("uid", json!(uid[p])),
                                     ("other", json!(uid[q])), ("x", json!((x[p] + x[q]) / 2.0)),
                                     ("y", json!((y[p] + y[q]) / 2.0))]);
            }
        }
    }
    let left = alive.iter().filter(|&&a| a > 0).count();
    let end = (cfg.get("minutes") * 60.0 / world.rules.dt) as i64;
    let mut over = over;
    if left <= 1 || tick >= end {
        over[0] = 1;
        over[1] = tick;
    }
    for (n, v) in [("table", table), ("contact", contact), ("last_uid", last_uid), ("who", who), ("young", seen_young),
                   ("kills", seen_kills), ("over", over.clone())] {
        *world.i_mut(&key(n)) = v;
    }
    if left <= 1 || tick >= end {
        let seconds = round_to(tick as f64 * world.rules.dt, 1);
        let best = winner(world);
        world.log.event(vec![("what", json!("over")), ("winner", json!(best)), ("seconds", json!(seconds))]);
    }
}

/// `arena.winner`: the species with the most alive, then the most young, then the latest seen;
/// -1 for none.
pub fn winner(world: &World) -> i64 {
    let k = world.shape(&key("table"))[0];
    let table = world.i(&key("table"));
    let mut best = -1i64;
    let mut top: Option<(i64, i64, i64)> = None;
    for j in 0..k {
        let row = (table[j * COLS + ALIVE], table[j * COLS + YOUNG], table[j * COLS + LAST_SEEN]);
        if top.is_none() || row > top.unwrap() {
            best = j as i64;
            top = Some(row);
        }
    }
    best
}

/// `arena.draw`.
pub fn draw(world: &World, cfg: &Scenario) -> Value {
    let over = world.i(&key("over"))[0] != 0;
    let k = world.shape(&key("table"))[0];
    if k == 0 {
        return json!({"arena": {"over": over}});
    }
    let table = world.i(&key("table"));
    let dt = world.rules.dt;
    let col = |c: usize| (0..k).map(|j| table[j * COLS + c]).collect::<Vec<i64>>();
    let out: Vec<Value> = col(OUT_AT).iter().map(|&v| if v >= 0 { json!(round_to(v as f64 * dt, 1)) } else { Value::Null }).collect();
    json!({"arena": {"over": over, "minutes": cfg.get("minutes"), "alive": col(ALIVE), "peak": col(PEAK), "out": out,
                     "winner": if over { json!(winner(world)) } else { Value::Null }}})
}
