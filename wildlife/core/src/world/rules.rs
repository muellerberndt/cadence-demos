// Written by core/check/world_codegen.py from the Python; do not edit.

//! `wild.world.Rules`: every rule of a world, read from named arrays as
//! `core/check/world_replay.py` writes them (`rules/<name>`, `fixed/<gene>`,
//! `founder_genes/<gene>`, `scenario/<k>/<name>/<key>` for a number and
//! `scenario_list/<k>/<name>/<key>` for a list, in the order the rules name them).

use std::collections::BTreeMap;

use super::named::{flag, int, num};
use cadence_core::state::{Array, Error, Named};

/// One scenario of a world: its name and its config (its keys' defaults filled in): its
/// numbers, and its lists of numbers (a hazards scenario's ``places``) as flat runs.
#[derive(Clone, Debug, PartialEq)]
pub struct Scenario {
    pub name: String,
    pub cfg: BTreeMap<String, f64>,
    pub lists: BTreeMap<String, Vec<f64>>,
}

impl Scenario {
    /// A key of its config (``scenarios.config``: every key has its default).
    pub fn get(&self, key: &str) -> f64 {
        self.cfg.get(key).copied().unwrap_or(f64::NAN)
    }
}

/// The scenarios a crate knows, in `wild.scenarios.NAMES`'s order.
pub const SCENARIOS: &[&str] = &["hazards", "seasons", "darkness", "two_to_open", "predators", "tornado", "herd", "feast", "tides", "arena", "labyrinth", "taught_words", "born_calls"];

#[derive(Clone, Debug, PartialEq)]
pub struct Rules {
    pub width: f64,
    pub height: f64,
    pub dt: f64,
    pub cap: i64,
    pub founders: i64,
    pub spread: f64,
    pub mutation: f64,
    pub breeding: bool,
    pub grass: f64,
    pub ridges: i64,
    pub boulders: i64,
    pub garden: bool,
    pub gap: f64,
    pub plants: i64,
    pub plant_hues: Vec<f64>,
    pub plant_energy: Vec<f64>,
    pub plant_poison: Vec<f64>,
    pub regrow: f64,
    pub night: bool,
    pub day: f64,
    pub night_sight: f64,
    pub speed: f64,
    pub turn: f64,
    pub lifespan: f64,
    pub maturity: f64,
    pub rest_between_births: f64,
    pub breed_at: f64,
    pub endowment: f64,
    pub care: f64,
    pub young_cost: f64,
    pub care_speed: f64,
    pub birth_cost: f64,
    pub litter: i64,
    pub keep: f64,
    pub partner: f64,
    pub floor: i64,
    pub hunters: i64,
    pub hunter_store: f64,
    pub hunter_jaw: f64,
    pub hunter_spend: f64,
    pub hunter_breed_at: f64,
    pub hunter_maturity: f64,
    pub winter_fruit: f64,
    pub reseed: i64,
    pub store: f64,
    pub newborn: f64,
    pub bite: f64,
    pub reach: f64,
    pub bite_cone: f64,
    pub pain: f64,
    pub sick: f64,
    pub health: f64,
    pub heal: f64,
    pub damage: f64,
    pub contact: f64,
    pub mate_at: f64,
    pub kin: f64,
    pub joy: f64,
    pub budding: bool,
    pub inheritance: bool,
    pub pebbles: i64,
    pub stones: i64,
    pub berry: f64,
    pub chunk: f64,
    pub berry_rot: f64,
    pub chunk_rot: f64,
    pub cost_carry: f64,
    pub push: f64,
    pub cold: f64,
    pub shelter: f64,
    pub year: f64,
    pub winter: f64,
    pub nuts: i64,
    pub nut_energy: f64,
    pub nut_window: f64,
    pub kick_speed: f64,
    pub kick_drag: f64,
    pub kick_harm: f64,
    pub pits: bool,
    pub pit_hold: f64,
    pub pit_heavy: f64,
    pub plateaus: i64,
    pub caves: i64,
    pub cave_r: f64,
    pub cave_gap: f64,
    pub cave_dark: f64,
    pub fall_harm: f64,
    pub sprout: f64,
    pub plants_most: i64,
    pub venom_cost: f64,
    pub venom_harm: f64,
    pub guard: f64,
    pub display_cost: f64,
    pub pace: f64,
    pub decide_every: i64,
    pub rest_every: i64,
    pub weak: f64,
    pub weakest: f64,
    pub meat: f64,
    pub meat_lasts: f64,
    pub cost_rest: f64,
    pub cost_legs: f64,
    pub cost_agility: f64,
    pub cost_move: f64,
    pub cost_eye: f64,
    pub cost_hearing: f64,
    pub cost_neuron: f64,
    pub cost_record: f64,
    pub cost_lesson: f64,
    pub cost_call: f64,
    pub cost_bite: f64,
    pub seen_from: f64,
    pub still: f64,
    pub lying: f64,
    pub echo: i64,
    pub signs_each: i64,
    pub signs_most: i64,
    pub sign_lasts: f64,
    pub sign_cost: f64,
    pub read_reach: f64,
    pub hear_error: f64,
    pub v2_genes: bool,
    pub look_jump: f64,
    pub drives: bool,
    pub filial_reach: f64,
    pub care_reach: f64,
    pub youth_span: f64,
    pub brain_mutation: bool,
    pub watching: bool,
    pub mate_distance: f64,
    pub mate_edge: f64,
    pub hybrid_cost: f64,
    pub refusals: bool,
    pub species_mate: bool,
    pub tallies: bool,
    pub census: f64,
    pub census_link: f64,
    pub clade_min: i64,
    pub nursing: f64,
    pub nurse_keep: f64,
    pub seen_looks: bool,
    pub exact_sums: bool,
    pub bud_alone: f64,
    pub bud_cost: f64,
    pub attack_cost: f64,
    pub hurt_rest: f64,
    pub grass_hides: f64,
    pub poison_moves: bool,
    pub poison_feeds: bool,
    pub poison_grace: f64,
    pub founder_store: f64,
    pub fixed: BTreeMap<String, f64>,
    pub founder_genes: BTreeMap<String, f64>,
    pub scenarios: Vec<Scenario>,
}

impl Rules {
    pub fn read(named: &Named) -> Result<Rules, Error> {
        Ok(Rules {
            width: num(named, "rules/width")?,
            height: num(named, "rules/height")?,
            dt: num(named, "rules/dt")?,
            cap: int(named, "rules/cap")?,
            founders: int(named, "rules/founders")?,
            spread: num(named, "rules/spread")?,
            mutation: num(named, "rules/mutation")?,
            breeding: flag(named, "rules/breeding")?,
            grass: num(named, "rules/grass")?,
            ridges: int(named, "rules/ridges")?,
            boulders: int(named, "rules/boulders")?,
            garden: flag(named, "rules/garden")?,
            gap: num(named, "rules/gap")?,
            plants: int(named, "rules/plants")?,
            plant_hues: named.f64s("rules/plant_hues")?,
            plant_energy: named.f64s("rules/plant_energy")?,
            plant_poison: named.f64s("rules/plant_poison")?,
            regrow: num(named, "rules/regrow")?,
            night: flag(named, "rules/night")?,
            day: num(named, "rules/day")?,
            night_sight: num(named, "rules/night_sight")?,
            speed: num(named, "rules/speed")?,
            turn: num(named, "rules/turn")?,
            lifespan: num(named, "rules/lifespan")?,
            maturity: num(named, "rules/maturity")?,
            rest_between_births: num(named, "rules/rest_between_births")?,
            breed_at: num(named, "rules/breed_at")?,
            endowment: num(named, "rules/endowment")?,
            care: num(named, "rules/care")?,
            young_cost: num(named, "rules/young_cost")?,
            care_speed: num(named, "rules/care_speed")?,
            birth_cost: num(named, "rules/birth_cost")?,
            litter: int(named, "rules/litter")?,
            keep: num(named, "rules/keep")?,
            partner: num(named, "rules/partner")?,
            floor: int(named, "rules/floor")?,
            hunters: int(named, "rules/hunters")?,
            hunter_store: num(named, "rules/hunter_store")?,
            hunter_jaw: num(named, "rules/hunter_jaw")?,
            hunter_spend: num(named, "rules/hunter_spend")?,
            hunter_breed_at: num(named, "rules/hunter_breed_at")?,
            hunter_maturity: num(named, "rules/hunter_maturity")?,
            winter_fruit: num(named, "rules/winter_fruit")?,
            reseed: int(named, "rules/reseed")?,
            store: num(named, "rules/store")?,
            newborn: num(named, "rules/newborn")?,
            bite: num(named, "rules/bite")?,
            reach: num(named, "rules/reach")?,
            bite_cone: num(named, "rules/bite_cone")?,
            pain: num(named, "rules/pain")?,
            sick: num(named, "rules/sick")?,
            health: num(named, "rules/health")?,
            heal: num(named, "rules/heal")?,
            damage: num(named, "rules/damage")?,
            contact: num(named, "rules/contact")?,
            mate_at: num(named, "rules/mate_at")?,
            kin: num(named, "rules/kin")?,
            joy: num(named, "rules/joy")?,
            budding: flag(named, "rules/budding")?,
            inheritance: flag(named, "rules/inheritance")?,
            pebbles: int(named, "rules/pebbles")?,
            stones: int(named, "rules/stones")?,
            berry: num(named, "rules/berry")?,
            chunk: num(named, "rules/chunk")?,
            berry_rot: num(named, "rules/berry_rot")?,
            chunk_rot: num(named, "rules/chunk_rot")?,
            cost_carry: num(named, "rules/cost_carry")?,
            push: num(named, "rules/push")?,
            cold: num(named, "rules/cold")?,
            shelter: num(named, "rules/shelter")?,
            year: num(named, "rules/year")?,
            winter: num(named, "rules/winter")?,
            nuts: int(named, "rules/nuts")?,
            nut_energy: num(named, "rules/nut_energy")?,
            nut_window: num(named, "rules/nut_window")?,
            kick_speed: num(named, "rules/kick_speed")?,
            kick_drag: num(named, "rules/kick_drag")?,
            kick_harm: num(named, "rules/kick_harm")?,
            pits: flag(named, "rules/pits")?,
            pit_hold: num(named, "rules/pit_hold")?,
            pit_heavy: num(named, "rules/pit_heavy")?,
            plateaus: int(named, "rules/plateaus")?,
            caves: int(named, "rules/caves")?,
            cave_r: num(named, "rules/cave_r")?,
            cave_gap: num(named, "rules/cave_gap")?,
            cave_dark: num(named, "rules/cave_dark")?,
            fall_harm: num(named, "rules/fall_harm")?,
            sprout: num(named, "rules/sprout")?,
            plants_most: int(named, "rules/plants_most")?,
            venom_cost: num(named, "rules/venom_cost")?,
            venom_harm: num(named, "rules/venom_harm")?,
            guard: num(named, "rules/guard")?,
            display_cost: num(named, "rules/display_cost")?,
            pace: num(named, "rules/pace")?,
            decide_every: int(named, "rules/decide_every")?,
            rest_every: int(named, "rules/rest_every")?,
            weak: num(named, "rules/weak")?,
            weakest: num(named, "rules/weakest")?,
            meat: num(named, "rules/meat")?,
            meat_lasts: num(named, "rules/meat_lasts")?,
            cost_rest: num(named, "rules/cost_rest")?,
            cost_legs: num(named, "rules/cost_legs")?,
            cost_agility: num(named, "rules/cost_agility")?,
            cost_move: num(named, "rules/cost_move")?,
            cost_eye: num(named, "rules/cost_eye")?,
            cost_hearing: num(named, "rules/cost_hearing")?,
            cost_neuron: num(named, "rules/cost_neuron")?,
            cost_record: num(named, "rules/cost_record")?,
            cost_lesson: num(named, "rules/cost_lesson")?,
            cost_call: num(named, "rules/cost_call")?,
            cost_bite: num(named, "rules/cost_bite")?,
            seen_from: num(named, "rules/seen_from")?,
            still: num(named, "rules/still")?,
            lying: num(named, "rules/lying")?,
            echo: int(named, "rules/echo")?,
            signs_each: int(named, "rules/signs_each")?,
            signs_most: int(named, "rules/signs_most")?,
            sign_lasts: num(named, "rules/sign_lasts")?,
            sign_cost: num(named, "rules/sign_cost")?,
            read_reach: num(named, "rules/read_reach")?,
            hear_error: num(named, "rules/hear_error")?,
            v2_genes: flag(named, "rules/v2_genes")?,
            look_jump: num(named, "rules/look_jump")?,
            drives: flag(named, "rules/drives")?,
            filial_reach: num(named, "rules/filial_reach")?,
            care_reach: num(named, "rules/care_reach")?,
            youth_span: num(named, "rules/youth_span")?,
            brain_mutation: flag(named, "rules/brain_mutation")?,
            watching: flag(named, "rules/watching")?,
            mate_distance: num(named, "rules/mate_distance")?,
            mate_edge: num(named, "rules/mate_edge")?,
            hybrid_cost: num(named, "rules/hybrid_cost")?,
            refusals: flag(named, "rules/refusals")?,
            species_mate: flag(named, "rules/species_mate")?,
            tallies: flag(named, "rules/tallies")?,
            census: num(named, "rules/census")?,
            census_link: num(named, "rules/census_link")?,
            clade_min: int(named, "rules/clade_min")?,
            nursing: num(named, "rules/nursing")?,
            nurse_keep: num(named, "rules/nurse_keep")?,
            seen_looks: flag(named, "rules/seen_looks")?,
            exact_sums: flag(named, "rules/exact_sums")?,
            bud_alone: num(named, "rules/bud_alone")?,
            bud_cost: num(named, "rules/bud_cost")?,
            attack_cost: num(named, "rules/attack_cost")?,
            hurt_rest: num(named, "rules/hurt_rest")?,
            grass_hides: num(named, "rules/grass_hides")?,
            poison_moves: flag(named, "rules/poison_moves")?,
            poison_feeds: flag(named, "rules/poison_feeds")?,
            poison_grace: num(named, "rules/poison_grace")?,
            founder_store: num(named, "rules/founder_store")?,
            fixed: dict(named, "fixed/"),
            founder_genes: dict(named, "founder_genes/"),
            scenarios: scenarios(named)?,
        })
    }

    /// The rules as named arrays, as `read` takes them.
    pub fn write(&self, out: &mut Named) {
        out.put("rules/width", Array::scalar_f64(self.width));
        out.put("rules/height", Array::scalar_f64(self.height));
        out.put("rules/dt", Array::scalar_f64(self.dt));
        out.put("rules/cap", Array::scalar_i64(self.cap));
        out.put("rules/founders", Array::scalar_i64(self.founders));
        out.put("rules/spread", Array::scalar_f64(self.spread));
        out.put("rules/mutation", Array::scalar_f64(self.mutation));
        out.put("rules/breeding", Array::from_bool(&[], &[self.breeding]));
        out.put("rules/grass", Array::scalar_f64(self.grass));
        out.put("rules/ridges", Array::scalar_i64(self.ridges));
        out.put("rules/boulders", Array::scalar_i64(self.boulders));
        out.put("rules/garden", Array::from_bool(&[], &[self.garden]));
        out.put("rules/gap", Array::scalar_f64(self.gap));
        out.put("rules/plants", Array::scalar_i64(self.plants));
        out.put("rules/plant_hues", Array::from_f64(&[self.plant_hues.len()], &self.plant_hues));
        out.put("rules/plant_energy", Array::from_f64(&[self.plant_energy.len()], &self.plant_energy));
        out.put("rules/plant_poison", Array::from_f64(&[self.plant_poison.len()], &self.plant_poison));
        out.put("rules/regrow", Array::scalar_f64(self.regrow));
        out.put("rules/night", Array::from_bool(&[], &[self.night]));
        out.put("rules/day", Array::scalar_f64(self.day));
        out.put("rules/night_sight", Array::scalar_f64(self.night_sight));
        out.put("rules/speed", Array::scalar_f64(self.speed));
        out.put("rules/turn", Array::scalar_f64(self.turn));
        out.put("rules/lifespan", Array::scalar_f64(self.lifespan));
        out.put("rules/maturity", Array::scalar_f64(self.maturity));
        out.put("rules/rest_between_births", Array::scalar_f64(self.rest_between_births));
        out.put("rules/breed_at", Array::scalar_f64(self.breed_at));
        out.put("rules/endowment", Array::scalar_f64(self.endowment));
        out.put("rules/care", Array::scalar_f64(self.care));
        out.put("rules/young_cost", Array::scalar_f64(self.young_cost));
        out.put("rules/care_speed", Array::scalar_f64(self.care_speed));
        out.put("rules/birth_cost", Array::scalar_f64(self.birth_cost));
        out.put("rules/litter", Array::scalar_i64(self.litter));
        out.put("rules/keep", Array::scalar_f64(self.keep));
        out.put("rules/partner", Array::scalar_f64(self.partner));
        out.put("rules/floor", Array::scalar_i64(self.floor));
        out.put("rules/hunters", Array::scalar_i64(self.hunters));
        out.put("rules/hunter_store", Array::scalar_f64(self.hunter_store));
        out.put("rules/hunter_jaw", Array::scalar_f64(self.hunter_jaw));
        out.put("rules/hunter_spend", Array::scalar_f64(self.hunter_spend));
        out.put("rules/hunter_breed_at", Array::scalar_f64(self.hunter_breed_at));
        out.put("rules/hunter_maturity", Array::scalar_f64(self.hunter_maturity));
        out.put("rules/winter_fruit", Array::scalar_f64(self.winter_fruit));
        out.put("rules/reseed", Array::scalar_i64(self.reseed));
        out.put("rules/store", Array::scalar_f64(self.store));
        out.put("rules/newborn", Array::scalar_f64(self.newborn));
        out.put("rules/bite", Array::scalar_f64(self.bite));
        out.put("rules/reach", Array::scalar_f64(self.reach));
        out.put("rules/bite_cone", Array::scalar_f64(self.bite_cone));
        out.put("rules/pain", Array::scalar_f64(self.pain));
        out.put("rules/sick", Array::scalar_f64(self.sick));
        out.put("rules/health", Array::scalar_f64(self.health));
        out.put("rules/heal", Array::scalar_f64(self.heal));
        out.put("rules/damage", Array::scalar_f64(self.damage));
        out.put("rules/contact", Array::scalar_f64(self.contact));
        out.put("rules/mate_at", Array::scalar_f64(self.mate_at));
        out.put("rules/kin", Array::scalar_f64(self.kin));
        out.put("rules/joy", Array::scalar_f64(self.joy));
        out.put("rules/budding", Array::from_bool(&[], &[self.budding]));
        out.put("rules/inheritance", Array::from_bool(&[], &[self.inheritance]));
        out.put("rules/pebbles", Array::scalar_i64(self.pebbles));
        out.put("rules/stones", Array::scalar_i64(self.stones));
        out.put("rules/berry", Array::scalar_f64(self.berry));
        out.put("rules/chunk", Array::scalar_f64(self.chunk));
        out.put("rules/berry_rot", Array::scalar_f64(self.berry_rot));
        out.put("rules/chunk_rot", Array::scalar_f64(self.chunk_rot));
        out.put("rules/cost_carry", Array::scalar_f64(self.cost_carry));
        out.put("rules/push", Array::scalar_f64(self.push));
        out.put("rules/cold", Array::scalar_f64(self.cold));
        out.put("rules/shelter", Array::scalar_f64(self.shelter));
        out.put("rules/year", Array::scalar_f64(self.year));
        out.put("rules/winter", Array::scalar_f64(self.winter));
        out.put("rules/nuts", Array::scalar_i64(self.nuts));
        out.put("rules/nut_energy", Array::scalar_f64(self.nut_energy));
        out.put("rules/nut_window", Array::scalar_f64(self.nut_window));
        out.put("rules/kick_speed", Array::scalar_f64(self.kick_speed));
        out.put("rules/kick_drag", Array::scalar_f64(self.kick_drag));
        out.put("rules/kick_harm", Array::scalar_f64(self.kick_harm));
        out.put("rules/pits", Array::from_bool(&[], &[self.pits]));
        out.put("rules/pit_hold", Array::scalar_f64(self.pit_hold));
        out.put("rules/pit_heavy", Array::scalar_f64(self.pit_heavy));
        out.put("rules/plateaus", Array::scalar_i64(self.plateaus));
        out.put("rules/caves", Array::scalar_i64(self.caves));
        out.put("rules/cave_r", Array::scalar_f64(self.cave_r));
        out.put("rules/cave_gap", Array::scalar_f64(self.cave_gap));
        out.put("rules/cave_dark", Array::scalar_f64(self.cave_dark));
        out.put("rules/fall_harm", Array::scalar_f64(self.fall_harm));
        out.put("rules/sprout", Array::scalar_f64(self.sprout));
        out.put("rules/plants_most", Array::scalar_i64(self.plants_most));
        out.put("rules/venom_cost", Array::scalar_f64(self.venom_cost));
        out.put("rules/venom_harm", Array::scalar_f64(self.venom_harm));
        out.put("rules/guard", Array::scalar_f64(self.guard));
        out.put("rules/display_cost", Array::scalar_f64(self.display_cost));
        out.put("rules/pace", Array::scalar_f64(self.pace));
        out.put("rules/decide_every", Array::scalar_i64(self.decide_every));
        out.put("rules/rest_every", Array::scalar_i64(self.rest_every));
        out.put("rules/weak", Array::scalar_f64(self.weak));
        out.put("rules/weakest", Array::scalar_f64(self.weakest));
        out.put("rules/meat", Array::scalar_f64(self.meat));
        out.put("rules/meat_lasts", Array::scalar_f64(self.meat_lasts));
        out.put("rules/cost_rest", Array::scalar_f64(self.cost_rest));
        out.put("rules/cost_legs", Array::scalar_f64(self.cost_legs));
        out.put("rules/cost_agility", Array::scalar_f64(self.cost_agility));
        out.put("rules/cost_move", Array::scalar_f64(self.cost_move));
        out.put("rules/cost_eye", Array::scalar_f64(self.cost_eye));
        out.put("rules/cost_hearing", Array::scalar_f64(self.cost_hearing));
        out.put("rules/cost_neuron", Array::scalar_f64(self.cost_neuron));
        out.put("rules/cost_record", Array::scalar_f64(self.cost_record));
        out.put("rules/cost_lesson", Array::scalar_f64(self.cost_lesson));
        out.put("rules/cost_call", Array::scalar_f64(self.cost_call));
        out.put("rules/cost_bite", Array::scalar_f64(self.cost_bite));
        out.put("rules/seen_from", Array::scalar_f64(self.seen_from));
        out.put("rules/still", Array::scalar_f64(self.still));
        out.put("rules/lying", Array::scalar_f64(self.lying));
        out.put("rules/echo", Array::scalar_i64(self.echo));
        out.put("rules/signs_each", Array::scalar_i64(self.signs_each));
        out.put("rules/signs_most", Array::scalar_i64(self.signs_most));
        out.put("rules/sign_lasts", Array::scalar_f64(self.sign_lasts));
        out.put("rules/sign_cost", Array::scalar_f64(self.sign_cost));
        out.put("rules/read_reach", Array::scalar_f64(self.read_reach));
        out.put("rules/hear_error", Array::scalar_f64(self.hear_error));
        out.put("rules/v2_genes", Array::from_bool(&[], &[self.v2_genes]));
        out.put("rules/look_jump", Array::scalar_f64(self.look_jump));
        out.put("rules/drives", Array::from_bool(&[], &[self.drives]));
        out.put("rules/filial_reach", Array::scalar_f64(self.filial_reach));
        out.put("rules/care_reach", Array::scalar_f64(self.care_reach));
        out.put("rules/youth_span", Array::scalar_f64(self.youth_span));
        out.put("rules/brain_mutation", Array::from_bool(&[], &[self.brain_mutation]));
        out.put("rules/watching", Array::from_bool(&[], &[self.watching]));
        out.put("rules/mate_distance", Array::scalar_f64(self.mate_distance));
        out.put("rules/mate_edge", Array::scalar_f64(self.mate_edge));
        out.put("rules/hybrid_cost", Array::scalar_f64(self.hybrid_cost));
        out.put("rules/refusals", Array::from_bool(&[], &[self.refusals]));
        out.put("rules/species_mate", Array::from_bool(&[], &[self.species_mate]));
        out.put("rules/tallies", Array::from_bool(&[], &[self.tallies]));
        out.put("rules/census", Array::scalar_f64(self.census));
        out.put("rules/census_link", Array::scalar_f64(self.census_link));
        out.put("rules/clade_min", Array::scalar_i64(self.clade_min));
        out.put("rules/nursing", Array::scalar_f64(self.nursing));
        out.put("rules/nurse_keep", Array::scalar_f64(self.nurse_keep));
        out.put("rules/seen_looks", Array::from_bool(&[], &[self.seen_looks]));
        out.put("rules/exact_sums", Array::from_bool(&[], &[self.exact_sums]));
        out.put("rules/bud_alone", Array::scalar_f64(self.bud_alone));
        out.put("rules/bud_cost", Array::scalar_f64(self.bud_cost));
        out.put("rules/attack_cost", Array::scalar_f64(self.attack_cost));
        out.put("rules/hurt_rest", Array::scalar_f64(self.hurt_rest));
        out.put("rules/grass_hides", Array::scalar_f64(self.grass_hides));
        out.put("rules/poison_moves", Array::from_bool(&[], &[self.poison_moves]));
        out.put("rules/poison_feeds", Array::from_bool(&[], &[self.poison_feeds]));
        out.put("rules/poison_grace", Array::scalar_f64(self.poison_grace));
        out.put("rules/founder_store", Array::scalar_f64(self.founder_store));
        for (k, v) in &self.fixed { out.put(&format!("fixed/{k}"), Array::scalar_f64(*v)); }
        for (k, v) in &self.founder_genes { out.put(&format!("founder_genes/{k}"), Array::scalar_f64(*v)); }
        for (k, s) in self.scenarios.iter().enumerate() { for (key, v) in &s.cfg { out.put(&format!("scenario/{k}/{}/{key}", s.name), Array::scalar_f64(*v)); } for (key, v) in &s.lists { out.put(&format!("scenario_list/{k}/{}/{key}", s.name), Array::from_f64(&[v.len()], v)); } }
    }

    /// The scenario of this name, where the world has it.
    pub fn scenario(&self, name: &str) -> Option<&Scenario> {
        self.scenarios.iter().find(|s| s.name == name)
    }
}

fn dict(named: &Named, prefix: &str) -> BTreeMap<String, f64> {
    let mut out = BTreeMap::new();
    for name in &named.order {
        if let Some(key) = name.strip_prefix(prefix) {
            if let Ok(v) = num(named, name) {
                out.insert(key.to_string(), v);
            }
        }
    }
    out
}

fn scenarios(named: &Named) -> Result<Vec<Scenario>, Error> {
    let mut out: Vec<Scenario> = Vec::new();
    for name in &named.order {
        let (rest, list) = match (name.strip_prefix("scenario/"), name.strip_prefix("scenario_list/")) {
            (Some(rest), _) => (rest, false),
            (_, Some(rest)) => (rest, true),
            _ => continue,
        };
        let mut parts = rest.splitn(3, '/');
        let (k, scenario, key) = (parts.next(), parts.next(), parts.next());
        let (Some(k), Some(scenario), Some(key)) = (k, scenario, key) else {
            return Err(Error::Name);
        };
        let k: usize = k.parse().map_err(|_| Error::Name)?;
        while out.len() <= k {
            out.push(Scenario { name: String::new(), cfg: BTreeMap::new(), lists: BTreeMap::new() });
        }
        out[k].name = scenario.to_string();
        if list {
            out[k].lists.insert(key.to_string(), named.f64s(name)?);
        } else {
            out[k].cfg.insert(key.to_string(), num(named, name)?);
        }
    }
    Ok(out)
}
