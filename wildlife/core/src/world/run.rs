//! The whole world in Rust with Rust minds: a moment is `Sim.step` (`wild/sim.py`), the sense
//! pass of the animals whose decision falls due (`World.due`, `World.sense`), their minds'
//! moments (the herd), `World.decide` and the step; the dead leave the herd. Each part's time is
//! kept, for the speed of the world against the Python's.
//!
//! A newborn's mind is its parent's copied, under its own uid (a founder of the reseeding floor
//! copies the first held mind of its kind). The Python makes a newborn's mind from its genes and
//! its line's starting brain (`Host`); this loop has no such maker, so its newborns are a stand-in
//! of the same size and cost, and a run here is a measure of speed, not a world to keep.

use std::time::Instant;

use cadence_core::state::{Array, Error, Named};
use serde_json::Value;

use super::consts::NOTES;
use super::decide::{decide, Decisions};
use super::step::step;
use super::World;
use crate::born::{Birth, Lines};
use crate::herd::{fallback, Animal, Herd};
use super::genes::COUNT;
use serde_json::json;
use std::collections::HashMap;

/// The seconds each part of a run took, and what happened in it.
#[derive(Clone, Debug, Default)]
pub struct Timing {
    pub sense: f64,
    pub minds: f64,
    pub decide: f64,
    pub step: f64,
    /// the frames' making (`World::frame`), rounding and difference
    pub frame: f64,
    pub frame_make: f64,
    pub moments: i64,
    pub decisions: i64,
    pub errors: i64,
    pub births: i64,
    pub deaths: i64,
    /// the first mind's error, where one erred
    pub first_error: Option<String>,
    /// the run stopped before a moment where an animal the herd holds no mind for is due
    pub newborn: bool,
    /// every event of the run, in order
    pub events: Vec<Value>,
    /// the page's frames of the run (`World::frame`), one every `frames_every` moments: the tick,
    /// the count of the run's events up to it, and the frame as `wild.framelog` records it (its
    /// numbers at three decimals, whole or as its difference from the frame before), as JSON
    pub frames: Vec<(i64, usize, String)>,
}

impl World {
    /// `World.due()`: the living slots whose next decision falls due at this moment or fell due
    /// before.
    pub fn due(&self) -> Vec<i64> {
        let (alive, next) = (self.b("alive"), self.i("next_decide"));
        (0..alive.len()).filter(|&s| alive[s] && next[s] <= self.tick).map(|s| s as i64).collect()
    }
}

/// `moments` moments of `world` with the minds of `herd` (each living animal's mind held there
/// by its uid), as `Sim.run` lives them.
pub fn run(world: &mut World, herd: &mut Herd, moments: i64) -> Result<Timing, Error> {
    run_until(world, herd, moments, false, None, 0)
}

/// The newborn of ``slot`` (`crate::born`, `wild.sim.newcomer`'s request): its mind made from its
/// line's starting brain and what it inherits of its parents as the moments before it left them,
/// adopted by the herd. An error while it inherits is a ``brain_error`` event, as the Python logs
/// it with the newborn's reply.
fn make_newborn(world: &mut World, herd: &mut Herd, lines: &Lines, slot: usize) -> Result<(), Error> {
    let b = Birth {
        uid: world.i("uid")[slot],
        genome: world.f("genome")[slot * COUNT..(slot + 1) * COUNT].to_vec(),
        kind: world.i("mind")[slot],
        parent: world.i("parent")[slot],
        parent2: world.i("parent2")[slot],
        clone: false,
        species: world.i("species")[slot],
        // `newcomer`'s brain_mutation: its gene where the rule holds, else none
        brain_mutation: if world.rules.brain_mutation { world.gene(slot, super::genes::at::BRAIN_MUTATION) } else { 0.0 },
    };
    let held: Vec<(i64, Named)> = [b.parent, b.parent2].iter()
        .filter_map(|p| herd.animals.get(p).map(|a| {
            let mut named = Named::new();
            a.export(&mut named);
            (*p, named)
        }))
        .collect();
    let parents: HashMap<i64, &Named> = held.iter().map(|(p, n)| (*p, n)).collect();
    let (state, error) = lines.born(&b, &parents).map_err(|u| Error::Refused(format!("{u:?}")))?;
    herd.animals.insert(b.uid, Animal::import(&state)?);
    if let Some(e) = error {
        let text: String = e.chars().take(2000).collect();
        world.log.event(vec![("what", json!("brain_error")), ("uid", json!(b.uid)), ("error", json!(text)),
                             ("tick", json!(world.tick))]);
    }
    Ok(())
}

/// `run`, and with `stop_at_newborn` it stops before a moment where an animal the herd holds no
/// mind for is due (a newborn: its caller makes its mind, as `wild.core.decide` does, and lives
/// that moment), so the caller's minds and the run's stay one life; the events are kept.
pub fn run_until(world: &mut World, herd: &mut Herd, moments: i64, stop_at_newborn: bool,
                 lines: Option<&Lines>, frames_every: i64) -> Result<Timing, Error> {
    run_framed(world, herd, moments, stop_at_newborn, lines, frames_every, 0)
}

/// `run_until`, its frames whole at every `chunk`-th moment (a chunk of `wild.framelog` starts
/// there) and as their difference from the frame before otherwise.
pub fn run_framed(world: &mut World, herd: &mut Herd, moments: i64, stop_at_newborn: bool,
                  lines: Option<&Lines>, frames_every: i64, chunk: i64) -> Result<Timing, Error> {
    let notes = NOTES as usize;
    let mut t = Timing::default();
    // each animal's mode at its last decision (`WorldHost.modes`), for the frames: the herd's,
    // kept from one run to the next
    let mut modes = std::mem::take(&mut herd.modes);
    let none = Named::new();
    for _ in 0..moments {
        if !world.b("alive").iter().any(|&a| a) {
            break;
        }
        let due = world.due();
        let newborns: Vec<usize> = due.iter().map(|&s| s as usize)
            .filter(|&s| !herd.animals.contains_key(&world.i("uid")[s])).collect();
        if stop_at_newborn && !newborns.is_empty() && lines.is_none_or(|l| l.lines.is_empty()) {
            t.newborn = true;  // no starting brain here to make it from: the caller makes it
            break;
        }
        if !due.is_empty() {
            let began = Instant::now();
            let mut sensed = herd.install(|| world.sense(Some(&due), true))?;
            sensed.taught = world.talk_requests(&sensed.slots);  // `Sim.begin`'s scenario requests
            let requests = sensed.rows();
            t.sense += began.elapsed().as_secs_f64();
            let began = Instant::now();
            // the moments of the animals before a newborn in the batch, then its mind made (its
            // parents as those moments left them), then on: as one host lives a batch
            let mut replies = Vec::with_capacity(requests.len());
            let mut start = 0;
            for (k, &slot) in sensed.slots.iter().enumerate() {
                if let (Some(l), true) = (lines, newborns.contains(&(slot as usize))) {
                    replies.extend(herd.decide(&requests[start..k]));
                    start = k;
                    make_newborn(world, herd, l, slot as usize)?;
                }
            }
            replies.extend(herd.decide(&requests[start..]));
            t.minds += began.elapsed().as_secs_f64();
            let began = Instant::now();
            let n = replies.len();
            let mut d = Decisions {
                slots: sensed.slots.clone(),
                actions: Vec::with_capacity(n),
                calls: Some(vec![-1; n * notes]),
                lessons: Some(vec![0.0; n]),
                records: Some(vec![0.0; n]),
            };
            for (i, reply) in replies.iter().enumerate() {
                match reply {
                    Ok(r) => {
                        if frames_every > 0 {
                            modes.insert(requests[i].uid, crate::mind::MODES.get(r.mode as usize).unwrap_or(&"").to_string());
                        }
                        d.actions.push(r.action);
                        if let Some(call) = &r.call {
                            let calls = d.calls.as_mut().unwrap();
                            for (k, &note) in call.iter().take(notes).enumerate() {
                                calls[i * notes + k] = note;
                            }
                        }
                        d.lessons.as_mut().unwrap()[i] = r.lessons as f64;
                        d.records.as_mut().unwrap()[i] = r.records as f64;
                    }
                    Err(e) => {
                        if frames_every > 0 {
                            modes.insert(requests[i].uid, "error".into());
                        }
                        t.errors += 1;
                        if t.first_error.is_none() {
                            t.first_error = Some(e.clone());
                        }
                        let text: String = e.chars().take(2000).collect();
                        world.log.event(vec![("what", json!("brain_error")), ("uid", json!(requests[i].uid)),
                                             ("error", json!(text)), ("tick", json!(world.tick))]);
                        d.actions.push(fallback(herd.seed, requests[i].uid, herd.actions));
                    }
                }
            }
            decide(world, &d)?;
            t.decide += began.elapsed().as_secs_f64();
            t.decisions += n as i64;
        }
        let began = Instant::now();
        step(world, &none, false)?;
        t.step += began.elapsed().as_secs_f64();
        t.moments += 1;
        let events = world.log.take_events();
        for e in &events {
            match e.get("what").and_then(Value::as_str) {
                Some("death") => {
                    if let Some(uid) = e.get("uid").and_then(Value::as_i64) {
                        herd.animals.remove(&uid);
                        t.deaths += 1;
                    }
                }
                Some("birth") if !stop_at_newborn => {
                    let (Some(uid), Some(slot)) = (e.get("uid").and_then(Value::as_i64), e.get("slot").and_then(Value::as_u64))
                    else {
                        continue;
                    };
                    let parent = e.get("parent").and_then(Value::as_i64).unwrap_or(-1);
                    let kind = world.i("mind")[slot as usize];
                    let source = herd.animals.get(&parent).cloned()
                        .or_else(|| herd.animals.values().find(|a| a.mind.kind == kind).cloned());
                    if let Some(mut young) = source {
                        young.mind.uid = uid;
                        herd.animals.insert(uid, young);
                        t.births += 1;
                    }
                }
                _ => {}
            }
        }
        if stop_at_newborn || frames_every > 0 {
            t.events.extend(events);
        }
        if frames_every > 0 && world.tick % frames_every == 0 {  // the page's frame of this moment
            modes.retain(|uid, _| herd.animals.contains_key(uid));
            let began = Instant::now();
            let made = world.frame(&modes)?;
            t.frame_make += began.elapsed().as_secs_f64();
            let frame = rounded_frame(made);
            let whole = herd.frame_prev.is_none() || (chunk > 0 && world.tick % chunk == 0);
            let record = match (&herd.frame_prev, whole) {
                (Some(prev), false) => json!({"d": difference(&frame, prev)}),
                _ => json!({"w": frame}),
            };
            t.frames.push((world.tick, t.events.len(), record.to_string()));
            herd.frame_prev = Some(frame);
            t.frame += began.elapsed().as_secs_f64();
        }
    }
    herd.modes = modes;
    Ok(t)
}

/// A run on named arrays: the world (as `World::read` takes it) and ``moments``; gives the world
/// after it (``state/...`` and the rest) and the run's ``time/<part>`` (seconds) and counts.
pub fn call_run(herd: &mut Herd, input: &Named, lines: Option<&Lines>) -> Result<Named, Error> {
    let mut world = World::read(input, "")?;
    let moments = super::named::int(input, "moments")?;
    let stop = input.has("stop_at_newborn") && super::named::int(input, "stop_at_newborn")? != 0;
    let frames_every = if input.has("frames_every") { super::named::int(input, "frames_every")? } else { 0 };
    let chunk = if input.has("frames_chunk") { super::named::int(input, "frames_chunk")? } else { 0 };
    if input.has("frames_restart") && super::named::int(input, "frames_restart")? != 0 {
        herd.frame_prev = None;  // a frame log that starts again: its first frame whole
    }
    let t = run_framed(&mut world, herd, moments, stop, lines, frames_every, chunk)?;
    let mut out = Named::new();
    world.write(&mut out, "");
    if frames_every > 0 {  // the page's frames of the run, each with the count of the events before it
        let mut text = String::from("[");
        for (k, (tick, n, f)) in t.frames.iter().enumerate() {
            if k > 0 {
                text.push(',');
            }
            text.push_str(&format!("{{\"tick\":{tick},\"events_to\":{n},\"s\":{f}}}"));
        }
        text.push(']');
        super::named::put_text(&mut out, "log/frames", &text);
        super::named::put_text(&mut out, "log/events", &Value::Array(t.events.clone()).to_string());
    }
    if stop {  // the run's events and counts, for the caller's rows
        super::named::put_text(&mut out, "log/events", &Value::Array(t.events.clone()).to_string());
        super::named::put_text(&mut out, "log/counts", &world.log.counts.to_string());
        out.put("run/newborn", Array::scalar_i64(t.newborn as i64));
    }
    for (name, v) in [("sense", t.sense), ("minds", t.minds), ("decide", t.decide), ("step", t.step),
                      ("frame", t.frame), ("frame_make", t.frame_make)] {
        out.put(&format!("time/{name}"), Array::scalar_f64(v));
    }
    for (name, v) in [("moments", t.moments), ("decisions", t.decisions), ("errors", t.errors),
                      ("births", t.births), ("deaths", t.deaths)] {
        out.put(&format!("run/{name}"), Array::scalar_i64(v));
    }
    if let Some(e) = &t.first_error {
        super::named::put_text(&mut out, "run/first_error", e);
    }
    Ok(out)
}


/// `rounded` of a frame, its animals each on the threads natively.
pub fn rounded_frame(v: Value) -> Value {
    let Value::Object(mut m) = v else { return rounded(v) };
    let animals = m.remove("animals");
    let mut out: serde_json::Map<String, Value> = m.into_iter().map(|(k, x)| (k, rounded(x))).collect();
    if let Some(Value::Array(list)) = animals {
        #[cfg(not(target_arch = "wasm32"))]
        let list: Vec<Value> = {
            use rayon::prelude::*;
            list.into_par_iter().map(rounded).collect()
        };
        #[cfg(target_arch = "wasm32")]
        let list: Vec<Value> = list.into_iter().map(rounded).collect();
        out.insert("animals".into(), Value::Array(list));
    }
    Value::Object(out)
}

/// A frame's numbers at three decimals (`wild.framelog.rounded`: half away from zero, a zero
/// unsigned).
pub fn rounded(v: Value) -> Value {
    match v {
        Value::Number(n) if n.is_f64() => {
            let x = n.as_f64().unwrap_or(0.0);
            let r = (x * 1000.0).round() / 1000.0;
            json!(if r == 0.0 { 0.0 } else { r })
        }
        Value::Array(a) => Value::Array(a.into_iter().map(rounded).collect()),
        Value::Object(m) => Value::Object(m.into_iter().map(|(k, x)| (k, rounded(x))).collect()),
        other => other,
    }
}

/// A frame as its difference from `prev` (`wild.framelog.encode`): its parts that changed (``k``
/// names those kept), each animal by its fields that changed (``n`` a new one whole, ``x-`` the
/// fields it lost), ``o`` the animals' order where it changed.
pub fn difference(frame: &Value, prev: &Value) -> Value {
    let (Some(f), Some(p)) = (frame.as_object(), prev.as_object()) else { return frame.clone() };
    let mut out = serde_json::Map::new();
    let mut keep = Vec::new();
    for (key, value) in f {
        if key == "animals" {
            continue;
        }
        if p.get(key) == Some(value) {
            keep.push(Value::String(key.clone()));
        } else {
            out.insert(key.clone(), value.clone());
        }
    }
    let empty = Vec::new();
    let now = f.get("animals").and_then(Value::as_array).unwrap_or(&empty);
    let before_list = p.get("animals").and_then(Value::as_array).unwrap_or(&empty);
    let uid = |a: &Value| a.get("uid").cloned().unwrap_or(Value::Null);
    let before: HashMap<String, &Value> = before_list.iter().map(|a| (uid(a).to_string(), a)).collect();
    let order: Vec<Value> = now.iter().map(uid).collect();
    let order_before: Vec<Value> = before_list.iter().map(uid).collect();
    if order != order_before {
        out.insert("o".into(), Value::Array(order));
    }
    let one = |a: &Value| -> Option<Value> {
        let am = a.as_object()?;
        match before.get(&uid(a).to_string()).and_then(|b| b.as_object()) {
            None => {
                let mut whole = serde_json::Map::new();
                whole.insert("n".into(), json!(1));
                whole.extend(am.iter().map(|(k, v)| (k.clone(), v.clone())));
                Some(Value::Object(whole))
            }
            Some(b) => {
                let mut d = serde_json::Map::new();
                for (k, v) in am {
                    if b.get(k) != Some(v) {
                        d.insert(k.clone(), v.clone());
                    }
                }
                let gone: Vec<Value> = b.keys().filter(|k| !am.contains_key(*k)).map(|k| Value::String(k.clone())).collect();
                if d.is_empty() && gone.is_empty() {
                    return None;
                }
                let mut rec = serde_json::Map::new();
                rec.insert("uid".into(), uid(a));
                rec.extend(d);
                if !gone.is_empty() {
                    rec.insert("x-".into(), Value::Array(gone));
                }
                Some(Value::Object(rec))
            }
        }
    };
    #[cfg(not(target_arch = "wasm32"))]
    let changed: Vec<Value> = {
        use rayon::prelude::*;
        now.par_iter().filter_map(one).collect()
    };
    #[cfg(target_arch = "wasm32")]
    let changed: Vec<Value> = now.iter().filter_map(one).collect();
    out.insert("a".into(), Value::Array(changed));
    out.insert("k".into(), Value::Array(keep));
    Value::Object(out)
}
