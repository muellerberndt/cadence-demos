//! Wild's world in Rust (`wild/world.py`, R3): its state, its rules, its generator and its log,
//! read from and written to named arrays as `core/check/world_replay.py` hands them over, the
//! step's skeleton calling its phases in the Python's order (`step.rs`), and the small reads
//! every phase shares (a gene, a body's radius and store, its diet, whether it is young, the
//! grass and the caves, the light and the season, the regrowth, what blocks a body, a wake).
//!
//! The Python stays the reference: each phase is held to it by `world_replay.py replay --phase`,
//! the whole step by `world_replay.py replay --engine crate`, to the bit.

pub mod bites;
pub mod consts;
pub mod decide;
pub mod ear;
pub mod edit;
pub mod energy;
pub mod frame;
pub mod genes;
pub mod hearing;
pub mod life;
pub mod slots;
pub mod log;
pub mod make;
pub mod moving;
pub mod named;
pub mod pyjson;
pub mod rules;
pub mod say;
pub mod run;
pub mod scenarios;
pub mod sense;
pub mod shared;
pub mod step;
pub mod things;

use std::collections::BTreeMap;

use cadence_core::np;
use cadence_core::rng::Pcg64;
use cadence_core::state::{Array, Error, Kind, Named};

use consts::{PEBBLE, STONE};
pub use log::Log;
use named::int;
pub use rules::Rules;

/// One array of the world's state, typed as the Python holds it.
#[derive(Clone, Debug, PartialEq)]
pub enum Data {
    F64(Vec<f64>),
    I64(Vec<i64>),
    Bool(Vec<bool>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Column {
    pub shape: Vec<usize>,
    pub data: Data,
}

impl Column {
    fn read(a: &Array) -> Result<Column, Error> {
        let data = match a.kind {
            Kind::F64 => Data::F64(a.f64s().unwrap()),
            Kind::I64 => Data::I64(a.i64s().unwrap()),
            Kind::Bool => Data::Bool(a.bools().unwrap()),
            Kind::U64 => return Err(Error::Shape("a world holds no uint64 array".into())),
        };
        Ok(Column { shape: a.shape.clone(), data })
    }

    pub fn write(&self) -> Array {
        match &self.data {
            Data::F64(v) => Array::from_f64(&self.shape, v),
            Data::I64(v) => Array::from_i64(&self.shape, v),
            Data::Bool(v) => Array::from_bool(&self.shape, v),
        }
    }
}

/// A world at a moment: every array of `World.state` by name (``extra/<scenario>/<name>``
/// among them), in the order the Python writes them, and the record's scalars, the rules and
/// the generator.
#[derive(Clone, Debug)]
pub struct World {
    pub order: Vec<String>,
    pub columns: BTreeMap<String, Column>,
    pub rules: Rules,
    pub rng: Pcg64,
    pub seed: i64,
    pub tick: i64,
    pub next_uid: i64,
    pub lush_until: i64,
    pub dry_until: i64,
    pub season_shift: i64,
    pub log: Log,
    /// `World._eyes`: the eyes kept between births (a birth lets them go, as `_bear` does).
    pub eyes_kept: Option<std::sync::Arc<shared::Eyes>>,
}

impl World {
    /// A world from named arrays under ``prefix`` (``state/<name>``, ``rules/...``,
    /// ``rng/...`` and the scalars), as `world_replay.py` writes them.
    pub fn read(named: &Named, prefix: &str) -> Result<World, Error> {
        let mut order = Vec::new();
        let mut columns = BTreeMap::new();
        let state = format!("{prefix}state/");
        for name in &named.order {
            if let Some(key) = name.strip_prefix(&state) {
                columns.insert(key.to_string(), Column::read(named.get(name)?)?);
                order.push(key.to_string());
            }
        }
        let sub = |n: &str| -> Named {  // the rules' names without the prefix
            let mut out = Named::new();
            for name in &named.order {
                if let Some(key) = name.strip_prefix(prefix) {
                    if key.starts_with(n) {
                        out.put(key, named.get(name).unwrap().clone());
                    }
                }
            }
            out
        };
        let mut rules_named = sub("rules/");
        for extra in ["fixed/", "founder_genes/", "scenario/", "scenario_list/"] {
            let more = sub(extra);
            for name in &more.order {
                rules_named.put(name, more.get(name)?.clone());
            }
        }
        let rules = Rules::read(&rules_named)?;
        let pair = |n: &str| -> Result<u128, Error> {
            let v = named.u64s(&format!("{prefix}rng/{n}"))?;
            Ok(((v[0] as u128) << 64) | v[1] as u128)
        };
        let rng = Pcg64 {
            state: pair("state")?,
            inc: pair("inc")?,
            has_uint32: int(named, &format!("{prefix}rng/has_uint32"))? != 0,
            uinteger: int(named, &format!("{prefix}rng/uinteger"))? as u32,
        };
        let scalar = |n: &str| int(named, &format!("{prefix}{n}"));
        let kinds = rules.plant_hues.len();
        Ok(World {
            order, columns, rules, rng,
            seed: scalar("seed")?, tick: scalar("tick")?, next_uid: scalar("next_uid")?,
            lush_until: scalar("lush_until")?, dry_until: scalar("dry_until")?,
            season_shift: scalar("season_shift")?,
            log: Log::new(kinds),
            eyes_kept: None,
        })
    }

    /// The world as named arrays under ``prefix``, as `read` takes them.
    pub fn write(&self, out: &mut Named, prefix: &str) {
        for name in &self.order {
            out.put(&format!("{prefix}state/{name}"), self.columns[name].write());
        }
        let mut rules = Named::new();
        self.rules.write(&mut rules);
        for name in &rules.order {
            out.put(&format!("{prefix}{name}"), rules.get(name).unwrap().clone());
        }
        let pair = |v: u128| Array::from_u64(&[2], &[(v >> 64) as u64, v as u64]);
        out.put(&format!("{prefix}rng/state"), pair(self.rng.state));
        out.put(&format!("{prefix}rng/inc"), pair(self.rng.inc));
        out.put(&format!("{prefix}rng/has_uint32"), Array::scalar_i64(self.rng.has_uint32 as i64));
        out.put(&format!("{prefix}rng/uinteger"), Array::scalar_i64(self.rng.uinteger as i64));
        for (n, v) in [("seed", self.seed), ("tick", self.tick), ("next_uid", self.next_uid),
                       ("lush_until", self.lush_until), ("dry_until", self.dry_until),
                       ("season_shift", self.season_shift)] {
            out.put(&format!("{prefix}{n}"), Array::scalar_i64(v));
        }
    }

    // -- the arrays by name ------------------------------------------------------------------

    pub fn shape(&self, name: &str) -> &[usize] {
        &self.columns[name].shape
    }

    /// A float64 array, to read.
    pub fn f(&self, name: &str) -> &[f64] {
        match &self.columns.get(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::F64(v) => v,
            _ => panic!("{name} is no float64 array"),
        }
    }

    /// A float64 array, to change.
    pub fn f_mut(&mut self, name: &str) -> &mut Vec<f64> {
        match &mut self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::F64(v) => v,
            _ => panic!("{name} is no float64 array"),
        }
    }

    pub fn i(&self, name: &str) -> &[i64] {
        match &self.columns.get(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::I64(v) => v,
            _ => panic!("{name} is no int64 array"),
        }
    }

    pub fn i_mut(&mut self, name: &str) -> &mut Vec<i64> {
        match &mut self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::I64(v) => v,
            _ => panic!("{name} is no int64 array"),
        }
    }

    pub fn b(&self, name: &str) -> &[bool] {
        match &self.columns.get(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::Bool(v) => v,
            _ => panic!("{name} is no bool array"),
        }
    }

    pub fn b_mut(&mut self, name: &str) -> &mut Vec<bool> {
        match &mut self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}")).data {
            Data::Bool(v) => v,
            _ => panic!("{name} is no bool array"),
        }
    }

    /// An array set anew (its length changes: an item added, a sign removed), its other
    /// dimensions kept.
    pub fn set_f(&mut self, name: &str, v: Vec<f64>) {
        let c = self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}"));
        c.shape[0] = v.len() / c.shape[1..].iter().product::<usize>().max(1);
        c.data = Data::F64(v);
    }

    pub fn set_i(&mut self, name: &str, v: Vec<i64>) {
        let c = self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}"));
        c.shape[0] = v.len() / c.shape[1..].iter().product::<usize>().max(1);
        c.data = Data::I64(v);
    }

    pub fn set_b(&mut self, name: &str, v: Vec<bool>) {
        let c = self.columns.get_mut(name).unwrap_or_else(|| panic!("no array {name}"));
        c.shape[0] = v.len() / c.shape[1..].iter().product::<usize>().max(1);
        c.data = Data::Bool(v);
    }

    // -- what every phase reads --------------------------------------------------------------

    /// The living slots, in order (`np.flatnonzero(self.alive)`).
    pub fn living(&self) -> Vec<usize> {
        self.b("alive").iter().enumerate().filter(|(_, &a)| a).map(|(s, _)| s).collect()
    }

    /// `gene(name, slot)`: a slot's gene, a whole gene rounded (`np.rint`).
    pub fn gene(&self, slot: usize, gene: usize) -> f64 {
        shared::value(&self.f("genome")[slot * genes::COUNT..(slot + 1) * genes::COUNT], gene)
    }

    /// `radius(slot)`: 0.3 times its size.
    pub fn radius(&self, slot: usize) -> f64 {
        0.3 * self.gene(slot, genes::at::SIZE)
    }

    /// `store(slot)`: the energy it holds at most, by its size; a hunter's less.
    pub fn store(&self, slot: usize) -> f64 {
        let size = self.gene(slot, genes::at::SIZE);
        let out = self.rules.store * (size * size);
        if self.rules.hunters > 0 && self.i("species")[slot] == 1 {
            out * self.rules.hunter_store
        } else {
            out
        }
    }

    /// `diet(slot)`: the share of a plant's energy and of meat's it gets.
    pub fn diet(&self, slot: usize) -> (f64, f64) {
        let gut = self.gene(slot, genes::at::GUT);
        let (plant, meat) = (1.0 - 0.8 * gut, gut);
        if self.rules.hunters > 0 {
            if self.i("species")[slot] == 0 { (plant, 0.0) } else { (0.0, meat) }
        } else {
            (plant, meat)
        }
    }

    /// `young(slot)`: born of a parent less than ``care`` seconds ago.
    pub fn young(&self, slot: usize) -> bool {
        let r = &self.rules;
        r.care > 0.0 && self.i("parent")[slot] >= 0
            && ((self.tick - self.i("born")[slot]) as f64) * r.dt < r.care / r.pace
    }

    /// `in_grass(x, y)`: the grass cell under a place (``x.astype(int)``, clipped).
    pub fn in_grass(&self, x: f64, y: f64) -> bool {
        let shape = self.shape("grass");
        let (w, h) = (shape[0] as i64, shape[1] as i64);
        let i = (x as i64).clamp(0, w - 1) as usize;
        let j = (y as i64).clamp(0, h - 1) as usize;
        self.b("grass")[i * shape[1] + j]
    }

    /// `in_cave(x, y)`: the cave a place lies in, or -1.
    pub fn in_cave(&self, x: f64, y: f64) -> i64 {
        let (cx, cy) = (self.f("cave_x"), self.f("cave_y"));
        if cx.is_empty() {
            return -1;
        }
        let mut best = 0usize;
        let mut low = f64::INFINITY;
        for k in 0..cx.len() {
            let d = np::hypot(x - cx[k], y - cy[k]) - self.rules.cave_r;
            if d < low {
                low = d;
                best = k;
            }
        }
        if low < 0.0 { best as i64 } else { -1 }
    }

    /// `light(tick)`: 1 at noon, 0 at midnight; 1 always without nights.
    pub fn light(&self, tick: i64) -> f64 {
        let r = &self.rules;
        if !r.night {
            return 1.0;
        }
        let t = tick as f64 * r.dt;
        np::clip(0.5 + 1.6 * np::sin(2.0 * std::f64::consts::PI * t * r.pace / r.day), 0.0, 1.0)
    }

    fn year_moments(&self) -> i64 {
        let r = &self.rules;
        ((r.year / r.pace / r.dt).round_ties_even() as i64).max(1)
    }

    /// `winter()`: whether the year is in its winter.
    pub fn winter(&self) -> bool {
        let r = &self.rules;
        if r.year <= 0.0 {
            return false;
        }
        let moments = self.year_moments();
        (self.tick + self.season_shift).rem_euclid(moments)
            >= ((1.0 - r.winter) * moments as f64).round_ties_even() as i64
    }

    /// `_regrow()`: the mean seconds a plant takes to bear again, shorter in rain, endless in a
    /// drought.
    pub fn regrow(&self) -> f64 {
        let r = &self.rules;
        let mut wait = r.regrow / r.pace;
        if self.tick < self.lush_until {
            wait *= 0.2;
        }
        if self.tick < self.dry_until {
            wait += (self.dry_until - self.tick) as f64 * r.dt;
        }
        wait
    }

    /// `_blocks()`: everything a body cannot pass, the rocks and then each stone on the
    /// ground, as places and radii.
    pub fn blocks(&self) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
        let (mut x, mut y, mut r) = (self.f("rock_x").to_vec(), self.f("rock_y").to_vec(), self.f("rock_r").to_vec());
        let (by, kind) = (self.i("item_by"), self.i("item_kind"));
        for h in 0..kind.len() {
            if by[h] < 0 && (kind[h] == PEBBLE || kind[h] == STONE) {
                x.push(self.f("item_x")[h]);
                y.push(self.f("item_y")[h]);
                r.push(consts::ITEM_RADIUS[kind[h] as usize]);
            }
        }
        (x, y, r)
    }

    /// `wake(slots)`: their next decision brought to the next moment.
    pub fn wake(&mut self, slots: &[usize]) {
        let soon = self.tick + 1;
        let next = self.i_mut("next_decide");
        for &s in slots {
            next[s] = next[s].min(soon);
        }
    }
}
