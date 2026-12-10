// The live parrot: an African Grey on its perch whose deep Cadence brain (pack-live/: the brain the
// school bootstrapped, parrotbrain.live.page) sees you through your camera and hears you through your
// microphone. The page's part:
//   - the eye (vision.js): where your face is, and the thing you hold up: its box, its colour and size,
//     and a new look each time a thing comes into view; the judged eye (judge.js) rates a new look's
//     shape and surface, at most one photo every four seconds, only after you choose it;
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
import { parrotize, VARIANTS } from './parrotize.js';
import { Pistachio } from './pistachio.js';
import { Vision } from './vision.js';
import { judge, proxied } from './judge.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
// (?pack=pack-<name> loads another local pack beside pack-live/, for trying a brain)
const PACK = new URL(/^pack-[a-z0-9-]+$/.test(new URLSearchParams(location.search).get('pack') || '') ? `${new URLSearchParams(location.search).get('pack')}/`
  : document.querySelector('meta[name="cadence-pack"]')?.content || 'pack-live/', document.baseURI).href;
const STEP_MS = 100;           // the page steps the brain's host ten times a second
const JUDGE_EVERY_MS = 4000;   // at most one judged look every four seconds
const JUDGE_MOST = 150;        // and at most this many in one visit
const JUDGE_WAIT_MS = 4500;    // a new look waits this long for its judgment, then the local eye's reading stands
const FOV = 60;                // the webcam's horizontal field, degrees
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const state = {
  log: [], // what it heard and said, for the page's checks (the screen shows its words in the bubble)
  ready: false, started: false, busy: false, eye: 'local',
  face: null, held: null, look: null, percept: null, perceptAt: null, judging: null, judged: 0, lastJudge: -1e9, eyeError: null,
  pistachio: null, nuts: 0, waiting: null, presentedAt: null, hearing: false, bearing: 0, said: null, rested: false,
  phrases: new Map(), // a sound unit (~k) and the slot of the phrase it stands for this visit
  readings: null, renderings: {}, memory: null, activity: null, moments: 0, stepMs: 0,
};

function setStatus(text, kind = 'busy') { $('status-text').textContent = text; $('status').className = `status ${kind}`; }

// --- the brain, in a worker ---------------------------------------------------------------------------
class BrainWorker {
  constructor() {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.rid = 0; this.pending = new Map();
    this.worker.onmessage = ({ data }) => {
      if (data.status) { if (!state.ready) { setStatus(data.status); $('go').textContent = `${data.status}…`; } return; }
      const p = this.pending.get(data.rid);
      if (!p) return;
      this.pending.delete(data.rid);
      if (data.error) p.reject(new Error(data.error)); else p.resolve({ ...data.result, arrays: data.arrays || {} });
    };
    this.worker.onerror = (event) => {
      this.error = new Error(event.message || 'The brain worker stopped');
      for (const p of this.pending.values()) p.reject(this.error);
      this.pending.clear();
    };
  }
  call(command, payload, transfer = []) {
    if (this.error) return Promise.reject(this.error);
    const rid = ++this.rid;
    return new Promise((resolve, reject) => { this.pending.set(rid, { resolve, reject }); this.worker.postMessage({ rid, command, payload }, transfer); });
  }
}
let brain = null, desc = null;
// its whole brain, live (bottom right of the stage; hidden or shown with its button, shown at first)
const cortex = new CortexView($('cortex'));
function showBrain(on) {
  cortex.on = on; $('brainbox').hidden = !on; $('brain-show').hidden = on;
  try { localStorage.setItem('parrot-live-brain', on ? '1' : '0'); } catch (e) { /* private mode */ }
}
$('brain-hide').addEventListener('click', () => showBrain(false));
$('brain-show').addEventListener('click', () => showBrain(true));
showBrain((() => { try { return localStorage.getItem('parrot-live-brain') !== '0'; } catch (e) { return true; } })());

// --- the scene: the parrot faces you ---------------------------------------------------------------------
const canvas = $('scene');
const renderer = makeRenderer(canvas);
const room = new Room(renderer);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 40);
camera.position.set(0, BAR_Y + 0.17, 0.92);
const AIM = new THREE.Vector3(0, BAR_Y + 0.12, 0);
camera.lookAt(AIM);
let sceneDirty = true;
function resize() {
  const stage = $('stage'), w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w / h < 0.9 ? 42 : 30;
  camera.updateProjectionMatrix();
  sceneDirty = true;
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
/** A look gets one percept. A judgment must arrive before the local reading is committed. */
async function newLook(h, now) {
  state.look = h.look; state.percept = null; state.perceptAt = null;
  const local = localPercept(h);
  const judged = state.eye !== 'local' && state.judged < JUDGE_MOST && now - state.lastJudge >= JUDGE_EVERY_MS && !state.judging;
  if (!judged) { state.percept = local; state.perceptAt = now; return; }
  const look = h.look;
  state.lastJudge = now; state.judged += 1;
  const controller = new AbortController();
  const pending = { look, since: now, local, controller };
  state.judging = pending;
  const timer = setTimeout(() => controller.abort(), JUDGE_WAIT_MS);
  showEye();
  try {
    const image = await vision.crop(h.box, 384);
    if (controller.signal.aborted || state.look !== look) return;
    const { percept, seconds } = await judge(image, { signal: controller.signal });
    if (state.held?.look === look && state.look === look && !state.percept && performance.now() - now < JUDGE_WAIT_MS) {
      state.percept = { ...percept, source: 'judged', seconds };
      state.perceptAt = performance.now();
      state.eyeError = null;
    }
  } catch (e) {
    if (state.held?.look === look) state.eyeError = controller.signal.aborted ? 'Judgment timed out' : e.message;
  } finally {
    clearTimeout(timer);
    if (state.held?.look === look && state.look === look && !state.percept) { state.percept = local; state.perceptAt = performance.now(); }
    if (state.judging === pending) state.judging = null;
    showEye();
  }
}
function showEye() {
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
  if (state.judging && h?.look !== state.judging.look) {
    state.judging.controller.abort();
    state.judging = null;
  }
  if (!h) { state.held = null; state.look = null; state.percept = null; state.perceptAt = null; return; }
  state.held = h;
  if (h.look !== state.look) { // a new look: nothing new is seen until it is held still (or 1.5 s have passed)
    if (state.firstSeen?.look !== h.look) { state.firstSeen = { look: h.look, at: now }; state.percept = null; state.perceptAt = null; }
    if ((h.steady ?? true) || now - state.firstSeen.at > 1500) newLook(h, now);
  }
  if (state.look === h.look && !state.percept && state.judging && now - state.judging.since >= JUDGE_WAIT_MS) {
    state.percept = state.judging.local; state.perceptAt = now;
    state.judging.controller.abort();
  }
}
function heldMeta() {
  const h = state.held, p = state.percept;
  if (!h || h.look !== state.look || !p) return null;
  return { shape: p.shape, width: p.width, hue: p.hue, saturation: p.saturation, lightness: p.lightness, surface: p.surface,
    bearing: h.bearing ?? 0, distance: h.distance ?? 0.6, look: h.look, percept_at: state.perceptAt };
}

// --- the brain's moments ---------------------------------------------------------------------------------------
async function step(now) {
  if (state.busy || !state.ready || !state.started) return;
  state.busy = true;
  const { mel, pcm } = audio.moment();
  const paid = state.pistachio; state.pistachio = null;
  if (state.waiting != null && now - state.presentedAt >= desc.pay_ms) $('pistachio').disabled = true;
  const meta = { t: now, face: state.face ? { present: true, bearing: state.face.bearing } : { present: false }, held: heldMeta(),
    pistachio_moment: paid?.moment, presented_moment: state.waiting, presented_at: state.presentedAt,
    playing_prompt: asking, own_voice: audio.ownVoice(now), own_level: audio.outLevel() };
  try {
    const reply = await brain.call('step', { meta, arrays: { mel, pcm } }, [mel.buffer, pcm.buffer]);
    handle(reply, paid);
  } catch (e) {
    console.error(e); setStatus(`The brain stopped: ${e.message}`, 'error');
    state.ready = false;
    $('pistachio').disabled = true;
  } finally { state.busy = false; }
}

function handle(reply, paid) {
  if (reply.waiting_moment !== state.waiting) state.presentedAt = reply.waiting_moment == null ? null : performance.now();
  state.hearing = !!reply.hearing; state.waiting = reply.waiting_moment;
  $('pistachio').disabled = state.waiting == null || state.pistachio != null || performance.now() - state.presentedAt >= desc.pay_ms;
  $('pistachio').classList.toggle('ask', state.waiting != null);
  if (reply.paid_moment != null) {
    state.nuts += 1; $('nuts').textContent = String(state.nuts);
    accepted();
    logLine('gift', 'a pistachio for the last reply');
  } else if (paid) {
    logLine('gift', 'the reply had already moved on');
    if (!reply.said) bubble('That reply’s reward window closed.', false);
  }
  for (const k of reply.kept || []) heardLine(k);
  for (const r of reply.replies || []) { state.moments = r.moment; state.stepMs = r.ms; }
  if (reply.head !== null && reply.head !== undefined) state.bearing = reply.head;
  if (reply.said) say(reply.said, reply.arrays?.voice_pcm);
  if (reply.memory) { state.memory = reply.memory; cortex.memory(reply.memory); }
  if (reply.view) cortex.update(reply.view, reply.arrays, { said: reply.said, hearing: !!reply.hearing, reward: reply.paid_moment != null });
  if (reply.rest) {
    state.rested = true;
    logLine('parrot', reply.rest.rest_taught ? 'rested and rehearsed paid actions in its cortex' : 'rested', 'rest');
  }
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
  state.said = said;
  const word = said.said, kind = said.kind;
  const text = kind === 'word' ? word : kind === 'sound' ? `your phrase ${phraseNo(said.slot)}` : 'a parrot call';
  bubble(text, kind !== 'word');
  logLine('parrot', kind === 'word' ? esc(word) : kind === 'sound' ? `<span class="s">your phrase ${phraseNo(said.slot)}</span>` : '<span class="s">a call</span>', '', kind === 'sound' ? said.slot : null);
  if (audio.ctx?.state !== 'running') await soundOn();
  if (asking || state.said !== said) return;
  let spoken = null;
  if (kind === 'word' && pcm?.length && said.slot !== undefined) {
    const own = await loadOwnTake(String(said.slot));
    if (asking || state.said !== said) return;
    if (own && own.n === pcm.length) spoken = audio.speakOwn(own.pcm, own.rate); // its own rendering of a starting word
  }
  if (!spoken && pcm?.length && (said.rate || 8000) === 8000) { // a phrase of yours, in its own voice (voice-lab.html; ?voice= picks the variant)
    const out = parrotize(pcm, 8000, VOICE);
    spoken = audio.speakOwn(out.pcm, out.rate);
  }
  if (!spoken && pcm?.length) spoken = audio.speakOwn(levelled(pcm), said.rate);
  if (!spoken) console.warn(`the parrot said ${kind} “${word}” with no sound: audio ${audio.ctx?.state}, ${pcm?.length || 0} samples`);
}

let bubbleTimer = 0;
function bubble(text, sound) {
  const el = $('bubble');
  el.hidden = false; el.className = `bubble${sound ? ' sound' : ''}`;
  el.textContent = sound ? `♪ ${text}` : text;
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

const phraseNos = new Map();
function phraseNo(slot) { if (!phraseNos.has(slot)) phraseNos.set(slot, phraseNos.size + 1); return `#${phraseNos.get(slot)}`; }

function heardLine(k) {
  if (!k.forms?.length) { logLine('you', 'phrase heard · voice memory full'); return; }
  const known = k.word && k.forms?.length && k.forms[0] !== undefined && !k.forms[0].startsWith('~');
  if (!known && k.forms?.[0]) state.phrases.set(k.forms[0], phraseNo(k.slot));
  const text = known ? `“${esc(k.word)}”` : `<span class="s">a phrase ${phraseNo(k.slot)}${k.known ? ', heard before' : ', new'}</span>`;
  logLine('you', text, '', known ? null : k.slot);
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
$('pistachio').addEventListener('click', () => {
  if (!parrot || !state.started || state.waiting == null || state.pistachio != null) return;
  soundOn();
  nut ||= new Pistachio(room.scene);
  const from = camera.position.clone().lerp(new THREE.Vector3(0, BAR_Y + 0.2, 0), 0.35); from.y -= 0.08;
  if (!nut.throw(from, parrot)) { bubble('still eating…', true); return; }
  state.pistachio = { moment: state.waiting };
  $('pistachio').disabled = true;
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
const QUESTIONS = [['what_is_this', 'What is this?'], ['what_colour_is_this', 'What colour is this?']];
let asking = false;
async function ask(key) {
  if (asking || !state.started) return false;
  asking = true;
  try {
    await soundOn();
    const t0 = performance.now();
    while ((state.busy || audio.ownVoice()) && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 60));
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
  const pct = (x) => `${Math.round(x * 100)}%`, parts = [], f = r.live || r.frozen || {}, g = (r.live ? r.live_forget : r.forget) || {};
  if (f.ask_name !== undefined) parts.push(`In its schooling, asked about a thing whose name it was taught earlier in that life (with phrases new in every life), it said the name ${pct(f.ask_name)} of the time${g.ask_name !== undefined ? ` (${pct(g.ask_name)} with its recall memory emptied)` : ''}.`);
  if (f.ask_colour !== undefined) parts.push(`Asked the colour, ${pct(f.ask_colour)}${g.ask_colour !== undefined ? ` (${pct(g.ask_colour)} emptied)` : ''}; asked the colour of another thing of a colour it was taught, ${pct(f.ask_other ?? 0)}.`);
  if (f.quiet !== undefined) parts.push(`Out of its turn it stays quiet ${pct(f.quiet)} of the time.`);
  if (r.credit) parts.push(`Each hidden region took a share of the motor's learning signal: cortex 1 ${pct(r.credit.module_0)}, cortex 2 ${pct(r.credit.module_1)}, association ${pct(r.credit.association)}.`);
  if (r.blocks) parts.push(`Bootstrapped for ${r.blocks.toLocaleString('en')} exchanges a stream (${Math.round(r.minutes)} minutes).`);
  $('bb-note').title = parts.join(' '); // (its schooling's readings, on the brain view's caption)
}

// --- its head and beak, each frame -----------------------------------------------------------------------------------
const headPos = new THREE.Vector3(0, BAR_Y + 0.2, 0);
function attend(now) {
  const J = parrot.joints, lim = (name, v) => { const sp = J.spec[J.index[name]]; return clamp(v, sp.min, sp.max); };
  J.target[J.index.head_yaw] = lim('head_yaw', state.bearing * 180 / Math.PI);
  // the pitch is the page's: up toward you when its gaze is nearer your face, a little lower toward a thing held up
  const d = camera.position.clone().sub(headPos), up = 0.7 * Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180 / Math.PI;
  const toFace = state.face ? Math.abs(state.bearing - state.face.bearing) : 9, toThing = state.held ? Math.abs(state.bearing - (state.held.bearing ?? 0)) : 9;
  J.target[J.index.head_pitch] = lim('head_pitch', toThing < toFace ? up - 9 : up);
  J.target[J.index.head_roll] = lim('head_roll', state.hearing ? 10 * Math.sin(now / 900) + 8 : 0); // the tilt of a bird that listens
}

let last = performance.now(), lastStep = 0, lastDraw = -Infinity, beakEnvelope = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state.started) readEye(now);
  if (now - lastStep >= STEP_MS) { lastStep = now; step(now); }
  if (parrot) {
    attend(now);
    const eating = nut?.update(dt);
    beakEnvelope = Math.max(audio.loudness(now), beakEnvelope * Math.exp(-dt / 0.12));
    parrot.joints.set('beak_open', eating ?? 33 * Math.sqrt(beakEnvelope));
    parrot.update(dt);
  }
  $('ear-level').style.setProperty('--level', `${Math.round(audio.level * 100)}%`);
  drawOverlay(); showPercept(); coach(); showSound(); cortex.frame();
  if (sceneDirty || (state.started && now - lastDraw >= 1000 / 30)) {
    renderer.shadowMap.needsUpdate = true;
    renderer.render(room.scene, camera);
    sceneDirty = false;
    lastDraw = now;
  }
  requestAnimationFrame(frame);
}

function coach() {
  let text = '';
  if (!state.started) text = '';
  else if (state.rested && !state.face && !state.held) text = 'No one there: it rested.';
  else if (!state.face && !state.held) text = 'It is waiting for someone. Sit in front of the camera.';
  else if (state.waiting != null) text = 'It said something. Was it right? Give it a <b>pistachio</b>.';
  else if (state.held && !state.percept) text = 'It is looking closely at the thing you hold up…';
  else if (state.held) text = 'Ask <b>What is this?</b> and then say its name yourself, or <b>What colour is this?</b> and say its colour. Later, ask again.';
  else text = 'Hold something up to the camera.';
  const el = $('coach');
  if (el.dataset.text !== text) { el.dataset.text = text; el.innerHTML = text; }
}

// --- start ---------------------------------------------------------------------------------------------------------------
async function go() {
  audio.open(); audio.ctx.resume().catch(() => {}); // first, inside the click (Safari allows sound only there)
  const eye = document.querySelector('input[name="eye"]:checked')?.value || 'local', err = $('start-error');
  err.hidden = true;
  state.eye = eye; showEye();
  $('go').disabled = true; $('go').textContent = 'Opening your camera and microphone…';
  let stream;
  try {
    await soundOn();
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
    await audio.startMic();
    vision = new Vision(video, { fov: FOV });
    await vision.start(stream);
    if (!Object.values(vision.workers).some((w) => w.ready)) throw new Error(vision.error || 'The camera models could not load');
    $('cam-off').hidden = true;
  } catch (e) {
    vision?.stop();
    vision = null;
    stream?.getTracks().forEach((track) => track.stop());
    audio.stopMic();
    err.textContent = `The camera or microphone did not open: ${e.message}`; err.hidden = false;
    $('go').disabled = false; $('go').textContent = 'Try again';
    return;
  }
  state.started = true;
  $('start').hidden = true;
  for (const b of $('questions').querySelectorAll('button')) b.disabled = false;
}
$('go').addEventListener('click', go);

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
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && await proxied()) $('proxy-choice').hidden = false; // (the local proxy: tools/proxy.py)
  brain = new BrainWorker();
  try {
    desc = await brain.call('init', { pack: PACK, brain: 'live' });
    state.readings = desc.readings || null; state.renderings = desc.renderings || {};
    if (desc.view) cortex.setup(desc.view, { voice: desc.voice, head: desc.head });
    showReadings();
    state.ready = true;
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
