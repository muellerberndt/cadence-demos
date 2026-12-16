// The live page's ear for sounds (soundcode.js) run in Node, for the harness (live_symbols_check.py --soundcode) and
// for fitting the code's projection (tools/fit_sound_code.py). The same model, the same quantised weights and the
// same code (soundcode-core.mjs) as the page.
// stdin: one JSON line per utterance {id, pcm: base64 float32 mono at 16 kHz}; stdout: {id, code: base64 float32, ms},
// or with --frames {id, frames: base64 float32 (T x d), t, d, ms}, or with --both {id, code, frames (T x 48), levels (T), t, ms}.
import { AutoModel, AutoProcessor, env } from '@huggingface/transformers';
import { readFileSync } from 'node:fs';
import readline from 'node:readline';
import { DTYPE, MODEL as PAGE_MODEL, frameCodes, localModels, projection, soundCode } from '../../soundcode-core.mjs';

const framesOnly = process.argv.includes('--frames');
const both = process.argv.includes('--both');  // (the code and the page's frames and levels, as the page sends them)
const named = process.argv.indexOf('--model');  // (another encoder in models/, to compare)
const MODEL = named > 0 ? process.argv[named + 1] : PAGE_MODEL;
const site = new URL('../../', import.meta.url);
localModels(env, new URL('models/', site).pathname);
const P = framesOnly ? null : projection(JSON.parse(readFileSync(new URL('soundcode.json', site), 'utf8')),
  new Uint8Array(readFileSync(new URL('soundcode.bin', site))).buffer);
const processor = await AutoProcessor.from_pretrained(MODEL);
const threads = Number(process.env.SOUNDCODE_THREADS || 1);  // (one thread: many harness lives run side by side)
const model = await AutoModel.from_pretrained(MODEL, { dtype: DTYPE, session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 } });
process.stdout.write(JSON.stringify({ ready: true, model: MODEL, dtype: DTYPE }) + '\n');
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const rl = readline.createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  const m = JSON.parse(line);
  const raw = Buffer.from(m.pcm, 'base64');
  const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const t0 = performance.now();
  const { last_hidden_state: h } = await model(await processor(pcm));
  const [, T, d] = h.dims;
  const ms = Math.round(performance.now() - t0);
  if (framesOnly) process.stdout.write(JSON.stringify({ id: m.id, frames: b64(h.data), t: T, d, ms }) + '\n');
  else if (both) {
    const { frames, levels } = frameCodes(h.data, T, pcm, P);
    process.stdout.write(JSON.stringify({ id: m.id, code: b64(soundCode(h.data, T, pcm, P)), frames: b64(frames), levels: b64(levels), t: T, ms }) + '\n');
  } else process.stdout.write(JSON.stringify({ id: m.id, code: b64(soundCode(h.data, T, pcm, P)), ms }) + '\n');
}
