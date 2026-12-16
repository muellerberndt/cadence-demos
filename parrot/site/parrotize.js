// Parrotize: a phrase the parrot heard (its recall memory keeps the audio at 8 kHz) turned into the
// parrot's own imitation of it. Each variant reads the phrase frame by frame (10 ms): the shape of the
// vocal tract as a linear-prediction (LPC) envelope, the pitch and the loudness, and says it again
// with a parrot's means: its formants higher (a smaller tract), its pitch its own, its source a
// syrinx's buzz or whistle. The variants are candidates for the voice lab (voice-lab.html); the
// parameters are starting points to be set from measurements of Grey parrot speech.
//
//   parrotize(pcm, rate, variant, options) -> { pcm: Float32Array at 16 kHz, rate: 16000 }
//   (the fast variant, 'chipmunk', returns the phrase at 1.35 times its own rate)

const OUT = 16000;

/** The variants, in the lab's order: a key, a title and what it does. */
export const VARIANTS = [
  { id: 'recording', title: 'As kept', text: 'The phrase as the recall memory keeps it (8 kHz), played back: a recording.' },
  { id: 'alex', title: 'Alex', text: 'Made to measurements of Alex, Pepperberg’s Grey: the harmonics again at his pitch (about 300 Hz, your contour), his first resonance fixed at 780 Hz, your second formant at 0.85, nothing below 500 Hz, back vowels whistled, your consonants kept.' },
  { id: 'chipmunk', title: 'Faster', text: 'Played 1.35 times as fast: pitch and formants up together, the phrase shorter.' },
  { id: 'buzz', title: 'Buzz (LPC)', text: 'The tract envelope kept, its formants raised; the voice a buzzing source at a parrot pitch that follows the phrase’s contour.' },
  { id: 'whistle', title: 'Whistle', text: 'The first three formants each whistled as a pure tone (sine-wave speech), raised, with the phrase’s loudness.' },
  { id: 'syrinx', title: 'Two voices', text: 'The buzz and a whistle on the second formant together, as the two sides of a syrinx.' },
];

export const DEFAULTS = {
  formant: 1.22,   // formant scale: the parrot's tract against the speaker's
  pitch: 2.1,      // pitch scale against the speaker's own
  pitchFloor: 330, // Hz: the lowest pitch it voices at
  jitter: 0.012,   // cycle-to-cycle pitch wobble
  breath: 0.08,    // noise mixed into voiced frames
  whistle: 0.45,   // the whistle's share in the two voices
  band: [450, 5200], // Hz: where its voice has energy
};

// ---- analysis ---------------------------------------------------------------------------------------
function levinson(r, p) {
  const a = new Float64Array(p + 1); a[0] = 1;
  let e = r[0];
  for (let i = 1; i <= p; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / e, prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k; e *= Math.max(1e-6, 1 - k * k);
  }
  return { a, e };
}

/** Each 10 ms of the phrase: LPC coefficients, loudness, pitch (Hz, 0 unvoiced). */
export function analyse(pcm, rate) {
  const hop = Math.round(rate / 100), win = Math.round(rate * 0.03), p = Math.round(rate / 1000) + 2;
  const pre = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) pre[i] = pcm[i] - 0.95 * (i ? pcm[i - 1] : 0);
  const frames = [], hann = Float64Array.from({ length: win }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1)));
  let top = 1e-9;
  for (let s = 0; s + win <= pcm.length; s += hop) {
    const f = new Float64Array(win); let energy = 0;
    for (let i = 0; i < win; i++) { f[i] = pre[s + i] * hann[i]; energy += pcm[s + i] * pcm[s + i]; }
    const r = new Float64Array(p + 1);
    for (let k = 0; k <= p; k++) { let acc = 0; for (let n = k; n < win; n++) acc += f[n] * f[n - k]; r[k] = acc * Math.exp(-0.5 * (0.0015 * k * rate / 100) ** 2); }
    r[0] = r[0] * 1.0001 + 1e-10;
    const { a } = levinson(r, p), rms = Math.sqrt(energy / win);
    top = Math.max(top, rms);
    frames.push({ a, rms, f0: pitchOf(pcm, s + (win >> 1), rate) });
  }
  // voiced only where loud enough; the pitch track smoothed (median of five)
  for (const fr of frames) if (fr.rms < top * 0.03) fr.f0 = 0;
  const f0 = frames.map((fr) => fr.f0);
  frames.forEach((fr, i) => {
    if (!fr.f0) return;
    const near = f0.slice(Math.max(0, i - 2), i + 3).filter((v) => v > 0).sort((x, y) => x - y);
    fr.f0 = near[near.length >> 1];
  });
  return { frames, hop, rate, p, top };
}

function pitchOf(pcm, centre, rate) {
  const n = Math.round(rate * 0.04), s = Math.max(0, centre - (n >> 1));
  if (s + n > pcm.length) return 0;
  const lo = Math.floor(rate / 420), hi = Math.ceil(rate / 70);
  let e0 = 0; for (let i = 0; i < n; i++) e0 += pcm[s + i] * pcm[s + i];
  if (e0 < 1e-7) return 0;
  let best = 0, lag = 0;
  for (let L = lo; L <= hi && s + n + L <= pcm.length; L++) {
    let c = 0, e1 = 0;
    for (let i = 0; i < n; i++) { c += pcm[s + i] * pcm[s + i + L]; e1 += pcm[s + i + L] * pcm[s + i + L]; }
    const v = c / Math.sqrt(e0 * e1 + 1e-12);
    if (v > best) { best = v; lag = L; }
  }
  return best > 0.45 ? rate / lag : 0;
}

/** The LPC envelope's peaks below `nyq`: the formants of one frame (Hz), lowest first. */
function formants(a, rate, count = 3) {
  const bins = 256, mag = new Float64Array(bins), nyq = rate / 2;
  for (let b = 0; b < bins; b++) {
    const w = (Math.PI * b) / bins; let re = 0, im = 0;
    for (let j = 0; j < a.length; j++) { re += a[j] * Math.cos(w * j); im -= a[j] * Math.sin(w * j); }
    mag[b] = 1 / Math.sqrt(re * re + im * im + 1e-12);
  }
  const top = Math.max(...mag), out = [];
  for (let b = 2; b < bins - 1 && out.length < count; b++) {
    const hz = (b / bins) * nyq;
    if (hz < 180) continue;
    if (mag[b] > mag[b - 1] && mag[b] >= mag[b + 1] && mag[b] > top * 0.06) out.push({ hz, amp: mag[b] / top });
  }
  return out;
}

// ---- synthesis --------------------------------------------------------------------------------------
function rng(seed = 7) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Resample by linear interpolation (the rates here are close; a one-pole low-pass follows). */
function resample(x, from, to) {
  const n = Math.round((x.length * to) / from), y = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) { const t = i * k, j = Math.floor(t), u = t - j; y[i] = (x[j] ?? 0) * (1 - u) + (x[j + 1] ?? 0) * u; }
  return y;
}

function bandpass(x, rate, [lo, hi]) {
  const y = new Float32Array(x.length);
  const aH = Math.exp((-2 * Math.PI * lo) / rate), aL = Math.exp((-2 * Math.PI * hi) / rate);
  let hpX = 0, hpY = 0, lp = 0;
  for (let i = 0; i < x.length; i++) {
    hpY = aH * (hpY + x[i] - hpX); hpX = x[i]; // one-pole high-pass
    lp = (1 - aL) * hpY + aL * lp; // one-pole low-pass
    y[i] = lp;
  }
  return y;
}

/** The output's loudness made the phrase's, 10 ms by 10 ms (smoothed), then normalised to a 0.9 peak. */
function matchLoudness(y, A, outRate) {
  const hop = Math.round(outRate / 100), env = A.frames.map((f) => f.rms);
  const g = new Float32Array(env.length);
  for (let k = 0; k < env.length; k++) {
    let e = 0; const s = k * hop;
    for (let i = s; i < Math.min(y.length, s + hop); i++) e += y[i] * y[i];
    const have = Math.sqrt(e / hop) + 1e-6;
    g[k] = env[k] / have;
  }
  for (let i = 0; i < y.length; i++) {
    const t = i / hop, k = Math.min(g.length - 1, Math.floor(t)), u = t - k;
    y[i] *= g[k] * (1 - u) + (g[Math.min(g.length - 1, k + 1)] ?? g[k]) * u;
  }
  let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < y.length; i++) y[i] *= 0.9 / peak;
  return y;
}

/** The source and the tract: a buzz at the parrot's pitch through the phrase's envelope, its formants
 *  scaled by `formant` (the filter runs at the analysis rate times the scale; hops keep the timing). */
function buzz(A, o) {
  const rs = A.rate * o.formant, hop = A.hop * o.formant, p = A.p, rand = rng(11);
  const n = Math.round(A.frames.length * hop), y = new Float32Array(n), mem = new Float64Array(p + 1);
  let phase = 0, f0 = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.min(A.frames.length - 1, Math.floor(i / hop)), fr = A.frames[k];
    const target = fr.f0 ? Math.max(o.pitchFloor, fr.f0 * o.pitch) : 0;
    f0 = target ? (f0 ? f0 + (target - f0) * 0.02 : target) : 0;
    let src;
    if (f0) {
      phase += (f0 * (1 + o.jitter * (rand() - 0.5) * 2)) / rs;
      if (phase >= 1) phase -= 1;
      src = (2 * phase - 1) * (1 - o.breath) + (rand() * 2 - 1) * o.breath; // a sawtooth: a bright buzz
    } else src = (rand() * 2 - 1) * 0.5; // unvoiced: noise
    let v = src;
    for (let j = 1; j <= p; j++) v -= fr.a[j] * mem[j];
    for (let j = p; j > 1; j--) mem[j] = mem[j - 1];
    mem[1] = v;
    y[i] = v;
  }
  return resample(y, rs, OUT);
}

/** Sine-wave speech: each of the first `count` formants a whistled tone, raised by `formant`. */
function whistle(A, o, count = 3) {
  const hop = OUT / 100, n = Math.round(A.frames.length * hop), y = new Float32Array(n);
  const tracks = A.frames.map((fr) => (fr.rms > A.top * 0.03 ? formants(fr.a, A.rate, count) : []));
  const ph = new Float64Array(count), freq = new Float64Array(count), amp = new Float64Array(count);
  for (let i = 0; i < n; i++) {
    const k = Math.min(tracks.length - 1, Math.floor(i / hop)), fs = tracks[k];
    for (let c = 0; c < count; c++) {
      const f = fs[c];
      const tf = f ? f.hz * o.formant : freq[c], ta = f ? f.amp * (c === 0 ? 1 : 0.7) : 0;
      freq[c] += (tf - freq[c]) * 0.01; amp[c] += (ta - amp[c]) * 0.004;
      ph[c] += freq[c] / OUT; if (ph[c] > 1) ph[c] -= 1;
      y[i] += amp[c] * Math.sin(2 * Math.PI * ph[c]);
    }
  }
  return y;
}

// ---- Alex: the measured chain --------------------------------------------------------------------------
// Measured on Alex's words against Irene Pepperberg's (Scientific American Frontiers footage; the voice
// lab's notes): his pitch about 4.8 semitones above hers (median 306 Hz), his energy below 500 Hz 5%
// against her 58%, his strongest harmonic near 780 Hz (his first resonance, 0.8-1.0 kHz in Beckers,
// Nelson & Suthers 2004, Curr Biol 14:1592), his fundamental 8 dB under its second harmonic, his second
// formant about 0.85 of hers on the same words, single words rising then falling by about 9 semitones,
// one source only (no second voice) and no more jitter, shimmer or breath than hers.
const ALEX = { f0: 300, f0Lo: 220, f0Hi: 480, f1: 780, b1: 150, f2Scale: 0.85, b2: 200, h1: -8, cut: 500, top: 3800,
  whistleF2: 1200, whistleB1: 35, rise: 9, wordMax: 0.9, wordMin: 0.38 };

function resonance(f, F, B) { return (F * B) / Math.sqrt((F * F - f * f) ** 2 + (B * f) ** 2); } // peak 1 at F

function alex(A, x, rate, o) {
  const P = { ...ALEX, ...(o.alex || {}) }, frames = A.frames, n0 = frames.length;
  const voiced = frames.map((f) => f.f0 > 0);
  const f0s = frames.filter((f) => f.f0 > 0).map((f) => f.f0).sort((a, b) => a - b), med = f0s[f0s.length >> 1] || 200;
  // a single word (a short voiced span): stretched toward Alex's word length, its pitch rising then falling
  let first = voiced.indexOf(true), last = voiced.lastIndexOf(true);
  const span = first < 0 ? 0 : (last - first + 1) / 100, word = span > 0 && span < P.wordMax;
  const stretch = word && span < P.wordMin ? Math.min(1.5, P.wordMin / span) : 1;
  const tracks = frames.map((f) => formants(f.a, A.rate, 2));
  const hop = (OUT / 100) * stretch, n = Math.round(n0 * hop), y = new Float32Array(n);
  // the phrase's own consonants: its signal above 1.5 kHz, where a frame is unvoiced
  const up = resample(Float32Array.from(x), rate, OUT), hiss = new Float32Array(up.length);
  { const a = Math.exp((-2 * Math.PI * 1500) / OUT); let px = 0, py = 0; for (let i = 0; i < up.length; i++) { py = a * (py + up[i] - px); px = up[i]; hiss[i] = py; } }
  let phase = 0, f0 = 0, vw = 0, F2 = 1400, B1 = P.b1;
  const h1 = 10 ** (P.h1 / 20);
  for (let i = 0; i < n; i++) {
    const t = i / hop, k = Math.min(n0 - 1, Math.floor(t)), fr = frames[k];
    // pitch: Alex's register, the speaker's contour
    let target = fr.f0 ? Math.min(P.f0Hi, Math.max(P.f0Lo, P.f0 * (fr.f0 / med))) : 0;
    if (target && word) { const u = (k - first) / Math.max(1, last - first); target *= 2 ** ((P.rise * Math.sin(Math.PI * u) - 0.25 * P.rise * u) / 12); }
    if (target) f0 = f0 ? f0 + (target - f0) * 0.01 : target;
    vw += ((fr.f0 ? 1 : 0) - vw) * 0.006; // voicing, eased (no clicks)
    const fm = tracks[k];
    if (fm.length >= 2) F2 += (fm[1].hz * P.f2Scale - F2) * 0.004;
    const back = fm.length >= 2 && fm[1].hz < P.whistleF2; // /u o ɔ/: the voice collapses to a near tone
    B1 += ((back ? P.whistleB1 : P.b1) - B1) * 0.004;
    let v = 0;
    if (f0 > 0 && vw > 0.01) {
      phase += f0 / OUT; if (phase > 1) phase -= 1;
      const w = 2 * Math.PI * phase;
      for (let h = 1; h * f0 < P.top; h++) {
        const f = h * f0, hp = (f / P.cut) ** 4 / (1 + (f / P.cut) ** 4);
        const g = (h === 1 ? h1 : 1) * hp * (resonance(f, P.f1, B1) + (back ? 0.15 : 0.6) * resonance(f, F2, P.b2) + 0.08);
        v += g * Math.sin(h * w);
      }
    }
    const src = Math.min(up.length - 1, Math.round((i / hop) * (OUT / 100)));
    y[i] = vw * v + (1 - vw) * 2.5 * hiss[src];
  }
  return y;
}

export function parrotize(pcm, rate, variant = 'buzz', options = {}) {
  const o = { ...DEFAULTS, ...options };
  const x = Float32Array.from(pcm);
  if (variant === 'recording') return { pcm: resample(x, rate, OUT), rate: OUT };
  if (variant === 'chipmunk') { // the phrase itself played 1.35 times as fast: no resampling, so its whole band stays
    const fast = rate * 1.35;
    return { pcm: bandpass(x, fast, [o.band[0], Math.min(1.35 * o.band[1], 0.45 * fast)]), rate: fast };
  }
  const A = analyse(x, rate);
  let y;
  if (variant === 'alex') {
    y = alex(A, x, rate, o);
    const n0 = A.frames.length, stretch = y.length / (n0 * (OUT / 100));
    if (Math.abs(stretch - 1) > 0.01) { // the loudness contour stretched with the word
      const B = { ...A, frames: Array.from({ length: Math.round(n0 * stretch) }, (_, i) => A.frames[Math.min(n0 - 1, Math.floor(i / stretch))]) };
      return { pcm: matchLoudness(y, B, OUT), rate: OUT };
    }
  } else if (variant === 'buzz') y = bandpass(buzz(A, o), OUT, o.band);
  else if (variant === 'whistle') y = whistle(A, o, 3);
  else if (variant === 'syrinx') {
    const b = bandpass(buzz(A, o), OUT, o.band), w = whistle(A, { ...o }, 2);
    const nb = matchLoudness(b, A, OUT), nw = matchLoudness(w, A, OUT);
    y = new Float32Array(Math.max(nb.length, nw.length));
    for (let i = 0; i < y.length; i++) y[i] = (1 - o.whistle) * (nb[i] ?? 0) + o.whistle * (nw[i] ?? 0);
  } else throw new Error(`no variant ${variant}`);
  return { pcm: matchLoudness(y, A, OUT), rate: OUT };
}
