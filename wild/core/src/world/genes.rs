// Written by core/check/world_codegen.py from the Python; do not edit.

//! `wild.genes`: each gene's name, range, start, spread, step and kind, and its index.

#![allow(clippy::approx_constant, clippy::excessive_precision)]

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// A number in its range.
    Real,
    /// A number read rounded (`np.rint`).
    Whole,
    /// An angle that wraps in its range.
    Turn,
    /// A value drawn anew at times, kept otherwise (the wiring).
    Draw,
}

pub const COUNT: usize = 64;
/// The genes before Evolution v2: a world without `v2_genes` draws these alone.
pub const V1: usize = 44;
pub const EYES: usize = 4;
pub const RAYS: usize = 12;
pub const REDRAW: f64 = 0.04;

pub const NAMES: [&str; COUNT] = ["size", "legs", "agility", "hearing", "accent", "hue", "gut", "venom", "jaw", "armour", "lust", "choosy", "willing", "court", "invest", "inherit", "eyes", "eye0_face", "eye0_width", "eye0_range", "eye1_face", "eye1_width", "eye1_range", "eye2_face", "eye2_width", "eye2_range", "eye3_face", "eye3_width", "eye3_range", "width", "recall", "records", "eta", "heat", "explore", "wake", "youth", "aging", "want", "hold", "wiring", "urge", "mimic", "invent", "brain_mutation", "filial", "imitate", "care_drive", "pain", "hue2", "pattern", "shade", "body", "leg_length", "ear_size", "ear_form", "horn_size", "horn_form", "tail_size", "tail_form", "crest_size", "crest_form", "spikes", "stalks"];
pub const LOW: [f64; COUNT] = [0.5, 0.5, 0.5, 5.0, 0.0, 0.0, 0.0, 0.0, 0.1, 0.0, 0.0, 0.0, 0.0, 1.0, 0.1, 0.0, 1.0, -3.141592653589793, 0.35, 3.0, -3.141592653589793, 0.35, 3.0, -3.141592653589793, 0.35, 3.0, -3.141592653589793, 0.35, 3.0, 16.0, 8.0, 8.0, -1.5, -1.3, 0.0, 0.05, 0.0, -0.5, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.0, 0.0, 0.25, 0.6, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
pub const HIGH: [f64; COUNT] = [2.0, 2.0, 2.0, 30.0, 1.0, 1.0, 1.0, 1.0, 2.0, 0.8, 1.0, 1.0, 1.0, 8.0, 0.8, 1.0, 4.0, 3.141592653589793, 2.2, 16.0, 3.141592653589793, 2.2, 16.0, 3.141592653589793, 2.2, 16.0, 3.141592653589793, 2.2, 16.0, 64.0, 32.0, 32.0, 0.5, 0.0, 3.0, 0.6, 600.0, 2.0, 0.03, 0.98, 1.0, 1.0, 1.0, 1.0, 0.2, 0.03, 1.0, 1.0, 2.0, 1.0, 1.0, 0.85, 1.8, 1.5, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
pub const START: [f64; COUNT] = [1.0, 1.0, 1.0, 14.0, 0.5, 0.6, 0.1, 0.0, 0.3, 0.1, 0.4, 0.3, 0.5, 3.0, 0.4, 1.0, 2.0, 0.35, 1.1, 8.0, -0.35, 1.1, 8.0, 1.6, 1.1, 8.0, -1.6, 1.1, 8.0, 32.0, 16.0, 16.0, 0.0, -0.7, 0.3, 0.2, 0.0, 1.0, 0.006, 0.85, 0.5, 0.6, 0.5, 0.3, 0.03, 0.01, 0.3, 0.2, 1.0, 0.1, 0.1, 0.55, 1.0, 0.6, 0.4, 0.5, 0.0, 0.5, 0.5, 0.5, 0.0, 0.5, 0.0, 0.0];
pub const SPREAD: [f64; COUNT] = [0.08, 0.08, 0.08, 1.5, 0.15, 0.08, 0.03, 0.0, 0.04, 0.03, 0.08, 0.08, 0.08, 0.3, 0.04, 0.0, 0.3, 0.25, 0.15, 1.0, 0.25, 0.15, 1.0, 0.25, 0.15, 1.0, 0.25, 0.15, 1.0, 3.0, 2.0, 2.0, 0.15, 0.1, 0.05, 0.03, 0.0, 0.15, 0.002, 0.03, 0.29, 0.08, 0.1, 0.08, 0.01, 0.002, 0.05, 0.05, 0.05, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03];
pub const STEP: [f64; COUNT] = [0.04, 0.04, 0.04, 0.8, 0.02, 0.03, 0.03, 0.03, 0.03, 0.02, 0.04, 0.04, 0.04, 0.2, 0.03, 0.03, 0.2, 0.12, 0.08, 0.5, 0.12, 0.08, 0.5, 0.12, 0.08, 0.5, 0.12, 0.08, 0.5, 2.0, 1.5, 1.5, 0.08, 0.05, 0.05, 0.02, 15.0, 0.08, 0.001, 0.02, 0.0, 0.04, 0.05, 0.04, 0.005, 0.002, 0.04, 0.04, 0.04, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02];
pub const KIND: [Kind; COUNT] = [Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Turn, Kind::Turn, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Whole, Kind::Turn, Kind::Real, Kind::Real, Kind::Turn, Kind::Real, Kind::Real, Kind::Turn, Kind::Real, Kind::Real, Kind::Turn, Kind::Real, Kind::Real, Kind::Whole, Kind::Whole, Kind::Whole, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Whole, Kind::Real, Kind::Real, Kind::Real, Kind::Draw, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Turn, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real, Kind::Real];
/// The looks (`genes.LOOKS`): a birth may make each jump (`look_jump`).
pub const LOOKS: [bool; COUNT] = [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];

/// Each gene's place in a genome, by its name.
pub mod at {
    pub const SIZE: usize = 0;
    pub const LEGS: usize = 1;
    pub const AGILITY: usize = 2;
    pub const HEARING: usize = 3;
    pub const ACCENT: usize = 4;
    pub const HUE: usize = 5;
    pub const GUT: usize = 6;
    pub const VENOM: usize = 7;
    pub const JAW: usize = 8;
    pub const ARMOUR: usize = 9;
    pub const LUST: usize = 10;
    pub const CHOOSY: usize = 11;
    pub const WILLING: usize = 12;
    pub const COURT: usize = 13;
    pub const INVEST: usize = 14;
    pub const INHERIT: usize = 15;
    pub const EYES: usize = 16;
    pub const EYE0_FACE: usize = 17;
    pub const EYE0_WIDTH: usize = 18;
    pub const EYE0_RANGE: usize = 19;
    pub const EYE1_FACE: usize = 20;
    pub const EYE1_WIDTH: usize = 21;
    pub const EYE1_RANGE: usize = 22;
    pub const EYE2_FACE: usize = 23;
    pub const EYE2_WIDTH: usize = 24;
    pub const EYE2_RANGE: usize = 25;
    pub const EYE3_FACE: usize = 26;
    pub const EYE3_WIDTH: usize = 27;
    pub const EYE3_RANGE: usize = 28;
    pub const WIDTH: usize = 29;
    pub const RECALL: usize = 30;
    pub const RECORDS: usize = 31;
    pub const ETA: usize = 32;
    pub const HEAT: usize = 33;
    pub const EXPLORE: usize = 34;
    pub const WAKE: usize = 35;
    pub const YOUTH: usize = 36;
    pub const AGING: usize = 37;
    pub const WANT: usize = 38;
    pub const HOLD: usize = 39;
    pub const WIRING: usize = 40;
    pub const URGE: usize = 41;
    pub const MIMIC: usize = 42;
    pub const INVENT: usize = 43;
    pub const BRAIN_MUTATION: usize = 44;
    pub const FILIAL: usize = 45;
    pub const IMITATE: usize = 46;
    pub const CARE_DRIVE: usize = 47;
    pub const PAIN: usize = 48;
    pub const HUE2: usize = 49;
    pub const PATTERN: usize = 50;
    pub const SHADE: usize = 51;
    pub const BODY: usize = 52;
    pub const LEG_LENGTH: usize = 53;
    pub const EAR_SIZE: usize = 54;
    pub const EAR_FORM: usize = 55;
    pub const HORN_SIZE: usize = 56;
    pub const HORN_FORM: usize = 57;
    pub const TAIL_SIZE: usize = 58;
    pub const TAIL_FORM: usize = 59;
    pub const CREST_SIZE: usize = 60;
    pub const CREST_FORM: usize = 61;
    pub const SPIKES: usize = 62;
    pub const STALKS: usize = 63;
}

/// `World._zero_counts` as JSON for a world of two plant kinds; `log.rs` sizes its
/// `bites` by the world's kinds.
pub const ZERO_COUNTS: &str = "{\"births\": 0, \"deaths\": {\"starved\": 0, \"old age\": 0, \"poisoned\": 0, \"killed\": 0, \"removed\": 0}, \"ages\": [], \"litters\": 0, \"mated\": 0, \"budded\": 0, \"reseeds\": 0, \"attacks\": 0, \"grabs\": 0, \"drops\": 0, \"pushes\": 0, \"shoves\": 0, \"broken\": 0, \"refused\": 0, \"food_carried_m\": 0.0, \"kicks\": 0, \"hits\": 0, \"pits\": 0, \"trapped\": 0, \"falls\": 0, \"sprouted\": 0, \"nuts_tried\": 0, \"nuts_opened\": 0, \"gifts\": 0, \"displays\": 0, \"flung\": 0, \"marks\": 0, \"reads\": 0, \"young_born\": 0, \"young_grown\": 0, \"young_died\": 0, \"fed_young\": [0, 0, 0], \"calls_near_kin\": 0, \"calls_far_from_kin\": 0, \"herd_bites\": 0, \"felled\": 0, \"food_carried_far\": 0, \"eaten_held\": 0, \"eaten_from_ground\": 0, \"eaten_stored_in_winter\": 0, \"night_rest\": 0, \"night_rest_enclosed\": 0.0, \"income\": [0.0, 0.0, 0.0], \"spent\": [0.0, 0.0, 0.0], \"moments\": [0, 0, 0], \"species_income\": [0.0, 0.0], \"species_moments\": [0, 0], \"calls\": [0, 0, 0], \"poisoned\": [0, 0, 0], \"bites\": [[0, 0], [0, 0], [0, 0]], \"actions\": [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]]}";
