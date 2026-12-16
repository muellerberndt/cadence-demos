// The live parrot: an African Grey on its perch whose Cadence brain (pack-v1/: the brain its school left,
// parrotbrain.live.symbols) sees you through your camera and hears you through your
// microphone. The page's part:
//   - the eye (vision.js): where your face is, and the thing you hold up: its box, its colour and size,
//     and a new look each time a thing comes into view; the judged eye (judge.js) rates a new look's
//     shape and surface, one photo of each new look (at most one every four seconds, 150 a visit), only after you choose it;
//   - the ear (audio.js): the microphone's frames, ten a second, to the brain's hearing layer, which cuts
//     utterances and keeps each one whole;
//   - the body: the head turns to the bearing the brain's head motor chose, the beak opens with its voice,
//     and the pistachio you give it is the outcome of the last thing it did.
// The brain decides what it says and where it looks; the page draws it.
import * as THREE from 'three';
import { makeRenderer, Room, BAR_Y } from './scene.js';
import { loadRig } from './parrot.js';
import { lookList, makeParrot } from './looks.js';
import { ParrotAudio } from './audio.js';
import { CortexView } from './cortexview.js';
import { WholeBrain } from './wholebrain.js';
import { parrotize, VARIANTS } from './parrotize.js';
import { Pistachio } from './pistachio.js';
import { Vision } from './vision.js';
import { judge, proxied } from './judge.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
// (?pack=pack-<name> loads another local pack beside pack-v1/, for trying a brain)
const PACK = new URL(/^pack-[a-z0-9-]+$/.test(new URLSearchParams(location.search).get('pack') || '') ? `${new URLSearchParams(location.search).get('pack')}/`
  : document.querySelector('meta[name="cadence-pack"]')?.content || 'pack-v1/', document.baseURI).href;
const STEP_MS = 100;           // the page steps the brain's host ten times a second
const OWN_TAIL_MS = 100;       // its voice is its own this long after the sound ends (the output's latency to the ear); the host
                               // adds one moment for the room's echo (symbols.py OWN_TAIL)
const ASKED_EYE_MS = 500;      // spoken to, it waits no longer than this for the judged eye
const JUDGE_EVERY_MS = 4000;   // at most one judged look every four seconds
const JUDGE_MOST = 150;        // and at most this many in one visit
const JUDGE_WAIT_MS = 8000;    // a new look waits this long for its judgment, then the local eye's reading stands
const FOV = 60;                // the webcam's horizontal field, degrees
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const state = {
  log: [], // what it heard and said, for the page's checks (the screen shows its words in the bubble)
  startup: [],  // when each stage of loading the brain and the ear ended (mark), from the page's start
  timeline: [], // the latest events of the pipeline with their times (mark): for measuring where a turn's time goes
  ready: false, started: false, busy: false, eye: 'local', key: null,
  spokenAt: -1e9, face: null, held: null, look: null, percept: null, perceptAt: null, judging: null, judged: 0, lastJudge: -1e9, eyeError: null,
  pistachio: false, nuts: 0, waiting: false, hearing: false, bearing: 0, said: null, lastSaidAt: 0, rested: false,
  phrases: new Map(), // a sound unit (~k) and the slot of the phrase it stands for this visit
  readings: null, renderings: {}, memory: null, activity: null, moments: 0, stepMs: 0,
  concepts: [], map: null, chips: new Map(), schoolNames: new Map(), asked: null, // what its words mean (the records' groups), and which phrases were the question buttons
  ears: { status: 'off', worker: null, done: [], ms: [], mb: 0, progress: 0 }, // the ear's sound codes (soundcode.js) and the codes it has made
};

function setStatus(text, kind = 'busy') { $('status-text').textContent = text; $('status').className = `status ${kind}`; }

// --- the brain, in a worker ---------------------------------------------------------------------------
class BrainWorker {
  constructor() {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.rid = 0; this.pending = new Map();
    this.worker.onmessage = ({ data }) => {
      if (data.status) { mark('status', { message: data.status }); if (!state.ready) { setStatus(data.status); $('go').textContent = `${data.status}…`; } return; }
      const p = this.pending.get(data.rid);
      if (!p) return;
      this.pending.delete(data.rid);
      if (data.error) p.reject(new Error(data.error)); else p.resolve({ ...data.result, arrays: data.arrays || {} });
    };
  }
  call(command, payload, transfer = []) {
    const rid = ++this.rid;
    return new Promise((resolve, reject) => { this.pending.set(rid, { resolve, reject }); this.worker.postMessage({ rid, command, payload }, transfer); });
  }
}
let brain = null, desc = null;
// its whole brain, live (bottom right of the stage; hidden or shown with its button, shown at first)
const cortex = new CortexView($('cortex'));
// the page as it is shown: the parrot, its whole brain, the camera and the pistachio (?panels: every panel, for work on it; ?viz=off: no brain view)
const minimal = !query.has('panels');
document.body.classList.toggle('minimal', minimal);
const whole = minimal && query.get('viz') !== 'off' ? new WholeBrain($('whole'), $('whole-names')) : null;
async function showWhole() { // (a brain whose host hands over every neuron and synapse; another is drawn as before)
  if (!whole || whole.failed) return;
  const info = await brain.call('whole').catch(() => null);
  if (!info?.synapses) return;
  whole.setup(info, info.arrays); $('whole-box').hidden = false; $('cortex').hidden = true; cortex.on = false;
}
function showBrain(on) {
  cortex.on = on; $('brainbox').hidden = !on; $('brain-show').hidden = on;
  try { localStorage.setItem('parrot-live-brain', on ? '1' : '0'); } catch (e) { /* private mode */ }
}
$('brain-hide').addEventListener('click', () => showBrain(false));
$('brain-show').addEventListener('click', () => showBrain(true));
showBrain((() => { try { return localStorage.getItem('parrot-live-brain') !== '0'; } catch (e) { return true; } })());

// how talkative it is: how often it speaks up where it would say nothing (?talk=0..100, else the last setting, else 60%)
function setTalk(value, keep = true) {
  state.talk = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  $('talk').value = String(state.talk); $('talk-val').textContent = `${state.talk}%`;
  if (keep) { try { localStorage.setItem('parrot-live-talk', String(state.talk)); } catch (e) { /* private mode */ } }
}
$('talk').addEventListener('input', (e) => setTalk(e.target.value));
setTalk(query.get('talk') ?? (() => { try { return localStorage.getItem('parrot-live-talk') ?? 60; } catch (e) { return 60; } })(), false);

// --- the scene: the parrot faces you ---------------------------------------------------------------------
const canvas = $('scene');
const renderer = makeRenderer(canvas);
const room = new Room(renderer);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 40);
const close = !new URLSearchParams(location.search).has('panels'); // (the page as it is shown: the parrot fills it)
camera.position.set(0, BAR_Y + (close ? 0.15 : 0.17), close ? 0.74 : 0.92);
const AIM = new THREE.Vector3(0, BAR_Y + (close ? 0.095 : 0.12), 0);
camera.lookAt(AIM);
function resize() {
  const stage = $('stage'), w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w / h < 0.9 ? 42 : 30;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($('stage'));
let parrot = null, nut = null;
const audio = new ParrotAudio();

// --- the eye ------------------------------------------------------------------------------------------------
const video = $('video');
let vision = null;
/** A box as fractions of the raw frame: {x, y, w, h}. */
function frac(box) {
  if (!box) return null;
  const b = Array.isArray(box) ? { x: box[0], y: box[1], w: box[2], h: box[3] } : { x: box.x ?? box.left, y: box.y ?? box.top, w: box.w ?? box.width, h: box.h ?? box.height };
  if (b.x > 1.5 || b.w > 1.5) { const W = video.videoWidth || 640, H = video.videoHeight || 480; return { x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H }; }
  return b;
}
/** The local eye's reading of a look: its colour, size and place (no shape, no surface: the middle of each). */
function localPercept(h) {
  return { hue: h.hue ?? 0, saturation: clamp(h.saturation ?? 0, 0, 1), lightness: clamp(h.lightness ?? 0.5, 0, 1), width: clamp(h.width ?? 0.08, 0.02, 0.5),
    shape: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], surface: [0.5, 0.5, 0.5, 0.5], source: 'local' };
}
// the page's own eye for things (objectcode.js): what is held up, as a place in a space learned from pictures, and its shape and
// surface; on this machine, some 30 ms a picture on a graphics chip. A look is read at once, and again as it is held, the readings'
// mean the better for each (LOOKS_AT pictures at the most).
const LOOKS_AT = 6, LOOK_EVERY_MS = 250;
const objects = { status: 'off', worker: null, id: 0, waiting: null, ms: [], on: null };
function startObjects() {
  if (objects.worker || query.get('objects') === 'off') return;
  const w = new Worker(new URL('./objectcode.js', import.meta.url), { type: 'module' });
  objects.worker = w; objects.status = 'loading';
  w.onmessage = ({ data }) => {
    if (data.ready) { objects.status = 'ready'; objects.on = data.on; mark('objects', { on: data.on }); showEye(); }
    else if (data.failed && data.id === undefined) { objects.status = 'failed'; console.warn(`[object codes] ${data.failed}`); showEye(); }
    else if (data.id !== undefined) { const q = objects.waiting; objects.waiting = null; objects.ms = objects.ms.concat([data.ms]).slice(-20); if (q && !data.failed) objectRead(q, data); }
  };
  w.onerror = (e) => { objects.status = 'failed'; console.warn(`[object codes] ${e.message}`); };
  w.postMessage({ load: true, gpu: query.get('objects') !== 'cpu' });
}
/** One more picture of the thing in view sent to be read (one at a time). */
async function lookAgain(h, now) {
  if (objects.status !== 'ready' || objects.waiting) return;
  const o = state.object?.look === h.look ? state.object : (state.object = { look: h.look, n: 0, at: -1e9, form: null });
  if (o.n >= LOOKS_AT || now - o.at < LOOK_EVERY_MS) return;
  o.at = now; objects.waiting = { look: h.look, local: localPercept(h) };
  const bitmap = await vision.picture(h.box, 224).catch(() => null);
  if (!bitmap) { objects.waiting = null; return; }
  objects.worker.postMessage({ id: ++objects.id, bitmap }, [bitmap]);
}
function objectRead(q, r) {
  const o = state.object;
  if (!o || o.look !== q.look || state.held?.look !== q.look) return;
  if (![...r.form, ...r.shape, ...r.surface].every(Number.isFinite)) { console.warn('[object codes] an undefined code passed over'); return; }
  const mean = (a, b) => (a ? a.map((v, i) => (v * o.n + b[i]) / (o.n + 1)) : b);
  o.sum = mean(o.sum, r.form); o.shape = mean(o.shape, r.shape); o.surface = mean(o.surface, r.surface);
  o.width = o.n ? (o.width * o.n + q.local.width) / (o.n + 1) : q.local.width; o.n += 1;
  const size = Math.hypot(...o.sum) || 1;
  o.form = o.sum.map((v) => v / size);
  state.look = q.look; // (the colour and the size are the local eye's, the latest)
  state.percept = { ...q.local, width: o.width, shape: o.shape, surface: o.surface, form: o.form, form_at: o.n, source: 'own' };
  state.perceptAt = performance.now();
}

/** A new look: the judged eye rates it (where chosen and the limits allow); until its answer the parrot
 *  sees nothing new, and its turn waits (the host's LOOK_WAIT_MS). Every look is judged, so a thing looks
 *  the same to it each time it is shown; the local eye's reading stands only where the judgment fails or
 *  takes longer than JUDGE_WAIT_MS, or with the local eye chosen. */
function newLook(h, now) {
  state.look = h.look; state.percept = null; state.perceptAt = null;
  state.local = localPercept(h);
  if (state.eye === 'local' || state.judged >= JUDGE_MOST) { state.percept = state.local; state.perceptAt = now; return; }
  judgeLook(h, now);
}
async function judgeLook(h, now) {
  if (now - state.lastJudge < JUDGE_EVERY_MS) return; // (readEye asks again)
  const look = h.look, local = state.local;
  state.lastJudge = now; state.judged += 1;
  state.judging = { look, since: now, local };
  const image = await vision.crop(h.box, 384).catch(() => null);
  if (!image) { state.judging = null; if (state.look === look) { state.percept = local; state.perceptAt = performance.now(); } return; }
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  judge(image, { signal: ctl.signal }).then(({ percept, seconds }) => {
    if (state.look !== look) return;
    // the photo's colour is the judged one; its place is the eye's
    state.percept = { ...percept, source: 'judged', seconds }; state.perceptAt = performance.now(); state.eyeError = null;
  }).catch((e) => {
    state.eyeError = e.message; console.warn(`[eye] ${e.message}`);
    if (state.look === look && !state.percept) { state.percept = local; state.perceptAt = performance.now(); }
  }).finally(() => { clearTimeout(timer); if (state.judging?.look === look) state.judging = null; showEye(); });
  showEye();
}
function showEye() {
  if (objects.status === 'ready' || objects.status === 'loading') {
    $('eye-kind').textContent = objects.status === 'loading' ? 'eye: its own · loading' : `eye: its own${objects.on === 'webgpu' ? ' · graphics chip' : ''}`; $('eye-kind').title = ''; return;
  }
  const n = state.judged;
  $('eye-kind').textContent = state.eye === 'local' ? 'eye: local' : `eye: judged · ${n} look${n === 1 ? '' : 's'}${state.eyeError ? ' · error' : ''}`;
  $('eye-kind').title = state.eyeError || '';
}
function readEye(now) {
  if (!vision) return;
  const r = vision.read();
  if (!r) return;
  state.face = r.face?.present ? r.face : null;
  const h = r.held?.present ? r.held : null;
  if (!h) { state.held = null; state.look = null; state.percept = null; state.perceptAt = null; return; }
  state.held = h;
  if (objects.status === 'ready' || objects.status === 'loading') { // (its own eye: nothing waits for a judgment)
    if (h.look !== state.look) { state.look = h.look; state.percept = null; state.perceptAt = null; }
    lookAgain(h, now);
    return;
  }
  if (h.look !== state.look) { // a new look: nothing new is seen until it is held still (or 1.5 s have passed)
    if (state.firstSeen?.look !== h.look) { state.firstSeen = { look: h.look, at: now }; state.percept = null; state.perceptAt = null; }
    if ((h.steady ?? true) || now - state.firstSeen.at > 1500) newLook(h, now);
  }
  if (state.look === h.look && !state.percept) {
    if (state.judging?.look === h.look) { if (now - state.judging.since > JUDGE_WAIT_MS) { state.percept = state.judging.local; state.perceptAt = now; } }
    else if (state.eye !== 'local' && state.judged < JUDGE_MOST) judgeLook(h, now); // (a look the spacing held back)
  }
  // spoken to about a thing the judged eye has not rated yet: the local eye's reading stands in, so that it answers at
  // once; the judged one takes its place when it comes
  if (!state.percept && now - state.spokenAt > ASKED_EYE_MS && now - state.spokenAt < 8000) {
    if (state.look !== h.look) newLook(h, now);
    if (!state.percept) { state.percept = state.local; state.perceptAt = now; }
  }
}
function eyeNote() { // (the percept, for the trace: which eye, and what it held)
  const p = state.percept;
  if (!state.held || !p) return null;
  const r = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  return { hue: r(p.hue), saturation: r(p.saturation), lightness: r(p.lightness), width: r(p.width),
    shape: p.shape?.map(r), surface: p.surface?.map(r), look: state.held.look, judged: p.source === 'judged', label: p.label };
}

function heldMeta() {
  const h = state.held, p = state.percept;
  if (!h || !p) return null;
  // (the eye's hue is an angle in radians, the brain's a share of the circle: 0 red, 1/3 green, 2/3 blue)
  return { shape: p.shape, width: p.width, hue: ((p.hue / (2 * Math.PI)) % 1 + 1) % 1, saturation: p.saturation, lightness: p.lightness, surface: p.surface,
    ...(p.form ? { form: p.form, form_at: p.form_at } : {}),
    bearing: h.bearing ?? 0, distance: h.distance ?? 0.6, look: h.look, percept_at: state.perceptAt };
}

/** An event of the pipeline at this moment (the newest 400 kept): an utterance sent to be coded, its code, a moment
 *  of the brain and its length, the host's rows (a phrase kept, a turn, what it said), its voice starting. */
function mark(ev, o = {}) {
  if (['status', 'ear', 'brain', 'go', 'camera', 'eye'].includes(ev)) { state.startup.push({ t: performance.now(), ev, ...o }); return; }
  state.timeline.push({ t: performance.now(), ev, ...o });
  if (state.timeline.length > 400) state.timeline.splice(0, state.timeline.length - 400);
}

// --- the brain's moments ---------------------------------------------------------------------------------------
const retina = document.createElement('canvas'); retina.width = 16; retina.height = 12;
const onRetina = retina.getContext('2d', { willReadFrequently: true });
/** The camera's picture at the retina's size, for the brain view. */
function glimpse() { if (!video.videoWidth) return null; onRetina.drawImage(video, 0, 0, 16, 12); return onRetina.getImageData(0, 0, 16, 12).data; }
async function step(now) {
  if (state.busy || !state.ready || !state.started) return;
  state.busy = true;
  let { mel, pcm } = audio.moment();
  if (whole) whole.senses(mel, glimpse()); // (what its sensors have at this moment, for the brain view)
  if (state.ears.status === 'loading') { mel = new Float32Array(0); pcm = new Float32Array(0); } // (its ear still loading: it
  // hears nothing, so that no phrase is kept without the code its later takes are kept by)
  const paid = state.pistachio; state.pistachio = false;
  const coded = state.ears.done.splice(0), arrays = { mel, pcm }; // the codes of the phrases it waits on
  for (const c of coded) { // (its frames: the host hears a sentence as a frame and a word)
    arrays[`code_${c.id}`] = c.code;
    if (c.frames?.length) { arrays[`frames_${c.id}`] = c.frames; arrays[`levels_${c.id}`] = c.levels; }
  }
  const meta = { t: now, face: state.face ? { present: true, bearing: state.face.bearing } : { present: false }, held: heldMeta(),
    // (its own voice while any of the moment's frames was heard: a slow moment carries frames heard up to seconds before)
    looking: !!state.held && !state.percept, // a thing in view, not yet seen: its turn waits for the eye
    pistachio: paid, own_voice: audio.ownVoice(now - 10 * (mel.length / 40), OWN_TAIL_MS), own_level: audio.outLevel(),
    question: !!state.asked && now - state.asked.at < 8000, // (a question button's phrase is a question, never a correction)
    talk: state.talk / 100, // how often it speaks up where it would say nothing
    coder: state.ears.status === 'ready', coded: coded.map((c) => c.id) };
  try {
    const reply = await brain.call('step', { meta, arrays }, Object.values(arrays).map((a) => a.buffer));
    mark('step', { sent: now, ms: Math.round(performance.now() - now), worker: reply.worker_ms, moment: !!reply.moment, coded: meta.coded,
      own: meta.own_voice || undefined, level: meta.own_level > 1e-4 ? Math.round(meta.own_level * 1e4) / 1e4 : undefined });
    handle(reply, paid);
  } catch (e) {
    console.error(e); setStatus(`The brain stopped: ${e.message}`, 'error');
    if (paid) state.pistachio = true;
    // (the codes sent went with the call: their phrases are kept by the plain ear once they have waited long enough)
  } finally { state.busy = false; }
}

// --- the session trace (the local proxy started with --trace): what it decided at each turn, phrase numbers only ---
const trace = { on: false, audio: false, rows: [], timer: null, pcm: new Map() };
function b64(a) { // (a typed array's bytes as base64)
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function traceAudio(id, code) { // (the local proxy with --trace-audio: a coded phrase's sound and code, kept on this machine)
  const pcm = trace.pcm.get(id); trace.pcm.delete(id);
  if (!trace.audio || !pcm) return;
  fetch('/trace-audio', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, pcm: b64(pcm), code: b64(code || new Float32Array(0)) }) }).catch(() => {});
}
function traceRows(rows) {
  if (!trace.on || !rows?.length) return;
  trace.rows.push(...rows);
  trace.timer ||= setTimeout(() => {
    const body = JSON.stringify(trace.rows.splice(0)); trace.timer = null;
    fetch('/trace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
  }, 1500);
}

function handle(reply, paid = false) {
  for (const r of reply.trace || []) mark('host', { row: r });
  if (reply.trace?.length) traceRows(reply.trace.map((r) => ({ ...r, eye: r.ev === 'turn' ? eyeNote() : undefined,
    ear_ms: r.ev === 'phrase' ? state.ears.ms.slice(-3) : undefined })));
  state.hearing = !!reply.hearing; state.waiting = !!reply.waiting;
  for (const id of reply.listen || []) { // a phrase heard: its sound code is made here, and the host keeps it when it comes
    const pcm = reply.arrays?.[`listen_${id}`];
    state.spokenAt = performance.now();
    mark('listen', { id, samples: pcm?.length || 0, coder: state.ears.status });
    if (pcm?.length && trace.audio) trace.pcm.set(id, pcm.slice());
    if (pcm?.length && state.ears.worker && state.ears.status === 'ready') state.ears.worker.postMessage({ id, pcm }, [pcm.buffer]);
    else state.ears.done.push({ id, code: new Float32Array(0) });
  }
  $('pistachio').classList.toggle('ask', state.waiting);
  for (const k of reply.kept || []) heardLine(k);
  for (const r of reply.replies || []) { state.moments = r.moment; state.stepMs = r.ms; }
  if (reply.head !== null && reply.head !== undefined) state.bearing = reply.head;
  if (reply.said) say(reply.said, reply.arrays?.voice_pcm);
  else { const quiet = (reply.replies || []).map((r) => r.quiet).filter(Boolean).pop(); if (quiet) bubble('…', false, quiet); }
  if (reply.memory) { state.memory = reply.memory; cortex.memory(reply.memory); }
  if (reply.sees) showSees(reply.sees);
  if (reply.concepts) showWords(reply.concepts, reply.map);
  if (reply.dopamine !== undefined) whole?.dopamine(reply.dopamine);
  if (reply.arrays?.whole_act) whole?.moment(reply.arrays.whole_act, reply.arrays.whole_records || null);
  if (reply.view) cortex.update(reply.view, reply.arrays, { said: reply.said, hearing: !!reply.hearing, reward: paid });
  if (reply.rest) { state.rested = true; logLine('parrot', 'rested: what it keeps using moved into its cortex', 'rest'); }
  if (reply.replies?.length && (state.face || state.held)) state.rested = false;
}

// --- what it says ---------------------------------------------------------------------------------------------------
const ownTakes = new Map();
async function loadOwnTake(slot) {
  if (ownTakes.has(slot)) return ownTakes.get(slot);
  const r = state.renderings[slot];
  if (!r) return null;
  const p = fetch(`voice/${r.file}`).then((x) => x.arrayBuffer()).then((buf) => {
    const b = new DataView(buf); let off = 12, rate = 16000, data = null;
    while (off + 8 <= b.byteLength) {
      const id = String.fromCharCode(b.getUint8(off), b.getUint8(off + 1), b.getUint8(off + 2), b.getUint8(off + 3)), size = b.getUint32(off + 4, true);
      if (id === 'fmt ') rate = b.getUint32(off + 12, true);
      if (id === 'data') { data = new Float32Array(size / 2); for (let i = 0; i < data.length; i++) data[i] = b.getInt16(off + 8 + 2 * i, true) / 32768; break; }
      off += 8 + size + (size % 2);
    }
    return data ? { pcm: data, rate, n: r.n } : null;
  }).catch(() => null);
  ownTakes.set(slot, p);
  return p;
}

// --- sound: a browser plays a page's sound only after a click or a key, and can stop it again (another device,
// another tab); the switch in the top bar shows whether it plays, and a click on it turns it on with one call
function showSound() { // (each frame: the switch shows only while the page has started and its sound is off)
  const off = state.started && audio.ctx?.state !== 'running';
  if (off !== state.soundOff) { state.soundOff = off; $('sound').hidden = !off; }
}
async function soundOn() {
  audio.open();
  if (audio.ctx.state !== 'running') {
    // (Chrome keeps a resume that no gesture allowed pending until one does: wait for it a little, no longer)
    try { await Promise.race([audio.ctx.resume(), new Promise((r) => setTimeout(r, 400))]); } catch (e) { /* refused */ }
  }
  showSound();
  return audio.ctx.state === 'running';
}
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { if (audio.ctx?.state !== 'running') soundOn(); }, true);
$('sound').addEventListener('click', async () => {
  if (!(await soundOn())) return;
  const { duration } = await audio.playClip('voice/parrot/0.wav');
  audio.said(true, duration); // (its own voice: the ear does not take it for yours)
});
/** A recorded call as loud as its own words (the calls were recorded at very different levels). */
function levelled(pcm) {
  let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? Math.min(0.9 / peak, 30) : 1, out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * g;
  return out;
}

const VOICE = VARIANTS.some((v) => v.id === query.get('voice')) ? query.get('voice') : 'chipmunk';
async function say(said, pcm) {
  state.said = said; state.lastSaidAt = performance.now();
  mark('voice', { slot: said.slot ?? null, source: said.source ?? null });
  const word = said.said, kind = said.kind;
  if (audio.ctx?.state !== 'running') await soundOn();
  let spoken = null;
  if (kind === 'word' && pcm?.length && said.slot !== undefined) {
    const own = await loadOwnTake(String(said.slot));
    if (own && own.n === pcm.length) spoken = audio.speakOwn(own.pcm, own.rate); // its own rendering of a starting word
  }
  if (!spoken && pcm?.length) { // a phrase of yours, in its own voice (voice-lab.html; ?voice= picks the variant): by default the take played 1.35 times as fast
    const out = parrotize(pcm, said.rate || 8000, VOICE, { band: [300, 7600] });
    spoken = audio.speakOwn(out.pcm, out.rate);
  }
  if (!spoken && pcm?.length) spoken = audio.speakOwn(levelled(pcm), said.rate);
  if (!spoken) console.warn(`the parrot said ${kind} “${word}” with no sound: audio ${audio.ctx?.state}, ${pcm?.length || 0} samples`);
  const text = kind === 'word' ? word : kind === 'sound' ? phraseName(said.slot) : 'a parrot call';
  const c = said.concept;
  const fields = c ? c.shared.filter((f) => state.eye !== 'local' || (f !== 'shape' && f !== 'material')) : []; // (the local eye reads no shape, no surface)
  const sub = c ? `from what it means: ${fields.length ? fields.map((f) => FIELD[f] || f).join(' · ') : 'the question alone'}${c.new_thing ? ' · a thing never paid for with this word' : ''}`
    : said.source === 'babble' ? 'a try: a word it has heard' : said.source === 'try' ? 'a try: a word you told it'
    : said.source === 'echo' ? 'saying back what you told it' : said.source === 'heard' ? 'a word it heard with things like this'
    : said.source === 'mimic' ? 'saying your phrase back, as parrots do: a pistachio pays nothing' : '';
  bubble(text, kind !== 'word', sub);
  if (c) { const li = $('words').querySelector(`li[data-slot="${c.slot}"]`); if (li) { li.classList.remove('lit'); void li.offsetWidth; li.classList.add('lit'); } }
  logLine('parrot', kind === 'word' ? esc(word) : kind === 'sound' ? `<span class="s">${esc(phraseName(said.slot))}</span>` : '<span class="s">a call</span>', '', kind === 'sound' ? said.slot : null);
}

let bubbleTimer = 0;
function bubble(text, sound, sub = '') {
  const el = $('bubble');
  el.hidden = false; el.className = `bubble${sound ? ' sound' : ''}`;
  el.innerHTML = `${sound ? '♪ ' : ''}${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { el.hidden = true; }, sub ? 3600 : 2200);
}

// --- the microphone, where the visitor can see it: is it on, does sound arrive, how loud, is it speech ---------------
const mic = { shown: 0, frames: 0, flowingAt: 0, peak: -90, peakAt: 0 };
function showMic(now) {
  if (now - mic.shown < 100) return;
  mic.shown = now;
  const track = audio.stream?.getAudioTracks?.()[0];
  const frames = audio.frameCount || 0;
  if (frames !== mic.frames) { mic.frames = frames; mic.flowingAt = now; }
  const flowing = now - mic.flowingAt < 1000;
  const name = track?.label ? ` · ${track.label}` : '';
  let text, kind;
  if (state.ears.status === 'failed') [text, kind] = [`its ear did not load: ${state.ears.error || 'reload the page'}`, 'bad'];
  else if (!state.started && !audio.mic) [text, kind] = ['microphone: not started (press Start)', ''];
  else if (!audio.mic || !track) [text, kind] = ['microphone: off', 'bad'];
  else if (track.readyState !== 'live') [text, kind] = [`microphone: ended${name}`, 'bad'];
  else if (track.muted) [text, kind] = [`microphone: muted by the system${name}`, 'bad'];
  else if (audio.ctx?.state !== 'running') [text, kind] = ['microphone: on, but audio is paused: click the page', 'bad'];
  else if (audio.staleFrames > 50 && (!audio.earInfo || !audio.earInfo.resampled)) [text, kind] = ['an old copy of the ear is loaded: reload the page (Cmd+Shift+R)', 'bad'];
  else if (!flowing) [text, kind] = [`microphone: on, but no sound arrives${name}`, 'bad'];
  else [text, kind] = [`microphone: on${name} · ${Math.round(audio.ctx.sampleRate / 100) / 10} → 16 kHz`, 'ok'];
  const line = $('mic-line');
  line.className = `mic-line ${kind}`;
  $('mic-status').textContent = text; $('mic-status').title = text;
  const db = flowing && audio.rms > 0 ? Math.max(-90, 20 * Math.log10(audio.rms)) : -90;
  if (db >= mic.peak || now - mic.peakAt > 1500) { mic.peak = db; mic.peakAt = now; }
  const pos = (d) => `${Math.round(Math.max(0, Math.min(1, (d + 70) / 70)) * 100)}%`; // -70 dB to 0 dB
  $('mic-bar').style.width = pos(db);
  $('mic-peak').style.left = pos(mic.peak);
  $('mic-db').textContent = db <= -90 ? '– dB' : `${Math.round(db)} dB`;
  $('mic-speech').hidden = !state.hearing;
}

async function listMics() { // the microphones the browser offers, the one it hears selected
  const pick = $('mic-pick');
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const now = audio.stream?.getAudioTracks?.()[0]?.getSettings?.().deviceId;
  pick.replaceChildren(...inputs.map((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || `microphone ${i + 1}`; o.selected = d.deviceId === now; return o; }));
  pick.hidden = inputs.length === 0;
}
$('mic-pick').addEventListener('change', async (e) => {
  try { await audio.useMic(e.target.value); localStorage.setItem('parrot-live-mic', e.target.value); }
  catch (err) { $('mic-status').textContent = `that microphone did not open: ${err.message}`; }
  listMics();
});
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (state.started) listMics(); });

const phraseNos = new Map();
function phraseNo(slot) { if (!phraseNos.has(slot)) phraseNos.set(slot, phraseNos.size + 1); return `#${phraseNos.get(slot)}`; }
/** A phrase as the page names it: a question button's text, else the visitor's phrase by its number. */
function phraseName(slot) {
  if (state.chips.has(slot)) return `“${state.chips.get(slot)}”`;
  if (state.schoolNames.has(slot)) return `“${state.schoolNames.get(slot)}”`; // (a phrase its pre-school taught it)
  return `your phrase ${phraseNo(slot)}`;
}

// --- the ear's sound codes: each phrase placed in the browser where takes of one phrase lie near one another however
// they are said, in any language (soundcode.js; WavLM base+ through transformers.js; ?soundcode=off for the plain ear) ---
function startEars() {
  if (query.get('soundcode') === 'off' || state.ears.worker) { showEars(); return; }
  const w = new Worker(new URL('./soundcode.js', import.meta.url), { type: 'module' });
  state.ears.worker = w; state.ears.status = 'loading';
  w.onmessage = ({ data }) => {
    if (data.progress !== undefined) { state.ears.progress = data.progress; state.ears.mb = data.mb; }
    else if (data.ready) { state.ears.status = 'ready'; state.ears.threads = data.threads; mark('ear', { threads: data.threads, local: data.local, on: data.on }); }
    else if (data.failed) { state.ears.status = 'failed'; state.ears.error = data.failed; console.warn(`[sound codes] ${data.failed}`); }
    else if (data.id !== undefined) {
      state.ears.done.push({ id: data.id, code: data.code, frames: data.frames, levels: data.levels });
      mark('coded', { id: data.id, ms: data.ms });
      traceAudio(data.id, data.code);
      state.ears.ms = (state.ears.ms.concat([data.ms])).slice(-20);
      if (data.error) console.warn(`[sound codes] ${data.error}`);
    }
    showEars();
  };
  w.onerror = (e) => { state.ears.status = 'failed'; state.ears.error = e.message; showEars(); };
  w.postMessage({ load: true, gpu: query.get('ear') !== 'cpu', base: PACK }); // (on the graphics chip where there is one; ?ear=cpu: on the processor)
  showEars();
}
function showEars() {
  const e = state.ears, el = $('ears-kind');
  if (!el) return;
  const ms = e.ms.length ? ` · ${Math.round([...e.ms].sort((a, b) => a - b)[e.ms.length >> 1])} ms` : '';
  el.textContent = e.status === 'ready' ? `ear: sound codes${ms}` : e.status === 'loading'
    ? `ear: loading ${Math.round(100 * e.progress)}%${e.mb ? ` of ${e.mb} MB` : ''} (it hears nothing until then)` : e.status === 'failed' ? 'ear: plain (sound codes failed)' : 'ear: plain';
  el.title = e.status === 'failed' ? (e.error || '') : 'Each phrase you say is placed, in this browser, where takes of one phrase lie near one another however they are said, in any language; that place is what its ear hands its brain. No sound leaves the machine.';
}

function heardLine(k) {
  state.lastKept = k.slot;
  if (state.asked && performance.now() - state.asked.at < 8000) { // the first phrase heard after a question button is that question
    if (!state.chips.has(k.slot)) state.chips.set(k.slot, state.asked.text);
    state.asked = null;
  }
  if (state.chips.has(k.slot)) {
    logLine('you', esc(phraseName(k.slot)), '', k.slot);
    const el = $('heard-line');
    if (el) { el.innerHTML = `heard <b>${esc(phraseName(k.slot))}</b> (a question button)`; el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh'); }
    return;
  }
  const known = k.word && k.forms?.length && k.forms[0] !== undefined && !k.forms[0].startsWith('~');
  if (!known && k.forms?.[0]) state.phrases.set(k.forms[0], phraseNo(k.slot));
  const how = (k.stated ? ' in a sentence' : '') + (k.same != null ? `, your phrase ${phraseNo(k.same)} again` : ''); // a word after a carrier it learned ("this is ..."); a take of a word it knows
  const school = state.schoolNames.get(k.slot); // (a phrase its pre-school taught it)
  const text = known ? `“${esc(k.word)}”` : school ? `<span class="s">“${esc(school)}”${how}, a word from its pre-school</span>`
    : `<span class="s">a phrase ${phraseNo(k.slot)}${how}${k.known ? ', heard before' : ', new'}</span>`;
  logLine('you', text, '', known ? null : k.slot);
  const el = $('heard-line'); // what the ear took, where the visitor can see it
  if (el) {
    el.innerHTML = `heard <b>${known ? esc(k.word) : esc(phraseName(k.slot))}</b>${known ? '' : how + (school ? ' (a word from its pre-school)' : k.known ? ' (heard before)' : ' (new)')}`;
    el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh');
  }
}

function logLine(who, html, cls = '', slot = null) {
  state.log.push({ who, text: html.replace(/<[^>]+>/g, ''), t: performance.now() }); if (state.log.length > 200) state.log.shift();
  const li = document.createElement('li'); li.className = `${who} ${cls}`.trim();
  li.innerHTML = `<span class="who">${who === 'you' ? 'you' : who === 'gift' ? 'you' : 'parrot'}</span><span>${html}</span>`;
  if (slot !== null && slot !== undefined) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '▶'; b.title = 'Play it as it keeps it';
    b.addEventListener('click', async () => { const r = await brain.call('sound', { slot }); if (r.pcm?.length) audio.speakPcm(Float32Array.from(r.pcm), r.rate || 8000); });
    li.append(' ', b);
  }
  const log = $('log'); if (!log) return; // (the page keeps no log on screen: its words are in the bubble)
  log.append(li);
  while (log.children.length > 60) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

// --- the pistachio --------------------------------------------------------------------------------------------------
// its sounds, made here: a bright two-note chime when a pistachio is given, and the crack of the nut when the
// parrot catches it. Both are the page's own output, so the ear takes neither for a phrase of yours.
function tone(ctx, at, hz, seconds, level) {
  const osc = ctx.createOscillator(), env = ctx.createGain();
  osc.type = 'sine'; osc.frequency.setValueAtTime(hz, at);
  env.gain.setValueAtTime(0.0001, at); env.gain.exponentialRampToValueAtTime(level, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(env); env.connect(ctx.destination); osc.start(at); osc.stop(at + seconds + 0.02);
}
function rewardChime() {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== 'running') return;
  const at = ctx.currentTime + 0.01, top = Math.min(7000, ctx.sampleRate / 2 - 400);
  for (const [k, hz] of [[0, 1318.5], [1, 1975.5]]) { // E6, then B6: a fifth up
    const t0 = at + 0.11 * k;
    tone(ctx, t0, hz, 0.42, 0.22); tone(ctx, t0, Math.min(2 * hz, top), 0.25, 0.06); // with a soft octave
  }
  const glide = ctx.createOscillator(), env = ctx.createGain(); // and a happy upward chirp
  glide.frequency.setValueAtTime(1600, at + 0.3); glide.frequency.exponentialRampToValueAtTime(Math.min(3400, top), at + 0.4);
  env.gain.setValueAtTime(0.0001, at + 0.3); env.gain.exponentialRampToValueAtTime(0.12, at + 0.32); env.gain.exponentialRampToValueAtTime(0.0001, at + 0.46);
  glide.connect(env); env.connect(ctx.destination); glide.start(at + 0.3); glide.stop(at + 0.5);
  audio.said(true, 0.6);
}
function snap(ctx, at, level, hz, ms) { // one break of the shell: a burst of noise, a few ms, through a band
  const n = Math.max(8, Math.round(ctx.sampleRate * ms / 1000));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate), x = buf.getChannelData(0);
  for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n / 4));
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), env = ctx.createGain();
  src.buffer = buf; band.type = 'bandpass'; band.frequency.value = Math.min(hz, ctx.sampleRate / 2 - 400); band.Q.value = 1.4;
  env.gain.value = level; src.connect(band); band.connect(env); env.connect(ctx.destination); src.start(at);
}
function thock(ctx, at, level) { // the shell's body as it splits: a short low knock
  const osc = ctx.createOscillator(), env = ctx.createGain();
  osc.frequency.setValueAtTime(260, at); osc.frequency.exponentialRampToValueAtTime(120, at + 0.07);
  env.gain.setValueAtTime(0.0001, at); env.gain.exponentialRampToValueAtTime(level, at + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  osc.connect(env); env.connect(ctx.destination); osc.start(at); osc.stop(at + 0.1);
}
function chirp(ctx, at, level) { // a contented chirp: up, then a little down
  const osc = ctx.createOscillator(), env = ctx.createGain(), top = Math.min(3800, ctx.sampleRate / 2 - 400);
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2300, at); osc.frequency.exponentialRampToValueAtTime(top, at + 0.07);
  osc.frequency.exponentialRampToValueAtTime(2900, at + 0.16);
  env.gain.setValueAtTime(0.0001, at); env.gain.exponentialRampToValueAtTime(level, at + 0.02);
  env.gain.setValueAtTime(level, at + 0.12); env.gain.exponentialRampToValueAtTime(0.0001, at + 0.19);
  osc.connect(env); env.connect(ctx.destination); osc.start(at); osc.stop(at + 0.2);
}
function nutCrack() { // in the beak: the crack, two crunches as it nibbles (pistachio.js), then a contented chirp
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== 'running') return;
  const at = ctx.currentTime + 0.01;
  thock(ctx, at, 0.35); snap(ctx, at, 0.55, 3200, 10); snap(ctx, at + 0.035, 0.4, 2400, 8);
  for (const t of [0.42, 0.8]) { // the crunches, as the beak works on it
    for (let k = 0; k < 4; k++) snap(ctx, at + t + 0.018 * k + 0.006 * Math.random(), 0.28 - 0.05 * k, 1800 + 900 * Math.random(), 6);
  }
  chirp(ctx, at + 1.25, 0.16);
  audio.said(true, 1.5);
}
$('pistachio').addEventListener('click', () => {
  if (!parrot || !state.started) return;
  soundOn();
  nut ||= new Pistachio(room.scene);
  nut.finish(); // a pistachio given while it still eats the last one is never lost: that one is eaten at once
  const from = camera.position.clone().lerp(new THREE.Vector3(0, BAR_Y + 0.2, 0), 0.35); from.y -= 0.08;
  const thrown = nut.throw(from, parrot, () => {
    state.nuts += 1; $('nuts').textContent = String(state.nuts);
    nutCrack();
    accepted();
    const what = !state.said ? '' : state.said.kind === 'word' ? `“${esc(state.said.said)}”` : state.said.kind === 'sound' ? 'your phrase' : 'its call';
    logLine('gift', `a pistachio${what && performance.now() - state.lastSaidAt < 4000 ? ` for ${what}` : ''}`);
  }, () => {});
  traceRows([{ ev: 'click', page_waiting: state.waiting, since_said: Math.round(performance.now() - state.lastSaidAt), thrown: !!thrown }]);
  if (thrown) { state.pistachio = true; rewardChime(); } // the outcome of the last thing it did, given at the click and taken at its next moment (the nut's flight is its picture)
  else bubble('still eating…', true);
});
function accepted() {
  const el = $('accepted');
  el.hidden = false; el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
  const stage = $('stage'), r = stage.getBoundingClientRect();
  for (let i = 0; i < 14; i++) {
    const c = document.createElement('i'); c.className = 'confetti';
    c.style.left = `${r.width * (0.35 + Math.random() * 0.3)}px`; c.style.top = `${r.height * (0.25 + Math.random() * 0.1)}px`;
    c.style.setProperty('--dx', `${(Math.random() - 0.5) * 320}px`); c.style.setProperty('--r', `${(Math.random() - 0.5) * 720}deg`);
    c.style.animationDelay = `${Math.random() * 0.2}s`;
    stage.append(c); setTimeout(() => c.remove(), 2000);
  }
  setTimeout(() => { el.hidden = true; }, 2000);
}

// --- questions: the recorded voice asks, and the parrot hears it as it hears you ----------------------------------
// (to the parrot each question is a phrase like any other: it learns what follows it from you)
const QUESTIONS = [['what_is_this', 'What is this?'], ['what_colour_is_this', 'What colour is this?'], ['what_shape', 'What shape?'],
  ['what_is_it_made_of', 'What is it made of?']];
let asking = false;
async function ask(key) {
  if (asking || !state.started || state.ears.status === 'loading') return false; // (its ear still loading: it would not hear it)
  asking = true;
  try {
    await soundOn();
    const t0 = performance.now();
    while (audio.ownVoice() && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 60));
    state.asked = { text: QUESTIONS.find(([k]) => k === key)?.[1] || key, at: performance.now() };
    const { ended } = await audio.playClip(`voice/questions/${key}.wav`, { ear: true });
    await ended;
  } finally { asking = false; }
  return true;
}
for (const [key, text] of QUESTIONS) {
  const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = text; b.disabled = true;
  b.addEventListener('click', () => ask(key));
  $('questions').append(b);
}

// --- what its words mean: each word paid for, and the fields its paid records hold alike ------------------------------
const FIELD = { colour: 'colour', shape: 'shape', material: 'surface', size: 'size' };
const SURFACE_WORD = { gloss: 'glossy', rough: 'rough', clear: 'clear', soft: 'soft' };
function meaning(c) {
  const sh = c.shared || {}, bits = [];
  if (sh.colour) bits.push(`<i style="background:${esc(sh.colour.rgb)}"></i>colour`);
  // (a shape or a surface shown by its named readings: the local eye reads neither, the middle of each)
  if (sh.shape) { const n = Object.entries(sh.shape).filter(([, v]) => v > 0.6).map(([k]) => k); if (n.length) bits.push(`<em>${n.join(', ')}</em>`); }
  if (sh.material) { const n = Object.entries(sh.material).filter(([, v]) => v > 0.6).map(([k]) => SURFACE_WORD[k] || k); if (n.length) bits.push(`<em>${n.join(', ')}</em>`); }
  if (sh.size_cm !== undefined) bits.push(`<em>~${Math.round(sh.size_cm)} cm</em>`);
  const asked = sh.asked !== undefined ? ` · asked ${esc(phraseName(sh.asked))}` : ' · any question';
  return `${bits.length ? bits.join(' ') : '<em>the question alone</em>'}${asked}`;
}
/** The concepts the thing in view stirs: each by its name (or as a thing it has seen and no one named), and how strongly. */
function showSees(sees) {
  const el = $('sees'); if (!el) return;
  const key = JSON.stringify(sees.map((c) => [c.concept, c.slot, Math.round(c.near * 20), c.views])) + state.chips.size;
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.hidden = !sees.length;
  el.innerHTML = sees.slice(0, 3).map((c) => `<div title="${c.views} view${c.views === 1 ? '' : 's'} kept"><span>${c.slot === null || c.slot === undefined ? 'a thing with no name yet' : esc(phraseName(c.slot))}</span><i><b style="width:${(clamp(c.near, 0, 1) * 100).toFixed(0)}%"></b></i></div>`).join('');
}
function showWords(concepts, map) {
  state.concepts = concepts || []; state.map = map || null;
  const ul = $('words');
  const key = JSON.stringify(state.concepts.map((c) => [c.slot, c.paid, c.shared])) + [...state.chips.keys()].join();
  if (ul.dataset.key !== key) {
    ul.dataset.key = key;
    if (!state.concepts.length) ul.innerHTML = '<li><span class="empty">No word yet. Ask, say the answer, and pay a right answer with a pistachio.</span></li>';
    else ul.replaceChildren(...state.concepts.map((c) => {
      const li = document.createElement('li'); li.dataset.slot = c.slot;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'play'; b.textContent = '▶'; b.title = 'Play the word as it keeps it';
      b.addEventListener('click', async () => { const r = await brain.call('sound', { slot: c.slot }); if (r.pcm?.length) audio.speakPcm(Float32Array.from(r.pcm), r.rate || 8000); });
      const nuts = c.nuts ?? Math.round(c.paid / 4); // the pistachios paid for it (the host counts them)
      li.innerHTML = `<span class="w">${esc(phraseName(c.slot))} <small>${nuts} pistachio${nuts === 1 ? '' : 's'}</small></span><span class="m">${meaning(c)}</span>`;
      li.prepend(b);
      return li;
    }));
  }
  drawMap();
}
function drawMap() {
  const c = $('map'); if (!c || $('wordsbox').hidden) return;
  const { g, W, H } = canvasFit(c), m = state.map, pad = 16;
  const X = (x) => pad + (x + 1.15) / 2.3 * (W - 2 * pad), Y = (y) => pad + (1.15 - y) / 2.3 * (H - 2 * pad);
  g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(0, 0, W, H);
  if (!m) { g.fillStyle = '#6c7583'; g.font = '11px "IBM Plex Mono", monospace'; g.fillText('the map starts when it sees things', 12, H / 2); return; }
  const at = new Map(m.words.map((w) => [w.slot, w]));
  g.lineWidth = 1;
  for (const p of m.points) { const w = at.get(p.word); if (!w) continue; g.strokeStyle = 'rgba(242,179,61,0.25)'; g.beginPath(); g.moveTo(X(p.x), Y(p.y)); g.lineTo(X(w.x), Y(w.y)); g.stroke(); }
  for (const p of m.points) { // a record of a thing seen; a gold ring: a pistachio paid it
    g.fillStyle = p.rgb; g.globalAlpha = p.word !== undefined ? 1 : 0.55; g.strokeStyle = '#0b0e12'; g.lineWidth = 1;
    g.beginPath(); g.arc(X(p.x), Y(p.y), p.word !== undefined ? 4.6 : 3, 0, 7); g.fill(); g.stroke(); g.globalAlpha = 1;
    if (p.word !== undefined) { g.strokeStyle = '#f2b33d'; g.lineWidth = 1.6; g.beginPath(); g.arc(X(p.x), Y(p.y), 7, 0, 7); g.stroke(); }
  }
  if (m.now) { g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.arc(X(m.now.x), Y(m.now.y), 8, 0, 7); g.stroke(); }
  g.font = '600 11px "IBM Plex Mono", monospace'; g.textAlign = 'center';
  for (const w of m.words) {
    const label = state.chips.has(w.slot) ? state.chips.get(w.slot) : phraseNo(w.slot);
    g.lineWidth = 3; g.strokeStyle = 'rgba(6,10,12,0.9)'; g.strokeText(label, X(w.x), Y(w.y) - 7); g.fillStyle = '#f2b33d'; g.fillText(label, X(w.x), Y(w.y) - 7);
  }
  g.textAlign = 'start';
}

// --- panels: the eye, the memory, the brain ---------------------------------------------------------------------------
const overlay = $('overlay');
function drawOverlay() {
  const W = overlay.clientWidth, H = overlay.clientHeight, dpr = devicePixelRatio || 1;
  if (overlay.width !== Math.round(W * dpr)) { overlay.width = Math.round(W * dpr); overlay.height = Math.round(H * dpr); }
  const g = overlay.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  if (!state.started) return;
  const mirror = (b) => ({ x: (1 - b.x - b.w) * W, y: b.y * H, w: b.w * W, h: b.h * H }); // the video is shown as a mirror
  const box = (b, colour, label) => {
    if (!b) return; const m = mirror(b);
    g.strokeStyle = colour; g.lineWidth = 2; g.strokeRect(m.x, m.y, m.w, m.h);
    g.fillStyle = colour; g.font = '600 11px "IBM Plex Mono", monospace'; g.fillText(label, m.x + 4, Math.max(12, m.y - 4));
  };
  if (state.face) box(frac(state.face.box), '#4fc3f7', 'you');
  if (state.held) box(frac(state.held.box), '#f2b33d', state.percept ? (state.percept.source === 'judged' ? 'a thing · judged' : 'a thing') : 'a thing · looking');
  // where its head points: a bearing turned into a place across the picture (its left is the picture's right, as in a mirror)
  const x = clamp(0.5 + Math.tan(state.bearing) / (2 * Math.tan((FOV / 2) * Math.PI / 180)), 0.02, 0.98) * W;
  g.strokeStyle = '#9fbf5a'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#9fbf5a'; g.beginPath(); g.moveTo(x - 7, 0); g.lineTo(x + 7, 0); g.lineTo(x, 10); g.fill();
  g.font = '600 10px "IBM Plex Mono", monospace'; g.fillText('its gaze', clamp(x + 6, 4, W - 56), 20);
}

function showPercept() {
  const p = state.percept, el = $('percept');
  if (!p || !state.held) { el.hidden = true; return; }
  el.hidden = false;
  const hue = ((p.hue * 180 / Math.PI) % 360 + 360) % 360;
  $('swatch').style.background = `hsl(${hue.toFixed(0)} ${(p.saturation * 100).toFixed(0)}% ${(p.lightness * 100).toFixed(0)}%)`;
  const names = ['round', 'long', 'hollow', 'handle', 'flat', 'tall', 'gloss', 'rough', 'clear', 'soft'];
  const values = [...p.shape, ...p.surface];
  const key = values.map((v) => v.toFixed(2)).join(',') + p.width.toFixed(3);
  if ($('bars').dataset.key === key) return;
  $('bars').dataset.key = key;
  $('bars').innerHTML = `<div>${(p.width * 100).toFixed(0)} cm<i><b style="width:${clamp(p.width / 0.3, 0, 1) * 100}%"></b></i></div>`
    + names.slice(0, 9).map((n, i) => `<div>${n}<i><b style="width:${(values[i] * 100).toFixed(0)}%"></b></i></div>`).join('');
}

function canvasFit(c) {
  const dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  return { g, W, H };
}

function showReadings() {
  const r = state.readings;
  if (!r) return;
  const pct = (x) => `${Math.round(x * 100)}%`, parts = [], f = r.live || r.frozen || {}, g = r.forget || {};
  if (f.ask_name !== undefined) parts.push(`In its schooling, asked about a thing whose name it was taught earlier in that life (with phrases new in every life), it said the name ${pct(f.ask_name)} of the time${g.ask_name !== undefined ? ` (${pct(g.ask_name)} with its recall memory emptied)` : ''}.`);
  if (f.ask_colour !== undefined) parts.push(`Asked the colour, ${pct(f.ask_colour)}${g.ask_colour !== undefined ? ` (${pct(g.ask_colour)} emptied)` : ''}; asked the colour of another thing of a colour it was taught, ${pct(f.ask_other ?? 0)}.`);
  if (f.quiet !== undefined) parts.push(`Out of its turn it stays quiet ${pct(f.quiet)} of the time.`);
  if (r.credit) parts.push(`Each hidden region took a share of the motor's learning signal: cortex 1 ${pct(r.credit.module_0)}, cortex 2 ${pct(r.credit.module_1)}, association ${pct(r.credit.association)}.`);
  if (r.blocks) parts.push(`Bootstrapped for ${r.blocks.toLocaleString('en')} exchanges a stream (${Math.round(r.minutes)} minutes).`);
  $('bb-note').title = parts.join(' '); // (its schooling's readings, on the brain view's caption)
}

// --- its head and beak, each frame -----------------------------------------------------------------------------------
const headPos = new THREE.Vector3(0, BAR_Y + 0.2, 0);
/** How far above the middle of the camera's picture a box sits (radians; below it, negative). */
function elevation(box) {
  if (!box || !vision) return 0;
  const H = vision.video?.videoHeight || 480;
  return Math.atan((H / 2 - (box.y + box.h / 2)) / vision.focal());
}

function attend(now) {
  const J = parrot.joints, lim = (name, v) => { const sp = J.spec[J.index[name]]; return clamp(v, sp.min, sp.max); };
  J.target[J.index.head_yaw] = lim('head_yaw', state.bearing * 180 / Math.PI);
  // the pitch follows the height of what its gaze is on (the brain turns the head to a bearing; of your face and the
  // thing held up, the one nearer that bearing is looked at, up or down as it sits in the camera's picture)
  const d = camera.position.clone().sub(headPos), up = 0.7 * Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180 / Math.PI;
  const toFace = state.face ? Math.abs(state.bearing - state.face.bearing) : 9, toThing = state.held ? Math.abs(state.bearing - (state.held.bearing ?? 0)) : 9;
  const on = toThing < toFace ? state.held : toFace < 9 ? state.face : null;
  J.target[J.index.head_pitch] = lim('head_pitch', up + 1.3 * elevation(on?.box) * 180 / Math.PI);
  J.target[J.index.head_roll] = lim('head_roll', state.hearing ? 10 * Math.sin(now / 900) + 8 : 0); // the tilt of a bird that listens
}

let last = performance.now(), lastStep = 0;
// the brain's steps on their own clock, not the frames': a slow frame (or a hidden tab, where frames stop) does not hold up
// what it hears; the next step is sent STEP_MS after the last was, or as soon as the last is answered when it took longer
function stepLoop() {
  setTimeout(async () => {
    lastStep = performance.now();
    try { await step(lastStep); } catch (e) { console.error(e); } finally { stepLoop(); }
  }, Math.max(0, lastStep + STEP_MS - performance.now()));
}
stepLoop();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state.started) readEye(now);
  if (parrot) {
    attend(now);
    nut?.update(dt); // (the beak stays still: it neither talks nor chews)
    audio.loudness(now); // (ends the record of the word it is saying when the word has played)
    parrot.update(dt);
  }
  drawOverlay(); showPercept(); coach(); showSound(); showMic(now); cortex.frame(); whole?.frame(now);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(room.scene, camera);
  requestAnimationFrame(frame);
}

function coach() {
  let text = '';
  if (!state.started) text = '';
  else if (vision && ['face', 'objects', 'hands'].some((k) => vision.status[k] === 'loading')) text = 'Its eyes are opening (a few seconds). It already hears you.';
  else if (state.rested && !state.face && !state.held) text = 'No one there: it rested, and moved what it keeps using from its recall memory into its cortex.';
  else if (!state.face && !state.held) text = 'It is waiting for someone. Sit in front of the camera.';
  else if (state.waiting) text = desc?.school === 'symbols' ? 'It answered. Right? Give it a <b>pistachio</b>. Wrong? Say the right word yourself: it listens.'
    : 'It said something. Was it right? Give it a <b>pistachio</b>.';
  else if (state.held && !state.percept) text = 'It is looking closely at the thing you hold up…';
  else if (state.held && desc?.school === 'symbols') {
    const one = (c) => ['colour', 'shape', 'material'].every((f) => c.shared?.[f]); // a word paid on one thing only means that thing
    if (!state.concepts.length) text = 'Press <b>What colour is this?</b>. When it answers right, give it a <b>pistachio</b>; when it is wrong, say the colour yourself.';
    else if (state.concepts.every(one)) text = 'Now teach the same word on a <b>different</b> thing: what both things share becomes what the word means.';
    else text = 'Show something it was never told about and ask: it answers from what its words mean.';
  } else if (state.held) text = 'Ask <b>What is this?</b> and then say its name yourself, or <b>What colour is this?</b> and say its colour. Later, ask again.';
  else text = 'Hold something up to the camera.';
  const el = $('coach');
  if (el.dataset.text !== text) { el.dataset.text = text; el.innerHTML = text; }
}

// --- start ---------------------------------------------------------------------------------------------------------------
function chooseEye() {
  return document.querySelector('input[name="eye"]:checked')?.value || 'local';
}

async function go() {
  mark('go');
  audio.open(); audio.ctx.resume().catch(() => {}); // first, inside the click (Safari allows sound only there)
  const eye = chooseEye(), err = $('start-error');
  err.hidden = true;
  state.eye = eye; showEye();
  $('go').disabled = true; $('go').textContent = 'Opening your camera and microphone…';
  try {
    await soundOn();
    const [stream] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false }),
      audio.startMic(localStorage.getItem('parrot-live-mic')),
    ]);
    mark('camera');
    vision = new Vision(video, { fov: FOV });
    // its eye's models load beside it (seconds, on a graphics processor most of them compiling): it hears from now on
    vision.start(stream).then(() => mark('eye', { status: JSON.parse(JSON.stringify(vision.status)) }));
    $('cam-off').hidden = true;
  } catch (e) {
    err.textContent = `The camera or microphone did not open: ${e.message}`; err.hidden = false;
    $('go').disabled = false; $('go').textContent = 'Try again';
    return;
  }
  state.started = true;
  listMics();
  $('start').hidden = true;
  $('howto-open').hidden = false;
  if (!minimal && !localStorage.getItem('parrot-howto-closed')) showHowto(true); // the guide opens until a visitor has closed it once
  $('pistachio').disabled = false;
  for (const b of $('questions').querySelectorAll('button')) b.disabled = false;
}
$('go').addEventListener('click', go);

// --- a pre-schooled parrot: what it was taught, and the voices it learned its first words from -------------------------
async function schooled(school) {
  document.body.classList.add('schooled');
  if (school.sentences) document.body.classList.add('sentences'); // (a school in sentences: frames it understands, no call-out habit)
  state.schoolNames = new Map(Object.entries(school.names || {}).map(([k, v]) => [Number(k), v]));
  const ws = school.words || [];
  const list = ws.length > 1 ? `${ws.slice(0, -1).join(', ')} and ${ws.at(-1)}` : ws.join('');
  for (const el of document.querySelectorAll('.school-words')) el.textContent = list;
  const known = await brain.call('concepts').catch(() => null);
  if (known?.concepts?.length) { $('wordsbox').hidden = false; showWords(known.concepts, null); }
}
let voicesLoaded = false;
function creditName(r) {
  // the author as its Commons page names it: Lingua Libre writes "Speaker: X Recorder: Y", one name where both are one
  const a = (r.author || '').trim();
  const m = a.match(/^Speaker:\s*(.+?)\s*Recorder:\s*(.+)$/s);
  if (m) return m[1] === m[2] ? m[1] : `${m[1]} (recorded by ${m[2]})`;
  return a || 'A Wiktionary speaker, not named on Commons';
}

async function showVoices() {
  $('voices').hidden = false;
  if (voicesLoaded) return;
  const list = $('voice-list');
  try {
    const rows = await fetch(new URL('live/CREDITS.json', PACK)).then((r) => r.json());
    const by = new Map(); // one line for each author and licence, its words linked to their recordings
    for (const r of rows) {
      const author = creditName(r);
      const k = `${author}\u0000${r.licence || ''}`;
      if (!by.has(k)) by.set(k, { author, licence: r.licence, url: r.licence_url, words: [] });
      by.get(k).words.push(r);
    }
    const lines = [...by.values()].sort((a, b) => a.author.localeCompare(b.author, 'en', { sensitivity: 'base' }));
    list.replaceChildren(...lines.map((g) => {
      const li = document.createElement('li');
      const words = g.words.map((r) => `<a href="${esc(r.page)}" target="_blank" rel="noopener">${esc(r.word)}</a>`).join(', ');
      const licence = g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.licence)}</a>` : esc(g.licence || 'licence on its page');
      li.innerHTML = `<b>${esc(g.author)}</b>: ${words} · ${licence}`;
      return li;
    }));
    voicesLoaded = true;
  } catch (e) {
    list.innerHTML = `<li>The credits did not load: ${esc(e.message)}</li>`;
  }
}
$('voices-open').addEventListener('click', showVoices);
for (const b of document.querySelectorAll('.voices-link')) b.addEventListener('click', showVoices);
$('voices-close').addEventListener('click', () => { $('voices').hidden = true; });

// --- the guide: how to teach it, and what to look for while doing it -------------------------------------------------
function showHowto(open) {
  $('howto').hidden = !open;
  $('howto-open').setAttribute('aria-expanded', String(open));
}
$('howto-close').addEventListener('click', () => { showHowto(false); localStorage.setItem('parrot-howto-closed', '1'); });
$('howto-open').addEventListener('click', () => showHowto($('howto').hidden));

async function start() {
  setStatus('Building the room');
  await room.build();
  const rig = await loadRig();
  const looks = await lookList();
  // the anime body by default: flat toon shading and an outline, the plainer of the two (?look=realistic for the other)
  const look = looks.find((l) => l.id === (query.get('look') || 'anime')) || looks[0] || null;
  let made;
  try { made = await makeParrot(look, rig); } catch (e) { made = await makeParrot(looks.find((l) => l.fallback) || null, rig); }
  parrot = made.parrot;
  parrot.group.position.set(0, BAR_Y, 0);
  room.scene.add(parrot.group);
  room.setBarRadius?.(parrot.rig.bar_radius);
  parrot.update(0);
  resize();
  requestAnimationFrame(frame);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && await proxied()) {
    $('proxy-choice').hidden = false; // (the local proxy: tools/proxy.py)
    const said = await fetch('/trace').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    trace.on = !!said.trace; trace.audio = !!said.audio;
  }
  brain = new BrainWorker();
  startEars();
  try {
    desc = await brain.call('init', { pack: PACK, brain: 'live' });
    state.readings = desc.readings || null; state.renderings = desc.renderings || {};
    if (desc.view) cortex.setup(desc.view, { voice: desc.voice, head: desc.head, school: desc.school });
    await showWhole();
    if (desc.eye === 'own') startObjects(); // (a brain that keeps concepts of things by the page's own eye)
    if (desc.school === 'symbols') {
      $('wordsbox').hidden = false; showWords([], null);
      $('bb-note').textContent = 'every neuron and a sample of its synapses as they settle; below, its records of moments: a gold ring paid, a cross refused, lit what its answer came from';
    }
    showReadings();
    if (desc.manifest?.school) await schooled(desc.manifest.school);
    state.ready = true; mark('brain', { kernel: !!desc.kernel, ms: desc.startup_ms });
    setStatus(`Ready · ${(desc.synapses || 0).toLocaleString('en')} synapses`, 'ok');
    $('go').disabled = false; $('go').textContent = 'Start';
  } catch (e) {
    setStatus(`The brain failed to load: ${e.message}`, 'error');
    $('go').textContent = 'The brain did not load';
    throw e;
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) audio.stopVoice(); });
window.livePage = { state, audio, ask, get vision() { return vision; }, get brain() { return brain; }, get desc() { return desc; }, go };
start();
