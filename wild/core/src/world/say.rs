//! A word said aloud (`wild.voice.say`): the samples of a word (syllable indices) in a voice, at
//! `RATE`, so a page plays what an animal says and hears in its own voice with no Python. The word
//! is said in one breath: one voice source runs through it, its pitch and formants gliding from
//! each syllable's targets to the next; the voice drops under a voiceless consonant; bursts and
//! hisses overlap the end of the vowel before them; one rise at the word's start, one fall at its
//! end.
//!
//! The draws are the Python's (`default_rng([seed, accent * 1e6, 7])`, its standard normals); a
//! consonant's band is shaped by a discrete Fourier transform where NumPy takes its FFT, so the
//! samples sit within float rounding of the Python's (a sound, not a state: no gate holds it to
//! the bit).

use std::f64::consts::PI;

use cadence_core::np;
use cadence_core::rng::Pcg64;

use super::ear::{syllable, Voice, CONSONANTS, VOWELS};

/// `wild.voice.RATE`: samples a second.
pub const RATE: f64 = 22050.0;

fn formants(vowel: &str) -> [f64; 3] {
    match vowel {
        "a" => [800.0, 1200.0, 2600.0],
        "e" => [480.0, 1900.0, 2600.0],
        "i" => [300.0, 2300.0, 3100.0],
        "o" => [500.0, 880.0, 2500.0],
        _ => [330.0, 760.0, 2350.0],
    }
}

const WIDTHS: [f64; 3] = [90.0, 120.0, 180.0];

/// A consonant's band (Hz): where its noise or burst lies.
fn band(cons: &str) -> Option<(f64, f64)> {
    Some(match cons {
        "b" | "p" => (300.0, 1200.0),
        "d" => (2500.0, 4500.0),
        "t" => (2500.0, 5000.0),
        "g" => (1300.0, 2600.0),
        "k" => (1300.0, 3000.0),
        "s" => (4500.0, 9000.0),
        "sh" => (2000.0, 4200.0),
        "f" => (1200.0, 7000.0),
        "!" => (1500.0, 6000.0),
        _ => return None,
    })
}

fn glide(cons: &str) -> Option<[f64; 3]> {
    Some(match cons {
        "l" => [380.0, 1300.0, 2800.0],
        "w" => [300.0, 650.0, 2200.0],
        "y" => [280.0, 2300.0, 3000.0],
        "m" => [260.0, 1000.0, 2400.0],
        "n" => [260.0, 1500.0, 2500.0],
        _ => return None,
    })
}

const VOICELESS: [&str; 7] = ["p", "t", "k", "s", "sh", "f", "!"];

/// `_accent(voice, k)`: the k-th syllable's pitch contour, vowel shift and consonant length.
fn accent(voice: &Voice, k: usize) -> [f64; 4] {
    let a = 2.0 * PI * voice.accent;
    let k = k as f64;
    [1.0 + 0.13 * np::sin(3.0 * a + 1.9 * k), 1.0 + 0.13 * np::sin(5.0 * a + 2.7 * k + 1.3),
     1.0 + 0.05 * np::sin(7.0 * a + 1.1 * k + 0.4), 1.0 + 0.2 * np::sin(2.0 * a + 2.3 * k + 2.1)]
}

/// `_noise_band(n, low, high, rng)`: noise shaped to a band (its spectrum weighted by a bell on
/// the log of frequency, centred on the band's geometric middle), at most 1 in size.
fn noise_band(n: usize, low: f64, high: f64, rng: &mut Pcg64) -> Vec<f64> {
    let m = n.max(2);
    let x: Vec<f64> = (0..m).map(|_| rng.standard_normal()).collect();
    let bins = m / 2 + 1;
    let centre = (low * high).sqrt().ln();
    let spread = 0.5 * (high / low).ln() + 1e-9;
    let mut re = vec![0.0; bins];
    let mut im = vec![0.0; bins];
    for k in 0..bins {
        let freq = k as f64 * RATE / m as f64;
        let z = (freq.max(1.0).ln() - centre) / spread;
        let shape = (-0.5 * z * z).exp();
        let (mut sr, mut si) = (0.0, 0.0);
        for (t, &v) in x.iter().enumerate() {
            let ang = -2.0 * PI * (k * t % m) as f64 / m as f64;
            sr += v * ang.cos();
            si += v * ang.sin();
        }
        re[k] = sr * shape;
        im[k] = si * shape;
    }
    // the inverse of a real signal's spectrum (`irfft`): the bins past the first and below the
    // middle count twice
    let mut out = vec![0.0; n];
    for (t, o) in out.iter_mut().enumerate() {
        let mut s = re[0];
        for k in 1..bins {
            let ang = 2.0 * PI * (k * t % m) as f64 / m as f64;
            let w = if m.is_multiple_of(2) && k == bins - 1 { 1.0 } else { 2.0 };
            s += w * (re[k] * ang.cos() - im[k] * ang.sin());
        }
        *o = s / m as f64;
    }
    let top = out.iter().fold(0.0f64, |a, &v| a.max(v.abs()));
    out.iter().map(|&v| v / (top + 1e-9)).collect()
}

/// `_source(pitch, tracks, scale)`: a voice source at a gliding pitch, its harmonics' gains read
/// from the moving formants every 32 samples and held between.
fn source(pitch: &[f64], tracks: &[Vec<f64>; 3], scale: f64) -> Vec<f64> {
    let n = pitch.len();
    let mut phase = Vec::with_capacity(n);
    let mut run = 0.0;
    for &p in pitch {
        run += p;
        phase.push(2.0 * PI * run / RATE);
    }
    let low = pitch.iter().cloned().fold(f64::INFINITY, f64::min);
    let top = (6000.0 / low.max(40.0)).min(28.0) as usize;
    let mut out = vec![0.0; n];
    for g in (0..n).step_by(32) {
        let mut gains = vec![0.0; top];
        for (h, gain) in gains.iter_mut().enumerate() {
            let k = (h + 1) as f64;
            let freq = k * pitch[g];
            let mut v = 0.0;
            for (f, (w, a)) in [0, 1, 2].iter().map(|&i| tracks[i][g]).zip(WIDTHS.iter().zip([1.0, 0.7, 0.35])) {
                let z = (freq - f * scale) / (w * scale);
                v += a * (-0.5 * z * z).exp();
            }
            *gain = if freq > 0.45 * RATE { 0.0 } else { v / k };
        }
        for t in g..(g + 32).min(n) {
            let mut s = 0.0;
            for (h, &gain) in gains.iter().enumerate() {
                if gain != 0.0 {
                    s += gain * ((h + 1) as f64 * phase[t]).sin();
                }
            }
            out[t] = s;
        }
    }
    out
}

/// `_smooth(x, seconds)`: a moving average by running sums.
fn smooth(x: &[f64], seconds: f64) -> Vec<f64> {
    let width = ((seconds * RATE) as usize).max(1);
    let half = width / 2;
    let (first, last) = (x[0], x[x.len() - 1]);
    let padded: Vec<f64> = std::iter::repeat_n(first, half + 1).chain(x.iter().copied()).chain(std::iter::repeat_n(last, width - half)).collect();
    let mut sums = Vec::with_capacity(padded.len());
    let mut run = 0.0;
    for v in padded {
        run += v;
        sums.push(run);
    }
    (0..x.len()).map(|i| (sums[width + i] - sums[i]) / width as f64).collect()
}

/// `say(word, voice, seed)`: the samples, -1 to 1 (0.8 at the loudest).
pub fn say(word: &[i64], voice: &Voice, seed: i64) -> Vec<f32> {
    let mut rng = Pcg64::from_entropy(&[seed as u64, (voice.accent * 1e6) as u64, 7]);
    let beat = 1.0 / voice.speed;
    struct Part {
        cons: &'static str,
        vowel: &'static str,
        acc: [f64; 4],
        nc: usize,
        nv: usize,
    }
    let mut plan = Vec::new();
    for (k, &index) in word.iter().enumerate() {
        let Ok((c, v)) = syllable(index) else { continue };
        let (cons, vowel) = (CONSONANTS[c], VOWELS[v]);
        let acc = accent(voice, k);
        let nc = if !cons.is_empty() && cons != "rr" { (RATE * beat * 0.2 * acc[3]) as usize } else { (RATE * 0.012) as usize };
        let nv = (RATE * beat * 0.72) as usize;
        plan.push(Part { cons, vowel, acc, nc, nv });
    }
    let total = plan.iter().map(|p| p.nc + p.nv).sum::<usize>() + (RATE * 0.06) as usize;
    let mut pitch = vec![0.0; total];
    let mut tracks = [vec![0.0; total], vec![0.0; total], vec![0.0; total]];
    let mut level = vec![0.0; total];
    let mut noise = vec![0.0; total];
    let mut at = 0usize;
    for (i, p) in plan.iter().enumerate() {
        let f = formants(p.vowel).map(|v| v * p.acc[2]);
        let (p0, p1) = (voice.pitch * p.acc[0], voice.pitch * p.acc[1]);
        let target = glide(p.cons).unwrap_or(f);
        for t in at..at + p.nc {
            pitch[t] = p0;
            for r in 0..3 {
                tracks[r][t] = target[r];
            }
            level[t] = if VOICELESS.contains(&p.cons) { 0.12 } else if ["b", "d", "g"].contains(&p.cons) { 0.3 }
                else if p.cons == "m" || p.cons == "n" { 0.55 } else { 0.85 };
        }
        if let Some((low, high)) = band(p.cons) {
            let lead = if i > 0 { (0.25 * p.nc as f64) as usize } else { 0 };
            let span = p.nc + lead;
            let b = noise_band(span, low, high, &mut rng);
            let burst = ["b", "d", "g", "p", "t", "k", "!"].contains(&p.cons);
            let gain = if burst {
                if ["p", "t", "k"].contains(&p.cons) { 0.55 } else if p.cons != "!" { 0.35 } else { 0.6 }
            } else if p.cons != "f" { 0.35 } else { 0.18 };
            for (s, &bs) in b.iter().enumerate().take(span) {
                let shape = if burst {
                    if s < (0.4 * span as f64) as usize { 0.0 } else { (-(s as f64 - 0.4 * span as f64).max(0.0) / (0.006 * RATE)).exp() }
                } else {
                    (s as f64 / (0.02 * RATE)).min(1.0) * ((span - s) as f64 / (0.02 * RATE)).min(1.0)
                };
                let t = at + s;
                if t >= lead && t - lead < total {
                    noise[t - lead] += gain * bs * shape;
                }
            }
        }
        at += p.nc;
        for s in 0..p.nv {
            let t = at + s;
            pitch[t] = if p.nv > 1 { p0 + (p1 - p0) * s as f64 / (p.nv - 1) as f64 } else { p0 };
            for r in 0..3 {
                tracks[r][t] = f[r];
            }
            level[t] = 1.0;
            if p.cons == "rr" {
                let wave = (2.0 * PI * 26.0 * s as f64 / RATE).sin();
                level[t] *= 0.55 + 0.45 * if wave > 0.0 { 1.0 } else if wave < 0.0 { -1.0 } else { 0.0 };  // `np.sign`
            }
        }
        at += p.nv;
    }
    let (last_pitch, last_tracks) = if at > 0 { (pitch[at - 1], [tracks[0][at - 1], tracks[1][at - 1], tracks[2][at - 1]]) }
        else { (voice.pitch, [500.0; 3]) };
    for t in at..total {
        pitch[t] = last_pitch;
        for r in 0..3 {
            tracks[r][t] = last_tracks[r];
        }
        level[t] = 0.0;
    }
    let mut pitch = smooth(&pitch, 0.04);
    for (t, p) in pitch.iter_mut().enumerate() {
        *p *= 1.0 + 0.012 * (2.0 * PI * 5.5 * t as f64 / RATE).sin();
    }
    let tracks = [smooth(&tracks[0], 0.045), smooth(&tracks[1], 0.045), smooth(&tracks[2], 0.045)];
    let level = smooth(&level, 0.018);
    let voiced = source(&pitch, &tracks, voice.scale);
    let mut out: Vec<f64> = (0..total).map(|t| {
        let edge = (t as f64 / (0.015 * RATE)).min(1.0) * ((total - t) as f64 / (0.07 * RATE)).min(1.0);
        (voiced[t] * level[t] + noise[t]) * edge
    }).collect();
    let top = out.iter().fold(0.0f64, |a, &v| a.max(v.abs()));
    for v in out.iter_mut() {
        *v /= top + 1e-9;
    }
    out.iter().map(|&v| (0.8 * v) as f32).collect()
}
