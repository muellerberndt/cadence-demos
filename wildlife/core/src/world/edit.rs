//! A hand's edit of a world (`World.edit`): it changes the world an animal lives in and never how
//! a brain decides. Each gives what it did (``done``, as the Python's dict: its keys in their order,
//! a number as the Python's type), which the world's record keeps among its edits; a call the hand
//! sounds is an event. An edit that brings a scenario into the world (a hazard, a hunter) or a
//! year (the season) changes its rules, and the record's with them (`Edited::rules`).

use std::f64::consts::PI;

use cadence_core::np;
use serde_json::{json, Map, Value};

use super::consts::{BANDS, BERRY, HEARD, ITEMS, ITEM_RADIUS, LEARNER, NOTES, PEBBLE, STONE, SYLLABLES};
use super::ear::{ear, spell, Voice};
use super::genes::{at, COUNT};
use super::rules::Scenario;
use super::{Column, Data, World};

/// `wild.world.HAND`'s tools, in its order.
pub const HAND_NAMES: [&str; 15] = ["move", "food", "hazard", "wall", "call", "stones", "seed", "hunter", "animal", "remove",
                                    "clone", "rain", "drought", "quake", "season"];

/// What an edit did, and the rules it changed (the record's ``rules`` to set: a scenario added,
/// the year), where it changed any.
pub struct Edited {
    pub done: Value,
    pub rules: Vec<(String, Value)>,
}

fn arg_f(a: &Map<String, Value>, k: &str, default: f64) -> f64 {
    a.get(k).filter(|v| !v.is_null()).and_then(Value::as_f64).unwrap_or(default)
}

fn arg_i(a: &Map<String, Value>, k: &str, default: i64) -> i64 {
    a.get(k).filter(|v| !v.is_null()).and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64))).unwrap_or(default)
}

fn need_i(a: &Map<String, Value>, k: &str) -> Result<i64, String> {
    a.get(k).filter(|v| !v.is_null()).and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)))
        .ok_or_else(|| format!("KeyError: '{k}'"))
}

impl World {
    fn slot_of(&self, uid: i64) -> Option<usize> {
        let (alive, uids) = (self.b("alive"), self.i("uid"));
        (0..alive.len()).find(|&s| alive[s] && uids[s] == uid)
    }

    /// A scenario brought into a world by a hand (`World.edit`'s ``hazard``, ``hunter``): its rules
    /// with ``given`` over the scenario's ``keys``, and its state's arrays, empty, at the end.
    fn bring(&mut self, name: &str, given: &Map<String, Value>, keys: &Map<String, Value>, arrays: &[(&str, Vec<usize>, Data)]) {
        let mut cfg = std::collections::BTreeMap::new();
        let mut lists = std::collections::BTreeMap::new();
        for (key, default) in keys {
            let v = given.get(key).unwrap_or(default);
            match v {
                Value::Array(list) => {
                    lists.insert(key.clone(), list.iter().filter_map(Value::as_f64).collect());
                }
                Value::Bool(b) => {
                    cfg.insert(key.clone(), *b as i64 as f64);
                }
                _ => {
                    cfg.insert(key.clone(), v.as_f64().unwrap_or(f64::NAN));
                }
            }
        }
        self.rules.scenarios.push(Scenario { name: name.into(), cfg, lists });
        for (key, shape, data) in arrays {
            let n = format!("extra/{name}/{key}");
            self.order.push(n.clone());
            self.columns.insert(n, Column { shape: shape.clone(), data: data.clone() });
        }
    }

    /// `World.edit(what, **a)`: ``keys`` each scenario's defaults (`scenarios.KEYS`); ``rules``
    /// the record's rules as they are (for a scenario the world holds).
    pub fn edit(&mut self, what: &str, a: &Map<String, Value>, keys: &Map<String, Value>, rules: &Map<String, Value>)
                -> Result<Edited, String> {
        let r = self.rules.clone();
        let (x, y) = (arg_f(a, "x", 0.0), arg_f(a, "y", 0.0));
        let mut done = Map::new();
        done.insert("what".into(), json!(what));
        done.insert("tick".into(), json!(self.tick));
        let mut changed: Vec<(String, Value)> = Vec::new();
        let scenarios_with = |name: &str, given: Value| -> Value {
            let mut m = rules.get("scenarios").and_then(Value::as_object).cloned().unwrap_or_default();
            m.insert(name.into(), given);
            Value::Object(m)
        };
        let has = |name: &str| r.scenarios.iter().any(|s| s.name == name);
        match what {
            "move" => {
                let thing = a.get("thing").and_then(Value::as_str).unwrap_or("").to_string();
                match thing.as_str() {
                    "rock" | "plant" => {
                        let i = need_i(a, "index")?;
                        let (nx, ny) = if thing == "rock" { ("rock_x", "rock_y") } else { ("plant_x", "plant_y") };
                        let n = self.f(nx).len() as i64;
                        let i = if i < 0 { i + n } else { i };
                        if i < 0 || i >= n {
                            return Err(format!("IndexError: index {} is out of bounds for axis 0 with size {n}", i));
                        }
                        self.f_mut(nx)[i as usize] = x;
                        self.f_mut(ny)[i as usize] = y;
                    }
                    "item" => {
                        let i = need_i(a, "index")? as usize;
                        if i >= self.i("item_by").len() {
                            return Err("IndexError: no such item".into());
                        }
                        let by = self.i("item_by")[i];
                        if by >= 0 {
                            self.i_mut("holding")[by as usize] = -1;
                            self.i_mut("item_by")[i] = -1;
                        }
                        self.f_mut("item_x")[i] = x;
                        self.f_mut("item_y")[i] = y;
                    }
                    "animal" => {
                        let s = self.slot_of(need_i(a, "uid")?).ok_or("ValueError: no living animal of that uid")?;
                        self.f_mut("x")[s] = x;
                        self.f_mut("y")[s] = y;
                    }
                    _ => return Err("ValueError: move takes a rock, a plant, an animal or an item".into()),
                }
                done.insert("thing".into(), json!(thing));
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("index".into(), a.get("index").cloned().unwrap_or(Value::Null));
                done.insert("uid".into(), a.get("uid").cloned().unwrap_or(Value::Null));
            }
            "food" => {
                let hue = arg_f(a, "hue", r.plant_hues[0]);
                let count = arg_i(a, "count", 3);
                if let Some(w) = a.get("watcher").filter(|v| !v.is_null()) {
                    done.insert("watcher".into(), json!(w.as_i64().or_else(|| w.as_f64().map(|f| f as i64))));
                }
                for k in 0..count.max(0) {
                    let turn = 2.0 * PI * k as f64 / count.max(1) as f64;
                    self.add_item(BERRY, x + 0.25 * np::cos(turn), y + 0.25 * np::sin(turn), r.berry, hue);
                }
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("hue".into(), json!(hue));
                done.insert("count".into(), json!(count));
            }
            "hazard" | "hunter" => {
                let name = if what == "hazard" { "hazards" } else { "predators" };
                if !has(name) {
                    let given = if what == "hazard" { json!({"patches": 0}) } else { json!({"count": 0}) };
                    let defaults = keys.get(name).and_then(Value::as_object).cloned().unwrap_or_default();
                    let arrays: Vec<(&str, Vec<usize>, Data)> = if what == "hazard" {
                        vec![("spots", vec![0, 3], Data::F64(vec![])), ("moving", vec![0], Data::F64(vec![])),
                             ("heading", vec![0], Data::F64(vec![]))]
                    } else {
                        vec![("x", vec![0], Data::F64(vec![])), ("y", vec![0], Data::F64(vec![])),
                             ("heading", vec![0], Data::F64(vec![])), ("until", vec![0], Data::I64(vec![]))]
                    };
                    self.bring(name, given.as_object().unwrap(), &defaults, &arrays);
                    changed.push(("scenarios".into(), scenarios_with(name, given)));
                }
                let push_f = |w: &mut World, key: &str, v: &[f64]| {
                    let n = format!("extra/{name}/{key}");
                    let mut cur = w.f(&n).to_vec();
                    cur.extend_from_slice(v);
                    w.set_f(&n, cur);
                };
                if what == "hazard" {
                    let radius = arg_f(a, "radius", 1.5);
                    push_f(self, "spots", &[x, y, radius]);
                    push_f(self, "moving", &[0.0]);
                    push_f(self, "heading", &[0.0]);
                    done.insert("x".into(), json!(x));
                    done.insert("y".into(), json!(y));
                    done.insert("radius".into(), json!(radius));
                } else {
                    push_f(self, "x", &[x]);
                    push_f(self, "y", &[y]);
                    push_f(self, "heading", &[0.0]);
                    let n = format!("extra/{name}/until");
                    let mut until = self.i(&n).to_vec();
                    until.push(0);
                    self.set_i(&n, until);
                    done.insert("x".into(), json!(x));
                    done.insert("y".into(), json!(y));
                    done.insert("hunters".into(), json!(self.f(&format!("extra/{name}/x")).len()));
                }
            }
            "wall" => {
                let (x0, y0, x1, y1) = (need_f(a, "x0")?, need_f(a, "y0")?, need_f(a, "x1")?, need_f(a, "y1")?);
                let length = np::hypot(x1 - x0, y1 - y0);
                let count = ((length / (2.0 * ITEM_RADIUS[PEBBLE as usize] + 0.02)) as i64 + 1).max(1);
                for t in linspace(count as usize) {
                    self.add_item(PEBBLE, x0 + t * (x1 - x0), y0 + t * (y1 - y0), 0.0, -1.0);
                }
                for (k, v) in [("x0", x0), ("y0", y0), ("x1", x1), ("y1", y1)] {
                    done.insert(k.into(), json!(v));
                }
                done.insert("stones".into(), json!(count));
            }
            "call" => {
                let notes: Vec<i64> = a.get("notes").and_then(Value::as_array).map(|l| l.iter()
                    .filter_map(|n| n.as_i64().or_else(|| n.as_f64().map(|f| f as i64))).map(|n| n.rem_euclid(SYLLABLES))
                    .take(NOTES as usize).collect()).unwrap_or_default();
                let living = self.living();
                let mut code = vec![0.0; HEARD as usize];
                if !notes.is_empty() {
                    let heard = ear(&notes, &Voice::default()).map_err(|e| format!("{e:?}"))?;
                    code[..notes.len() * BANDS as usize].copy_from_slice(&heard[..notes.len() * BANDS as usize]);
                }
                let loud = arg_f(a, "loud", 0.6);
                let who: Vec<usize> = living.iter().copied().filter(|&s| {
                    np::hypot(self.f("x")[s] - x, self.f("y")[s] - y) < self.gene(s, at::HEARING) * loud
                }).collect();
                let width = HEARD as usize;
                let until = self.tick + 1 + r.echo;
                for &s in &who {
                    self.f_mut("echo")[s * width..(s + 1) * width].copy_from_slice(&code);
                    self.i_mut("echo_until")[s] = until;
                }
                let mut slots = self.i("sound_slot").to_vec();
                slots.extend(who.iter().map(|&s| s as i64));
                self.set_i("sound_slot", slots);
                let mut sx = self.f("sound_x").to_vec();
                sx.extend(std::iter::repeat_n(x, who.len()));
                self.set_f("sound_x", sx);
                let mut sy = self.f("sound_y").to_vec();
                sy.extend(std::iter::repeat_n(y, who.len()));
                self.set_f("sound_y", sy);
                let spelled = spell(&notes).map_err(|e| format!("{e:?}"))?;
                // a person's word (the page's microphone): its id, kept with the edit and its event
                let word = a.get("word").filter(|v| !v.is_null()).map(|_| arg_i(a, "word", 0));
                let mut event = vec![("what", json!("call")), ("uid", json!(-1)), ("notes", json!(notes)),
                                     ("spelled", json!(spelled)), ("loud", json!(0.6)),
                                     ("voice", json!({"pitch": 220.0, "scale": 1.0, "speed": 5.0, "accent": 0.5})),
                                     ("x", json!(x)), ("y", json!(y))];
                if let Some(w) = word {
                    event.push(("word", json!(w)));
                }
                self.log.event(event);
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("notes".into(), json!(notes));
                done.insert("heard_by".into(), json!(who.iter().map(|&s| self.i("uid")[s]).collect::<Vec<_>>()));
                if let Some(w) = word {
                    done.insert("word".into(), json!(w));
                }
            }
            "stones" => {
                let count = arg_i(a, "count", 5);
                let kind = if a.get("size").and_then(Value::as_str) == Some("medium") { STONE } else { PEBBLE };
                for k in 0..count.max(0) {
                    let turn = 2.0 * PI * k as f64 / count.max(1) as f64;
                    let d = if count == 1 { 0.0 } else { 0.3 + 0.15 * k as f64 / count.max(1) as f64 };
                    let px = np::clip(x + d * np::cos(turn), 0.3, r.width - 0.3);
                    let py = np::clip(y + d * np::sin(turn), 0.3, r.height - 0.3);
                    self.add_item(kind, px, py, 0.0, -1.0);
                }
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("count".into(), json!(count));
                done.insert("size".into(), json!(ITEMS[kind as usize]));
            }
            "seed" => {
                let hue = arg_f(a, "hue", r.plant_hues[0]);
                let h = self.add_item(BERRY, x, y, r.berry, hue);
                self.i_mut("item_at")[h] = self.tick - (r.sprout / r.pace / r.dt) as i64 + (5.0 / r.dt) as i64;
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("hue".into(), json!(hue));
            }
            "animal" | "clone" => {
                if self.alive_count() as i64 >= r.cap {
                    return Err("ValueError: the world holds as many animals as its cap".into());
                }
                let source = if what == "clone" {
                    Some(self.slot_of(need_i(a, "uid")?).ok_or("ValueError: no living animal of that uid")?)
                } else {
                    None
                };
                let living = self.living();
                let mut genome = match (source, living.first()) {
                    (Some(s), _) | (None, Some(&s)) => self.f("genome")[s * COUNT..(s + 1) * COUNT].to_vec(),
                    (None, None) => self.f("founder_genomes")[..COUNT].to_vec(),
                };
                self.held(&mut genome);
                let place = if a.get("x").is_some_and(|v| !v.is_null()) { (x, y) } else { self.free_place(None, 0.6) };
                let field = |w: &World, n: &str, d: i64| source.map_or(d, |s| w.i(n)[s]);
                let (kind, parent, family, generation, species) = (field(self, "mind", LEARNER), field(self, "uid", -1),
                    field(self, "family", -1), field(self, "generation", 0), field(self, "species", 0));
                let slot = self.bear(&genome, place, kind, parent, family, generation, r.newborn, species);
                if source.is_some() {
                    self.b_mut("cloned")[slot] = true;
                }
                done.insert("x".into(), json!(self.f("x")[slot]));
                done.insert("y".into(), json!(self.f("y")[slot]));
                done.insert("animal".into(), json!(self.i("uid")[slot]));
                done.insert("of".into(), a.get("uid").cloned().unwrap_or(Value::Null));
            }
            "remove" => {
                let uid = need_i(a, "uid")?;
                let s = self.slot_of(uid).ok_or("ValueError: no living animal of that uid")?;
                self.die(s, "removed");
                done.insert("uid".into(), json!(uid));
            }
            "rain" => {
                let seconds = arg_f(a, "seconds", 60.0);
                self.lush_until = self.tick + (seconds / r.dt) as i64;
                self.dry_until = 0;
                let soon = self.tick + (2.0 / r.dt) as i64;
                let then = self.tick + (self.regrow() * 0.5 / r.dt) as i64;
                for v in self.i_mut("plant_ripe_at").iter_mut() {
                    if *v > soon {
                        *v = (*v).min(then);
                    }
                }
                done.insert("seconds".into(), json!(seconds));
            }
            "drought" => {
                let seconds = arg_f(a, "seconds", 60.0);
                self.dry_until = self.tick + (seconds / r.dt) as i64;
                self.lush_until = 0;
                let tick = self.tick;
                let ripe: Vec<usize> = (0..self.i("plant_ripe_at").len()).filter(|&k| self.i("plant_ripe_at")[k] <= tick).collect();
                let draws: Vec<f64> = ripe.iter().map(|_| self.rng.random()).collect();
                let dry = self.dry_until;
                for (k, d) in ripe.into_iter().zip(draws) {
                    self.i_mut("plant_ripe_at")[k] = dry + (d * r.regrow / r.pace / r.dt) as i64;
                }
                done.insert("seconds".into(), json!(seconds));
            }
            "quake" => {
                let radius = arg_f(a, "radius", 30.0);
                let (by, kinds) = (self.i("item_by").to_vec(), self.i("item_kind").to_vec());
                let loose: Vec<usize> = (0..kinds.len()).filter(|&h| by[h] < 0 && (kinds[h] == PEBBLE || kinds[h] == STONE)
                    && np::hypot(self.f("item_x")[h] - x, self.f("item_y")[h] - y) < radius).collect();
                for &h in &loose {
                    let ang = self.rng.random() * 2.0 * PI;
                    let d = 0.5 + 1.5 * self.rng.random();
                    let nx = np::clip(self.f("item_x")[h] + d * np::cos(ang), 0.5, r.width - 0.5);
                    let ny = np::clip(self.f("item_y")[h] + d * np::sin(ang), 0.5, r.height - 0.5);
                    let reach = ITEM_RADIUS[kinds[h] as usize];
                    let (rx, ry, rr) = (self.f("rock_x"), self.f("rock_y"), self.f("rock_r"));
                    if (0..rx.len()).all(|k| np::hypot(rx[k] - nx, ry[k] - ny) >= rr[k] + reach) {
                        self.f_mut("item_x")[h] = nx;
                        self.f_mut("item_y")[h] = ny;
                    }
                }
                done.insert("x".into(), json!(x));
                done.insert("y".into(), json!(y));
                done.insert("radius".into(), json!(radius));
                done.insert("moved".into(), json!(loose.len()));
            }
            "season" => {
                if self.rules.year <= 0.0 {
                    self.rules.year = 600.0;
                    self.rules.winter = 0.4;
                    changed.push(("year".into(), json!(600.0)));
                    changed.push(("winter".into(), json!(0.4)));
                }
                let moments = self.year_moments();
                let at = (self.tick + self.season_shift).rem_euclid(moments);
                let start = ((1.0 - self.rules.winter) * moments as f64).round_ties_even() as i64;
                let target = if at < start { start } else { 0 };
                self.season_shift += (target - at).rem_euclid(moments);
                if target == start {
                    let end = self.tick + (moments - start);
                    for v in self.i_mut("plant_ripe_at").iter_mut() {
                        *v = (*v).max(end);
                    }
                } else {
                    let then = self.tick + (self.regrow() / self.rules.dt) as i64;
                    for v in self.i_mut("plant_ripe_at").iter_mut() {
                        *v = (*v).min(then);
                    }
                }
                done.insert("winter".into(), json!(self.winter()));
            }
            _ => return Err(format!("ValueError: an edit is {}", HAND_NAMES.join(", "))),
        }
        Ok(Edited { done: Value::Object(done), rules: changed })
    }
}

fn need_f(a: &Map<String, Value>, k: &str) -> Result<f64, String> {
    a.get(k).and_then(Value::as_f64).ok_or_else(|| format!("KeyError: '{k}'"))
}

/// `np.linspace(0.0, 1.0, n)`: ``k * (1 / (n - 1))``, the last exactly 1.
fn linspace(n: usize) -> Vec<f64> {
    if n <= 1 {
        return vec![0.0; n];
    }
    let step = 1.0 / (n - 1) as f64;
    let mut out: Vec<f64> = (0..n).map(|k| k as f64 * step + 0.0).collect();
    out[n - 1] = 1.0;
    out
}
