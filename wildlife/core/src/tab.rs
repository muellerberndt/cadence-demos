//! The page's engine in a browser tab (`web/engine-rs.js`, `web/world-rs.js`): a world held here
//! between its moments, the minds of its animals held by herds (the one here, or one in each
//! brain worker), every moment as `Sim.step` lives it (`wild/sim.py`): the animals due sense
//! (`World.due`, `World.sense`), their minds decide, `World.decide`, the brains' errors logged
//! (`log_errors`), the step, and the dead leave their herd. A newborn's mind is made beside the
//! loop (the page's Python, `wild/tab.py`, until the crate makes it) and adopted before its first
//! moment, so the moment loop runs without Python.
//!
//! A moment crosses in calls: `wild_tab_begin` senses the animals due and says which herd holds
//! each mind (`part`), and what a newborn whose mind nobody holds brings (its genes, kind and
//! parents, as `wild.sim.newcomer` gives them); `wild_tab_batch` gives the requests a herd
//! takes, `wild_tab_live` lets the herd here decide, `wild_tab_reply` takes another herd's
//! replies, and `wild_tab_finish` applies them and steps the world. What a page draws and charts
//! comes from here: the frame (`WorldHost.snapshot`), one animal's rays (`WorldHost.do_rays`),
//! and every 25 moments the census with the counts (`World.census`, `World.take_counts`).

use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

use cadence_core::np;
use cadence_core::state::{Array, Error, Named};
use serde_json::{json, Map, Value};

use crate::born::{birth_of, Lines, Unmade};
use crate::herd::{fallback, Animal, Herd};
use crate::mind::{Reply, MODES};
use crate::senses::Request;
use crate::world::consts::{ACTIONS, CHUNK, LEARNER, NOTES};
use crate::world::decide::{decide, Decisions};
use crate::world::genes::{self, COUNT};
use crate::world::log::zero_counts;
use crate::world::named::put_text;
use crate::world::sense::{batch, BANDS};
use crate::world::shared::{round_to, value};
use crate::world::step::step;
use crate::world::make::{self, Made};
use crate::world::World;

/// The moments between two rows of the page's charts (`WorldHost.every`).
pub const EVERY: i64 = 25;

/// The animals sensed at a moment's start, waiting for their replies.
struct Pending {
    slots: Vec<i64>,
    uids: Vec<i64>,
    requests: Vec<Request>,
}

/// A world in a tab and the minds it holds here.
pub struct Tab {
    pub world: World,
    /// The minds held in this worker (the part `here` of `place`).
    pub herd: Herd,
    /// The part (a herd) that holds each animal's mind, by uid.
    pub place: BTreeMap<i64, i64>,
    /// Each animal's mode at its last decision (`WorldHost.modes`), for the frame.
    pub modes: BTreeMap<i64, String>,
    pending: Option<Pending>,
    replies: HashMap<i64, Result<Reply, String>>,
    /// Errors told of an animal's mind, carried by its next reply (a newborn that could not
    /// inherit).
    told: HashMap<i64, String>,
    /// The lines' starting brains, for the minds of newborns made here (`crate::born`).
    pub lines: Lines,
    /// Parents' states given for this moment's newborns (`wild_tab_parent`), by uid.
    given: HashMap<i64, Named>,
    /// What a world's record holds beside its arrays, for a world made here: its rules as
    /// `Rules.to_dict`, its garden, a hand's edits.
    pub record: Option<Record>,
    /// Each scenario's keys and their defaults (``scenarios`` of the pack's defaults), for an
    /// edit that brings one in.
    pub keys: Map<String, Value>,
}

/// A world's record beside its arrays (`World.state`'s ``record``).
#[derive(Clone, Debug)]
pub struct Record {
    pub rules: Map<String, Value>,
    pub garden: Option<[f64; 3]>,
    pub edits: Value,
}

impl Tab {
    pub fn new(world: World) -> Tab {
        let herd = Herd::new(1, world.seed, ACTIONS.len() as i64);
        Tab { world, herd, place: BTreeMap::new(), modes: BTreeMap::new(), pending: None,
              replies: HashMap::new(), told: HashMap::new(), lines: Lines::default(),
              given: HashMap::new(), record: None, keys: Map::new() }
    }

    /// A world in place of the one held (an edit, a knob turned): the minds stay.
    pub fn replace(&mut self, world: World) {
        let counts = std::mem::take(&mut self.world.log.counts);
        self.world = world;
        self.world.log.counts = counts;
        self.pending = None;
        self.replies.clear();
    }

    /// The living slots whose decision falls due (`World.due()`), in slot order.
    pub fn due(&self) -> Vec<usize> {
        let (alive, next) = (self.world.b("alive"), self.world.i("next_decide"));
        (0..alive.len()).filter(|&s| alive[s] && next[s] <= self.world.tick).collect()
    }

    /// The moment's start: the animals due sense (``take``), as `Sim.begin` senses them. With
    /// ``wait`` a newborn whose mind nobody holds yet waits (it senses at the moment its mind is
    /// held); else it senses with the others, and its mind is made before the moment's replies
    /// are applied. Gives ``uid``, ``slot`` and ``part`` (-1 for a mind nobody holds) of the
    /// animals sensed, in the batch's order, and ``newcomer/...`` for each animal due whose mind
    /// nobody holds (``newcomer/index`` its place in the batch, -1 where it waits).
    pub fn begin(&mut self, wait: bool) -> Result<Named, Error> {
        self.pending = None;
        self.replies.clear();
        self.given.clear();
        let due = self.due();
        let uid = self.world.i("uid");
        let newcomers: Vec<usize> = due.iter().copied().filter(|&s| !self.place.contains_key(&uid[s])).collect();
        let set: Vec<i64> = due.iter().copied().filter(|&s| !wait || self.place.contains_key(&uid[s]))
            .map(|s| s as i64).collect();
        let mut out = Named::new();
        out.put("due", Array::scalar_i64(due.len() as i64));
        let index: Vec<i64> = newcomers.iter().map(|&s| set.iter().position(|&t| t == s as i64).map_or(-1, |i| i as i64)).collect();
        self.newcomers(&newcomers, &mut out, "newcomer/");
        out.put("newcomer/index", Array::from_i64(&[index.len()], &index));
        if set.is_empty() {
            for name in ["uid", "slot", "part"] {
                out.put(name, Array::from_i64(&[0], &[]));
            }
            return Ok(out);
        }
        let mut sensed = self.world.sense(Some(&set), true)?;  // the eyes kept until a birth (`World._eyes`)
        sensed.taught = self.world.talk_requests(&sensed.slots);  // `Sim.begin`'s scenario requests
        let mut requests = sensed.rows();
        if !crate::mind::TEACHES {  // the core holds no lesson: a young one watches and learns nothing of it
            for r in &mut requests {
                r.observed = -1;
                r.observed_weight = 0.0;
            }
        }
        let part: Vec<i64> = sensed.uids.iter().map(|u| self.place.get(u).copied().unwrap_or(-1)).collect();
        let n = sensed.uids.len();
        out.put("uid", Array::from_i64(&[n], &sensed.uids));
        out.put("slot", Array::from_i64(&[n], &sensed.slots));
        out.put("part", Array::from_i64(&[n], &part));
        self.pending = Some(Pending { slots: sensed.slots, uids: sensed.uids, requests });
        Ok(out)
    }

    /// What a request brings for each of ``slots`` (`wild.sim.newcomer`'s arrays): ``uid``,
    /// ``genome``, ``kind``, ``parent``, ``parent2``, ``family``, ``clone``, ``species``.
    pub fn newcomers(&self, slots: &[usize], out: &mut Named, prefix: &str) {
        let w = &self.world;
        let n = slots.len();
        let ints = |name: &str| -> Vec<i64> { slots.iter().map(|&s| w.i(name)[s]).collect() };
        out.put(&format!("{prefix}uid"), Array::from_i64(&[n], &ints("uid")));
        let genome: Vec<f64> = slots.iter().flat_map(|&s| w.f("genome")[s * COUNT..(s + 1) * COUNT].iter().copied()).collect();
        out.put(&format!("{prefix}genome"), Array::from_f64(&[n, COUNT], &genome));
        for (name, column) in [("kind", "mind"), ("parent", "parent"), ("parent2", "parent2"), ("family", "family"),
                               ("species", "species")] {
            out.put(&format!("{prefix}{name}"), Array::from_i64(&[n], &ints(column)));
        }
        let clone: Vec<bool> = slots.iter().map(|&s| w.b("cloned")[s]).collect();
        out.put(&format!("{prefix}clone"), Array::from_bool(&[n], &clone));
        // v2: the share its inherited synapses move by (`wild.sim.newcomer`)
        let mutation: Vec<f64> = slots.iter().map(|&s| if w.rules.brain_mutation {
            crate::world::shared::value(&w.f("genome")[s * COUNT..(s + 1) * COUNT], crate::world::genes::at::BRAIN_MUTATION)
        } else { 0.0 }).collect();
        out.put(&format!("{prefix}brain_mutation"), Array::from_f64(&[n], &mutation));
    }

    /// The requests of ``uids`` among the moment's, as a herd's batch (`wild.core.batch_of`).
    pub fn batch(&self, uids: &[i64]) -> Result<Named, Error> {
        let p = self.pending.as_ref().ok_or_else(|| Error::Missing("a moment begun".into()))?;
        let at: HashMap<i64, usize> = p.uids.iter().enumerate().map(|(i, &u)| (u, i)).collect();
        let chosen: Vec<Request> = uids.iter().map(|u| at.get(u).map(|&i| p.requests[i].clone())
            .ok_or_else(|| Error::Missing(format!("the animal {u} in this moment")))).collect::<Result<_, _>>()?;
        let mut out = Named::new();
        batch(&chosen, &mut out, "");
        Ok(out)
    }

    /// The minds held here live the moment of ``uids``; their replies are kept.
    pub fn live(&mut self, uids: &[i64]) -> Result<(), Error> {
        let p = self.pending.as_ref().ok_or_else(|| Error::Missing("a moment begun".into()))?;
        let at: HashMap<i64, usize> = p.uids.iter().enumerate().map(|(i, &u)| (u, i)).collect();
        let chosen: Vec<Request> = uids.iter().filter_map(|u| at.get(u).map(|&i| p.requests[i].clone())).collect();
        let replies = self.herd.decide(&chosen);
        for (r, reply) in chosen.iter().zip(replies) {
            self.replies.insert(r.uid, reply);
        }
        Ok(())
    }

    /// Another herd's replies (`herd::replies`' arrays), kept by uid.
    pub fn reply(&mut self, named: &Named) -> Result<(), Error> {
        let uids = named.i64s("uid")?;
        let (action, lessons, records, mode) = (named.i64s("action")?, named.i64s("lessons")?, named.i64s("records")?,
                                                named.i64s("mode")?);
        let (has_call, call, call_at) = (named.bools("has_call")?, named.i64s("call")?, named.i64s("call.at")?);
        let (error, text, text_at) = (named.bools("error")?, named.i64s("error.text")?, named.i64s("error.at")?);
        for (k, &uid) in uids.iter().enumerate() {
            let reply = if error[k] {
                let bytes: Vec<u8> = text[text_at[k] as usize..text_at[k + 1] as usize].iter().map(|&b| b as u8).collect();
                Err(String::from_utf8_lossy(&bytes).into_owned())
            } else {
                Ok(Reply {
                    action: action[k],
                    call: has_call[k].then(|| call[call_at[k] as usize..call_at[k + 1] as usize].to_vec()),
                    lessons: lessons[k],
                    records: records[k],
                    mode: mode[k],
                })
            };
            self.replies.insert(uid, reply);
        }
        Ok(())
    }

    /// An error told of an animal's mind: with ``failed`` its moment fails (`wild.core._fallback`:
    /// its mind could not be made), else its reply carries the error (a newborn that could not
    /// inherit keeps its line's starting brain).
    pub fn tell(&mut self, uid: i64, text: &str, failed: bool) {
        if failed {
            self.replies.insert(uid, Err(text.to_string()));
        } else {
            self.told.insert(uid, text.to_string());
        }
    }

    /// The moment's end, as `Sim.finish` (or `World.step` alone where nobody was due): the
    /// replies in the batch's order, `World.decide`, the brains' errors as events, the step.
    /// Gives ``tick``; ``dead`` with ``dead_part``; ``born/...`` (what each newborn brings, as
    /// `newcomers` gives it); the events (``events``, JSON) and, every `EVERY` moments, the
    /// chart's row (``row``, JSON: `World.census` with `take_counts`).
    pub fn finish(&mut self) -> Result<Named, Error> {
        let notes = NOTES as usize;
        if let Some(p) = self.pending.take() {
            let n = p.uids.len();
            let mut d = Decisions {
                slots: p.slots.clone(),
                actions: Vec::with_capacity(n),
                calls: Some(vec![-1; n * notes]),
                lessons: Some(vec![0.0; n]),
                records: Some(vec![0.0; n]),
            };
            let mut errors: Vec<(i64, String)> = Vec::new();
            for (i, &uid) in p.uids.iter().enumerate() {
                let reply = self.replies.remove(&uid).unwrap_or_else(|| Err(format!("no reply for the animal {uid}")));
                match reply {
                    Ok(r) => {
                        d.actions.push(r.action);
                        if let Some(call) = &r.call {
                            let calls = d.calls.as_mut().unwrap();
                            for (k, &note) in call.iter().take(notes).enumerate() {
                                calls[i * notes + k] = note;
                            }
                        }
                        d.lessons.as_mut().unwrap()[i] = r.lessons as f64;
                        d.records.as_mut().unwrap()[i] = r.records as f64;
                        self.modes.insert(uid, MODES.get(r.mode as usize).unwrap_or(&"").to_string());
                        if let Some(text) = self.told.remove(&uid) {
                            errors.push((uid, text));
                        }
                    }
                    Err(e) => {
                        d.actions.push(fallback(self.herd.seed, uid, self.herd.actions));
                        self.modes.insert(uid, "error".into());
                        errors.push((uid, e));
                    }
                }
            }
            decide(&mut self.world, &d)?;
            let tick = self.world.tick;
            for (uid, text) in errors {  // `log_errors`
                let text: String = text.chars().take(2000).collect();
                self.world.log.event(vec![("what", json!("brain_error")), ("uid", json!(uid)), ("error", json!(text)),
                                          ("tick", json!(tick))]);
            }
        }
        self.replies.clear();
        step(&mut self.world, &Named::new(), false)?;
        let events = self.world.log.take_events();
        let (mut dead, mut dead_part, mut born) = (Vec::new(), Vec::new(), Vec::new());
        for e in &events {
            match e.get("what").and_then(Value::as_str) {
                Some("death") => {
                    if let Some(uid) = e.get("uid").and_then(Value::as_i64) {
                        dead.push(uid);
                        dead_part.push(self.place.remove(&uid).unwrap_or(-1));
                        self.herd.animals.remove(&uid);
                        self.modes.remove(&uid);
                        self.told.remove(&uid);
                    }
                }
                Some("birth") => {
                    if let Some(slot) = e.get("slot").and_then(Value::as_u64) {
                        born.push(slot as usize);
                    }
                }
                _ => {}
            }
        }
        // a slot born into and emptied in one moment holds no newborn
        let alive = self.world.b("alive");
        born.retain(|&s| alive[s]);
        let mut out = Named::new();
        out.put("tick", Array::scalar_i64(self.world.tick));
        out.put("dead", Array::from_i64(&[dead.len()], &dead));
        out.put("dead_part", Array::from_i64(&[dead_part.len()], &dead_part));
        self.newcomers(&born, &mut out, "born/");
        put_text(&mut out, "events", &Value::Array(events).to_string());
        if self.world.tick % EVERY == 0 {
            let mut row = census(&self.world);
            row.as_object_mut().unwrap().insert("counts".into(), take_counts(&mut self.world));
            put_text(&mut out, "row", &row.to_string());
        }
        Ok(out)
    }

    /// A newborn's mind (`crate::born`) from its request (``input``: `Tab::newcomers`' arrays of
    /// one animal, and ``parent.<uid>.*`` a parent's state; else a parent's state given for this
    /// moment, `wild_tab_parent`; else a parent held here is read here). With ``here`` the herd here adopts it as the part ``part`` and
    /// nothing is given back; else its state is given back for the part's herd. An error while it
    /// inherits is told with its next reply.
    pub fn born(&mut self, input: &Named, here: bool, part: i64) -> Result<Option<Named>, Result<Unmade, Error>> {
        let b = birth_of(input, "").map_err(Err)?;
        let mut held: Vec<(i64, Named)> = Vec::new();
        for p in [b.parent, b.parent2] {
            if held.iter().any(|(q, _)| *q == p) {
                continue;
            }
            if input.holds(&format!("parent.{p}")) {
                held.push((p, input.under(&format!("parent.{p}"))));
            } else if let Some(given) = self.given.get(&p) {
                held.push((p, given.clone()));
            } else if let Some(a) = self.herd.animals.get(&p) {
                let mut named = Named::new();
                a.export(&mut named);
                held.push((p, named));
            }
        }
        let parents: HashMap<i64, &Named> = held.iter().map(|(p, n)| (*p, n)).collect();
        let (state, error) = self.lines.born(&b, &parents).map_err(Ok)?;
        if let Some(e) = error {
            self.told.insert(b.uid, e);
        }
        if !here {
            return Ok(Some(state));
        }
        let animal = Animal::import(&state).map_err(Err)?;
        self.herd.animals.insert(b.uid, animal);
        self.place.insert(b.uid, part);
        Ok(None)
    }

    /// What the page reads of a world when it opens (`wild.tab.opening`'s ``rules``, ``edits``
    /// and ``ground``), for a world made here.
    pub fn opening(&self) -> Result<Value, Error> {
        let r = self.record.as_ref().ok_or_else(|| Error::Missing("a world made here".into()))?;
        let w = &self.world;
        let shape = w.shape("grass");
        let grass: Vec<Vec<i64>> = (0..shape[0]).map(|i| (0..shape[1]).map(|j| w.b("grass")[i * shape[1] + j] as i64).collect()).collect();
        let rows = |names: [&str; 3]| -> Vec<[f64; 3]> {
            let cols: Vec<Vec<f64>> = names.iter().map(|n| match &w.columns[*n].data {
                crate::world::Data::F64(v) => v.clone(),
                crate::world::Data::I64(v) => v.iter().map(|&x| x as f64).collect(),
                crate::world::Data::Bool(v) => v.iter().map(|&x| x as i64 as f64).collect(),
            }).collect();
            (0..cols[0].len()).map(|k| [cols[0][k], cols[1][k], cols[2][k]]).collect()
        };
        let edits = r.edits.as_array().cloned().unwrap_or_default();
        let last: Vec<Value> = edits[edits.len().saturating_sub(50)..].to_vec();
        Ok(json!({
            "rules": Value::Object(r.rules.clone()), "edits": last,
            "ground": {"width": w.rules.width, "height": w.rules.height, "grass": grass,
                       "rocks": rows(["rock_x", "rock_y", "rock_r"]), "plants": rows(["plant_x", "plant_y", "plant_kind"]),
                       "plant_hues": w.rules.plant_hues, "garden": r.garden},
        }))
    }

    /// `World.state()["record"]` of the world held here (made here), as Python writes it.
    pub fn record_text(&self) -> Result<String, Error> {
        let r = self.record.as_ref().ok_or_else(|| Error::Missing("a world made here".into()))?;
        Ok(make::record(&self.world, &r.rules, r.garden, &r.edits))
    }

    /// What the panel of the animal ``uid`` reads beside its mind: its ``genome`` and its line's
    /// ``read.*`` (the line its starting brain came of, as `Lines::line` finds it).
    pub fn read_input(&self, uid: i64) -> Result<Named, Error> {
        let (alive, uids) = (self.world.b("alive"), self.world.i("uid"));
        let slot = (0..alive.len()).find(|&s| alive[s] && uids[s] == uid).ok_or_else(|| Error::Missing(format!("the animal {uid}")))?;
        let mut who = Named::new();
        self.newcomers(&[slot], &mut who, "");
        let b = birth_of(&who, "")?;
        let mut out = Named::new();
        out.put("genome", who.get("genome")?.clone());
        if let Some(line) = self.lines.line(&b) {
            for name in &line.order {
                if name.starts_with("read.") {
                    out.put(name, line.arrays[name].clone());
                }
            }
        }
        Ok(out)
    }

    /// A hand's edit (`World::edit`), kept among the record's edits; the world's events of it go
    /// with the next moment's. Gives ``{"edit": done, "edits": the latest 50}``.
    pub fn edit(&mut self, change: &Value) -> Result<Value, String> {
        let a = change.as_object().ok_or("an edit is an object")?;
        let what = a.get("what").and_then(Value::as_str).ok_or("an edit names what it does")?.to_string();
        let args: Map<String, Value> = a.iter().filter(|(k, _)| *k != "what").map(|(k, v)| (k.clone(), v.clone())).collect();
        let rules = self.record.as_ref().map(|r| r.rules.clone()).unwrap_or_default();
        let edited = self.world.edit(&what, &args, &self.keys, &rules)?;
        if what == "animal" || what == "clone" {
            self.world.eyes_kept = None;
        }
        let record = self.record.as_mut().ok_or("a world made here")?;
        for (k, v) in edited.rules {
            record.rules.insert(k, v);
        }
        if let Some(list) = record.edits.as_array_mut() {
            list.push(edited.done.clone());
        }
        let all = record.edits.as_array().cloned().unwrap_or_default();
        Ok(json!({"edit": edited.done, "edits": all[all.len().saturating_sub(50)..].to_vec()}))
    }

    /// `WorldHost.do_rays`: what one animal's eyes, ears and body hold at this moment (nothing
    /// taken), as JSON; ``{"rays": null}`` for an animal not alive.
    pub fn rays(&mut self, uid: i64) -> Result<Value, Error> {
        let (alive, uids) = (self.world.b("alive"), self.world.i("uid"));
        let Some(slot) = (0..alive.len()).find(|&s| alive[s] && uids[s] == uid) else {
            return Ok(json!({"rays": null}));
        };
        let s = self.world.sense(Some(&[slot as i64]), false)?;
        let rows = |v: &[f64], w: usize| -> Value { json!(v.chunks(w).map(|c| c.to_vec()).collect::<Vec<_>>()) };
        Ok(json!({"rays": rows(&s.rays, 3), "near": s.near, "colour": rows(&s.colour, 3),
                  "ears": rows(&s.ears, BANDS), "heard": s.heard, "body": s.body}))
    }
}

/// `World.census()`: the living, how many of each mind and species, the food, and each gene's
/// mean and deviation among the learners.
pub fn census(w: &World) -> Value {
    let slots = w.living();
    let tick = w.tick;
    let (mind, species) = (w.i("mind"), w.i("species"));
    let ripe: Vec<bool> = w.i("plant_ripe_at").iter().map(|&t| t <= tick).collect();
    let food: Vec<f64> = w.f("plant_energy").iter().zip(&ripe).filter(|(_, &r)| r).map(|(&e, _)| e).collect();
    let stored: Vec<f64> = w.f("item_energy").iter().zip(w.i("item_kind")).filter(|(_, &k)| k <= CHUNK).map(|(&e, _)| e).collect();
    let alive = w.b("alive");
    let carried = w.i("holding").iter().zip(alive).filter(|(&h, &a)| a && h >= 0).count();
    let mut out = Map::new();
    out.insert("tick".into(), json!(tick));
    out.insert("seconds".into(), json!(tick as f64 * w.rules.dt));
    out.insert("alive".into(), json!(slots.len()));
    out.insert("light".into(), json!(w.light(tick)));
    out.insert("by_mind".into(), json!((0..3).map(|k| slots.iter().filter(|&&s| mind[s] == k).count()).collect::<Vec<_>>()));
    out.insert("by_species".into(), json!((0..2).map(|k| slots.iter().filter(|&&s| species[s] == k).count()).collect::<Vec<_>>()));
    out.insert("ripe".into(), json!(ripe.iter().filter(|&&r| r).count()));
    out.insert("food".into(), json!(np::sum(&food)));
    out.insert("stored".into(), json!(np::sum(&stored)));
    out.insert("carried".into(), json!(carried));
    out.insert("winter".into(), json!(w.winter()));
    out.insert("plants".into(), json!(w.f("plant_x").len()));
    let learners: Vec<usize> = slots.iter().copied().filter(|&s| mind[s] == LEARNER).collect();
    let pool = if learners.is_empty() { slots } else { learners };
    if !pool.is_empty() {
        let genome = w.f("genome");
        let mut genes_out = Map::new();
        for (g, name) in genes::NAMES.iter().enumerate() {
            let v: Vec<f64> = pool.iter().map(|&s| value(&genome[s * COUNT..(s + 1) * COUNT], g)).collect();
            genes_out.insert(name.to_string(), json!([np::mean(&v), std(&v)]));
        }
        out.insert("genes".into(), Value::Object(genes_out));
        let generation: Vec<f64> = pool.iter().map(|&s| w.i("generation")[s] as f64).collect();
        out.insert("generation".into(), json!(np::mean(&generation)));
        out.insert("generation_max".into(), json!(pool.iter().map(|&s| w.i("generation")[s]).max().unwrap_or(0)));
        let mut families: Vec<i64> = pool.iter().map(|&s| w.i("family")[s]).collect();
        families.sort_unstable();
        families.dedup();
        out.insert("lineages".into(), json!(families.len()));
        let energy: Vec<f64> = pool.iter().map(|&s| w.f("energy")[s] / w.store(s)).collect();
        out.insert("energy".into(), json!(np::mean(&energy)));
    }
    Value::Object(out)
}

/// `np.std` of a run: the root of the mean squared distance from its mean.
fn std(v: &[f64]) -> f64 {
    let m = np::mean(v);
    let d: Vec<f64> = v.iter().map(|&x| (x - m) * (x - m)).collect();
    np::sqrt(np::sum(&d) / v.len() as f64)
}

/// `World.take_counts()`: what happened since the counts were last taken, as plain numbers; the
/// counts start again from zero.
pub fn take_counts(w: &mut World) -> Value {
    let kinds = w.rules.plant_hues.len();
    let c = std::mem::replace(&mut w.log.counts, zero_counts(kinds));
    let int = |k: &str| json!(c[k].as_f64().unwrap_or(0.0) as i64);
    let mut out = Map::new();
    out.insert("births".into(), int("births"));
    out.insert("deaths".into(), c["deaths"].clone());
    for k in ["litters", "mated", "budded", "reseeds", "attacks", "grabs", "drops", "pushes", "shoves"] {
        out.insert(k.into(), int(k));
    }
    out.insert("courtships_broken".into(), int("broken"));
    for k in ["kicks", "hits", "pits", "trapped", "falls", "sprouted", "nuts_tried", "nuts_opened", "gifts", "displays",
              "flung", "marks", "reads", "young_born", "young_grown", "young_died", "calls_near_kin",
              "calls_far_from_kin", "herd_bites", "felled"] {
        out.insert(k.into(), int(k));
    }
    let fed = c["fed_young"].as_array().cloned().unwrap_or_default();
    out.insert("fed_young".into(), json!({"own": fed.first(), "kin": fed.get(1), "other": fed.get(2)}));
    out.insert("courtships_refused".into(), int("refused"));
    out.insert("food_carried_m".into(), json!(round_to(c["food_carried_m"].as_f64().unwrap_or(0.0), 2)));
    for k in ["food_carried_far", "eaten_held", "eaten_from_ground", "eaten_stored_in_winter", "night_rest"] {
        out.insert(k.into(), int(k));
    }
    out.insert("night_rest_enclosed".into(), json!(round_to(c["night_rest_enclosed"].as_f64().unwrap_or(0.0), 3)));
    let ages: Vec<f64> = c["ages"].as_array().map(|a| a.iter().filter_map(Value::as_f64).collect()).unwrap_or_default();
    out.insert("mean_age_at_death".into(), if ages.is_empty() { Value::Null } else { json!(np::mean(&ages)) });
    let income: Vec<f64> = c["species_income"].as_array().map(|a| a.iter().filter_map(Value::as_f64).collect()).unwrap_or_default();
    out.insert("species_income".into(), json!(income.iter().map(|&x| (x * 1000.0).round_ties_even() / 1000.0).collect::<Vec<_>>()));
    for k in ["species_moments", "income", "spent", "moments", "calls", "poisoned", "bites", "actions"] {
        out.insert(k.into(), c[k].clone());
    }
    Value::Object(out)
}

// -- the calls (C): a tab's world by its handle ------------------------------------------------

static TABS: Mutex<Vec<Option<Tab>>> = Mutex::new(Vec::new());

fn with_tab<T>(handle: i64, f: impl FnOnce(&mut Tab) -> T) -> Option<T> {
    let mut held = TABS.lock().ok()?;
    if handle < 0 {
        return None;
    }
    held.get_mut(handle as usize).and_then(|t| t.as_mut()).map(f)
}

/// Hand `out`'s bytes to the caller, released with `core_release(address, length)`.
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

/// An answer handed over: named arrays (0), or the error's text as ``error`` (-3); -4 for no
/// such tab.
unsafe fn answer(got: Option<Result<Named, Error>>, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    match got {
        Some(Ok(named)) => {
            give(named.write(), out, out_len);
            0
        }
        Some(Err(e)) => {
            let mut named = Named::new();
            put_text(&mut named, "error", &format!("{e:?}"));
            give(named.write(), out, out_len);
            -3
        }
        None => -4,
    }
}

unsafe fn read(input: *const u8, len: usize) -> Result<Named, i32> {
    Named::read(std::slice::from_raw_parts(input, len)).map_err(|_| -2)
}

/// A tab's world from named arrays (as `World::read` takes them, `wild.core.world_named`): its
/// handle, or -2 (unreadable), -3 (not a world).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_new(input: *const u8, len: usize) -> i64 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code as i64,
    };
    let world = match World::read(&named, "") {
        Ok(w) => w,
        Err(_) => return -3,
    };
    let mut held = match TABS.lock() {
        Ok(h) => h,
        Err(_) => return -1,
    };
    let tab = Tab::new(world);
    if let Some(free) = held.iter().position(|t| t.is_none()) {
        held[free] = Some(tab);
        return free as i64;
    }
    held.push(Some(tab));
    held.len() as i64 - 1
}

/// Let a tab's world and the minds it holds go.
#[no_mangle]
pub extern "C" fn wild_tab_free(handle: i64) {
    if let Ok(mut held) = TABS.lock() {
        if let Some(slot) = held.get_mut(handle.max(0) as usize) {
            if handle >= 0 {
                *slot = None;
            }
        }
    }
}

/// A world in place of the tab's (an edit, a knob turned); its minds stay. 0, or a negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_set_world(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    let world = match World::read(&named, "") {
        Ok(w) => w,
        Err(_) => return -3,
    };
    with_tab(handle, |t| {
        t.replace(world);
        0
    }).unwrap_or(-4)
}

/// The tab's world as named arrays (`World::write`).
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_world(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    answer(with_tab(handle, |t| {
        let mut named = Named::new();
        t.world.write(&mut named, "");
        Ok(named)
    }), out, out_len)
}

/// Which plant kinds poison (`WorldHost.do_set`): float64 values, little-endian, `len` bytes.
///
/// # Safety
/// `values` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_poison(handle: i64, values: *const u8, len: usize) -> i32 {
    let v: Vec<f64> = std::slice::from_raw_parts(values, len).chunks_exact(8)
        .map(|b| f64::from_le_bytes(b.try_into().unwrap())).collect();
    with_tab(handle, |t| {
        t.world.set_f("poison", v);
        0
    }).unwrap_or(-4)
}

/// An animal's mind into the herd here, from its whole state (`wild_herd_adopt`'s), in place of
/// one of its uid; it is held by the part `part`. 0, or a negative code.
///
/// # Safety
/// `state` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_adopt(handle: i64, part: i64, state: *const u8, len: usize) -> i32 {
    let named = match read(state, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    let animal = match Animal::import(&named) {
        Ok(x) => x,
        Err(_) => return -3,
    };
    with_tab(handle, |t| {
        t.place.insert(animal.mind.uid, part);
        t.herd.animals.insert(animal.mind.uid, animal);
        0
    }).unwrap_or(-4)
}

/// An animal's mind held by the part `part` (another worker's herd), or by none (`part` -1).
#[no_mangle]
pub extern "C" fn wild_tab_place(handle: i64, uid: i64, part: i64) -> i32 {
    with_tab(handle, |t| {
        if part < 0 {
            t.place.remove(&uid);
            t.herd.animals.remove(&uid);
        } else {
            t.place.insert(uid, part);
        }
        0
    }).unwrap_or(-4)
}

/// A mind of the herd here, as `wild_tab_adopt` takes it. 0, -5 for a mind not held here.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_export(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let got = with_tab(handle, |t| t.herd.animals.get(&uid).map(|a| {
        let mut named = Named::new();
        a.export(&mut named);
        named
    }));
    match got {
        Some(Some(named)) => {
            give(named.write(), out, out_len);
            0
        }
        Some(None) => -5,
        None => -4,
    }
}

/// A moment's start (`Tab::begin`); ``wait`` 1 lets a newborn without a mind wait.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_begin(handle: i64, wait: i32, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    answer(with_tab(handle, |t| t.begin(wait != 0)), out, out_len)
}

/// int64 values from their little-endian bytes.
unsafe fn int64s(at: *const u8, len: usize) -> Vec<i64> {
    std::slice::from_raw_parts(at, len).chunks_exact(8).map(|b| i64::from_le_bytes(b.try_into().unwrap())).collect()
}

/// The requests of some animals of the moment (their uids, int64 little-endian, `len` bytes), as
/// a herd's batch.
///
/// # Safety
/// `uids` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_batch(handle: i64, uids: *const u8, len: usize, out: *mut *mut u8,
                                        out_len: *mut usize) -> i32 {
    let uids = int64s(uids, len);
    answer(with_tab(handle, |t| t.batch(&uids)), out, out_len)
}

/// The minds held here live the moment of some animals (their uids, int64 little-endian, `len`
/// bytes). 0, or a negative code.
///
/// # Safety
/// `uids` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_live(handle: i64, uids: *const u8, len: usize) -> i32 {
    let uids = int64s(uids, len);
    match with_tab(handle, |t| t.live(&uids)) {
        Some(Ok(())) => 0,
        Some(Err(_)) => -3,
        None => -4,
    }
}

/// Another herd's replies (`wild_herd_decide`'s bytes). 0, or a negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_reply(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    match with_tab(handle, |t| t.reply(&named)) {
        Some(Ok(())) => 0,
        Some(Err(_)) => -3,
        None => -4,
    }
}

/// An error told of an animal's mind (`Tab::tell`), its text UTF-8.
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_tell(handle: i64, uid: i64, text: *const u8, len: usize, failed: i32) -> i32 {
    let text = String::from_utf8_lossy(std::slice::from_raw_parts(text, len)).into_owned();
    with_tab(handle, |t| {
        t.tell(uid, &text, failed != 0);
        0
    }).unwrap_or(-4)
}

/// A moment's end (`Tab::finish`).
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_finish(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    answer(with_tab(handle, |t| t.finish()), out, out_len)
}

/// Text handed over as its UTF-8 bytes: 0, -3 (the error's text), -4 (no such tab).
unsafe fn give_text(got: Option<Result<Value, Error>>, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    match got {
        Some(Ok(v)) => {
            give(v.to_string().into_bytes(), out, out_len);
            0
        }
        Some(Err(e)) => {
            give(format!("{e:?}").into_bytes(), out, out_len);
            -3
        }
        None => -4,
    }
}

/// The page's frame (`WorldHost.snapshot` with each mind's mode), JSON as UTF-8.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_frame(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| t.world.frame(&t.modes)), out, out_len)
}

/// One animal's rays (`Tab::rays`), JSON as UTF-8.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_rays(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| t.rays(uid)), out, out_len)
}

/// The census of this moment with the counts taken (`World.census`, `take_counts`), JSON.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_census(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| {
        let mut row = census(&t.world);
        row.as_object_mut().unwrap().insert("counts".into(), take_counts(&mut t.world));
        Ok(row)
    }), out, out_len)
}

/// The counts a world starts from (`World.counts` as JSON text: a new world's counts its
/// founders' births). 0, or a negative code.
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_counts(handle: i64, text: *const u8, len: usize) -> i32 {
    let counts: Value = match serde_json::from_slice(std::slice::from_raw_parts(text, len)) {
        Ok(v) => v,
        Err(_) => return -2,
    };
    with_tab(handle, |t| {
        t.world.log.counts = counts;
        0
    }).unwrap_or(-4)
}

/// The lines' starting brains and the world's side of a birth (`Lines::read`: ``line.<k>.*``,
/// ``voice``, ``inheritance``, ``by_species``), for newborns made here. 0, or a negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_lines(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    with_tab(handle, |t| match Lines::read(&named, t.world.seed) {
        Ok(lines) => {
            t.lines = lines;
            0
        }
        Err(_) => -3,
    }).unwrap_or(-4)
}

/// The tab's lines and the world's side of a birth, as `wild_world_lines` takes them
/// (``line.<k>.*``, ``voice``, ``inheritance``, ``by_species``, ``seed``): for the brain workers
/// to make the newborns they hold. 0, or a negative code.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_lines_out(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = with_tab(handle, |t| {
        let l = &t.lines;
        let mut n = Named::new();
        for (k, line) in l.lines.iter().enumerate() {
            for name in &line.order {
                if let Ok(a) = line.get(name) {
                    n.put(&format!("line.{k}.{name}"), a.clone());
                }
            }
        }
        n.put("voice", Array::from_bool(&[], &[l.voice]));
        n.put("inheritance", Array::from_bool(&[], &[l.inheritance]));
        n.put("by_species", Array::from_bool(&[], &[l.by_species]));
        n.put("seed", Array::scalar_i64(l.seed));
        n
    });
    match named {
        Some(n) => {
            give(n.write(), out, out_len);
            0
        }
        None => -4,
    }
}

/// One line's starting brain (its state as `Lines::read` takes a ``line.<k>.*``, unprefixed), as
/// the line `k` (a line past the last held is added); with ``voice`` the minds keep words. Whether
/// young inherit and whether each species has its own line are the world's rules. 0, or a
/// negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_line(handle: i64, k: i64, voice: i32, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    with_tab(handle, |t| {
        let k = k.max(0) as usize;
        let lines = &mut t.lines;
        if k < lines.lines.len() {
            lines.lines[k] = named;
        } else {
            lines.lines.push(named);
        }
        lines.voice = voice != 0;
        lines.seed = t.world.seed;
        lines.inheritance = t.world.rules.inheritance;
        lines.by_species = t.world.rules.hunters > 0;
        0
    }).unwrap_or(-4)
}

/// A parent's whole state for this moment's newborns (until the next moment begins), as the
/// moments before a newborn left it. 0, or a negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_parent(handle: i64, uid: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    with_tab(handle, |t| {
        t.given.insert(uid, named);
        0
    }).unwrap_or(-4)
}

/// A newborn's mind made here (`Tab::born`): 0, and with ``here`` 0 its state for the part's
/// herd; -6 for a mind the crate does not make (a clone, a world without a starting brain: the
/// caller makes it in Python), -3 for an error.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_born(handle: i64, here: i32, part: i64, input: *const u8, len: usize,
                                       out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    match with_tab(handle, |t| t.born(&named, here != 0, part)) {
        Some(Ok(Some(state))) => {
            give(state.write(), out, out_len);
            0
        }
        Some(Ok(None)) => {
            give(Vec::new(), out, out_len);
            0
        }
        Some(Err(Ok(unmade))) => {
            give(format!("{unmade:?}").into_bytes(), out, out_len);
            -6
        }
        Some(Err(Err(e))) => {
            give(format!("{e:?}").into_bytes(), out, out_len);
            -3
        }
        None => -4,
    }
}

/// A birth on named arrays, for the gates (`born::call_born`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_born(input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    answer(Some(crate::born::call_born(&named)), out, out_len)
}

/// What a living animal brings as a newborn (`Tab::newcomers`' arrays: its genes, kind, parents,
/// family, species), for the page's Python to make its mind beside its state; none for a uid not
/// alive.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_who(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    answer(with_tab(handle, |t| {
        let (alive, uids) = (t.world.b("alive"), t.world.i("uid"));
        let slots: Vec<usize> = (0..alive.len()).filter(|&s| alive[s] && uids[s] == uid).take(1).collect();
        let mut out = Named::new();
        t.newcomers(&slots, &mut out, "");
        Ok(out)
    }), out, out_len)
}

/// A world of species slots made in the crate, for its gate (`world::make::call_species`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_species(input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    answer(Some(crate::world::make::call_species(&named)), out, out_len)
}

/// The tab's world started from species slots (`world::slots::place`, the slots as
/// `world::slots::read` reads them). The tab was made from the slots' rules
/// (`wild.slots.slot_rules`); each file animal's mind is then adopted under the uid its founder
/// slot holds (the files' animals take the first founder slots, in slot order: the k-th of them
/// uid k). 0, or a negative code (-2 unreadable, -4 no such tab).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_species(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    let Ok(slots) = crate::world::slots::read(&named) else { return -2 };
    with_tab(handle, |t| {
        crate::world::slots::place(&mut t.world, &slots);
        0
    }).unwrap_or(-4)
}

/// Lineage ``k`` of the tab's world named anew (``text``: UTF-8, its first 24 characters). 0, or a
/// negative code (-2 unreadable, -3 no such lineage, -4 no such tab).
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_rename(handle: i64, k: i64, text: *const u8, len: usize) -> i32 {
    let Ok(name) = std::str::from_utf8(std::slice::from_raw_parts(text, len)) else { return -2 };
    with_tab(handle, |t| if crate::world::slots::rename(&mut t.world, k.max(0) as usize, name) { 0 } else { -3 })
        .unwrap_or(-4)
}

/// A species name a seed suggests (`wild.species.suggest_name`): two or three of the voice's
/// syllables, the first letter capital; UTF-8 text.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_name(seed: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    match crate::world::slots::suggest_name(seed) {
        Ok(text) => {
            give(text.into_bytes(), out, out_len);
            0
        }
        Err(_) => -2,
    }
}

/// An arena's world made in the crate, for its gate (`world::make::call_arena`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_arena(input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    answer(Some(crate::world::make::call_arena(&named)), out, out_len)
}

/// The tab's world made an arena: the species (named arrays, as `scenarios::arena::samples`
/// reads them) put in the founders' slots, each in its corner (`scenarios::arena::place`). The tab
/// was made from the arena's rules (`wild.arena.arena_rules`); each mind is then adopted under
/// its new uid (the k-th placed animal's uid is k). 0, or a negative code (-2 unreadable, -3 not
/// an arena, -4 no such tab).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_arena(handle: i64, input: *const u8, len: usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    let Ok((samples, counts)) = crate::world::scenarios::arena::samples(&named) else { return -2 };
    with_tab(handle, |t| {
        let Some(cfg) = t.world.rules.scenarios.iter().find(|s| s.name == "arena").cloned() else { return -3 };
        crate::world::scenarios::arena::place(&mut t.world, &cfg, &samples, &counts);
        0
    }).unwrap_or(-4)
}

/// A world made in the crate, for the gates (`world::make::call_make`).
///
/// # Safety
/// The pointers are the caller's buffers of the given lengths.
#[no_mangle]
pub unsafe extern "C" fn wild_world_make(input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    answer(Some(crate::world::make::call_make(&named)), out, out_len)
}

/// A world made here (`world::make`) from ``rules`` (JSON text: the rules the page gives),
/// ``defaults`` (JSON text: the Python's), ``seed`` and, where given, ``minds`` (each founder's
/// kind): a tab's handle, or a negative code (-2 unreadable, -3 the rules refused).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_make(input: *const u8, len: usize) -> i64 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code as i64,
    };
    let made = (|| -> Result<Made, Error> {
        let text = |n: &str| crate::world::named::text(&named, n);
        let given: Value = serde_json::from_str(&text("rules")?).map_err(|_| Error::Name)?;
        let defaults: Value = serde_json::from_str(&text("defaults")?).map_err(|_| Error::Name)?;
        let minds = if named.has("minds") { Some(named.i64s("minds")?) } else { None };
        make::make(given.as_object().ok_or(Error::Name)?, &defaults, named.i64("seed")?, minds.as_deref())
    })();
    let Ok(made) = made else { return -3 };
    let mut held = match TABS.lock() {
        Ok(h) => h,
        Err(_) => return -1,
    };
    let mut tab = Tab::new(made.world);
    tab.record = Some(Record { rules: made.rules, garden: made.garden, edits: json!([]) });
    if let Some(free) = held.iter().position(|t| t.is_none()) {
        held[free] = Some(tab);
        return free as i64;
    }
    held.push(Some(tab));
    held.len() as i64 - 1
}

/// What the page reads of a world made here when it opens (`Tab::opening`), JSON.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_opening(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| t.opening()), out, out_len)
}

/// The record of a world made here (`Tab::record_text`), its JSON text.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_record(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    match with_tab(handle, |t| t.record_text()) {
        Some(Ok(text)) => {
            give(text.into_bytes(), out, out_len);
            0
        }
        Some(Err(e)) => {
            give(format!("{e:?}").into_bytes(), out, out_len);
            -3
        }
        None => -4,
    }
}

/// A hand's edits of a world made here (JSON text: `World.edits`, all of them), for its record.
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_edits(handle: i64, text: *const u8, len: usize) -> i32 {
    let edits: Value = match serde_json::from_slice(std::slice::from_raw_parts(text, len)) {
        Ok(v) => v,
        Err(_) => return -2,
    };
    with_tab(handle, |t| match t.record.as_mut() {
        Some(r) => {
            r.edits = edits;
            0
        }
        None => -5,
    }).unwrap_or(-4)
}

/// What a herd reads one animal's panel with (`wild_herd_read`'s ``input``): its ``genome`` and
/// its line's ``read.*``; none for a uid not alive.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_read_input(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    answer(with_tab(handle, |t| t.read_input(uid)), out, out_len)
}

/// One animal's readings for the panel (`read::read`), for a mind held here, JSON; ``null``
/// for one not held here.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_read(handle: i64, uid: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| {
        let input = t.read_input(uid)?;
        let genome = input.f64s("genome").unwrap_or_default();
        Ok(t.herd.animals.get(&uid).map_or(Value::Null, |a| crate::read::read(a, &genome, &input)))
    }), out, out_len)
}

/// A hand's edit of the world here (`Tab::edit`): ``change`` its JSON (``what`` and its
/// arguments); gives JSON (``edit``, ``edits``), or the error's text (-3).
///
/// # Safety
/// `change` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_edit(handle: i64, change: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let change: Value = match serde_json::from_slice(std::slice::from_raw_parts(change, len)) {
        Ok(v) => v,
        Err(_) => return -2,
    };
    match with_tab(handle, |t| t.edit(&change)) {
        Some(Ok(v)) => {
            give(v.to_string().into_bytes(), out, out_len);
            0
        }
        Some(Err(e)) => {
            give(e.into_bytes(), out, out_len);
            -3
        }
        None => -4,
    }
}

/// A world's record (JSON text, `World.state()["record"]`: its rules, its garden, a hand's edits)
/// for a world the page's Python opened, so the crate edits it and writes its record. 0, or a
/// negative code.
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_set_record(handle: i64, text: *const u8, len: usize) -> i32 {
    let v: Value = match serde_json::from_slice(std::slice::from_raw_parts(text, len)) {
        Ok(v) => v,
        Err(_) => return -2,
    };
    let Some(rules) = v.get("rules").and_then(Value::as_object).cloned() else { return -3 };
    let garden = v.get("garden").and_then(Value::as_array).and_then(|g| {
        let g: Vec<f64> = g.iter().filter_map(Value::as_f64).collect();
        (g.len() == 3).then(|| [g[0], g[1], g[2]])
    });
    let edits = v.get("edits").cloned().unwrap_or_else(|| json!([]));
    with_tab(handle, |t| {
        t.record = Some(Record { rules, garden, edits });
        0
    }).unwrap_or(-4)
}

/// Each scenario's keys and their defaults (JSON text: the pack's defaults, whose ``scenarios``
/// are taken), for an edit that brings a scenario in. 0, or a negative code.
///
/// # Safety
/// `text` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_defaults(handle: i64, text: *const u8, len: usize) -> i32 {
    let v: Value = match serde_json::from_slice(std::slice::from_raw_parts(text, len)) {
        Ok(v) => v,
        Err(_) => return -2,
    };
    with_tab(handle, |t| {
        t.keys = v.get("scenarios").and_then(Value::as_object).cloned().unwrap_or_default();
        0
    }).unwrap_or(-4)
}

/// The digits of a whole number after ``key`` in JSON text (a 128-bit generator's state, which
/// serde reads only as a float).
fn big_after(text: &str, key: &str) -> Option<u128> {
    let at = text.find(key)? + key.len();
    let digits: String = text[at..].chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
    digits.parse().ok()
}

/// The arrays of `World.state` a world of this version holds (`World.ARRAYS`).
const ARRAYS: [&str; 92] = ["grass", "rock_x", "rock_y", "rock_r", "plant_x", "plant_y", "plant_kind", "plant_energy",
    "plant_ripe_at", "poison", "alive", "uid", "parent", "family", "generation", "mind", "genome", "x", "y", "heading",
    "speed", "energy", "born", "dies", "last_birth", "hurt", "bump", "fed", "life", "joy", "mate", "mate_until", "urge",
    "parent2", "sick_until", "action", "decided_at", "next_decide", "hold", "records", "sound_slot", "sound_x", "sound_y",
    "calling", "call_at", "echo", "echo_until", "eaten", "meat_x", "meat_y", "meat_energy", "meat_until", "founder_genomes",
    "founder_minds", "item_kind", "item_x", "item_y", "item_energy", "item_hue", "item_by", "holding", "item_ox", "item_oy",
    "item_vx", "item_vy", "item_at", "item_by_kick", "nut_first", "nut_at", "pit_x", "pit_y", "pit_full", "held_until",
    "impress", "impress_by", "plateau_x", "plateau_y", "plateau_r", "cloned", "cave_x", "cave_y", "cave_door", "said",
    "marked_at", "sign_x", "sign_y", "sign_word", "sign_by", "sign_at", "sign_until", "species", "founder_species"];

/// A world from a population file (`World.from_state`): ``state/<name>`` each array of its
/// ``world.npz``, ``record`` its record (JSON text) and ``defaults`` the Python's (JSON text). A
/// file of an older layout (an array missing, the genes named otherwise) is refused (-6): the
/// page's Python opens it.
fn from_state(named: &Named) -> Result<Tab, Option<Error>> {
    let text = |n: &str| crate::world::named::text(named, n).map_err(Some);
    let record_text = text("record")?;
    let record: Value = serde_json::from_str(&record_text).map_err(|_| Some(Error::Name))?;
    let defaults: Value = serde_json::from_str(&text("defaults")?).map_err(|_| Some(Error::Name))?;
    let names: Vec<&str> = record.get("genes").and_then(Value::as_array).map(|g| g.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    if names != crate::world::genes::NAMES.to_vec() || ARRAYS.iter().any(|a| !named.has(&format!("state/{a}"))) {
        return Err(None);
    }
    let base = defaults.get("rules").and_then(Value::as_object).ok_or(Some(Error::Missing("the default rules".into())))?;
    let keys = defaults.get("scenarios").and_then(Value::as_object).cloned().unwrap_or_default();
    let given = record.get("rules").and_then(Value::as_object).cloned().unwrap_or_default();
    // `Rules(**{known rules of the record})`, the others at their defaults, in the rules' order
    let rules: Map<String, Value> = base.iter().map(|(k, d)| (k.clone(), given.get(k).cloned().unwrap_or_else(|| d.clone()))).collect();
    let mut input = make::rules_named(&rules, &keys).map_err(Some)?;
    for name in &named.order {
        if name.starts_with("state/") {
            input.put(name, named.get(name).map_err(Some)?.clone());
        }
    }
    let pair = |v: u128| Array::from_u64(&[2], &[(v >> 64) as u64, v as u64]);
    let state = big_after(&record_text, "\"state\": {\"state\":").ok_or(Some(Error::Name))?;
    let inc = big_after(&record_text, "\"inc\":").ok_or(Some(Error::Name))?;
    input.put("rng/state", pair(state));
    input.put("rng/inc", pair(inc));
    let rng = record.get("rng").cloned().unwrap_or(Value::Null);
    input.put("rng/has_uint32", Array::scalar_i64(rng.get("has_uint32").and_then(Value::as_i64).unwrap_or(0)));
    input.put("rng/uinteger", Array::scalar_i64(rng.get("uinteger").and_then(Value::as_i64).unwrap_or(0)));
    for name in ["seed", "tick", "next_uid", "lush_until", "dry_until", "season_shift"] {
        input.put(name, Array::scalar_i64(record.get(name).and_then(Value::as_i64).unwrap_or(0)));
    }
    let world = World::read(&input, "").map_err(Some)?;
    let mut tab = Tab::new(world);
    let garden = record.get("garden").and_then(Value::as_array).and_then(|g| {
        let g: Vec<f64> = g.iter().filter_map(Value::as_f64).collect();
        (g.len() == 3).then(|| [g[0], g[1], g[2]])
    });
    tab.record = Some(Record { rules, garden, edits: record.get("edits").cloned().unwrap_or_else(|| json!([])) });
    tab.keys = keys;
    Ok(tab)
}

/// A world from a population file (`from_state`): a tab's handle, -6 for a file of an older
/// layout (the page's Python opens it), or another negative code.
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_from_state(input: *const u8, len: usize) -> i64 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code as i64,
    };
    let tab = match from_state(&named) {
        Ok(t) => t,
        Err(None) => return -6,
        Err(Some(_)) => return -3,
    };
    let mut held = match TABS.lock() {
        Ok(h) => h,
        Err(_) => return -1,
    };
    if let Some(free) = held.iter().position(|t| t.is_none()) {
        held[free] = Some(tab);
        return free as i64;
    }
    held.push(Some(tab));
    held.len() as i64 - 1
}

/// What a population file's manifest says of the tab's world (`write_population`): ``tick``,
/// ``seed``, ``living``, ``summary`` (`wild.sim.summary`) and ``rules`` (the rules as
/// `json.dumps(rules.to_dict(), sort_keys=True)`, for its ``config_hash``), JSON.
///
/// # Safety
/// `out` and `out_len` receive the caller's bytes, released with `core_release`.
#[no_mangle]
pub unsafe extern "C" fn wild_tab_manifest(handle: i64, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    give_text(with_tab(handle, |t| {
        let r = t.record.as_ref().ok_or_else(|| Error::Missing("a world's record".into()))?;
        let w = &t.world;
        let alive = w.living();
        let uids: Vec<i64> = alive.iter().map(|&s| w.i("uid")[s]).collect();
        let mind = w.i("mind");
        let mut summary = Map::new();
        summary.insert("alive".into(), json!(alive.len()));
        summary.insert("seconds".into(), json!(w.tick as f64 * w.rules.dt));
        summary.insert("by_mind".into(), json!((0..3).map(|k| alive.iter().filter(|&&s| mind[s] == k).count()).collect::<Vec<_>>()));
        if !alive.is_empty() {
            let gen: Vec<f64> = alive.iter().map(|&s| w.i("generation")[s] as f64).collect();
            summary.insert("generation".into(), json!({"mean": cadence_core::np::mean(&gen),
                "max": alive.iter().map(|&s| w.i("generation")[s]).max().unwrap_or(0)}));
            let mut families: Vec<i64> = alive.iter().map(|&s| w.i("family")[s]).collect();
            families.sort_unstable();
            families.dedup();
            summary.insert("lineages".into(), json!(families.len()));
            let genome = w.f("genome");
            let count = crate::world::genes::COUNT;
            let genes: Map<String, Value> = crate::world::genes::NAMES.iter().enumerate().map(|(g, name)| {
                let v: Vec<f64> = alive.iter().map(|&s| crate::world::shared::value(&genome[s * count..(s + 1) * count], g)).collect();
                (name.to_string(), json!(crate::world::shared::round_to(cadence_core::np::mean(&v), 4)))
            }).collect();
            summary.insert("genes".into(), Value::Object(genes));
        }
        Ok(json!({"tick": w.tick, "seed": w.seed, "living": uids, "summary": summary,
                  "rules": crate::world::pyjson::dumps_sorted(&Value::Object(r.rules.clone()))}))
    }), out, out_len)
}

/// A word said aloud (`world::say`, `wild.voice.say`): ``notes`` (syllable indices), the voice's
/// ``pitch``, ``scale``, ``speed`` and ``accent``, and ``seed``; gives its samples as 16-bit
/// little-endian integers at `say::RATE` (the page's `playWord` takes them so).
///
/// # Safety
/// `input` is the caller's buffer of `len` bytes; `out` and `out_len` receive the caller's bytes.
#[no_mangle]
pub unsafe extern "C" fn wild_say(input: *const u8, len: usize, out: *mut *mut u8, out_len: *mut usize) -> i32 {
    let named = match read(input, len) {
        Ok(x) => x,
        Err(code) => return code,
    };
    let f = |n: &str, d: f64| named.f64(n).unwrap_or(d);
    let voice = crate::world::ear::Voice { pitch: f("pitch", 220.0), scale: f("scale", 1.0), speed: f("speed", 5.0),
                                           accent: f("accent", 0.5), loud: 0.6 };
    let notes = named.i64s("notes").unwrap_or_default();
    let samples = crate::world::say::say(&notes, &voice, named.i64("seed").unwrap_or(0));
    let bytes: Vec<u8> = samples.iter().flat_map(|&v| (((v.clamp(-1.0, 1.0)) * 32767.0) as i16).to_le_bytes()).collect();
    give(bytes, out, out_len);
    0
}

/// Whether the tab's minds take watching's lessons (`crate::mind::TEACHES`): 1 or 0.
#[no_mangle]
pub extern "C" fn wild_teaches() -> i32 {
    crate::mind::TEACHES as i32
}

/// The tick of the tab's world.
#[no_mangle]
pub extern "C" fn wild_tab_tick(handle: i64) -> i64 {
    with_tab(handle, |t| t.world.tick).unwrap_or(-4)
}
