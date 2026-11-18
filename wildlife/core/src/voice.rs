//! An animal's voice (`wild/brain.py`'s `Speaker` and `Voice`, `wild/voice.py`'s `word_of`):
//! a word as its own ear gets it, the syllables an ear recognises in a word, the words it keeps
//! and the word it chooses to say. The draws are NumPy's, draw for draw (`cadence_core::rng`).

use cadence_core::np;
use cadence_core::rng::Pcg64;

pub const NOTES: usize = 4; // a call: a word of up to four syllables
pub const SYLLABLES: usize = 85;
pub const BANDS: usize = 24; // what an ear hears of a syllable: consonant, vowel, pitch
pub const SOUND: usize = 20; // the consonant and the vowel: what a syllable is
pub const CALL_WIDTH: usize = NOTES * BANDS;
pub const WORD_SIZES: [i64; 6] = [1, 2, 2, 3, 3, 4];

/// `Speaker`: an animal's own voice as its ear gets each syllable (`table`, a row of `BANDS`
/// a syllable, computed by `wild.voice.ear` when the mind is made).
#[derive(Clone, Debug, PartialEq)]
pub struct Speaker {
    pub table: Vec<f64>,
}

impl Speaker {
    /// `code`: a word as its own ear gets it when it says the word itself.
    pub fn code(&self, notes: &[i64]) -> Result<Vec<f64>, String> {
        let mut out = vec![0.0; CALL_WIDTH];
        let count = self.table.len() / BANDS;
        for (i, &s) in notes.iter().take(NOTES).enumerate() {
            let at = if s < 0 { s + count as i64 } else { s }; // Python's index from the end
            if at < 0 || at >= count as i64 {
                return Err(format!("index {s} is out of bounds for axis 0 with size {count}"));
            }
            let at = at as usize;
            out[i * BANDS..(i + 1) * BANDS].copy_from_slice(&self.table[at * BANDS..(at + 1) * BANDS]);
        }
        Ok(out)
    }

    /// `notes`: the syllables of a word as an ear got it, each the syllable whose consonant and
    /// vowel in its own voice lie nearest; a row too quiet ends the word.
    pub fn notes(&self, code: &[f64]) -> Vec<i64> {
        let count = self.table.len() / BANDS;
        let mut word = Vec::new();
        for row in code.chunks_exact(BANDS).take(NOTES) {
            if np::norm(row) < 0.3 {
                break;
            }
            let scores: Vec<f64> =
                (0..count).map(|s| np::dot(&self.table[s * BANDS..s * BANDS + SOUND], &row[..SOUND])).collect();
            word.push(np::argmax(&scores) as i64);
        }
        word
    }
}

/// `wild.voice.word_of(seed, rng)` with the mind's generator: a random word of one to four
/// syllables.
pub fn word_of(rng: &mut Pcg64) -> Vec<i64> {
    let n = WORD_SIZES[rng.choice(WORD_SIZES.len())];
    (0..n).map(|_| rng.integers(0, SYLLABLES as i64)).collect()
}

/// `numpy.random.Generator.choice(n, p=p)`'s checks of `p` before it draws: a sum (Kahan's,
/// NumPy's `kahan_sum`) that is a number, no entry below zero, and the sum within the square
/// root of the machine epsilon of one.
fn checked(p: &[f64]) -> Result<(), String> {
    let mut sum = p.first().copied().unwrap_or(0.0);
    let mut c = 0.0f64;
    for &x in p.iter().skip(1) {
        let y = x - c;
        let t = sum + y;
        c = (t - sum) - y;
        sum = t;
    }
    if sum.is_nan() {
        return Err("Probabilities contain NaN".into());
    }
    if p.iter().any(|&x| x < 0.0) {
        return Err("Probabilities are not non-negative".into());
    }
    if (sum - 1.0).abs() > f64::EPSILON.sqrt() {
        return Err("Probabilities do not sum to 1".into());
    }
    Ok(())
}

/// `Voice.choose`: the word to say. `held` are the words the mind keeps with their depths
/// (`Voice.held`): a kept word drawn by depth, or with the gene `invent` a new one made from a
/// kept word (one syllable changed, added or dropped, or two kept words joined).
pub fn choose(held: &[(Vec<i64>, f64)], rng: &mut Pcg64, invent: f64) -> Result<Vec<i64>, String> {
    if held.is_empty() {
        return Ok(word_of(rng));
    }
    let depth: Vec<f64> = held.iter().map(|(_, d)| *d).collect();
    let total = np::sum(&depth);
    let share: Vec<f64> = depth.iter().map(|d| d / total).collect();
    checked(&share)?;
    let mut first = held[rng.choice_p(&share)].0.clone();
    if rng.random() >= invent {
        return Ok(first);
    }
    let how = rng.integers(0, 4);
    if how == 0 && held.len() > 1 {
        // two kept words joined
        checked(&share)?;
        let second = &held[rng.choice_p(&share)].0;
        first.extend_from_slice(second);
        first.truncate(NOTES);
        return Ok(first);
    }
    if how == 1 && first.len() < NOTES {
        // a syllable added
        let at = rng.integers(0, first.len() as i64 + 1) as usize;
        let s = rng.integers(0, SYLLABLES as i64);
        first.insert(at, s);
        return Ok(first);
    }
    if how == 2 && first.len() > 1 {
        // a syllable dropped
        let at = rng.integers(0, first.len() as i64) as usize;
        first.remove(at);
        return Ok(first);
    }
    let at = rng.integers(0, first.len() as i64) as usize; // a syllable changed
    first[at] = rng.integers(0, SYLLABLES as i64);
    Ok(first)
}
