//! A newborn's mind made in the crate, as Wild's Python makes it (`wild.sim.Host._born` with a
//! line's starting brain, `wild.brain.Mind`): its whole state as `wild.core.animal_state` names it,
//! for a herd to adopt. A newborn is its line's starting brain tuned by its own genes
//! (`Brain.retune(**lived_settings(genome))`), with its own draws, its own voice and an empty store
//! of words; with inheritance, a share of what its parent learned (`Mind.inherit`) and of both its
//! parents' strongest records (`Mind.inherit_records`).
//!
//! A line's starting brain crosses once, as its state (`cadence.core.parts.brain.state_of` of the
//! loaded brain, ``brain.*``) with the columns of its senses (``mind.inputs``, ``mind.senses.*``,
//! `wild.core.senses_of`): `tools/build_tab.py` writes it from the Python, beside the instinct.
//! Tuning sets the nine arrays the retune writes for Wild's settings: the actor's rates, the
//! learner's temperature, the arousal's threshold, youth, need and heat, the maturity's scale; and
//! the actor's generator (`default_rng([seed, uid, 78])`).
//!
//! A clone (a hand's: its brain is its source's, saved and loaded) and a world without a starting
//! brain (`Brain.compose`) are not made here (`Unmade`); the page's Python makes those.

use std::collections::HashMap;

use cadence_core::np;
use cadence_core::parts::longterm::{Config, LongTerm};
use cadence_core::rng::Pcg64;
use cadence_core::state::{Array, Error, Named};

use crate::world::consts::{ACTIONS, CALL, RANDOM};
use crate::world::ear::{table, Voice};
use crate::world::genes::{at, COUNT};
use crate::world::shared::value;

/// The genes a mind's moment reads (`wild.core.GENES`), in order.
pub const MIND_GENES: [usize; 5] = [at::RECALL, at::WANT, at::MIMIC, at::URGE, at::INVENT];
/// `wild.brain.CALL_WIDTH`: a word as an ear gets it.
pub const CALL_WIDTH: usize = 96;

/// What a newborn brings (`wild.sim.newcomer`).
#[derive(Clone, Debug)]
pub struct Birth {
    pub uid: i64,
    pub genome: Vec<f64>,
    pub kind: i64,
    pub parent: i64,
    pub parent2: i64,
    pub clone: bool,
    pub species: i64,
    /// v2: the share its inherited synapses move by (`brain_mutation` in its row; 0 without).
    pub brain_mutation: f64,
}

/// What the crate does not make, for the caller to make in Python.
#[derive(Clone, Debug, PartialEq)]
pub enum Unmade {
    /// a hand's clone: its source's brain through the library's save and load
    Clone,
    /// a world without a starting brain: `Brain.compose`
    NoLine,
}

/// The world's side of a birth: the lines' starting brains, the world's seed, whether minds keep
/// words (`"calls"` among the parts), whether young inherit, and whether each species has its
/// own line (a world with hunters).
#[derive(Clone, Debug, Default)]
pub struct Lines {
    pub lines: Vec<Named>,
    pub seed: i64,
    pub voice: bool,
    pub inheritance: bool,
    pub by_species: bool,
}

/// `10.0 ** x` as Python computes it (the C library's `pow`). The base is hidden from the
/// optimizer: on Apple's targets LLVM turns `pow(10.0, x)` into `exp10(x)`, which differs from
/// `pow` in the last bit for some `x`.
fn ten_to(x: f64) -> f64 {
    np::pow(std::hint::black_box(10.0), x)
}

/// A gene's value as `genes.as_dict` gives it.
fn gene(genome: &[f64], g: usize) -> f64 {
    value(genome, g)
}

fn scalar_i(v: i64) -> Array {
    Array::scalar_i64(v)
}

fn scalar_f(v: f64) -> Array {
    Array::scalar_f64(v)
}

/// A NumPy generator's state (`wild.core._generator`).
fn put_rng(out: &mut Named, prefix: &str, g: &Pcg64) {
    let pair = |v: u128| Array::from_u64(&[2], &[(v >> 64) as u64, v as u64]);
    out.put(&format!("{prefix}.state"), pair(g.state));
    out.put(&format!("{prefix}.inc"), pair(g.inc));
    out.put(&format!("{prefix}.has_uint32"), scalar_i(g.has_uint32 as i64));
    out.put(&format!("{prefix}.uinteger"), scalar_i(g.uinteger as i64));
}

/// `Voice(capacity, seed=uid)`'s store: `LongTermMemory(CALL_WIDTH, CALL_WIDTH, capacity,
/// cosine=True, blend=True, revise=0.99, keep=8.0, forget=400.0, seed=uid)`, empty.
fn words(capacity: usize, seed: i64) -> Result<LongTerm, Error> {
    let mut c = Config::new(CALL_WIDTH, CALL_WIDTH, capacity);
    c.cosine = true;
    c.blend = true;
    c.revise = 0.99;
    c.keep = 8.0;
    c.forget = 400.0;
    c.seed = seed;
    LongTerm::new(c)
}

impl Lines {
    /// `Host.instinct(genome, line)`: a species' own line where each has one, else the line the
    /// gene ``wiring`` names.
    pub fn line(&self, b: &Birth) -> Option<&Named> {
        let n = self.lines.len();
        if n == 0 {
            return None;
        }
        let k = if self.by_species {
            (b.species.max(0) as usize).min(n - 1)
        } else {
            ((b.genome[at::WIRING] * n as f64) as i64).rem_euclid(n as i64) as usize
        };
        self.lines.get(k)
    }

    /// `Mind(genome, ..., instinct=line)`: a newborn before it inherits.
    pub fn fresh(&self, b: &Birth) -> Result<Named, Unmade> {
        let line = self.line(b).ok_or(Unmade::NoLine)?;
        let g = &b.genome[..COUNT];
        let mut out = Named::new();
        // the mind's own state, in `wild.core.state_of`'s order
        out.put("mind.kind", scalar_i(b.kind));
        out.put("mind.uid", scalar_i(b.uid));
        out.put("mind.actions", scalar_i(ACTIONS.len() as i64));
        out.put("mind.call", scalar_i(CALL));
        let genes: Vec<f64> = MIND_GENES.iter().map(|&k| gene(g, k)).collect();
        out.put("mind.genes", Array::from_f64(&[genes.len()], &genes));
        put_rng(&mut out, "mind.rng", &Pcg64::from_entropy(&[self.seed as u64, b.uid as u64, 77]));
        let voice = Voice::of_body(gene(g, at::SIZE), gene(g, at::ACCENT), gene(g, at::JAW), gene(g, at::LEGS),
                                   gene(g, at::AGILITY));
        let t = table(&voice);
        let syllables = crate::world::consts::SYLLABLES as usize;
        out.put("mind.speaker.table", Array::from_f64(&[syllables, t.len() / syllables], &t));
        let brain = b.kind != RANDOM;
        if brain {
            for name in &line.order {
                if let Some(rest) = name.strip_prefix("mind.") {
                    out.put(&format!("mind.{rest}"), line.arrays[name].clone());
                }
            }
        } else {
            out.put("mind.inputs", scalar_i(0));
        }
        out.put("mind.voice", Array::from_bool(&[], &[self.voice]));
        out.put("mind.attended", Array::from_f64(&[0], &[]));
        for name in ["moments", "lessons", "refusals"] {
            out.put(&format!("mind.{name}"), scalar_i(0));
        }
        for name in ["owed", "boredom", "need"] {
            out.put(&format!("mind.{name}"), scalar_f(0.0));
        }
        out.put("mind.saying", Array::from_i64(&[0], &[]));
        for name in ["said_for", "said_from", "calls"] {
            out.put(&format!("mind.{name}"), scalar_i(0));
        }
        out.put("mind.last.mode", scalar_i(-1));
        out.put("mind.last.surprise", scalar_f(0.0));
        out.put("mind.last.boredom", scalar_f(0.0));
        out.put("mind.last.thing", scalar_i(-1));
        if brain {
            // the line's brain, tuned by the genes (`Brain.retune(**lived_settings(genome))`)
            out.put("brain", Array::from_bool(&[], &[true]));
            for name in &line.order {
                if name.starts_with("brain.") {
                    out.put(name, line.arrays[name].clone());
                }
            }
            let eta = ten_to(gene(g, at::ETA));
            out.put("brain.learner.config.temperature", scalar_f(ten_to(gene(g, at::HEAT))));
            out.put("brain.basal_ganglia.config.eta", scalar_f(eta));
            out.put("brain.basal_ganglia.config.eta_bias", scalar_f(eta / 20.0));
            out.put("brain.arousal.config.threshold", scalar_f(gene(g, at::WAKE)));
            out.put("brain.arousal.config.youth", scalar_i(gene(g, at::YOUTH) as i64));
            out.put("brain.arousal.config.need", scalar_f(0.0));
            out.put("brain.arousal.config.heat", scalar_f(gene(g, at::EXPLORE)));
            out.put("brain.basal_ganglia.maturity.scale", scalar_f(ten_to(gene(g, at::AGING))));
            // its own draws, apart from a sibling born with the same brain
            let rng = Pcg64::from_entropy(&[self.seed as u64, b.uid as u64, 78]);
            out.put("brain.basal_ganglia.rng.state", Array::from_u64(&[2], &[(rng.state >> 64) as u64, rng.state as u64]));
            out.put("brain.basal_ganglia.rng.inc", Array::from_u64(&[2], &[(rng.inc >> 64) as u64, rng.inc as u64]));
            out.put("brain.basal_ganglia.rng.has_uint32", scalar_i(0));
            out.put("brain.basal_ganglia.rng.uinteger", scalar_i(0));
        }
        if self.voice {
            let capacity = gene(g, at::RECORDS) as i64;
            let store = words(capacity.max(1) as usize, b.uid).map_err(|_| Unmade::NoLine)?;
            let mut part = Named::new();
            store.export(&mut part);
            out.put_under("voice", &part);
        }
        Ok(out)
    }

    /// `Host._born`: the newborn of ``b`` with what it inherits of its parents (``parents``: the
    /// whole state of each held mind of ``b.parent`` and ``b.parent2``, as the moments before it
    /// left them). Gives its state and the error told of it (an error while it inherits leaves it
    /// its starting brain, as the Python does).
    pub fn born(&self, b: &Birth, parents: &HashMap<i64, &Named>) -> Result<(Named, Option<String>), Unmade> {
        let parent = parents.get(&b.parent).copied();
        if b.clone && parent.is_some_and(|p| p.has("brain")) {
            return Err(Unmade::Clone);
        }
        let mut young = self.fresh(b)?;
        let share = gene(&b.genome, at::INHERIT);
        if self.inheritance && share > 0.0 {
            if let Some(parent) = parent {
                let other = parents.get(&b.parent2).copied();
                if let Err(e) = inherit(&mut young, parent, other, share) {
                    return Ok((self.fresh(b)?, Some(format!("{e} while it inherited"))));
                }
            }
        }
        if b.brain_mutation > 0.0 && !b.clone && young.has("brain") {
            if let Err(e) = mutate(&mut young, b.brain_mutation, self.seed, b.uid) {
                return Ok((self.fresh(b)?, Some(format!("{e} while it inherited"))));
            }
        }
        Ok((young, None))
    }
}

/// `wild.brain.mutate` (`rules.brain_mutation`): the brain's synapses (`brain.brain.efficacy`)
/// moved by Gaussian noise of ``share`` times their root mean square, one standard normal draw a
/// synapse in their order, from the generator `np.random.default_rng([seed, uid, 79])`.
pub fn mutate(young: &mut Named, share: f64, seed: i64, uid: i64) -> Result<(), String> {
    let name = "brain.brain.efficacy";
    let a = young.get(name).map_err(|e| format!("{e:?}"))?;
    let shape = a.shape.clone();
    let w = a.f64s().ok_or("the synapses are not floats")?;
    let squares: Vec<f64> = w.iter().map(|x| x * x).collect();
    let scale = share * np::sqrt(np::mean(&squares));
    let mut g = Pcg64::from_entropy(&[seed as u64, uid as u64, 79]);
    let moved: Vec<f64> = w.iter().map(|&x| x + scale * g.standard_normal()).collect();
    young.put(name, Array::from_f64(&shape, &moved));
    Ok(())
}

/// The stores of a mind's state that hold records (`Mind._stores`): the brain's bound records,
/// then the words it keeps.
fn stores(state: &Named) -> Vec<(&'static str, &'static str)> {
    let mut out = Vec::new();
    if state.has("brain") && state.holds("brain.bound.store") {
        out.push(("bound", "brain.bound.store"));
    }
    if state.holds("voice") {
        out.push(("voice", "voice"));
    }
    out
}

/// A store's records, the strongest first (`Mind.strongest`): ``share`` of the live ones.
struct Records {
    deep: Vec<f64>,
    keys: Vec<Vec<f64>>,
    values: Vec<Vec<f64>>,
}

fn strongest(state: &Named, prefix: &str, share: f64) -> Result<Records, String> {
    let s = LongTerm::import(&state.under(prefix)).map_err(|e| format!("{e:?}"))?;
    let mut live: Vec<usize> = (0..s.count).filter(|&k| !s.gone[k]).collect();
    // `live.sort(key=lambda k: -deep[k])`: stable, deepest first
    live.sort_by(|&a, &b| (-s.deep[a]).partial_cmp(&(-s.deep[b])).unwrap_or(std::cmp::Ordering::Equal));
    let take = (share * live.len() as f64).ceil() as usize;
    let (w, v) = (s.config.width, s.config.value_width);
    let chosen = &live[..take.min(live.len())];
    Ok(Records {
        deep: chosen.iter().map(|&k| s.deep[k]).collect(),
        keys: chosen.iter().map(|&k| s.keys[k * w..(k + 1) * w].to_vec()).collect(),
        values: chosen.iter().map(|&k| s.values[k * v..(k + 1) * v].to_vec()).collect(),
    })
}

/// `start + share * (theirs - start)`, each value in NumPy's order.
fn toward(start: &[f64], theirs: &[f64], share: f64) -> Vec<f64> {
    start.iter().zip(theirs).map(|(&s, &t)| s + share * (t - s)).collect()
}

/// `np.shape(mine) == np.shape(theirs)` of the Python's attributes: a scalar is one, however it
/// crossed (`cadence.core.pack` writes a scalar as an array of one, the herd's export as a
/// scalar), so a shape of one value of at most one axis is a scalar's.
fn same_shape(a: &Named, b: &Named, name: &str) -> bool {
    let scalar = |s: &[usize]| s.len() <= 1 && s.iter().product::<usize>() == 1;
    matches!((a.shape(name), b.shape(name)), (Ok(x), Ok(y)) if x == y || (scalar(&x) && scalar(&y)))
}

/// `Mind.inherit(parent, share)` and `Mind.inherit_records([parent, other], share)` on the
/// newborn's state.
fn inherit(young: &mut Named, parent: &Named, other: Option<&Named>, share: f64) -> Result<(), String> {
    let err = |e: Error| format!("{e:?}");
    // the change of its parent's synapses, biases and critic from the line's starting brain
    if young.has("brain") && parent.has("brain")
        && same_shape(young, parent, "brain.brain.efficacy") && same_shape(young, parent, "brain.brain.bias") {
        for name in ["brain.brain.efficacy", "brain.brain.bias"] {
            let start = young.f64s(name).map_err(err)?;
            let theirs = parent.f64s(name).map_err(err)?;
            let shape = young.shape(name).map_err(err)?;
            young.put(name, Array::from_f64(&shape, &toward(&start, &theirs, share)));
        }
        for name in ["brain.basal_ganglia.w_critic", "brain.basal_ganglia.b_critic"] {
            if young.has(name) && parent.has(name) && same_shape(young, parent, name) {
                let start = young.f64s(name).map_err(err)?;
                let theirs = parent.f64s(name).map_err(err)?;
                let shape = young.shape(name).map_err(err)?;
                young.put(name, Array::from_f64(&shape, &toward(&start, &theirs, share)));
            }
        }
    }
    // the strongest records of both parents, each at its share of its depth
    let given: Vec<&Named> = std::iter::once(parent).chain(other).collect();
    for (part, prefix) in stores(young) {
        let mut store = LongTerm::import(&young.under(prefix)).map_err(err)?;
        let mut rows: Vec<(f64, Vec<f64>, Vec<f64>)> = Vec::new();
        for p in &given {
            let Some((_, theirs)) = stores(p).into_iter().find(|(q, _)| *q == part) else { continue };
            let got = strongest(p, theirs, share)?;
            if got.deep.is_empty() {
                continue;
            }
            if got.keys[0].len() != store.config.width || got.values[0].len() != store.config.value_width {
                continue;
            }
            for k in 0..got.deep.len() {
                rows.push((got.deep[k], got.keys[k].clone(), got.values[k].clone()));
            }
        }
        // `rows.sort(key=lambda row: -row[0])`: stable, deepest first
        rows.sort_by(|a, b| (-a.0).partial_cmp(&(-b.0)).unwrap_or(std::cmp::Ordering::Equal));
        let capacity = store.config.capacity;
        for (deep, key, value) in rows.into_iter().take(capacity) {
            let surprise = np::maximum(0.0, share * deep - 1.0);
            store.write(&key, &value, None, Some(surprise)).map_err(err)?;
        }
        let mut written = Named::new();
        store.export(&mut written);
        young.put_under(prefix, &written);
    }
    Ok(())
}

impl Lines {
    /// The lines and the world's side of a birth from named arrays: ``line.<k>.*`` each line's
    /// state, ``voice``, ``inheritance``, ``by_species`` (flags), and the world's ``seed``.
    pub fn read(named: &Named, seed: i64) -> Result<Lines, Error> {
        let flag = |n: &str| -> Result<bool, Error> { Ok(named.bools(n)?.first().copied().unwrap_or(false)) };
        let mut lines = Vec::new();
        while named.holds(&format!("line.{}", lines.len())) {
            lines.push(named.under(&format!("line.{}", lines.len())));
        }
        Ok(Lines { lines, seed, voice: flag("voice")?, inheritance: flag("inheritance")?, by_species: flag("by_species")? })
    }
}

/// A birth on named arrays (`wild_born`, for the gates): the lines and flags as `Lines::read`
/// takes them with ``seed``, the request (``uid``, ``genome``, ``kind``, ``parent``, ``parent2``,
/// ``clone``, ``species``) and each parent's whole state as ``parent.<uid>.*``. Gives the
/// newborn's state, with ``error`` (text) where it could not inherit.
pub fn call_born(input: &Named) -> Result<Named, Error> {
    let lines = Lines::read(input, input.i64("seed")?)?;
    let b = birth_of(input, "")?;
    let held: Vec<(i64, Named)> = [b.parent, b.parent2].into_iter().filter(|&p| input.holds(&format!("parent.{p}")))
        .map(|p| (p, input.under(&format!("parent.{p}")))).collect();
    let parents: HashMap<i64, &Named> = held.iter().map(|(p, n)| (*p, n)).collect();
    let (mut state, error) = lines.born(&b, &parents).map_err(|u| Error::Refused(format!("{u:?}")))?;
    if let Some(e) = error {
        crate::world::named::put_text(&mut state, "error", &e);
    }
    Ok(state)
}

/// The arrays of one newborn's request (`Tab::newcomers`' names, one animal).
pub fn birth_of(named: &Named, prefix: &str) -> Result<Birth, Error> {
    let i = |n: &str| -> Result<i64, Error> { named.i64(&format!("{prefix}{n}")) };
    let genome = named.f64s(&format!("{prefix}genome"))?;
    if genome.len() != COUNT {
        return Err(Error::Shape("a genome".into()));
    }
    Ok(Birth {
        uid: i("uid")?,
        genome,
        kind: i("kind")?,
        parent: i("parent")?,
        parent2: i("parent2")?,
        clone: named.bools(&format!("{prefix}clone"))?.first().copied().unwrap_or(false),
        species: i("species")?,
        brain_mutation: named.f64s(&format!("{prefix}brain_mutation")).ok().and_then(|v| v.first().copied())
            .unwrap_or(0.0),
    })
}
