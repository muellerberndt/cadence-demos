//! The step's skeleton (`World.step`): the phases in the Python's order (`World.PHASES`), the
//! scratch carried between them (`World.SCRATCH`), and the calls a caller makes: a whole step,
//! one phase, and the shared reads probed. A phase the crate holds runs here; one it does not
//! yet hold is a stub: the state, scratch, events and counts the recording keeps at that
//! phase's end take the world's place, so the skeleton steps whole while the phases are ported
//! one at a time (`world_replay.py replay --engine crate`).

use cadence_core::state::{Array, Error, Named};
use serde_json::Value;

use super::log::zero_counts;
use super::named::{int, put_text, text};
use super::{shared, World};

/// The phases, in the order `World.step` calls them.
pub const PHASES: [&str; 7] = ["move", "bites", "things", "scenarios", "hearing", "energy", "life"];

/// The moment's scratch (`World.SCRATCH`): the living slots at the moment's start, their
/// actions, the body measures movement found, the energy and pain the moment brings them.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Scratch {
    pub slots: Vec<i64>,
    pub actions: Vec<i64>,
    pub n: i64,
    pub size: Vec<f64>,
    pub legs: Vec<f64>,
    pub agility: Vec<f64>,
    pub radius: Vec<f64>,
    pub strength: Vec<f64>,
    pub weight: Vec<f64>,
    pub held: Vec<i64>,
    pub young: Vec<bool>,
    pub x: Vec<f64>,
    pub y: Vec<f64>,
    pub heading: Vec<f64>,
    pub moved: Vec<f64>,
    pub gained: Vec<f64>,
    pub pain: Vec<f64>,
}

impl Scratch {
    pub fn read(named: &Named, prefix: &str) -> Result<Scratch, Error> {
        let f = |n: &str| named.f64s(&format!("{prefix}{n}"));
        let i = |n: &str| named.i64s(&format!("{prefix}{n}"));
        Ok(Scratch {
            slots: i("slots")?, actions: i("actions")?, n: int(named, &format!("{prefix}n"))?,
            size: f("size")?, legs: f("legs")?, agility: f("agility")?, radius: f("radius")?,
            strength: f("strength")?, weight: f("weight")?, held: i("held")?,
            young: named.get(&format!("{prefix}young"))?.bools().ok_or(Error::Shape("young".into()))?,
            x: f("x")?, y: f("y")?, heading: f("heading")?, moved: f("moved")?,
            gained: f("gained")?, pain: f("pain")?,
        })
    }

    pub fn write(&self, out: &mut Named, prefix: &str) {
        let n = self.slots.len();
        let put_f = |out: &mut Named, k: &str, v: &[f64]| out.put(&format!("{prefix}{k}"), Array::from_f64(&[v.len()], v));
        let put_i = |out: &mut Named, k: &str, v: &[i64]| out.put(&format!("{prefix}{k}"), Array::from_i64(&[v.len()], v));
        put_i(out, "slots", &self.slots);
        put_i(out, "actions", &self.actions);
        out.put(&format!("{prefix}n"), Array::scalar_i64(self.n));
        for (k, v) in [("size", &self.size), ("legs", &self.legs), ("agility", &self.agility),
                       ("radius", &self.radius), ("strength", &self.strength), ("weight", &self.weight)] {
            put_f(out, k, v);
        }
        put_i(out, "held", &self.held);
        out.put(&format!("{prefix}young"), Array::from_bool(&[n], &self.young));
        for (k, v) in [("x", &self.x), ("y", &self.y), ("heading", &self.heading), ("moved", &self.moved),
                       ("gained", &self.gained), ("pain", &self.pain)] {
            put_f(out, k, v);
        }
    }
}

/// A phase the crate holds: it changes the world and the scratch (``move`` makes the scratch).
pub type Phase = fn(&mut World, &mut Option<Scratch>) -> Result<(), Error>;

/// The phases ported so far; the others are stubs. A part's port adds its phase here.
pub fn ported(name: &str) -> Option<Phase> {
    match name {
        "move" => Some(super::moving::phase),
        "bites" => Some(super::bites::bites),
        "things" => Some(super::things::phase),
        "scenarios" => Some(super::scenarios::phase),
        "hearing" => Some(super::hearing::hearing),
        "energy" => Some(super::energy::phase),
        "life" => Some(super::life::life),
        _ => None,
    }
}

/// The world and scratch the recording keeps at a phase's end, in the world's place (a phase
/// not yet ported), with the events it logged and its counts.
fn stub(world: &mut World, m: &mut Option<Scratch>, stubs: &Named, phase: &str) -> Result<(), Error> {
    let prefix = format!("stub/{phase}/");
    if !stubs.has(&format!("{prefix}rng/state")) {
        return Err(Error::Missing(format!("the phase {phase} is not ported, and no stub stands for it")));
    }
    let events = world.log.take_events();
    *world = World::read(stubs, &prefix)?;
    world.log.events = events;
    let logged: Value = serde_json::from_str(&text(stubs, &format!("{prefix}events"))?).map_err(|_| Error::Name)?;
    world.log.events.extend(logged.as_array().cloned().unwrap_or_default());
    world.log.counts = serde_json::from_str(&text(stubs, &format!("{prefix}counts"))?).map_err(|_| Error::Name)?;
    *m = Some(Scratch::read(stubs, &format!("{prefix}m/"))?);
    Ok(())
}

/// One phase, held or stubbed.
fn phase(world: &mut World, m: &mut Option<Scratch>, stubs: &Named, name: &str) -> Result<(), Error> {
    match ported(name) {
        Some(f) => f(world, m),
        None => stub(world, m, stubs, name),
    }
}

/// `World.step`: every phase in order. With ``each`` the counts start from zero at each phase
/// and each phase's are kept (``counts`` a phase at a time, as a recording made with
/// ``--phases`` keeps them); else they run on through the moment.
pub fn step(world: &mut World, stubs: &Named, each: bool) -> Result<(Scratch, Vec<Value>), Error> {
    let mut m: Option<Scratch> = None;
    let mut counts = Vec::new();
    let kinds = world.rules.plant_hues.len();
    for name in PHASES {
        if each {
            world.log.counts = zero_counts(kinds);
        }
        phase(world, &mut m, stubs, name)?;
        if each {
            counts.push(world.log.counts.clone());
        }
    }
    if !each {
        counts.push(world.log.counts.clone());
    }
    Ok((m.unwrap_or_default(), counts))
}

// -- the calls a caller makes (`lib.rs` exports them) ------------------------------------------

/// A whole step on named arrays: the world (``state/...``, ``rules/...``, ``rng/...``, the
/// scalars), the stubs (``stub/<phase>/...``) and ``each`` (1: counts a phase at a time). Gives
/// the world after it, the scratch (``m/...``), the events (``log/events``) and the counts
/// (``log/counts/<k>``, one a phase or one for the moment), as JSON text.
pub fn call_step(input: &Named) -> Result<Named, Error> {
    let mut world = World::read(input, "")?;
    let each = input.has("each") && int(input, "each")? != 0;
    let (m, counts) = step(&mut world, input, each)?;
    let mut out = Named::new();
    world.write(&mut out, "");
    m.write(&mut out, "m/");
    put_text(&mut out, "log/events", &Value::Array(world.log.events.clone()).to_string());
    for (k, c) in counts.iter().enumerate() {
        put_text(&mut out, &format!("log/counts/{k}"), &c.to_string());
    }
    Ok(out)
}

/// One phase on named arrays: ``phase`` (its index in `PHASES`), the world and, but for
/// ``move``, the scratch it begins with (``m/...``). Gives the world, the scratch, the events
/// and the counts it leaves (the counts from zero).
pub fn call_phase(input: &Named) -> Result<Named, Error> {
    let k = int(input, "phase")? as usize;
    let name = *PHASES.get(k).ok_or_else(|| Error::Missing("a phase".into()))?;
    let mut world = World::read(input, "")?;
    world.log.counts = zero_counts(world.rules.plant_hues.len());
    let mut m = if k == 0 { None } else { Some(Scratch::read(input, "m/")?) };
    phase(&mut world, &mut m, input, name)?;
    let mut out = Named::new();
    world.write(&mut out, "");
    m.unwrap_or_default().write(&mut out, "m/");
    put_text(&mut out, "log/events", &Value::Array(world.log.events.clone()).to_string());
    put_text(&mut out, "log/counts/0", &world.log.counts.to_string());
    Ok(out)
}

/// The page's frame (`WorldHost.snapshot`) as JSON text (``frame``): the world and each
/// mind's mode (``modes``, JSON: uid to mode).
pub fn call_frame(input: &Named) -> Result<Named, Error> {
    let world = World::read(input, "")?;
    let modes: std::collections::BTreeMap<i64, String> = if input.has("modes") {
        let v: Value = serde_json::from_str(&text(input, "modes")?).map_err(|_| Error::Name)?;
        v.as_object().map(|m| m.iter().filter_map(|(k, v)| Some((k.parse().ok()?, v.as_str()?.to_string()))).collect()).unwrap_or_default()
    } else {
        Default::default()
    };
    let mut out = Named::new();
    put_text(&mut out, "frame", &world.frame(&modes)?.to_string());
    Ok(out)
}

/// The shared reads, for every living slot and for the world, as a check holds them to the
/// Python: each gene, the radius, the store, the diet, whether it is young, the grass and the
/// cave under it; the light, the winter, the regrowth, the blocks; and the world written back.
pub fn call_probe(input: &Named) -> Result<Named, Error> {
    let world = World::read(input, "")?;
    let living = world.living();
    let n = living.len();
    let mut out = Named::new();
    let mut genes = Vec::with_capacity(n * super::genes::COUNT);
    for &s in &living {
        for g in 0..super::genes::COUNT {
            genes.push(world.gene(s, g));
        }
    }
    out.put("probe/genes", Array::from_f64(&[n, super::genes::COUNT], &genes));
    let each = |f: &dyn Fn(usize) -> f64| -> Vec<f64> { living.iter().map(|&s| f(s)).collect() };
    out.put("probe/radius", Array::from_f64(&[n], &each(&|s| world.radius(s))));
    out.put("probe/store", Array::from_f64(&[n], &each(&|s| world.store(s))));
    out.put("probe/plant_share", Array::from_f64(&[n], &each(&|s| world.diet(s).0)));
    out.put("probe/meat_share", Array::from_f64(&[n], &each(&|s| world.diet(s).1)));
    out.put("probe/young", Array::from_bool(&[n], &living.iter().map(|&s| world.young(s)).collect::<Vec<_>>()));
    let (x, y) = (world.f("x"), world.f("y"));
    out.put("probe/in_grass", Array::from_bool(&[n], &living.iter().map(|&s| world.in_grass(x[s], y[s])).collect::<Vec<_>>()));
    out.put("probe/in_cave", Array::from_i64(&[n], &living.iter().map(|&s| world.in_cave(x[s], y[s])).collect::<Vec<_>>()));
    out.put("probe/light", Array::scalar_f64(world.light(world.tick)));
    out.put("probe/winter", Array::from_bool(&[], &[world.winter()]));
    out.put("probe/regrow", Array::scalar_f64(world.regrow()));
    out.put("probe/sight", Array::scalar_f64(world.sight()));
    out.put("probe/youth", Array::scalar_f64(world.youth()));
    let (bx, by, br) = world.blocks();
    out.put("probe/blocks", Array::from_f64(&[3, bx.len()], &[bx, by, br].concat()));
    // angles and hues of every living body
    let (heading, hue): (Vec<f64>, Vec<f64>) = living.iter().map(|&s| (world.f("heading")[s], world.gene(s, super::genes::at::HUE))).unzip();
    out.put("probe/wrap", Array::from_f64(&[n], &heading.iter().map(|&h| shared::wrap(h + 2.5)).collect::<Vec<_>>()));
    out.put("probe/circular", Array::from_f64(&[n], &hue.iter().map(|&h| shared::circular(h, super::consts::GRASS)).collect::<Vec<_>>()));
    out.put("probe/rgb", Array::from_f64(&[n, 3], &hue.iter().flat_map(|&h| shared::rgb(h)).collect::<Vec<_>>()));
    // the eyes at the cap's shape
    let e = world.eyes();
    let cap = e.count.len();
    let rays = super::genes::RAYS;
    let eyes = super::genes::EYES;
    out.put("probe/eyes/angle", Array::from_f64(&[cap, rays], &e.angle));
    out.put("probe/eyes/reach", Array::from_f64(&[cap, rays], &e.reach));
    out.put("probe/eyes/eye", Array::from_i64(&[cap, rays], &e.eye));
    out.put("probe/eyes/used", Array::from_bool(&[cap, rays], &e.used));
    out.put("probe/eyes/spacing", Array::from_f64(&[cap, rays], &e.spacing));
    out.put("probe/eyes/face", Array::from_f64(&[cap, eyes], &e.face));
    out.put("probe/eyes/width", Array::from_f64(&[cap, eyes], &e.width));
    out.put("probe/eyes/range", Array::from_f64(&[cap, eyes], &e.range));
    out.put("probe/eyes/has", Array::from_bool(&[cap, eyes], &e.has));
    out.put("probe/eyes/count", Array::from_i64(&[cap], &e.count));
    out.put("probe/eyes/partner", Array::from_f64(&[cap, rays], &e.partner));
    // a young one's genes from the first living body's, by the world's generator
    if let Some(&s) = living.first() {
        let mut g = world.rng.clone();
        let genome = &world.f("genome")[s * super::genes::COUNT..(s + 1) * super::genes::COUNT];
        out.put("probe/mutate", Array::from_f64(&[super::genes::COUNT], &shared::mutate(&mut g, genome, world.rules.mutation, world.gene_draws(),
                                                                                    if world.rules.v2_genes { world.rules.look_jump } else { 0.0 })));
    }
    // an item added, then every small stone taken away
    let mut items = world.clone();
    items.add_item(super::consts::BERRY, 1.25, 2.5, 3.0, 0.6);
    let gone: Vec<bool> = items.i("item_kind").iter().map(|&k| k == super::consts::PEBBLE).collect();
    items.remove_items(&gone);
    for name in shared::ITEM_ARRAYS.iter().chain(["holding"].iter()) {
        out.put(&format!("probe/items/{name}"), items.columns[*name].write());
    }
    // Python's round of each body's x and y, to 3 and to 2 digits
    let xs: Vec<f64> = living.iter().map(|&s| world.f("x")[s]).collect();
    out.put("probe/round3", Array::from_f64(&[n], &xs.iter().map(|&v| shared::round_to(v, 3)).collect::<Vec<_>>()));
    out.put("probe/round2", Array::from_f64(&[n], &xs.iter().map(|&v| shared::round_to(v * 7.77, 2)).collect::<Vec<_>>()));
    // signs knocked over around the first living body, and the bite hooks of five bodies on five plants
    let mut knocked = world.clone();
    if let Some(&s) = living.first() {
        let (x, y) = (knocked.f("x")[s], knocked.f("y")[s]);
        knocked.knock(x, y, 6.0, "probe");
    }
    for name in shared::SIGN_ARRAYS {
        out.put(&format!("probe/knock/{name}"), knocked.columns[name].write());
    }
    put_text(&mut out, "probe/knock/events", &Value::Array(knocked.log.events.clone()).to_string());
    let mut bitten = world.clone();
    let plants = bitten.f("plant_x").len().min(40);
    let mut may = Vec::new();
    for &s in living.iter().take(5) {
        for p in 0..plants {
            may.push(bitten.may_bite(s, p));
        }
    }
    out.put("probe/may_bite", Array::from_bool(&[may.len()], &may));
    for name in ["extra/two_to_open/first", "extra/two_to_open/at"] {
        if bitten.columns.contains_key(name) {
            out.put(&format!("probe/{name}"), bitten.columns[name].write());
        }
    }
    // two plants added: the scenarios' plant hooks, and the generator's next draw after them
    let mut planted = world.clone();
    let k = planted.f("plant_x").len();
    planted.planted(k);
    planted.planted(k + 1);
    for name in ["shut", "first", "at"] {
        let name = format!("extra/two_to_open/{name}");
        if planted.columns.contains_key(&name) {
            out.put(&format!("probe/planted/{name}"), planted.columns[&name].write());
        }
    }
    out.put("probe/planted/next", Array::scalar_f64(planted.rng.random()));
    world.write(&mut out, "back/");
    Ok(out)
}
