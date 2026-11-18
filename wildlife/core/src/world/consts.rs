// Written by core/check/world_codegen.py from the Python; do not edit.

//! `wild.world`'s constants: actions, kinds of things, minds, items and their sizes.

#![allow(clippy::approx_constant, clippy::excessive_precision)]

pub const REST: i64 = 0;
pub const WALK: i64 = 1;
pub const RUN: i64 = 2;
pub const LEFT: i64 = 3;
pub const RIGHT: i64 = 4;
pub const BITE: i64 = 5;
pub const MATE: i64 = 6;
pub const CALL: i64 = 7;
pub const GRAB: i64 = 8;
pub const DROP: i64 = 9;
pub const KICK: i64 = 10;
pub const GUARD: i64 = 11;
pub const DISPLAY: i64 = 12;
pub const MARK: i64 = 13;
pub const ACTIONS: [&str; 14] = ["rest", "walk", "run", "left", "right", "bite", "mate", "call", "grab", "drop", "kick", "guard", "display", "mark"];
pub const SIGN_HUE: f64 = 0.13;
pub const SIGN_RADIUS: f64 = 0.12;
pub const BERRY: i64 = 0;
pub const CHUNK: i64 = 1;
pub const PEBBLE: i64 = 2;
pub const STONE: i64 = 3;
pub const NUT: i64 = 4;
pub const ITEMS: [&str; 5] = ["berry", "chunk", "pebble", "stone", "nut"];
pub const ITEM_RADIUS: [f64; 5] = [0.15, 0.18, 0.2, 0.45, 0.22];
pub const ITEM_WEIGHT: [f64; 5] = [0.05, 0.3, 1.0, 6.0, 0.4];
pub const NUT_HUE: f64 = 0.08;
pub const NOTHING: i64 = -1;
pub const WALL: i64 = -2;
pub const PLANT: i64 = 0;
pub const ANIMAL: i64 = 1;
pub const MEAT: i64 = 2;
pub const ROCK: i64 = 3;
pub const KINDS: [&str; 4] = ["plant", "animal", "meat", "rock"];
pub const LEARNER: i64 = 0;
pub const FROZEN: i64 = 1;
pub const RANDOM: i64 = 2;
pub const MINDS: [&str; 3] = ["learner", "frozen twin", "random"];
pub const CAUSES: [&str; 5] = ["starved", "old age", "poisoned", "killed", "removed"];
pub const NOTES: i64 = 4;
pub const SYLLABLES: i64 = 85;
pub const BANDS: i64 = 24;
pub const HEARD: i64 = 96;
pub const SAND: f64 = 0.11;
pub const GRASS: f64 = 0.33;
