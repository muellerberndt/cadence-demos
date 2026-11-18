//! The step's fifth phase (`World._phase_hearing`): every call whose last note sounds at this
//! moment is heard whole by the animals within its reach (`_hear`), then every call moves on a
//! note. A listener at distance ``d`` hears a call of the speaker's `loudness` at
//! ``loudness * (1 - d / hearing)`` (its own gene ``hearing``) where that is above 0.03: the word
//! stays in its ears for ``echo`` moments (`heard_as`, the ear of `ear.rs`), and it judges where
//! the word came from with an error in bearing and in distance, ``rng.normal`` twice a word for
//! its listeners (`World.step`'s fifth draw).

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::{json, Value};

use super::consts::{HEARD, NOTES};
use super::genes::at;
use super::shared::round_to;
use super::step::Scratch;
use super::World;

const N: usize = NOTES as usize;

/// `_phase_hearing`: words that end are heard; every call moves on a note.
pub fn hearing(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let slots: Vec<usize> = m.as_ref().ok_or_else(|| Error::Missing("the moment's scratch".into()))?
        .slots.iter().map(|&s| s as usize).collect();
    hear(world, &slots)?;
    let calling = world.i("calling");
    let going: Vec<usize> = slots.iter().copied().filter(|&s| calling[s * N] >= 0).collect();
    let call_at = world.i_mut("call_at");
    for &s in &going {
        call_at[s] += 1;
    }
    let (calling, call_at) = (world.i("calling"), world.i("call_at"));
    let over: Vec<usize> = going.into_iter().filter(|&s| {
        let at = call_at[s].min(NOTES - 1) as usize;
        call_at[s] >= NOTES || calling[s * N + at] < 0
    }).collect();
    let calling = world.i_mut("calling");
    for &s in &over {
        calling[s * N..(s + 1) * N].fill(-1);
    }
    let call_at = world.i_mut("call_at");
    for &s in &over {
        call_at[s] = 0;
    }
    Ok(())
}

/// `_hear(slots)`: each call whose last note sounds at this moment, in slot order of its
/// speaker, heard by those of ``slots`` within its reach (the ``heard`` event names each with
/// its level), in their ears for ``echo`` moments, and placed where each judges it came from.
fn hear(world: &mut World, slots: &[usize]) -> Result<(), Error> {
    let (calling, call_at) = (world.i("calling"), world.i("call_at"));
    let callers: Vec<usize> = slots.iter().copied().filter(|&s| calling[s * N] >= 0 && call_at[s] >= 0).collect();
    let last: Vec<usize> = callers.into_iter().filter(|&c| {
        let next = (call_at[c] + 1).min(NOTES - 1) as usize;
        call_at[c] + 1 >= NOTES || calling[c * N + next] < 0
    }).collect();
    if last.is_empty() {
        return Ok(());
    }
    let hearing: Vec<f64> = slots.iter().map(|&s| world.gene(s, at::HEARING)).collect();
    let (width, height, echo, error) = (world.rules.width, world.rules.height, world.rules.echo, world.rules.hear_error);
    let wakes = world.rules.decide_every > 1 || world.rules.rest_every > 1;
    for c in last {
        let (x, y, uid) = (world.f("x"), world.f("y"), world.i("uid"));
        let loudness = world.loudness(c);
        let mut who = Vec::new();
        let mut by = Vec::new();
        for (i, &s) in slots.iter().enumerate() {
            let away = np::hypot(x[s] - x[c], y[s] - y[c]);
            let loud = loudness * np::maximum(0.0, 1.0 - away / hearing[i]);
            if loud > 0.03 && s != c {
                who.push(s);
                by.push(json!([uid[s], round_to(loud, 3)]));
            }
        }
        if wakes {
            world.wake(&who);
        }
        let word: Vec<i64> = world.i("calling")[c * N..(c + 1) * N].iter().copied().filter(|&v| v >= 0).collect();
        world.log.event(vec![("what", json!("heard")), ("uid", json!(world.i("uid")[c])), ("notes", json!(word)),
                             ("by", Value::Array(by))]);
        if who.is_empty() {
            continue;
        }
        if world.talks() {  // the word each heard last (taught_words, born_calls)
            world.talk_heard(&who, &word, c);
        }
        let code = world.heard_as(&word, c)?;
        let until = world.tick + 1 + echo;
        let heard = world.f_mut("echo");
        for &s in &who {
            heard[s * HEARD as usize..(s + 1) * HEARD as usize].copy_from_slice(&code);
        }
        let echo_until = world.i_mut("echo_until");
        for &s in &who {
            echo_until[s] = until;
        }
        let turn: Vec<f64> = who.iter().map(|_| world.rng.normal(0.0, error)).collect();
        let stretch: Vec<f64> = who.iter().map(|_| np::exp(world.rng.normal(0.0, error))).collect();
        let (x, y) = (world.f("x"), world.f("y"));
        let (mut sx, mut sy) = (world.f("sound_x").to_vec(), world.f("sound_y").to_vec());
        for (k, &s) in who.iter().enumerate() {
            let bearing = np::atan2(y[c] - y[s], x[c] - x[s]) + turn[k];
            let d = np::hypot(x[c] - x[s], y[c] - y[s]) * stretch[k];
            sx.push(np::clip(x[s] + d * np::cos(bearing), 0.0, width));
            sy.push(np::clip(y[s] + d * np::sin(bearing), 0.0, height));
        }
        let mut slot = world.i("sound_slot").to_vec();
        slot.extend(who.iter().map(|&s| s as i64));
        world.set_i("sound_slot", slot);
        world.set_f("sound_x", sx);
        world.set_f("sound_y", sy);
    }
    Ok(())
}
