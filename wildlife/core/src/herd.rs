//! The moments of many animals at once (`decide(batch)`): each animal due lives its moment, its
//! mind's glue around its brain held in the native core, the animals side by side on threads
//! natively (rayon) and one after another in WebAssembly. An animal's moment reads and writes
//! its own state alone, so the replies are the same whichever thread lives which animal.

use std::collections::{BTreeMap, HashMap};

use crate::mind::{fault, Answer, Fault, Mind, Parts, Store};
use crate::senses::{Rays, Request, Sighting, Thing};
use cadence_core::parts::brain::Brain;
use cadence_core::parts::longterm::LongTerm;
use cadence_core::parts::map::{Lit, Map};
use cadence_core::state::{Array, Error, Named};


/// The store of an animal's kept words (`Voice.store`, a `LongTermMemory`, the core's `LongTerm`).
impl Store for LongTerm {
    fn moment(&mut self) -> Answer<()> {
        LongTerm::moment(self);
        Ok(())
    }
    fn write(&mut self, code: &[f64]) -> Answer<()> {
        LongTerm::write(self, code, code, None, Some(0.0)).map(|_| ()).map_err(fault)
    }
    fn held(&mut self) -> Answer<Vec<(Vec<f64>, f64)>> {
        Ok(self.live().into_iter().map(|s| (self.value(s).to_vec(), self.deep[s])).collect())
    }
    fn count(&mut self) -> Answer<i64> {
        Ok(self.live_count() as i64)
    }
}

/// The map's part of the glue's questions (`brain.space`), for a brain that holds the core's map.
pub struct Space;

impl Space {
    pub fn moment(map: &mut Map, seen: &[Sighting], heard: &[[f64; 2]], lit: &Rays) -> Answer<()> {
        let reports = crate::senses::reports(seen, heard, map.units, &map.groups).map_err(fault)?;
        let mut camera = lit.clone();
        map.moment(&reports, &mut Lit::Camera(&mut camera)).map_err(fault)
    }
    pub fn thing_at(map: &mut Map, place: &[f64], body: [f64; 2], heading: f64) -> Answer<Option<Thing>> {
        let at = match place {
            [x, y, ..] => [*x, *y],
            _ => return Err(Fault::Error("a place is two numbers".into())),
        };
        Ok(map.thing_at(Some(at), None, None, body, heading).map_err(fault)?.map(crate::senses::thing_of))
    }
    pub fn sheet(map: &mut Map, kind: i64) -> Answer<Vec<f64>> {
        let kind = usize::try_from(kind).map_err(|_| Fault::Error(format!("no kind {kind}")))?;
        map.sheet(Some(kind)).map_err(fault)
    }
    pub fn centers(map: &Map) -> Vec<f64> {
        map.centers().iter().flatten().copied().collect()
    }
}

/// One living animal: its mind, its brain and its kept words. Its state crosses as `mind.*`
/// (`wild.core.state_of`), `brain` (a flag where it holds one) with `brain.*`
/// (`cadence.core.parts.brain.state_of`), and `voice.*` (its store of kept words).
#[derive(Clone, Debug)]
pub struct Animal {
    pub mind: Mind,
    pub brain: Option<Brain>,
    pub words: Option<LongTerm>,
}

impl Animal {
    pub fn import(s: &Named) -> Result<Animal, Error> {
        let mind = Mind::import(&s.under("mind"))?;
        let brain = if s.has("brain") { Some(Brain::import(&s.under("brain"))?) } else { None };
        let words = if mind.voice { Some(LongTerm::import(&s.under("voice"))?) } else { None };
        Ok(Animal { mind, brain, words })
    }

    pub fn export(&self, out: &mut Named) {
        let mut part = Named::new();
        self.mind.export(&mut part);
        out.put_under("mind", &part);
        if let Some(brain) = &self.brain {
            let mut part = Named::new();
            brain.export(&mut part);
            out.put("brain", Array::from_bool(&[], &[true]));
            out.put_under("brain", &part);
        }
        if let Some(words) = &self.words {
            let mut part = Named::new();
            words.export(&mut part);
            out.put_under("voice", &part);
        }
    }

    pub fn moment(&mut self, r: &Request) -> Result<crate::mind::Reply, String> {
        let brain: Option<&mut dyn Parts> = self.brain.as_mut().map(|b| b as &mut dyn Parts);
        let words: Option<&mut dyn Store> = self.words.as_mut().map(|w| w as &mut dyn Store);
        self.mind.moment(r, brain, words)
    }
}

/// The animals one caller holds, by uid, and the threads that live their moments. `seed` is the
/// world's: an animal whose moment errs does a random action of its own draw that moment
/// (`fallback`), as Wild's `Host.decide` gives it.
pub struct Herd {
    pub animals: BTreeMap<i64, Animal>,
    pub seed: i64,
    /// The world's actions (`len(wild.world.ACTIONS)`), for `fallback`.
    pub actions: i64,
    /// Each animal's mode at its last decision in a run (`world::run`), for the page's frames.
    pub modes: BTreeMap<i64, String>,
    /// The last frame a run wrote (rounded), the one the next frame's difference is taken from
    /// (`world::run`, `wild.framelog`).
    pub frame_prev: Option<serde_json::Value>,
    #[cfg(not(target_arch = "wasm32"))]
    pool: Option<rayon::ThreadPool>,
}

impl Herd {
    /// A herd living its animals on `threads` threads (0: rayon's own pool, all cores).
    pub fn new(threads: usize, seed: i64, actions: i64) -> Herd {
        #[cfg(target_arch = "wasm32")]
        let _ = threads;
        Herd {
            animals: BTreeMap::new(),
            seed,
            actions,
            modes: BTreeMap::new(),
            frame_prev: None,
            #[cfg(not(target_arch = "wasm32"))]
            pool: (threads > 0).then(|| rayon::ThreadPoolBuilder::new().num_threads(threads).build().ok()).flatten(),
        }
    }

    /// `f` on the herd's threads (natively; rayon's own pool where the herd holds none): the
    /// world's sense pass spreads its observers over the threads the minds live on.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn install<R: Send>(&self, f: impl FnOnce() -> R + Send) -> R {
        match &self.pool {
            Some(pool) => pool.install(f),
            None => f(),
        }
    }

    #[cfg(target_arch = "wasm32")]
    pub fn install<R>(&self, f: impl FnOnce() -> R) -> R {
        f()
    }

    /// `decide(batch)`: one reply a request, in the batch's order; an animal the herd does not
    /// hold, or a moment that errs, gives its error.
    pub fn decide(&mut self, requests: &[Request]) -> Vec<Result<crate::mind::Reply, String>> {
        let at: HashMap<i64, usize> = requests.iter().enumerate().map(|(i, r)| (r.uid, i)).collect();
        let mut jobs: Vec<(usize, &mut Animal)> = self.animals.iter_mut()
            .filter_map(|(uid, a)| at.get(uid).map(|&i| (i, a)))
            .collect();
        #[cfg(not(target_arch = "wasm32"))]
        let lived = live(self.pool.as_ref(), &mut jobs, requests);
        #[cfg(target_arch = "wasm32")]
        let lived = live(&mut jobs, requests);
        let mut out: Vec<Result<crate::mind::Reply, String>> =
            requests.iter().map(|r| Err(format!("no mind for the animal {}", r.uid))).collect();
        for (i, reply) in lived {
            out[i] = reply;
        }
        if at.len() != requests.len() {
            // one request an animal: a second for the same animal is refused
            let mut first: HashMap<i64, usize> = HashMap::new();
            for (i, r) in requests.iter().enumerate() {
                if *first.entry(r.uid).or_insert(i) != i {
                    out[i] = Err(format!("a second request for the animal {} in one batch", r.uid));
                }
            }
        }
        out
    }
}

/// A birth made in the crate (`Herd::born_many`): the animal and the error it inherited with, or
/// why it was not made (`None`: the crate makes no such mind).
type Made = Result<(Animal, Option<String>), Option<String>>;

impl Herd {
    /// The minds of ``births`` made from ``lines`` (`crate::born`) on the herd's threads side by
    /// side, each parent read as the herd holds it now (exported once, however many young it
    /// has), then adopted: one result a birth, in order (the error it inherited with, or why it
    /// was not made: `None` where the crate makes no such mind, a clone or no line).
    pub fn born_many(&mut self, births: &[crate::born::Birth], lines: &crate::born::Lines)
                     -> Vec<Result<Option<String>, Option<String>>> {
        use cadence_core::state::Named;
        let mut wanted: Vec<i64> = births.iter().flat_map(|b| [b.parent, b.parent2]).filter(|p| self.animals.contains_key(p)).collect();
        wanted.sort_unstable();
        wanted.dedup();
        let animals = &self.animals;
        let export = |p: &i64| -> (i64, Named) {
            let mut named = Named::new();
            animals[p].export(&mut named);
            (*p, named)
        };
        let make = |b: &crate::born::Birth, held: &HashMap<i64, Named>| -> Made {
            let parents: HashMap<i64, &Named> = [b.parent, b.parent2].iter()
                .filter_map(|p| held.get(p).map(|n| (*p, n))).collect();
            let (state, error) = lines.born(b, &parents).map_err(|_| None)?;
            let animal = Animal::import(&state).map_err(|e| Some(format!("{e:?}")))?;
            Ok((animal, error))
        };
        #[cfg(not(target_arch = "wasm32"))]
        let made: Vec<Made> = {
            use rayon::prelude::*;
            self.install(|| {
                let held: HashMap<i64, Named> = wanted.par_iter().map(export).collect();
                births.par_iter().with_max_len(1).map(|b| make(b, &held)).collect()
            })
        };
        #[cfg(target_arch = "wasm32")]
        let made: Vec<Made> = {
            let held: HashMap<i64, Named> = wanted.iter().map(export).collect();
            births.iter().map(|b| make(b, &held)).collect()
        };
        births.iter().zip(made).map(|(b, m)| m.map(|(animal, error)| {
            self.animals.insert(b.uid, animal);
            error
        })).collect()
    }
}

type Lived = Vec<(usize, Result<crate::mind::Reply, String>)>;

#[cfg(not(target_arch = "wasm32"))]
fn live(pool: Option<&rayon::ThreadPool>, jobs: &mut [(usize, &mut Animal)], requests: &[Request]) -> Lived {
    use rayon::prelude::*;
    let run = |jobs: &mut [(usize, &mut Animal)]| -> Lived {
        jobs.par_iter_mut().with_max_len(1).map(|(i, a)| (*i, a.moment(&requests[*i]))).collect()
    };
    match pool {
        Some(pool) => pool.install(|| run(jobs)),
        None => run(jobs),
    }
}

#[cfg(target_arch = "wasm32")]
fn live(jobs: &mut [(usize, &mut Animal)], requests: &[Request]) -> Lived {
    jobs.iter_mut().map(|(i, a)| (*i, a.moment(&requests[*i]))).collect()
}

/// `Host.decide`'s action for an animal whose moment erred:
/// `np.random.default_rng([seed, uid]).integers(actions)`.
pub fn fallback(seed: i64, uid: i64, actions: i64) -> i64 {
    cadence_core::rng::Pcg64::from_entropy(&[seed as u64, uid as u64]).integers(0, actions)
}

// -- a batch as named arrays (`wild.core.batch_of`, `wild.core.replies_of`) -------------------

/// The fields of a request, each crossing as one run of all the animals' values (`<field>`)
/// with where each animal's begins (`<field>.at`, one more than the animals).
pub const FIELDS: [&str; 11] = ["near", "colour", "ears", "heard", "body", "pose", "rays", "seen", "sounds",
                                 "holding", "reward"];
/// The fields beyond the first ones, one number an animal each: the seen rows' width (4, or 8
/// with the world's rule seen_looks) and watching's parent's action (-1 for none) and the
/// lesson's weight. A batch without them takes their defaults (4, -1, 0).
pub const MORE: [&str; 3] = ["seen_width", "observed", "observed_weight"];
/// A word and its lessons (`Request::taught_*`): one number an animal each, and the words as one
/// run with where each begins (`taught_say.at`). A batch without them gives none.
pub const TAUGHT: [&str; 4] = ["taught_strength", "taught_lesson", "taught_hear", "taught_listen"];

pub fn requests(s: &Named) -> Result<Vec<Request>, Error> {
    let uids = s.i64s("uid")?;
    let n = uids.len();
    let mut runs: HashMap<&str, (Vec<f64>, Vec<i64>)> = HashMap::new();
    for field in FIELDS {
        let data = s.f64s(field)?;
        let at = s.i64s(&format!("{field}.at"))?;
        if at.len() != n + 1 || at.windows(2).any(|w| w[1] < w[0]) || at[0] < 0 || at[n] as usize > data.len() {
            return Err(Error::Shape(format!("{field}.at")));
        }
        runs.insert(field, (data, at));
    }
    let mut more: HashMap<&str, Vec<f64>> = HashMap::new();
    for field in MORE {
        if s.has(field) {
            let v = s.f64s(field)?;
            if v.len() != n {
                return Err(Error::Shape(field.to_string()));
            }
            more.insert(field, v);
        }
    }
    for field in TAUGHT {
        if s.has(field) {
            let v = s.f64s(field)?;
            if v.len() != n {
                return Err(Error::Shape(field.to_string()));
            }
            more.insert(field, v);
        }
    }
    let say = if s.has("taught_say") {
        let data = s.f64s("taught_say")?;
        let at = s.i64s("taught_say.at")?;
        if at.len() != n + 1 || at.windows(2).any(|w| w[1] < w[0]) || at[0] < 0 || at[n] as usize > data.len() {
            return Err(Error::Shape("taught_say.at".into()));
        }
        Some((data, at))
    } else {
        None
    };
    let said = |k: usize| -> Vec<i64> {
        say.as_ref().map_or(Vec::new(), |(data, at)| data[at[k] as usize..at[k + 1] as usize].iter().map(|&v| v as i64).collect())
    };
    let one = |field: &str, k: usize, default: f64| more.get(field).map_or(default, |v| v[k]);
    let take = |field: &str, k: usize| -> Vec<f64> {
        let (data, at) = &runs[field];
        data[at[k] as usize..at[k + 1] as usize].to_vec()
    };
    (0..n).map(|k| {
        let pose = take("pose", k);
        let reward = take("reward", k);
        if pose.len() != 3 || reward.len() != 1 {
            return Err(Error::Shape(format!("the request of the animal {}", uids[k])));
        }
        let seen_width = one("seen_width", k, 4.0) as usize;
        let seen = take("seen", k);
        if !(seen_width == 4 || seen_width == 4 + crate::senses::LOOK_UNITS) || seen.len() % seen_width != 0 {
            return Err(Error::Shape(format!("the seen rows of the animal {}", uids[k])));
        }
        Ok(Request {
            uid: uids[k], near: take("near", k), colour: take("colour", k), ears: take("ears", k),
            heard: take("heard", k), body: take("body", k), reward: reward[0], pose: [pose[0], pose[1], pose[2]],
            rays: take("rays", k), seen, seen_width, sounds: take("sounds", k), holding: take("holding", k),
            observed: one("observed", k, -1.0) as i64, observed_weight: one("observed_weight", k, 0.0),
            taught_say: said(k), taught_strength: one("taught_strength", k, 0.0),
            taught_lesson: one("taught_lesson", k, 1.0) != 0.0, taught_hear: one("taught_hear", k, -1.0) as i64,
            taught_listen: one("taught_listen", k, 0.0),
        })
    }).collect()
}

/// The replies as named arrays: `uid`, `action`, `lessons`, `records`, `mode` (an index of
/// `mind::MODES`), `has_call` with `call` and `call.at`, and
/// `error` with its text (`error.text` as UTF-8 bytes, `error.at`); an error's action is the
/// animal's `fallback`.
pub fn replies(seed: i64, actions: i64, uids: &[i64], replies: &[Result<crate::mind::Reply, String>]) -> Named {
    let n = replies.len();
    let (mut action, mut lessons, mut records, mut mode) = (vec![0i64; n], vec![0i64; n], vec![0i64; n], vec![0i64; n]);
    let (mut has_call, mut call, mut call_at) = (vec![false; n], Vec::new(), vec![0i64]);
    let (mut error, mut text, mut text_at) = (vec![false; n], Vec::new(), vec![0i64]);
    for (k, reply) in replies.iter().enumerate() {
        match reply {
            Ok(r) => {
                action[k] = r.action;
                lessons[k] = r.lessons;
                records[k] = r.records;
                mode[k] = r.mode;
                if let Some(c) = &r.call {
                    has_call[k] = true;
                    call.extend_from_slice(c);
                }
            }
            Err(e) => {
                error[k] = true;
                action[k] = fallback(seed, uids[k], actions);
                mode[k] = 5;
                text.extend(e.bytes().map(|b| b as i64));
            }
        }
        call_at.push(call.len() as i64);
        text_at.push(text.len() as i64);
    }
    let mut out = Named::new();
    out.put("uid", Array::from_i64(&[n], uids));
    out.put("action", Array::from_i64(&[n], &action));
    out.put("lessons", Array::from_i64(&[n], &lessons));
    out.put("records", Array::from_i64(&[n], &records));
    out.put("mode", Array::from_i64(&[n], &mode));
    out.put("has_call", Array::from_bool(&[n], &has_call));
    out.put("call", Array::from_i64(&[call.len()], &call));
    out.put("call.at", Array::from_i64(&[n + 1], &call_at));
    out.put("error", Array::from_bool(&[n], &error));
    out.put("error.text", Array::from_i64(&[text.len()], &text));
    out.put("error.at", Array::from_i64(&[n + 1], &text_at));
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_erring_animal_draws_as_numpy_draws_for_it() {
        // np.random.default_rng([seed, uid]).integers(13)
        let cases = [(1, 0, 6), (1, 5, 10), (7, 123, 5), (0, 0, 11), (1 << 31, 99999, 1)];
        for (seed, uid, action) in cases {
            assert_eq!(super::fallback(seed, uid, 13), action, "seed {seed}, uid {uid}");
        }
    }
}
