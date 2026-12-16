// The parrot's sight of the visitor through the webcam: where the nearest face is and how far, and the thing
// the visitor holds up (its box, distance, width and colour), with a count of the things shown (looks) and
// whether the current one is held still. It senses only; what the parrot makes of it is the page's business.
//
// Every frame is read on this machine. MediaPipe Tasks Vision (its code and wasm from the site's vendor folder
// where it is there, else from jsDelivr; its models from Google's model store) runs in two workers: one reads faces on every frame the browser delivers, the other reads
// the things held up and their colour every `objectsEvery` ms. The main thread only hands them downscaled copies
// of frames (ImageBitmaps, transferred, not copied again) and keeps the readings, so the page's frames never wait
// on a model. Version 0.10.35 is pinned: the 1.x releases post usage statistics to Google once a minute, 0.10.35
// sends nothing. The GPU delegate is used where WebGL runs on a graphics processor, the CPU delegate elsewhere.
//
// Geometry. Boxes are {x, y, w, h} in pixels of the raw (unmirrored) camera frame, x rightward, y downward.
// `fov` is the camera's horizontal field of view in degrees; the focal length in pixels is
// f = (W / 2) / tan(fov / 2), and a bearing is atan((W / 2 - cx) / f) radians for a box centred at cx, positive
// to the parrot's left: the parrot faces the visitor, so its left is the visitor's right, which is the left half
// of the raw frame. A page that shows the camera mirrored (a selfie view, `transform: scaleX(-1)`) draws a box at
// x' = W - x - w; place() maps a box onto a displayed video element either way.

const MP = '0.10.35';
export const MEDIAPIPE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP}`;
const VENDORED = new URL(`vendor/mediapipe/${MP}`, import.meta.url).href;
let base = null;
/** Where the workers load MediaPipe from: the site's vendor folder where it is there, else jsDelivr (asked once). */
export function mediapipe() {
  return (base ??= fetch(VENDORED + '/vision_bundle.mjs', { method: 'HEAD' })
    .then((r) => (r.ok && !/text\/html/.test(r.headers.get('content-type') || '') ? VENDORED : MEDIAPIPE), () => MEDIAPIPE));
}
export const MODELS = {
  face: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  objects: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
  hands: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
};
/** The COCO classes a visitor can hold up to the camera; furniture, screens, people, animals and what people wear never count. */
export const HOLDABLE = ['bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange',
  'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'frisbee', 'sports ball', 'baseball glove', 'tennis racket', 'teddy bear',
  'book', 'cell phone', 'remote', 'mouse', 'scissors', 'toothbrush', 'hair drier', 'vase', 'clock', 'umbrella'];
export const SIGHT = {
  minScore: 0.35,   // an object detection's least score...
  startScore: 0.5,  // ...and a thing not held up already needs this much (one whose box overlaps the thing held up
                    // continues on minScore): a round patch on a shirt scoring 0.37 as a clock makes no looks
  faceWidth: 0.15,  // metres: a face's width, for its distance
  ahead: 0.1,       // metres: a held thing is this much nearer than the face
  nearest: 0.3,     // metres: and no nearer than this
  noFace: 0.6,      // metres: a held thing's distance without a face
  around: 1.6,      // the background is read from the box grown by this factor, less the box
  hand: 1.6,        // a hand's box (fingertips and palm) grown by this factor is the thing it holds
  raised: 0.85,     // a hand whose palm is below this fraction of the frame's height rests; above it, it is raised
  gapMs: 700,       // a box after none for this long is a new look...
  resumeMs: 1500,   // ...unless it comes back within this with the same colours (the same thing, briefly lost)
  change: 0.35,     // colour signatures overlapping less than this differ clearly...
  same: 0.5,        // ...and those overlapping this much are the same thing
  changeMs: 400,    // a clear change of colours held this long (two readings at least) is a new look
  steadyMs: 600,    // a look whose box centre stays within `still` of its size this long is steady
  still: 0.15,
  faceHoldMs: 250,  // a face missed for less than this is still there
  frameWidth: 640,  // the workers read frames downscaled to at most this width
};

// --- the colour of a thing (shared with the worker, exported for checks) ---------------------------------------

/** Hue (turns, 0 = red), HSL saturation, lightness and chroma of an 8-bit colour. */
function hsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 510;
  let h = 0;
  if (d > 0) h = (mx === r ? (g - b) / d + 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6 / 6;
  return [h, d === 0 ? 0 : Math.min(1, d / 255 / (1 - Math.abs(2 * l - 1))), l, d / 255];
}
/** A colour's bin in a signature (41 bins): five greys by lightness, or 12 hues by 3 lightness bands. */
function bin(h, l, c) { return c < 0.1 ? Math.min(4, (l * 5) | 0) : 5 + 3 * (((h * 12) | 0) % 12) + (l < 0.3 ? 0 : l < 0.65 ? 1 : 2); }
/** Whether a colour looks like skin: the visitor's own (chroma `skin` = [cb, cr], read off the face) or any. */
function isSkin(r, g, b, skin) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b, cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  if (y < 35) return false;
  if (skin && Math.abs(cb - skin[0]) < 10 && Math.abs(cr - skin[1]) < 10) return true;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}
/** Overlap of two colour signatures (histogram intersection): 1 the same colours, 0 none in common. */
export function overlap(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]); return s; }

/** The colour of the thing in a box. `inner`: RGBA pixels of the box's central 70%; `ring`: those of the area just
 *  around the box (alpha 0 inside the box and outside the frame); `skin`: the visitor's skin chroma or null; `hand`:
 *  the box is a hand's. Pixels as common around the box as inside it (the background) and skin-like pixels are left
 *  out. Where that leaves too little (15% of the pixels; 4% around a hand, whose box is mostly hand and the thing in
 *  it may be small), the thing shares a colour with one of them: without a hand the larger of the two remainders is
 *  the thing, around a hand the skin stays out. The dominant hue is the mode of the coloured pixels weighted by their
 *  saturation (as chroma) and nearness to the centre, the colour the same weighted mean of those within 30 degrees of
 *  it, so highlights and shadows do not wash it out; a thing with few coloured pixels is grey, its colour the mean of
 *  its pixels. `inner` is a square of pixels (64 × 64 in the worker).
 *  -> { hue (radians, 0 = red, 2π/3 = green), saturation, lightness (0..1), sig (41 bins summing to 1), kept } */
export function colourOf(inner, ring, skin = null, hand = false) {
  const n = inner.length >> 2, B = new Uint8Array(n), H = new Float32Array(n), S = new Float32Array(n), C = new Float32Array(n);
  const sk = new Uint8Array(n), on = new Uint8Array(n), cw = new Float32Array(n), pin = new Float32Array(41), pr = new Float32Array(41);
  const side = Math.round(Math.sqrt(n));
  let all = 0, rn = 0;
  for (let i = 0; i < n; i++) {
    const r = inner[4 * i], g = inner[4 * i + 1], b = inner[4 * i + 2];
    if (inner[4 * i + 3] === 0) continue;
    const [h, s, l, c] = hsl(r, g, b), dx = 2 * ((i % side) + 0.5) / side - 1, dy = 2 * (((i / side) | 0) + 0.5) / side - 1;
    B[i] = bin(h, l, c); H[i] = h; S[i] = s; C[i] = c; sk[i] = isSkin(r, g, b, skin) ? 1 : 0; on[i] = 1; pin[B[i]]++; all++;
    cw[i] = Math.exp(-2 * (dx * dx + dy * dy)); // nearness to the centre, where a thing held up sits: 1 there, 0.14 at the edges
  }
  if (!all) return null;
  for (let i = 0; i < ring.length >> 2; i++) {
    if (ring[4 * i + 3] === 0) continue;
    const [h, , l, c] = hsl(ring[4 * i], ring[4 * i + 1], ring[4 * i + 2]), k = bin(h, l, c);
    pr[k] += 1; rn += 2; // each ring pixel counts in its bin and half in each neighbouring bin
    if (k >= 5) { const band = (k - 5) % 3, hb = ((k - 5) / 3) | 0; pr[5 + 3 * ((hb + 1) % 12) + band] += 0.5; pr[5 + 3 * ((hb + 11) % 12) + band] += 0.5; }
    else { pr[k > 0 ? k - 1 : k + 1] += 0.5; pr[k < 4 ? k + 1 : k - 1] += 0.5; }
  }
  // background: a colour no commoner inside than around, away from the centre (a small thing in the middle may share
  // its colour with something further off, a shirt or a poster)
  const bg = (i) => rn > 0 && cw[i] < 0.6 && pin[B[i]] / all <= 1.5 * pr[B[i]] / rn;
  const pick = (f) => { const m = new Uint8Array(n); let c = 0; for (let i = 0; i < n; i++) if (on[i] && f(i)) { m[i] = 1; c++; } return [m, c]; };
  const least = (hand ? 0.04 : 0.15) * all;
  let [keep, kept] = pick((i) => !sk[i] && !bg(i));
  if (kept < least) {
    const t2 = pick((i) => !sk[i]), t3 = pick((i) => !bg(i));
    [keep, kept] = hand ? (t2[1] >= least ? t2 : t3) : (t2[1] >= t3[1] ? t2 : t3);
    if (kept < least) [keep, kept] = pick(() => true);
  }
  // a pixel counts the more the nearer the centre and, for its hue, the more colourful it is: chroma, which
  // highlights and dark pixels lack (HSL saturation runs high in the dark)
  const hist = new Float32Array(24), sig = new Float32Array(41);
  let mass = 0, total = 0;
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    total += cw[i]; sig[B[i]] += cw[i];
    if (C[i] >= 0.12 && S[i] >= 0.2) { hist[((H[i] * 24) | 0) % 24] += C[i] * cw[i]; mass += C[i] * cw[i]; }
  }
  for (let k = 0; k < 41; k++) sig[k] /= total;
  let r = 0, g = 0, b = 0, w = 0, peak = 0;
  const coloured = mass >= 0.08 * total;
  if (coloured) {
    let top = -1;
    for (let k = 0; k < 24; k++) { const v = hist[(k + 23) % 24] + 2 * hist[k] + hist[(k + 1) % 24]; if (v > top) { top = v; peak = (k + 0.5) / 24; } }
  }
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    let u = cw[i];
    if (coloured) { const d = Math.abs(H[i] - peak), dd = Math.min(d, 1 - d); if (C[i] < 0.12 || S[i] < 0.2 || dd > 1 / 12) continue; u *= C[i]; }
    r += u * inner[4 * i]; g += u * inner[4 * i + 1]; b += u * inner[4 * i + 2]; w += u;
  }
  const [h, s, l] = hsl(r / w, g / w, b / w);
  return { hue: h * 2 * Math.PI, saturation: s, lightness: l, sig: Array.from(sig), kept: kept / all };
}

// --- the workers --------------------------------------------------------------------------------------------------
// One source for both, serialised into a blob with the colour functions above; a worker sees nothing else of this
// module. The 'face' worker reads the nearest face; the 'held' worker the thing held up and its colour.
function seer() {
  let mp = null, files = null, cfg = null, skin = null;
  const models = {}, pads = {}, message = (e) => String((e && e.message) || e);
  /** The pixels of a region of the frame drawn into an n × n square (alpha 0 where the region leaves the frame). */
  function grab(bmp, x, y, w, h, n) {
    const g = pads[n] || (pads[n] = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }));
    g.clearRect(0, 0, n, n);
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(bmp.width, x + w), y1 = Math.min(bmp.height, y + h);
    if (x1 > x0 && y1 > y0) g.drawImage(bmp, x0, y0, x1 - x0, y1 - y0, (x0 - x) * n / w, (y0 - y) * n / h, (x1 - x0) * n / w, (y1 - y0) * n / h);
    return g.getImageData(0, 0, n, n).data;
  }
  async function make(name, Task, opts, delegates) {
    let last;
    for (const delegate of delegates) {
      try {
        const task = await Task.createFromOptions(files, { baseOptions: { modelAssetPath: cfg.models[name], delegate }, runningMode: 'VIDEO', ...opts });
        return (models[name] = { task, delegate, Task, opts });
      } catch (e) { last = e; }
    }
    throw last;
  }
  async function init(m) {
    cfg = m;
    const names = m.role === 'face' ? ['face'] : ['objects', 'hands'], errors = {}, delegates = {};
    try { mp = await import(m.base + '/vision_bundle.mjs'); files = await mp.FilesetResolver.forVisionTasks(m.base + '/wasm', m.module); }
    catch (e) { for (const k of names) errors[k] = message(e); postMessage({ type: 'ready', retry: !m.module, on: [], errors, delegates }); return; }
    const spec = { face: [mp.FaceDetector, { minDetectionConfidence: 0.5 }], hands: [mp.HandLandmarker, { numHands: 2 }],
      objects: [mp.ObjectDetector, { scoreThreshold: m.minScore, categoryAllowlist: m.holdable, maxResults: 5 }] };
    for (const k of names) {
      try { delegates[k] = (await make(k, ...spec[k], m.delegates)).delegate; } catch (e) { errors[k] = message(e); }
    }
    // a first run on a blank frame: on a GPU it compiles the shaders (seconds), before any reading is due; a model
    // that fails there on the GPU is made again on the CPU
    const blank = new OffscreenCanvas(64, 48), g = blank.getContext('2d');
    for (const k of names) {
      for (let tries = 0; tries < 2 && models[k]; tries++) {
        g.fillStyle = '#7f7f7f'; g.fillRect(0, 0, 64, 48);
        const bmp = blank.transferToImageBitmap(), md = models[k];
        try { md.task.detectForVideo(bmp, 1 + tries); break; }
        catch (e) {
          delete models[k];
          try { md.task.close(); } catch (_) { /* gone already */ }
          if (md.delegate !== 'GPU') { errors[k] = message(e); break; }
          try { delegates[k] = (await make(k, md.Task, md.opts, ['CPU'])).delegate; } catch (e2) { errors[k] = message(e2); }
        } finally { bmp.close(); }
      }
    }
    postMessage({ type: 'ready', on: names.filter((k) => models[k]), errors, delegates });
  }
  /** One model on one frame. A model that fails on the GPU is made again on the CPU; one that fails there is dropped. */
  function run(name, bmp, t, errors) {
    const md = models[name];
    if (!md) return null;
    try { return md.task.detectForVideo(bmp, t); }
    catch (e) {
      errors[name] = message(e); delete models[name];
      try { md.task.close(); } catch (_) { /* gone already */ }
      if (md.delegate === 'GPU') make(name, md.Task, md.opts, ['CPU']).catch(() => {});
      return null;
    }
  }
  function face(m) {
    const a = performance.now(), errors = {}, r = run('face', m.bitmap, m.t, errors), k = m.scale;
    let best = null;
    for (const d of (r && r.detections) || []) {
      const b = d.boundingBox;
      if (b && (!best || b.width * b.height > best.w * best.h)) best = { x: b.originX * k, y: b.originY * k, w: b.width * k, h: b.height * k };
    }
    return { type: 'face', t: m.t, box: best, ms: { face: performance.now() - a }, errors };
  }
  /** The visitor's skin chroma, from the middle of the face (cheeks and nose), followed slowly. */
  function learnSkin(bmp, f) {
    const p = grab(bmp, f.x + 0.25 * f.w, f.y + 0.45 * f.h, 0.5 * f.w, 0.35 * f.h, 16), cbs = [], crs = [];
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 3] === 0) continue;
      const r = p[i], g = p[i + 1], b = p[i + 2], y = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (y >= 35 && cr >= 128 && cb <= 140) { cbs.push(cb); crs.push(cr); }
    }
    if (cbs.length < 64) return;
    const mid = (a) => a.sort((u, v) => u - v)[a.length >> 1], now = [mid(cbs), mid(crs)];
    skin = skin ? [0.8 * skin[0] + 0.2 * now[0], 0.8 * skin[1] + 0.2 * now[1]] : now;
  }
  function held(m) {
    const bmp = m.bitmap, W = bmp.width, H = bmp.height, k = m.scale, ms = {}, errors = {};
    const face = m.face && { x: m.face.x / k, y: m.face.y / k, w: m.face.w / k, h: m.face.h / k };
    const prev = m.prev && { x: m.prev.x / k, y: m.prev.y / k, w: m.prev.w / k, h: m.prev.h / k };
    const clip = (b) => { const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(W, b.x + b.w), y1 = Math.min(H, b.y + b.h); return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }; };
    const common = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const iou = (a, b) => { const c = common(a, b); return c / (a.w * a.h + b.w * b.h - c); };
    // the larger and the nearer the face's height, the likelier the thing held up
    const rank = (b) => Math.sqrt(b.w * b.h / (W * H)) - (face ? Math.abs(b.y + b.h / 2 - face.y - face.h / 2) / H : 0);
    if (face) learnSkin(bmp, face);
    let best = null, a = performance.now();
    if (models.objects) {
      const r = run('objects', bmp, m.t, errors);
      for (const d of (r && r.detections) || []) {
        const bb = d.boundingBox, c = d.categories && d.categories[0];
        if (!bb || !c) continue;
        const b = clip({ x: bb.originX, y: bb.originY, w: bb.width, h: bb.height });
        if (b.w < 4 || b.h < 4 || b.w * b.h > 0.6 * W * H) continue;
        if (face && (iou(b, face) > 0.5 || common(b, face) > 0.9 * face.w * face.h)) continue; // the face itself, or a box round the head
        if (c.score < cfg.startScore && !(prev && iou(b, prev) >= 0.3)) continue;
        const s = rank(b);
        if (!best || s > best.s) best = { box: b, s, source: 'object', label: c.categoryName, score: c.score };
      }
      ms.objects = performance.now() - a;
    }
    if (!best && models.hands) { // no thing the detector knows: the region a raised hand's fingers close around
      a = performance.now();
      const r = run('hands', bmp, m.t, errors);
      ((r && r.landmarks) || []).forEach((lm, j) => {
        let x0 = 1, y0 = 1, x1 = 0, y1 = 0, py = 0;
        for (const p of lm) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        for (const i of [0, 5, 9, 13, 17]) py += lm[i].y / 5;
        if (py > cfg.raised) return;
        const w = (x1 - x0) * W * cfg.grow, h = (y1 - y0) * H * cfg.grow, b = clip({ x: (x0 + x1) / 2 * W - w / 2, y: (y0 + y1) / 2 * H - h / 2, w, h });
        if (b.w < 4 || b.h < 4) return;
        const s = rank(b), hd = r.handedness && r.handedness[j] && r.handedness[j][0];
        if (!best || s > best.s) best = { box: b, s, source: 'hand', label: 'hand', score: hd ? hd.score : null };
      });
      ms.hands = performance.now() - a;
    }
    const out = { type: 'held', t: m.t, box: null, ms, errors };
    if (!best) return out;
    a = performance.now();
    const b = best.box, g = cfg.around, n = 48;
    const inner = grab(bmp, b.x + 0.15 * b.w, b.y + 0.15 * b.h, 0.7 * b.w, 0.7 * b.h, 64);
    const ring = grab(bmp, b.x + b.w / 2 - g * b.w / 2, b.y + b.h / 2 - g * b.h / 2, g * b.w, g * b.h, n);
    const lo = (1 - 1 / g) / 2 * n, hi = n - lo; // the box's own pixels are not its surroundings
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x + 0.5 >= lo && x + 0.5 < hi && y + 0.5 >= lo && y + 0.5 < hi) ring[4 * (y * n + x) + 3] = 0;
    const col = colourOf(inner, ring, skin, best.source === 'hand');
    ms.colour = performance.now() - a;
    if (!col) return out;
    return { ...out, box: { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k }, source: best.source, label: best.label, score: best.score,
      hue: col.hue, saturation: col.saturation, lightness: col.lightness, sig: col.sig, kept: col.kept };
  }
  self.onmessage = async ({ data: m }) => {
    if (m.type === 'init') return init(m);
    if (m.type !== 'frame') return;
    let out;
    try { out = cfg.role === 'face' ? face(m) : held(m); }
    catch (e) { out = { type: cfg.role, t: m.t, box: null, ms: {}, errors: { [cfg.role]: message(e) } }; }
    m.bitmap.close();
    postMessage(out);
  };
}
const WORKER = [hsl, bin, isSkin, colourOf].map(String).join('\n') + `\n(${seer})();\n`;

// --- the page's side ------------------------------------------------------------------------------------------

const message = (e) => String(e?.message || e);
/** A box as a page draws it over a mirrored view of a frame `width` wide. */
export function mirrorBox(box, width) { return box && { x: width - box.x - box.w, y: box.y, w: box.w, h: box.h }; }

/** Whether WebGL here runs on a graphics processor. A browser without one draws WebGL in software (SwiftShader,
 *  llvmpipe), where MediaPipe's GPU delegate is many times slower than its CPU delegate. */
export function hasGpu() {
  try {
    const gl = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('webgl2');
    if (!gl) return false;
    const x = gl.getExtension('WEBGL_debug_renderer_info'), r = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
  } catch { return false; }
}

const MODEL_ROLE = { face: 'face', objects: 'held', hands: 'held' };

export class Vision {
  /** `video`: an HTMLVideoElement the page owns; `fov`: the camera's horizontal field of view in degrees;
   *  `objectsEvery`: ms between readings of things held up; `delegate`: 'auto' (the GPU where WebGL runs on one,
   *  else the CPU), 'GPU' or 'CPU'. */
  constructor(video, { fov = 60, objectsEvery = 200, delegate = 'auto' } = {}) {
    this.video = video; this.fov = fov; this.objectsEvery = objectsEvery; this.delegate = delegate;
    this.running = false; this.session = 0; this.errors = {}; this.workers = {};
    this.status = { face: 'off', objects: 'off', hands: 'off', delegates: {} };
    this.clear();
  }

  clear() {
    this.t = 0; this.faceSeen = null; this.faceN = 0; this.lastTime = -1;
    // main: ms of main-thread work in all (frame callbacks, hand-overs, readings received) and its longest piece;
    // face and held: ms the workers took (mean and longest, last and longest)
    this.stats = { frames: 0, mainMs: 0, mainMaxMs: 0, faceMs: 0, faceMaxMs: 0, held: null, heldMaxMs: { objects: 0, hands: 0, colour: 0 }, heldN: 0 };
    this.sight = { look: 0, seen: null, misses: 0, last: null, ref: null, cand: null, candAt: 0, candN: 0, ax: 0, ay: 0, stillAt: 0 };
  }

  get error() { const e = Object.entries(this.errors).map(([k, v]) => `${k}: ${v}`); return e.length ? e.join('; ') : null; }
  get ready() { return this.running && this.t > 0 && Object.values(this.workers).some((w) => w.ready); }
  /** The camera's focal length in pixels of the raw frame. */
  focal() { return (this.video.videoWidth || 640) / 2 / Math.tan(this.fov * Math.PI / 360); }
  bearing(box) { return Math.atan(((this.video.videoWidth || 640) / 2 - (box.x + box.w / 2)) / this.focal()); }

  /** Attach the stream (a MediaStream from getUserMedia; without one the video's own source), load the models and
   *  begin reading frames. Resolves once every model has loaded or failed (see `status` and `error`). */
  async start(stream) {
    const v = this.video, source = stream ?? v.srcObject;
    this.stop();
    const session = ++this.session;
    if (source) v.srcObject = source;
    v.muted = true; v.playsInline = true;
    this.running = true; this.errors = {};
    if (!v.videoWidth) {
      const meta = await Promise.race([new Promise((ok) => v.addEventListener('loadedmetadata', () => ok(true), { once: true })), new Promise((ok) => setTimeout(ok, 10000, false))]);
      if (!meta) this.errors.video = 'no frames from the camera';
    }
    await v.play().catch((e) => { this.errors.video = message(e); });
    if (session !== this.session) return;
    const delegates = this.delegate === 'GPU' ? ['GPU', 'CPU'] : this.delegate === 'CPU' ? ['CPU'] : hasGpu() ? ['GPU', 'CPU'] : ['CPU'];
    this.next();
    await Promise.all(['face', 'held'].map((role) => this.load(role, session, delegates, false)));
  }

  /** Stop reading, end the workers, and detach the stream (its tracks stay the page's to stop). */
  stop() {
    const v = this.video, was = this.running;
    this.session++; this.running = false;
    if (this.handle != null) { v.cancelVideoFrameCallback ? v.cancelVideoFrameCallback(this.handle) : cancelAnimationFrame(this.handle); this.handle = null; }
    for (const w of Object.values(this.workers)) w.worker.terminate();
    this.workers = {};
    this.status = { face: 'off', objects: 'off', hands: 'off', delegates: {} };
    if (was && v.srcObject) { v.pause(); v.srcObject = null; }
    this.clear();
  }

  /** A worker for a role. A classic worker shares the wasm file the browser has cached (one download); where a
   *  classic worker cannot import the library's module, a module worker with the library's module build does. */
  load(role, session, delegates, module) {
    const names = Object.keys(MODEL_ROLE).filter((k) => MODEL_ROLE[k] === role);
    const fail = (e) => { for (const k of names) { this.status[k] = 'failed'; this.errors[k] = message(e); } };
    for (const k of names) this.status[k] = 'loading';
    return mediapipe().then((root) => new Promise((done) => {
      let worker;
      try {
        const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
        worker = new Worker(url, module ? { type: 'module', name: `vision-${role}` } : { name: `vision-${role}` });
        URL.revokeObjectURL(url);
      } catch (e) { fail(e); return done(); }
      const w = this.workers[role] = { role, worker, ready: false, busy: false, posted: -Infinity };
      worker.onerror = (e) => {
        e.preventDefault?.();
        if (session === this.session && !w.ready) fail(e.message || 'the worker failed');
        done();
      };
      worker.onmessage = ({ data: m }) => {
        if (session !== this.session) return;
        if (m.type === 'face') return this.onFace(w, m);
        if (m.type === 'held') return this.onHeld(w, m);
        if (m.type !== 'ready') return;
        if (m.retry) { worker.terminate(); delete this.workers[role]; this.load(role, session, delegates, true).then(done); return; }
        for (const k of names) {
          this.status[k] = m.on.includes(k) ? 'on' : 'failed';
          if (m.errors[k]) this.errors[k] = m.errors[k];
          if (m.delegates[k]) this.status.delegates[k] = m.delegates[k];
        }
        w.ready = m.on.length > 0;
        done();
      };
      worker.postMessage({ type: 'init', role, base: root, module, models: MODELS, delegates, holdable: HOLDABLE,
        minScore: SIGHT.minScore, startScore: SIGHT.startScore, grow: SIGHT.hand, around: SIGHT.around, raised: SIGHT.raised });
    }));
  }

  next() {
    const v = this.video;
    this.handle = v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => this.frame(true)) : requestAnimationFrame(() => this.frame(false));
  }

  /** One frame the browser delivered: a copy to each worker that is free and due (faces every frame). */
  frame(fresh) {
    if (!this.running) return;
    this.next();
    const v = this.video;
    if (v.readyState < 2 || !v.videoWidth) return;
    if (!fresh && v.currentTime === this.lastTime) return; // without frame callbacks: only a new frame counts
    this.lastTime = v.currentTime;
    const t = performance.now(), face = this.workers.face, held = this.workers.held;
    this.stats.frames++;
    if (face?.ready && !face.busy) this.post(face, t);
    if (held?.ready && !held.busy && t - held.posted >= this.objectsEvery) this.post(held, t);
    this.spent(performance.now() - t);
  }

  /** Main-thread work of the module (ms), for `stats`. */
  spent(ms) { this.stats.mainMs += ms; this.stats.mainMaxMs = Math.max(this.stats.mainMaxMs, ms); }

  async post(w, t) {
    w.busy = true; w.posted = t;
    const v = this.video, W = v.videoWidth, H = v.videoHeight, k = Math.min(1, SIGHT.frameWidth / W);
    let bmp = null;
    try { if (k < 1) bmp = await createImageBitmap(v, { resizeWidth: Math.round(W * k), resizeHeight: Math.round(H * k), resizeQuality: 'medium' }); }
    catch { bmp = null; }
    try { bmp ??= await createImageBitmap(v); } catch { w.busy = false; return; }
    const a = performance.now();
    if (!this.running || this.workers[w.role] !== w) { bmp.close(); return; }
    const held = w.role === 'held', face = held && this.faceSeen && t - this.faceSeen.at < SIGHT.faceHoldMs ? this.faceSeen.box : null;
    const prev = held && this.holding() ? this.sight.last.box : null;
    w.worker.postMessage({ type: 'frame', bitmap: bmp, t, scale: W / bmp.width, face, prev }, [bmp]);
    this.spent(performance.now() - a);
  }

  onFace(w, m) {
    const a = performance.now(), st = this.stats, ms = m.ms.face ?? 0;
    w.busy = false;
    st.faceMs = this.faceN++ ? 0.95 * st.faceMs + 0.05 * ms : ms; st.faceMaxMs = Math.max(st.faceMaxMs, ms);
    for (const [k, e] of Object.entries(m.errors || {})) this.errors[k] = e;
    if (m.box) this.faceSeen = { box: m.box, at: m.t };
    this.t = Math.max(this.t, m.t);
    this.spent(performance.now() - a);
  }

  onHeld(w, m) {
    const a = performance.now();
    this.follow(w, m);
    this.spent(performance.now() - a);
  }

  /** A reading of the thing held up (or none): whether it is a new look, and whether it is held still. */
  follow(w, m) {
    w.busy = false;
    const S = this.sight, st = this.stats;
    st.held = m.ms; st.heldN++;
    for (const k of ['objects', 'hands', 'colour']) if (m.ms[k] != null) st.heldMaxMs[k] = Math.max(st.heldMaxMs[k], m.ms[k]);
    for (const [k, e] of Object.entries(m.errors || {})) this.errors[k] = e;
    if (!this.workers.face?.ready) this.t = Math.max(this.t, m.t);
    if (!m.box) { S.misses++; return; }
    const t = m.t, gap = S.seen == null ? Infinity : t - S.seen, sim = S.ref ? overlap(S.ref, m.sig) : 0;
    const cx = m.box.x + m.box.w / 2, cy = m.box.y + m.box.h / 2, size = Math.max(m.box.w, m.box.h);
    const look = (sig) => { S.look++; S.ref = sig; S.cand = null; S.candN = 0; S.ax = cx; S.ay = cy; S.stillAt = t; };
    if (gap >= SIGHT.gapMs && !(gap < SIGHT.resumeMs && sim >= SIGHT.same)) look(m.sig);
    else if (sim < SIGHT.change) { // clearly other colours: a new thing once they hold
      if (S.cand && overlap(S.cand, m.sig) >= SIGHT.same) { S.candN++; S.cand = S.cand.map((v, i) => 0.5 * v + 0.5 * m.sig[i]); }
      else { S.cand = m.sig; S.candAt = t; S.candN = 1; }
      if (S.candN >= 2 && t - S.candAt >= SIGHT.changeMs) look(S.cand);
    } else { S.cand = null; S.candN = 0; S.ref = S.ref.map((v, i) => 0.8 * v + 0.2 * m.sig[i]); }
    if (Math.hypot(cx - S.ax, cy - S.ay) > SIGHT.still * size) { S.ax = cx; S.ay = cy; S.stillAt = t; }
    S.seen = t; S.misses = 0; S.last = m;
  }

  /** The latest reading. Distances and widths in metres, bearings in radians (positive to the parrot's left), hue in
   *  radians (0 = red, 2π/3 = green), boxes in raw-frame pixels; the fields of an absent face or thing are null
   *  (a thing's `look` stays). `t` is the performance.now() of the latest frame read; `frame` the raw frame's size. */
  read() {
    const v = this.video, W = v.videoWidth || 0, H = v.videoHeight || 0, f = this.focal(), S = this.sight;
    const F = this.faceSeen && this.t - this.faceSeen.at < SIGHT.faceHoldMs ? this.faceSeen.box : null;
    const face = F ? { present: true, bearing: this.bearing(F), box: { ...F }, distance: SIGHT.faceWidth * f / F.w }
      : { present: false, bearing: null, box: null, distance: null };
    const m = S.last, now = performance.now(), on = this.holding(now);
    let held = { present: false, box: null, bearing: null, distance: null, width: null, hue: null, saturation: null, lightness: null, look: S.look, steady: false, source: null };
    if (on) {
      const d = face.present ? Math.max(SIGHT.nearest, face.distance - SIGHT.ahead) : SIGHT.noFace, b = m.box;
      held = { present: true, box: { ...b }, bearing: this.bearing(b), distance: d, width: Math.max(b.w, b.h) * d / f,
        hue: m.hue, saturation: m.saturation, lightness: m.lightness, look: S.look, steady: now - S.stillAt >= SIGHT.steadyMs, source: m.source };
    }
    return { t: this.t, face, held, ready: this.ready, error: this.error, frame: { w: W, h: H } };
  }

  /** Whether a thing is held up: seen in the latest reading or the one before, and lately. */
  holding(now = performance.now()) { const S = this.sight; return !!S.last && S.misses < 2 && now - S.seen < Math.max(1000, 3 * this.objectsEvery); }

  /** The thing's label and score as the detector gave them (a COCO class, or "hand"): for checks, not for the parrot. */
  detail() { const m = this.sight.last; return m ? { label: m.label, score: m.score, kept: m.kept } : null; }

  /** Where a raw-frame box lies on a displayed element showing this video (CSS pixels from its top left corner),
   *  for drawing boxes over a preview: `mirrored` for a selfie view, `fit` the element's object-fit. */
  place(box, el, { mirrored = true, fit = getComputedStyle(el).objectFit } = {}) {
    const W = this.video.videoWidth, H = this.video.videoHeight, ew = el.clientWidth, eh = el.clientHeight;
    if (!box || !W) return null;
    const s = fit === 'cover' ? Math.max(ew / W, eh / H) : Math.min(ew / W, eh / H);
    const sx = fit === 'fill' ? ew / W : s, sy = fit === 'fill' ? eh / H : s, ox = (ew - W * sx) / 2, oy = (eh - H * sy) / 2;
    const x = mirrored ? W - box.x - box.w : box.x;
    return { left: ox + x * sx, top: oy + box.y * sy, width: box.w * sx, height: box.h * sy };
  }

  /** A picture of a box's region of the current frame for the page's own eye: the same square as ``crop``'s, as a bitmap. */
  async picture(box, size = 224) {
    const v = this.video, W = v.videoWidth, H = v.videoHeight;
    if (!box || !W) throw new Error('nothing to see');
    const side = Math.max(box.w, box.h) * 1.15, sx = box.x + box.w / 2 - side / 2, sy = box.y + box.h / 2 - side / 2, k = size / side;
    const c = this.pictured ||= new OffscreenCanvas(size, size), g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(W, sx + side), y1 = Math.min(H, sy + side);
    if (x1 > x0 && y1 > y0) g.drawImage(v, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
    return createImageBitmap(c);
  }

  /** A JPEG data URL of a box's region of the current frame, unmirrored (text reads the right way round): a square
   *  around the box, 15% wider than its longer side, grey where it leaves the frame, `size` pixels on a side.
   *  Without a box, the thing held up now. */
  async crop(box = this.read().held.box, size = 256) {
    const v = this.video, W = v.videoWidth, H = v.videoHeight;
    if (!box || !W) throw new Error('nothing to crop');
    const side = Math.max(box.w, box.h) * 1.15, sx = box.x + box.w / 2 - side / 2, sy = box.y + box.h / 2 - side / 2, k = size / side;
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(W, sx + side), y1 = Math.min(H, sy + side);
    if (x1 > x0 && y1 > y0) g.drawImage(v, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
    if (!c.convertToBlob) return c.toDataURL('image/jpeg', 0.85);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  }
}
