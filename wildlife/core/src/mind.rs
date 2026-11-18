//! One animal's continuing life (`wild.brain.Mind`): the glue of its moment around its brain.
//! The eyes and the ears report to the map, the thing in focus and the nearest food are read
//! whole from the map in the body's frame, the senses are laid into the brain's row, hunger sets
//! the arousal's need, the brain lives the moment, and the voice keeps, copies and chooses calls.
//!
//! What the glue asks of the brain and of the store of kept words goes through `Parts` and
//! `Store`, in the Python's order: the native core's brain answers them for a living animal,
//! and a recorded moment answers them in the replay check.

use crate::senses::{self, Layout, Observation, Rays, Request, Sighting, Span, Thing};
use crate::voice::{self, Speaker};
use cadence_core::rng::Pcg64;
use cadence_core::state::{Array, Error, Named};

pub const LEARNER: i64 = 0;
pub const FROZEN: i64 = 1;
pub const RANDOM: i64 = 2;
pub const HUNGRY: f64 = 0.5; // the share of its store under which a body is hungry

/// A reply's mode: the arousal's modes, then Wild's own.
pub const MODES: [&str; 6] = ["routine", "aroused", "random", "frozen", "refused", "error"];
pub const ROUTINE: i64 = 0;
pub const RANDOM_MODE: i64 = 2;
pub const FROZEN_MODE: i64 = 3;
pub const REFUSED: i64 = 4;
/// Where the call it began came from (`Mind.said_from`).
pub const SAID_FROM: [&str; 3] = ["", "records", "kept"];
/// Whether a brain in the core takes watching's lesson (the moment's lesson inside live,
/// `Brain::live_with_lesson`; `wild.core.TEACHES`). With false the tab's young watch a parent and
/// take no lesson from it.
pub const TEACHES: bool = true;

/// Why a question to the brain or its store was not answered: a refusal the Python raises as
/// `RuntimeError` or `ValueError` (Wild's mind catches those from `live`, `act` and `say`), or
/// any other error, which ends the moment as an error (a part the core does not hold, a broken
/// state).
#[derive(Clone, Debug, PartialEq)]
pub enum Fault {
    Refused(String),
    Error(String),
}

impl From<String> for Fault {
    fn from(text: String) -> Fault {
        Fault::Error(text)
    }
}

impl From<&str> for Fault {
    fn from(text: &str) -> Fault {
        Fault::Error(text.to_string())
    }
}

impl std::fmt::Display for Fault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Fault::Refused(t) => write!(f, "refused: {t}"),
            Fault::Error(t) => write!(f, "{t}"),
        }
    }
}

pub type Answer<T> = Result<T, Fault>;

/// The core's error as the glue tells it: a refusal (`Error::Refused`, the Python's
/// `ValueError` or `RuntimeError`) or a fault.
pub fn fault(error: Error) -> Fault {
    match error {
        Error::Refused(why) => Fault::Refused(why),
        other => Fault::Error(format!("{other:?}")),
    }
}

/// What the glue asks of an animal's brain (`brain`, `brain.space`, `brain.focus`, ...), in the
/// order the Python asks it.
pub trait Parts {
    /// Whether the brain holds a map of things (`brain.space`).
    fn space(&mut self) -> Answer<bool>;
    /// `brain.space.moment(seen=, heard=, lit=)`.
    fn map_moment(&mut self, seen: &[Sighting], heard: &[[f64; 2]], lit: &Rays) -> Answer<()>;
    /// `brain.space.thing_at(place, body=, heading=)`.
    fn thing_at(&mut self, place: &[f64], body: [f64; 2], heading: f64) -> Answer<Option<Thing>>;
    /// `brain.space.sheet(kind).ravel()`.
    fn sheet(&mut self, kind: i64) -> Answer<Vec<f64>>;
    /// `brain.space.centers`, rows of x, y.
    fn centers(&mut self) -> Answer<Vec<f64>>;
    /// Whether the map carries looks (`"look" in brain.space.values`).
    fn map_looks(&mut self) -> Answer<bool>;
    /// `brain.focus`: whether it turned and its place, or None without one.
    fn focus(&mut self) -> Answer<Option<(bool, Vec<f64>)>>;
    /// `brain.retune(arousal={"need": need})`.
    fn retune_need(&mut self, need: f64) -> Answer<()>;
    /// `brain.pending_feedback`.
    fn pending_feedback(&mut self) -> Answer<bool>;
    /// `brain.live(row, reward=[reward], lesson=(one_hot(action), [weight]))`: the first motor
    /// slot's action; the lesson (watching's) taught after the outcome and before the act.
    fn live(&mut self, row: &[f64], reward: Option<f64>, lesson: Option<(i64, f64)>) -> Answer<i64>;
    /// `brain.act(row, greedy=False)`: the first motor slot's action.
    fn act(&mut self, row: &[f64]) -> Answer<i64>;
    /// `brain.last_arousal["mode"]` as an index of `MODES`, `ROUTINE` without a reading.
    fn mode(&mut self) -> Answer<i64>;
    /// `brain.learner.updates + brain.basal_ganglia.updates`.
    fn updates(&mut self) -> Answer<i64>;
    /// `brain.say(row)[0]` and `brain.bound.said_from[0]` (an index of `said`, `heard`,
    /// `babble`, or None).
    fn say(&mut self, row: &[f64]) -> Answer<(Vec<f64>, Option<i64>)>;
    /// `brain.bound.store.count`, or None without bound records.
    fn bound(&mut self) -> Answer<Option<i64>>;
    /// `brain.surprise.moment[0]`, or None without surprise.
    fn surprise(&mut self) -> Answer<Option<f64>>;
}

/// What the glue asks of the store of kept words (`Voice.store`, a `LongTermMemory`).
pub trait Store {
    /// `store.moment()`.
    fn moment(&mut self) -> Answer<()>;
    /// `store.write(code, code, surprise=0.0)`.
    fn write(&mut self, code: &[f64]) -> Answer<()>;
    /// Each slot it holds that is not gone, in slot order: its value and its depth.
    fn held(&mut self) -> Answer<Vec<(Vec<f64>, f64)>>;
    /// `store.count - store.gone[:store.count].sum()`.
    fn count(&mut self) -> Answer<i64>;
}

/// What the mind gives back for one moment (`Mind.moment`'s reply).
#[derive(Clone, Debug, PartialEq)]
pub struct Reply {
    pub action: i64,
    pub call: Option<Vec<i64>>,
    pub lessons: i64,
    pub records: i64,
    pub mode: i64,
}

/// The genes a moment reads.
#[derive(Clone, Debug, PartialEq)]
pub struct Genes {
    pub recall: f64,
    pub want: f64,
    pub mimic: f64,
    pub urge: f64,
    pub invent: f64,
}

/// `Mind.last`: the readings of its latest moment.
#[derive(Clone, Debug, PartialEq)]
pub struct Last {
    pub mode: i64,
    pub surprise: f64,
    pub boredom: f64,
    pub thing: i64,
}

/// A mind's own state between moments (its brain and its kept words live beside it).
#[derive(Clone, Debug, PartialEq)]
pub struct Mind {
    pub kind: i64,
    pub uid: i64,
    /// The world's actions (`len(wild.world.ACTIONS)`) and the one that calls (`CALL`).
    pub actions: i64,
    pub call: i64,
    pub genes: Genes,
    pub rng: Pcg64,
    pub speaker: Speaker,
    pub layout: Layout,
    /// Whether it keeps calls (`Mind.voice` is not None).
    pub voice: bool,
    pub attended: Option<Vec<f64>>,
    pub moments: i64,
    pub lessons: i64,
    pub refusals: i64,
    /// The lessons it took from a parent it watched.
    pub watched: i64,
    pub owed: f64,
    pub boredom: f64,
    pub need: f64,
    pub saying: Vec<i64>,
    pub said_for: i64,
    pub said_from: i64,
    pub calls: i64,
    pub last: Option<Last>,
}

/// Python's `max(a, b)` of two floats: the first unless the second is larger.
#[inline]
fn py_max(a: f64, b: f64) -> f64 {
    if b > a {
        b
    } else {
        a
    }
}

/// Python's `min(a, b)` of two floats: the first unless the second is smaller.
#[inline]
fn py_min(a: f64, b: f64) -> f64 {
    if b < a {
        b
    } else {
        a
    }
}

/// Python's `round` of a float to an integer: halves to even.
#[inline]
fn py_round(x: f64) -> f64 {
    x.round_ties_even()
}

impl Mind {
    /// `Mind.moment`: one moment of its life for its row of `world.Sensed`. An `Err` is an
    /// error the Python would raise out of the moment (Wild's host then logs it).
    pub fn moment(&mut self, r: &Request, brain: Option<&mut dyn Parts>, mut store: Option<&mut dyn Store>)
                  -> Result<Reply, String> {
        self.moments += 1;
        if self.kind == RANDOM {
            let action = self.rng.integers(0, self.actions);
            return Ok(Reply { action, call: None, lessons: 0, records: 0, mode: RANDOM_MODE });
        }
        let brain = brain.ok_or("a mind of a learner or a frozen twin holds a brain")?;
        self.lived(r, brain, match store.as_mut() { Some(s) => Some(&mut **s), None => None })
            .map_err(|fault| fault.to_string())
    }

    fn lived(&mut self, r: &Request, brain: &mut dyn Parts, mut store: Option<&mut dyn Store>) -> Answer<Reply> {
        let pose = r.pose;
        let (mut thing, mut meal) = (None, None);
        if brain.space()? {
            self.report(brain, r)?;
            thing = self.attend(brain, pose)?;
            meal = self.food(brain, r)?;
        }
        let mut voice = None;
        if self.said_for > 0 && self.layout.get("voice").is_some() {
            // it hears the call it is uttering
            voice = Some(self.speaker.code(&self.saying)?);
            self.said_for -= 1;
        }
        let observation = self.layout.fitted(senses::sensed(r, thing.as_ref(), voice, meal.as_ref()));
        let row = self.layout.row(&observation, None);
        self.hunger(brain, *r.body.get(1).ok_or("a body of one reading")?)?;
        let before = brain.updates()?;
        let (action, mode) = self.act(brain, &row, r.reward, self.shown(r))?;
        let lessons = brain.updates()? - before;
        self.lessons += lessons;
        let call = self.voice(brain, match store.as_mut() { Some(s) => Some(&mut **s), None => None }, action, r,
                              &observation)?;
        let mut records = self.moments.min(self.genes.recall as i64);
        if let Some(count) = brain.bound()? {
            records += count;
        }
        if self.voice {
            records += store.ok_or("a mind that keeps calls holds a store of them")?.count()?;
        }
        let surprise = brain.surprise()?;
        self.last = Some(Last { mode, surprise: surprise.unwrap_or(0.0), boredom: self.boredom,
                                thing: thing.as_ref().map_or(-1, |t| t.kind) });
        Ok(Reply { action, call, lessons, records, mode })
    }

    /// `report`: the eyes and the ears tell the map what they hold, and which cells the eyes see.
    fn report(&self, brain: &mut dyn Parts, r: &Request) -> Answer<()> {
        let looks = brain.map_looks()?;
        let seen = senses::sightings(&r.seen, r.seen_width, looks);
        let heard: Vec<[f64; 2]> = r.sounds.chunks_exact(2).map(|p| [p[0], p[1]]).collect();
        brain.map_moment(&seen, &heard, &Rays { pose: r.pose, rays: &r.rays })
    }

    /// `attend`: the one thing attended, read whole from the map in the body's frame.
    fn attend(&mut self, brain: &mut dyn Parts, pose: [f64; 3]) -> Answer<Option<Thing>> {
        if let Some((true, place)) = brain.focus()? {
            self.attended = Some(place);
        }
        let Some(attended) = self.attended.take() else { return Ok(None) };
        let thing = brain.thing_at(&attended, [pose[0], pose[1]], pose[2])?;
        self.attended = thing.as_ref().map(|t| t.place.clone());
        Ok(thing)
    }

    /// `food`: the nearest food the eyes report, else the nearest the map holds.
    fn food(&mut self, brain: &mut dyn Parts, r: &Request) -> Answer<Option<Thing>> {
        if let Some(meal) = senses::food_seen(&r.seen, r.seen_width, r.pose) {
            return Ok(Some(meal));
        }
        let sheets = vec![brain.sheet(senses::PLANT)?, brain.sheet(senses::MEAT)?];
        let centers = brain.centers()?;
        match senses::food_cell(&sheets, &centers, r.pose) {
            Some(near) => brain.thing_at(&near, [r.pose[0], r.pose[1]], r.pose[2]),
            None => Ok(None),
        }
    }

    /// `_shown`: watching (`rules.watching`). A young one shown a parent's action of the moment
    /// takes it as the moment's lesson with its weight; None where nothing is shown.
    fn shown(&self, r: &Request) -> Option<(i64, f64)> {
        if r.taught() && r.taught_lesson && self.kind == LEARNER {
            // taught_words: the listening lesson for a word heard, else the naming lesson where a
            // concept is salient (the action call)
            if r.taught_hear >= 0 && r.taught_listen > 0.0 {
                return Some((r.taught_hear, r.taught_listen));
            }
            if !r.taught_say.is_empty() && r.taught_strength > 0.0 {
                return Some((self.call, r.taught_strength));
            }
        }
        // a NaN weight is no lesson
        (r.observed >= 0 && r.observed_weight > 0.0 && self.kind == LEARNER)
            .then_some((r.observed, r.observed_weight))
    }

    /// `_hunger`: hunger is the need of the brain's arousal.
    fn hunger(&mut self, brain: &mut dyn Parts, level: f64) -> Answer<()> {
        if self.kind != LEARNER {
            return Ok(());
        }
        let short = py_max(0.0, 1.0 - level / HUNGRY);
        let need = self.genes.want * py_round(short * 4.0) / 4.0;
        if need != self.need {
            brain.retune_need(need)?;
            self.need = need;
        }
        Ok(())
    }

    /// `_act`: the brain's action and the moment's mode; a refused moment draws an action.
    fn act(&mut self, brain: &mut dyn Parts, row: &[f64], reward: f64, lesson: Option<(i64, f64)>)
           -> Answer<(i64, i64)> {
        let answer = if self.kind == FROZEN {
            brain.act(row).map(|a| (a, FROZEN_MODE))
        } else {
            let feedback = if brain.pending_feedback()? {
                Some(reward + self.owed)
            } else {
                self.owed += reward;
                None
            };
            match brain.live(row, feedback, lesson) {
                Ok(a) => {
                    if feedback.is_some() {
                        self.owed = 0.0;
                    }
                    if lesson.is_some() {
                        self.watched += 1;
                    }
                    Ok((a, brain.mode()?))
                }
                Err(fault) => Err(fault),
            }
        };
        match answer {
            Ok(done) => Ok(done),
            Err(Fault::Refused(_)) => {
                // a settle the brain refused: the body does something anyway, and the count says so
                self.refusals += 1;
                Ok((self.rng.integers(0, self.actions), REFUSED))
            }
            Err(error) => Err(error),
        }
    }

    /// `_voice`: the urge to call, the calls it keeps and the calls it copies.
    fn voice(&mut self, brain: &mut dyn Parts, store: Option<&mut dyn Store>, action: i64, r: &Request,
             observation: &Observation) -> Answer<Option<Vec<i64>>> {
        if !self.voice {
            return Ok(None);
        }
        let store = store.ok_or("a mind that keeps calls holds a store of them")?;
        store.moment()?;
        let surprise = brain.surprise()?.unwrap_or(0.0);
        // boredom grows while nothing surprises, and a surprise or a call relieves it
        self.boredom = if surprise > 0.0 { 0.0 } else { py_min(1.0, self.boredom + 0.01) };
        if r.heard.iter().any(|&x| x != 0.0) && r.sounds.len() >= 2 {
            // a call just heard: kept by the gene `mimic`
            let young = if self.moments < 1500 { 2.0 } else { 1.0 };
            if self.rng.random() < self.genes.mimic * young / 2.0 {
                let notes = self.speaker.notes(&r.heard);
                self.tell(store, &notes)?;
            }
        }
        if !r.taught_say.is_empty() && self.said_for <= 0 && self.rng.random() < r.taught_strength {
            // taught_words or born_calls: the concept's word, said now
            let notes = r.taught_say.clone();
            self.said_from = 2;  // "kept", as the Python names it
            self.tell(store, &notes)?;
            self.said_for = notes.len() as i64;
            self.saying = notes.clone();
            self.boredom = 0.0;
            self.calls += 1;
            return Ok(Some(notes));
        }
        let urged = self.rng.random() < 0.05 * self.genes.urge * self.boredom;
        let mut call = None;
        if (action == self.call || urged) && self.said_for <= 0 {
            let mut notes = self.said(brain, observation)?;
            self.said_from = if notes.is_empty() { 2 } else { 1 };
            if notes.is_empty() {
                let held = self.held(store)?;
                notes = voice::choose(&held, &mut self.rng, self.genes.invent)?;
            }
            self.tell(store, &notes)?;
            self.said_for = notes.len() as i64;
            self.saying = notes.clone();
            self.boredom = 0.0;
            self.calls += 1;
            call = Some(notes);
        }
        Ok(call)
    }

    /// `Voice.tell`: a word said or heard, its record written or deepened.
    fn tell(&self, store: &mut dyn Store, notes: &[i64]) -> Answer<()> {
        let code = self.speaker.code(notes)?;
        if code.iter().any(|&x| x != 0.0) {
            store.write(&code)?;
        }
        Ok(())
    }

    /// `Voice.held`: every word it keeps that its ear recognises, with its depth.
    fn held(&self, store: &mut dyn Store) -> Answer<Vec<(Vec<i64>, f64)>> {
        Ok(store.held()?.into_iter().filter_map(|(value, deep)| {
            let notes = self.speaker.notes(&value);
            (!notes.is_empty()).then_some((notes, deep))
        }).collect())
    }

    /// `said`: the call the brain's records of bound moments give for this moment, else none
    /// (a refusal of `say` among none).
    fn said(&self, brain: &mut dyn Parts, observation: &Observation) -> Answer<Vec<i64>> {
        if brain.bound()?.is_none() || self.layout.get("voice").is_none() {
            return Ok(Vec::new());
        }
        let row = self.layout.row(observation, Some("voice"));
        match brain.say(&row) {
            Ok((code, Some(from))) if from == 0 || from == 1 => Ok(self.speaker.notes(&code)),
            Ok(_) | Err(Fault::Refused(_)) => Ok(Vec::new()),
            Err(error) => Err(error),
        }
    }
}

// -- the mind's state as named arrays (`wild.core.state_of`) ---------------------------------

fn scalar_i64(s: &Named, name: &str) -> Result<i64, Error> {
    s.i64(name)
}

impl Mind {
    pub fn import(s: &Named) -> Result<Mind, Error> {
        let genes = s.f64s("genes")?;
        if genes.len() != 5 {
            return Err(Error::Shape("genes".into()));
        }
        let state = s.u64s("rng.state")?;
        let inc = s.u64s("rng.inc")?;
        if state.len() != 2 || inc.len() != 2 {
            return Err(Error::Shape("rng".into()));
        }
        let mut layout = Layout { inputs: scalar_i64(s, "inputs")? as usize, senses: Vec::new() };
        for name in &s.order {
            let Some(rest) = name.strip_prefix("senses.") else { continue };
            let span = s.i64s(name)?;
            if span.len() != 2 || span[0] < 0 || span[1] < span[0] || span[1] as usize > layout.inputs {
                return Err(Error::Shape(name.clone()));
            }
            let (a, b) = (span[0] as usize, span[1] as usize);
            match rest.split_once('.') {
                None => layout.senses.push((rest.to_string(), Span::Columns(a, b))),
                Some((sense, field)) => {
                    if let Some((_, Span::Fields(fields))) = layout.senses.iter_mut().find(|(n, _)| n == sense) {
                        fields.push((field.to_string(), a, b));
                    } else {
                        layout.senses.push((sense.to_string(), Span::Fields(vec![(field.to_string(), a, b)])));
                    }
                }
            }
        }
        let table = s.get("speaker.table")?;
        if table.shape.len() != 2 || table.shape[1] != voice::BANDS {
            return Err(Error::Shape("speaker.table".into()));
        }
        let attended = s.f64s("attended")?;
        let last_mode = s.i64("last.mode")?;
        if s.i64("actions")? < 1 {
            return Err(Error::Shape("actions".into()));
        }
        Ok(Mind {
            kind: s.i64("kind")?,
            uid: s.i64("uid")?,
            actions: s.i64("actions")?,
            call: s.i64("call")?,
            genes: Genes { recall: genes[0], want: genes[1], mimic: genes[2], urge: genes[3], invent: genes[4] },
            rng: Pcg64 {
                state: ((state[0] as u128) << 64) | state[1] as u128,
                inc: ((inc[0] as u128) << 64) | inc[1] as u128,
                has_uint32: s.i64("rng.has_uint32")? != 0,
                uinteger: s.i64("rng.uinteger")? as u32,
            },
            speaker: Speaker { table: s.f64s("speaker.table")? },
            layout,
            voice: s.bools("voice")?.first().copied().unwrap_or(false),
            attended: (!attended.is_empty()).then_some(attended),
            moments: s.i64("moments")?,
            lessons: s.i64("lessons")?,
            refusals: s.i64("refusals")?,
            watched: if s.has("watched") { s.i64("watched")? } else { 0 },

            owed: s.f64("owed")?,
            boredom: s.f64("boredom")?,
            need: s.f64("need")?,
            saying: s.i64s("saying")?,
            said_for: s.i64("said_for")?,
            said_from: s.i64("said_from")?,
            calls: s.i64("calls")?,
            last: (last_mode >= 0).then(|| -> Result<Last, Error> {
                Ok(Last { mode: last_mode, surprise: s.f64("last.surprise")?, boredom: s.f64("last.boredom")?,
                          thing: s.i64("last.thing")? })
            }).transpose()?,
        })
    }

    pub fn export(&self, out: &mut Named) {
        let g = &self.genes;
        out.put("kind", Array::scalar_i64(self.kind));
        out.put("uid", Array::scalar_i64(self.uid));
        out.put("actions", Array::scalar_i64(self.actions));
        out.put("call", Array::scalar_i64(self.call));
        out.put("genes", Array::from_f64(&[5], &[g.recall, g.want, g.mimic, g.urge, g.invent]));
        out.put("rng.state", Array::from_u64(&[2], &[(self.rng.state >> 64) as u64, self.rng.state as u64]));
        out.put("rng.inc", Array::from_u64(&[2], &[(self.rng.inc >> 64) as u64, self.rng.inc as u64]));
        out.put("rng.has_uint32", Array::scalar_i64(self.rng.has_uint32 as i64));
        out.put("rng.uinteger", Array::scalar_i64(self.rng.uinteger as i64));
        out.put("speaker.table", Array::from_f64(&[self.speaker.table.len() / voice::BANDS, voice::BANDS],
                                                 &self.speaker.table));
        out.put("inputs", Array::scalar_i64(self.layout.inputs as i64));
        for (name, span) in &self.layout.senses {
            match span {
                Span::Columns(a, b) => out.put(&format!("senses.{name}"), Array::from_i64(&[2], &[*a as i64, *b as i64])),
                Span::Fields(fields) => {
                    for (field, a, b) in fields {
                        out.put(&format!("senses.{name}.{field}"), Array::from_i64(&[2], &[*a as i64, *b as i64]));
                    }
                }
            }
        }
        out.put("voice", Array::from_bool(&[], &[self.voice]));
        let attended = self.attended.clone().unwrap_or_default();
        out.put("attended", Array::from_f64(&[attended.len()], &attended));
        out.put("moments", Array::scalar_i64(self.moments));
        out.put("lessons", Array::scalar_i64(self.lessons));
        out.put("refusals", Array::scalar_i64(self.refusals));
        out.put("watched", Array::scalar_i64(self.watched));

        out.put("owed", Array::scalar_f64(self.owed));
        out.put("boredom", Array::scalar_f64(self.boredom));
        out.put("need", Array::scalar_f64(self.need));
        out.put("saying", Array::from_i64(&[self.saying.len()], &self.saying));
        out.put("said_for", Array::scalar_i64(self.said_for));
        out.put("said_from", Array::scalar_i64(self.said_from));
        out.put("calls", Array::scalar_i64(self.calls));
        let last = self.last.clone().unwrap_or(Last { mode: -1, surprise: 0.0, boredom: 0.0, thing: -1 });
        out.put("last.mode", Array::scalar_i64(last.mode));
        out.put("last.surprise", Array::scalar_f64(last.surprise));
        out.put("last.boredom", Array::scalar_f64(last.boredom));
        out.put("last.thing", Array::scalar_i64(last.thing));
    }
}
