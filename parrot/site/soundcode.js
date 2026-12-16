// The page's ear for sounds: each utterance the host hears is placed here, in the browser, in a space where takes
// of one phrase lie near one another however they are said, in any language (soundcode-core.mjs; WavLM base+,
// Microsoft, MIT, through transformers.js). On a graphics chip it runs at half precision, from the site's models/
// folder where that holds it, else from its public export on the Hugging Face hub (189 MB once, then kept by the
// browser); without one, at eight bits, from models/ alone (105 MB; tools/fetch_models.py --small). transformers.js and its ONNX Runtime come from the site's vendor folder where it is there, else from
// jsDelivr; where the page is cross-origin isolated the encoder runs on four threads (half the time of one, the
// same codes). No sound leaves the machine. The host keys a phrase on its code, and the code is what its ear
// hands the brain (symbols.py, ``same_phrase``, ``code_of``).
// Messages in: {load} once, then {id, pcm: Float32Array at 16 kHz}; out: {progress, mb}, {ready, model, width} or
// {failed}, and {id, code: Float32Array, frames, levels, ms} for each utterance in turn (code empty where it failed;
// frames and levels: the utterance moment by moment, soundcode-core frameCodes).
import { DTYPE, MODEL, frameCodes, localModels, projection, soundCode } from './soundcode-core.mjs';

const TRANSFORMERS = '4.3.2';
const VENDORED = new URL(`vendor/transformers/${TRANSFORMERS}/`, self.location.href).href;
const CDN = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS}/dist/`;
const THREADS = 4;
// the public export, at the version this page was tested with: its codes lie at cosine .996 and more to the folder's own
const PUBLIC = { model: 'Xenova/wavlm-base-plus', revision: '27b8ee283bf6c3a5ae77d7e90d8e40a6925288e2' };

let model = null, processor = null, P = null;
let queue = Promise.resolve(); // one utterance at a time, in the order heard
const loaded = new Map();       // each model file and how much of it has come

self.onmessage = ({ data }) => {
  if (data.load) { load(!!data.gpu, data.base); return; }
  queue = queue.then(() => place(data.id, data.pcm));
};

async function present(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok && !/text\/html/.test(r.headers.get('content-type') || ''); } catch { return false; }
}

/** Whether the browser offers a graphics chip to run on. */
async function graphics() { try { return !!(self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch { return false; } }
const inFolder = (file) => present(new URL(`models/${MODEL}/onnx/${file}`, self.location.href).href);

async function load(gpu, base) {
  try {
    const local = await present(VENDORED + 'transformers.min.js');
    const { AutoModel, AutoProcessor, env } = await import((local ? VENDORED : CDN) + 'transformers.min.js');
    if (local) env.backends.onnx.wasm.wasmPaths = VENDORED;
    if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = Math.min(THREADS, navigator.hardwareConcurrency || 1);
    localModels(env, new URL('models/', self.location.href).href);
    // (a brain hears through the projection it was schooled with: its pack's own, where it brings one)
    const from = base && await present(new URL('soundcode.json', base).href) ? base : self.location.href;
    const [header, bin] = await Promise.all([fetch(new URL('soundcode.json', from)).then((r) => r.json()),
      fetch(new URL('soundcode.bin', from)).then((r) => r.arrayBuffer())]);
    P = projection(header, bin);
    const progress = (p) => {
        if (p.status !== 'progress' || !p.total) return;
        loaded.set(p.file, [p.loaded, p.total]);
        let got = 0, all = 0;
        for (const [a, b] of loaded.values()) { got += a; all += b; }
        self.postMessage({ progress: got / all, mb: Math.round(all / 1e6) });
    };
    let on = 'wasm';
    if (gpu && await graphics()) {
      try {
        const own = await inFolder('model_fp16.onnx'), name = own ? MODEL : PUBLIC.model, at = own ? {} : { revision: PUBLIC.revision };
        if (!own) { env.allowLocalModels = false; env.allowRemoteModels = true; }
        processor = await AutoProcessor.from_pretrained(name, at);
        model = await AutoModel.from_pretrained(name, { ...at, dtype: 'fp16', device: 'webgpu', progress_callback: progress });
        for (const n of [16000, 8000, 24000, 32000]) await code(new Float32Array(n).map(() => 0.01 * Math.random())); // (its programs built)
        on = 'webgpu';
      } catch (e) { console.warn(`[sound codes] the graphics chip: ${e?.message || e}; the processor instead`); model = null; loaded.clear(); }
    }
    if (!model) {
      if (!await inFolder('model_quantized.onnx')) throw new Error('it needs a graphics chip the browser can use (Chrome or Edge on a laptop or desktop), or its model for the processor (tools/fetch_models.py --small)');
      localModels(env, new URL('models/', self.location.href).href);
      processor = await AutoProcessor.from_pretrained(MODEL);
      model = await AutoModel.from_pretrained(MODEL, { dtype: DTYPE, device: 'wasm', progress_callback: progress });
      await code(new Float32Array(16000)); // (its first run is slow: done before a phrase waits on it)
    }
    self.postMessage({ ready: true, model: MODEL, width: P.segments * (P.part_axes ?? P.k),
      threads: env.backends.onnx.wasm.numThreads ?? 1, local, on });
  } catch (e) {
    self.postMessage({ failed: String(e?.message || e) });
  }
}

async function code(pcm) {
  const { last_hidden_state: h } = await model(await processor(pcm));
  return { code: soundCode(h.data, h.dims[1], pcm, P), ...frameCodes(h.data, h.dims[1], pcm, P) };
}

async function place(id, pcm) {
  const t0 = performance.now();
  if (!model) { self.postMessage({ id, code: new Float32Array(0), ms: 0 }); return; }
  try {
    const { code: c, frames, levels } = await code(pcm);
    self.postMessage({ id, code: c, frames, levels, ms: Math.round(performance.now() - t0) }, [c.buffer, frames.buffer, levels.buffer]);
  } catch (e) {
    self.postMessage({ id, code: new Float32Array(0), ms: Math.round(performance.now() - t0), error: String(e?.message || e) });
  }
}
