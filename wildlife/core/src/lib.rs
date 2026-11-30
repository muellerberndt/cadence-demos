//! Wild's side of an animal's moment in Rust (`wild/brain.py`): its senses, the glue of its
//! mind around its Cadence brain, and the moments of many animals at once. The brain's own
//! moment runs in the native core (`cadence-core`, `kernels/core` of the cadence repo); the
//! Python stays the reference, and `core/check/replay.py` holds this crate's glue to it.

pub mod born;
pub mod herd;
pub mod mind;
pub mod read;
pub mod replay;
pub mod senses;
pub mod spine;
pub mod tab;
pub mod voice;
pub mod world;

use cadence_core::state::{Array, Named};

/// The version a caller checks before it hands anything over.
pub const VERSION: u32 = 1;

#[no_mangle]
pub extern "C" fn wild_version() -> u32 {
    VERSION
}

/// Hand `out`'s bytes to the caller: their address and length, released with
/// `core_release(address, length)` of the native core.
unsafe fn give(mut out: Vec<u8>, at: *mut *mut u8, len: *mut usize) {
    let n = out.len();
    if out.is_empty() {
        out.push(0);
    }
    let mut boxed = out.into_boxed_slice();
    *at = boxed.as_mut_ptr();
    *len = n;
    std::mem::forget(boxed);
}

/// One recorded moment replayed (`replay::replay`) on named arrays. Returns 0, or a negative
/// code.
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_replay(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let input = match Named::read(std::slice::from_raw_parts(input, input_len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    match replay::replay(&input) {
        Ok(named) => {
            give(named.write(), out, out_len);
            0
        }
        Err(_) => -3,
    }
}

/// A mind's own state read (`mind::Mind::import`) and written back (`export`): the same bytes.
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_roundtrip(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let input = match Named::read(std::slice::from_raw_parts(input, input_len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    match mind::Mind::import(&input) {
        Ok(m) => {
            let mut named = Named::new();
            m.export(&mut named);
            give(named.write(), out, out_len);
            0
        }
        Err(_) => -3,
    }
}

// -- the world (R3): a whole step, one phase, and the shared reads probed, on named arrays --

/// A call on named arrays: read, answer, hand the answer over. 0, or -2 (unreadable), -3 (the
/// answer is an error, written as `error`'s text).
unsafe fn named_call(f: fn(&Named) -> Result<Named, cadence_core::state::Error>, input: *const u8,
                     input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let input = match Named::read(std::slice::from_raw_parts(input, input_len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    match f(&input) {
        Ok(named) => {
            give(named.write(), out, out_len);
            0
        }
        Err(e) => {
            let mut named = Named::new();
            world::named::put_text(&mut named, "error", &format!("{e:?}"));
            give(named.write(), out, out_len);
            -3
        }
    }
}

/// `World.step` (`world::step::call_step`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_step(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::step::call_step, input, input_len, out, out_len)
}

/// One phase of `World.step` (`world::step::call_phase`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_phase(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::step::call_phase, input, input_len, out, out_len)
}

/// The page's frame (`world::step::call_frame`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_frame(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::step::call_frame, input, input_len, out, out_len)
}

/// The world's shared reads (`world::step::call_probe`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_probe(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::step::call_probe, input, input_len, out, out_len)
}

/// `World.sense` and the requests' rows (`world::sense::call_sense`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_sense(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::sense::call_sense, input, input_len, out, out_len)
}

/// `World.decide`, the decisions before a moment (`world::decide::call_decide`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_decide(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::decide::call_decide, input, input_len, out, out_len)
}

/// The whole world in Rust with the minds of herd `handle` (`world::run::call_run`), for its
/// speed. 0, or -2 (unreadable), -3 (an error, written as `error`'s text), -4 (no such herd).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_run(handle: i64, input: *const u8, input_len: usize, out: *mut *mut u8,
                                        out_len: *mut usize) -> i32 {
    let input = match Named::read(std::slice::from_raw_parts(input, input_len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let lines = LINES.lock().ok();
    let held = lines.as_ref().and_then(|l| l.get(&handle));
    let answer = match with_herd(handle, |h| world::run::call_run(h, &input, held)) {
        Some(x) => x,
        None => return -4,
    };
    match answer {
        Ok(named) => {
            give(named.write(), out, out_len);
            0
        }
        Err(e) => {
            let mut named = Named::new();
            world::named::put_text(&mut named, "error", &format!("{e:?}"));
            give(named.write(), out, out_len);
            -3
        }
    }
}

/// The voice and the ear (`world::ear::call_ear`), for the ear's gate.
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_ear(input: *const u8, input_len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    named_call(world::ear::call_ear, input, input_len, out, out_len)
}

// -- herds held between moments: a handle each, their animals in the crate --------------------

use std::sync::Mutex;

static HERDS: Mutex<Vec<Option<herd::Herd>>> = Mutex::new(Vec::new());

/// The lines' starting brains of each herd's world (`wild_world_lines`), for the newborns a run
/// makes (`world::run`).
static LINES: std::sync::LazyLock<Mutex<std::collections::HashMap<i64, born::Lines>>> =
    std::sync::LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));

/// The lines and the world's side of a birth for the runs of herd `handle` (`born::Lines::read`'s
/// arrays and the world's ``seed``). 0, or -2 (unreadable), -3 (not lines).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_world_lines(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(input, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let lines = match named.i64("seed").and_then(|seed| born::Lines::read(&named, seed)) {
        Ok(x) => x,
        Err(_) => return -3,
    };
    match LINES.lock() {
        Ok(mut held) => {
            held.insert(handle, lines);
            0
        }
        Err(_) => -3,
    }
}

/// The parents' states given to a herd for its next newborn (`wild_herd_parent`), as the batch's
/// order left them.
static GIVEN: std::sync::LazyLock<Mutex<std::collections::HashMap<i64, std::collections::HashMap<i64, Named>>>> =
    std::sync::LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));

/// A parent's whole state for the next newborn of herd `handle` (`wild_herd_born`). 0, or -2.
///
/// # Safety
/// `state` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_parent(handle: i64, uid: i64, state: *const u8, len: usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(state, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    match GIVEN.lock() {
        Ok(mut given) => {
            given.entry(handle).or_default().insert(uid, named);
            0
        }
        Err(_) => -3,
    }
}

/// A newborn's mind made in herd `handle` from its world's lines (`wild_world_lines`) and the
/// parents given (`wild_herd_parent`, let go after), adopted there: the mind `Tab::born` makes,
/// made where it lives, so a moment's newborns are made on the brain workers side by side. The
/// request is `born::birth_of`'s arrays. Gives the error told of it (``error``, text) where it
/// could not inherit. 0; -6 for a mind the crate does not make (a clone, no line); -3 an error.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes,
/// released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_born(handle: i64, input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(input, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let given = GIVEN.lock().ok().and_then(|mut g| g.remove(&handle)).unwrap_or_default();
    let b = match born::birth_of(&named, "") {
        Ok(b) => b,
        Err(_) => return -3,
    };
    let parents: std::collections::HashMap<i64, &Named> = given.iter().map(|(p, n)| (*p, n)).collect();
    let made = match LINES.lock() {
        Ok(lines) => match lines.get(&handle) {
            Some(l) => l.born(&b, &parents),
            None => return -6,
        },
        Err(_) => return -3,
    };
    let (state, error) = match made {
        Ok(x) => x,
        Err(_) => return -6,
    };
    let animal = match herd::Animal::import(&state) {
        Ok(x) => x,
        Err(_) => return -3,
    };
    if with_herd(handle, |h| h.animals.insert(b.uid, animal)).is_none() {
        return -4;
    }
    let mut told = Named::new();
    if let Some(e) = error {
        world::named::put_text(&mut told, "error", &e);
    }
    give(told.write(), out, out_len);
    0
}

fn with_herd<T>(handle: i64, f: impl FnOnce(&mut herd::Herd) -> T) -> Option<T> {
    let mut held = HERDS.lock().ok()?;
    if handle < 0 {
        return None;
    }
    held.get_mut(handle as usize).and_then(|h| h.as_mut()).map(f)
}

/// A herd of a world of `seed` and `actions` actions living its animals on `threads` threads
/// (0: all cores): its handle.
#[no_mangle]
pub extern "C" fn wild_herd_new(threads: usize, seed: i64, actions: i64) -> i64 {
    let mut held = match HERDS.lock() {
        Ok(h) => h,
        Err(_) => return -1,
    };
    let herd = herd::Herd::new(threads, seed, actions);
    if let Some(free) = held.iter().position(|h| h.is_none()) {
        held[free] = Some(herd);
        return free as i64;
    }
    held.push(Some(herd));
    held.len() as i64 - 1
}

/// Let a herd and its animals go, with its world's lines and the parents given to it: the next
/// herd of its handle starts with neither (it would make its newborns from this one's lines).
#[no_mangle]
pub extern "C" fn wild_herd_free(handle: i64) {
    if let Ok(mut held) = HERDS.lock() {
        if handle >= 0 {
            if let Some(slot) = held.get_mut(handle as usize) {
                *slot = None;
            }
        }
    }
    if let Ok(mut lines) = LINES.lock() {
        lines.remove(&handle);
    }
    if let Ok(mut given) = GIVEN.lock() {
        given.remove(&handle);
    }
}

/// An animal into a herd from its whole state (`mind.*`, `brain.*`, `voice.*`; the uid is the
/// mind's), in place of one of that uid. 0, or a negative code.
///
/// # Safety
/// `state` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_adopt(handle: i64, state: *const u8, len: usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(state, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let animal = match herd::Animal::import(&named) {
        Ok(x) => x,
        Err(_) => return -3,
    };
    with_herd(handle, |h| {
        h.animals.insert(animal.mind.uid, animal);
        0
    }).unwrap_or(-4)
}

/// An animal's whole state, as `wild_herd_adopt` takes it. 0, or a negative code (-5 for an
/// animal the herd does not hold).
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_export(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = with_herd(handle, |h| {
        h.animals.get(&uid).map(|a| {
            let mut named = Named::new();
            a.export(&mut named);
            named
        })
    });
    match named {
        Some(Some(named)) => {
            give(named.write(), out, out_len);
            0
        }
        Some(None) => -5,
        None => -4,
    }
}

/// One animal's readings for the panel (`read::read`), JSON as UTF-8: ``input`` holds its
/// ``genome`` and its line's ``read.*`` (`wild_tab_read_input`). 0, -5 for an animal the herd
/// does not hold.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_read(handle: i64, uid: i64, input: *const u8, len: usize, out: *mut *mut u8,
                                        out_len: *mut usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(input, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let genome = named.f64s("genome").unwrap_or_default();
    match with_herd(handle, |h| h.animals.get(&uid).map(|a| read::read(a, &genome, &named))) {
        Some(Some(v)) => {
            give(v.to_string().into_bytes(), out, out_len);
            0
        }
        Some(None) => -5,
        None => -4,
    }
}

/// The minds of newborns made in the crate (`crate::born`, as a run makes them: `world::run`) on
/// the herd's threads side by side, from ``n`` births' arrays (``b.<k>.``: `born::birth_of`'s
/// ``uid``, ``genome``, ``kind``, ``parent``, ``parent2``, ``clone``, ``species``,
/// ``brain_mutation``), their lines' starting brains of the herd's lines (`wild_world_lines`) and
/// their parents as the herd holds them now; the herd adopts each. ``out``: ``made`` (one a birth:
/// 1 made, 0 where the crate does not make it, a clone or no line, -1 an error) and ``error.<k>``
/// (the error it inherited with, or why it was not made). 0, or -2 (unreadable), -4 (no such
/// herd), -6 (no lines for the herd).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_born_many(handle: i64, input: *const u8, len: usize, out: *mut *mut u8,
                                        out_len: *mut usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(input, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let Ok(n) = named.i64("n") else { return -2 };
    let mut births = Vec::new();
    for k in 0..n {
        match born::birth_of(&named, &format!("b.{k}.")) {
            Ok(b) => births.push(b),
            Err(_) => return -2,
        }
    }
    let lines = match LINES.lock() {
        Ok(l) => l,
        Err(_) => return -6,
    };
    let Some(lines) = lines.get(&handle) else { return -6 };
    let Some(made) = with_herd(handle, |h| h.born_many(&births, lines)) else { return -4 };
    let mut out_named = Named::new();
    let codes: Vec<i64> = made.iter().map(|m| match m {
        Ok(_) => 1,
        Err(None) => 0,
        Err(Some(_)) => -1,
    }).collect();
    out_named.put("made", Array::from_i64(&[codes.len()], &codes));
    for (k, m) in made.iter().enumerate() {
        if let Ok(Some(e)) | Err(Some(e)) = m {
            world::named::put_text(&mut out_named, &format!("error.{k}"), e);
        }
    }
    give(out_named.write(), out, out_len);
    0
}

/// Let an animal of a herd go.
#[no_mangle]
pub extern "C" fn wild_herd_drop(handle: i64, uid: i64) {
    with_herd(handle, |h| h.animals.remove(&uid));
}

/// One moment of the animals a batch names (`herd::requests`): their replies (`herd::replies`),
/// in the batch's order. 0, or a negative code.
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_herd_decide(handle: i64, batch: *const u8, len: usize, out: *mut *mut u8,
                                          out_len: *mut usize) -> i32 {
    let named = match Named::read(std::slice::from_raw_parts(batch, len)) {
        Ok(x) => x,
        Err(_) => return -2,
    };
    let requests = match herd::requests(&named) {
        Ok(x) => x,
        Err(_) => return -3,
    };
    let uids: Vec<i64> = requests.iter().map(|r| r.uid).collect();
    match with_herd(handle, |h| (h.seed, h.actions, h.decide(&requests))) {
        Some((seed, actions, replies)) => {
            give(herd::replies(seed, actions, &uids, &replies).write(), out, out_len);
            0
        }
        None => -4,
    }
}
