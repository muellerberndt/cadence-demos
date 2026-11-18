//! `wild/slots.py`: a world of any preset started from species slots (the preset's own founders,
//! or a species file's sample, a fork with a lineage of its own), every slot a species of the
//! world (`extra/lineage`); with more than one slot each species in its own turn round the
//! ground's middle (up to 60 places drawn by `World::free_place` each). The species' names, the
//! name a seed suggests (`suggest_name`) and a rename are here too.

use std::f64::consts::PI;

use cadence_core::np;
use cadence_core::rng::Pcg64;
use cadence_core::state::{Error, Named};

use super::genes::{at, COUNT};
use super::scenarios::arena::{add_lineage, NAME};
use super::World;

/// `slots.TRIES`.
const TRIES: usize = 60;

/// One slot as `place` takes it: its lineage id and parent (0 for none), name (24 code points),
/// hue, how many founders it brings, and, for a file's slot, its sample's rows.
pub struct Slot {
    pub id: i64,
    pub parent: i64,
    pub name: Vec<i64>,
    pub hue: f64,
    pub count: usize,
    pub sample: Option<(Vec<f64>, Vec<i64>, Vec<i64>, Vec<i64>)>, // genome, mind, species, generation
}

/// The slots from named arrays (``species/count``; for each slot ``j`` ``species/<j>/kind`` (0 the
/// preset's founders, 1 a file's sample), ``id``, ``parent``, ``name``, ``hue``, ``founders``, and
/// for a file's slot ``genome``, ``mind``, ``species``, ``generation``).
pub fn read(input: &Named) -> Result<Vec<Slot>, Error> {
    let n = input.i64("species/count")? as usize;
    let mut out = Vec::new();
    for k in 0..n {
        let p = |name: &str| format!("species/{k}/{name}");
        let generated = input.i64(&p("kind"))? == 0;
        out.push(Slot {
            id: input.i64(&p("id"))?, parent: input.i64(&p("parent"))?, name: input.i64s(&p("name"))?,
            hue: input.f64(&p("hue"))?, count: input.i64(&p("founders"))? as usize,
            sample: if generated {
                None
            } else {
                Some((input.f64s(&p("genome"))?, input.i64s(&p("mind"))?, input.i64s(&p("species"))?,
                      input.i64s(&p("generation"))?))
            },
        });
    }
    Ok(out)
}

/// `slots.place`: the slots in the world's founders, the files' first, the generated last; each
/// species in its own turn of the ground where there are more than one.
pub fn place(world: &mut World, slots: &[Slot]) {
    for s in slots {
        add_lineage(world, s.id, &s.name, s.hue, s.parent);
    }
    let living = world.living();
    let order: Vec<usize> = (0..slots.len()).filter(|&k| slots[k].sample.is_some())
        .chain((0..slots.len()).filter(|&k| slots[k].sample.is_none())).collect();
    let mut which: Vec<(usize, usize, usize)> = Vec::new();
    let mut at_ = 0usize;
    for &k in &order {
        for i in 0..slots[k].count {
            which.push((k, i, living[at_]));
            at_ += 1;
        }
    }
    let health = world.rules.health;
    for &(k, i, s) in &which {
        world.i_mut("extra/lineage/of")[s] = k as i64;
        if let Some((genome, mind, species, generation)) = &slots[k].sample {
            world.f_mut("genome")[s * COUNT..(s + 1) * COUNT].copy_from_slice(&genome[i * COUNT..(i + 1) * COUNT]);
            world.i_mut("mind")[s] = mind[i];
            world.i_mut("species")[s] = species[i];
            world.i_mut("generation")[s] = generation[i];
            let life = health * world.gene(s, at::SIZE);
            world.f_mut("life")[s] = life;
        }
    }
    if slots.len() > 1 {
        // each species to its own part of the ground
        let n = slots.len() as f64;
        let (w, h) = (world.rules.width, world.rules.height);
        let mut sorted = which.clone();
        sorted.sort_by_key(|&(k, i, _)| (k, i));
        for (k, _, s) in sorted {
            let (mut x, mut y) = (world.f("x")[s], world.f("y")[s]);
            for _ in 0..TRIES {
                let room = 0.3 * world.gene(s, at::SIZE) + 0.02;
                let (px, py) = world.free_place(None, room);
                x = px;
                y = py;
                let turn = (np::atan2(y - h / 2.0, x - w / 2.0) / (2.0 * PI)).rem_euclid(1.0);
                if k as f64 / n <= turn && turn < (k as f64 + 1.0) / n {
                    break;
                }
            }
            world.f_mut("x")[s] = x;
            world.f_mut("y")[s] = y;
        }
    }
    let living = world.living();
    let genome = world.f("genome").to_vec();
    let founders: Vec<f64> = living.iter().flat_map(|&s| genome[s * COUNT..(s + 1) * COUNT].iter().copied()).collect();
    world.set_f("founder_genomes", founders);
    let minds: Vec<i64> = living.iter().map(|&s| world.i("mind")[s]).collect();
    world.set_i("founder_minds", minds);
    let species: Vec<i64> = living.iter().map(|&s| world.i("species")[s]).collect();
    world.set_i("founder_species", species);
    world.eyes_kept = None;
}

/// `species.rename_lineage`: lineage ``k`` named anew (its first 24 characters).
pub fn rename(world: &mut World, k: usize, name: &str) -> bool {
    if !world.columns.contains_key("extra/lineage/name") || k >= world.i("extra/lineage/id").len() {
        return false;
    }
    let codes: Vec<i64> = name.chars().take(NAME).map(|c| c as i64).collect();
    let row = &mut world.i_mut("extra/lineage/name")[k * NAME..(k + 1) * NAME];
    for (c, v) in row.iter_mut().enumerate() {
        *v = codes.get(c).copied().unwrap_or(0);
    }
    true
}

/// `species.suggest_name`: two or three of the voice's syllables drawn from ``seed``, the first
/// letter capital.
pub fn suggest_name(seed: i64) -> Result<String, Error> {
    let mut rng = Pcg64::from_entropy(&[seed as u64]);
    let n = 2 + rng.integers(0, 2);
    let word: Vec<i64> = (0..n).map(|_| rng.integers(0, crate::voice::SYLLABLES as i64)).collect();
    let text = super::ear::spell(&word)?;
    let mut chars = text.chars();
    Ok(match chars.next() {
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    })
}
