//! `wild/scenarios/taught_words.py` and `wild/scenarios/born_calls.py`: a word a concept for each
//! lineage and a name for each animal, both drawn from the world's seed; the concept salient for
//! an animal; the word each animal heard last (`World._hear`); and each request's word and lessons
//! (`requests`, which the Python runs in `Sim.begin` after the sense pass, in the rules' order of
//! the two scenarios). The state is `extra/talk/*`, a row a slot. Draws: none from the world's
//! generator (the words and names from generators of their own seeds).

use cadence_core::np;
use cadence_core::rng::Pcg64;

use super::super::consts::{ACTIONS, NOTES, SYLLABLES};
use super::super::rules::Scenario;
use super::super::sense::Taught;
use super::super::World;

/// `CONCEPTS`, then a name: the columns of `said_at` (`SAID`).
pub const CONCEPTS: [&str; 6] = ["food", "beast", "where", "here", "mate", "young"];
const SAID: usize = 7;
const NAME: usize = 6;

/// `RESPONSE`: the action an animal takes on hearing a concept's word (an index of `ACTIONS`).
fn response(concept: usize) -> i64 {
    let name = match concept {
        1 => "run",
        2 | NAME => "call",
        _ => "walk",
    };
    ACTIONS.iter().position(|&a| a == name).unwrap_or(0) as i64
}

const OWNER: &str = "extra/talk/owner";
const WORD: &str = "extra/talk/heard_word";
const FROM: &str = "extra/talk/heard_from";
const AT: &str = "extra/talk/heard_at";
const LISTENED: &str = "extra/talk/listened_at";
const SAID_AT: &str = "extra/talk/said_at";

/// `_words(seed, lineage)`: two syllables a concept, from NumPy's PCG64 seeded with
/// [seed, 4242, lineage], none twice.
pub fn words(seed: i64, lineage: i64) -> Vec<Vec<i64>> {
    let mut rng = Pcg64::from_entropy(&[seed as u64, 4242, lineage as u64]);
    let mut out: Vec<Vec<i64>> = Vec::new();
    for _ in CONCEPTS {
        loop {
            let w = vec![rng.integers(0, SYLLABLES), rng.integers(0, SYLLABLES)];
            if !out.contains(&w) {
                out.push(w);
                break;
            }
        }
    }
    out
}

/// `name_of(world, uid, lineage)`: an animal's signature word, never a word of its lineage's.
pub fn name_of(seed: i64, uid: i64, lineage: i64) -> Vec<i64> {
    let taken = words(seed, lineage);
    let mut rng = Pcg64::from_entropy(&[seed as u64, uid as u64, 77]);
    loop {
        let w = vec![rng.integers(0, SYLLABLES), rng.integers(0, SYLLABLES)];
        if !taken.contains(&w) {
            return w;
        }
    }
}

fn nearest(d: impl Iterator<Item = f64>) -> f64 {
    d.fold(f64::INFINITY, |m, v| if v < m { v } else { m })
}

impl World {
    /// `lineage_of`: the world's lineage tag (`extra/lineage/of`) where it keeps one, else the species.
    pub fn lineage_of(&self, slot: usize) -> i64 {
        if self.columns.contains_key("extra/lineage/of") && self.i("extra/lineage/of")[slot] >= 0 {
            self.i("extra/lineage/of")[slot]
        } else {
            self.i("species")[slot]
        }
    }

    /// Whether the world keeps the talk's state.
    pub fn talks(&self) -> bool {
        self.columns.contains_key(OWNER)
    }

    /// `_row`: the talk's row of ``slot`` its animal's (a slot a newborn took starts afresh).
    fn talk_row(&mut self, slot: usize) {
        let uid = self.i("uid")[slot];
        if self.i(OWNER)[slot] != uid {
            self.i_mut(OWNER)[slot] = uid;
            let n = NOTES as usize;
            self.i_mut(WORD)[slot * n..(slot + 1) * n].fill(-1);
            self.i_mut(FROM)[slot] = -1;
            self.i_mut(AT)[slot] = -1;
            self.i_mut(LISTENED)[slot] = -1;
            self.i_mut(SAID_AT)[slot * SAID..(slot + 1) * SAID].fill(-1);
        }
    }

    /// `heard`: the listeners ``who`` heard the word ``notes`` of the slot ``caller``.
    pub fn talk_heard(&mut self, who: &[usize], notes: &[i64], caller: usize) {
        let n = NOTES as usize;
        let word: Vec<i64> = notes.iter().copied().filter(|&v| v >= 0).take(n).collect();
        let from = self.i("uid")[caller];
        let tick = self.tick;
        for &s in who {
            self.talk_row(s);
            let row = &mut self.i_mut(WORD)[s * n..(s + 1) * n];
            row.fill(-1);
            row[..word.len()].copy_from_slice(&word);
            self.i_mut(FROM)[s] = from;
            self.i_mut(AT)[s] = tick;
        }
    }

    /// `heard_of`: the word an animal heard last, its speaker's uid and its moment.
    fn talk_heard_of(&mut self, slot: usize) -> Option<(Vec<i64>, i64, i64)> {
        self.talk_row(slot);
        let at = self.i(AT)[slot];
        if at < 0 {
            return None;
        }
        let n = NOTES as usize;
        let word = self.i(WORD)[slot * n..(slot + 1) * n].iter().copied().filter(|&v| v >= 0).collect();
        Some((word, self.i(FROM)[slot], at))
    }

    /// `concept_of`: what a word means to a listener of a lineage (an index of `CONCEPTS`, `NAME`
    /// for its own name), None for nothing.
    fn concept_of(&self, notes: &[i64], uid: i64, lineage: i64) -> Option<usize> {
        if let Some(c) = words(self.seed, lineage).iter().position(|w| w.as_slice() == notes) {
            return Some(c);
        }
        (name_of(self.seed, uid, lineage).as_slice() == notes).then_some(NAME)
    }

    fn slot_of_uid(&self, uid: i64) -> Option<usize> {
        let (alive, uids) = (self.b("alive"), self.i("uid"));
        (0..alive.len()).find(|&s| alive[s] && uids[s] == uid)
    }

    /// `salient`: the concept salient for an animal at this moment (an index of `CONCEPTS`, or
    /// `NAME` with the name), and its word.
    fn salient(&mut self, slot: usize, names: bool) -> Option<(usize, Vec<i64>)> {
        let lineage = self.lineage_of(slot);
        let vocab = words(self.seed, lineage);
        let uid = self.i("uid")[slot];
        let (x, y) = (self.f("x")[slot], self.f("y")[slot]);
        if self.columns.contains_key("extra/predators/x") {
            let (px, py) = (self.f("extra/predators/x"), self.f("extra/predators/y"));
            if !px.is_empty() && nearest(px.iter().zip(py).map(|(&a, &b)| np::hypot(a - x, b - y))) < 8.0 {
                return Some((1, vocab[1].clone()));
            }
        }
        if let Some((word, from, at)) = self.talk_heard_of(slot) {
            if self.tick - at <= self.rules.echo + 2 {
                let meaning = self.concept_of(&word, uid, lineage);
                let own_young = self.slot_of_uid(from).is_some_and(|c| self.i("parent")[c] == uid);
                if meaning == Some(NAME) || (meaning == Some(2) && own_young) {
                    return Some((3, vocab[3].clone()));
                }
            }
        }
        let (youth, dt, tick) = (self.youth(), self.rules.dt, self.tick);
        let (born, parent) = (self.i("born"), self.i("parent"));
        if parent[slot] >= 0 && ((tick - born[slot]) as f64) * dt < youth {
            if let Some(p) = self.slot_of_uid(parent[slot]) {
                if np::hypot(self.f("x")[p] - x, self.f("y")[p] - y) > 6.0 {
                    return Some((2, vocab[2].clone()));
                }
            }
        }
        let (alive, xs, ys) = (self.b("alive"), self.f("x"), self.f("y"));
        let mine: Vec<usize> = (0..alive.len())
            .filter(|&s| alive[s] && parent[s] == uid && ((tick - born[s]) as f64) * dt < youth).collect();
        if !mine.is_empty() {
            let d: Vec<f64> = mine.iter().map(|&s| np::hypot(xs[s] - x, ys[s] - y)).collect();
            let mut far = 0;  // the first of the farthest
            for (k, &v) in d.iter().enumerate() {
                if v > d[far] {
                    far = k;
                }
            }
            if names && d[far] > 6.0 {
                let s = mine[far];
                return Some((NAME, name_of(self.seed, self.i("uid")[s], self.lineage_of(s))));
            }
        }
        let (ripe, px, py) = (self.i("plant_ripe_at"), self.f("plant_x"), self.f("plant_y"));
        if nearest((0..ripe.len()).filter(|&k| ripe[k] <= tick).map(|k| np::hypot(px[k] - x, py[k] - y))) < 1.5 {
            return Some((0, vocab[0].clone()));
        }
        let mate = self.i("mate")[slot];
        if mate >= 0 && alive[mate as usize] && np::hypot(xs[mate as usize] - x, ys[mate as usize] - y) < 4.0 {
            return Some((4, vocab[4].clone()));
        }
        if !mine.is_empty() && nearest(mine.iter().map(|&s| np::hypot(xs[s] - x, ys[s] - y))) < 3.0 {
            return Some((5, vocab[5].clone()));
        }
        None
    }

    /// The scenarios' `requests` on a moment's due ``slots`` (`Sim.begin`, after the sense pass):
    /// each slot's word and lessons, in the rules' order of taught_words and born_calls; empty
    /// where the world has neither.
    pub fn talk_requests(&mut self, slots: &[i64]) -> Vec<Taught> {
        let scenarios: Vec<Scenario> = self.rules.scenarios.iter()
            .filter(|s| s.name == "taught_words" || s.name == "born_calls").cloned().collect();
        if scenarios.is_empty() || !self.talks() {
            return Vec::new();
        }
        let mut out = vec![Taught::default(); slots.len()];
        for cfg in &scenarios {
            let born = cfg.name == "born_calls";
            let again = (cfg.get("again") / self.rules.dt) as i64;
            let names = if born { cfg.get("signature") != 0.0 } else { cfg.get("names") != 0.0 };
            for (k, &slot) in slots.iter().enumerate() {
                let slot = slot as usize;
                let said = self.salient(slot, names);
                if born {
                    let Some((concept, word)) = said else { continue };
                    let kind = match concept {
                        1 => "alarm",
                        0 => "food",
                        2 | 3 => "contact",
                        NAME => "signature",
                        _ => continue,
                    };
                    let on = cfg.get(kind);
                    if on.is_nan() || on == 0.0 {
                        continue;
                    }
                    self.talk_row(slot);
                    let at = self.i(SAID_AT)[slot * SAID + concept];
                    if at >= 0 && self.tick - at < again {
                        continue;
                    }
                    self.i_mut(SAID_AT)[slot * SAID + concept] = self.tick;
                    out[k] = Taught { say: word, strength: cfg.get("drive"), lesson: false, hear: -1, listen: 0.0 };
                    continue;
                }
                let mut taught = Taught::default();
                let mut any = false;
                self.talk_row(slot);
                if let Some((concept, word)) = said {
                    let at = self.i(SAID_AT)[slot * SAID + concept];
                    if at < 0 || self.tick - at >= again {
                        self.i_mut(SAID_AT)[slot * SAID + concept] = self.tick;
                        taught.say = word;
                        taught.strength = cfg.get("strength");
                        any = true;
                    }
                }
                if let Some((word, _, at)) = self.talk_heard_of(slot) {
                    if at > self.i(LISTENED)[slot] {
                        self.i_mut(LISTENED)[slot] = at;
                        let uid = self.i("uid")[slot];
                        if let Some(meaning) = self.concept_of(&word, uid, self.lineage_of(slot)) {
                            taught.hear = response(meaning);
                            taught.listen = cfg.get("listen");
                            any = true;
                        }
                    }
                }
                if any {
                    out[k] = taught;
                }
            }
        }
        out
    }
}
