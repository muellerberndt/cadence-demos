// The page's eye for things: a thing held up is placed here, in the browser, in a space where two views of one thing lie near one
// another and different things apart. The picture is coded by DINOv2-small (Meta; Apache 2.0; trained on pictures alone, no words or
// labels), through transformers.js, on the graphics chip where there is one, from the site's models/ folder where that holds it, else
// from its public export on the Hugging Face hub (the same files; 44 MB once, then kept by the browser). Nothing leaves the machine. From the encoder's code (384 values at unit length) the page gives the host:
//   form     where the thing lies: less the mean code of hand-held things, along the first 64 principal axes of photographs of things,
//            at unit length (symbols.py keeps concepts of things by it: ``concept_row``)
//   shape, surface   how round, long, hollow, handled, flat, tall; how glossy, rough, clear, soft: linear readings of the code,
//            fitted once on photographs of 33 kinds of things (objectcode.json says on what)
// Messages in: {load, gpu} once, then {id, bitmap: ImageBitmap (square)}; out: {ready, on} or {failed}, and {id, form, shape, surface, ms}.
const TRANSFORMERS = '4.3.2', MODEL = 'dinov2-small', SIZE = 224;
const VENDORED = new URL(`vendor/transformers/${TRANSFORMERS}/`, self.location.href).href;
const CDN = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS}/dist/`;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]; // (the encoder's own scaling of a picture)
const PUBLIC = { model: 'onnx-community/dinov2-small', revision: '8b1f705a3a7f6f062f6bdd21986c1583d3ef105d' };
let model = null, Tensor = null, P = null, queue = Promise.resolve();
const canvas = new OffscreenCanvas(SIZE, SIZE), g = canvas.getContext('2d', { willReadFrequently: true });

self.onmessage = ({ data }) => {
  if (data.load) { load(data.gpu); return; }
  queue = queue.then(() => place(data.id, data.bitmap));
};
async function present(url) { try { const r = await fetch(url, { method: 'HEAD' }); return r.ok && !/text\/html/.test(r.headers.get('content-type') || ''); } catch { return false; } }

async function load(gpu) {
  try {
    const local = await present(VENDORED + 'transformers.min.js');
    const T = await import((local ? VENDORED : CDN) + 'transformers.min.js');
    const { AutoModel, env } = T; Tensor = T.Tensor;
    if (local) env.backends.onnx.wasm.wasmPaths = VENDORED;
    if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = Math.min(2, navigator.hardwareConcurrency || 1);
    env.localModelPath = new URL('models/', self.location.href).href; env.allowLocalModels = true; env.allowRemoteModels = false;
    const [header, buf] = await Promise.all([fetch(new URL('objectcode.json', self.location.href)).then((r) => r.json()),
      fetch(new URL('objectcode.bin', self.location.href)).then((r) => r.arrayBuffer())]);
    const f = new Float32Array(buf), { d, k } = header, n = header.readouts.length;
    if (f.length !== d + k * d + n * (d + 1)) throw new Error(`objectcode.bin holds ${f.length} values`);
    P = { d, k, n, mean: f.subarray(0, d), axes: f.subarray(d, d + k * d), read: f.subarray(d + k * d) };
    let on = 'wasm', chip = false;
    try { chip = gpu && !!(self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch { chip = false; }
    const open = async (file, how) => {
      const own = await present(new URL(`models/${MODEL}/onnx/${file}`, self.location.href).href); env.allowLocalModels = own; env.allowRemoteModels = !own;
      return AutoModel.from_pretrained(own ? MODEL : PUBLIC.model, { ...how, ...(own ? {} : { revision: PUBLIC.revision }) });
    };
    if (chip) {
      try { model = await open('model_fp16.onnx', { dtype: 'fp16', device: 'webgpu' }); await code(new Float32Array(3 * SIZE * SIZE)); on = 'webgpu'; }
      catch (e) { console.warn(`[object codes] the graphics chip: ${e?.message || e}; the processor instead`); model = null; }
    }
    if (!model) { model = await open('model_quantized.onnx', { dtype: 'q8', device: 'wasm' }); await code(new Float32Array(3 * SIZE * SIZE)); }
    self.postMessage({ ready: true, on, model: MODEL });
  } catch (e) { self.postMessage({ failed: String(e?.message || e) }); }
}

/** A picture (3 x 224 x 224, scaled) as the encoder's code: the class token of its last layer, at unit length. */
async function code(pixels) {
  const { last_hidden_state: h } = await model({ pixel_values: new Tensor('float32', pixels, [1, 3, SIZE, SIZE]) });
  const v = Float32Array.from(h.data.subarray(0, P.d));
  let s = 0; for (const x of v) s += x * x;
  s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i] /= s;
  return v;
}

async function place(id, bitmap) {
  const t0 = performance.now();
  try {
    if (!model) throw new Error('not loaded');
    g.drawImage(bitmap, 0, 0, SIZE, SIZE); bitmap.close?.();
    const px = g.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (px[4 * i + c] / 255 - MEAN[c]) / STD[c];
    const v = await code(x), { d, k } = P, form = new Float32Array(k), read = new Float32Array(P.n);
    for (let a = 0; a < k; a++) { let s = 0; for (let i = 0; i < d; i++) s += P.axes[a * d + i] * (v[i] - P.mean[i]); form[a] = s; }
    let s = 0; for (const y of form) s += y * y;
    s = Math.sqrt(s) || 1; for (let a = 0; a < k; a++) form[a] /= s;
    for (let r = 0; r < P.n; r++) { const o = r * (d + 1); let y = P.read[o + d]; for (let i = 0; i < d; i++) y += P.read[o + i] * v[i]; read[r] = Math.min(1, Math.max(0, y)); }
    self.postMessage({ id, form: [...form], shape: [...read.subarray(0, 6)], surface: [...read.subarray(6, 10)], ms: Math.round(performance.now() - t0) });
  } catch (e) { self.postMessage({ id, failed: String(e?.message || e), ms: Math.round(performance.now() - t0) }); }
}
