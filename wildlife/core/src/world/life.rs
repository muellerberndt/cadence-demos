//! Phase life (`World._phase_life`, R3.7): deaths in their order (`_die`), courtships and their
//! young (`_mating`, `_bear_pair`), budding (`_breed`), each species' floor (`_reseed`), and
//! meat eaten up or old removed; with what births share, a free place (`_free_place`) and a
//! young one in a free slot (`_bear`). The arithmetic and the draws are the Python's, in its
//! order (the step's docstring lists the draws).

use cadence_core::np;
use cadence_core::state::Error;
use serde_json::{json, Map, Value};

use super::bites::{py_max, py_min, SURE};
use super::consts::{MATE, NOTES, REST, RUN, SYLLABLES};
use super::ear::spell;
use super::genes::{self, at, Kind, COUNT};
use super::step::Scratch;
use super::{Rules, World};

const PI: f64 = std::f64::consts::PI;

/// `World._phase_life`.
pub fn life(world: &mut World, m: &mut Option<Scratch>) -> Result<(), Error> {
    let m = m.as_ref().ok_or_else(|| Error::Missing("the scratch movement leaves".into()))?;
    let slots: Vec<usize> = m.slots.iter().map(|&s| s as usize).collect();
    let actions = &m.actions;
    let r = world.rules.clone();
    // deaths: bites, hunger, then age
    let killed: Vec<usize> = {
        let life = world.f("life");
        slots.iter().copied().filter(|&s| life[s] <= 0.0).collect()
    };
    for s in killed {
        if world.b("alive")[s] {
            world.die(s, "killed");
        }
    }
    let hungry: Vec<usize> = {
        let (energy, alive) = (world.f("energy"), world.b("alive"));
        slots.iter().copied().filter(|&s| energy[s] <= 0.0 && alive[s]).collect()
    };
    for s in hungry {
        let cause = if world.i("sick_until")[s] > world.tick { "poisoned" } else { "starved" };
        world.die(s, cause);
    }
    let old: Vec<usize> = {
        let (alive, dies) = (world.b("alive"), world.i("dies"));
        slots.iter().copied().filter(|&s| alive[s] && dies[s] <= world.tick).collect()
    };
    for s in old {
        world.die(s, "old age");
    }
    // births: two that mate bear young together; a fed body with no fed partner within reach
    // bears young alone (budding)
    if r.breeding {
        mating(world, &slots, actions, &r);
        if r.budding {
            for &s in &slots {
                if world.b("alive")[s] && world.i("mate")[s] < 0 {
                    breed(world, s, &r);
                }
            }
        }
    }
    if r.reseed > 0 {
        if r.hunters > 0 {  // each species its own floor
            for kind in [0i64, 1] {
                let (alive, species) = (world.b("alive"), world.i("species"));
                let count = (0..alive.len()).filter(|&s| alive[s] && species[s] == kind).count();
                if (count as i64) < r.floor {
                    reseed(world, Some(kind), &r);
                }
            }
        } else if (world.alive_count() as i64) < r.floor {
            reseed(world, None, &r);
        }
    }
    if r.census > 0.0 && world.tick % 1i64.max((r.census / r.dt).round_ties_even() as i64) == 0 {
        census(world, &r);
    }
    // meat that is eaten up or old is gone
    let tick = world.tick;
    let keep: Vec<bool> = world.f("meat_energy").iter().zip(world.i("meat_until"))
        .map(|(&e, &u)| e > 1e-9 && u > tick).collect();
    if !keep.iter().all(|&k| k) {
        let kept = |v: &[f64]| -> Vec<f64> { v.iter().zip(&keep).filter(|(_, &k)| k).map(|(&x, _)| x).collect() };
        let (mx, my, me) = (kept(world.f("meat_x")), kept(world.f("meat_y")), kept(world.f("meat_energy")));
        let mu: Vec<i64> = world.i("meat_until").iter().zip(&keep).filter(|(_, &k)| k).map(|(&x, _)| x).collect();
        world.set_f("meat_x", mx);
        world.set_f("meat_y", my);
        world.set_f("meat_energy", me);
        world.set_i("meat_until", mu);
    }
    Ok(())
}

impl World {
    /// ``alive.sum()``.
    pub fn alive_count(&self) -> usize {
        self.b("alive").iter().filter(|&&a| a).count()
    }

    /// `_held(genome)`: the genes the rules fix, at their values.
    pub fn held(&self, genome: &mut [f64]) {
        for (name, &value) in &self.rules.fixed {
            if let Some(g) = genes::NAMES.iter().position(|n| n == name) {
                genome[g] = value;
            }
        }
    }

    /// `_free_place(near, room)`: a place clear of rocks and stones, with ``room`` beside every
    /// living body: the first of up to 60 drawn (anywhere, or at an angle and a distance from
    /// ``near``); where none is, the drawn place with the most room.
    pub fn free_place(&mut self, near: Option<(f64, f64)>, room: f64) -> (f64, f64) {
        let (w, h) = (self.rules.width, self.rules.height);
        let (bx, by, br) = self.blocks();
        let reach: Vec<f64> = br.iter().map(|&r| (r + 0.65) * (r + 0.65)).collect();
        let living = self.living();
        let radius: Vec<f64> = living.iter().map(|&s| self.radius(s)).collect();
        let mut best: Option<(f64, f64)> = None;
        let mut most = f64::NEG_INFINITY;
        for _ in 0..60 {
            let (x, y) = match near {
                None => {
                    let x = 1.0 + self.rng.random() * (w - 2.0);
                    let y = 1.0 + self.rng.random() * (h - 2.0);
                    (x, y)
                }
                Some((nx, ny)) => {
                    let a = self.rng.random() * 2.0 * PI;
                    let d = 0.8 + 1.2 * self.rng.random();
                    (nx + d * np::cos(a), ny + d * np::sin(a))
                }
            };
            if !(0.6 < x && x < w - 0.6 && 0.6 < y && y < h - 0.6) {
                continue;
            }
            if !self.on_land(x, y) {
                // a scenario's ground no body is put on (the sea)
                continue;
            }
            let clear = (0..bx.len()).all(|k| {
                let (dx, dy) = (x - bx[k], y - by[k]);
                dx * dx + dy * dy >= reach[k]
            });
            if !clear {
                continue;
            }
            if !living.is_empty() {
                let (px, py) = (self.f("x"), self.f("y"));
                let mut gap = f64::NAN;
                for (i, &s) in living.iter().enumerate() {
                    let g = np::hypot(x - px[s], y - py[s]) - radius[i];
                    gap = if i == 0 { g } else { np::minimum(gap, g) };
                }
                if gap < room {
                    if gap > most {
                        best = Some((x, y));
                        most = gap;
                    }
                    continue;
                }
            }
            return (x, y);
        }
        if let Some(b) = best {
            return b;
        }
        near.unwrap_or((w / 2.0, h / 2.0))
    }

    /// `_bear`: a new animal of ``species`` in the first free slot; gives its slot.
    #[allow(clippy::too_many_arguments)]
    pub fn bear(&mut self, genome: &[f64], place: (f64, f64), kind: i64, parent: i64, family: i64,
                generation: i64, energy: f64, species: i64) -> usize {
        let slot = self.b("alive").iter().position(|&a| !a).expect("a free slot");
        let tick = self.tick;
        let (lifespan, pace, dt, health, care) = (self.rules.lifespan, self.rules.pace, self.rules.dt,
                                                  self.rules.health, self.rules.care);
        self.i_mut("species")[slot] = species;
        if self.columns.contains_key("extra/census/clade") {  // a young one is of its bearer's clade
            let bearer = if parent >= 0 {
                let (alive, uid) = (self.b("alive"), self.i("uid"));
                (0..alive.len()).find(|&k| alive[k] && uid[k] == parent)
            } else {
                None
            };
            let clade = bearer.map_or(-1, |k| self.i("extra/census/clade")[k]);
            self.i_mut("extra/census/clade")[slot] = clade;
        }
        if self.columns.contains_key("extra/lineage/of") {  // a young one is of its bearer's lineage
            let bearer = if parent >= 0 {
                let (alive, uid) = (self.b("alive"), self.i("uid"));
                (0..alive.len()).find(|&k| alive[k] && uid[k] == parent)
            } else {
                None
            };
            let lineage = bearer.map_or(-1, |k| self.i("extra/lineage/of")[k]);
            self.i_mut("extra/lineage/of")[slot] = lineage;
        }
        if self.columns.contains_key("extra/tally/young") {  // its own tallies from nothing; one more young for its bearer
            let bearer = if parent >= 0 {
                let (alive, uid) = (self.b("alive"), self.i("uid"));
                (0..alive.len()).find(|&k| alive[k] && uid[k] == parent)
            } else {
                None
            };
            if let Some(k) = bearer {
                self.i_mut("extra/tally/young")[k] += 1;
            }
            self.i_mut("extra/tally/young")[slot] = 0;
            self.i_mut("extra/tally/kills")[slot] = 0;
            self.i_mut("extra/tally/by")[slot] = -1;
        }
        self.b_mut("alive")[slot] = true;
        let uid = self.next_uid;
        self.i_mut("uid")[slot] = uid;
        self.next_uid += 1;
        self.i_mut("parent")[slot] = parent;
        self.i_mut("family")[slot] = family;
        self.i_mut("generation")[slot] = generation;
        self.i_mut("mind")[slot] = kind;
        self.f_mut("genome")[slot * COUNT..(slot + 1) * COUNT].copy_from_slice(&genome[..COUNT]);
        self.eyes_kept = None;  // `self._eyes = {}`
        self.f_mut("x")[slot] = place.0;
        self.f_mut("y")[slot] = place.1;
        self.f_mut("heading")[slot] = self.rng.random() * 2.0 * PI - PI;
        self.f_mut("speed")[slot] = 0.0;
        self.f_mut("energy")[slot] = energy;
        self.i_mut("born")[slot] = tick;
        let life = lifespan * (0.85 + 0.3 * self.rng.random()) / pace;
        self.i_mut("dies")[slot] = tick + (life / dt) as i64;
        self.i_mut("last_birth")[slot] = tick;
        for name in ["hurt", "bump", "fed", "records"] {
            self.f_mut(name)[slot] = 0.0;
        }
        self.b_mut("cloned")[slot] = false;
        self.i_mut("held_until")[slot] = 0;
        self.f_mut("impress")[slot] = 0.0;
        self.i_mut("impress_by")[slot] = -1;
        row_fill_i(self, "said", slot, -1);
        self.i_mut("marked_at")[slot] = -1;
        self.f_mut("life")[slot] = health * genome[at::SIZE];
        self.f_mut("joy")[slot] = 0.0;
        self.i_mut("mate")[slot] = -1;
        self.i_mut("mate_until")[slot] = 0;
        self.i_mut("parent2")[slot] = -1;
        self.f_mut("urge")[slot] = 0.0;
        self.i_mut("holding")[slot] = -1;
        self.i_mut("action")[slot] = REST;
        self.i_mut("decided_at")[slot] = tick;
        self.i_mut("next_decide")[slot] = tick;
        self.i_mut("hold")[slot] = 1;
        if self.i("sound_slot").contains(&(slot as i64)) {
            let kept: Vec<bool> = self.i("sound_slot").iter().map(|&s| s != slot as i64).collect();
            let keep_i = |v: &[i64]| -> Vec<i64> { v.iter().zip(&kept).filter(|(_, &k)| k).map(|(&x, _)| x).collect() };
            let keep_f = |v: &[f64]| -> Vec<f64> { v.iter().zip(&kept).filter(|(_, &k)| k).map(|(&x, _)| x).collect() };
            let (ss, sx, sy) = (keep_i(self.i("sound_slot")), keep_f(self.f("sound_x")), keep_f(self.f("sound_y")));
            self.set_i("sound_slot", ss);
            self.set_f("sound_x", sx);
            self.set_f("sound_y", sy);
        }
        self.i_mut("sick_until")[slot] = 0;
        row_fill_i(self, "calling", slot, -1);
        self.i_mut("call_at")[slot] = 0;
        let width = self.shape("echo")[1];
        self.f_mut("echo")[slot * width..(slot + 1) * width].fill(0.0);
        self.i_mut("echo_until")[slot] = 0;
        self.f_mut("eaten")[slot] = 0.0;
        if care > 0.0 && parent >= 0 {
            self.log.add("young_born", 1);
        }
        self.log.event(vec![("what", json!("birth")), ("uid", json!(uid)), ("parent", json!(parent)),
                            ("slot", json!(slot)), ("x", json!(place.0)), ("y", json!(place.1))]);
        self.log.add("births", 1);
        slot
    }

    /// `_die`: a body dies where it is; what it held falls, its partner is free, meat is left.
    pub fn die(&mut self, slot: usize, cause: &str) {
        let r = &self.rules;
        let (care, dt, meat, meat_lasts, pace) = (r.care, r.dt, r.meat, r.meat_lasts, r.pace);
        let tick = self.tick;
        if care > 0.0 && self.young(slot) {
            self.log.add("young_died", 1);
        }
        self.b_mut("alive")[slot] = false;
        let h = self.i("holding")[slot];
        if h >= 0 {  // what it held falls where it dies
            self.i_mut("item_by")[h as usize] = -1;
            self.i_mut("holding")[slot] = -1;
        }
        self.log.died(cause);
        let age = ((tick - self.i("born")[slot]) as f64) * dt;
        self.log.age(age);
        if self.columns.contains_key("extra/tally/by") && cause == "killed" && self.i("extra/tally/by")[slot] >= 0 {
            // the killer's kill
            let by = self.i("extra/tally/by")[slot];
            let (alive, uid) = (self.b("alive"), self.i("uid"));
            if let Some(k) = (0..alive.len()).find(|&k| alive[k] && uid[k] == by) {
                self.i_mut("extra/tally/kills")[k] += 1;
            }
        }
        let (x, y) = (self.f("x")[slot], self.f("y")[slot]);
        self.log.event(vec![("what", json!("death")), ("uid", json!(self.i("uid")[slot])), ("cause", json!(cause)),
                            ("heading", json!(self.f("heading")[slot])), ("slot", json!(slot)),
                            ("x", json!(x)), ("y", json!(y)), ("age", json!(age))]);
        let left = meat * self.store(slot) + 0.5 * py_max(0.0, self.f("energy")[slot]);
        let mate = self.i("mate")[slot];
        if mate >= 0 {
            self.i_mut("mate")[mate as usize] = -1;
            self.i_mut("mate")[slot] = -1;
        }
        self.push_f("meat_x", x);
        self.push_f("meat_y", y);
        self.push_f("meat_energy", left);
        self.push_i("meat_until", tick + (meat_lasts / pace / dt) as i64);
    }

    /// `kin(a, b)`: the mean of each gene's difference over its range.
    pub fn kin(&self, a: usize, b: usize) -> f64 {
        let g = self.f("genome");
        let d: Vec<f64> = (0..self.gene_draws())
            .map(|k| (g[a * COUNT + k] - g[b * COUNT + k]).abs() / (genes::HIGH[k] - genes::LOW[k]))
            .collect();
        np::mean(&d)
    }

    fn genome_of(&self, slot: usize) -> Vec<f64> {
        self.f("genome")[slot * COUNT..(slot + 1) * COUNT].to_vec()
    }

    /// The last event's ``partner``, set after a birth.
    fn partner_of_last(&mut self, partner: i64) {
        if let Some(Value::Object(map)) = self.log.events.last_mut() {
            map.insert("partner".into(), json!(partner));
        }
    }
}

fn row_fill_i(world: &mut World, name: &str, slot: usize, v: i64) {
    let width = world.shape(name)[1];
    world.i_mut(name)[slot * width..(slot + 1) * width].fill(v);
}

/// `_mating`: courtships broken by running, the pairs whose courtship ends bear young, the
/// urge, and new courtships asked and joined.
fn mating(world: &mut World, slots: &[usize], actions: &[i64], r: &Rules) {
    let dt = r.dt;
    let cap = world.b("alive").len();
    let mut act = vec![i64::MIN; cap];
    for (&s, &a) in slots.iter().zip(actions) {
        act[s] = a;
    }
    // running away breaks a courtship off
    let courting: Vec<usize> = {
        let mate = world.i("mate");
        slots.iter().copied().filter(|&s| mate[s] >= 0).collect()
    };
    for s in courting {
        let other = world.i("mate")[s];
        if other >= 0 && (act[s] == RUN || act[other as usize] == RUN) {
            world.i_mut("mate")[s] = -1;
            world.i_mut("mate")[other as usize] = -1;
            world.log.add("broken", 1);
        }
    }
    let tick = world.tick;
    let ending: Vec<usize> = {
        let (mate, until) = (world.i("mate"), world.i("mate_until"));
        slots.iter().copied().filter(|&s| mate[s] >= 0 && until[s] <= tick).collect()
    };
    for s in ending {
        let other = world.i("mate")[s];
        if other < 0 || (s as i64 > other && world.i("mate")[other as usize] == s as i64 && world.b("alive")[other as usize]) {
            continue;  // the pair is born once, from its lower slot
        }
        bear_pair(world, s, other as usize, r);
    }
    let mut free = Vec::new();
    let mut asking: Vec<usize> = Vec::new();
    let (born, energy, mate, alive) = (world.i("born"), world.f("energy"), world.i("mate"), world.b("alive"));
    for (b, &s) in slots.iter().enumerate() {
        let grown = ((tick - born[s]) as f64) * dt >= maturity_of(world, r, s);
        if grown && mate[s] < 0 && alive[s] && energy[s] >= r.mate_at * world.store(s) && unharmed(world, s) {
            free.push(s);
            if actions[b] == MATE {
                asking.push(s);
            }
        }
    }
    // the mating urge: it grows while a grown, fed body touches a partner of its kind
    for &s in slots {
        world.f_mut("urge")[s] *= 0.98;
    }
    if free.len() > 1 {
        let (px, py, mind) = (world.f("x"), world.f("y"), world.i("mind"));
        let pr: Vec<f64> = free.iter().map(|&s| world.radius(s)).collect();
        let touching: Vec<usize> = (0..free.len()).filter(|&i| {
            (0..free.len()).any(|j| {
                if i == j || mind[free[i]] != mind[free[j]] {
                    return false;
                }
                let reach = pr[i] + pr[j] + r.contact;
                let dx = px[free[i]] - px[free[j]];
                if dx.abs() > reach * SURE {
                    return false;  // surely out of reach: hypot is never under a side
                }
                np::hypot(dx, py[free[i]] - py[free[j]]) <= reach
            })
        }).map(|i| free[i]).collect();
        if !touching.is_empty() {
            for &t in &touching {
                let lust = world.gene(t, at::LUST);
                world.f_mut("urge")[t] += dt * lust;
            }
            let draws: Vec<f64> = touching.iter().map(|_| world.rng.random()).collect();
            for (k, &t) in touching.iter().enumerate() {
                if draws[k] < world.f("urge")[t] * dt {
                    asking.push(t);
                    world.f_mut("urge")[t] = 0.0;
                }
            }
        }
    }
    asking.sort_unstable();
    asking.dedup();
    for a in asking {
        if world.i("mate")[a] >= 0 {
            continue;
        }
        let others: Vec<usize> = free.iter().copied()
            .filter(|&o| o != a && world.i("mind")[o] == world.i("mind")[a] && world.i("mate")[o] < 0).collect();
        if others.is_empty() {
            continue;
        }
        let ra = world.radius(a);
        let (xa, ya) = (world.f("x")[a], world.f("y")[a]);
        let mut close = Vec::new();
        let mut dist = Vec::new();
        for &o in &others {
            let d = np::hypot(world.f("x")[o] - xa, world.f("y")[o] - ya);
            if d <= world.radius(o) + ra + r.contact {
                close.push(o);
                dist.push(d);
            }
        }
        for k in argsort(&dist) {
            let b = close[k];
            if world.kin(a, b) > r.kin || world.i("species")[a] != world.i("species")[b] {
                continue;
            }
            if !r.species_mate && lineages_apart(world, a, b) {  // two species: no young
                world.log.add("refused", 1);
                refused(world, a, b, "species", r);
                break;
            }
            if r.mate_distance > 0.0 {  // a genome too far bears no young with it
                let chance = compatible(world, a, b, r);
                if chance < 1.0 && world.rng.random() >= chance {
                    world.log.add("refused", 1);
                    refused(world, a, b, "incompatible", r);
                    break;
                }
            }
            let level = py_min(1.0, world.f("energy")[b] / world.store(b));
            let choosy = world.gene(b, at::CHOOSY);
            let taken = if world.i("impress_by")[b] == world.i("uid")[a] {
                py_min(1.0, world.f("impress")[b] / 2.0)
            } else {
                0.0
            };
            let (draw, willing) = (world.rng.random(), world.gene(b, at::WILLING) * level);
            if draw >= willing * (1.0 - choosy + choosy * taken) {
                world.log.add("refused", 1);
                refused(world, a, b, if draw < willing { "choosy" } else { "unwilling" }, r);
                break;
            }
            let court = 0.5 * (world.gene(a, at::COURT) + world.gene(b, at::COURT));
            let until = tick + 1i64.max((court / dt) as i64);
            world.i_mut("mate")[a] = b as i64;
            world.i_mut("mate")[b] = a as i64;
            world.i_mut("mate_until")[a] = until;
            world.i_mut("mate_until")[b] = until;
            let (ua, ub) = (world.i("uid")[a], world.i("uid")[b]);
            world.log.event(vec![("what", json!("mate")), ("uid", json!(ua)), ("partner", json!(ub)),
                                 ("x", json!(xa)), ("y", json!(ya))]);
            break;
        }
    }
}

/// `_bear_pair`: a courtship ends in 1 to ``litter`` young, each gene of each from one parent at
/// random, the energy the two give pooled.
fn bear_pair(world: &mut World, a: usize, b: usize, r: &Rules) {
    world.i_mut("mate")[a] = -1;
    world.i_mut("mate")[b] = -1;
    if !(world.b("alive")[a] && world.b("alive")[b]) {
        return;
    }
    let court = 0.5 * (world.gene(a, at::COURT) + world.gene(b, at::COURT));
    let give = [a, b].map(|p| world.gene(p, at::INVEST) * py_max(0.0, world.f("energy")[p]));
    let pooled = py_sum(&give);
    let litter = np::clip((court / 2.0).round_ties_even(), 1.0, r.litter as f64) as i64;
    let litter = 0i64.max(litter.min(floordiv(pooled, r.endowment * 0.5) as i64));
    if litter == 0 {
        return;
    }
    world.f_mut("energy")[a] -= give[0] + r.birth_cost;
    world.f_mut("energy")[b] -= give[1] + r.birth_cost;
    world.i_mut("last_birth")[a] = world.tick;
    world.i_mut("last_birth")[b] = world.tick;
    let mut each = pooled / litter as f64;
    if r.mate_distance > 0.0 && r.hybrid_cost > 0.0 && !family(world, a, b) {  // young of distant parents start weaker
        let n = world.gene_draws();
        let far = py_min(1.0, distance(&world.genome_of(a), &world.genome_of(b), n) / r.mate_distance);
        each *= 1.0 - r.hybrid_cost * far * far;
    }
    for _ in 0..litter {
        if world.alive_count() as i64 >= r.cap {
            break;
        }
        let n = world.gene_draws();
        let from_a: Vec<bool> = (0..n).map(|_| world.rng.random() < 0.5).collect();
        let (ga, gb) = (world.genome_of(a), world.genome_of(b));
        let genes: Vec<f64> = (0..COUNT).map(|k| if k >= n || from_a[k] { ga[k] } else { gb[k] }).collect();
        let mut child = world.mutate_genome(&genes);
        world.held(&mut child);
        let (bearer, other) = if world.rng.random() < 0.5 { (a, b) } else { (b, a) };
        let (x, y) = (world.f("x"), world.f("y"));
        let mid = (0.5 * (x[a] + x[b]), 0.5 * (y[a] + y[b]));
        let place = world.free_place(Some(mid), 0.3 * child[at::SIZE] + 0.02);
        let generation = world.i("generation")[a].max(world.i("generation")[b]) + 1;
        let (kind, parent, family, species) = (world.i("mind")[bearer], world.i("uid")[bearer],
                                               world.i("family")[bearer], world.i("species")[bearer]);
        let slot = world.bear(&child, place, kind, parent, family, generation, each, species);
        let partner = world.i("uid")[other];
        world.i_mut("parent2")[slot] = partner;
        world.partner_of_last(partner);
        if lineages_apart(world, a, b) {
            // young of two species: rare, and told
            let (la, lb) = (world.i("extra/lineage/of")[a], world.i("extra/lineage/of")[b]);
            let (uid, x, y) = (world.i("uid")[slot], world.f("x")[slot], world.f("y")[slot]);
            world.log.event(vec![("what", json!("hybrid")), ("uid", json!(uid)), ("a", json!(la)), ("b", json!(lb)),
                                 ("x", json!(x)), ("y", json!(y))]);
        }
    }
    world.f_mut("joy")[a] += r.joy;
    world.f_mut("joy")[b] += r.joy;
    world.log.add("litters", 1);
    world.log.add("mated", 1);
}

/// `_breed`: a grown, rested, fed body with no fed partner within reach bears young alone.
fn breed(world: &mut World, s: usize, r: &Rules) {
    let dt = r.dt;
    if world.alive_count() as i64 >= r.cap {
        return;
    }
    let tick = world.tick;
    let grown = ((tick - world.i("born")[s]) as f64) * dt >= maturity_of(world, r, s);
    let rested = ((tick - world.i("last_birth")[s]) as f64) * dt >= r.rest_between_births / r.pace;
    if !(grown && rested) {
        return;  // the store is not needed
    }
    let store = world.store(s);
    // v2: a hunter's own threshold (``hunter_breed_at``), else ``breed_at``
    let at = if r.hunter_breed_at > 0.0 && world.i("species")[s] == 1 { r.hunter_breed_at } else { r.breed_at };
    if !(grown && rested && world.f("energy")[s] >= at * store && unharmed(world, s)) {
        return;
    }
    let mut each = r.endowment + r.birth_cost;
    let most = py_max(1.0, floordiv(world.f("energy")[s] - r.keep * store, each));
    let litter = if most < r.litter as f64 { most as i64 } else { r.litter };
    let mind = world.i("mind")[s];
    let (xs, ys) = (world.f("x")[s], world.f("y")[s]);
    let partner = {
        let (alive, minds, x, y, energy) = (world.b("alive"), world.i("mind"), world.f("x"), world.f("y"), world.f("energy"));
        (0..alive.len()).any(|o| {
            o != s && alive[o] && minds[o] == mind && np::hypot(x[o] - xs, y[o] - ys) <= r.partner
                && energy[o] >= 0.5 * world.store(o)
                && (r.mate_distance <= 0.0 || compatible(world, s, o, r) > 0.0)  // one it could bear young with
                && (r.species_mate || !lineages_apart(world, s, o))  // and of its own species
        })
    };
    if r.bud_alone > 0.0 {  // it bears alone only after a long time with no partner near
        let since = world.i("extra/selection/alone_since")[s];
        if partner || since < 0 {
            world.i_mut("extra/selection/alone_since")[s] = tick;
        }
        let since = world.i("extra/selection/alone_since")[s];
        if partner || ((tick - since) as f64) * dt < r.bud_alone / r.pace {
            return;
        }
        each *= r.bud_cost;
    } else if partner {  // a fed partner within reach: young come from mating
        return;
    }
    world.i_mut("last_birth")[s] = tick;
    for _ in 0..litter {
        if world.alive_count() as i64 >= r.cap {
            break;
        }
        let genome = world.genome_of(s);
        let mut child = world.mutate_genome(&genome);
        world.held(&mut child);
        world.f_mut("energy")[s] -= each;
        let place = world.free_place(Some((world.f("x")[s], world.f("y")[s])), 0.3 * child[at::SIZE] + 0.02);
        let (uid, family, generation, species) = (world.i("uid")[s], world.i("family")[s],
                                                  world.i("generation")[s] + 1, world.i("species")[s]);
        world.bear(&child, place, mind, uid, family, generation, r.endowment, species);
        world.partner_of_last(-1);
    }
    world.log.add("litters", 1);
    world.log.add("budded", 1);
}

/// `_unharmed`: a body whose last harm is ``hurt_rest`` seconds behind it (any, without the rule).
fn unharmed(world: &World, s: usize) -> bool {
    let r = &world.rules;
    if r.hurt_rest <= 0.0 {
        return true;
    }
    let harmed = world.i("extra/selection/harmed")[s];
    harmed < 0 || ((world.tick - harmed) as f64) * r.dt >= r.hurt_rest
}

/// `genes.distance(a, b, genes)`: the root mean square, over the first ``n`` genes but the wiring
/// (those that mutate), of each difference in units of its mutation step, an angle the short
/// way round.
pub fn distance(a: &[f64], b: &[f64], n: usize) -> f64 {
    let mut terms = Vec::with_capacity(n);
    for g in 0..n {
        if genes::STEP[g] <= 0.0 || genes::KIND[g] == Kind::Draw {  // MEASURED: no NaN step
            continue;
        }
        let mut d = (a[g] - b[g]).abs();
        if genes::KIND[g] == Kind::Turn {
            d = np::minimum(d, (genes::HIGH[g] - genes::LOW[g]) - d);
        }
        let u = d / genes::STEP[g];
        terms.push(u * u);
    }
    np::sqrt(np::mean(&terms))
}

/// `_family`: parent and young, or siblings (a parent shared).
fn family(world: &World, a: usize, b: usize) -> bool {
    let (parent, parent2, uid) = (world.i("parent"), world.i("parent2"), world.i("uid"));
    let pa: Vec<i64> = [parent[a], parent2[a]].into_iter().filter(|&p| p != -1).collect();
    let pb: Vec<i64> = [parent[b], parent2[b]].into_iter().filter(|&p| p != -1).collect();
    pb.contains(&uid[a]) || pa.contains(&uid[b]) || pa.iter().any(|p| pb.contains(p))
}

/// `_compatible`: the chance two bear young (``mate_distance``): 1 for family and for genomes
/// nearer than (1 - mate_edge) mate_distance, falling to 0 at mate_distance.
fn compatible(world: &World, a: usize, b: usize, r: &Rules) -> f64 {
    if family(world, a, b) {
        return 1.0;
    }
    let g = world.f("genome");
    let d = distance(&g[a * COUNT..(a + 1) * COUNT], &g[b * COUNT..(b + 1) * COUNT], world.gene_draws());
    let edge = (1.0 - r.mate_edge) * r.mate_distance;
    if d <= edge {
        return 1.0;
    }
    if d >= r.mate_distance { 0.0 } else { (r.mate_distance - d) / (r.mate_distance - edge) }
}

/// `_lineages_apart`: whether two bodies are of two lineages (two species from files).
pub fn lineages_apart(world: &World, a: usize, b: usize) -> bool {
    if !world.columns.contains_key("extra/lineage/of") {
        return false;
    }
    let of = world.i("extra/lineage/of");
    of[a] >= 0 && of[b] >= 0 && of[a] != of[b]
}

/// `_refused`: a courtship refused is an event (``refusals``).
fn refused(world: &mut World, a: usize, b: usize, reason: &str, r: &Rules) {
    if r.refusals {
        let (ua, ub) = (world.i("uid")[a], world.i("uid")[b]);
        let (x, y) = (world.f("x")[a], world.f("y")[a]);
        world.log.event(vec![("what", json!("refused")), ("uid", json!(ua)), ("partner", json!(ub)),
                             ("reason", json!(reason)), ("x", json!(x)), ("y", json!(y))]);
    }
}

/// `_census`: the living genomes clustered by single linkage (two nearer than census_link x
/// mate_distance share a clade); a clade keeps the id most of its members held unless a larger
/// clade took it first, else it is new (from the clade its members held, named from its id and
/// the seed); an event lists the clades.
fn census(world: &mut World, r: &Rules) {
    let living = world.living();
    let n = living.len();
    let genes = world.gene_draws();
    let near = r.census_link * if r.mate_distance > 0.0 { r.mate_distance } else { 8.0 };
    let mut root: Vec<usize> = (0..n).collect();
    fn find(root: &mut [usize], mut i: usize) -> usize {
        while root[i] != i {
            root[i] = root[root[i]];
            i = root[i];
        }
        i
    }
    {
        let g = world.f("genome");
        let row = |k: usize| &g[living[k] * COUNT..(living[k] + 1) * COUNT];
        for i in 0..n.saturating_sub(1) {
            let close: Vec<usize> = (i + 1..n).filter(|&j| distance(row(i), row(j), genes) < near).collect();
            for j in close {
                let (ri, rj) = (find(&mut root, i), find(&mut root, j));
                if ri != rj {
                    root[ri.max(rj)] = ri.min(rj);
                }
            }
        }
    }
    // the groups in the order their roots first appear, then largest first (ties: first member)
    let mut keys: Vec<usize> = Vec::new();
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for i in 0..n {
        let k = find(&mut root, i);
        match keys.iter().position(|&x| x == k) {
            Some(p) => groups[p].push(i),
            None => {
                keys.push(k);
                groups.push(vec![i]);
            }
        }
    }
    // a cluster of fewer than clade_min is no species: each of its animals joins the cluster of
    // its nearest animal (the first nearest) in a cluster big enough, an outlier
    let least = r.clade_min.max(0) as usize;
    let mut outlier = vec![false; n];
    let big: Vec<usize> = (0..groups.len()).filter(|&k| groups[k].len() >= least).collect();
    if !big.is_empty() && big.len() < groups.len() {
        let g = world.f("genome");
        let row = |k: usize| &g[living[k] * COUNT..(living[k] + 1) * COUNT];
        let mut members: Vec<usize> = big.iter().flat_map(|&k| groups[k].iter().copied()).collect();
        members.sort_unstable();
        let mut home = std::collections::HashMap::new();
        for (b, &k) in big.iter().enumerate() {
            for &i in &groups[k] {
                home.insert(i, b);
            }
        }
        let mut bigs: Vec<Vec<usize>> = big.iter().map(|&k| groups[k].clone()).collect();
        for small in groups.iter().filter(|m| m.len() < least) {
            for &i in small {
                let (mut best, mut nearest) = (0usize, f64::INFINITY);
                for (q, &m) in members.iter().enumerate() {
                    let d = distance(row(i), row(m), genes);
                    if d < nearest {  // np.argmin: the first nearest
                        best = q;
                        nearest = d;
                    }
                }
                bigs[home[&members[best]]].push(i);
                outlier[i] = true;
            }
        }
        groups = bigs.into_iter().map(|mut m| {
            m.sort_unstable();
            m
        }).collect();
    }
    groups.sort_by(|a, b| b.len().cmp(&a.len()).then(a[0].cmp(&b[0])));
    let held: Vec<i64> = living.iter().map(|&s| world.i("extra/census/clade")[s]).collect();
    let mut clade = vec![-1i64; n];
    let mut claimed: Vec<i64> = Vec::new();
    for members in &groups {
        let mut had: Vec<i64> = members.iter().map(|&i| held[i]).filter(|&h| h >= 0).collect();
        let mut top = -1i64;
        if !had.is_empty() {  // np.unique's sorted ids, the first of the most held
            had.sort_unstable();
            let (mut best, mut most, mut k) = (-1i64, 0usize, 0usize);
            while k < had.len() {
                let run = had[k..].iter().take_while(|&&h| h == had[k]).count();
                if run > most {
                    best = had[k];
                    most = run;
                }
                k += run;
            }
            top = best;
        }
        let cid = if top >= 0 && !claimed.contains(&top) {
            top
        } else {
            let cid = world.i("extra/census/id").len() as i64;
            world.push_i("extra/census/id", cid);
            world.push_i("extra/census/from", top);
            let tick = world.tick;
            world.push_i("extra/census/born", tick);
            world.push_i("extra/census/count", 0);
            let name = clade_name(world.seed, cid);
            world.push_row_i("extra/census/name", &name);
            cid
        };
        claimed.push(cid);
        for &i in members {
            clade[i] = cid;
        }
    }
    for (k, &s) in living.iter().enumerate() {
        world.i_mut("extra/census/clade")[s] = clade[k];
    }
    const OUTLIER: &str = "extra/census/outlier";
    if !world.columns.contains_key(OUTLIER) {  // a world made before outliers: the flags after `at`
        let cap = world.b("alive").len();
        world.columns.insert(OUTLIER.into(), super::Column { shape: vec![cap], data: super::Data::Bool(vec![false; cap]) });
        let at = world.order.iter().position(|n| n == "extra/census/at").map_or(world.order.len(), |p| p + 1);
        world.order.insert(at, OUTLIER.into());
    }
    {
        let flags = world.b_mut(OUTLIER);
        flags.iter_mut().for_each(|f| *f = false);
        for (k, &s) in living.iter().enumerate() {
            flags[s] = outlier[k];
        }
    }
    let ids = world.i("extra/census/id").len();
    let mut count = vec![0i64; ids];
    for &c in &clade {
        count[c as usize] += 1;
    }
    world.set_i("extra/census/count", count.clone());
    let tick = world.tick;
    world.set_i("extra/census/at", vec![tick]);
    let mut clades = Vec::new();
    for (k, &c) in count.iter().enumerate() {
        if c > 0 {
            let row = &world.i("extra/census/name")[k * NOTES as usize..(k + 1) * NOTES as usize];
            let word: Vec<i64> = row.iter().copied().filter(|&v| v >= 0).collect();
            let mut e = Map::new();
            e.insert("id".into(), json!(k));
            e.insert("name".into(), json!(spell(&word).unwrap_or_default()));
            e.insert("count".into(), json!(c));
            e.insert("from".into(), json!(world.i("extra/census/from")[k]));
            clades.push(Value::Object(e));
        }
    }
    let outliers = outlier.iter().filter(|&&o| o).count();
    world.log.event(vec![("what", json!("census")), ("outliers", json!(outliers)), ("clades", Value::Array(clades))]);
}

/// `_clade_name(cid)`: two or three syllables from a clade's id and the world's seed (no draw).
fn clade_name(seed: i64, cid: i64) -> Vec<i64> {
    let h = (cid as i128 * 2654435761 + seed as i128 * 40503 + 12345).rem_euclid(1 << 32);
    let mut out = vec![-1i64; NOTES as usize];
    for (k, o) in out.iter_mut().enumerate().take((2 + h % 2) as usize) {
        *o = ((h >> (3 + 9 * k)) % SYLLABLES as i128) as i64;
    }
    out
}

/// `World.floor_room(rules)`: the slots past the cap that only a species' floor reseed takes
/// (where two species live and the floor reseeds).
pub fn floor_room(r: &Rules) -> i64 {
    if r.hunters > 0 && r.reseed > 0 { r.floor } else { 0 }
}

/// `_maturity(slots)`: the seconds until a body can breed (a hunter's ``hunter_maturity`` where
/// set), by the world's pace.
fn maturity_of(world: &World, r: &Rules, s: usize) -> f64 {
    if r.hunter_maturity > 0.0 && world.i("species")[s] == 1 { r.hunter_maturity / r.pace } else { r.maturity / r.pace }
}

/// `_reseed`: a world (or a species) down to a few animals takes ``reseed`` more, from the
/// survivors' genomes where any live, else from the founders'; a species may go past the cap
/// into the floor's room (`floor_room`). Counted and logged where an animal is born.
fn reseed(world: &mut World, species: Option<i64>, r: &Rules) {
    let living: Vec<usize> = (0..world.b("alive").len())
        .filter(|&s| world.b("alive")[s] && species.is_none_or(|k| world.i("species")[s] == k)).collect();
    let (source, kinds): (Vec<Vec<f64>>, Vec<i64>) = if !living.is_empty() {
        (living.iter().map(|&s| world.genome_of(s)).collect(), living.iter().map(|&s| world.i("mind")[s]).collect())
    } else {
        let fg = world.f("founder_genomes");
        let (fm, fs) = (world.i("founder_minds"), world.i("founder_species"));
        let mine: Vec<usize> = (0..fm.len()).filter(|&k| species.is_none_or(|sp| fs[k] == sp)).collect();
        (mine.iter().map(|&k| fg[k * COUNT..(k + 1) * COUNT].to_vec()).collect(), mine.iter().map(|&k| fm[k]).collect())
    };
    if source.is_empty() {
        return;
    }
    // a species may go past the cap into the floor's room; the world's floor stays under it
    let top = match species {
        None => r.cap,
        Some(_) => (world.b("alive").len() as i64).min(r.cap + floor_room(r)),
    };
    let room = top - world.alive_count() as i64;
    if room <= 0 {
        return;  // no animal born: no reseed counted or logged
    }
    for i in 0..r.reseed.min(room) as usize {
        let k = i % source.len();
        let mut child = world.mutate_genome(&source[k]);
        world.held(&mut child);
        let place = world.free_place(None, 0.3 * child[at::SIZE] + 0.02);
        world.bear(&child, place, kinds[k], -1, -1, 0, r.newborn, species.unwrap_or(0));
    }
    world.log.add("reseeds", 1);
    let from = if living.is_empty() { "founders" } else { "survivors" };
    world.log.event(vec![("what", json!("reseed")), ("survivors", json!(living.len())),
                         ("species", species.map_or(Value::Null, |k| json!(k))), ("from", json!(from))]);
}

/// Python's ``sum`` of floats (3.12 on): the first added to the int 0, the rest by Neumaier's
/// compensated sum, the compensation added where it is finite and not zero.
fn py_sum(items: &[f64]) -> f64 {
    let Some((&first, rest)) = items.split_first() else { return 0.0 };
    let mut f = 0.0 + first;
    let mut c = 0.0f64;
    for &x in rest {
        let t = f + x;
        if f.abs() >= x.abs() {
            c += (f - t) + x;
        } else {
            c += (x - t) + f;
        }
        f = t;
    }
    if c != 0.0 && c.is_finite() {
        f += c;
    }
    f
}

/// ``a // b`` of floats, as Python's float and NumPy's ``floor_divide`` both compute it
/// (``divmod``: the remainder by ``fmod``, the quotient from it, floored and nudged).
fn floordiv(a: f64, b: f64) -> f64 {
    if b == 0.0 {
        return a / b;
    }
    let m = a % b;  // C's fmod
    let mut div = (a - m) / b;
    if m != 0.0 && (b < 0.0) != (m < 0.0) {
        div -= 1.0;
    }
    if div != 0.0 {
        let mut floordiv = div.floor();
        if div - floordiv > 0.5 {
            floordiv += 1.0;
        }
        floordiv
    } else {
        (0.0f64).copysign(a / b)
    }
}

/// `np.argsort(v)` (its default, the introsort `aquicksort` NumPy runs on ARM): median-of-three
/// partitions down to runs of sixteen, those by insertion, a heap sort past the depth limit.
fn argsort(v: &[f64]) -> Vec<usize> {
    let less = |a: f64, b: f64| a < b || (b.is_nan() && !a.is_nan());
    let num = v.len();
    let mut t: Vec<usize> = (0..num).collect();
    if num < 2 {
        return t;
    }
    let mut stack: Vec<(usize, usize, i32)> = Vec::new();
    let (mut pl, mut pr) = (0usize, num - 1);
    let mut cdepth = 2 * (usize::BITS - 1 - num.leading_zeros()) as i32;
    loop {
        let mut heaped = false;
        if cdepth < 0 {
            aheapsort(v, &mut t[pl..=pr], &less);
            heaped = true;
        }
        if !heaped {
            while pr - pl > 15 {
                let pm = pl + ((pr - pl) >> 1);
                if less(v[t[pm]], v[t[pl]]) { t.swap(pm, pl); }
                if less(v[t[pr]], v[t[pm]]) { t.swap(pr, pm); }
                if less(v[t[pm]], v[t[pl]]) { t.swap(pm, pl); }
                let vp = v[t[pm]];
                let mut pi = pl;
                let mut pj = pr - 1;
                t.swap(pm, pj);
                loop {
                    loop { pi += 1; if !less(v[t[pi]], vp) { break; } }
                    loop { pj -= 1; if !less(vp, v[t[pj]]) { break; } }
                    if pi >= pj { break; }
                    t.swap(pi, pj);
                }
                let pk = pr - 1;
                t.swap(pi, pk);
                cdepth -= 1;
                if pi - pl < pr - pi {
                    stack.push((pi + 1, pr, cdepth));
                    pr = pi - 1;
                } else {
                    stack.push((pl, pi - 1, cdepth));
                    pl = pi + 1;
                }
            }
            for pi in pl + 1..=pr {
                let vi = t[pi];
                let vp = v[vi];
                let mut pj = pi;
                while pj > pl && less(vp, v[t[pj - 1]]) {
                    t[pj] = t[pj - 1];
                    pj -= 1;
                }
                t[pj] = vi;
            }
        }
        match stack.pop() {
            Some((l, r, d)) => { pl = l; pr = r; cdepth = d; }
            None => break,
        }
    }
    t
}

/// NumPy's `aheapsort` of the indices ``a`` by ``v``.
fn aheapsort(v: &[f64], a: &mut [usize], less: &dyn Fn(f64, f64) -> bool) {
    let mut n = a.len();
    // one-based, as NumPy indexes its heap
    let at = |i: usize| i - 1;
    let mut l = n >> 1;
    while l > 0 {
        let tmp = a[at(l)];
        let (mut i, mut j) = (l, l << 1);
        while j <= n {
            if j < n && less(v[a[at(j)]], v[a[at(j + 1)]]) { j += 1; }
            if less(v[tmp], v[a[at(j)]]) { a[at(i)] = a[at(j)]; i = j; j += j; } else { break; }
        }
        a[at(i)] = tmp;
        l -= 1;
    }
    while n > 1 {
        let tmp = a[at(n)];
        a[at(n)] = a[at(1)];
        n -= 1;
        let (mut i, mut j) = (1usize, 2usize);
        while j <= n {
            if j < n && less(v[a[at(j)]], v[a[at(j + 1)]]) { j += 1; }
            if less(v[tmp], v[a[at(j)]]) { a[at(i)] = a[at(j)]; i = j; j += j; } else { break; }
        }
        a[at(i)] = tmp;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn floordiv_is_pythons() {
        for (a, b, want) in [(7.0f64, 2.0, 3.0f64), (-7.0, 2.0, -4.0), (7.0, -2.0, -4.0), (0.3, 0.1, 2.0),
                             (5.999999999999999, 3.0, 1.0), (-0.0, 4.0, -0.0), (0.0, -4.0, -0.0)] {
            let got = floordiv(a, b);
            assert_eq!(got.to_bits(), want.to_bits(), "{a} // {b}");
        }
    }

    #[test]
    fn argsort_sorts_as_numpy() {
        let v: Vec<f64> = (0..40).map(|i| ((i * 37) % 23) as f64).collect();
        let t = argsort(&v);
        for w in t.windows(2) {
            assert!(v[w[0]] <= v[w[1]]);
        }
    }
}
