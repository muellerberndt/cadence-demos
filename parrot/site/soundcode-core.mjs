// The ear's code of an utterance: where the sound lies in a space in which takes of one phrase, by one voice or
// another, in any language, lie near one another and different phrases apart. The page's ear (soundcode.js) and the
// harness (tests/soundcode/serve.mjs) both make it here.
//
// The frames are the last layer of WavLM base+ (Microsoft; self-supervised on unlabelled speech, no words or
// transcripts in its training), 50 a second, 768 values each. Of them the code keeps the frames within LOUD_DB of
// the loudest (the pauses inside an utterance say nothing of it), splits them into SEGMENTS equal parts in time
// ("this is red" and "red is this" differ; "what colour is this" and "what shape is this" differ in one part), and
// gives each part's mean less the mean of speech in general, along the first PART_AXES principal axes of speech in
// general; the parts joined, at unit length.
// The mean and the axes were fitted once on sentences in five languages by system voices, none of them a phrase the
// parrot is taught (tools/fit_sound_code.py; soundcode.json, soundcode.bin).
export const MODEL = 'wavlm-base-plus-12'; // all 12 layers, in models/ (tools/export_sound_encoder.py)
export const DTYPE = 'q8';                 // (the matrix products at 8 bits per channel, the convolutions at full precision)

/** transformers.js told to load the encoder from the site's models/ folder (`base`: its URL or path), never from a hub. */
export function localModels(env, base) {
  env.localModelPath = base; env.allowLocalModels = true; env.allowRemoteModels = false;
}
export const HOP = 320;     // samples at 16 kHz a frame of the encoder advances (20 ms)
export const WINDOW = 400;  // samples its first layer reads for a frame (25 ms)

/** The projection: {d, k, segments, loud_db, mean: Float32Array(d), axes: Float32Array(k * d)}, from the
 *  header (soundcode.json) and the floats (soundcode.bin: the mean, then the axes row by row). */
export function projection(header, buffer) {
  const f = new Float32Array(buffer);
  const { d, k } = header;
  if (f.length !== d + k * d) throw new Error(`soundcode.bin holds ${f.length} values, not ${d + k * d}`);
  return { ...header, mean: f.subarray(0, d), axes: f.subarray(d, d + k * d) };
}

/** Which of an utterance's T frames are loud: within `db` of the loudest (RMS over each frame's window). */
export function loudFrames(pcm, T, db) {
  const level = new Float64Array(T);
  let top = -Infinity;
  for (let t = 0; t < T; t++) {
    const a = t * HOP, b = Math.min(pcm.length, a + WINDOW);
    let s = 0;
    for (let i = a; i < b; i++) s += pcm[i] * pcm[i];
    level[t] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-18);
    if (level[t] > top) top = level[t];
  }
  const keep = [];
  for (let t = 0; t < T; t++) if (level[t] >= top - db) keep.push(t);
  return keep.length >= 4 ? keep : [...Array(T).keys()];
}

/** The utterance moment by moment, for the host's hearing of a sentence as a frame and a word (symbols.py ``parse``):
 *  each frame less the mean of speech in general, on the code's first axes (T x k, row by row; a stretch's code is
 *  soundCode's rule on its frames), and each frame's level (dB, RMS over the frame's window). */
export function frameCodes(hidden, T, pcm, P) {
  const { d } = P;
  const k = P.part_axes ?? P.k;
  const frames = new Float32Array(T * k), levels = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const row = t * d;
    for (let c = 0; c < k; c++) {
      let v = 0;
      const ax = c * d;
      for (let i = 0; i < d; i++) v += P.axes[ax + i] * (hidden[row + i] - P.mean[i]);
      frames[t * k + c] = v;
    }
    const a = t * HOP, b = Math.min(pcm.length, a + WINDOW);
    let s = 0;
    for (let i = a; i < b; i++) s += pcm[i] * pcm[i];
    levels[t] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-18);
  }
  return { frames, levels };
}

/** The code of an utterance from its frames (`hidden`: T x d, row by row) and its samples. */
export function soundCode(hidden, T, pcm, P) {
  const { d, segments } = P;
  const k = P.part_axes ?? P.k; // (the first axes of the projection's: the parts fill the code's width)
  const keep = loudFrames(pcm, T, P.loud_db);
  const code = new Float32Array(segments * k);
  const part = new Float64Array(d);
  for (let s = 0; s < segments; s++) {
    // the s-th of `segments` equal parts of the loud frames (a part of an utterance too short for it: its nearest frame)
    const n = keep.length, a = Math.floor((s * n) / segments), b = Math.max(a + 1, Math.floor(((s + 1) * n) / segments));
    part.fill(0);
    for (let j = a; j < Math.min(b, n); j++) {
      const row = keep[j] * d;
      for (let i = 0; i < d; i++) part[i] += hidden[row + i];
    }
    const m = Math.min(b, n) - a;
    for (let i = 0; i < d; i++) part[i] = part[i] / m - P.mean[i];
    for (let c = 0; c < k; c++) {
      let v = 0;
      const ax = c * d;
      for (let i = 0; i < d; i++) v += P.axes[ax + i] * part[i];
      code[s * k + c] = v;
    }
  }
  let norm = 0;
  for (const v of code) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < code.length; i++) code[i] /= norm;
  return code;
}
