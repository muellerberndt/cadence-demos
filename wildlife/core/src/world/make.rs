//! A world made in the crate (`World.__init__`, `World._ground`, each scenario's `setup`), as the
//! Python makes it from its rules and its seed: the ground (grass, the garden's ring, ridges,
//! boulders, caves, plateaus, the plants), every array of `World.state` in its order and shape,
//! the scenarios' state, the stones, pebbles and nuts, and the founders; with the record the
//! state carries (`World.state`'s ``record``: the rules as `Rules.to_dict`, the generator, the
//! garden, the genes' names), written as Python's `json.dumps` writes it.
//!
//! A world's rules arrive as the page or a config gives them (a dict of some rules) over the
//! defaults the Python holds (`Rules()`, each scenario's ``KEYS``: ``defaults``, written by
//! `tools/build_tab.py`), and cross into `Rules` as `wild.core.world_named` names them.
//!
//! Every draw is the world's one generator's (NumPy's PCG64 seeded by the world's seed), in the
//! Python's order; a float of Python's own arithmetic (``x ** 2`` of a Python float) goes through
//! the C library's `pow`, as CPython computes it.

use std::f64::consts::PI;

use cadence_core::np;
use cadence_core::rng::Pcg64;
use cadence_core::state::{Array, Error, Named};
use serde_json::{json, Map, Value};

use super::consts::{HEARD, NOTES, NUT, NUT_HUE, PEBBLE, STONE};
use super::genes::{self, at, COUNT};
use super::life::floor_room;
use super::pyjson;
use super::rules::Rules;
use super::shared::{fit, wrap};
use super::{Column, Data, Log, World};

/// `x ** y` of Python floats: the C library's `pow`, the operands hidden from LLVM (which would
/// turn `pow(x, 2.0)` into `x * x`).
fn py_pow(x: f64, y: f64) -> f64 {
    np::pow(std::hint::black_box(x), std::hint::black_box(y))
}

/// `World._clear(rocks, x, y, rad)`.
fn clear(rocks: &[(f64, f64, f64)], x: f64, y: f64, rad: f64) -> bool {
    rocks.iter().all(|&(a, b, c)| py_pow(x - a, 2.0) + py_pow(y - b, 2.0) >= py_pow(rad + c, 2.0))
}

/// The rules as `wild.core.world_named` names them (``rules/<name>``, ``fixed/<gene>``,
/// ``founder_genes/<gene>``, ``scenario/<k>/<name>/<key>``, ``scenario_list/<k>/<name>/<key>``),
/// from the rules given (``rules``, as `Rules.to_dict` holds them) and each scenario's keys.
pub fn rules_named(rules: &Map<String, Value>, keys: &Map<String, Value>) -> Result<Named, Error> {
    let mut out = Named::new();
    let num = |v: &Value| v.as_f64().ok_or_else(|| Error::Shape("a number".into()));
    for (name, v) in rules {
        match name.as_str() {
            "fixed" | "founder_genes" => {
                if let Some(m) = v.as_object() {
                    for (k, x) in m {
                        out.put(&format!("{name}/{k}"), Array::scalar_f64(num(x)?));
                    }
                }
            }
            "scenarios" => {
                if let Some(m) = v.as_object() {
                    for (k, (scenario, given)) in m.iter().enumerate() {
                        let defaults = keys.get(scenario).and_then(Value::as_object)
                            .ok_or_else(|| Error::Missing(format!("the scenario {scenario}")))?;
                        let given = given.as_object().cloned().unwrap_or_default();
                        if let Some(bad) = given.keys().find(|key| !defaults.contains_key(*key)) {
                            return Err(Error::Refused(format!("the scenario {scenario} has no key {bad:?}")));
                        }
                        for (key, default) in defaults {
                            let x = given.get(key).unwrap_or(default);
                            if let Some(list) = x.as_array() {
                                let flat = flatten(list)?;
                                out.put(&format!("scenario_list/{k}/{scenario}/{key}"), Array::from_f64(&[flat.len()], &flat));
                            } else {
                                let x = match x { Value::Bool(b) => *b as i64 as f64, _ => num(x)? };
                                out.put(&format!("scenario/{k}/{scenario}/{key}"), Array::scalar_f64(x));
                            }
                        }
                    }
                }
            }
            _ => match v {
                Value::Bool(b) => out.put(&format!("rules/{name}"), Array::from_bool(&[], &[*b])),
                Value::Number(n) if n.is_i64() || n.is_u64() => out.put(&format!("rules/{name}"), Array::scalar_i64(n.as_i64().unwrap_or(0))),
                Value::Number(n) => out.put(&format!("rules/{name}"), Array::scalar_f64(n.as_f64().unwrap_or(f64::NAN))),
                Value::Array(list) => {
                    let flat = flatten(list)?;
                    out.put(&format!("rules/{name}"), Array::from_f64(&[flat.len()], &flat));
                }
                _ => {}
            },
        }
    }
    Ok(out)
}

fn flatten(list: &[Value]) -> Result<Vec<f64>, Error> {
    let mut out = Vec::new();
    for v in list {
        match v {
            Value::Array(inner) => out.extend(flatten(inner)?),
            Value::Bool(b) => out.push(*b as i64 as f64),
            _ => out.push(v.as_f64().ok_or_else(|| Error::Shape("a number".into()))?),
        }
    }
    Ok(out)
}

/// The rules given over the defaults, as `Rules(**given).to_dict()` holds them: every rule in
/// the defaults' order, a given one in its place (as given: a list for a tuple).
pub fn merged(given: &Map<String, Value>, defaults: &Map<String, Value>) -> Result<Map<String, Value>, Error> {
    if let Some(bad) = given.keys().find(|k| !defaults.contains_key(*k)) {
        return Err(Error::Refused(format!("Rules has no rule {bad:?}")));
    }
    Ok(defaults.iter().map(|(k, d)| (k.clone(), given.get(k).cloned().unwrap_or_else(|| d.clone()))).collect())
}

/// A world made as `World(Rules(**rules), seed, minds)` makes it.
pub struct Made {
    pub world: World,
    /// `Rules.to_dict()` after the scenarios' setup (the darkness scenario sets the night).
    pub rules: Map<String, Value>,
    /// `World.garden`: the garden's centre and ring, or none.
    pub garden: Option<[f64; 3]>,
    /// the founders' births counted (`World.counts` at the making)
    pub founders: usize,
}

struct Builder {
    order: Vec<String>,
    columns: std::collections::BTreeMap<String, Column>,
}

impl Builder {
    fn put(&mut self, name: &str, shape: Vec<usize>, data: Data) {
        self.order.push(name.to_string());
        self.columns.insert(name.to_string(), Column { shape, data });
    }
    fn f(&mut self, name: &str, shape: Vec<usize>, v: Vec<f64>) {
        self.put(name, shape, Data::F64(v));
    }
    fn i(&mut self, name: &str, shape: Vec<usize>, v: Vec<i64>) {
        self.put(name, shape, Data::I64(v));
    }
    fn b(&mut self, name: &str, shape: Vec<usize>, v: Vec<bool>) {
        self.put(name, shape, Data::Bool(v));
    }
}

/// `World.__init__(Rules(**given), seed, minds)`: ``given`` the rules a page or a config names,
/// ``defaults`` the Python's (``rules``: `Rules().to_dict()`, ``scenarios``: each scenario's
/// ``KEYS``), ``minds`` each founder's kind of mind (all learners where none).
pub fn make(given: &Map<String, Value>, defaults: &Value, seed: i64, minds: Option<&[i64]>) -> Result<Made, Error> {
    let base = defaults.get("rules").and_then(Value::as_object).ok_or_else(|| Error::Missing("the default rules".into()))?;
    let keys = defaults.get("scenarios").and_then(Value::as_object).ok_or_else(|| Error::Missing("the scenarios' keys".into()))?;
    let mut rules_dict = merged(given, base)?;
    let mut rules = Rules::read(&rules_named(&rules_dict, keys)?)?;
    let mut rng = Pcg64::from_entropy(&[seed as u64]);
    let (width, height) = (rules.width, rules.height);

    // -- the ground (`_ground`)
    let (w, h) = (width.ceil() as usize, height.ceil() as usize);
    let mut grass = vec![false; w * h];
    let mut tries = 0;
    while (grass.iter().filter(|&&g| g).count() as f64 / (w * h) as f64) < rules.grass && tries < 200 {
        let cx = rng.random() * width;
        let cy = rng.random() * height;
        let rad = 1.5 + 3.0 * rng.random();
        let reach = py_pow(rad, 2.0);
        for i in 0..w {
            for j in 0..h {
                let (dx, dy) = (i as f64 + 0.5 - cx, j as f64 + 0.5 - cy);
                if dx * dx + dy * dy < reach {
                    grass[i * h + j] = true;
                }
            }
        }
        tries += 1;
    }
    let mut rocks: Vec<(f64, f64, f64)> = Vec::new();
    let mut garden: Option<[f64; 3]> = None;
    if rules.garden {
        let cx = width * (0.3 + 0.4 * rng.random());
        let cy = height * (0.3 + 0.4 * rng.random());
        let (ring, rock) = (3.2, 0.7);
        let count = (2.0 * PI * ring / (2.0 * rock + rules.gap)).floor() as i64;
        let turn = rng.random() * 2.0 * PI;
        let ring = (2.0 * rock + rules.gap) / (2.0 * np::sin(PI / count as f64));
        for k in 0..count {
            let a = turn + 2.0 * PI * k as f64 / count as f64;
            rocks.push((cx + ring * np::cos(a), cy + ring * np::sin(a), rock));
        }
        garden = Some([cx, cy, ring]);
    }
    let inside = |x: f64, y: f64, rad: f64| rad < x && x < width - rad && rad < y && y < height - rad;
    for _ in 0..rules.ridges {
        let a = rng.random() * PI;
        let mut x = width * (0.15 + 0.7 * rng.random());
        let mut y = height * (0.15 + 0.7 * rng.random());
        for _ in 0..5 {
            let rad = 0.5 + 0.4 * rng.random();
            if clear(&rocks, x, y, rad + 0.3) && inside(x, y, rad) {
                rocks.push((x, y, rad));
            }
            let step = 2.0 * rad + 0.4 + 1.2 * rng.random();
            x += step * np::cos(a);
            y += step * np::sin(a);
        }
    }
    for _ in 0..rules.boulders {
        let x = rng.random() * width;
        let y = rng.random() * height;
        let rad = 0.4 + 0.5 * rng.random();
        if clear(&rocks, x, y, rad + 0.6) && inside(x, y, rad) {
            rocks.push((x, y, rad));
        }
    }
    let mut caves: Vec<(f64, f64, f64)> = Vec::new();
    let want_caves = rules.caves.max(0) as usize;
    for _ in 0..want_caves * 40 {
        if caves.len() >= want_caves {
            break;
        }
        let (rad, wall) = (rules.cave_r, 0.45);
        let x = rad + 1.5 + rng.random() * (width - 2.0 * rad - 3.0);
        let y = rad + 1.5 + rng.random() * (height - 2.0 * rad - 3.0);
        if !clear(&rocks, x, y, rad + 2.0 * wall + 0.8) {
            continue;
        }
        if caves.iter().any(|&(a, b, _)| np::hypot(x - a, y - b) < 2.0 * rad + 3.0) {
            continue;
        }
        if let Some(g) = garden {
            if np::hypot(x - g[0], y - g[1]) < rad + g[2] + 2.0 {
                continue;
            }
        }
        let door = rng.random() * 2.0 * PI - PI;
        let ring = rad + wall;
        let count = (2.0 * PI * ring / 0.75).ceil() as i64;
        let half = (rules.cave_gap / 2.0 + wall) / ring;
        for k in 0..count {
            let a = door + 2.0 * PI * (k as f64 + 0.5) / count as f64;
            if wrap(a - door).abs() >= half {
                rocks.push((x + ring * np::cos(a), y + ring * np::sin(a), wall));
            }
        }
        caves.push((x, y, door));
    }
    let mut plateaus: Vec<(f64, f64, f64)> = Vec::new();
    let want_plateaus = rules.plateaus.max(0) as usize;
    for _ in 0..want_plateaus * 20 {
        if plateaus.len() >= want_plateaus {
            break;
        }
        let rad = 1.8 + 1.0 * rng.random();
        let x = rad + 1.0 + rng.random() * (width - 2.0 * rad - 2.0);
        let y = rad + 1.0 + rng.random() * (height - 2.0 * rad - 2.0);
        if let Some(g) = garden {
            if np::hypot(x - g[0], y - g[1]) < rad + g[2] + 1.0 {
                continue;
            }
        }
        if plateaus.iter().all(|&(a, b, c)| np::hypot(x - a, y - b) > rad + c + 1.0) {
            plateaus.push((x, y, rad));
        }
    }
    let mut sites: Vec<(f64, f64)> = Vec::new();
    if let Some([cx, cy, ring]) = garden {
        for _ in 0..(rules.plants / 8).max(6) {
            let a = rng.random() * 2.0 * PI;
            let d = (ring - 1.4) * np::sqrt(rng.random());
            sites.push((cx + d * np::cos(a), cy + d * np::sin(a)));
        }
    }
    let in_cave = |x: f64, y: f64| -> i64 {  // `World.in_cave` of a place
        let mut best = 0usize;
        let mut low = f64::INFINITY;
        for (k, &(a, b, _)) in caves.iter().enumerate() {
            let d = np::hypot(x - a, y - b) - rules.cave_r;
            if d < low {
                low = d;
                best = k;
            }
        }
        if low < 0.0 { best as i64 } else { -1 }
    };
    let mut tries = 0i64;
    while (sites.len() as i64) < rules.plants && tries < 100 * rules.plants {
        tries += 1;
        let x = 0.5 + rng.random() * (width - 1.0);
        let y = 0.5 + rng.random() * (height - 1.0);
        if clear(&rocks, x, y, 0.5) && (caves.is_empty() || in_cave(x, y) < 0) {
            sites.push((x, y));
        }
    }
    let kinds = rules.plant_hues.len() as i64;
    let plant_kind: Vec<i64> = (0..sites.len()).map(|_| rng.integers(0, kinds)).collect();
    let plant_energy: Vec<f64> = plant_kind.iter().map(|&k| rules.plant_energy[k as usize]).collect();

    // -- the arrays (`World.ARRAYS`, in its order)
    let cap = (rules.cap + floor_room(&rules)) as usize;
    let notes = NOTES as usize;
    let mut b = Builder { order: Vec::new(), columns: Default::default() };
    b.b("grass", vec![w, h], grass);
    let col = |v: &[(f64, f64, f64)], k: usize| -> Vec<f64> { v.iter().map(|t| [t.0, t.1, t.2][k]).collect() };
    for (k, name) in ["rock_x", "rock_y", "rock_r"].iter().enumerate() {
        b.f(name, vec![rocks.len()], col(&rocks, k));
    }
    b.f("plant_x", vec![sites.len()], sites.iter().map(|s| s.0).collect());
    b.f("plant_y", vec![sites.len()], sites.iter().map(|s| s.1).collect());
    b.i("plant_kind", vec![sites.len()], plant_kind);
    b.f("plant_energy", vec![sites.len()], plant_energy);
    b.i("plant_ripe_at", vec![sites.len()], vec![0; sites.len()]);
    // a grace year (v2's poison_grace): the poison milder until the first summer
    let top = rules.plant_poison.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let poison: Vec<f64> = if rules.poison_grace != 0.0 && top > 0.0 {
        rules.plant_poison.iter().map(|&p| p * (rules.poison_grace.max(0.0) / top)).collect()
    } else {
        rules.plant_poison.clone()
    };
    b.f("poison", vec![rules.plant_poison.len()], poison);
    b.b("alive", vec![cap], vec![false; cap]);
    for name in ["uid", "parent", "family"] {
        b.i(name, vec![cap], vec![-1; cap]);
    }
    b.i("generation", vec![cap], vec![0; cap]);
    b.i("mind", vec![cap], vec![0; cap]);
    b.f("genome", vec![cap, COUNT], vec![0.0; cap * COUNT]);
    for name in ["x", "y", "heading", "speed", "energy"] {
        b.f(name, vec![cap], vec![0.0; cap]);
    }
    for name in ["born", "dies", "last_birth"] {
        b.i(name, vec![cap], vec![0; cap]);
    }
    for name in ["hurt", "bump", "fed", "life", "joy"] {
        b.f(name, vec![cap], vec![0.0; cap]);
    }
    b.i("mate", vec![cap], vec![-1; cap]);
    b.i("mate_until", vec![cap], vec![0; cap]);
    b.f("urge", vec![cap], vec![0.0; cap]);
    b.i("parent2", vec![cap], vec![-1; cap]);
    for name in ["sick_until", "action", "decided_at", "next_decide"] {
        b.i(name, vec![cap], vec![0; cap]);
    }
    b.i("hold", vec![cap], vec![1; cap]);
    b.f("records", vec![cap], vec![0.0; cap]);
    b.i("sound_slot", vec![0], vec![]);
    b.f("sound_x", vec![0], vec![]);
    b.f("sound_y", vec![0], vec![]);
    b.i("calling", vec![cap, notes], vec![-1; cap * notes]);
    b.i("call_at", vec![cap], vec![0; cap]);
    b.f("echo", vec![cap, HEARD as usize], vec![0.0; cap * HEARD as usize]);
    b.i("echo_until", vec![cap], vec![0; cap]);
    b.f("eaten", vec![cap], vec![0.0; cap]);
    for name in ["meat_x", "meat_y", "meat_energy"] {
        b.f(name, vec![0], vec![]);
    }
    b.i("meat_until", vec![0], vec![]);
    b.f("founder_genomes", vec![0, COUNT], vec![]);  // set below, after the founders
    b.i("founder_minds", vec![0], vec![]);
    b.i("item_kind", vec![0], vec![]);
    for name in ["item_x", "item_y", "item_energy", "item_hue"] {
        b.f(name, vec![0], vec![]);
    }
    b.i("item_by", vec![0], vec![]);
    b.i("holding", vec![cap], vec![-1; cap]);
    for name in ["item_ox", "item_oy", "item_vx", "item_vy"] {
        b.f(name, vec![0], vec![]);
    }
    for name in ["item_at", "item_by_kick", "nut_first", "nut_at"] {
        b.i(name, vec![0], vec![]);
    }
    b.f("pit_x", vec![0], vec![]);
    b.f("pit_y", vec![0], vec![]);
    b.b("pit_full", vec![0], vec![]);
    b.i("held_until", vec![cap], vec![0; cap]);
    b.f("impress", vec![cap], vec![0.0; cap]);
    b.i("impress_by", vec![cap], vec![-1; cap]);
    for (k, name) in ["plateau_x", "plateau_y", "plateau_r"].iter().enumerate() {
        b.f(name, vec![plateaus.len()], col(&plateaus, k));
    }
    b.b("cloned", vec![cap], vec![false; cap]);
    for (k, name) in ["cave_x", "cave_y", "cave_door"].iter().enumerate() {
        b.f(name, vec![caves.len()], col(&caves, k));
    }
    b.i("said", vec![cap, notes], vec![-1; cap * notes]);
    b.i("marked_at", vec![cap], vec![-1; cap]);
    b.f("sign_x", vec![0], vec![]);
    b.f("sign_y", vec![0], vec![]);
    b.i("sign_word", vec![0, notes], vec![]);
    for name in ["sign_by", "sign_at", "sign_until"] {
        b.i(name, vec![0], vec![]);
    }
    b.i("species", vec![cap], vec![0; cap]);
    b.i("founder_species", vec![0], vec![]);

    // -- v2's state, before the scenarios': when each was last harmed and alone (the selection
    // rules), whom each young one watched (watching), and each animal's clade with the clades
    // the censuses found
    if rules.bud_alone > 0.0 || rules.hurt_rest > 0.0 {
        b.i("extra/selection/harmed", vec![cap], vec![-1; cap]);
        b.i("extra/selection/alone_since", vec![cap], vec![-1; cap]);
    }
    if rules.watching {  // the parent each young one watched, and its action
        b.i("extra/watching/of", vec![cap], vec![-1; cap]);
        b.i("extra/watching/copied", vec![cap], vec![-1; cap]);
    }
    if rules.tallies {  // each animal's young born, kills, and the uid of the last that bit it
        b.i("extra/tally/young", vec![cap], vec![0; cap]);
        b.i("extra/tally/kills", vec![cap], vec![0; cap]);
        b.i("extra/tally/by", vec![cap], vec![-1; cap]);
    }
    if rules.census > 0.0 {
        b.i("extra/census/clade", vec![cap], vec![-1; cap]);
        for key in ["id", "from", "born", "count"] {
            b.i(&format!("extra/census/{key}"), vec![0], vec![]);
        }
        b.i("extra/census/name", vec![0, notes], vec![]);
        b.i("extra/census/at", vec![1], vec![-1]);
        b.b("extra/census/outlier", vec![cap], vec![false; cap]);
    }

    // -- the scenarios' state, in the order the rules name them (`setup`)
    let scenarios = rules.scenarios.clone();
    let mut talked = false;  // taught_words and born_calls share the talk's state (`talk_setup`)
    for s in &scenarios {
        let name = s.name.as_str();
        let x = |key: &str| s.get(key);
        let put_f = |b: &mut Builder, key: &str, shape: Vec<usize>, v: Vec<f64>| b.f(&format!("extra/{name}/{key}"), shape, v);
        match name {
            "darkness" => {
                rules.night = true;
                rules.night_sight = x("night_sight");
                rules.day = x("day");
                rules_dict.insert("night".into(), json!(true));
                rules_dict.insert("night_sight".into(), json!(x("night_sight")));
                rules_dict.insert("day".into(), json!(x("day")));
            }
            "hazards" => {
                let given = s.lists.get("places").cloned().unwrap_or_default();
                let n = (x("patches") as i64 + x("movers") as i64).max(0) as usize;
                let mx: Vec<f64> = (0..n).map(|_| rng.uniform(2.0, width - 2.0)).collect();
                let my: Vec<f64> = (0..n).map(|_| rng.uniform(2.0, height - 2.0)).collect();
                let mut spots = given.clone();
                for k in 0..n {
                    spots.extend([mx[k], my[k], x("radius")]);
                }
                let count = spots.len() / 3;
                let movers = x("movers") as i64 as usize;
                let moving: Vec<f64> = (0..count).map(|k| if k >= count - movers.min(count) { 1.0 } else { 0.0 }).collect();
                let heading: Vec<f64> = (0..count).map(|_| rng.uniform(-PI, PI)).collect();
                put_f(&mut b, "spots", vec![count, 3], spots);
                put_f(&mut b, "moving", vec![count], moving);
                put_f(&mut b, "heading", vec![count], heading);
            }
            "predators" => {
                let n = x("count") as i64 as usize;
                let px: Vec<f64> = (0..n).map(|_| rng.uniform(1.0, width - 1.0)).collect();
                let py: Vec<f64> = (0..n).map(|_| rng.uniform(1.0, height - 1.0)).collect();
                let ph: Vec<f64> = (0..n).map(|_| rng.uniform(-PI, PI)).collect();
                put_f(&mut b, "x", vec![n], px);
                put_f(&mut b, "y", vec![n], py);
                put_f(&mut b, "heading", vec![n], ph);
                b.i(&format!("extra/{name}/until"), vec![n], vec![0; n]);
            }
            "herd" => {
                let n = x("beasts") as i64 as usize;
                let k = x("waypoints") as i64 as usize;
                let side = (rng.random() * 2.0) as i64;
                let mut xs = vec![1.0];
                xs.extend((0..k).map(|_| 0.15 * width + 0.7 * width * rng.random()));
                xs.push(width - 1.0);
                let mut ys = vec![height * (0.2 + 0.6 * rng.random())];
                ys.extend((0..k).map(|_| 0.15 * height + 0.7 * height * rng.random()));
                ys.push(height * (0.2 + 0.6 * rng.random()));
                let order = np::argsort_stable(&xs);
                let (mut xs, mut ys): (Vec<f64>, Vec<f64>) = (order.iter().map(|&i| xs[i]).collect(), order.iter().map(|&i| ys[i]).collect());
                if side != 0 {
                    let nx: Vec<f64> = ys.iter().map(|&v| v * width / height).collect();
                    let ny: Vec<f64> = xs.iter().map(|&v| v * height / width).collect();
                    xs = nx;
                    ys = ny;
                }
                let need = (x("need") as i64).max(1) as usize;
                put_f(&mut b, "route_x", vec![xs.len()], xs.clone());
                put_f(&mut b, "route_y", vec![ys.len()], ys);
                for key in ["x", "y", "heading"] {
                    put_f(&mut b, key, vec![n], vec![0.0; n]);
                }
                b.i(&format!("extra/{name}/leg"), vec![n], vec![0; n]);
                b.i(&format!("extra/{name}/alive"), vec![n], vec![0; n]);
                b.i(&format!("extra/{name}/bit_uid"), vec![n, need], vec![-1; n * need]);
                b.i(&format!("extra/{name}/bit_at"), vec![n, need], vec![-1_000_000_000; n * need]);
                b.i(&format!("extra/{name}/next"), vec![1], vec![(x("first") / rules.dt) as i64]);
            }
            "tornado" => {
                for key in ["x", "y", "heading"] {
                    put_f(&mut b, key, vec![1], vec![0.0]);
                }
                for key in ["alive", "born", "until"] {
                    b.i(&format!("extra/{name}/{key}"), vec![1], vec![0]);
                }
                b.i(&format!("extra/{name}/next"), vec![1], vec![(x("first") / rules.dt) as i64]);
            }
            "two_to_open" => {
                let n = sites.len();
                let shut: Vec<bool> = (0..n).map(|_| rng.random() < x("share")).collect();
                b.b(&format!("extra/{name}/shut"), vec![n], shut);
                b.i(&format!("extra/{name}/first"), vec![n], vec![-1; n]);
                b.i(&format!("extra/{name}/at"), vec![n], vec![-1_000_000_000; n]);
            }
            "feast" => feast_setup(&mut b, &mut rng, s, &rules, &rocks, &caves, cap),
            "tides" => tides_setup(&mut b, &mut rng, s, &rules, cap),
            "arena" => {
                // the standings' table, empty until the species are placed (`arena::place`)
                b.i("extra/arena/table", vec![0, 6], vec![]);
                b.i("extra/arena/contact", vec![0, 0], vec![]);
                b.i("extra/arena/last_uid", vec![0], vec![]);
                b.i("extra/arena/over", vec![2], vec![0, -1]);
                b.i("extra/arena/who", vec![cap], vec![-1; cap]);
                b.i("extra/arena/young", vec![cap], vec![0; cap]);
                b.i("extra/arena/kills", vec![cap], vec![0; cap]);
            }
            "labyrinth" => labyrinth_setup(&mut b, &mut rng, s, &rules, cap),
            "taught_words" | "born_calls" if !talked => {
                talked = true;
                let notes = super::consts::NOTES as usize;
                b.i("extra/talk/owner", vec![cap], vec![-1; cap]);
                b.i("extra/talk/heard_word", vec![cap, notes], vec![-1; cap * notes]);
                for key in ["heard_from", "heard_at", "listened_at"] {
                    b.i(&format!("extra/talk/{key}"), vec![cap], vec![-1; cap]);
                }
                b.i("extra/talk/said_at", vec![cap, 7], vec![-1; cap * 7]);
            }
            _ => {}  // seasons, and a scenario of no state: `extra[NAME] = {}`
        }
    }

    let mut world = World {
        order: b.order, columns: b.columns, rules: rules.clone(), rng, seed, tick: 0, next_uid: 0,
        lush_until: 0, dry_until: 0, season_shift: 0, log: Log::new(rules.plant_hues.len()), eyes_kept: None,
    };

    // -- stones, pebbles, the plateaus' stones and nuts
    for (kind, many) in [(PEBBLE, world.rules.pebbles), (STONE, world.rules.stones)] {
        for _ in 0..many.max(0) {
            let (x, y) = world.free_place(None, 0.6);
            world.add_item(kind, x, y, 0.0, -1.0);
        }
    }
    for &(px, py, pr) in &plateaus {
        for _ in 0..2 {
            let a = world.rng.random() * 2.0 * PI;
            let d = pr - 0.6;
            world.add_item(STONE, px + d * np::cos(a), py + d * np::sin(a), 0.0, -1.0);
        }
    }
    for _ in 0..world.rules.nuts.max(0) {
        let (x, y) = world.free_place(None, 0.6);
        let energy = world.rules.nut_energy;
        world.add_item(NUT, x, y, energy, NUT_HUE);
    }

    // -- the founders (`genes.founders` over the genes a birth draws, the preset's genes, the
    // fixed genes, the hunters' line): the first `gene_draws()` genes spread, the rest at their
    // starts
    let count = world.rules.founders.max(0) as usize;
    let spread = world.rules.spread;
    let drawn = world.gene_draws();
    let mut genomes = vec![0.0; count * COUNT];
    for i in 0..count {
        for g in 0..COUNT {
            genomes[i * COUNT + g] = if g < drawn {
                genes::START[g] + spread * genes::SPREAD[g] * world.rng.standard_normal()
            } else {
                genes::START[g]
            };
        }
    }
    let draws: Vec<usize> = (0..drawn).filter(|&g| genes::KIND[g] == genes::Kind::Draw).collect();
    for i in 0..count {
        for &g in &draws {
            genomes[i * COUNT + g] = world.rng.random();
        }
    }
    for i in 0..count {
        fit(&mut genomes[i * COUNT..(i + 1) * COUNT]);
    }
    let founder_genes = world.rules.founder_genes.clone();
    for (name, &value) in &founder_genes {
        if let Some(g) = genes::NAMES.iter().position(|n| n == name) {
            for i in 0..count {
                genomes[i * COUNT + g] = value;
            }
        }
    }
    for i in 0..count {
        let mut row = genomes[i * COUNT..(i + 1) * COUNT].to_vec();
        world.held(&mut row);
        genomes[i * COUNT..(i + 1) * COUNT].copy_from_slice(&row);
    }
    let hunters = world.rules.hunters.max(0) as usize;
    let species: Vec<i64> = (0..count).map(|i| (i >= count.saturating_sub(hunters)) as i64).collect();
    for i in 0..count {
        if species[i] == 1 {
            genomes[i * COUNT + at::JAW] = world.rules.hunter_jaw;
            genomes[i * COUNT + at::GUT] = 1.0;
            genomes[i * COUNT + at::HUE] = 0.98;
        }
    }
    for i in 0..count {
        let row = genomes[i * COUNT..(i + 1) * COUNT].to_vec();
        let room = 0.3 * row[at::SIZE] + 0.02;
        let place = world.free_place(None, room);
        let kind = minds.and_then(|m| m.get(i).copied()).unwrap_or(0);
        let energy = world.rules.newborn;
        let slot = world.bear(&row, place, kind, -1, i as i64, 0, energy, species[i]);
        if world.rules.founder_store > 0.0 {  // v2: founders start fuller
            let fill = world.rules.founder_store * world.store(slot);
            world.f_mut("energy")[slot] = fill;
        }
    }
    world.log.events.clear();
    let living = world.living();
    let fg: Vec<f64> = living.iter().flat_map(|&s| world.f("genome")[s * COUNT..(s + 1) * COUNT].to_vec()).collect();
    let fm: Vec<i64> = living.iter().map(|&s| world.i("mind")[s]).collect();
    let fs: Vec<i64> = living.iter().map(|&s| world.i("species")[s]).collect();
    let n = living.len();
    world.columns.insert("founder_genomes".into(), Column { shape: vec![n, COUNT], data: Data::F64(fg) });
    world.columns.insert("founder_minds".into(), Column { shape: vec![n], data: Data::I64(fm) });
    world.columns.insert("founder_species".into(), Column { shape: vec![n], data: Data::I64(fs) });
    Ok(Made { world, rules: rules_dict, garden, founders: count })
}

/// `World.state()["record"]` as Python writes it (`json.dumps` of the rules as `Rules.to_dict`,
/// the seed, the clock, the year's shift, the genes' names, the next uid, the garden, the edits
/// and the generator's state).
pub fn record(world: &World, rules: &Map<String, Value>, garden: Option<[f64; 3]>, edits: &Value) -> String {
    let garden = match garden {
        Some(g) => format!("[{}, {}, {}]", pyjson::float_repr(g[0]), pyjson::float_repr(g[1]), pyjson::float_repr(g[2])),
        None => "null".into(),
    };
    let names = format!("[{}]", genes::NAMES.iter().map(|n| pyjson::string(n)).collect::<Vec<_>>().join(", "));
    format!(concat!("{{\"rules\": {}, \"seed\": {}, \"tick\": {}, \"lush_until\": {}, \"dry_until\": {}, ",
                    "\"season_shift\": {}, \"genes\": {}, \"next_uid\": {}, \"garden\": {}, \"edits\": {}, ",
                    "\"rng\": {{\"bit_generator\": \"PCG64\", \"state\": {{\"state\": {}, \"inc\": {}}}, ",
                    "\"has_uint32\": {}, \"uinteger\": {}}}}}"),
            pyjson::dumps(&Value::Object(rules.clone())), world.seed, world.tick, world.lush_until, world.dry_until,
            world.season_shift, names, world.next_uid, garden, pyjson::dumps(edits), world.rng.state, world.rng.inc,
            world.rng.has_uint32 as i64, world.rng.uinteger)
}

/// A world made on named arrays (for the gates): ``rules`` and ``defaults`` (JSON text), ``seed``
/// and, where given, ``minds``. Gives the world as `World::write` names it, ``record`` (its JSON
/// text) and ``counts`` (JSON).
pub fn call_make(input: &Named) -> Result<Named, Error> {
    let text = |n: &str| super::named::text(input, n);
    let given: Value = serde_json::from_str(&text("rules")?).map_err(|_| Error::Name)?;
    let defaults: Value = serde_json::from_str(&text("defaults")?).map_err(|_| Error::Name)?;
    let minds = if input.has("minds") { Some(input.i64s("minds")?) } else { None };
    let made = make(given.as_object().ok_or(Error::Name)?, &defaults, input.i64("seed")?, minds.as_deref())?;
    let mut out = Named::new();
    made.world.write(&mut out, "");
    super::named::put_text(&mut out, "record", &record(&made.world, &made.rules, made.garden, &json!([])));
    super::named::put_text(&mut out, "counts", &made.world.log.counts.to_string());
    Ok(out)
}

/// `tides.setup`: the islands on a ring (the ring's turn; each island's distance and radius),
/// the bridges' heights, the islands' food order, and the world's plants moved onto the islands
/// by their food (an island, an angle and a distance each), in `wild/scenarios/tides.py`'s order
/// and draws.
fn tides_setup(b: &mut Builder, rng: &mut Pcg64, s: &super::rules::Scenario, rules: &Rules, cap: usize) {
    let (width, height) = (rules.width, rules.height);
    let n = (s.get("islands") as i64).max(2) as usize;
    let side = if rules.width < rules.height { rules.width } else { rules.height };  // Python's min
    let turn = rng.random() * 2.0 * PI;
    let (mut cx, mut cy, mut cr) = (vec![0.0; n], vec![0.0; n], vec![0.0; n]);
    for k in 0..n {
        let a = turn + 2.0 * PI * k as f64 / n as f64;
        let d = s.get("ring") * side * (0.9 + 0.2 * rng.random());
        cr[k] = s.get("island_r") * (0.85 + 0.3 * rng.random());
        cx[k] = width / 2.0 + d * np::cos(a);
        cy[k] = height / 2.0 + d * np::sin(a);
    }
    let nb = if n == 2 { 1 } else { n };
    let ba: Vec<i64> = (0..nb as i64).collect();
    let bb: Vec<i64> = ba.iter().map(|&k| (k + 1) % n as i64).collect();
    let mut heights = vec![0.0; nb];
    for h in heights.iter_mut() {
        *h = s.get("low_min") + (s.get("low_max") - s.get("low_min")) * rng.random();
    }
    let order: Vec<f64> = (0..n).map(|_| rng.random()).collect();
    let first = np::argsort_stable(&order);
    let ranks: Vec<f64> = np::argsort_stable(&first.iter().map(|&v| v as f64).collect::<Vec<_>>()).iter().map(|&v| v as f64).collect();
    let food: Vec<f64> = ranks.iter().map(|&rank| s.get("richest") + (s.get("poorest") - s.get("richest")) * rank / ((n - 1).max(1)) as f64).collect();
    let mut cum = vec![0.0; n];
    let mut total = 0.0;
    for k in 0..n {
        total += food[k];
        cum[k] = total;
    }
    let plants = b.columns["plant_x"].shape[0];
    let (mut px, mut py) = (vec![0.0; plants], vec![0.0; plants]);
    for q in 0..plants {
        let u = rng.random() * cum[n - 1];
        let j = cum.iter().filter(|&&c| c <= u).count().min(n - 1);
        let a = rng.random() * 2.0 * PI;
        let d = 0.85 * cr[j] * np::sqrt(rng.random());
        px[q] = np::clip(cx[j] + d * np::cos(a), 0.5, width - 0.5);
        py[q] = np::clip(cy[j] + d * np::sin(a), 0.5, height - 0.5);
    }
    for (name, v) in [("plant_x", px), ("plant_y", py)] {
        if let Data::F64(old) = &mut b.columns.get_mut(name).expect("the plants' arrays").data {
            *old = v;
        }
    }
    let k = |name: &str| format!("extra/tides/{name}");
    b.f(&k("cx"), vec![n], cx);
    b.f(&k("cy"), vec![n], cy);
    b.f(&k("cr"), vec![n], cr);
    b.f(&k("food"), vec![n], food);
    b.i(&k("ba"), vec![nb], ba);
    b.i(&k("bb"), vec![nb], bb);
    b.f(&k("height"), vec![nb], heights);
    b.i(&k("open"), vec![nb], vec![0; nb]);
    for (name, v) in [("who", -1), ("island", -1)] {
        b.i(&k(name), vec![cap], vec![v; cap]);
    }
    b.f(&k("px"), vec![cap], vec![0.0; cap]);
    b.f(&k("py"), vec![cap], vec![0.0; cap]);
    for (name, v) in [("wet", -1), ("swam", 0), ("on", -1), ("gone", -1)] {
        b.i(&k(name), vec![cap], vec![v; cap]);
    }
    b.i(&k("tally"), vec![9], vec![0; 9]);
}

/// A world of any preset started from species slots, made in the crate (`wild.slots.start`): the
/// world of the slots' rules (``rules``, as `wild.slots.slot_rules` gives them), ``defaults`` and
/// ``seed``, then the slots placed (`slots::place`, as `slots::read` reads them).
pub fn call_species(input: &Named) -> Result<Named, Error> {
    let text = |n: &str| super::named::text(input, n);
    let given: Value = serde_json::from_str(&text("rules")?).map_err(|_| Error::Name)?;
    let defaults: Value = serde_json::from_str(&text("defaults")?).map_err(|_| Error::Name)?;
    let mut made = make(given.as_object().ok_or(Error::Name)?, &defaults, input.i64("seed")?, None)?;
    let slots = super::slots::read(input)?;
    super::slots::place(&mut made.world, &slots);
    let mut out = Named::new();
    made.world.write(&mut out, "");
    super::named::put_text(&mut out, "record", &record(&made.world, &made.rules, made.garden, &json!([])));
    super::named::put_text(&mut out, "counts", &made.world.log.counts.to_string());
    Ok(out)
}

/// An arena's world made in the crate (`wild.arena.open_arena`): the world of the arena's rules
/// (``rules``, as `wild.arena.arena_rules` gives them), ``defaults`` and ``seed``, then the species
/// placed (`scenarios::arena::place`, the species as `scenarios::arena::samples` reads them).
pub fn call_arena(input: &Named) -> Result<Named, Error> {
    let text = |n: &str| super::named::text(input, n);
    let given: Value = serde_json::from_str(&text("rules")?).map_err(|_| Error::Name)?;
    let defaults: Value = serde_json::from_str(&text("defaults")?).map_err(|_| Error::Name)?;
    let mut made = make(given.as_object().ok_or(Error::Name)?, &defaults, input.i64("seed")?, None)?;
    let (samples, counts) = super::scenarios::arena::samples(input)?;
    let cfg = made.world.rules.scenarios.iter().find(|s| s.name == "arena").cloned().ok_or(Error::Name)?;
    super::scenarios::arena::place(&mut made.world, &cfg, &samples, &counts);
    let mut out = Named::new();
    made.world.write(&mut out, "");
    super::named::put_text(&mut out, "record", &record(&made.world, &made.rules, made.garden, &json!([])));
    super::named::put_text(&mut out, "counts", &made.world.log.counts.to_string());
    Ok(out)
}

/// `feast.setup`: the feeding sites (a place clear of rocks and huts, apart from the others; a
/// period and a first burst; plants around it, appended to the world's, unripe until the first
/// burst) and the scenario's state, in `wild/scenarios/feast.py`'s order and draws.
fn feast_setup(b: &mut Builder, rng: &mut Pcg64, s: &super::rules::Scenario, rules: &Rules,
               rocks: &[(f64, f64, f64)], caves: &[(f64, f64, f64)], cap: usize) {
    let (width, height, dt) = (rules.width, rules.height, rules.dt);
    let n = s.get("sites") as i64 as usize;
    let per = s.get("site_plants") as i64 as usize;
    let site_r = s.get("site_r");
    let (mut sx, mut sy): (Vec<f64>, Vec<f64>) = (Vec::new(), Vec::new());
    let by_huts = s.get("by_huts") != 0.0 && !caves.is_empty();
    let mut huts: Vec<i64> = Vec::new();
    for t in 0..n * 40 {
        if sx.len() >= n {
            break;
        }
        let (x, y);
        let mut c = -1i64;
        if by_huts {
            // before a hut's door, a few metres out: the huts in turn, each its own first
            c = (t % caves.len()) as i64;
            let distinct = huts.iter().collect::<std::collections::BTreeSet<_>>().len();
            if huts.contains(&c) && distinct < caves.len() {
                continue;
            }
            let (cx, cy, door) = caves[c as usize];
            let a = door + (rng.random() - 0.5) * 1.2;
            let d = rules.cave_r + 0.45 + site_r + 1.0 + 1.5 * rng.random();
            x = cx + d * np::cos(a);
            y = cy + d * np::sin(a);
            if !(site_r + 0.5 < x && x < width - site_r - 0.5 && site_r + 0.5 < y && y < height - site_r - 0.5) {
                continue;
            }
        } else {
            x = 3.0 + rng.random() * (width - 6.0);
            y = 3.0 + rng.random() * (height - 6.0);
        }
        if !rocks.iter().all(|&(a, c, r)| np::hypot(x - a, y - c) >= r + site_r + 0.6) {
            continue;
        }
        let keep = if by_huts { 1.0 } else { 2.5 };
        if !caves.iter().all(|&(a, c, _)| np::hypot(x - a, y - c) >= rules.cave_r + site_r + keep) {
            continue;
        }
        if sx.iter().zip(&sy).any(|(&a, &c)| np::hypot(x - a, y - c) < 6.0) {
            continue;
        }
        sx.push(x);
        sy.push(y);
        huts.push(c);
    }
    let m = sx.len();
    let (mut period, mut offset) = (vec![0i64; m], vec![0i64; m]);
    let first = b.columns["plant_x"].shape[0] as i64;
    let (mut px, mut py, mut ripe) = (Vec::new(), Vec::new(), Vec::new());
    for k in 0..m {
        let seconds = s.get("period_min") + (s.get("period_max") - s.get("period_min")) * rng.random();
        period[k] = ((seconds / dt) as i64).max((s.get("burst") / dt) as i64 + 1);
        offset[k] = (s.get("first") / dt) as i64 + (rng.random() * period[k] as f64) as i64;
        for j in 0..per {
            let a = rng.random() * 2.0 * PI;
            if by_huts && (j as f64) < s.get("inside") {
                // on its hut's floor, at the back
                let (cx, cy, door) = caves[huts[k] as usize];
                let a = door + PI + (a / (2.0 * PI) - 0.5) * 1.6;
                let d = rules.cave_r * (0.45 + 0.3 * rng.random());
                px.push(cx + d * np::cos(a));
                py.push(cy + d * np::sin(a));
            } else {
                let d = 0.3 + (site_r - 0.3) * rng.random();
                px.push(np::clip(sx[k] + d * np::cos(a), 0.5, width - 0.5));
                py.push(np::clip(sy[k] + d * np::sin(a), 0.5, height - 0.5));
            }
            ripe.push(offset[k]);
        }
    }
    let grow = |b: &mut Builder, name: &str, more: Data| {
        let c = b.columns.get_mut(name).expect("the plants' arrays");
        match (&mut c.data, more) {
            (Data::F64(v), Data::F64(w)) => { c.shape[0] += w.len(); v.extend(w); }
            (Data::I64(v), Data::I64(w)) => { c.shape[0] += w.len(); v.extend(w); }
            _ => unreachable!("a plant array of its own type"),
        }
    };
    let added = px.len();
    grow(b, "plant_x", Data::F64(px));
    grow(b, "plant_y", Data::F64(py));
    grow(b, "plant_kind", Data::I64(vec![0; added]));
    grow(b, "plant_energy", Data::F64(vec![rules.plant_energy[0]; added]));
    grow(b, "plant_ripe_at", Data::I64(ripe));
    let (nb, nc) = (s.get("beasts") as i64 as usize, caves.len());
    let k = |name: &str| format!("extra/feast/{name}");
    b.f(&k("site_x"), vec![m], sx);
    b.f(&k("site_y"), vec![m], sy);
    b.i(&k("site_hut"), vec![m], huts);
    b.i(&k("period"), vec![m], period);
    b.i(&k("offset"), vec![m], offset);
    b.i(&k("first_plant"), vec![1], vec![first]);
    for name in ["pre", "off", "during"] {
        b.i(&k(name), vec![m], vec![0; m]);
    }
    b.i(&k("raid"), vec![5], vec![0, 0, 0, (s.get("first_raid") / dt) as i64, 0]);
    b.f(&k("entry"), vec![2], vec![0.0; 2]);
    for name in ["bx", "by", "bh"] {
        b.f(&k(name), vec![nb], vec![0.0; nb]);
    }
    b.i(&k("alive"), vec![nb], vec![0; nb]);
    b.i(&k("rest"), vec![nb], vec![0; nb]);
    for (name, v) in [("who", -1), ("site", -1), ("hut", -1), ("heard", 0), ("out0", 0)] {
        b.i(&k(name), vec![cap], vec![v; cap]);
    }
    for (name, v) in [("left_uid", -1), ("left_at", -1_000_000_000), ("in_uid", -1), ("in_at", -1_000_000_000)] {
        b.i(&k(name), vec![nc], vec![v; nc]);
    }
    b.i(&k("tally"), vec![22], vec![0; 22]);
    for name in ["raid_t0", "raid_alive", "raid_in0", "raid_in5", "raid_kills", "raid_calls", "raid_gen"] {
        b.i(&k(name), vec![0], vec![]);
    }
}

/// A column of the builder grown at its end (`np.concatenate([a, more])`).
fn grow(b: &mut Builder, name: &str, more: Data) {
    let c = b.columns.get_mut(name).expect("an array the world holds");
    match (&mut c.data, more) {
        (Data::F64(v), Data::F64(w)) => { c.shape[0] += w.len(); v.extend(w); }
        (Data::I64(v), Data::I64(w)) => { c.shape[0] += w.len(); v.extend(w); }
        _ => unreachable!("an array of its own type"),
    }
}

/// `labyrinth.setup`: the maze (the walk, the chamber, loops, tunnels and doors), its stones
/// appended to the rocks, the corridor plants and the garden appended to the plants, the
/// minotaurs' cells, and the scenario's state, in `wild/scenarios/labyrinth.py`'s order and draws.
fn labyrinth_setup(b: &mut Builder, rng: &mut Pcg64, s: &super::rules::Scenario, rules: &Rules, cap: usize) {
    use super::scenarios::labyrinth::{chamber, edges, in_cell, run, segment, DOOR, OPEN, TALLY_LEN, TUNNEL, WALL};
    let n = s.get("cells") as i64 as usize;
    let size = rules.width / n as f64;
    let walls = edges(n);
    let mut state = vec![WALL; walls.len()];
    let index = |a: usize, c: usize| walls.iter().position(|&p| p == (a.min(c), a.max(c)));
    let start = (rng.random() * (n * n) as f64) as usize;
    let mut seen = vec![false; n * n];
    seen[start] = true;
    let mut stack = vec![start];
    while let Some(&c) = stack.last() {
        let (i, j) = (c % n, c / n);
        let mut nbrs = Vec::new();
        for (d, ok) in [(c + 1, i < n - 1), (c + n, j < n - 1), (c.wrapping_sub(1), i > 0), (c.wrapping_sub(n), j > 0)] {
            if ok && !seen[d] {
                nbrs.push(d);
            }
        }
        if nbrs.is_empty() {
            stack.pop();
            continue;
        }
        let d = nbrs[(rng.random() * nbrs.len() as f64) as usize];
        state[index(c, d).unwrap()] = OPEN;
        seen[d] = true;
        stack.push(d);
    }
    let goal = chamber(n);
    for &a in &goal {
        for &c in &goal {
            if a < c {
                if let Some(e) = walls.iter().position(|&p| p == (a, c)) {
                    state[e] = OPEN;
                }
            }
        }
    }
    let (loops, tunnels) = (s.get("loops"), s.get("tunnels"));
    for e in 0..walls.len() {
        if state[e] != WALL {
            continue;
        }
        let u = rng.random();
        if u < loops {
            state[e] = OPEN;
        } else if u < loops + tunnels {
            state[e] = TUNNEL;
        }
    }
    if s.get("doors") > 0.0 {
        for e in 0..walls.len() {
            if state[e] == OPEN && rng.random() < s.get("doors") {
                state[e] = DOOR;
            }
        }
    }
    let (wall_r, spacing, gap) = (s.get("wall_r"), s.get("spacing"), s.get("tunnel_gap"));
    let mut stones: Vec<(f64, f64)> = Vec::new();
    for e in 0..walls.len() {
        let (x0, y0, x1, y1) = segment(n, size, e);
        if state[e] == WALL {
            stones.extend(run(x0, y0, x1, y1, spacing));
        } else if state[e] == TUNNEL {
            let (mx, my) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
            let half = gap / 2.0 + wall_r;
            let (ux, uy) = ((x1 - x0) / size, (y1 - y0) / size);
            stones.extend(run(x0, y0, mx - ux * half, my - uy * half, spacing));
            stones.extend(run(mx + ux * half, my + uy * half, x1, y1, spacing));
        }
    }
    let doors: Vec<usize> = (0..walls.len()).filter(|&e| state[e] == DOOR).collect();
    let first_door_rock = b.columns["rock_x"].shape[0] + stones.len();
    let (mut door_first, mut door_count, mut home) = (Vec::new(), Vec::new(), Vec::new());
    for &e in &doors {
        let (x0, y0, x1, y1) = segment(n, size, e);
        let row = run(x0, y0, x1, y1, spacing);
        door_first.push((first_door_rock + home.len()) as i64);
        door_count.push(row.len() as i64);
        home.extend(row);
    }
    let all: Vec<(f64, f64)> = stones.iter().chain(home.iter()).copied().collect();
    grow(b, "rock_x", Data::F64(all.iter().map(|p| p.0).collect()));
    grow(b, "rock_y", Data::F64(all.iter().map(|p| p.1).collect()));
    grow(b, "rock_r", Data::F64(vec![wall_r; all.len()]));
    let mut plants: Vec<(f64, f64)> = Vec::new();
    for c in 0..n * n {
        if goal.contains(&c) {
            continue;
        }
        if rng.random() < s.get("corridor") {
            plants.push(in_cell(rng, c, n, size, wall_r));
        }
    }
    let garden_first = (b.columns["plant_x"].shape[0] + plants.len()) as i64;
    let garden = s.get("garden") as i64;
    for k in 0..garden as usize {
        plants.push(in_cell(rng, goal[k % goal.len()], n, size, wall_r));
    }
    let added = plants.len();
    grow(b, "plant_x", Data::F64(plants.iter().map(|p| p.0).collect()));
    grow(b, "plant_y", Data::F64(plants.iter().map(|p| p.1).collect()));
    grow(b, "plant_kind", Data::I64(vec![0; added]));
    grow(b, "plant_energy", Data::F64(vec![rules.plant_energy[0]; added]));
    grow(b, "plant_ripe_at", Data::I64(vec![0; added]));
    let mut exits = vec![0i64; n * n];
    for (e, &(a, c)) in walls.iter().enumerate() {
        if state[e] != WALL {
            exits[a] += 1;
            exits[c] += 1;
        }
    }
    let m = s.get("minotaurs") as i64 as usize;
    let mcell: Vec<i64> = (0..m).map(|_| (rng.random() * (n * n) as f64) as i64).collect();
    let k = |name: &str| format!("extra/labyrinth/{name}");
    let e2 = 2 * walls.len();
    b.i(&k("state"), vec![walls.len()], state);
    b.i(&k("exits"), vec![n * n], exits);
    b.i(&k("goal"), vec![goal.len()], goal.iter().map(|&c| c as i64).collect());
    b.i(&k("garden"), vec![2], vec![garden_first, garden]);
    b.i(&k("doors"), vec![doors.len()], doors.iter().map(|&e| e as i64).collect());
    b.i(&k("door_first"), vec![doors.len()], door_first);
    b.i(&k("door_count"), vec![doors.len()], door_count);
    b.f(&k("door_x"), vec![home.len()], home.iter().map(|p| p.0).collect());
    b.f(&k("door_y"), vec![home.len()], home.iter().map(|p| p.1).collect());
    b.i(&k("door_open"), vec![doors.len()], vec![0; doors.len()]);
    b.i(&k("tunnel_used"), vec![walls.len()], vec![0; walls.len()]);
    b.f(&k("mx"), vec![m], mcell.iter().map(|&c| ((c % n as i64) as f64 + 0.5) * size).collect());
    b.f(&k("my"), vec![m], mcell.iter().map(|&c| ((c / n as i64) as f64 + 0.5) * size).collect());
    b.f(&k("mh"), vec![m], vec![0.0; m]);
    b.i(&k("mcell"), vec![m], mcell.clone());
    b.i(&k("mnext"), vec![m], mcell);
    b.i(&k("mprev"), vec![m], vec![-1; m]);
    b.i(&k("mrest"), vec![m], vec![0; m]);
    for (name, v) in [("who", -1), ("cell", -1), ("reached", 0), ("left_at", -1), ("exp", -1), ("dead_since", -1), ("told", 0), ("streak", 0)] {
        b.i(&k(name), vec![cap], vec![v; cap]);
    }
    b.b(&k("used"), vec![cap, e2], vec![false; cap * e2]);
    b.i(&k("tally"), vec![TALLY_LEN], vec![0; TALLY_LEN]);
    b.i(&k("gen_n"), vec![8], vec![0; 8]);
    b.i(&k("gen_sum"), vec![8], vec![0; 8]);
}
