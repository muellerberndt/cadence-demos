//! The page's frame (`WorldHost.snapshot`, R3.9): what a page draws of a world at a moment, as
//! JSON, value for value as the Python gives it: the ground's things, the calendar, the signs,
//! each animal (its body, its call, what it holds, its eyes, its mind's mode) and what each
//! scenario draws. Python's own roundings are kept: NumPy's ``.round(n)`` (``rint`` of the
//! scaled value) where the Python rounds an array, Python's ``round(x, n)`` (the correctly
//! rounded decimal) where it rounds a number.

use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::consts::{ACTIONS, NOTES};
use super::ear::spell;
use super::genes::at;
use super::shared::round_to;
use super::World;

use cadence_core::np;
use std::f64::consts::PI;
use cadence_core::state::Error;

/// NumPy's ``a.round(n)`` of one value: ``rint(a * 10**n) / 10**n``.
fn np_round(x: f64, n: i32) -> f64 {
    let scale = 10f64.powi(n);
    (x * scale).round_ties_even() / scale
}

/// Python's ``x // y`` and ``x % y`` of floats (CPython's ``float_divmod``).
pub fn py_divmod(x: f64, y: f64) -> (f64, f64) {
    let mut m = x % y;
    let mut div = (x - m) / y;
    if m != 0.0 {
        if (y < 0.0) != (m < 0.0) {
            m += y;
            div -= 1.0;
        }
    } else {
        m = 0.0f64.copysign(y);
    }
    let floordiv = if div != 0.0 {
        let f = div.floor();
        if div - f > 0.5 { f + 1.0 } else { f }
    } else {
        0.0f64.copysign(x / y)
    };
    (floordiv, m)
}

const SEASONS: [&str; 4] = ["spring", "summer", "autumn", "winter"];

impl World {
    /// `World.calendar()`: the day and hour, and with seasons the year, the day of the year,
    /// the days a year and the season.
    pub fn calendar(&self) -> Value {
        let r = &self.rules;
        let t = self.tick as f64 * r.dt;
        let day = r.day / r.pace;
        let (days, into) = py_divmod(t, day);
        let mut out = Map::new();
        out.insert("day".into(), json!(days as i64 + 1));
        out.insert("hour".into(), json!((into / day * 24.0) as i64));
        out.insert("day_seconds".into(), json!(round_to(day, 3)));
        let (mut year_s, mut winter) = (r.year, r.winter);
        if year_s <= 0.0 {
            if let Some(s) = r.scenario("seasons") {
                year_s = s.cfg.get("year").copied().unwrap_or(600.0);
                winter = s.cfg.get("winter").copied().unwrap_or(0.5);
            }
        }
        if year_s > 0.0 {
            let moments = ((year_s / r.pace / r.dt).round_ties_even() as i64).max(1);
            let at = (self.tick + self.season_shift).rem_euclid(moments);
            let year = moments as f64 * r.dt;
            let start = ((1.0 - winter) * moments as f64).round_ties_even() as i64;
            let season = if at >= start { 3 } else { (((3 * at) as f64 / start.max(1) as f64) as i64).min(2) };
            out.insert("year".into(), json!((self.tick + self.season_shift).div_euclid(moments) + 1));
            out.insert("day_of_year".into(), json!(py_divmod(at as f64 * r.dt, day).0 as i64 + 1));
            out.insert("days_a_year".into(), json!(round_to(year / day, 2)));
            out.insert("season".into(), json!(SEASONS[season as usize]));
        }
        Value::Object(out)
    }

    /// `WorldHost.snapshot(modes)`: the frame, as JSON.
    pub fn frame(&self, modes: &BTreeMap<i64, String>) -> Result<Value, Error> {
        let r = &self.rules;
        let tick = self.tick;
        let rows = |cols: &[&[f64]], n: i32| -> Value {
            let len = cols.first().map(|c| c.len()).unwrap_or(0);
            json!((0..len).map(|i| cols.iter().map(|c| if n >= 0 { np_round(c[i], n) } else { c[i] }).collect::<Vec<f64>>()).collect::<Vec<_>>())
        };
        let to_f = |v: &[i64]| -> Vec<f64> { v.iter().map(|&x| x as f64).collect() };
        let bools_f = |v: &[bool]| -> Vec<f64> { v.iter().map(|&x| if x { 1.0 } else { 0.0 }).collect() };
        let mut extra = Map::new();
        for s in &r.scenarios {
            if let Some(Value::Object(drawn)) = self.scenario_draw(&s.name) {
                for (k, v) in drawn {
                    extra.insert(k, v);
                }
            }
        }
        let caves: Vec<Value> = (0..self.f("cave_x").len()).map(|k| json!([
            round_to(self.f("cave_x")[k], 3), round_to(self.f("cave_y")[k], 3), r.cave_r,
            round_to(self.f("cave_door")[k], 3), r.cave_gap])).collect();
        let notes = NOTES as usize;
        let signs: Vec<Value> = (0..self.f("sign_x").len()).map(|k| {
            let word: Vec<i64> = self.i("sign_word")[k * notes..(k + 1) * notes].iter().copied().filter(|&v| v >= 0).collect();
            Ok(json!({"x": round_to(self.f("sign_x")[k], 3), "y": round_to(self.f("sign_y")[k], 3),
                   "by": self.i("sign_by")[k], "at": self.i("sign_at")[k], "notes": word,
                   "spelled": spell(&word)?,
                   "left": round_to((self.i("sign_until")[k] - tick) as f64 * r.dt, 1)}))
        }).collect::<Result<_, Error>>()?;
        let ripe: Vec<i64> = self.i("plant_ripe_at").iter().map(|&t| (t <= tick) as i64).collect();
        let held: Vec<bool> = self.i("item_by").iter().map(|&b| b >= 0).collect();
        let flying: Vec<bool> = self.f("item_vx").iter().zip(self.f("item_vy")).map(|(&a, &b)| np::hypot(a, b) > 0.0).collect();
        let eyes = self.eyes();
        let v2 = r.v2_genes || r.watching || self.columns.contains_key("extra/census/clade");
        let lineage = self.columns.contains_key("extra/lineage/of");
        let tally = self.columns.contains_key("extra/tally/young");
        let living = self.living();
        let make = |s: usize| -> Value {
            let calling = self.i("calling");
            let row = &calling[s * 4..(s + 1) * 4];
            let call_at = self.i("call_at")[s];
            let holding = self.i("holding")[s];
            let count = eyes.count[s] as usize;
            let mut animal = json!({
                "uid": self.i("uid")[s], "x": self.f("x")[s], "y": self.f("y")[s],
                "heading": self.f("heading")[s], "size": self.gene(s, at::SIZE),
                "hue": self.gene(s, at::HUE), "mind": self.i("mind")[s],
                "energy": self.f("energy")[s] / self.store(s), "family": self.i("family")[s],
                "generation": self.i("generation")[s],
                "age": (tick - self.i("born")[s]) as f64 * r.dt,
                "calling": if row[0] >= 0 { row[call_at.clamp(0, 3) as usize] } else { -1 },
                "call": if row[0] >= 0 { json!(row.iter().copied().filter(|&n| n >= 0).collect::<Vec<_>>()) } else { Value::Null },
                "sick": self.i("sick_until")[s] > tick, "mating": self.i("mate")[s] >= 0,
                "holding": if holding >= 0 { self.i("item_kind")[holding as usize] } else { -1 },
                "action": ACTIONS[self.i("action")[s] as usize], "trapped": self.i("held_until")[s] > tick,
                "cave": self.in_cave(self.f("x")[s], self.f("y")[s]),
                "species": self.i("species")[s],
                "hearing": round_to(self.gene(s, at::HEARING), 3),
                "loud": round_to(self.loudness(s), 3),
                "eyes": (0..count).map(|e| vec![eyes.face[s * 4 + e], eyes.width[s * 4 + e], eyes.range[s * 4 + e]]).collect::<Vec<_>>(),
                "mode": modes.get(&self.i("uid")[s]).cloned().unwrap_or_default(),
            });
            if v2 {
                if let (Value::Object(a), Value::Object(more)) = (&mut animal, self.v2_animal(s)) {
                    a.extend(more);
                }
            }
            if lineage {
                if let Value::Object(a) = &mut animal {
                    a.insert("sp".into(), json!(self.i("extra/lineage/of")[s]));
                }
            }
            if tally {
                if let Value::Object(a) = &mut animal {
                    a.insert("raised".into(), json!(self.i("extra/tally/young")[s]));
                    a.insert("kills".into(), json!(self.i("extra/tally/kills")[s]));
                    a.insert("born".into(), json!(self.i("born")[s]));
                }
            }
            animal
        };
        // each animal's part on the herd's threads natively (a frame of hundreds of animals in a
        // run that writes five a world second), one after another in WebAssembly
        #[cfg(not(target_arch = "wasm32"))]
        let animals: Vec<Value> = {
            use rayon::prelude::*;
            living.par_iter().map(|&s| make(s)).collect()
        };
        #[cfg(target_arch = "wasm32")]
        let animals: Vec<Value> = living.iter().map(|&s| make(s)).collect();
        let mut frame = json!({
            "tick": tick, "seconds": tick as f64 * r.dt, "light": self.light(tick),
            "extra": Value::Object(extra),
            "rocks": rows(&[self.f("rock_x"), self.f("rock_y"), self.f("rock_r")], 3),
            "plants": rows(&[self.f("plant_x"), self.f("plant_y"), &to_f(self.i("plant_kind"))], 3),
            "pits": rows(&[self.f("pit_x"), self.f("pit_y"), &bools_f(self.b("pit_full"))], 3),
            "plateaus": rows(&[self.f("plateau_x"), self.f("plateau_y"), self.f("plateau_r")], 3),
            "caves": caves, "signs": signs, "calendar": self.calendar(),
            "ripe": ripe, "poison": self.f("poison"),
            "meat": rows(&[self.f("meat_x"), self.f("meat_y"), self.f("meat_energy")], -1),
            "items": rows(&[&to_f(self.i("item_kind")), self.f("item_x"), self.f("item_y"), self.f("item_hue"),
                            &bools_f(&held), &bools_f(&flying)], 3),
            "winter": self.winter(),
            "animals": animals,
        });
        if self.columns.contains_key("extra/census/clade") {
            if let (Value::Object(f), Value::Object(more)) = (&mut frame, self.v2_world()) {
                f.extend(more);
            }
        }
        if lineage {
            if let Value::Object(f) = &mut frame {
                f.insert("lineages".into(), self.lineages());
            }
        }
        Ok(frame)
    }

    /// `page.v2_animal`: an animal's look (each look gene rounded to 3; ears, horns, tails and
    /// crests as [size, form]), its parents, whether it is young; its clade and whether it is an
    /// outlier (a census); the parent it watches and that parent's action (watching).
    fn v2_animal(&self, s: usize) -> Value {
        let r = &self.rules;
        let gene = |g: usize| round_to(self.gene(s, g), 3);
        let mut look = Map::new();
        for (name, g) in [("hue2", at::HUE2), ("pattern", at::PATTERN), ("shade", at::SHADE), ("body", at::BODY),
                          ("leg_length", at::LEG_LENGTH), ("spikes", at::SPIKES), ("stalks", at::STALKS)] {
            look.insert(name.into(), json!(gene(g)));
        }
        for (name, size, form) in [("ear", at::EAR_SIZE, at::EAR_FORM), ("horn", at::HORN_SIZE, at::HORN_FORM),
                                   ("tail", at::TAIL_SIZE, at::TAIL_FORM), ("crest", at::CREST_SIZE, at::CREST_FORM)] {
            look.insert(name.into(), json!([gene(size), gene(form)]));
        }
        let parent = self.i("parent")[s];
        let mut out = Map::new();
        out.insert("look".into(), Value::Object(look));
        out.insert("parent".into(), json!(parent));
        out.insert("parent2".into(), json!(self.i("parent2")[s]));
        out.insert("young".into(), json!(parent >= 0 && ((self.tick - self.i("born")[s]) as f64 * r.dt) < self.youth()));
        if self.columns.contains_key("extra/census/clade") {
            out.insert("clade".into(), json!(self.i("extra/census/clade")[s]));
            let outlier = self.columns.contains_key("extra/census/outlier") && self.b("extra/census/outlier")[s];
            out.insert("outlier".into(), json!(outlier));
        }
        if r.watching {
            let kept = self.columns.contains_key("extra/watching/of");
            out.insert("watching".into(), json!(if kept { self.i("extra/watching/of")[s] } else { -1 }));
            let copied = if kept { self.i("extra/watching/copied")[s] } else { -1 };
            out.insert("copied".into(), json!(if copied >= 0 { ACTIONS[copied as usize] } else { "" }));
        }
        Value::Object(out)
    }

    /// `page.lineages`: the species of the world's animals (``extra/lineage``): each one's id
    /// (12 hex), name and hue, in the order an animal's ``sp`` counts them.
    fn lineages(&self) -> Value {
        let (ids, hues, names) = (self.i("extra/lineage/id"), self.f("extra/lineage/hue"), self.i("extra/lineage/name"));
        let width = if ids.is_empty() { 0 } else { names.len() / ids.len() };
        Value::Array((0..ids.len()).map(|k| {
            let name: String = names[k * width..(k + 1) * width].iter().filter(|&&c| c > 0)
                .filter_map(|&c| char::from_u32(c as u32)).collect();
            let parent = self.i("extra/lineage/parent")[k];
            json!({"id": format!("{:012x}", ids[k]), "name": name, "hue": round_to(hues[k], 3),
                   "parent": if parent != 0 { json!(format!("{:012x}", parent)) } else { Value::Null }})
        }).collect())
    }

    /// `page.v2_world`: the clades the last census found (each living clade's id, name, count,
    /// the moment it was found, the clade it came from, its members' mean hue and markings' hue
    /// round the colour circle, mean gut and middle), and when the census was taken and how often.
    fn v2_world(&self) -> Value {
        let living = self.living();
        let clade = self.i("extra/census/clade");
        let (ids, names) = (self.i("extra/census/id").len(), self.i("extra/census/name"));
        let notes = NOTES as usize;
        let mut clades = Vec::new();
        for k in 0..ids {
            let members: Vec<usize> = living.iter().copied().filter(|&s| clade[s] == k as i64).collect();
            if members.is_empty() {
                continue;
            }
            let circular = |g: usize| {
                let angle: Vec<f64> = members.iter().map(|&s| 2.0 * PI * self.gene(s, g)).collect();
                let sin: Vec<f64> = angle.iter().map(|&a| np::sin(a)).collect();
                let cos: Vec<f64> = angle.iter().map(|&a| np::cos(a)).collect();
                round_to(py_divmod(np::atan2(np::mean(&sin), np::mean(&cos)) / (2.0 * PI), 1.0).1, 3)
            };
            let mean = |v: Vec<f64>| np::mean(&v);
            let word: Vec<i64> = names[k * notes..(k + 1) * notes].iter().copied().filter(|&v| v >= 0).collect();
            clades.push(json!({
                "id": k, "name": spell(&word).unwrap_or_default(), "count": members.len(),
                "born": self.i("extra/census/born")[k], "from": self.i("extra/census/from")[k],
                "hue": circular(at::HUE), "hue2": circular(at::HUE2),
                "gut": round_to(mean(members.iter().map(|&s| self.gene(s, at::GUT)).collect()), 3),
                "x": round_to(mean(members.iter().map(|&s| self.f("x")[s]).collect()), 2),
                "y": round_to(mean(members.iter().map(|&s| self.f("y")[s]).collect()), 2),
            }));
        }
        let at_tick = self.i("extra/census/at").first().copied().unwrap_or(-1);
        json!({"clades": clades, "census": {"at": at_tick, "every": self.rules.census}})
    }

    /// What a scenario draws (its ``draw``), for the frame's ``extra``.
    fn scenario_draw(&self, name: &str) -> Option<Value> {
        let cfg = self.rules.scenario(name)?;
        let col = |n: &str| -> &[f64] { self.f(&format!("extra/{name}/{n}")) };
        Some(match name {
            "darkness" => json!({"darkness": true}),
            "seasons" => {
                let (year, winter) = (cfg.get("year"), cfg.get("winter"));
                let t = self.tick as f64 * self.rules.dt;
                json!({"winter": py_divmod(t, year).1 >= (1.0 - winter) * year})
            }
            "two_to_open" => {
                let shut = self.b(&format!("extra/{name}/shut"));
                json!({"shut": shut.iter().enumerate().filter(|(_, &v)| v).map(|(i, _)| i).collect::<Vec<_>>()})
            }
            "hazards" => {
                let spots = col("spots");
                json!({"hazards": spots.chunks(3).map(|c| c.iter().map(|&v| np_round(v, 2)).collect::<Vec<_>>()).collect::<Vec<_>>()})
            }
            "predators" => {
                let (x, y, h) = (col("x"), col("y"), col("heading"));
                json!({"predators": (0..x.len()).map(|i| vec![np_round(x[i], 2), np_round(y[i], 2), np_round(h[i], 2)]).collect::<Vec<_>>()})
            }
            "herd" => {
                let alive = self.i("extra/herd/alive");
                let (x, y, h) = (col("x"), col("y"), col("heading"));
                let (rx, ry) = (col("route_x"), col("route_y"));
                json!({"herd": (0..alive.len()).filter(|&i| alive[i] != 0).map(|i| vec![round_to(x[i], 3), round_to(y[i], 3), round_to(h[i], 3)]).collect::<Vec<_>>(),
                       "herd_route": (0..rx.len()).map(|i| vec![np_round(rx[i], 2), np_round(ry[i], 2)]).collect::<Vec<_>>(),
                       "herd_radius": cfg.get("radius")})
            }
            "tornado" => {
                let power = super::sense::tornado_strength(self, cfg);
                let (x, y, h) = (col("x")[0], col("y")[0], col("heading")[0]);
                let wide = if 0.3 > power { 0.3 } else { power };  // Python's max(power, 0.3)
                json!({"tornado": {"x": round_to(x, 3), "y": round_to(y, 3), "heading": round_to(h, 3),
                                   "alive": self.i("extra/tornado/alive")[0] != 0,
                                   "strength": round_to(power, 3),
                                   "radius": round_to(cfg.get("radius") * wide, 3),
                                   "reach": cfg.get("reach")}})
            }
            "feast" => super::scenarios::feast::draw(self, cfg),
            "tides" => super::scenarios::tides::draw(self, cfg),
            "arena" => super::scenarios::arena::draw(self, cfg),
            "labyrinth" => super::scenarios::labyrinth::draw(self, cfg),
            _ => return None,
        })
    }
}
