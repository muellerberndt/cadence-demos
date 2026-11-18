//! An animal's senses as its brain takes them (`wild/brain.py`): the colour of a thing, the thing
//! in focus and the nearest food in the body's frame, the eyes' retina, the cells the eyes see,
//! and one moment's senses by name laid into the columns its brain declares. The arithmetic is
//! the Python's, in its order; NumPy's reductions and the C library's functions go through
//! `cadence_core::np` (the platform's libm natively, musl's in the browser, as NumPy calls them
//! on each machine).

use cadence_core::np;
use cadence_core::parts::map::{self, Camera, Report};
use cadence_core::state::Error;
use std::f64::consts::PI;

pub const KIND_UNITS: usize = 4; // plant, animal, meat, rock
pub const HUE_UNITS: usize = 4;
pub const BEARINGS: usize = 8;
pub const DISTANCES: [f64; 4] = [0.7, 2.0, 5.0, 12.0];
pub const THING: usize = KIND_UNITS + HUE_UNITS + BEARINGS + 4;
/// An animal's look as the eyes take it (`rules.seen_looks`): hue2, pattern, body, ornament.
pub const LOOK_UNITS: usize = 4;
pub const SECTORS: usize = 8;
pub const CHANNELS: usize = 4;
pub const HOLDING: usize = 4;
pub const PLANT: i64 = 0;
pub const ANIMAL: i64 = 1;
pub const MEAT: i64 = 2;

/// NumPy's `%` of floats (`np.remainder`): C's `fmod`, moved by the divisor where the signs
/// differ, a zero carrying the divisor's sign.
#[inline]
pub fn remainder(a: f64, b: f64) -> f64 {
    let m = a % b;
    if b == 0.0 {
        return m;
    }
    if m != 0.0 {
        if (b < 0.0) != (m < 0.0) {
            m + b
        } else {
            m
        }
    } else {
        0.0f64.copysign(b)
    }
}

/// `wild.world.wrap`: an angle into [-pi, pi).
#[inline]
pub fn wrap(angle: f64) -> f64 {
    remainder(angle + PI, 2.0 * PI) - PI
}

/// `hue_code`: a hue as four tuned cells around the colour circle.
pub fn hue_code(hue: f64) -> [f64; HUE_UNITS] {
    let mut out = [0.0; HUE_UNITS];
    for (i, slot) in out.iter_mut().enumerate() {
        let centre = i as f64 / HUE_UNITS as f64;
        let d = remainder((hue - centre).abs(), 1.0);
        let x = np::minimum(d, 1.0 - d) / 0.14;
        *slot = np::exp(-0.5 * (x * x));
    }
    out
}

/// A thing read whole from the map (`Map.thing_at`), or the nearest food the eyes report.
#[derive(Clone, Debug, PartialEq)]
pub struct Thing {
    pub kind: i64,
    /// `values["hue"]`, where the thing carries one.
    pub hue: Option<Vec<f64>>,
    /// `values["look"]`, where the map carries looks.
    pub look: Option<Vec<f64>>,
    pub place: Vec<f64>,
    pub bearing: f64,
    pub distance: f64,
}

/// `thing_parts`: the thing as the brain's sense of it, in parts: what it is (kind and hue), its
/// look where the map carries looks, its bearing in eight tuned cells and its distance in four.
pub fn thing_parts(thing: &Thing) -> ([f64; KIND_UNITS + HUE_UNITS], Option<Vec<f64>>, [f64; BEARINGS], [f64; 4]) {
    let mut what = [0.0; KIND_UNITS + HUE_UNITS];
    what[thing.kind.rem_euclid(KIND_UNITS as i64) as usize] = 1.0;
    if let Some(hue) = &thing.hue {
        for (k, &h) in hue.iter().take(HUE_UNITS).enumerate() {
            what[KIND_UNITS + k] = np::clip(h, 0.0, 1.0);
        }
    }
    let look = thing.look.as_ref().map(|l| l.iter().map(|&v| np::clip(v, 0.0, 1.0)).collect());
    let mut bearing = [0.0; BEARINGS];
    for (k, slot) in bearing.iter_mut().enumerate() {
        let centre = -PI + (k as f64 + 0.5) * 2.0 * PI / BEARINGS as f64;
        let turn = wrap(thing.bearing - centre) / 0.5;
        *slot = np::exp(-0.5 * (turn * turn));
    }
    let d = if 0.05 > thing.distance { 0.05 } else { thing.distance }; // Python's max
    let mut distance = [0.0; 4];
    for (k, &scale) in DISTANCES.iter().enumerate() {
        let away = np::log(d / scale) / 0.6;
        distance[k] = np::exp(-0.5 * (away * away));
    }
    (what, look, bearing, distance)
}

/// `thing_code`: the thing as the brain's sense of it (kind, hue, its look where the map carries
/// looks, bearing in eight tuned cells, distance in four); zeros without one.
pub fn thing_code(thing: Option<&Thing>) -> Vec<f64> {
    let Some(thing) = thing else { return vec![0.0; THING] };
    let (what, look, bearing, distance) = thing_parts(thing);
    let mut out = what.to_vec();
    if let Some(look) = look {
        out.extend(look);
    }
    out.extend_from_slice(&bearing);
    out.extend_from_slice(&distance);
    out
}

/// `look_code`: an animal's look as the map's look units, each in 0 to 1: its markings' hue,
/// its pattern, its length over width (0.6 to 1.8) and its ornament.
pub fn look_code(look: &[f64]) -> [f64; LOOK_UNITS] {
    [np::clip(look[0], 0.0, 1.0), np::clip(look[1], 0.0, 1.0), np::clip((look[2] - 0.6) / 1.2, 0.0, 1.0),
     np::clip(look[3], 0.0, 1.0)]
}

/// `retina`: in each of eight sectors around the body the nearest thing a ray meets, as how near
/// it is and its colour (red against green, blue against yellow, lightness); the four channels
/// of the eight sectors side by side.
pub fn retina(near: &[f64], colour: &[f64], rays: &[f64], heading: f64) -> [f64; CHANNELS * SECTORS] {
    let mut out = [0.0; CHANNELS * SECTORS];
    let n = near.len();
    let sector: Vec<i64> = (0..n)
        .map(|j| {
            let off = wrap(rays[3 * j] - heading);
            ((off / (PI / 4.0)).round_ties_even() as i64).rem_euclid(SECTORS as i64)
        })
        .collect();
    for k in 0..SECTORS {
        let mut best: Option<usize> = None;
        for j in 0..n {
            if sector[j] == k as i64 && near[j] > 0.0 && best.is_none_or(|b| near[j] > near[b]) {
                best = Some(j);
            }
        }
        if let Some(b) = best {
            let (red, green, blue) = (colour[3 * b], colour[3 * b + 1], colour[3 * b + 2]);
            out[k] = near[b];
            out[SECTORS + k] = red - green;
            out[2 * SECTORS + k] = blue - 0.5 * (red + green);
            out[3 * SECTORS + k] = (red + green + blue) / 3.0;
        }
    }
    out
}

/// The eyes' rays at one moment (`report`'s `lit`): which places a ray of the body reaches.
#[derive(Clone, Debug)]
pub struct Rays<'a> {
    pub pose: [f64; 3],
    /// Rows of the ray's angle, its reach and its width.
    pub rays: &'a [f64],
}

impl Rays<'_> {
    /// Whether the eyes see each place (rows of x, y): `lit(points)`.
    pub fn lit(&self, places: &[[f64; 2]]) -> Vec<bool> {
        let n = self.rays.len() / 3;
        places
            .iter()
            .map(|p| {
                let (dx, dy) = (p[0] - self.pose[0], p[1] - self.pose[1]);
                let angle = np::atan2(dy, dx);
                let away = np::hypot(dx, dy);
                (0..n).any(|j| {
                    let r = &self.rays[3 * j..3 * j + 3];
                    wrap(angle - r[0]).abs() <= 0.5 * r[2] && away <= r[1]
                })
            })
            .collect()
    }
}

/// The eyes' rays as the map's camera.
impl Camera for Rays<'_> {
    fn lit(&mut self, places: &[[f64; 2]]) -> Result<Vec<bool>, Error> {
        Ok(Rays::lit(self, places))
    }
}

/// What the eyes report to the map (`report`): each thing's kind, place and, with a hue, its
/// hue's code.
#[derive(Clone, Debug, PartialEq)]
pub struct Sighting {
    pub kind: i64,
    pub place: [f64; 2],
    pub hue: Option<[f64; HUE_UNITS]>,
    /// An animal's look, where the map carries looks and the eyes see them.
    pub look: Option<[f64; LOOK_UNITS]>,
}

/// `report`'s reading of the eyes (rows of kind, x, y, hue, and with the world's rule seen_looks
/// an animal's look: ``width`` 8) and whether the map carries looks.
pub fn sightings(seen: &[f64], width: usize, looks: bool) -> Vec<Sighting> {
    seen.chunks_exact(width.max(4))
        .map(|row| Sighting {
            kind: row[0] as i64,
            place: [row[1], row[2]],
            hue: (row[3] >= 0.0).then(|| hue_code(row[3])),
            look: (looks && row[0] as i64 == ANIMAL && row.len() >= 4 + LOOK_UNITS).then(|| look_code(&row[4..8])),
        })
        .collect()
}

/// `report`'s reports as `Map.moment` takes them: what the eyes saw (sense 0), each with its hue's
/// code on the map's value units where it names a hue, then what the ears heard (sense 1), an
/// animal at each place. `groups` are the map's value groups on its units (Wild's map holds one,
/// the hue), `units` its kinds' units.
pub fn reports(seen: &[Sighting], heard: &[[f64; 2]], units: usize, groups: &[(usize, usize)])
               -> Result<Vec<Report>, Error> {
    let valued = groups.last().map_or(0, |g| g.1 - units);
    let kind = |k: i64| usize::try_from(k).map_err(|_| cadence_core::state::refused(&format!("no kind {k} on this map")));
    let mut out = Vec::with_capacity(seen.len() + heard.len());
    for s in seen {
        let (mut values, mut named) = (vec![0.0; valued], vec![false; valued]);
        if let Some(hue) = &s.hue {
            let &(a, b) = groups.first().ok_or_else(|| cadence_core::state::refused(
                "a report is a kind and a place; values take a map with values="))?;
            if b - a != HUE_UNITS {
                return Err(cadence_core::state::refused(&format!(
                    "a code of a group 'hue' on this map is {} amounts in 0 to 1, one for each of its units", b - a)));
            }
            values[a - units..b - units].copy_from_slice(hue);
            named[a - units..b - units].iter_mut().for_each(|f| *f = true);
        }
        if let Some(look) = &s.look {
            let &(a, b) = groups.get(1).ok_or_else(|| cadence_core::state::refused(
                "a code of a group 'look' on this map is 0 amounts in 0 to 1, one for each of its units"))?;
            if b - a != LOOK_UNITS {
                return Err(cadence_core::state::refused(&format!(
                    "a code of a group 'look' on this map is {} amounts in 0 to 1, one for each of its units", b - a)));
            }
            values[a - units..b - units].copy_from_slice(look);
            named[a - units..b - units].iter_mut().for_each(|f| *f = true);
        }
        out.push(Report { kind: kind(s.kind)?, place: s.place, sense: 0, values, named });
    }
    for p in heard {
        out.push(Report { kind: ANIMAL as usize, place: *p, sense: 1, values: vec![0.0; valued],
                          named: vec![false; valued] });
    }
    Ok(out)
}

/// A thing the map reads whole, as the senses take it: its first value group (Wild's hue) and,
/// on a map that carries looks, its second (the look).
pub fn thing_of(thing: map::Thing) -> Thing {
    let hue = thing.values.iter().take(HUE_UNITS).copied().collect();
    let look = (thing.values.len() >= HUE_UNITS + LOOK_UNITS)
        .then(|| thing.values[HUE_UNITS..HUE_UNITS + LOOK_UNITS].to_vec());
    Thing { kind: thing.kind as i64, hue: Some(hue), look, place: thing.place.to_vec(),
            bearing: thing.bearing, distance: thing.distance }
}

/// The nearest food the eyes report at this moment, as they judge its place (`food` before it
/// asks the map), or None where they report none.
pub fn food_seen(seen: &[f64], width: usize, pose: [f64; 3]) -> Option<Thing> {
    let rows: Vec<&[f64]> = seen
        .chunks_exact(width.max(4))
        .filter(|row| row[0] == PLANT as f64 || row[0] == MEAT as f64)
        .collect();
    if rows.is_empty() {
        return None;
    }
    let d: Vec<f64> = rows.iter().map(|row| np::hypot(row[1] - pose[0], row[2] - pose[1])).collect();
    let best = np::argmin(&d);
    let (kind, x, y, hue) = (rows[best][0], rows[best][1], rows[best][2], rows[best][3]);
    Some(Thing {
        kind: kind as i64,
        hue: Some(hue_code(hue).to_vec()),
        look: None,
        bearing: wrap(np::atan2(y - pose[1], x - pose[0]) - pose[2]),
        distance: d[best],
        place: vec![x, y],
    })
}

/// The nearest cell of food on the map's sheets (`food` when the eyes report none): `sheets`
/// gives each kind's sheet, plant first and meat second. The place to read whole, or None.
pub fn food_cell(sheets: &[Vec<f64>], centers: &[f64], pose: [f64; 3]) -> Option<[f64; 2]> {
    let mut best: Option<f64> = None;
    let mut near: Option<[f64; 2]> = None;
    for sheet in sheets {
        let cells: Vec<usize> = (0..sheet.len()).filter(|&c| sheet[c] > 0.0).collect();
        if cells.is_empty() {
            continue;
        }
        let d: Vec<f64> = cells
            .iter()
            .map(|&c| np::hypot(centers[2 * c] - pose[0], centers[2 * c + 1] - pose[1]))
            .collect();
        let at = np::argmin(&d);
        let least = d[at]; // `d.min()`: the first NaN where one is held, as argmin finds it
        if best.is_none() || least < best.unwrap() {
            best = Some(least);
            let c = cells[at];
            near = Some([centers[2 * c], centers[2 * c + 1]]);
        }
    }
    near
}

/// One sense's value: a row, or a sense with fields given field by field.
#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Row(Vec<f64>),
    Fields(Vec<(String, Vec<f64>)>),
}

/// One moment's senses by name, in the order `sensed` gives them.
pub type Observation = Vec<(String, Value)>;

/// The columns a sense takes in a brain's row: a run, or a run for each field.
#[derive(Clone, Debug, PartialEq)]
pub enum Span {
    Columns(usize, usize),
    Fields(Vec<(String, usize, usize)>),
}

/// The senses a brain declares (`brain.senses`), in the order of their columns, and the width
/// of its whole row (`brain.inputs`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Layout {
    pub inputs: usize,
    pub senses: Vec<(String, Span)>,
}

impl Layout {
    pub fn get(&self, name: &str) -> Option<&Span> {
        self.senses.iter().find(|(n, _)| n == name).map(|(_, s)| s)
    }

    /// `fitted`: the senses the brain declares, at the widths it declares.
    pub fn fitted(&self, observation: Observation) -> Observation {
        observation
            .into_iter()
            .filter(|(name, value)| match (self.get(name), value) {
                (Some(Span::Columns(a, b)), Value::Row(v)) => v.len() == b - a,
                (Some(Span::Fields(fields)), Value::Fields(given)) => fields.iter().all(|(f, a, b)| {
                    given.iter().find(|(g, _)| g == f).is_none_or(|(_, v)| v.len() == b - a)
                }),
                _ => false,
            })
            .collect()
    }

    /// The moment as the brain's whole row (what `Brain._sensed_rows` lays out before its
    /// records complete it): each sense in its columns, a silent sense zeros. `leave` names a
    /// sense left out.
    pub fn row(&self, observation: &Observation, leave: Option<&str>) -> Vec<f64> {
        let mut row = vec![0.0; self.inputs];
        for (name, value) in observation {
            if Some(name.as_str()) == leave {
                continue;
            }
            match (self.get(name), value) {
                (Some(Span::Columns(a, _)), Value::Row(v)) => row[*a..*a + v.len()].copy_from_slice(v),
                (Some(Span::Fields(fields)), Value::Fields(given)) => {
                    for (field, v) in given {
                        if let Some((_, a, _)) = fields.iter().find(|(f, _, _)| f == field) {
                            row[*a..*a + v.len()].copy_from_slice(v);
                        }
                    }
                }
                _ => {}
            }
        }
        row
    }
}

/// One animal's row of `world.Sensed`, as `wild.sim.requests` gives it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Request {
    pub uid: i64,
    pub near: Vec<f64>,
    /// Rows of red, green, blue, one a ray.
    pub colour: Vec<f64>,
    pub ears: Vec<f64>,
    pub heard: Vec<f64>,
    pub body: Vec<f64>,
    pub reward: f64,
    pub pose: [f64; 3],
    /// Rows of angle, reach, width, one a ray.
    pub rays: Vec<f64>,
    /// Rows of kind, x, y, hue, and with the world's rule seen_looks an animal's look (hue2,
    /// pattern, body, ornament; zeros for a thing): ``seen_width`` columns, 4 or 8.
    pub seen: Vec<f64>,
    pub seen_width: usize,
    /// Rows of x, y.
    pub sounds: Vec<f64>,
    pub holding: Vec<f64>,
    /// Watching (`rules.watching`): the action of a parent it sees, -1 for none, and the
    /// lesson's weight.
    pub observed: i64,
    pub observed_weight: f64,
    /// A word to say and the naming lesson (the scenarios taught_words and born_calls; empty for
    /// none): its notes, the probability it is said now (and the lesson's weight), whether a
    /// lesson goes with it (born calls: none).
    pub taught_say: Vec<i64>,
    pub taught_strength: f64,
    pub taught_lesson: bool,
    /// The listening lesson for a word heard (taught_words): the response's action, -1 for none,
    /// and its weight.
    pub taught_hear: i64,
    pub taught_listen: f64,
}

impl Request {
    /// A request's fields beyond the first rows' (the seen width, watching, a taught word) at
    /// their defaults.
    pub fn plain() -> Request {
        Request { seen_width: 4, observed: -1, taught_lesson: true, taught_hear: -1, ..Default::default() }
    }

    /// Whether a scenario gave this request a word or a lesson (``wild.sim``'s ``taught``).
    pub fn taught(&self) -> bool {
        !self.taught_say.is_empty() || self.taught_hear >= 0
    }
}

#[inline]
fn any(v: &[f64]) -> bool {
    v.iter().any(|&x| x != 0.0)
}

/// `sensed`: one moment's senses as the brain takes them, by name; a silent sense left out.
pub fn sensed(r: &Request, thing: Option<&Thing>, voice: Option<Vec<f64>>, meal: Option<&Thing>) -> Observation {
    let mut out: Observation = vec![
        ("eyes".into(), Value::Row(retina(&r.near, &r.colour, &r.rays, r.pose[2]).to_vec())),
        ("body".into(), Value::Row(r.body.clone())),
    ];
    if any(&r.ears) {
        out.push(("ears".into(), Value::Row(r.ears.clone())));
    }
    if any(&r.heard) {
        out.push(("heard".into(), Value::Row(r.heard.clone())));
    }
    if let Some(thing) = thing {
        out.push(("thing".into(), Value::Row(thing_code(Some(thing)))));
    }
    if let Some(meal) = meal {
        let (what, _, bearing, distance) = thing_parts(meal); // food has no look
        out.push(("food".into(), Value::Fields(vec![
            ("what".into(), what.to_vec()),
            ("bearing".into(), bearing.to_vec()),
            ("distance".into(), distance.to_vec()),
        ])));
    }
    if let Some(voice) = voice {
        out.push(("voice".into(), Value::Row(voice)));
    }
    let mut held = r.holding.clone();
    if held.len() > HOLDING {
        // a nut takes the fourth column, a medium stone's, which no body lifts
        let tail = np::sum(&held[3..]);
        held.truncate(3);
        held.push(tail);
    }
    if any(&held) {
        out.push(("holding".into(), Value::Row(held)));
    }
    out
}
