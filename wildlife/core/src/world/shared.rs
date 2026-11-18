//! What many phases share, beside `World`'s own reads: angles and hues (`wrap`, `circular`,
//! `rgb`), the items' arrays grown and cut (`_add_item`, `_remove_items`), and the genes a body
//! is born with and sees by (`genes._fit`, `genes.mutate`, `genes.eyes` with `World.eyes`'s
//! partners). The arithmetic is the Python's, in its order.

use cadence_core::np;
use cadence_core::rng::Pcg64;

use super::genes::{self, at, Kind, COUNT, EYES, RAYS};
use super::World;
use crate::senses::remainder;

const PI: f64 = std::f64::consts::PI;

/// `wrap(angle)`: an angle in [-pi, pi).
#[inline]
pub fn wrap(angle: f64) -> f64 {
    remainder(angle + PI, 2.0 * PI) - PI
}

/// `circular(a, b)`: the distance between two hues on the colour circle, 0 to 0.5.
#[inline]
pub fn circular(a: f64, b: f64) -> f64 {
    let d = remainder((a - b).abs(), 1.0);
    np::minimum(d, 1.0 - d)
}

/// `rgb(hue)`: a hue as red, green and blue (saturation 0.85, value 0.95).
pub fn rgb(hue: f64) -> [f64; 3] {
    let (s, v) = (0.85, 0.95);
    let h = remainder(hue, 1.0) * 6.0;
    let k = [remainder(5.0 + h, 6.0), remainder(3.0 + h, 6.0), remainder(1.0 + h, 6.0)];
    k.map(|k| v - v * s * np::clip(np::minimum(k, 4.0 - k), 0.0, 1.0))
}

/// The item arrays `_add_item` grows and `_remove_items` cuts, in their order.
pub const ITEM_ARRAYS: [&str; 14] = ["item_kind", "item_x", "item_y", "item_energy", "item_hue", "item_by",
                                     "item_ox", "item_oy", "item_vx", "item_vy", "item_at", "item_by_kick",
                                     "nut_first", "nut_at"];

impl World {
    /// `_add_item`: a thing on the ground (or held, where the caller says), its index.
    pub fn add_item(&mut self, kind: i64, x: f64, y: f64, energy: f64, hue: f64) -> usize {
        let tick = self.tick;
        self.f_mut("item_vx").push(0.0);
        self.f_mut("item_vy").push(0.0);
        self.i_mut("item_at").push(tick);
        self.i_mut("item_by_kick").push(-1);
        self.i_mut("nut_first").push(-1);
        self.i_mut("nut_at").push(0);
        self.i_mut("item_kind").push(kind);
        self.f_mut("item_x").push(x);
        self.f_mut("item_y").push(y);
        self.f_mut("item_energy").push(energy);
        self.f_mut("item_hue").push(hue);
        self.i_mut("item_by").push(-1);
        self.f_mut("item_ox").push(x);
        self.f_mut("item_oy").push(y);
        for name in ITEM_ARRAYS {
            let c = self.columns.get_mut(name).unwrap();
            c.shape[0] += 1;
        }
        self.i("item_kind").len() - 1
    }

    /// `_remove_items(gone)`: the items marked gone cut out; a body that held one holds nothing,
    /// one that held another holds it at its new index.
    pub fn remove_items(&mut self, gone: &[bool]) {
        if !gone.iter().any(|&g| g) {
            return;
        }
        let mut index = Vec::with_capacity(gone.len());
        let mut kept = -1i64;
        for &g in gone {
            if !g {
                kept += 1;
            }
            index.push(kept);
        }
        let holding = self.i_mut("holding");
        for h in holding.iter_mut() {
            if *h >= 0 {
                *h = if gone[*h as usize] { -1 } else { index[*h as usize] };
            }
        }
        for name in ITEM_ARRAYS {
            match &mut self.columns.get_mut(name).unwrap().data {
                super::Data::F64(v) => keep(v, gone),
                super::Data::I64(v) => keep(v, gone),
                super::Data::Bool(v) => keep(v, gone),
            }
            let n = gone.iter().filter(|&&g| !g).count();
            self.columns.get_mut(name).unwrap().shape[0] = n;
        }
    }
}

fn keep<T: Copy>(v: &mut Vec<T>, gone: &[bool]) {
    let mut k = 0;
    v.retain(|_| {
        let stay = !gone[k];
        k += 1;
        stay
    });
}

/// `genes._fit`: every gene inside its range, an angle wrapped, any other clipped.
pub fn fit(genome: &mut [f64]) {
    for (g, value) in genome.iter_mut().enumerate().take(COUNT) {
        *value = if genes::KIND[g] == Kind::Turn {
            genes::LOW[g] + remainder(*value - genes::LOW[g], genes::HIGH[g] - genes::LOW[g])
        } else {
            np::clip(*value, genes::LOW[g], genes::HIGH[g])
        };
    }
}

/// `genes.mutate(rng, genome, rate, genes=n, jump)`: each of the first `n` genes moved by its
/// step (``standard_normal(n)``), the wiring drawn anew at times (``random(n)`` twice); with
/// `jump`, each look among them jumps at that chance (``random(looks)`` twice); then fitted.
pub fn mutate(rng: &mut Pcg64, genome: &[f64], rate: f64, n: usize, jump: f64) -> Vec<f64> {
    let z: Vec<f64> = (0..n).map(|_| rng.standard_normal()).collect();
    let mut child: Vec<f64> = genome[..COUNT].to_vec();
    for g in 0..n {
        child[g] = genome[g] + rate * genes::STEP[g] * z[g];
    }
    let redraw: Vec<bool> = (0..n).map(|_| rng.random() < genes::REDRAW * rate).collect();
    let fresh: Vec<f64> = (0..n).map(|_| rng.random()).collect();
    for g in 0..n {
        if genes::KIND[g] == Kind::Draw {
            child[g] = if redraw[g] { fresh[g] } else { genome[g] };
        }
    }
    if jump > 0.0 {
        let looks: Vec<usize> = (0..n).filter(|&g| genes::LOOKS[g]).collect();
        let hit: Vec<bool> = looks.iter().map(|_| rng.random() < jump).collect();
        let new: Vec<f64> = looks.iter().map(|&g| genes::LOW[g] + (genes::HIGH[g] - genes::LOW[g]) * rng.random()).collect();
        for (k, &g) in looks.iter().enumerate() {
            if hit[k] {
                child[g] = new[k];
            }
        }
    }
    fit(&mut child);
    child
}

/// `World.eyes()`: each slot's eyes at the cap's shape (``genes.eyes``), slot by slot, rays
/// by ``RAYS``, eyes by ``EYES``; with each ray's partner, the reach of the widest other eye
/// whose field holds it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Eyes {
    pub angle: Vec<f64>,
    pub reach: Vec<f64>,
    pub eye: Vec<i64>,
    pub used: Vec<bool>,
    pub spacing: Vec<f64>,
    pub face: Vec<f64>,
    pub width: Vec<f64>,
    pub range: Vec<f64>,
    pub has: Vec<bool>,
    pub count: Vec<i64>,
    pub partner: Vec<f64>,
}

/// One genome's eyes before their rays (``genes.eyes``'s ``count``, and each eye's ``face``,
/// ``width``, ``range`` and whether it ``has`` it): what `World::eyes` casts the rays from, and
/// what the energy budget pays for.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EyeFields {
    pub count: i64,
    pub face: [f64; EYES],
    pub width: [f64; EYES],
    pub range: [f64; EYES],
    pub has: [bool; EYES],
}

/// A genome's row's eyes before their rays.
pub fn eye_fields(g: &[f64]) -> EyeFields {
    let count = np::clip(g[at::EYES].round_ties_even(), 1.0, EYES as f64) as i64;
    EyeFields {
        count,
        face: std::array::from_fn(|i| g[at::EYE0_FACE + 3 * i]),
        width: std::array::from_fn(|i| g[at::EYE0_WIDTH + 3 * i]),
        range: std::array::from_fn(|i| g[at::EYE0_RANGE + 3 * i]),
        has: std::array::from_fn(|i| (i as i64) < count),
    }
}

/// `genes.value(row, gene)`: a gene of one genome's row, a whole gene rounded (`np.rint`), as
/// `World::gene` reads it.
#[inline]
pub fn value(row: &[f64], gene: usize) -> f64 {
    let v = row[gene];
    if genes::KIND[gene] == Kind::Whole { v.round_ties_even() } else { v }
}

impl World {
    /// `gene_draws()`: the genes a birth draws and mutates (all with `v2_genes`, else those
    /// before v2).
    pub fn gene_draws(&self) -> usize {
        if self.rules.v2_genes { COUNT } else { genes::V1 }
    }

    /// `youth()` (v2): the seconds a young one is young (its filial drive, its watching):
    /// ``youth_span``, else its maturity, by the world's pace.
    pub fn youth(&self) -> f64 {
        let r = &self.rules;
        (if r.youth_span > 0.0 { r.youth_span } else { r.maturity }) / r.pace
    }

    /// `_mutate(genome)`: `genes.mutate` with the world's rate, its genes drawn and its jump.
    pub fn mutate_genome(&mut self, genome: &[f64]) -> Vec<f64> {
        let (rate, n) = (self.rules.mutation, self.gene_draws());
        let jump = if self.rules.v2_genes { self.rules.look_jump } else { 0.0 };
        mutate(&mut self.rng, genome, rate, n, jump)
    }

    /// The eyes as `World.eyes()` keeps them: worked out once and kept until a birth.
    pub fn kept_eyes(&mut self) -> std::sync::Arc<Eyes> {
        if self.eyes_kept.is_none() {
            self.eyes_kept = Some(std::sync::Arc::new(self.eyes()));
        }
        self.eyes_kept.clone().unwrap()
    }

    pub fn eyes(&self) -> Eyes {
        let genome = self.f("genome");
        let n = genome.len() / COUNT;
        let mut e = Eyes::default();
        for s in 0..n {
            let g = &genome[s * COUNT..(s + 1) * COUNT];
            let EyeFields { count, face, width, range, has } = eye_fields(g);
            let per = RAYS as i64 / count;
            for j in 0..RAYS as i64 {
                let eye = (j / per).min(EYES as i64 - 1);
                let used = j < per * count;
                let within = j - eye * per;
                let share = (within as f64 + 0.5) / per as f64 - 0.5;
                let k = eye as usize;
                let angle = face[k] + share * width[k];
                e.angle.push(angle);
                e.reach.push(if used { range[k] } else { 0.0 });
                e.eye.push(eye);
                e.used.push(used);
                e.spacing.push(width[k] / per as f64);
                let mut partner = 0.0f64;
                for (i, (&f, (&w, &r))) in face.iter().zip(width.iter().zip(range.iter())).enumerate() {
                    let has = (i as i64) < count;
                    let inside = wrap(angle - f).abs() < 0.5 * w && has;
                    let v = if inside && i as i64 != eye { r } else { 0.0 };
                    partner = np::maximum(partner, v);
                }
                e.partner.push(partner);
            }
            e.face.extend(face);
            e.width.extend(width);
            e.range.extend(range);
            e.has.extend(has);
            e.count.push(count);
        }
        e
    }
}

/// Python's ``round(x, d)``: the decimal nearest ``x`` with ``d`` digits after the point (ties to
/// even, on the float's exact value), as a float; Rust's fixed formatting rounds as Python does
/// (checked on 792k values at ``d`` = 2 and 3, the sixteenths' ties and -0.0 among them).
pub fn round_to(x: f64, d: usize) -> f64 {
    if !x.is_finite() {
        return x;
    }
    format!("{x:.d$}").parse().unwrap_or(x)
}

/// The sign arrays `_unsign` cuts, in their order (``sign_word`` holds ``NOTES`` a sign).
pub const SIGN_ARRAYS: [&str; 6] = ["sign_x", "sign_y", "sign_word", "sign_by", "sign_at", "sign_until"];

impl World {
    /// `np.append(a, v)` of a float64 array (one dimension).
    pub fn push_f(&mut self, name: &str, v: f64) {
        self.f_mut(name).push(v);
        self.columns.get_mut(name).unwrap().shape[0] += 1;
    }

    /// `np.append(a, v)` of an int64 array (one dimension).
    pub fn push_i(&mut self, name: &str, v: i64) {
        self.i_mut(name).push(v);
        self.columns.get_mut(name).unwrap().shape[0] += 1;
    }

    /// `np.append(a, v)` of a bool array (one dimension).
    pub fn push_b(&mut self, name: &str, v: bool) {
        self.b_mut(name).push(v);
        self.columns.get_mut(name).unwrap().shape[0] += 1;
    }

    /// `np.concatenate([a, row[None]])` of an int64 array of rows (``sign_word``).
    pub fn push_row_i(&mut self, name: &str, row: &[i64]) {
        self.i_mut(name).extend_from_slice(row);
        self.columns.get_mut(name).unwrap().shape[0] += 1;
    }

    /// `_unsign(k, why)`: sign ``k`` gone, the event logged.
    pub fn unsign(&mut self, k: usize, why: &str) {
        self.log.event(vec![("what", serde_json::json!("unsign")), ("why", serde_json::json!(why)),
                            ("by", serde_json::json!(self.i("sign_by")[k])),
                            ("x", serde_json::json!(self.f("sign_x")[k])), ("y", serde_json::json!(self.f("sign_y")[k]))]);
        for name in SIGN_ARRAYS {
            let c = self.columns.get_mut(name).unwrap();
            let row: usize = c.shape[1..].iter().product::<usize>().max(1);
            match &mut c.data {
                super::Data::F64(v) => { v.drain(k * row..(k + 1) * row); }
                super::Data::I64(v) => { v.drain(k * row..(k + 1) * row); }
                super::Data::Bool(v) => { v.drain(k * row..(k + 1) * row); }
            }
            c.shape[0] -= 1;
        }
    }

    /// `knock(x, y, reach, by)`: every sign within ``reach`` of a place knocked over, the last
    /// first.
    pub fn knock(&mut self, x: f64, y: f64, reach: f64, by: &str) {
        let (sx, sy) = (self.f("sign_x").to_vec(), self.f("sign_y").to_vec());
        for k in (0..sx.len()).rev() {
            if np::hypot(sx[k] - x, sy[k] - y) < reach {
                self.unsign(k, by);
            }
        }
    }

    /// `_may_bite(slot, plant)`: the scenarios' bite hooks, in the rules' order; only
    /// ``two_to_open`` holds one (a shut plant opens to a second biter within ``window``).
    pub fn may_bite(&mut self, slot: usize, plant: usize) -> bool {
        let names: Vec<(String, f64)> = self.rules.scenarios.iter()
            .map(|s| (s.name.clone(), s.cfg.get("window").copied().unwrap_or(f64::NAN))).collect();
        for (name, window) in names {
            if name != "two_to_open" {
                continue;
            }
            if !self.b("extra/two_to_open/shut")[plant] {
                continue;
            }
            let window = (window / self.rules.dt) as i64;
            let (first, at) = (self.i("extra/two_to_open/first")[plant], self.i("extra/two_to_open/at")[plant]);
            if first >= 0 && first != slot as i64 && self.tick - at <= window {
                continue;  // a second animal: it opens
            }
            let tick = self.tick;
            self.i_mut("extra/two_to_open/first")[plant] = slot as i64;
            self.i_mut("extra/two_to_open/at")[plant] = tick;
            return false;
        }
        true
    }
}
