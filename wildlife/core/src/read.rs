//! One mind's readings for a page that opens an animal's brain (`wild.inspect.read`), from the
//! mind as a herd holds it: its counts and its last moment, its genes, each region's activity
//! at its latest settled state, its map (each kind's sheet, the things it holds, its physics), the
//! words it keeps and the records it binds. Reads only; changes nothing.
//!
//! What a brain's structure fixes (each region's neurons, the parameters and neurons it counts,
//! its map's neurons) crosses once with its line (``read.*`` of `wild.tab.line_state`).

use cadence_core::state::Named;
use serde_json::{json, Map, Value};

use crate::herd::Animal;
use crate::mind::MODES;
use crate::world::consts::{KINDS, MINDS};
use crate::world::genes::{COUNT, NAMES};
use crate::world::shared::{round_to, value};

/// `wild.inspect.REGIONS`, in its order.
pub const REGIONS: [&str; 7] = ["sensory", "module_0", "association", "prefrontal", "motor", "recall", "recall_1"];
/// `cadence.core.parts.map.STATES`: what a thing on the map is, by the core's code.
pub const STATES: [&str; 7] = ["seen", "heard", "felt", "held", "near", "moving", "not known where"];

/// NumPy's ``a.round(n)`` of one value.
fn np_round(x: f64, n: i32) -> f64 {
    let scale = 10f64.powi(n);
    (x * scale).round_ties_even() / scale
}

/// `inspect.read(mind)`: ``genome`` the animal's genes, ``info`` its line's ``read.*``.
pub fn read(a: &Animal, genome: &[f64], info: &Named) -> Value {
    let m = &a.mind;
    let mut out = Map::new();
    out.insert("uid".into(), json!(m.uid));
    out.insert("mind".into(), json!(MINDS.get(m.kind as usize).copied().unwrap_or("")));
    let genes: Map<String, Value> = (0..COUNT.min(genome.len())).map(|g| (NAMES[g].to_string(), json!(value(genome, g)))).collect();
    out.insert("genes".into(), Value::Object(genes));
    out.insert("moments".into(), json!(m.moments));
    out.insert("lessons".into(), json!(m.lessons));
    out.insert("refusals".into(), json!(m.refusals));
    out.insert("boredom".into(), json!(round_to(m.boredom, 3)));
    if let Some(last) = &m.last {  // `**mind.last`
        out.insert("mode".into(), json!(MODES.get(last.mode as usize).copied().unwrap_or("")));
        out.insert("surprise".into(), json!(last.surprise));
        out.insert("boredom".into(), json!(last.boredom));
        out.insert("attended".into(), m.attended.as_ref().map_or(Value::Null, |v| json!(v)));
        out.insert("thing".into(), if last.thing < 0 { Value::Null } else { json!(last.thing) });
    }
    let Some(brain) = &a.brain else { return Value::Object(out) };
    if let Some(free) = brain.basal_ganglia.as_ref().and_then(|b| b.free.as_ref()) {
        let n = free.activation.len() / free.batch.max(1);
        let activity = &free.activation[..n];
        let mut regions = Map::new();
        for name in REGIONS {
            if let Ok(pop) = info.i64s(&format!("read.populations.{name}")) {
                if !pop.is_empty() {
                    regions.insert(name.into(), json!(pop.iter().map(|&i| round_to(activity[i as usize], 3)).collect::<Vec<_>>()));
                }
            }
        }
        out.insert("regions".into(), Value::Object(regions));
    }
    out.insert("parameters".into(), json!(info.i64("read.parameters").unwrap_or(0)));
    out.insert("neurons".into(), json!(info.i64("read.neurons").unwrap_or(0)));
    if let Some(space) = &brain.space {
        let level = if space.level > 1e-9 { space.level } else { 1e-9 };
        let mut sheets = Map::new();
        for (k, kind) in KINDS.iter().enumerate().take(space.units) {
            if let Ok(sheet) = space.sheet(Some(k)) {
                let rows: Vec<Vec<f64>> = sheet.chunks(space.ny.max(1)).map(|r| r.iter().map(|&v| np_round(v / level, 2)).collect()).collect();
                sheets.insert(kind.to_string(), json!(rows));
            }
        }
        let things: Vec<Value> = space.things().unwrap_or_default().into_iter().map(|t| json!({
            "kind": KINDS[t.kind % KINDS.len()], "state": STATES.get(t.state as usize).copied().unwrap_or(""),
            "since": t.since.unwrap_or(0),
            "place": t.place.map_or(Value::Null, |p| json!([round_to(p[0], 2), round_to(p[1], 2)])),
        })).collect();
        let mut map = Map::new();
        map.insert("cells".into(), json!([space.nx, space.ny]));
        map.insert("plane".into(), json!(space.plane));
        map.insert("sheets".into(), Value::Object(sheets));
        map.insert("things".into(), json!(things));
        map.insert("neurons".into(), json!(info.i64("read.map_neurons").unwrap_or(0)));
        if let Some(p) = &space.physics {
            let mut physics = Map::new();
            for (k, v) in [("rest", Some(p.rest)), ("leave", Some(p.leave)), ("ahead", Some(p.ahead)), ("aside", Some(p.aside)),
                           ("speed", p.speed), ("lessons", Some(p.stats[7].trunc()))] {
                if let Some(v) = v {
                    physics.insert(k.into(), json!(round_to(v, 4)));
                }
            }
            map.insert("physics".into(), Value::Object(physics));
        }
        out.insert("map".into(), Value::Object(map));
    }
    if let Some(words) = &a.words {  // `Voice.held`, the deepest first
        let w = words.config.value_width;
        let mut held: Vec<(Vec<i64>, f64, bool)> = (0..words.count).filter(|&s| !words.gone[s])
            .filter_map(|s| {
                let notes = m.speaker.notes(&words.values[s * w..(s + 1) * w]);
                (!notes.is_empty()).then(|| (notes, words.deep[s], words.kept[s]))
            }).collect();
        held.sort_by(|a, b| (-a.1).partial_cmp(&(-b.1)).unwrap_or(std::cmp::Ordering::Equal));
        out.insert("calls".into(), json!(held.into_iter().map(|(notes, depth, kept)| json!({
            "notes": notes, "depth": round_to(depth, 2), "kept": kept})).collect::<Vec<_>>()));
    }
    if let Some(bound) = &brain.bound {
        out.insert("bound".into(), json!(bound.store.count));
    }
    Value::Object(out)
}
