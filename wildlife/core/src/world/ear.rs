//! `wild/voice.py`'s voice and ear, and the world's reads of them (`World.voice`, `loudness`,
//! `heard_as`): a voice from a body (`Voice.of_body`), the accent of a word's k-th syllable
//! (`_accent`), a syllable's letters (`syllable`, `spell`), and what a word is to an ear (`ear`):
//! per syllable its consonant over the ear's ten bands, its vowel's quality over the bands and the
//! speaker's pitch on four tuned cells, each at unit length. One ear serves every user: a word
//! heard (`hearing.rs`), the syllable the sense pass's ears get, a sign read, and a mind's own
//! voice (`table`, the `Speaker`'s table of `wild/brain.py`).
//!
//! The arithmetic is the Python's in its order, its C library calls through `cadence_core::np`.
//! The bands and the pitch cells are `np.geomspace`'s, written by their values (the same bits on
//! macOS ARM and Linux ARM). The unit lengths are `np.linalg.norm`, a BLAS dot natively: here
//! summed in order (`np::norm`), as NumPy sums it under Pyodide; natively the two lie within
//! rounding (`world_replay.py ear` reports the gap).

use cadence_core::np;
use cadence_core::state::Error;

use super::consts::{BANDS, HEARD, NOTES, SYLLABLES};
use super::genes::at;
use super::World;

/// A syllable's consonants (`CONSONANTS`) and vowels (`VOWELS`): syllable `i` is consonant
/// `i / 5` and vowel `i % 5`.
pub const CONSONANTS: [&str; 17] = ["", "b", "d", "g", "p", "t", "k", "m", "n", "s", "sh", "f", "l", "w", "y", "!", "rr"];
pub const VOWELS: [&str; 5] = ["a", "e", "i", "o", "u"];

/// The ear's bands: their edges (`EAR_BANDS`, `np.geomspace(150, 8000, 11)`).
pub const EDGES: [f64; 11] = [150.0, 223.24982742697276, 332.269902974487, 494.52798998820793, 736.0219228178332,
                              1095.4451150103325, 1630.3862192118468, 2426.556280522395, 3611.521805789739,
                              5375.144132608715, 8000.0];
/// The bands an ear hears a consonant and a vowel over (`len(EAR_BANDS) - 1`).
pub const EAR: usize = 10;
/// The tuned cells for the speaker's pitch (`PITCH_CELLS`, `np.geomspace(110, 520, 4)`).
pub const PITCH_CELLS: [f64; 4] = [110.0, 184.61326564519462, 309.8368895653022, 520.0];
/// A syllable to an ear (`FEATURES`): consonant, vowel, pitch.
pub const FEATURES: usize = 2 * EAR + PITCH_CELLS.len();
const _: () = assert!(FEATURES == BANDS as usize);

/// Each vowel's formants (Hz, `FORMANTS`) and the gains of the three.
const FORMANTS: [[f64; 3]; 5] = [[800.0, 1200.0, 2600.0], [480.0, 1900.0, 2600.0], [300.0, 2300.0, 3100.0],
                                 [500.0, 880.0, 2500.0], [330.0, 760.0, 2350.0]];
const GAINS: [f64; 3] = [1.0, 0.7, 0.35];

/// A speaker (`Voice`): its pitch (Hz), its formants' scale, its syllables a second, its line's
/// accent (0 to 1) and how far it carries.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Voice {
    pub pitch: f64,
    pub scale: f64,
    pub speed: f64,
    pub accent: f64,
    pub loud: f64,
}

impl Default for Voice {
    /// `Voice()`: the voice of no one (a sign read, a word the page says).
    fn default() -> Voice {
        Voice { pitch: 220.0, scale: 1.0, speed: 5.0, accent: 0.5, loud: 0.6 }
    }
}

impl Voice {
    /// `Voice.of_body(size, accent, jaw, legs, agility)`: size sets the pitch and the formants,
    /// jaw and size how loud, legs and agility how fast it speaks.
    pub fn of_body(size: f64, accent: f64, jaw: f64, legs: f64, agility: f64) -> Voice {
        Voice {
            pitch: 330.0 / np::pow(size, 0.8),
            scale: 1.18 / np::pow(size, 0.35),
            speed: 5.5 * (0.7 + 0.3 * (legs + agility) / 2.0) / np::pow(size, 0.25),
            accent,
            loud: loudness(jaw, size),
        }
    }
}

/// How far a voice carries, from jaw and size (`World.loudness`, `Voice.of_body`'s ``loud``).
#[inline]
pub fn loudness(jaw: f64, size: f64) -> f64 {
    np::clip(0.35 + 0.5 * jaw * size, 0.2, 1.2)
}

/// The accent's colour of a word's k-th syllable (`_accent`): its pitch at the start and the
/// end (shares of the voice's pitch), its vowel's shift, its consonant's length.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Accent {
    pub start: f64,
    pub end: f64,
    pub vowel: f64,
    pub consonant: f64,
}

pub fn accent(voice: &Voice, k: usize) -> Accent {
    let a = 2.0 * std::f64::consts::PI * voice.accent;
    let k = k as f64;
    Accent {
        start: 1.0 + 0.13 * np::sin(3.0 * a + 1.9 * k),
        end: 1.0 + 0.13 * np::sin(5.0 * a + 2.7 * k + 1.3),
        vowel: 1.0 + 0.05 * np::sin(7.0 * a + 1.1 * k + 0.4),
        consonant: 1.0 + 0.2 * np::sin(2.0 * a + 2.3 * k + 2.1),
    }
}

/// `syllable(index)`: its consonant and vowel, by their places in `CONSONANTS` and `VOWELS`, as
/// Python indexes them (``index // 5``, from the end where it is below zero; ``index % 5``).
pub fn syllable(index: i64) -> Result<(usize, usize), Error> {
    let c = index.div_euclid(VOWELS.len() as i64);
    let c = if c < 0 { c + CONSONANTS.len() as i64 } else { c };
    if !(0..CONSONANTS.len() as i64).contains(&c) {
        return Err(Error::Shape(format!("no syllable {index}")));
    }
    Ok((c as usize, index.rem_euclid(VOWELS.len() as i64) as usize))
}

/// `spell(word)`: a word as letters, for people (``[16, 47]`` is "baso").
pub fn spell(word: &[i64]) -> Result<String, Error> {
    let mut out = String::new();
    for &i in word {
        let (c, v) = syllable(i)?;
        out.push_str(CONSONANTS[c]);
        out.push_str(VOWELS[v]);
    }
    Ok(out)
}

/// The ear's reads that hold for every word: the bands' middles' logs and the width of a bump.
struct Bands {
    log_mids: [f64; EAR],
    width: f64,
    log_cells: [f64; 4],
}

impl Bands {
    fn new() -> Bands {
        let mut log_mids = [0.0; EAR];
        for (i, m) in log_mids.iter_mut().enumerate() {
            *m = np::log(np::sqrt(EDGES[i] * EDGES[i + 1]));
        }
        Bands { log_mids, width: 0.6 * np::log(EDGES[1] / EDGES[0]), log_cells: PITCH_CELLS.map(np::log) }
    }

    /// `bump(f, a)`: a bump of height ``a`` over the bands, at ``f`` Hz (1 at least).
    fn bump(&self, f: f64, a: f64) -> [f64; EAR] {
        let at = np::log(if 1.0 > f { 1.0 } else { f });  // max(f, 1.0): f unless 1.0 is larger
        self.log_mids.map(|m| {
            let z = (m - at) / self.width;
            a * np::exp(-0.5 * (z * z))
        })
    }
}

fn add(c: &mut [f64; EAR], b: &[f64; EAR]) {
    for (x, y) in c.iter_mut().zip(b) {
        *x += y;
    }
}

fn sum(a: &[f64; EAR], b: &[f64; EAR]) -> [f64; EAR] {
    let mut out = *a;
    add(&mut out, b);
    out
}

/// `unit(v)`: at unit length (``v / (norm(v) + 1e-9)``).
fn unit(v: &[f64]) -> Vec<f64> {
    let n = np::norm(v) + 1e-9;
    v.iter().map(|x| x / n).collect()
}

/// `ear(word, voice)`: what a word is to an ear, a row of `FEATURES` a syllable: the consonant's
/// sound over the bands (silence for none), the vowel's formants over the bands in the frame of
/// the speaker's formant scale, the speaker's pitch on the tuned cells; each at unit length.
pub fn ear(word: &[i64], voice: &Voice) -> Result<Vec<f64>, Error> {
    let b = Bands::new();
    let mut out = Vec::with_capacity(word.len() * FEATURES);
    for (k, &index) in word.iter().enumerate() {
        let (cons, vow) = syllable(index)?;
        let acc = accent(voice, k);
        let mut c = [0.0; EAR];
        match CONSONANTS[cons] {
            "b" | "p" | "d" | "t" | "g" | "k" | "s" | "sh" | "f" | "!" => {
                let (low, high) = noise(CONSONANTS[cons]);
                let lowest = if matches!(CONSONANTS[cons], "b" | "d" | "g") { Some(b.bump(250.0, 0.5)) } else { None };
                let first = b.bump(np::sqrt(low * high), 1.0);
                add(&mut c, &match lowest { Some(l) => sum(&first, &l), None => first.map(|x| x + 0.0) });
                if matches!(CONSONANTS[cons], "s" | "sh" | "f" | "t" | "!") {
                    add(&mut c, &b.bump(high, 0.4));
                } else {
                    c = c.map(|x| x + 0.0);
                }
            }
            "m" | "n" => {
                let second = b.bump(if CONSONANTS[cons] == "m" { 1000.0 } else { 1500.0 }, 0.35);
                add(&mut c, &sum(&b.bump(260.0, 1.0), &second));
            }
            "l" | "w" | "y" => {
                let formants = match CONSONANTS[cons] {
                    "l" => [380.0, 1300.0, 2800.0],
                    "w" => [300.0, 650.0, 2200.0],
                    _ => [280.0, 2300.0, 3000.0],
                };
                for (f, a) in formants.iter().zip(GAINS) {
                    add(&mut c, &b.bump(*f, a));
                }
            }
            "rr" => add(&mut c, &sum(&b.bump(700.0, 0.6), &b.bump(1300.0, 0.6))),
            _ => {}
        }
        let mut v = [0.0; EAR];
        for (f, a) in FORMANTS[vow].iter().zip(GAINS) {
            add(&mut v, &b.bump(f * acc.vowel, a));
        }
        let pitch = voice.pitch * 0.5 * (acc.start + acc.end);
        let at = np::log(pitch);
        let p: Vec<f64> = b.log_cells.iter().map(|m| {
            let z = (m - at) / 0.35;
            np::exp(-0.5 * (z * z))
        }).collect();
        if c.iter().any(|&x| x != 0.0) {
            out.extend(unit(&c));
        } else {
            out.extend(c);
        }
        out.extend(unit(&v));
        out.extend(unit(&p));
    }
    Ok(out)
}

/// A consonant's band (Hz, `BANDS`): where its burst or hiss lies.
fn noise(cons: &str) -> (f64, f64) {
    match cons {
        "b" | "p" => (300.0, 1200.0),
        "d" => (2500.0, 4500.0),
        "t" => (2500.0, 5000.0),
        "g" => (1300.0, 2600.0),
        "k" => (1300.0, 3000.0),
        "s" => (4500.0, 9000.0),
        "sh" => (2000.0, 4200.0),
        "f" => (1200.0, 7000.0),
        _ => (1500.0, 6000.0), // "!"
    }
}

/// A voice's own syllables as its ear gets each said alone (`Speaker.table` of `wild/brain.py`):
/// a row of `FEATURES` for each of the `SYLLABLES`.
pub fn table(voice: &Voice) -> Vec<f64> {
    let mut out = Vec::with_capacity(SYLLABLES as usize * FEATURES);
    for s in 0..SYLLABLES {
        out.extend(ear(&[s], voice).expect("a syllable in range"));
    }
    out
}

impl World {
    /// `voice(slot)`: an animal's voice, from its body's genes and its line's accent.
    pub fn voice(&self, slot: usize) -> Voice {
        Voice::of_body(self.gene(slot, at::SIZE), self.gene(slot, at::ACCENT), self.gene(slot, at::JAW),
                       self.gene(slot, at::LEGS), self.gene(slot, at::AGILITY))
    }

    /// `loudness(slot)`: how far its voice carries.
    pub fn loudness(&self, slot: usize) -> f64 {
        loudness(self.gene(slot, at::JAW), self.gene(slot, at::SIZE))
    }

    /// `heard_as(word, slot)`: a word said by ``slot`` as an ear gets it, `HEARD` values, zeros
    /// past the word's end (the Python keeps these by the speaker's uid; a uid's voice never
    /// changes, so each is the same computed again).
    pub fn heard_as(&self, word: &[i64], slot: usize) -> Result<Vec<f64>, Error> {
        if word.len() > NOTES as usize {
            return Err(Error::Shape(format!("a word of {} syllables", word.len())));
        }
        let mut out = vec![0.0; HEARD as usize];
        let got = ear(word, &self.voice(slot))?;
        out[..got.len()].copy_from_slice(&got);
        Ok(out)
    }
}

// -- the ear's own call (`lib.rs` exports it as `wild_world_ear`) ------------------------------

/// The ear on named arrays, for its gate: ``bodies`` (rows of size, accent, jaw, legs, agility)
/// and ``words`` (rows of `NOTES` syllables, -1 where none; a word is its syllables of 0 and
/// above, as `heard_as` takes them). Gives, for each body's voice and then `Voice()`: ``voice``
/// (pitch, scale, speed, accent, loud), ``table`` (every syllable alone) and ``heard`` (each
/// word, `HEARD` values); with ``spelled`` (the words' letters, one a line), the bands' edges
/// and the pitch cells.
pub fn call_ear(input: &cadence_core::state::Named) -> Result<cadence_core::state::Named, Error> {
    use cadence_core::state::{Array, Named};

    let bodies = input.f64s("bodies")?;
    let words = input.i64s("words")?;
    let notes = NOTES as usize;
    let mut voices: Vec<Voice> = bodies.chunks_exact(5).map(|b| Voice::of_body(b[0], b[1], b[2], b[3], b[4])).collect();
    voices.push(Voice::default());
    let words: Vec<Vec<i64>> = words.chunks_exact(notes).map(|w| w.iter().copied().filter(|&v| v >= 0).collect()).collect();
    let (n, m) = (voices.len(), words.len());
    let mut voice = Vec::with_capacity(n * 5);
    let mut tables = Vec::with_capacity(n * SYLLABLES as usize * FEATURES);
    let mut heard = Vec::with_capacity(n * m * HEARD as usize);
    for v in &voices {
        voice.extend([v.pitch, v.scale, v.speed, v.accent, v.loud]);
        tables.extend(table(v));
        for w in &words {
            let mut out = vec![0.0; HEARD as usize];
            let got = ear(w, v)?;
            out[..got.len()].copy_from_slice(&got);
            heard.extend(out);
        }
    }
    let spelled = words.iter().map(|w| spell(w)).collect::<Result<Vec<_>, _>>()?.join("\n");
    let mut out = Named::new();
    out.put("voice", Array::from_f64(&[n, 5], &voice));
    out.put("table", Array::from_f64(&[n, SYLLABLES as usize, FEATURES], &tables));
    out.put("heard", Array::from_f64(&[n, m, HEARD as usize], &heard));
    super::named::put_text(&mut out, "spelled", &spelled);
    out.put("edges", Array::from_f64(&[EDGES.len()], &EDGES));
    out.put("pitch_cells", Array::from_f64(&[PITCH_CELLS.len()], &PITCH_CELLS));
    Ok(out)
}
