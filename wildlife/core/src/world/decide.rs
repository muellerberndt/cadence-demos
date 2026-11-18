//! The decisions before a moment (`World.decide`): each animal of ``slots`` holds its action
//! until its next decision, pays for the lessons its brain took, keeps the records it holds, and
//! begins the call it chose (it sounds from the next moment, a note a moment; the step's hearing
//! phase, `hearing.rs`, carries it on). An animal no longer alive is passed over. No draw.

use cadence_core::np;
use cadence_core::state::{Error, Named};
use serde_json::json;

use super::consts::{NOTES, REST, SYLLABLES};
use super::ear::spell;
use super::named::put_text;
use super::World;

const N: usize = NOTES as usize;

/// The decisions of a moment, as `World.decide` takes them: ``calls`` a row of `NOTES` an
/// animal (-1 where no note), ``lessons`` and ``records`` one each; each may be left out.
#[derive(Clone, Debug, Default)]
pub struct Decisions {
    pub slots: Vec<i64>,
    pub actions: Vec<i64>,
    pub calls: Option<Vec<i64>>,
    pub lessons: Option<Vec<f64>>,
    pub records: Option<Vec<f64>>,
}

/// A slot as NumPy indexes an array of ``cap`` (from the end where it is below zero).
fn index(s: i64, cap: usize) -> Result<usize, Error> {
    let at = if s < 0 { s + cap as i64 } else { s };
    if at < 0 || at >= cap as i64 {
        return Err(Error::Shape(format!("index {s} is out of bounds for axis 0 with size {cap}")));
    }
    Ok(at as usize)
}

/// `World.decide`.
pub fn decide(world: &mut World, d: &Decisions) -> Result<(), Error> {
    let r = &world.rules;
    let (cost_lesson, cost_call, care) = (r.cost_lesson, r.cost_call, r.care);
    let (every, rest) = (r.decide_every.max(1), r.rest_every.max(1));
    let n = d.slots.len();
    if d.actions.len() != n {
        return Err(Error::Shape("an action an animal".into()));
    }
    let alive = world.b("alive");
    let cap = alive.len();
    let mut kept = Vec::with_capacity(n); // (its place among the decisions, its slot)
    for (b, &s) in d.slots.iter().enumerate() {
        let s = index(s, cap)?;
        if alive[s] {
            kept.push((b, s));
        }
    }
    let tick = world.tick;
    let holds: Vec<i64> = kept.iter().map(|&(b, _)| every * if d.actions[b] == REST { rest } else { 1 }).collect();
    let action = world.i_mut("action");
    for &(b, s) in &kept {
        action[s] = d.actions[b];
    }
    let decided_at = world.i_mut("decided_at");
    for &(_, s) in &kept {
        decided_at[s] = tick;
    }
    let hold = world.i_mut("hold");
    for (&(_, s), &h) in kept.iter().zip(&holds) {
        hold[s] = h;
    }
    let next = world.i_mut("next_decide");
    for (&(_, s), &h) in kept.iter().zip(&holds) {
        next[s] = tick + h;
    }
    if let Some(records) = &d.records {
        let kept_records = world.f_mut("records");
        for &(b, s) in &kept {
            kept_records[s] = records[b];
        }
    }
    if let Some(lessons) = &d.lessons {
        // ``energy[slots] -= ...``: each from the energy before, the last of a slot named twice kept
        let energy = world.f_mut("energy");
        let paid: Vec<f64> = kept.iter().map(|&(b, s)| energy[s] - cost_lesson * lessons[b]).collect();
        for (&(_, s), e) in kept.iter().zip(paid) {
            energy[s] = e;
        }
    }
    let Some(calls) = &d.calls else { return Ok(()) };
    if calls.len() != n * N {
        return Err(Error::Shape("a call an animal".into()));
    }
    let begin: Vec<(usize, usize)> = kept.iter().copied()
        .filter(|&(b, s)| calls[b * N] >= 0 && world.i("calling")[s * N] < 0).collect();
    for (b, s) in begin {
        let mut notes: Vec<i64> = calls[b * N..(b + 1) * N].iter().map(|&v| v.clamp(-1, SYLLABLES - 1)).collect();
        if let Some(stop) = notes.iter().position(|&v| v < 0) {
            notes[stop..].fill(-1); // a word is its syllables in a row
        }
        world.i_mut("calling")[s * N..(s + 1) * N].copy_from_slice(&notes);
        world.i_mut("said")[s * N..(s + 1) * N].copy_from_slice(&notes);
        world.i_mut("call_at")[s] = -1; // its first syllable sounds at the next moment
        let loud = world.loudness(s);
        world.f_mut("energy")[s] -= cost_call * loud;
        let mind = world.i("mind")[s];
        world.log.add_at("calls", &[mind as usize], 1.0);
        if care > 0.0 {
            // a call with kin near, or with none
            let (alive, family, x, y) = (world.b("alive"), world.i("family"), world.f("x"), world.f("y"));
            let near = (0..cap).any(|k| alive[k] && family[k] == family[s] && k != s
                                     && np::hypot(x[k] - x[s], y[k] - y[s]) < 6.0);
            world.log.add(if near { "calls_near_kin" } else { "calls_far_from_kin" }, 1);
        }
        let word: Vec<i64> = notes.iter().copied().filter(|&v| v >= 0).collect();
        let v = world.voice(s);
        world.log.event(vec![
            ("what", json!("call")), ("uid", json!(world.i("uid")[s])), ("notes", json!(word)),
            ("spelled", json!(spell(&word)?)), ("loud", json!(loud)),
            ("voice", json!({"pitch": v.pitch, "scale": v.scale, "speed": v.speed, "accent": v.accent, "loud": v.loud})),
            ("x", json!(world.f("x")[s])), ("y", json!(world.f("y")[s])),
        ]);
    }
    Ok(())
}

/// `World.decide` on named arrays (`lib.rs` exports it as `wild_world_decide`): the world
/// (``state/...`` and the rest, as `World::read` takes it), ``due`` (the slots), and
/// ``decide/actions``, ``decide/calls``, ``decide/lessons``, ``decide/records`` (each but the
/// actions may be left out). Gives the world after it, its events (``log/events``) and its
/// counts from zero (``log/counts/0``).
pub fn call_decide(input: &Named) -> Result<Named, Error> {
    let mut world = World::read(input, "")?;
    let optional_f = |name: &str| -> Result<Option<Vec<f64>>, Error> {
        if input.has(name) { input.f64s(name).map(Some) } else { Ok(None) }
    };
    let d = Decisions {
        slots: input.i64s("due")?,
        actions: input.i64s("decide/actions")?,
        calls: if input.has("decide/calls") { Some(input.i64s("decide/calls")?) } else { None },
        lessons: optional_f("decide/lessons")?,
        records: optional_f("decide/records")?,
    };
    decide(&mut world, &d)?;
    let mut out = Named::new();
    world.write(&mut out, "");
    put_text(&mut out, "log/events", &serde_json::Value::Array(world.log.events.clone()).to_string());
    put_text(&mut out, "log/counts/0", &world.log.counts.to_string());
    Ok(out)
}
