// Wild: the page. The world and the animals' Cadence brains run in one of two engines: the
// native engine on this machine (python -m wild.serve, port 8851), when it answers, or Python in
// this tab (Pyodide workers: one for the world, several for the brains). The page draws.
// Nothing here decides for an animal.
import { RustTab } from './engine-rs.js';  // the WebAssembly engine in this tab (?engine=tab: Python's)
const PACK = new URL(document.querySelector('meta[name="cadence-pack"]')?.content || 'pack/', location.href).href;
const NATIVE = params0().get('native') || 'http://127.0.0.1:8851';
// an element by its id; a page without the developer's panels (the public demo's index.html) gets a
// detached stand-in for each missing one, so the code that wires them does nothing
const standIns = new Map();
function standIn(id) {  // a detached canvas: it draws, holds options and takes listeners, unseen
  const el = document.createElement('canvas'); el.id = id;
  Object.defineProperty(el, 'options', { get: () => el.children });
  standIns.set(id, el); return el;
}
const $ = (id) => document.getElementById(id) || standIns.get(id) || standIn(id);
const params = params0();
function params0() { return new URLSearchParams(location.search); }
const TAU = Math.PI * 2;
const STALE = Number(params.get('stale') || 3);  // the most moments the world runs ahead of a decision
import { createMotion, iconAtlas, herdEdge } from './motion.js';
import { feastShake, feastGround, feastItems, feastOver } from './feast2d.js';
import { shapeOf, DEFAULT as SHAPE_DEFAULT, cladeOf, cladesOf, cladeHue, forget as forgetShapes } from './shapes.js';
import { mountSpecies } from './species.js';
import { mountDirector } from './director.js';
import { mountStory } from './story.js';
import { Player } from './player.js';  // a run played back from its frame log
import { mountHand } from './hand.js';
import { mountMinimal } from './minimal.js';
import { mountMic } from './mic.js';  // the visitor's words taught to the animals (a world in this tab)  // the page as a visitor sees it (?dev=1: every panel)
const PUBLIC = !!document.querySelector('meta[name="wild-public"]');  // the public demo: no developer page
const DEV = !PUBLIC && (params.get('dev') === '1' || ['engine', 'native', 'seed'].some((k) => params.has(k)));  // an address naming an engine is the developer's (the checks)
let minimal = null;
let mic = null;  // the microphone (mic.js), mounted beside Sound

const state = {
  ground: null, rules: null, genes: [], actions: [], snapshot: null, previous: null,
  snapshotAt: 0, tickMs: 200, playing: true, speed: 1, selected: null, read: null, rays: null,
  history: [], where: new Map(), loads: [], rings: [], pops: [], rate: {}, sound: false, soundChosen: false, talk: new Map(), bubbles: [],
  stop: false, opened: false, error: null, fast: false, engine: null, decisions: 0,
  marks: [], acts: [], saying: new Map(), partners: new Map(),
};
let engine = null;
window.wild = state;  // for the page's own checks

// The animations' clock: milliseconds of scene time, which run with the world (at its speed, at
// most 8 times the wall's) and hold while it is paused, so every animation freezes on pause and
// keeps pace with a change of speed: the gags and emotes (motion.js), the walk, the dust, the
// rings and pops, the tornado, the Director's cuts and the 3D view's own (render3d.js).
const scene = { t: 0, wall: performance.now() };
function sceneNow() {
  const w = performance.now();
  if (state.playing && state.opened) scene.t += (w - scene.wall) * Math.max(0.1, Math.min(8, state.fast ? 8 : state.speed || 1));
  scene.wall = w;
  return scene.t;
}
state.clock = sceneNow;

function setRuntime(text, kind) { $('runtime-text').textContent = text; $('runtime-dot').className = kind || ''; }
function fail(message) {
  state.error = message; state.stop = true;
  setRuntime(message, 'bad');
  $('loading-text').textContent = message; $('loading').hidden = false;
  document.querySelector('.spinner').style.display = 'none';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function base64(buffer) {
  const bytes = new Uint8Array(buffer); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unbase64(text) { const s = atob(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }

// -- the native engine: the world and the brains on this machine -------------------------------

class Native {
  constructor() {
    this.name = 'native'; this.since = 0; this.rows = 0;
    // the page gone: the engine's world closes (its loop, its minds' threads and workers end)
    window.addEventListener('pagehide', () => { try { navigator.sendBeacon(`${NATIVE}/close`, new Blob(['{}'], { type: 'application/json' })); } catch { /* the server ends it when the page stays quiet */ } });
  }
  async close() { try { await this.post('/close', {}); } catch { /* already closed */ } }
  async get(path) { const r = await fetch(NATIVE + path, { cache: 'no-store' }); if (!r.ok) throw new Error((await r.json()).error || r.status); return r; }
  async post(path, body) {
    const r = await fetch(NATIVE + path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    const out = await r.json(); if (!r.ok || out.error) throw new Error(out.error || r.status); return out;
  }
  async open(payload) {
    this.since = 0; this.rows = 0;
    // a file whose minds the engine makes first: how many are made, while the page waits on it
    const watch = setInterval(async () => {
      try {
        const l = (await (await this.get('/hello')).json()).loading || {};
        if (l.minds) $('loading-text').textContent = `Opening the world: ${l.made} of ${l.minds} minds made…`;
      } catch { /* the reply to the open says what went wrong */ }
    }, 1000);
    let opening;
    try { opening = await this.post('/open', payload); } finally { clearInterval(watch); }
    await this.control({ playing: state.playing, speed: state.speed >= 1000 ? 0 : state.speed });  // the engine runs as this page shows
    return opening;
  }
  async control(c) { return this.post('/control', c); }
  async read(uid) { return (await (await this.get(`/read?uid=${uid}`)).json()).read; }
  async rays(uid) { return (await this.get(`/rays?uid=${uid}`)).json(); }
  async exportFile() { return new Uint8Array(await (await this.get('/export')).arrayBuffer()); }
  async run() {
    while (!state.stop) {
      if (!state.opened || state.playback) { await sleep(50); continue; }  // a run plays in its place
      const draw = !state.fast;
      let f;
      try { f = await (await this.get(`/frame?since=${this.since}&rows=${this.rows}&draw=${draw ? 1 : 0}&sound=${state.sound ? 1 : 0}`)).json(); }
      catch (error) { setRuntime('The native engine stopped answering. Reload the page to run in this tab.', 'bad'); await sleep(1000); continue; }
      this.since = f.event_count; this.rows = f.row_count;
      nativeFrame(f, draw);
      await sleep(draw ? 40 : 250);
    }
  }
}

// one frame of an engine elsewhere (this Mac's, or a remote server's stream): events, snapshot, rows, rate
function nativeFrame(f, draw) {
  if (f.switching) return;  // the engine between two worlds
  if (draw) { for (const e of f.events || []) onEvent(e); applySnapshot(f.snapshot); }
  else showClock(f.tick);
  if (f.rows.length) { state.history.push(...f.rows); if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000); drawCharts(); }
  state.rate = f.rate; showRate();
  // the engine's brains: a thread that stopped and started again, or brains that owe an answer
  if (f.brains && f.brains.note) setRuntime(f.brains.note, f.brains.state === 'slow' ? 'warn' : 'bad');
}

// -- the page's own engine: Python in this tab ------------------------------------------------------

class Remote {
  constructor(role, index) {
    this.role = role; this.index = index; this.rid = 0; this.waiting = new Map();
    this.w = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = ({ data }) => {
      if (data.status) { if (role === 'world') $('loading-text').textContent = data.status; return; }
      const p = this.waiting.get(data.rid); if (!p) return;
      this.waiting.delete(data.rid);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
    };
    this.w.onerror = (e) => fail(`A worker failed: ${e.message || e}`);
  }
  call(command, payload) {
    const rid = ++this.rid;
    return new Promise((resolve, reject) => { this.waiting.set(rid, { resolve, reject }); this.w.postMessage({ rid, command, payload }); });
  }
}

class InTab {
  constructor() { this.name = 'in this tab'; this.world = null; this.brains = []; this.tick = 0; this.decisions = 0; this.marks = []; this.generation = 0; }
  async init() {
    const cores = navigator.hardwareConcurrency || 4;
    const count = Number(params.get('brains')) || Math.max(2, Math.min(6, cores - 2));
    this.world = new Remote('world', 0);
    this.brains = Array.from({ length: count }, (_, i) => new Remote('brain', i));
    const inits = await Promise.all([this.world.call('init', { role: 'world', pack: PACK, rays: params.get('rays') }), ...this.brains.map((b) => b.call('init', { role: 'brain', pack: PACK, kernel: params.get('kernel') }))]);
    state.kernel = inits.slice(1).every((r) => r.kernel);
  }
  place(uid, parent) {  // a newborn goes beside its parent's mind, where the parent's brain is
    let at = state.where.get(uid);
    if (at === undefined) {
      const near = parent === undefined ? undefined : state.where.get(parent);
      at = near !== undefined ? near : state.loads.indexOf(Math.min(...state.loads));
      state.where.set(uid, at); state.loads[at] += 1;
    }
    return at;
  }
  async open(payload) {
    this.generation += 1;
    const lines = params.get('instinct') === 'none' ? [] : (state.manifest.instincts || []);
    if (!payload.checkpoint) payload.instinct_files = lines.slice(0, 1).map((l) => l.file);
    const opening = await this.world.call('open', payload);
    state.where = new Map(); state.loads = this.brains.map(() => 0);
    const parts = params.get('parts') ? params.get('parts').split(',') : (opening.meta.parts || null);
    const born = payload.checkpoint ? { instincts: opening.instincts || [] } : { instinct_files: payload.instinct_files };
    await Promise.all(this.brains.map((b) => b.call('open', { width: opening.rules.width, height: opening.rules.height, seed: opening.meta.seed || 0, parts, ...born })));
    const uids = Object.keys(opening.minds || {});
    if (uids.length) {
      $('loading-text').textContent = `Waking ${uids.length} brains…`;
      const shares = this.brains.map(() => ({}));
      for (const uid of uids) shares[this.place(Number(uid))][uid] = opening.minds[uid];
      await Promise.all(shares.map((minds, i) => Object.keys(minds).length ? this.brains[i].call('load', { minds }) : null));
    }
    for (const a of opening.snapshot.animals) this.place(a.uid);
    this.tick = opening.snapshot.tick;
    return opening;
  }
  async control(c) {
    if ('speed' in c) { this.marks = []; }
    if ('poison' in c) return this.world.call('set', { poison: c.poison });
    return {};
  }
  async read(uid) { const at = state.where.get(uid); return at === undefined ? null : (await this.brains[at].call('read', { uid })).read; }
  async rays(uid) { return this.world.call('rays', { uid }); }
  async exportFile() {
    const parts = await Promise.all(this.brains.map((b) => b.call('save', {})));
    const minds = Object.assign({}, ...parts.map((p) => p.minds));
    return unbase64((await this.world.call('export', { minds, wall_seconds: wallNow() })).file);
  }
  // each brain worker: sense its animals, decide, act; never twice within one moment
  async brainLoop(i, generation) {
    let last = -1;
    while (!state.stop && generation === this.generation) {
      if (!state.opened || !state.playing || this.tick === last) { await sleep(state.playing ? 2 : 50); continue; }
      const uids = []; for (const [uid, at] of state.where) if (at === i) uids.push(uid);
      if (!uids.length) { await sleep(20); continue; }
      const { requests, tick } = await this.world.call('sense', { uids });
      last = tick;
      if (!requests.length) continue;
      for (const r of requests) {  // a newborn takes of both parents: the second's records from its worker
        const j = r.genome && r.inherit && r.share > 0 && r.parent2 >= 0 ? state.where.get(r.parent2) : undefined;
        if (j !== undefined && j !== i) r.records2 = (await this.brains[j].call('records', { uid: r.parent2, share: r.share })).records;
      }
      const answer = await this.brains[i].call('decide', { requests });
      const { replies } = answer;
      state.brainMs = (state.brainMs || 0) + (answer.worker_ms || 0); state.brainDecisions = (state.brainDecisions || 0) + replies.length;
      if (generation !== this.generation) return;
      await this.world.call('decide', { replies });
      this.decisions += replies.length;
    }
  }
  // the world: moments as the wall clock and the speed ask, never more than STALE moments
  // ahead of an animal's last decision
  async worldLoop(generation) {
    let began = performance.now(), done = 0, speed = state.speed;
    while (!state.stop && generation === this.generation) {
      if (!state.opened || !state.playing) { await sleep(50); began = performance.now(); done = 0; continue; }
      if (speed !== state.speed) { speed = state.speed; began = performance.now(); done = 0; }
      const fast = state.speed >= 1000 || state.fast;
      const due = fast ? done + 8 : Math.floor((performance.now() - began) / state.tickMs * state.speed);
      const steps = Math.min(8, due - done);
      if (steps <= 0) { await sleep(4); continue; }
      const out = await this.world.call('advance', { steps, stale: STALE, draw: !state.fast, sound: state.sound });
      if (generation !== this.generation) return;
      done += out.stepped; this.tick = out.tick;
      for (const [uid, parent] of out.born) this.place(uid, parent);
      for (const uid of out.dead) {
        const at = state.where.get(uid);
        if (at !== undefined) { state.loads[at] -= 1; state.where.delete(uid); this.brains[at].call('drop', { uids: [uid] }); }
      }
      for (const e of out.events) onEvent(e);
      if (out.snapshot) applySnapshot(out.snapshot); else if (out.stepped) showClock(out.tick);
      if (out.rows.length) {
        for (const row of out.rows) { row.engine = 'page'; row.wall = { seconds: Math.round(wallNow() * 100) / 100 }; }
        state.history.push(...out.rows); if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000); drawCharts();
      }
      const now = performance.now();
      if (!this.marks.length || now - this.marks[this.marks.length - 1][0] > 100) this.marks.push([now, out.tick, this.decisions]);
      while (this.marks.length > 30) this.marks.shift();
      if (this.marks.length > 4) {
        const [t0, m0, d0] = this.marks[0], [t1, m1, d1] = this.marks[this.marks.length - 1]; const span = (t1 - t0) / 1000;
        const alive = Math.max(1, state.snapshot ? state.snapshot.animals.length : 1);
        state.rate = { times: (m1 - m0) * state.rules.dt / span, moments_a_second: (m1 - m0) / span, decisions_each: (d1 - d0) / span / alive,
          decision_interval: (m1 - m0) * state.rules.dt / Math.max((d1 - d0) / alive, 1e-9) };
        showRate();
      }
      // nothing moved (the world waits for decisions): back off, so the brains' calls go first
      if (out.stepped === 0) { this.idle = Math.min(40, (this.idle || 2) * 2); await sleep(this.idle); }
      else { this.idle = 0; await sleep(0); }
    }
  }
  run() {
    const g = this.generation;
    this.brains.forEach((_, i) => this.brainLoop(i, g).catch((e) => fail(e.message || String(e))));
    this.worldLoop(g).catch((e) => fail(e.message || String(e)));
  }
}

// -- starting, and opening a world ------------------------------------------------------------------

async function showNews() {
  try {
    const news = await (await fetch('news.json', { cache: 'no-store' })).json();
    const latest = news.entries[0];
    $('news').textContent = `new: ${latest.what}`; $('news').title = news.entries.map((e) => `${e.date} · ${e.what}`).join('\n');
    $('news').setAttribute('data-explain', news.entries.slice(0, 6).map((e) => `${e.date}: ${e.what}`).join('\n\n'));
  } catch { $('news').hidden = true; }
}

async function start() {
  if (DEV) showNews();
  try {
    state.manifest = await (await fetch(new URL('manifest.json', PACK), { cache: 'no-store' })).json();
    if (!DEV) { await startMinimal(); return; }
    let native = null;
    const { mountCloud } = await import('./cloud.js');  // a cloud engine (opt-in, the developer's), the engine choice
    const cloud = mountCloud({ Native, state, $, say: setRuntime, base64, unbase64, applyFrame: nativeFrame, engine: () => engine });
    if (cloud.chosen) { engine = await cloud.connect(); native = await (await engine.get('/hello')).json(); }
    else if (!['tab', 'rs'].includes(params.get('engine'))) {
      try {
        const r = await fetch(NATIVE + '/hello', { cache: 'no-store', signal: AbortSignal.timeout(800) });
        if (r.ok) native = await r.json();
      } catch { /* not running: this tab runs the world */ }
    }
    $('runs-panel').hidden = false;
    if (native) { engine = engine || new Native(); state.native = native; refreshRuns(); listPresets(); }
    else {
      for (const id of ['evolve', 'run-minutes', 'run-from', 'run-seed', 'run-threads']) $(id).disabled = true;
      $('runs').innerHTML = '<p class="runs-note">The native engine is not running, so no headless run can be started, watched or loaded from here. Start it in the project folder with <code>.venv/bin/python -m wild.serve</code> and reload this page. Population files still open here with Import.</p>';
      engine = params.get('engine') !== 'tab' && state.manifest.tab ? new RustTab({ state, params, PACK, onEvent, applySnapshot, showClock, drawCharts, showRate, wallNow, fail, unbase64, status: (t) => { $('loading-text').textContent = t; } }) : new InTab(); await engine.init();
    }
    state.engine = engine.name;
    const brains = native && native.brains === 'core' ? `Rust brains, ${native.core_threads} threads` : native ? `${native.workers} brain processes` : '';
    $('engine').textContent = engine instanceof RustTab ? engine.label : engine.label ? `${engine.label} · ${brains}` : native ? `native engine connected · ${brains}${native.brains_note ? ' · Python brains (Rust not built)' : ''}` : 'native engine not running · Python in this tab';
    if (native && native.brains_note) $('engine').title = native.brains_note;
    cloud.showChoice(engine.name === 'native' ? 'native' : engine.name);
    $('engine').className = native ? 'engine on' : 'engine';
    await listCheckpoints();
    const named = params.get('checkpoint'); const carried = await cloud.takeCarry(); const kept = !carried && !named && cloud.kept(native);
    if (carried) await openWorld({ checkpoint: base64(carried) });
    else if (kept) await openWorld(kept);
    else if (named) await openWorld({ checkpoint: base64(await (await fetch(named, { cache: 'no-store' })).arrayBuffer()) });
    else if (/^worlds\/[\w.+-]+\.wild$/.test(params.get('world') || '')) {  // a gallery world by its path: read by an engine on this machine, else fetched
      const world = params.get('world');
      if (engine instanceof Native && /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(NATIVE)) await openWorld({ path: world });
      else await openWorld({ checkpoint: base64(await (await fetch(world, { cache: 'no-store' })).arrayBuffer()) });
    }
    else await openWorld({ seed: Number(params.get('seed')) || 1 + Math.floor(Math.random() * 1e6) });
    requestAnimationFrame(frame);
    speciesView = mountSpecies(state, { toast, species: (kind, c) => director.species(kind, c) });
    window.wildForgetShapes = forgetShapes;  // for the checks: looks set by hand show at once
    const { mountWorlds } = await import('./worlds.js');
    mountWorlds($('worlds-panel'), {  // the interesting worlds of the evolution runs (worlds/gallery.json)
      open: async (payload) => { await openWorld(payload); if (engine instanceof InTab) engine.run(); },
      native: () => (engine instanceof Native ? engine : null), base64, say: setRuntime,
      local: () => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(NATIVE),
    }).catch(() => {});
    if (engine instanceof Native) engine.run(); else engine.run();
  } catch (error) { fail(error.message || String(error)); }
}

// the page as a visitor sees it: this tab's engine (WebAssembly) for a world in the browser, the
// worlds of a remote server played as a stream; no native engine, no panels (minimal.js)
async function startMinimal() {
  minimal = mountMinimal({ state, $, public: PUBLIC, engine: () => engine, player: () => player, say: (t) => setRuntime(t, 'bad'), jump: (line) => director.jump(line),
    openBrowser: openBrowserWorld, watchAws, watchReplay, openArena, follow: (uid) => select(uid), leave: () => closePlayer(false), close: releaseEngine, pack: PACK, digest: () => engine.digest(), exportBytes: async () => (mic && !player ? mic.addTo(await engine.exportFile()) : engine.exportFile()) });
  const presets = state.manifest.presets || []; state.presets = new Map(presets.map((p) => [p.name, p]));
  { const reset = story.reset; story.reset = () => { reset(); minimal.storyReset(); }; }  // a new world: its Story starts again
  requestAnimationFrame(frame);
  window.wildForgetShapes = forgetShapes;
  $('loading').hidden = true;
  await minimal.begin();
}
// the visitor's tab engine lives only while a world runs in this tab: made when one opens, ended
// (its workers terminated, their memory freed, the microphone closed) when a replay, a server's
// world or nothing takes its place
async function ensureEngine() {
  if (engine instanceof RustTab && !engine.disposed) return;
  $('loading').hidden = false; $('loading-text').textContent = 'Loading the engine…';
  const e = new RustTab({ state, params, PACK, onEvent, applySnapshot, showClock, drawCharts, showRate, wallNow, fail, unbase64, status: (t) => { $('loading-text').textContent = t; } });
  await e.init(); e.run();
  if (player) closePlayer(false);
  engine = e; state.engine = e.name;
}
function releaseEngine() {
  if (mic) mic.stop();
  const held = beforePlay ? beforePlay.engine : engine;
  if (held instanceof RustTab) held.dispose();
  if (beforePlay) beforePlay.engine = null; else if (engine instanceof RustTab) { engine = null; state.opened = false; state.playing = false; $('play').textContent = 'Play'; }
}
// an arena (arena.js): the species' files put on a map with a seed, in this tab's engine
async function openArena(m) {
  if (player) closePlayer(false);
  if (minimal) await ensureEngine();
  state.playing = true; $('play').textContent = 'Pause';
  await openWorld({ arena: { map: m.map, rules: m.rules || {}, seed: m.seed, minutes: m.minutes }, species: m.species.map((s) => (s instanceof Uint8Array ? s : s.bytes)), seed: m.seed });
  await engine.control({ playing: true, speed: state.speed >= 1000 ? 0 : state.speed });
}
async function openBrowserWorld(preset, bytes, changed, slots) {
  if (minimal) minimal.leaveArena();  // a scenario's new world, or a population file, in this tab
  if (player) closePlayer(false);
  if (minimal) await ensureEngine();
  if (!bytes) state.playing = true;  // a new world plays; a file opens as the page was (paused stays paused)
  $('play').textContent = state.playing ? 'Pause' : 'Play';
  let opening = null;
  if (bytes) opening = await openWorld({ checkpoint: base64(bytes) });
  else {
    const p = state.presets.get(preset) || {};
    opening = await openWorld({ seed: 1 + Math.floor(Math.random() * 1e6), rules: { ...(p.rules || {}), ...(changed || {}) }, ...(slots ? { slots } : {}) });  // a customized scenario: its rules over the preset's; its species slots
  }
  await engine.control({ playing: state.playing, speed: state.speed >= 1000 ? 0 : state.speed });
  return opening;
}
// a world that runs elsewhere (on a remote server of one's own, or the developer's cloud through the page server)
// played from its frames; `remote` (minimal.js) gives its files' addresses and its requests' headers
async function watchAws(world, name, atLive, host, remote) {
  const get = async (path) => { const r = await fetch(remote.url(`${world}${path}`), { cache: 'no-store', headers: remote.headers }); const out = await r.json(); if (!r.ok || out.error) throw new Error(out.error || r.status); return out; };
  const source = { label: name, aws: true, file: (path) => remote.url(`${world}/${path}`, true), status: () => get(''),
    exportFile: async () => { const r = await fetch(remote.url(`${world}/export`), { cache: 'no-store', headers: remote.headers }); if (!r.ok) throw new Error((await r.json()).error || r.status); return new Uint8Array(await r.arrayBuffer()); } };
  if (host) host.textContent = '';
  await playRun(source, atLive, host);
}

// a replay (tools/make_cut.py): a cut of a world, its frames played like a video, with chapters
async function watchReplay(base, slug, manifest, host) {
  const source = { label: manifest.title, replay: true, chapters: manifest.chapters || [], ramp: !!manifest.ramp,
    file: (path) => `${base}${slug}/${path}` };
  if (host) host.textContent = '';
  await playRun(source, false, host);
}

async function openWorld(payload) {
  if (mic) mic.reset(payload.checkpoint ? unbase64(payload.checkpoint) : null);  // a file's taught words, or none
  $('loading').hidden = false; $('loading-text').textContent = 'Opening the world…';
  state.opened = false;
  if (!payload.checkpoint && !payload.path && !payload.arena) {  // a new world (a path names a gallery file the engine reads; an arena its own rules)
    const rules = {};
    for (const key of ['founders', 'cap', 'plants', 'width', 'height', 'regrow']) if (params.get(key)) rules[key] = Number(params.get(key));
    const lines = params.get('instinct') === 'none' ? [] : (state.manifest.instincts || []);
    if (lines.length && (engine instanceof InTab || engine instanceof RustTab)) rules.fixed = lines[0].fixed;  // the founders' line: its brain's shape
    if (params.get('instinct') === 'none') payload.instinct = 'none';
    payload.rules = { ...(payload.rules || {}), ...rules };  // a preset's rules, with the address's own
    const controls = Number(params.get('controls') || 0);  // frozen twins and random animals beside the learners
    if (controls) { const n = rules.founders || 12; payload.minds = Array.from({ length: n }, (_, i) => (i < n - 2 * controls ? 0 : i < n - controls ? 1 : 2)); }
  }
  state.selected = null;  // its brain's readings stop while the world changes under them
  const opening = await engine.open(payload);
  forgetShapes(); if (speciesView) speciesView.reset();  // a new world: its animals' looks and its species start again
  director.reset(); story.reset();  // and its story
  hand = mountHand($('tools'), opening.hand, { edit, hue: () => Number($('food-hue').value), pick: (name) => {
    state.tool = state.tool === name ? null : name;
    for (const o of document.querySelectorAll('#tools button')) o.setAttribute('aria-pressed', String(!!o.dataset.tool && o.dataset.tool === state.tool));
    $('world-wrap').classList.toggle('tool', !!state.tool);
  } });
  state.rate = {}; if (engine.marks) engine.marks = [];
  state.wall0 = Number(((opening.meta || {}).note || {}).wall_seconds || 0); state.wallSince = performance.now();
  state.ground = opening.ground; state.rules = opening.rules; state.genes = opening.genes;
  state.actions = opening.actions; state.meta = opening.meta;
  state.history = []; state.selected = null; state.read = null; state.rings = []; state.pops = [];
  state.tickMs = 1000 * state.rules.dt;
  layout(); buildGround();
  state.previous = null; applySnapshot(opening.snapshot); state.openingSnapshot = opening.snapshot;  // (the checks compare it)
  fillGenePick(); drawCharts();
  for (const id of ['play', 'flip', 'checkpoints', 'export', 'fast']) $(id).disabled = false;
  $('loading').hidden = true;
  state.opened = true;
  select(firstAnimal());  // one animal is always open
  return opening;
}

async function listPresetWorlds() {  // each preset of configs/ as a new world of this page
  let presets = state.manifest.presets || [];
  if (engine instanceof Native) { try { presets = (await (await engine.get('/presets')).json()).presets || presets; } catch { /* the pack's list */ } }
  state.presets = new Map();
  for (const p of presets) {
    if (!p.rules || p.name === 'default') continue;
    state.presets.set(p.name, p);
    const o = document.createElement('option'); o.value = `preset:${p.name}`; o.textContent = `A new world: ${p.name}`; o.title = p.about || ''; $('checkpoints').appendChild(o);
  }
}
async function listCheckpoints() {
  listPresetWorlds();
  try {
    const r = await fetch('checkpoints/index.json', { cache: 'no-store' });
    if (!r.ok) return;
    for (const c of (await r.json()).checkpoints || []) {
      const o = document.createElement('option'); o.value = c.file; o.textContent = c.title; $('checkpoints').appendChild(o);
    }
  } catch { /* no list: a new world only */ }
}

function showRate() {
  const r = state.rate || {}; const times = Math.max(0, r.times || 0);
  const x = (t) => (t >= 10 ? t.toFixed(0) : t >= 0.1 ? t.toFixed(1) : t >= 0.001 ? t.toPrecision(1) : '0');  // a slow world reads 0.04x
  $('achieved').textContent = `${x(times)}x`;
  const n = state.snapshot ? state.snapshot.animals.length : 0;
  const each = Math.max(0, r.decisions_each || 0); const interval = Math.max(0, r.decision_interval || 0);
  const measured = r.moments_a_second !== undefined;  // the engine has two samples of its pace since the last change
  if (!state.playing) { setRuntime(`paused · ${n} animals · Cadence ${state.manifest.cadence}`, ''); $('achieved').textContent = '–'; }
  else if (!measured) { setRuntime(`stepping ${n} animals · measuring the speed · Cadence ${state.manifest.cadence}`, ''); $('achieved').textContent = '…'; }
  else setRuntime(`stepping ${n} animals · ${x(times)}x real time · ${each >= 0.1 ? each.toFixed(1) : x(each)} decisions a second each (one every ${interval.toFixed(2)} world s) · Cadence ${state.manifest.cadence}`, 'ok');
  // a population too large for Python in this tab: say so, with the one command that helps
  const slow = engine instanceof InTab && state.playing && !state.fast && state.speed <= 1 && times > 0 && times < 0.6;
  const many = engine instanceof InTab && n > 30;
  if (slow || many) {
    $('advice').hidden = false;
    $('advice').innerHTML = `This tab steps ${n} animals at ${times.toFixed(1)}x real time${slow ? ', slower than the world\'s own clock' : ''}: Python in a browser tab runs each brain several times slower than this computer can. For the full speed, start the native engine in the project folder with <code>.venv/bin/python -m wild.serve</code> and reload this page.`;
  } else $('advice').hidden = true;
}
function showClock(tick) {
  state.tick = tick;
  const t = Math.floor(tick * state.rules.dt);
  $('clock').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function applySnapshot(snapshot) {
  state.tick = snapshot.tick;
  const now = sceneNow();
  if (state.snapshotAt) state.interval = 0.7 * (state.interval || 200) + 0.3 * Math.min(1000, now - state.snapshotAt);
  state.previous = state.snapshot; state.snapshot = snapshot; state.snapshotAt = now;
  if (state.selectFirst && state.playback && snapshot.animals && snapshot.animals.length) { state.selectFirst = false; setTimeout(() => select(firstAnimal()), 0); }
  const t = Math.floor(snapshot.seconds);
  $('clock').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const dark = (snapshot.extra || {}).darkness;
  $('daynight').hidden = !dark && !snapshot.winter;
  $('daynight').textContent = dark ? `darkness scenario · ${snapshot.light > 0.6 ? 'day' : snapshot.light < 0.2 ? 'night' : 'dusk'}${snapshot.winter ? ' · winter' : ''}` : 'winter';
  $('alive').textContent = `${snapshot.animals.length} alive`;
  updateRoar(snapshot);
  const herd = (snapshot.extra || {}).herd || []; const me0 = herd.length && snapshot.animals.find((v) => v.uid === state.selected);
  if (me0 && performance.now() - (state.lastHoof || 0) > 650) {  // the herd's hoofbeats as the open animal hears them, nearer louder
    let best = null, bd = Infinity; for (const [bx, by] of herd) { const d = Math.hypot(bx - me0.x, by - me0.y); if (d < bd) { bd = d; best = [bx, by]; } }
    if (best) { state.lastHoof = performance.now(); cue('hoof', best[0], best[1], [], 1.6); }
  }
  const cal = snapshot.calendar;  // the world's calendar: its day, and its season in a world with seasons
  $('calendar').hidden = !cal; if (cal) $('calendar').textContent = `day ${cal.day}${cal.season ? `, ${cal.season}` : ''}`;
  const me = snapshot.animals.find((a) => a.uid === state.selected);
  if (me) state.lastOpen = { uid: me.uid, x: me.x, y: me.y, family: me.family };
  else if (snapshot.animals.length && state.opened) passOn(state.selected, state.selected === null ? null : 'is gone');
  director.frame(snapshot);
  const red = snapshot.poison && snapshot.poison[1] > 0;
  $('flip').textContent = red ? 'Make the red berries wholesome' : 'Poison the red berries';
}

function onEvent(e) {
  if (mic) mic.event(e);  // a person's word: spelled as one, told as it spreads (mic.js)
  director.event(e);  // what happens, for the Director and the Story (director.js, happenings.js)
  if (minimal) minimal.event(e, (text, where = {}) => {  // the arena's lines (arena.js): what passes between species
    const line = { text, seconds: state.snapshot ? state.snapshot.seconds : 0, x: where.x, y: where.y, uid: where.uid ?? null, cast: where.cast || [] };
    story.add(line); minimal.caption(line);
  });
  { const { pcm, ...act } = e; act.at = sceneNow(); state.acts.push(act); if (state.acts.length > 600) state.acts.splice(0, 200); }  // for the animations (motion.js)
  if (e.what === 'call') {
    state.rings.push({ x: e.x, y: e.y, at: sceneNow(), notes: e.notes, loud: e.loud });
    // the page voices and spells only what the open animal says, as it says it, and what its ears
    // report hearing (the `heard` event at the word's end); the visitor's own call plays from the hand
    if (e.uid === state.selected) voice(e, listen(e));
    else if (e.uid !== -1) { state.saying.set(e.uid, e); if (state.saying.size > 200) state.saying.delete(state.saying.keys().next().value); }
  } else if (e.what === 'mate') {
    state.partners.set(e.uid, e.partner); state.partners.set(e.partner, e.uid);
  } else if (e.what === 'attack') {  // a bite on a guard goes BOING; a bite in a brawl BONK: heard as the open animal hears
    const v = state.snapshot && state.snapshot.animals.find((a) => a.uid === e.victim);
    const now = sceneNow(); const bites = state.bites || (state.bites = new Map());
    const brawl = now - Math.max(bites.get(e.uid) ?? -1e9, bites.get(e.victim) ?? -1e9) < 1600;
    bites.set(e.uid, now); bites.set(e.victim, now); if (bites.size > 600) bites.clear();
    if (v && v.action === 'guard') cue('boing', e.x, e.y, [e.uid, e.victim]);
    else if (brawl && now - (state.lastBonk || 0) > 150) { state.lastBonk = now; cue('bonk', e.x, e.y, [e.uid, e.victim]); }
  } else if (e.what === 'refused') {  // a suitor turned down: a sad trombone
    if (e.reason !== 'incompatible') cue('wahwah', e.x, e.y, [e.uid, e.partner]);
  } else if (e.what === 'read') {  // the open animal reads a post: it hears the word (the same rule as words), softly
    if (e.uid === state.selected && e.notes && e.notes.length) playCall(e.notes.map((n) => n % 4), 0.4, e.uid, e.x, e.y, false, { gain: 0.6, pan: 0 });
  } else if (e.what === 'herd' && e.arrived) {  // the herd comes: hoofbeats, heard further than a call
    toast('A herd comes through.'); cue('hoof', e.x, e.y, [], 1.6);
  } else if (e.what === 'tornado') {
    toast(e.formed ? 'A tornado forms at the edge of the world.' : 'The tornado dies down.');
  } else if (e.what === 'heard') {
    const got = (e.by || []).find(([uid]) => uid === state.selected); const said = state.saying.get(e.uid);
    if (got && said && e.uid !== state.selected) voice(said, listen(said, got[1]));
    state.saying.delete(e.uid);
  } else if (e.what === 'eat') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), poison: e.poison });
  } else if (e.what === 'death') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), death: true });
    if (e.uid === state.selected) passOn(e.uid, `died (${e.cause || 'gone'})`);
  } else if (e.what === 'birth') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), birth: true });
    const mate = state.partners.get(e.parent);  // young of a courting pair: the act's boop; one born alone: a pop
    if (performance.now() - (state.lastCue || 0) > 1500) { state.lastCue = performance.now(); cue(mate !== undefined ? 'smooch' : 'pop', e.x, e.y, [e.parent, mate]); }
  } else if (e.what === 'grab' || e.what === 'drop') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), mark: e.what === 'grab' ? '↑' : '↓', colour: '#cfd6e4' });
  } else if (e.what === 'mate') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), mark: '♥', colour: '#ff8fb1' });
  } else if (e.what === 'attack' || e.what === 'hunted') {
    state.pops.push({ x: e.x, y: e.y, at: sceneNow(), mark: '✶', colour: '#ff5a4f' });
  }
}

// -- drawing the world: isometric ------------------------------------------------------------

const view = { scale: 30, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
let groundCanvas = null;
const canvas = $('world'); const ctx = canvas.getContext('2d');
// the 3D view (render3d.js, three.js) draws instead of this canvas when WebGL starts; the canvas stays
// as the fallback and keeps the pointer. It reads the state (web/README.md) and never changes the world.
let view3d = null;
let hand = null;  // the engine's further hand tools, once a world opens
let speciesView = null;  // the species panel (species.js)
// the Director's camera and the Story's lines (director.js, story.js), in both views and every engine
const story = mountStory({ jump: (line) => director.jump(line) });
const director = mountDirector(state, { view3d: () => view3d, select: (uid) => select(uid), story: (line) => { story.add(line); if (minimal) minimal.caption(line); } });
window.wildJump = (line) => director.jump(line);  // (tools/make_cut.py frames its poster so)
window.wildDirector = director;  // for the page's own checks
const motion2d = createMotion(state);  // the events' animations, for this canvas (render3d.js has its own)
import('./render3d.js').then((m) => { view3d = m.mount({ state, wrap: $('world-wrap'), canvas, rays: (uid) => (engine ? engine.rays(uid) : Promise.resolve(null)) }); })
  .catch((e) => console.warn('The 3D view did not start:', e));

function iso(x, y) {  // ground metres to screen pixels
  return [view.ox + (x - y) * view.scale, view.oy + (x + y) * view.scale * 0.5];
}
function uniso(px, py) {
  const a = (px - view.ox) / view.scale, b = (py - view.oy) / (view.scale * 0.5);
  return [(a + b) / 2, (b - a) / 2];
}

function layout() {
  const wrap = $('world-wrap').getBoundingClientRect();
  view.dpr = window.devicePixelRatio || 1; view.w = wrap.width; view.h = wrap.height;
  canvas.width = Math.round(view.w * view.dpr); canvas.height = Math.round(view.h * view.dpr);
  cam2d.cx = null;  // the 2D zoom starts again from the new middle
  if (!state.ground) return;
  const W = state.ground.width, H = state.ground.height;
  view.scale = Math.min((view.w - 30) / (W + H), (view.h - 56) / ((W + H) * 0.5));
  view.ox = view.w / 2 + (H - W) * view.scale / 2; view.oy = (view.h - (W + H) * view.scale * 0.5) / 2 + 12;
}

function noise(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }

function buildGround() {
  const g = state.ground; if (!g) return;
  groundCanvas = document.createElement('canvas');
  groundCanvas.width = canvas.width; groundCanvas.height = canvas.height;
  const c = groundCanvas.getContext('2d'); c.scale(view.dpr, view.dpr);
  const W = Math.ceil(g.width), H = Math.ceil(g.height);
  // the slab the ground sits on
  const [ax, ay] = iso(0, H), [bx, by] = iso(W, H), [cx2, cy2] = iso(W, 0);
  c.fillStyle = '#6b5a3c'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(bx, by + 10); c.lineTo(ax, ay + 10); c.fill();
  c.fillStyle = '#57492f'; c.beginPath(); c.moveTo(bx, by); c.lineTo(cx2, cy2); c.lineTo(cx2, cy2 + 10); c.lineTo(bx, by + 10); c.fill();
  // the ground's kinds: the v2 map's (0 sand, 1 grass, 2 forest, 3 rich, 4 water, row-major cells), else the grass map
  const t = g.kind ? g : (state.snapshot && state.snapshot.ground && state.snapshot.ground.kind ? state.snapshot.ground : null);
  const kindAt = t ? (i, j) => t.kind[Math.floor(j / (t.cell || 1)) * t.cols + Math.floor(i / (t.cell || 1))] | 0 : (i, j) => (g.grass[i] && g.grass[i][j] ? 1 : 0);
  const trees = [];
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    const kind = kindAt(i, j); const n = noise(i, j);
    const [x0, y0] = iso(i, j), [x1, y1] = iso(i + 1, j), [x2, y2] = iso(i + 1, j + 1), [x3, y3] = iso(i, j + 1);
    c.fillStyle = kind === 1 ? `hsl(${104 + n * 10}, ${30 + n * 8}%, ${33 + n * 5}%)` : kind === 2 ? `hsl(${110 + n * 10}, ${28 + n * 6}%, ${18 + n * 4}%)` : kind === 3 ? `hsl(${100 + n * 10}, ${45 + n * 8}%, ${40 + n * 5}%)`
      : kind === 4 ? `hsl(${208 + n * 6}, ${50 + n * 6}%, ${38 + n * 5}%)` : `hsl(${39 + n * 4}, ${36 + n * 6}%, ${63 + n * 5}%)`;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath(); c.fill();
    if (kind === 2 && noise(i * 3, j * 5) < 0.45) trees.push([i + noise(i, j * 2), j + noise(i * 2, j)]);
  }
  // tufts of tall grass, lush on rich ground
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) if (kindAt(i, j) === 1 || kindAt(i, j) === 3) {
    for (let k = 0; k < 5; k++) {
      const [x, y] = iso(i + noise(i * 7 + k, j), j + noise(i, j * 5 + k));
      c.strokeStyle = `hsl(${100 + noise(k, i + j) * 20}, 38%, ${40 + noise(i + k, j) * 12}%)`; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.5, y - 6 - noise(k, j) * 4); c.moveTo(x, y); c.lineTo(x + 2, y - 5 - noise(i, k) * 4); c.stroke();
    }
  }
  trees.sort((p, q) => p[0] + p[1] - q[0] - q[1]);
  for (const [x, y] of trees) {  // a forest's trees: a trunk and a dark crown
    const [px, py] = iso(x, y); const k = view.scale;
    c.strokeStyle = '#5a4430'; c.lineWidth = Math.max(1.5, k * 0.12); c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - k * 0.8); c.stroke();
    c.fillStyle = `hsl(${105 + noise(x, y) * 15}, 40%, ${20 + noise(y, x) * 8}%)`; c.beginPath(); c.ellipse(px, py - k * 1.1, k * 0.55, k * 0.5, 0, 0, TAU); c.fill();
  }
}

function hsl(h, s, l, a = 1) { return `hsla(${(h * 360).toFixed(0)}, ${s}%, ${l}%, ${a})`; }

function drawRock(x, y, r) {
  const [px, py] = iso(x, y); const s = view.scale * r;
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(px + s * 0.15, py + s * 0.1, s * 1.5, s * 0.75, 0, 0, TAU); ctx.fill();
  const grad = ctx.createLinearGradient(px - s, py - s * 1.6, px + s, py);
  grad.addColorStop(0, '#b9bcc4'); grad.addColorStop(1, '#6f7380');
  ctx.fillStyle = grad; ctx.beginPath();
  ctx.moveTo(px - s * 1.38, py); ctx.quadraticCurveTo(px - s * 1.25, py - s * 1.2, px - s * 0.3, py - s * 1.45);
  ctx.quadraticCurveTo(px + s * 0.9, py - s * 1.55, px + s * 1.38, py - s * 0.1);
  ctx.quadraticCurveTo(px + s * 0.6, py + s * 0.72, px, py + s * 0.7); ctx.quadraticCurveTo(px - s * 0.9, py + s * 0.66, px - s * 1.38, py); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.beginPath();
  ctx.moveTo(px - s * 0.5, py - s * 1.2); ctx.quadraticCurveTo(px + s * 0.2, py - s * 0.9, px + s * 0.4, py - s * 0.2); ctx.stroke();
}

function drawPlant(x, y, kind, ripe) {
  const [px, py] = iso(x, y); const s = view.scale * 0.3;
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(px, py, s * 1.3, s * 0.6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = ripe ? '#3d7a3f' : '#7c7a55'; ctx.beginPath(); ctx.ellipse(px, py - s * 0.6, s * (ripe ? 1.15 : 0.6), s * (ripe ? 0.95 : 0.45), 0, 0, TAU); ctx.fill();
  if (!ripe) return;
  const hue = state.ground.plant_hues[kind];
  ctx.fillStyle = hsl(hue, 85, 60);
  for (const [dx, dy] of [[-0.5, -0.7], [0.45, -0.85], [0, -0.3], [-0.1, -1.15]]) {
    ctx.beginPath(); ctx.arc(px + dx * s, py + dy * s, Math.max(1.6, s * 0.3), 0, TAU); ctx.fill();
  }
}

function drawAnimal(a) { drawAnimalPanel(); }

function talking(uid, now) {  // the word over a talker: the latest six talkers and the open animal
  const t = state.talk.get(uid); if (!t || now - t.at > t.lasts) return null;
  if (uid === state.selected) return t;
  let newer = 0; for (const [u, v] of state.talk) if (u !== uid && now - v.at <= v.lasts && v.at > t.at) newer++;
  return newer < 6 ? t : null;
}
window.wildTalking = (uid) => talking(uid, sceneNow());  // for the 3D view and the checks

function drawBody(a, now, p = null, dead = null) {  // `p`: its pose of this frame (motion.js); `dead`: a body that dies ({tip, sink})
  if (p && p.hidden) return;  // in its egg
  const sh = a.beast ? SHAPE_DEFAULT : shapeOf(a);  // its body, from its shape genes
  const BL = 0.6 + 0.45 * sh.length, BW = 0.75 + 0.3 * sh.width;
  // an animal drawn within its body's reach in the world (radius 0.3 size: where the world pushes
  // bodies apart), its longest axis at most that, so two bodies drawn never pass through each other;
  // a beast of the herd, which nothing pushes, as large as it looks
  const reach = a.beast ? 1 / 1.5 : Math.max(1, BL, 0.82 * BW);
  const [px, py] = iso(a.x, a.y); const r = view.scale * 0.3 * a.size / reach * (p ? p.scale : 1) * (dead ? 1 - 0.5 * dead.sink : 1);
  const dip = (p ? p.pitch : 0) + motion2d.lean(a.holding);
  const live = a.mind === 0, frozen = a.mind === 1;
  const hx = Math.cos(a.heading) - Math.sin(a.heading), hy = (Math.cos(a.heading) + Math.sin(a.heading)) * 0.5;  // heading on screen
  const hn = Math.hypot(hx, hy) || 1; const ux = hx / hn, uy = hy / hn;
  const sx = p ? p.sx : 1, sy = p ? p.sy : 1;
  const legPx = sh.leg * r * 0.8, hAng = Math.atan2(uy, ux);
  if (state.drawn && !dead && !a.beast) state.drawn.push([a.uid, a.x, a.y, r / view.scale * Math.max(sx * BL, 0.82 * sy * BW), a.moved || 0]);  // a check's record: where it is drawn, how far it reaches (m)
  if (dead) ctx.globalAlpha = 1 - dead.sink;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(px, py, r * 1.05, r * 0.5, 0, 0, TAU); ctx.fill();
  const lift = r * (0.55 - 0.2 * dip) + legPx - (p ? p.sink * r * 0.6 - p.hop * view.scale : 0); const cy = py - lift;  // long legs raise it; a pit holds it low; a hop lifts it
  if (!dead) {
    if (state.selected === a.uid) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(px, py, r * 1.6, r * 0.8, 0, 0, TAU); ctx.stroke(); }
    const cl = cladeOf(a); if (cl !== null) { ctx.strokeStyle = hsl(cladeHue(cl, state.cladesNow), 80, 60, 0.5); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px, py, r * 1.9, r * 0.95, 0, 0, TAU); ctx.stroke(); }  // its species, a faint tint ring
    if (live && a.mode === 'aroused') { ctx.strokeStyle = 'rgba(242,193,78,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px, py, r * 1.3, r * 0.65, 0, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = a.energy > 0.3 ? 'rgba(255,255,255,.55)' : 'rgba(229,72,77,.9)'; ctx.lineWidth = 1.5;  // energy: an arc on the ground
    ctx.beginPath(); ctx.ellipse(px, py, r * 1.12, r * 0.56, 0, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.02, a.energy)); ctx.stroke();
    if (p && p.glow > 0) { ctx.fillStyle = `rgba(255,143,177,${0.35 * p.glow})`; ctx.beginPath(); ctx.ellipse(px, cy, r * 1.7, r * 1.4, 0, 0, TAU); ctx.fill(); }  // a glow after mating
  }
  // little feet under it, pattering as it walks
  const step = p ? p.step : -1, amp = p ? p.stepAmp : 0;
  ctx.fillStyle = '#3a3326';
  const feet = sh.legs === 2 ? [[0.05, 0.45, 0], [0.05, -0.45, 0.5]] : sh.legs === 6 ? [[0.55, 0.55, 0], [0.55, -0.55, 0.5], [0, 0.6, 0.5], [0, -0.6, 0], [-0.55, 0.55, 0], [-0.55, -0.55, 0.5]] : [[0.5, 0.55, 0], [0.5, -0.55, 0.5], [-0.5, 0.55, 0.5], [-0.5, -0.55, 0]];
  for (const [fx, fz, ph] of feet) {  // two, four or six; long legs stand it up
    const w = step >= 0 ? Math.sin((step + ph) * TAU) : 0; let up = Math.max(0, w) * r * 0.3 * amp;
    const ox = (fx * BL * Math.cos(a.heading) - fz * Math.sin(a.heading)), oy = (fx * BL * Math.sin(a.heading) + fz * Math.cos(a.heading));
    let fxp = px + (ox - oy) * r * 0.75, fyp = py - r * 0.08 + (ox + oy) * r * 0.32 - up;
    if (p && p.windmill) { const q = now / 55 + ph * TAU; fxp += Math.cos(q) * r * 0.35; fyp = cy + r * 0.35 + Math.sin(q) * r * 0.35; }  // flung: the legs windmill
    if (legPx > 1) { ctx.strokeStyle = hsl(a.hue, 30, 30); ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.beginPath(); ctx.moveTo(fxp, fyp); ctx.lineTo(fxp * 0.7 + px * 0.3, cy + r * 0.45); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(fxp, fyp, r * 0.2, r * 0.12, 0, 0, TAU); ctx.fill();
  }
  ctx.save(); ctx.translate(px, cy); ctx.rotate(Math.max(-0.6, Math.min(0.6, (p ? p.roll : 0) * 0.6)) + (dead ? (a.uid % 2 ? 1 : -1) * dead.tip * 1.4 : 0));  // a waddle, a lean, a roll
  let sat = live ? 62 : frozen ? 30 : 8; let lum = dead ? 34 : a.sick ? 38 : 56; let hue0 = a.hue;
  if (a.beast) { sat = 45; lum = dead ? 22 : 30; hue0 = 0.07; } else if (a.species === 1) { sat = Math.max(sat, 55); lum = lum - 16; hue0 = 0.99; }  // a beast's brown, a hunter's darker red
  a = { ...a, hue: hue0 };
  if (p && p.shield > 0) { ctx.fillStyle = `rgba(143,208,255,${0.22 + 0.4 * (p.shieldFlash || 0)})`; ctx.strokeStyle = 'rgba(200,235,255,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 1.55, r * 1.4, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
  if (p && p.crest > 0) {  // a raised fan
    for (let k = -2; k <= 2; k++) { ctx.strokeStyle = hsl((a.hue + 0.15 + k * 0.05 + 1) % 1, 90, 60); ctx.lineWidth = Math.max(2, r * 0.16); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, -r * 0.6); ctx.lineTo(Math.sin(k * 0.35) * r * 1.0 * p.crest, -r * 0.6 - Math.cos(k * 0.35) * r * 1.0 * p.crest); ctx.stroke(); }
    ctx.lineCap = 'butt';
  }
  if (p && p.spikes > 0) { ctx.fillStyle = '#efe6cf'; for (let k = -1.5; k <= 1.5; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.35 - r * 0.12, -r * 0.7); ctx.lineTo(k * r * 0.35, -r * 0.7 - r * 0.45 * p.spikes); ctx.lineTo(k * r * 0.35 + r * 0.12, -r * 0.7); ctx.fill(); } }  // plates up
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
  grad.addColorStop(0, hsl(a.hue, sat, lum + 16)); grad.addColorStop(1, hsl(a.hue, sat, lum - 10));
  ctx.fillStyle = grad; ctx.beginPath(); ctx.ellipse(0, 0, r * sx * BL, r * 0.82 * sy * BW, hAng, 0, TAU); ctx.fill();
  if (sh.hue2 !== null && sh.pattern > 0 && r > 5) {  // spots or stripes of its second colour
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, r * sx * BL, r * 0.82 * sy * BW, hAng, 0, TAU); ctx.clip(); ctx.fillStyle = hsl(sh.hue2, 65, 45); ctx.strokeStyle = hsl(sh.hue2, 65, 45);
    if (sh.pattern === 1) for (const [a1, b1] of [[0.3, -0.3], [-0.2, -0.5], [-0.5, 0.1], [0.1, 0.25], [0.55, 0.2]]) { ctx.beginPath(); ctx.arc((a1 * ux - b1 * uy * 0.5) * r * BL, (a1 * uy + b1) * r * BW * 0.8, r * 0.16, 0, TAU); ctx.fill(); }
    else { ctx.lineWidth = r * 0.16; for (const f of [-0.5, 0, 0.5]) { const cx2 = ux * f * r * BL, cy2 = uy * f * r * BL; ctx.beginPath(); ctx.moveTo(cx2 - uy * r * 1.2, cy2 + ux * r * 1.2); ctx.lineTo(cx2 + uy * r * 1.2, cy2 - ux * r * 1.2); ctx.stroke(); } }
    ctx.restore();
  }
  const headX = ux * r * 0.55 * BL, headY = uy * r * 0.35 - r * 0.55 * BW;
  if (sh.crest > 0.05) { ctx.fillStyle = sh.hue2 !== null ? hsl(sh.hue2, 65, 45) : hsl(a.hue, sat, lum - 14); ctx.beginPath(); ctx.moveTo(-ux * r * 0.6 * BL, -r * 0.6 * BW); ctx.lineTo(-ux * r * 0.1 * BL, -r * (0.7 * BW + 0.75 * sh.crest)); ctx.lineTo(ux * r * 0.35 * BL, -r * 0.65 * BW); ctx.fill(); }  // a fin along its back
  if (sh.spikes > 0.05) { ctx.fillStyle = '#efe6cf'; const n2 = 2 + Math.round(sh.spikes * 5); for (let k = 0; k < n2; k++) { const f = 0.35 - 1.05 * k / Math.max(1, n2 - 1); const bx2 = ux * f * r * BL, by2 = uy * f * r * 0.4 - r * 0.72 * BW; ctx.beginPath(); ctx.moveTo(bx2 - r * 0.08, by2 + r * 0.05); ctx.lineTo(bx2, by2 - r * 0.35 * (0.5 + sh.spikes)); ctx.lineTo(bx2 + r * 0.08, by2 + r * 0.05); ctx.fill(); } }  // spikes along its back
  const droop = p && p.ears < 0 ? -p.ears : 0, perk = p && p.ears > 0 ? p.ears : 0;  // ears down when hurt, up at a call
  if (sh.ear > 0) for (const side of [-1, 1]) {  // ears: round, long or pointed
    const ex0 = headX + side * r * (0.28 + 0.1 * droop), ey0 = headY + r * (0.05 + 0.15 * droop - 0.08 * perk); const k = 0.6 + 0.8 * sh.earSize; ctx.fillStyle = hsl(a.hue, sat, lum - 14);
    ctx.beginPath();
    if (sh.ear === 1) ctx.arc(ex0, ey0, r * 0.2 * k, 0, TAU);
    else if (sh.ear === 2) ctx.ellipse(ex0 + side * r * (0.12 + 0.2 * droop), ey0 - r * 0.3 * k * (1 - 0.8 * droop), r * 0.1, r * 0.38 * k, side * (0.4 + 1.3 * droop - 0.25 * perk), 0, TAU);
    else { const tipX = ex0 + side * r * (0.12 + 0.35 * droop), tipY = ey0 - r * 0.45 * k * (1 - 0.9 * droop); ctx.moveTo(ex0 - r * 0.12, ey0 + r * 0.05); ctx.lineTo(tipX, tipY); ctx.lineTo(ex0 + r * 0.12, ey0 + r * 0.05); }
    ctx.fill();
  }
  if (sh.horn > 0.05) { ctx.strokeStyle = '#efe6cf'; ctx.lineWidth = Math.max(1.5, r * 0.12 * (0.6 + 0.6 * sh.horn)); ctx.lineCap = 'round'; for (const side of [-1, 1]) { const hl = r * (0.4 + 0.9 * sh.horn), c3 = sh.curl; ctx.beginPath(); ctx.moveTo(headX + side * r * 0.2, headY); ctx.bezierCurveTo(headX + side * r * 0.35, headY - hl * 0.8, headX + side * (r * 0.3 + hl * (0.6 + c3)), headY - hl * (1 - 0.6 * c3), headX + side * (r * 0.15 + hl * 0.5 * c3), headY - hl * (0.5 + 0.2 * (1 - c3))); ctx.stroke(); } ctx.lineCap = 'butt'; }  // horns, curling
  if (p && p.flash > 0) {
    const f = p.flash; ctx.fillStyle = p.flashKind === 'hurt' ? `rgba(255,59,48,${0.7 * f})` : p.flashKind === 'display' ? `rgba(255,215,106,${0.7 * f})` : p.flashKind === 'sick' ? `rgba(127,224,90,${0.6 * f})` : `rgba(255,255,255,${0.75 * f})`;
    ctx.beginPath(); ctx.ellipse(0, 0, r * sx, r * 0.82 * sy, 0, 0, TAU); ctx.fill();
  }
  if (frozen && !dead) { ctx.strokeStyle = '#cfe4ff'; ctx.setLineDash([3, 2]); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(0, 0, r * sx, r * 0.82 * sy, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
  // a tail that wags, behind
  ctx.strokeStyle = hsl(a.hue, sat, lum - 14); ctx.lineWidth = Math.max(1.5, r * 0.18); ctx.lineCap = 'round';
  const wag = p ? p.wag * 0.8 : 0; const tlen = (sh.tail === 1 ? 1.4 : sh.tail === 0 ? 0.35 : 0.6) * (0.6 + 0.8 * sh.tailSize);
  const tbx = -ux * r * 0.85 * BL, tby = -uy * r * 0.6, ttx = tbx - ux * r * tlen + Math.sin(wag) * r * 0.3, tty = tby - uy * r * tlen * 0.6 - r * 0.15 - (sh.tail === 1 ? r * 0.25 : 0);
  ctx.beginPath(); ctx.moveTo(tbx, tby); ctx.lineTo(ttx, tty); ctx.stroke(); ctx.lineCap = 'butt';
  if (sh.tail === 2) { ctx.fillStyle = sh.hue2 !== null ? hsl(sh.hue2, 65, 60) : hsl(a.hue, sat, lum + 14); ctx.beginPath(); ctx.arc(ttx, tty, r * 0.3 * (0.6 + 0.8 * sh.tailSize), 0, TAU); ctx.fill(); }  // fluffy
  if (sh.tail === 3) { ctx.fillStyle = '#efe6cf'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(ttx - r * 0.06, tty); ctx.lineTo(ttx + k * r * 0.25, tty - r * 0.28); ctx.lineTo(ttx + r * 0.06, tty); ctx.fill(); } }  // spiked
  if (p && p.kick >= 0) { const sw = Math.sin(Math.PI * p.kick); ctx.strokeStyle = hsl(a.hue, 30, 32); ctx.lineWidth = Math.max(2.5, r * 0.26); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-ux * r * 0.3, r * 0.5); ctx.lineTo(-ux * r * (0.3 + 1.3 * sw), r * (0.95 - 0.6 * sw)); ctx.stroke(); ctx.lineCap = 'butt'; }  // a back leg flicks
  // a snout where it heads, its jaw, its cheeks; its eyes where its genes put them
  const snx = ux * r * 0.85 * BL, sny = uy * r * 0.7 + r * 0.45 * dip;
  ctx.fillStyle = hsl(a.hue, sat, lum - 14); ctx.beginPath(); ctx.arc(snx, sny, r * 0.26, 0, TAU); ctx.fill();
  if (a.species === 1) {  // a hunter: a sharper snout and two fangs
    ctx.beginPath(); ctx.moveTo(snx - uy * r * 0.2, sny + ux * r * 0.1); ctx.lineTo(snx + ux * r * 0.5, sny + uy * r * 0.35); ctx.lineTo(snx + uy * r * 0.2, sny - ux * r * 0.1); ctx.fill();
    ctx.fillStyle = '#fff'; for (const side of [-1, 1]) { const fx = snx + ux * r * 0.18 - uy * side * r * 0.1, fy = sny + r * 0.12; ctx.beginPath(); ctx.moveTo(fx - r * 0.05, fy); ctx.lineTo(fx + r * 0.05, fy); ctx.lineTo(fx, fy + r * 0.2); ctx.fill(); }
  }
  if (a.beast) { ctx.strokeStyle = '#efe6cf'; ctx.lineWidth = Math.max(2, r * 0.1); ctx.lineCap = 'round'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(side * r * 0.35, -r * 0.6); ctx.quadraticCurveTo(side * r * 0.75, -r * 1.0, side * r * 0.55, -r * 1.2); ctx.stroke(); } ctx.lineCap = 'butt'; }  // horns
  if (p && p.mouth > 0.05) { ctx.fillStyle = '#3a0f14'; ctx.beginPath(); ctx.ellipse(snx + ux * r * 0.12, sny + r * 0.05, r * 0.14, r * 0.2 * p.mouth, 0, 0, TAU); ctx.fill(); }
  if (p && p.cheeks > 0.05) { ctx.fillStyle = hsl(a.hue, sat, lum + 10); for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(snx - uy * side * r * 0.3, sny + ux * side * r * 0.15, r * 0.2 * p.cheeks, 0, TAU); ctx.fill(); } }
  for (const [face] of a.eyes) {
    const ang = a.heading + face; const ex = Math.cos(ang) - Math.sin(ang), ey = (Math.cos(ang) + Math.sin(ang)) * 0.5; const en = Math.hypot(ex, ey) || 1;
    let qx = (ex / en) * r * 0.62 * BL, qy = (ey / en) * r * 0.5 - r * 0.2; const er = Math.max(1.4, r * 0.2);
    if (sh.stalks > 0.05) { const st = sh.stalks * r * 1.1; ctx.strokeStyle = hsl(a.hue, sat, lum - 14); ctx.lineWidth = Math.max(1, r * 0.08); ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(qx, qy - st); ctx.stroke(); qy -= st; }  // eyes on stalks
    if (dead) { ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.beginPath(); ctx.moveTo(qx - er, qy - er); ctx.lineTo(qx + er, qy + er); ctx.moveTo(qx + er, qy - er); ctx.lineTo(qx - er, qy + er); ctx.stroke(); continue; }  // X eyes
    const ek = p ? p.eyes : 'open';
    if (ek === 'closed') { ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.beginPath(); ctx.arc(qx, qy, er * 0.8, 0.2, Math.PI - 0.2); ctx.stroke(); continue; }  // shut
    // googly: big whites, a pupil that wobbles with the body; wide with alarm, narrowed under a frown,
    // half shut when smug, circling when dizzy
    const ew = (ek === 'wide' || ek === 'dizzy' ? 1.3 : 1.12) * er, eh = ek === 'narrow' ? 0.45 : ek === 'half' ? 0.6 : 1;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(qx, qy, ew, ew * eh, 0, 0, TAU); ctx.fill();
    let jx = 0, jy = 0; if (ek === 'dizzy') { jx = Math.cos(now / 90) * ew * 0.4; jy = Math.sin(now / 90) * ew * 0.4 * eh; } else if (p && p.jiggle > 0.02) { jx = Math.sin(now / 70 + a.uid) * ew * 0.3 * p.jiggle; jy = Math.cos(now / 85 + a.uid) * ew * 0.3 * p.jiggle * eh; }
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(qx + (ex / en) * r * 0.07 + jx, qy + (ey / en) * r * 0.05 * eh + jy, Math.max(0.7, r * (ek === 'wide' ? 0.06 : 0.09)), 0, TAU); ctx.fill();
    if (ek === 'half') { ctx.fillStyle = hsl(a.hue, sat, lum - 6); ctx.beginPath(); ctx.ellipse(qx, qy - ew * eh * 0.35, ew * 1.05, ew * eh * 0.6, 0, Math.PI, TAU); ctx.fill(); }  // a heavy lid
    if (ek === 'narrow') { const side = qx > 0 ? 1 : -1; ctx.strokeStyle = '#111'; ctx.lineWidth = Math.max(1.2, r * 0.08); ctx.beginPath(); ctx.moveTo(qx - ew * 1.1, qy - ew * (0.75 + 0.35 * side)); ctx.lineTo(qx + ew * 1.1, qy - ew * (0.75 - 0.35 * side)); ctx.stroke(); }  // a frown
  }
  if (p && p.blush > 0.02) { ctx.fillStyle = `rgba(255,120,160,${0.35 + 0.5 * p.blush})`; for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(snx - ux * r * 0.25 + side * r * 0.42, sny - r * 0.12, r * 0.16, r * 0.09, 0, 0, TAU); ctx.fill(); } }  // a blush
  ctx.restore();
  if (dead) { ctx.globalAlpha = 1; return; }
  if (a.holding >= 0) {
    const bob = step >= 0 ? Math.sin(step * TAU * 2) * r * 0.08 : 0;
    let hx = px + ux * r * 1.05, hy = cy + uy * r * 0.8 + r * 0.45 * dip + bob;
    if (p && p.lift >= 0 && p.liftFrom) { const [gx, gy] = iso(p.liftFrom[0], p.liftFrom[1]); const t = p.lift * p.lift * (3 - 2 * p.lift); hx = gx + (hx - gx) * t; hy = gy + (hy - gy) * t - r * 1.2 * Math.sin(Math.PI * t); }  // up into the mouth in an arc
    ctx.fillStyle = a.holding === 0 ? '#5aa0ff' : a.holding === 1 ? '#8b3a2f' : a.holding === 4 ? '#8a5a2b' : '#a9acb4';
    ctx.beginPath(); ctx.arc(hx, hy, Math.max(2, r * (a.holding === 2 ? 0.32 : 0.22)), 0, TAU); ctx.fill();
  }
  const said = talking(a.uid, now);
  if (said) {  // a speech bubble with the word spelled out, over the talker
    const age = (now - said.at) / said.lasts; ctx.globalAlpha = age > 0.75 ? (1 - age) / 0.25 : 1;
    ctx.font = `600 ${Math.max(11, Math.min(15, view.scale * 0.45))}px system-ui`; ctx.textAlign = 'center';
    const w = ctx.measureText(said.spelled).width + 14, h = 20, bx = px, by = cy - r * 1.8 - 14;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = 'rgba(10,14,22,.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(bx - w / 2, by - h / 2, w, h, 9); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx - 5, by + h / 2 - 1); ctx.lineTo(bx - 9, by + h / 2 + 7); ctx.lineTo(bx + 2, by + h / 2 - 1); ctx.fill();
    ctx.fillStyle = '#1b2333'; ctx.textBaseline = 'middle'; ctx.fillText(said.spelled, bx, by + 1); ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1; state.bubbles.push(said.spelled); if (state.bubbles.length > 50) state.bubbles.shift();
  } else if (a.calling >= 0 && state.talk.has(a.uid) && now - state.talk.get(a.uid).at < state.talk.get(a.uid).lasts) {  // a speaking glyph over a talker it hears
    const gx = px, gy = cy - r * 1.9; const s2 = Math.max(7, r * 0.75);
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.ellipse(gx, gy, s2 * 1.25, s2 * 0.85, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(gx - s2 * 0.4, gy + s2 * 0.6); ctx.lineTo(gx - s2 * 0.9, gy + s2 * 1.3); ctx.lineTo(gx + s2 * 0.1, gy + s2 * 0.7); ctx.fill();
    ctx.strokeStyle = hsl(0.11 + 0.12 * a.calling, 90, 45); ctx.lineWidth = Math.max(1.2, s2 * 0.18); ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const h = s2 * (0.3 + 0.35 * ((k + a.calling) % 3) / 2); ctx.beginPath(); ctx.moveTo(gx + (k - 1) * s2 * 0.55, gy - h); ctx.lineTo(gx + (k - 1) * s2 * 0.55, gy + h); ctx.stroke(); }
    ctx.lineCap = 'butt';
  }
}

function drawSign(sg) {  // a pale wooden post with the word on a little board
  const f = sg.fx || {}; const k = (f.scale ?? 1) * (1 - (f.fade || 0) * 0.7); if (k <= 0.02) return;
  const [px, py0] = iso(sg.x, sg.y); const py = py0 - (f.z || 0) * view.scale + (f.sink || 0) * view.scale * 0.4; const h = view.scale * 0.62 * k;
  ctx.save(); ctx.globalAlpha = 1 - (f.fade || 0) * 0.8; ctx.translate(px, py); ctx.rotate((f.topple || 0) * 0.9 + (f.spin || 0));
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(0, 0, view.scale * 0.12, view.scale * 0.06, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#a8916a'; ctx.lineWidth = Math.max(1.5, view.scale * 0.06); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h); ctx.stroke();
  const bw = view.scale * 0.5 * k, bh = view.scale * 0.24 * k;
  ctx.fillStyle = f.glow > 0.05 ? `rgba(255,233,163,${0.7 + 0.3 * f.glow})` : '#e8d7ae'; ctx.strokeStyle = f.glow > 0.05 ? '#f2c14e' : '#8d7650'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(-bw / 2, -h - bh / 2, bw, bh, 2); ctx.fill(); ctx.stroke();
  if (sg.spelled && view.scale >= 16) { ctx.fillStyle = '#3a2a12'; ctx.font = `700 ${Math.max(7, Math.round(bh * 0.7))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(sg.spelled, 0, -h + 1, bw - 2); ctx.textBaseline = 'alphabetic'; }
  ctx.restore();
}

function draw2dEffects(mo, animals, now) {  // bits, eggs, icons, numbers, health bars and badges, flat
  const k = view.scale; const art = iconAtlas();
  for (const b of mo.bits) { const [px, py] = iso(b.x, b.y); ctx.fillStyle = b.colour; ctx.beginPath(); ctx.arc(px, py - b.z * k, Math.max(1, b.r * k * 1.3), 0, TAU); ctx.fill(); }
  for (const e of mo.eggs) {  // an egg wobbles, then cracks in two
    const [px, py] = iso(e.x, e.y); const r = Math.max(5, e.r * k * 1.5);
    ctx.fillStyle = '#f3ead2'; ctx.strokeStyle = 'rgba(60,50,30,.6)'; ctx.lineWidth = 1;
    if (e.crack <= 0) { ctx.save(); ctx.translate(px, py - r); ctx.rotate(e.wobble); ctx.beginPath(); ctx.ellipse(0, 0, r * 0.75, r, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore(); }
    else { ctx.beginPath(); ctx.ellipse(px, py - r * 0.4, r * 0.75, r * 0.45, 0, 0, Math.PI); ctx.fill(); ctx.stroke(); ctx.save(); ctx.translate(px + e.crack * r * 0.6, py - r * (1.2 + e.crack)); ctx.rotate(e.crack * 1.2); ctx.beginPath(); ctx.ellipse(0, 0, r * 0.75, r * 0.45, 0, Math.PI, TAU); ctx.fill(); ctx.stroke(); ctx.restore(); }
  }
  const icon = (cell, x, y, z, size, alpha, rot, colour) => {
    const [px, py] = iso(x, y); const s2 = Math.max(12, size * k * 1.3);
    ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha)); ctx.translate(px, py - z * k); ctx.rotate(rot || 0);
    if (colour) { ctx.fillStyle = colour; ctx.fillRect(-s2 * 0.35, -s2 * 0.2, s2 * 0.7, s2 * 0.4); }  // a confetti piece in its colour
    else ctx.drawImage(art, (cell % 8) * 64, Math.floor(cell / 8) * 64, 64, 64, -s2 / 2, -s2 / 2, s2, s2);
    ctx.restore();
  };
  for (const i of mo.icons) icon(i.cell, i.x, i.y, i.z, i.size, i.alpha, i.rot, i.colour);
  for (const t of mo.texts) if (t.style === 'comic') {  // BONK, BOING, smooch: bold letters on a jagged burst
    const [px, py] = iso(t.x, t.y); const y0 = py - t.z * k; const s2 = Math.max(0.8, t.size * k / 9); ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha));
    ctx.save(); ctx.translate(px, y0); ctx.scale(s2, s2);
    ctx.beginPath(); for (let i = 0; i < 22; i++) { const a2 = (i / 22) * TAU; const rr = i % 2 ? 0.78 : 1; ctx.lineTo(Math.cos(a2) * 46 * rr, Math.sin(a2) * 20 * rr); } ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(8,10,16,.75)'; ctx.stroke();
    ctx.font = '900 17px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(8,10,16,.9)'; ctx.strokeText(t.text, 0, 1); ctx.fillStyle = t.colour; ctx.fillText(t.text, 0, 1);
    ctx.restore(); ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
  for (const t of mo.texts) if (t.style !== 'comic') { const [px, py] = iso(t.x, t.y); ctx.globalAlpha = t.alpha; ctx.font = '900 14px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,10,16,.85)'; ctx.strokeText(t.text, px, py - t.z * k); ctx.fillStyle = t.colour; ctx.fillText(t.text, px, py - t.z * k); ctx.globalAlpha = 1; }
  for (const b of mo.bars) { const [px, py] = iso(b.x, b.y); const y0 = py - b.z * k; ctx.globalAlpha = b.alpha; ctx.fillStyle = 'rgba(8,10,16,.85)'; ctx.fillRect(px - 15, y0 - 3, 30, 6); ctx.fillStyle = b.value > 0.5 ? '#5fd35a' : b.value > 0.2 ? '#f2c14e' : '#ff4b3e'; ctx.fillRect(px - 14, y0 - 2, 28 * Math.max(0, Math.min(1, b.value)), 4); ctx.globalAlpha = 1; }
  for (const rd of mo.readings) {  // a reading bubble over the reader: dotted, the word in italics
    const [px, py] = iso(rd.x, rd.y); const by = py - rd.r * 1.5 * k * 2.2 - 16; ctx.globalAlpha = rd.t > 0.8 ? (1 - rd.t) / 0.2 : 1;
    ctx.font = 'italic 600 13px system-ui'; const w = ctx.measureText(rd.spelled).width + 16;
    ctx.fillStyle = 'rgba(255,248,225,.96)'; ctx.strokeStyle = 'rgba(141,118,80,.9)'; ctx.setLineDash([3, 2]); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(px - w / 2, by - 10, w, 20, 9); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(px - 6, by + 15, 3, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a2a12'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(rd.spelled, px, by + 1); ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
  if (state.badges ?? animals.length <= 150) for (const a of animals) {  // what each animal does, over its head (the key I)
    const p = mo.pose(a.uid); if (!p || p.badge < 0) continue; const r = 0.3 * a.size * 1.5;
    icon(p.badge, a.x, a.y, r * 2.1 + 0.4 + (p.hop || 0), 0.4, 0.95, 0, null);
  }
}

const BEAST_POSE = { dx: 0, dy: 0, face: null, pitch: 0, roll: 0, scale: 1, sx: 1, sy: 1, flash: 0, flashKind: '', glow: 0, kick: -1, lift: -1, liftFrom: null, hop: 0, sink: 0, fly: null, step: -1, stepAmp: 1, mouth: 0, cheeks: 0, eyes: 'open', crest: 0, spikes: 0, hidden: false, wag: 0, shield: 0, shieldFlash: 0, badge: -1 };
function beast2d(x, y, h) {  // a beast of the herd, as the 2D body draws it
  const hr = ((state.snapshot && state.snapshot.extra) || {}).herd_radius || 0.8;
  return { uid: -100, beast: true, x, y, heading: h, size: hr / 0.3, hue: 0.07, mind: 2, energy: 1, holding: -1, eyes: [[0.5, 1, 8], [-0.5, 1, 8]] };
}

function drawGhost(g) {  // a passing thing of an event (motion.js), drawn flat
  const [px, py] = iso(g.x, g.y); const k = view.scale; const up = (g.z || 0) * k;
  if (g.type === 'food') {
    ctx.globalAlpha = Math.max(0, g.size);
    if (g.kind === 'meat') { ctx.fillStyle = '#8b3a2f'; ctx.beginPath(); ctx.ellipse(px, py - 2 - up, k * 0.16 * g.size + 0.5, k * 0.09 * g.size + 0.5, 0, 0, TAU); ctx.fill(); }
    else { ctx.fillStyle = hsl(g.hue, 85, 60); ctx.beginPath(); ctx.arc(px, py - 2 - up, Math.max(0.5, k * 0.12 * g.size), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  } else if (g.type === 'item') {
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(px, py, k * 0.12, k * 0.06, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(0, -up); drawItem(g.kind, g.x, g.y, g.hue >= 0 ? g.hue : 0.62); ctx.restore();
  } else if (g.type === 'body') {  // X eyes, a roll onto its back, sinking into its carcass
    drawBody({ ...g.a, x: g.x, y: g.y, heading: g.h }, sceneNow(), null, { tip: g.tip, sink: g.sink });
  } else if (g.type === 'beast') {  // a felled beast topples
    drawBody(beast2d(g.x, g.y, g.h), sceneNow(), null, { tip: g.tip, sink: g.sink });
  } else if (g.type === 'shadow') {  // a falling stone's shadow
    ctx.fillStyle = `rgba(0,0,0,${0.2 + 0.35 * Math.min(1, g.t / 0.7)})`; ctx.beginPath(); ctx.ellipse(px, py, g.r * k * 1.41, g.r * k * 0.71, 0, 0, TAU); ctx.fill();
  } else if (g.type === 'heart') {
    ctx.globalAlpha = 1 - g.t; ctx.fillStyle = '#ff8fb1'; ctx.font = `${Math.max(9, k * 0.45)}px system-ui`; ctx.textAlign = 'center'; ctx.fillText('♥', px, py - up); ctx.globalAlpha = 1;
  } else if (g.type === 'pulse') {
    ctx.strokeStyle = `rgba(255,143,177,${0.75 * (1 - g.t)})`; ctx.lineWidth = 2; const rr = k * (0.25 + 0.45 * g.t);
    ctx.beginPath(); ctx.ellipse(px, py, rr * 1.41, rr * 0.71, 0, 0, TAU); ctx.stroke();
  } else if (g.type === 'spark') {
    if (g.ring) { const rr = k * (0.15 + 0.8 * g.t); ctx.strokeStyle = `rgba(255,215,106,${0.9 * (1 - g.t)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px, py, rr * 1.41, rr * 0.71, 0, 0, TAU); ctx.stroke(); }
    else { ctx.globalAlpha = 1 - g.t; ctx.fillStyle = g.colour; ctx.font = `bold ${Math.round(12 + 10 * g.t)}px system-ui`; ctx.textAlign = 'center'; ctx.fillText(g.glyph || '✶', px, py - k * 0.5); ctx.globalAlpha = 1; }
  }
}

function drawItem(kind, x, y, hue) {  // a berry, a chunk of meat, a small stone, a medium stone
  const [px, py] = iso(x, y); const k = view.scale;
  if (kind === 0) { ctx.fillStyle = hsl(hue, 85, 60); ctx.beginPath(); ctx.arc(px, py - 2, Math.max(2, k * 0.1), 0, TAU); ctx.fill(); }
  else if (kind === 1) { ctx.fillStyle = '#8b3a2f'; ctx.beginPath(); ctx.ellipse(px, py - 2, k * 0.14, k * 0.08, 0, 0, TAU); ctx.fill(); }
  else if (kind === 4) { ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(px, py - 2, Math.max(2, k * 0.11), Math.max(1.6, k * 0.09), 0, 0, TAU); ctx.fill(); }  // a nut
  else {
    const r = k * (kind === 2 ? 0.2 : 0.45);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(px, py, r * 1.3, r * 0.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = kind === 2 ? '#a9acb4' : '#8f939c'; ctx.beginPath(); ctx.ellipse(px, py - r * 0.4, r * 1.1, r * 0.75, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.ellipse(px - r * 0.3, py - r * 0.7, r * 0.4, r * 0.2, 0, 0, TAU); ctx.fill();
  }
}

// The 2D view's zoom: the Director's shot (its animal, or the middle of a group, the tornado, the
// herd), k times larger at the middle of the canvas; the whole ground (k = 1) between shots. The
// canvas is drawn as before and scaled; clicks are mapped back (unzoom).
const cam2d = { k: 1, cx: null, cy: null, at: 0, z: { k: 1, tx: 0, ty: 0 } };
function zoom2d(now, animals, snap) {
  const dt = Math.min(0.1, (now - (cam2d.at || now)) / 1000); cam2d.at = now;
  const mid = [view.w / 2, view.h / 2]; let goal = { k: 1, x: mid[0], y: mid[1] };
  const sh = director.shot;
  if (state.zoom2d) { const [px, py] = iso(state.zoom2d.x, state.zoom2d.y); goal = { k: state.zoom2d.k, x: px, y: py }; Object.assign(cam2d, { k: goal.k, cx: px, cy: py }); }  // a check's shot, at once
  else if (sh) {
    const find = (uid) => animals.find((a) => a.uid === uid) || null;
    let p = null, k = 1;
    if (sh.mode === 'follow') { const a = find(sh.free ? state.selected : sh.uid) || find(sh.uid); if (a) { p = [a.x, a.y]; k = 2.6; } }
    if (!p && (sh.mode !== 'follow' || sh.x !== undefined)) { p = sh.center ? sh.center(find, snap) : [sh.x, sh.y]; k = Math.max(1.2, Math.min(2.6, Math.min(view.w, view.h) / (2.4 * (sh.radius || 6) * view.scale * 1.41))); }
    if (p) { const [px, py] = iso(p[0], p[1]); goal = { k, x: px, y: py }; }
  }
  if (cam2d.cx === null) { cam2d.cx = goal.x; cam2d.cy = goal.y; }
  const e = 1 - Math.exp(-dt * 2.4);
  cam2d.k += (goal.k - cam2d.k) * e; cam2d.cx += (goal.x - cam2d.cx) * e; cam2d.cy += (goal.y - cam2d.cy) * e;
  if (!sh && Math.abs(cam2d.k - 1) < 0.003 && Math.hypot(cam2d.cx - mid[0], cam2d.cy - mid[1]) < 0.5) { cam2d.k = 1; cam2d.cx = mid[0]; cam2d.cy = mid[1]; }
  cam2d.z = { k: cam2d.k, tx: mid[0] - cam2d.k * cam2d.cx, ty: mid[1] - cam2d.k * cam2d.cy };
  return cam2d.z;
}
function zoomed(px, py) { const z = cam2d.z; return [px * z.k + z.tx, py * z.k + z.ty]; }  // an unzoomed canvas point on the screen
function unzoom(px, py) { const z = cam2d.z; return [(px - z.tx) / z.k, (py - z.ty) / z.k]; }

function lerpAnimals(now) {
  const snap = state.snapshot; if (!snap || state.hideBodies) return [];  // hideBodies: a check's picture of the world without them
  const prev = state.previous; if (!prev) return snap.animals;
  const t = Math.min(1, (now - state.snapshotAt) / Math.max(state.interval || 200, 16));
  if (state.fast) return snap.animals;
  const old = new Map(prev.animals.map((a) => [a.uid, a]));
  return snap.animals.map((a) => {
    const b = old.get(a.uid); if (!b) return a;
    let dh = a.heading - b.heading; dh = ((dh + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return { ...a, x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t, heading: b.heading + dh * t };
  });
}

function frame(now) {
  if (state.stop && state.error) return;
  requestAnimationFrame(frame);
  now = sceneNow();  // the frame's time is the scene's: held while the world is paused
  if (state.measure) state.drawn = [];  // a check's record of the bodies this frame draws
  if (view3d && view3d.on) { view3d.draw(now); return; }
  const snap = state.snapshot; if (!snap || !groundCanvas) return;
  const g = state.ground; const animals = lerpAnimals(now);
  const z0 = zoom2d(now, animals, snap);  // the Director's shot, or the whole ground
  const quake = feastShake(snap, now); const z = { ...z0, tx: z0.tx + quake[0], ty: z0.ty + quake[1] };  // the ground shakes as raiders come
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(z.k, 0, 0, z.k, z.tx * view.dpr, z.ty * view.dpr); ctx.drawImage(groundCanvas, 0, 0);
  ctx.setTransform(view.dpr * z.k, 0, 0, view.dpr * z.k, z.tx * view.dpr, z.ty * view.dpr);
  const items = [];
  const big = view.scale * 0.45 * z.k;  // a body's radius in pixels for each unit of its size: the small gags only where it shows
  const mo = motion2d.frame(now, 0, animals.map((a) => ({ a, x: a.x, y: a.y, h: a.heading })), (x, y, r) => r / 0.3 * big >= 5);  // the events' animations
  const extra0 = snap.extra || {}; state.cladesNow = cladesOf(snap);
  (snap.rocks || g.rocks).forEach(([x, y, r]) => items.push({ d: x + y + r * 0.3, draw: () => drawRock(x, y, r) }));
  (snap.plants || g.plants).forEach(([x, y, k0], i) => { if (mo.plants.includes(i)) return; const k = k0 ?? (g.plants[i] || [])[2] ?? 0; items.push({ d: x + y, draw: () => drawPlant(x, y, k, snap.ripe[i]) }); });  // a sprout's plant among them
  for (const [px, py, pr] of snap.plateaus || []) {  // raised ground: its side, then its top
    const [cx, cy] = iso(px, py); const rx = pr * view.scale * 1.41, ry = pr * view.scale * 0.71; const up = view.scale * 0.35;
    ctx.fillStyle = '#8d7650'; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#cdb489'; ctx.beginPath(); ctx.ellipse(cx, cy - up, rx, ry, 0, 0, TAU); ctx.fill();
  }
  if ((extra0.herd_route || []).length > 1) {  // the herd's trodden path, faint, clipped to the ground
    ctx.save(); ctx.beginPath(); for (const [cx, cy] of [[0, 0], [g.width, 0], [g.width, g.height], [0, g.height]]) { const [px, py] = iso(cx, cy); ctx.lineTo(px, py); } ctx.closePath(); ctx.clip();
    ctx.strokeStyle = 'rgba(111,90,62,.28)'; ctx.lineWidth = Math.max(4, view.scale * 0.7); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    extra0.herd_route.forEach(([x, y], i) => { const [px, py] = iso(x, y); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.stroke(); ctx.lineCap = 'butt'; ctx.restore();
  }
  (extra0.herd || []).forEach(([hx, hy, hh], i) => {  // the herd's beasts, walking; none in the void beyond the ground
    const edge = herdEdge(hx, hy, g.width, g.height);
    if (edge.rim) items.push({ d: edge.rim.x + edge.rim.y, draw: () => {  // an arrow on the rim where the hoofbeats come from
      const [ax, ay] = iso(edge.rim.x + Math.cos(edge.rim.angle) * 0.3, edge.rim.y + Math.sin(edge.rim.angle) * 0.3); const [bx, by] = iso(edge.rim.x + Math.cos(edge.rim.angle) * 1.1, edge.rim.y + Math.sin(edge.rim.angle) * 1.1);
      const ux = bx - ax, uy = by - ay; ctx.globalAlpha = 0.5 + 0.5 * edge.rim.strength; ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax - uy * 0.45, ay + ux * 0.45); ctx.lineTo(ax + ux * 0.2, ay + uy * 0.2); ctx.lineTo(ax + uy * 0.45, ay - ux * 0.45); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    } });
    if (edge.fade <= 0) return;
    items.push({ d: hx + hy, draw: () => {
      const step = ((now / 520) + i * 0.27) % 1; const [cx, cy] = iso(hx, hy); const rr = (extra0.herd_radius || 0.8) * 2.2 * view.scale;
      ctx.fillStyle = `rgba(203,180,140,${0.18 * edge.fade})`; ctx.beginPath(); ctx.ellipse(cx, cy, rr * 1.41, rr * 0.71, 0, 0, TAU); ctx.fill();
      drawBody(beast2d(hx, hy, hh), now, { ...BEAST_POSE, scale: 0.35 + 0.65 * edge.fade, step, roll: 0.05 * Math.sin(step * TAU), hop: 0.04 * Math.abs(Math.sin(step * TAU)), wag: 0.4 * Math.sin(now / 400 + i) });
    } });
  });
  feastGround(ctx, snap, iso, view.scale, now);  // Feast and Fear: the feeding sites
  for (const [cx0, cy0, cr] of snap.caves || []) {  // a cave's floor, darker than the ground
    const [cx, cy] = iso(cx0, cy0); ctx.fillStyle = 'rgba(21,18,14,.55)';
    ctx.beginPath(); ctx.ellipse(cx, cy, cr * view.scale * 1.41, cr * view.scale * 0.71, 0, 0, TAU); ctx.fill();
  }
  const tw = (snap.extra || {}).tornado; const tp = tw && tw.alive ? Math.max(0, Math.min(1, tw.strength || 0)) : 0;
  if (tp > 0) {  // its wind on the ground, as dust
    const [cx, cy] = iso(tw.x, tw.y); const rr = tw.radius * view.scale; ctx.fillStyle = `rgba(138,117,88,${0.3 * tp})`;
    ctx.beginPath(); ctx.ellipse(cx, cy, rr * 1.41, rr * 0.71, 0, 0, TAU); ctx.fill();
  }
  for (const [px, py, full] of snap.pits || []) {  // pits
    const [cx, cy] = iso(px, py); ctx.fillStyle = full ? 'rgba(122,106,80,.7)' : 'rgba(29,23,18,.85)';
    ctx.beginPath(); ctx.ellipse(cx, cy, view.scale * 0.45, view.scale * 0.23, 0, 0, TAU); ctx.fill();
  }
  for (const h of state.heard || []) if (sceneNow() - h.at < 3500) {
    const a = animals.find((v) => v.uid === h.uid); if (!a) continue;
    items.push({ d: a.x + a.y + 0.01, draw: () => { const [px, py] = iso(a.x, a.y); const rr = view.scale * 0.6; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px, py, rr * 1.4, rr * 0.7, 0, 0, TAU); ctx.stroke(); } });
  }
  snap.meat.forEach(([x, y]) => items.push({ d: x + y, draw: () => {
    const [px, py] = iso(x, y); ctx.fillStyle = '#8b3a2f'; ctx.beginPath(); ctx.ellipse(px, py - 2, view.scale * 0.3, view.scale * 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8ddd0'; ctx.fillRect(px - 3, py - 4, 6, 1.5);
  } }));
  const hides = mo.hides;
  const signList = (snap.signs || []).map((sg) => ({ ...sg, fx: mo.signs.find((f) => !f.gone && Math.abs(f.x - sg.x) < 0.06 && Math.abs(f.y - sg.y) < 0.06) }));
  for (const f of mo.signs) if (f.gone) signList.push({ x: f.x, y: f.y, spelled: f.spelled, fx: f });
  for (const sg of signList) items.push({ d: sg.x + sg.y, draw: () => drawSign(sg) });
  for (const [kind, ix, iy, hue, held, flying] of snap.items || []) {
    if (held || hides.some(([hx, hy, hk]) => hk === kind && Math.abs(hx - ix) < 0.15 && Math.abs(hy - iy) < 0.15)) continue;
    items.push({ d: ix + iy, draw: () => { if (flying) { ctx.save(); ctx.translate(0, -view.scale * 0.3); } drawItem(kind, ix, iy, hue); if (flying) ctx.restore(); } });  // a kicked stone in the air
  }
  animals.forEach((a) => { const p = mo.pose(a.uid); const b = p ? { ...a, x: p.fly ? p.fly[0] : a.x + p.dx, y: p.fly ? p.fly[1] : a.y + p.dy, heading: motion2d.heading(p, a.heading) } : a; if (p) b.moved = Math.hypot(b.x - a.x, b.y - a.y); items.push({ d: b.x + b.y, draw: () => drawBody(b, now, p) }); });
  for (const gh of mo.ghosts) items.push({ d: gh.x + gh.y + 0.02, draw: () => drawGhost(gh) });
  // what the selected animal's eyes hold, drawn on the ground first
  const sel = animals.find((a) => a.uid === state.selected);
  if (sel && state.rays && state.rays.rays) {
    state.rays.rays.forEach(([angle, far], i) => {
      if (far <= 0) return;
      const c = state.rays.colour[i]; const hit = state.rays.near[i] > 0;
      const [x0, y0] = iso(sel.x, sel.y), [x1, y1] = iso(sel.x + Math.cos(angle) * far, sel.y + Math.sin(angle) * far);
      ctx.strokeStyle = hit ? `rgba(${c.map((v) => Math.round(60 + v * 195)).join(',')},.85)` : 'rgba(255,255,255,.14)';
      ctx.lineWidth = hit ? 1.4 : 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    });
  }
  if (sel && !state.hideHearing) {  // its hearing range (H shows or hides it)
    const [hx, hy] = iso(sel.x, sel.y); const R = (sel.hearing || hearingOf(sel.uid)) * view.scale;
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(hx, hy, R * 1.41, R * 0.71, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  if (sel && state.read && state.read.attended) {
    const [qx, qy] = iso(state.read.attended[0], state.read.attended[1]);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(qx - 6, qy); ctx.lineTo(qx + 6, qy); ctx.moveTo(qx, qy - 6); ctx.lineTo(qx, qy + 6); ctx.stroke();
  }
  const extra = snap.extra || {};
  for (const [hx, hy, hr] of extra.hazards || []) {
    const [px, py] = iso(hx, hy); ctx.fillStyle = 'rgba(200, 60, 40, .22)'; ctx.strokeStyle = 'rgba(230, 90, 60, .6)';
    ctx.beginPath(); ctx.ellipse(px, py, hr * view.scale * 1.41, hr * view.scale * 0.71, 0, 0, TAU); ctx.fill(); ctx.stroke();
  }
  const pounce = new Map(mo.ghosts.filter((v) => v.type === 'pounce').map((v) => [v.index, v.hop]));
  if (state.predSnap !== snap) { state.predPrev = state.predNow; state.predNow = (extra.predators || []).map(([x, y]) => [x, y]); state.predSnap = snap; }
  (extra.predators || []).forEach(([qx, qy, qh], i) => items.push({ d: qx + qy, draw: () => {
    const [px, py0] = iso(qx, qy); const r = view.scale * 0.45; const hop = pounce.get(i) || 0; const py = py0 - hop * view.scale;
    const was = state.predPrev && state.predPrev[i]; const grass = g.grass[Math.floor(qx)] && g.grass[Math.floor(qx)][Math.floor(qy)];
    if (was && Math.hypot(was[0] - qx, was[1] - qy) < 0.01 && grass && !hop) {  // lying in wait in the grass: only its eyes
      ctx.fillStyle = '#ffe14a'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(px + side * r * 0.25, py - r * 0.55, Math.max(1.5, r * 0.12), 0, TAU); ctx.fill(); }
      return;
    }
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(px + Math.cos(qh) * r * 1.4, py - r * 0.5 + Math.sin(qh) * r * 0.6);
    ctx.lineTo(px - r, py - r * 0.9); ctx.lineTo(px - r * 0.6, py); ctx.closePath(); ctx.fill();
  } }));
  feastItems(items, ctx, snap, iso, view.scale, now);  // and its beasts
  items.sort((p, q) => p.d - q.d); for (const it of items) it.draw();
  // calls: rings on the ground, a ring a note
  state.rings = state.rings.filter((r) => now - r.at < 1800);
  for (const r of state.rings) {
    r.notes.forEach((note, k) => {
      const age = (now - r.at) / 1000 - k * 0.2; if (age < 0 || age > 1) return;
      const [px, py] = iso(r.x, r.y); const rad = view.scale * (0.6 + age * 6 * r.loud);
      ctx.strokeStyle = `hsla(${40 + note * 45}, 90%, 68%, ${0.75 * (1 - age)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(px, py, rad, rad * 0.5, 0, 0, TAU); ctx.stroke();
    });
  }
  state.pops = state.pops.filter((p) => now - p.at < 900);  // the events show as animations (motion.js)
  draw2dEffects(mo, animals, now);
  for (const [cx0, cy0, cr] of snap.caves || []) {  // a cave's roof, see-through from above: who shelters shows
    const [cx, cy] = iso(cx0, cy0); const rx = (cr + 0.45) * view.scale * 1.41, ry = (cr + 0.45) * view.scale * 0.71;
    ctx.fillStyle = 'rgba(119,115,108,.24)'; ctx.strokeStyle = 'rgba(210,205,195,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, cy - view.scale * 0.5, rx, ry * 1.15, 0, Math.PI, TAU); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (tp > 0) {  // the tornado: a dark funnel twisting, debris spinning in it
    const [cx, cy] = iso(tw.x, tw.y); const k = view.scale * Math.max(0.35, tp) * Math.max(0.6, (tw.radius || 1.5) / 1.5); const t = now / 1000;
    for (let i = 0; i < 14; i++) {
      const h = i / 13; const rr = k * (0.3 + 2.2 * h); const sway = Math.sin(t * 2.2 + h * 5) * k * 0.35 * h;
      ctx.fillStyle = `rgba(32,29,26,${(0.16 + 0.1 * Math.sin(t * 7 + i)) * Math.min(1, 0.4 + tp)})`;
      ctx.beginPath(); ctx.ellipse(cx + sway, cy - h * k * 7, rr, rr * 0.4, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(74,64,56,.9)';
    for (let i = 0; i < 26; i++) {
      const h = ((i * 0.37) % 1); const a = t * (3 - 1.4 * h) * (1 + (i % 5) / 5) + i; const rr = k * (0.3 + 2.2 * h);
      ctx.fillRect(cx + Math.cos(a) * rr - 1.5, cy - h * k * 7 + Math.sin(a) * rr * 0.4 - 1.5, 3, 3);
    }
  }
  feastOver(ctx, snap, animals, iso, view.scale, now);  // the rumble's dust, how full each hut is
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);  // the light over the whole canvas, zoomed or not
  if (snap.winter) { ctx.fillStyle = 'rgba(200, 220, 255, 0.13)'; ctx.fillRect(0, 0, view.w, view.h); }
  // night: a light cool tint at most (the world's night lowers the animals' sight; on screen the
  // ground, plants and bodies stay readable at every hour, never below about 85% of day)
  const dark = 1 - (snap.light ?? 1);
  if (dark > 0.02) { ctx.fillStyle = `rgba(40, 60, 120, ${0.15 * dark})`; ctx.fillRect(0, 0, view.w, view.h); }
}

function bodyOnScreen(a) {  // where a body is drawn, and how large
  const [px, py] = iso(a.x, a.y); const r = view.scale * 0.3 * a.size * 1.5;
  return [px, py - r * 0.55, r];
}
function animalAt(clientX, clientY) {
  if (view3d && view3d.on) return view3d.animalAt(clientX, clientY);
  const snap = state.snapshot; if (!snap) return null;
  const box = canvas.getBoundingClientRect(); const [mx, my] = unzoom(clientX - box.left, clientY - box.top);
  let best = null, bestD = Infinity;
  for (const a of lerpAnimals(sceneNow())) {
    const [bx, by, r] = bodyOnScreen(a); const d = Math.hypot(bx - mx, by - my);
    if (d < Math.max(18, r * 2.2) && d < bestD) { best = a; bestD = d; }
  }
  return best;
}
canvas.addEventListener('click', (e) => { if (state.tool) return; const a = animalAt(e.clientX, e.clientY); if (a) select(a.uid); });  // one animal is always open

// -- your hand: edits of the world, the same command in both engines ---------------------------------
function groundAt(e) { if (view3d && view3d.on) return view3d.groundAt(e.clientX, e.clientY); const box = canvas.getBoundingClientRect(); return uniso(...unzoom(e.clientX - box.left, e.clientY - box.top)); }
async function edit(change) {
  try {
    const out = engine instanceof Native ? await engine.control({ edit: change }) : await engine.world.call('edit', change);
    state.edits = out.edits; drawEdits();
    if (change.what === 'call' && out.edit) {
      const now = sceneNow(); state.heard = (out.edit.heard_by || []).map((uid) => ({ uid, at: now }));
      if (change.word !== undefined) { /* a person's word (mic.js): they have just said it */ }
      else if (out.sound && out.sound.pcm) playWord(out.sound, true); else playCall(change.notes.map((n) => n % 4), 0.8, null, change.x, change.y, true);
    }
    return out;
  } catch (error) { setRuntime(`The edit failed: ${error.message}`, 'bad'); return null; }
}
function drawEdits() {
  const list = $('edits'); list.textContent = '';
  for (const e of (state.edits || []).slice().reverse()) {
    const li = document.createElement('li'); const t = Math.floor(e.tick * state.rules.dt);
    li.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} ${e.what}${e.thing ? ' ' + e.thing : ''}${e.notes ? ' ' + e.notes.join('') : ''}${e.heard_by ? ` (heard by ${e.heard_by.length})` : ''}`;
    list.appendChild(li);
  }
}
function thingAt(x, y) {  // the nearest movable thing to a ground place
  const snap = state.snapshot; let best = null, bestD = 1.2;
  for (const a of snap.animals) { const d = Math.hypot(a.x - x, a.y - y); if (d < bestD) { best = { thing: 'animal', uid: a.uid }; bestD = d; } }
  (snap.items || []).forEach(([k, ix, iy], i) => { const d = Math.hypot(ix - x, iy - y); if (d < bestD) { best = { thing: 'item', index: i }; bestD = d; } });
  (snap.plants || []).forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bestD) { best = { thing: 'plant', index: i }; bestD = d; } });
  (snap.rocks || []).forEach(([rx, ry, rr], i) => { const d = Math.hypot(rx - x, ry - y) - rr; if (d < bestD) { best = { thing: 'rock', index: i }; bestD = d; } });
  return best;
}
let dragging = null;
canvas.addEventListener('mousedown', (e) => {
  if (!state.tool) return; const [x, y] = groundAt(e);
  if (state.tool === 'move') dragging = thingAt(x, y);
  if (state.tool === 'wall') dragging = { x0: x, y0: y };
});
canvas.addEventListener('mouseup', (e) => {
  if (!state.tool) return; const [x, y] = groundAt(e);
  const t = state.tool;
  if (t === 'move' && dragging) edit({ what: 'move', ...dragging, x, y });
  else if (t === 'wall' && dragging) edit({ what: 'wall', x0: dragging.x0, y0: dragging.y0, x1: x, y1: y });
  else if (t === 'food' || t === 'hide') edit({ what: 'food', x, y, hue: Number($('food-hue').value), count: 3, watcher: t === 'hide' ? state.selected : undefined });
  else if (t === 'hazard') edit({ what: 'hazard', x, y, radius: 1.5 });
  else if (t === 'call') {
    const kept = state.read && state.read.calls && state.read.calls.length ? state.read.calls[0].notes : null;
    const notes = kept || Array.from({ length: 3 }, () => Math.floor(Math.random() * 85));
    edit({ what: 'call', x, y, notes });
  } else if (hand) { const a = animalAt(e.clientX, e.clientY); hand.use(t, x, y, a ? a.uid : null); }  // the engine's further tools (hand.js)
  dragging = null;
});
for (const b of document.querySelectorAll('#tools button')) b.addEventListener('click', () => {
  state.tool = state.tool === b.dataset.tool ? null : b.dataset.tool;
  for (const o of document.querySelectorAll('#tools button')) o.setAttribute('aria-pressed', String(o.dataset.tool === state.tool));
  $('world-wrap').classList.toggle('tool', !!state.tool);
});
$('edits-open').addEventListener('click', () => { $('edits-panel').hidden = false; drawEdits(); });
$('edits-close').addEventListener('click', () => { $('edits-panel').hidden = true; });
window.wildScreen = (uid) => {  // where an animal is drawn on the screen, for the page's own checks
  if (view3d && view3d.on) return view3d.screenOf(uid);
  const a = lerpAnimals(sceneNow()).find((v) => v.uid === uid); if (!a) return null;
  const [bx, by] = zoomed(...bodyOnScreen(a)); const box = canvas.getBoundingClientRect(); return [box.left + bx, box.top + by];
};
canvas.addEventListener('mousemove', (e) => {
  canvas.style.cursor = animalAt(e.clientX, e.clientY) ? 'pointer' : 'default';
  const tip = $('sign-tip') || Object.assign(document.createElement('div'), { id: 'sign-tip', className: 'sign-tip' });
  if (!tip.parentNode) $('world-wrap').appendChild(tip);
  const signs = (state.snapshot && state.snapshot.signs) || []; let near = null;
  if (signs.length) { const [x, y] = groundAt(e); let bd = 0.5; for (const sg of signs) { const d = Math.hypot(sg.x - x, sg.y - y); if (d < bd) { bd = d; near = sg; } } }
  tip.hidden = !near;  // hovering a sign: its word and its writer
  if (near) { const box = $('world-wrap').getBoundingClientRect(); tip.textContent = `“${near.spelled}” · written by animal ${near.by}${near.left !== undefined ? ` · weathers in ${Math.max(0, Math.round(near.left))} s` : ''}`; tip.style.left = `${e.clientX - box.left + 14}px`; tip.style.top = `${e.clientY - box.top + 10}px`; }
});
window.addEventListener('resize', () => { layout(); buildGround(); });

// -- one animal's brain ----------------------------------------------------------------------------

// -- the open animal: one is always open; the page's sound is what it says and hears ---------------

function hearingOf(uid) {  // its hearing range in metres (its gene), from its brain's reading
  const r = state.read; if (r && r.uid === uid && r.genes && r.genes.hearing) return r.genes.hearing;
  const g = (state.genes || []).find((v) => v.name === 'hearing'); return g ? g.start : 14;
}
// What the open animal hears of a word: its own at full volume, in the middle; another's at the
// level its ears report (the world's `heard` event: L (1 - d / its hearing range) for a word of
// loudness L said d metres away), panned by direction: by the angle to its heading in the views
// that follow it, by place on the screen otherwise.
function listen(e, level) {
  const me = state.snapshot && state.snapshot.animals.find((a) => a.uid === state.selected);
  if (!me) return null;
  if (e.uid === me.uid) return { gain: 1, pan: 0 };
  if (level === undefined) return null;  // another's word: only at the level its ears report
  const at = state.snapshot.animals.find((a) => a.uid === e.uid) || e;  // the talker where it is
  let pan;
  const follows = view3d && view3d.on && ['follow', 'eyes', 'rays'].includes(view3d.mode);
  if (follows) pan = -Math.sin(Math.atan2(at.y - me.y, at.x - me.x) - me.heading);  // to its left: the left ear
  else if (view3d && view3d.on) { const p = view3d.screenOf(e.uid); const box = canvas.getBoundingClientRect(); pan = p ? ((p[0] - box.left) / box.width) * 2 - 1 : 0; }
  else pan = (zoomed(...iso(at.x, at.y))[0] / Math.max(1, view.w)) * 2 - 1;
  return { gain: Math.max(0.08, Math.min(1, level / 0.9)), pan: Math.max(-0.9, Math.min(0.9, pan)) };
}
function voice(e, heard) {  // a word the open animal says or hears: its bubble, and its sound
  if (!heard) return;
  if (e.spelled) {  // its gloss beside the syllables where the world's calls make its meaning clear (glosses.js)
    const a = state.snapshot && state.snapshot.animals.find((x) => x.uid === e.uid);
    const vocab = state.snapshot && state.snapshot.extra && state.snapshot.extra.taught_words;
    if (vocab && state.glosses) state.glosses.teach(vocab);  // a taught vocabulary: its glosses are known
    const spelled = e.word === undefined && state.glosses && a ? state.glosses.label(e.notes || [], { uid: e.uid, species: a.species || 0, family: a.family }, e.spelled) : e.spelled;
    state.talk.set(e.uid, { spelled, at: sceneNow(), lasts: 1400 + 260 * (e.notes || []).length });
  }
  if (mic && mic.voice(e, heard)) return;  // a person's word: their own clip, higher (mic.js)
  if (e.pcm) playWord(e, false, heard);
  else if (state.sound && e.notes && e.notes.length) {  // its samples made by the crate: the tab's world, or the voice alone for a played world
    const said = engine && engine.say && !(engine instanceof Player) ? engine.say(e) : sayHere(e);
    said.then((w) => playWord(w, false, heard), (error) => { sayFailed(error); playCall(e.notes.map((n) => n % 4), e.loud, e.uid, e.x, e.y, false, heard); });
  } else playCall(e.notes.map((n) => n % 4), e.loud, e.uid, e.x, e.y, false, heard);
}
// the crate's voice for a world played from its frames (a remote server's, a replay): one small
// worker (say-rs.js), made at the first word and ended with the run
let voices = null;
function sayHere(e) {
  if (!voices) {
    const w = new Worker(new URL('say-rs.js', import.meta.url), { type: 'module' });
    const waiting = new Map(); let id = 0;
    w.onmessage = ({ data }) => { const p = waiting.get(data.id); if (!p) return; waiting.delete(data.id); if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result); };
    const call = (msg) => new Promise((resolve, reject) => { id += 1; waiting.set(id, { resolve, reject }); w.postMessage({ id, ...msg }); });
    const ready = (async () => {
      const t = state.manifest.tab; const bytes = new Uint8Array(await (await fetch(new URL(t.wasm, PACK), { cache: 'force-cache' })).arrayBuffer());
      const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((v) => v.toString(16).padStart(2, '0')).join('');
      if (digest !== t.wasm_sha256) throw new Error('the voice engine failed its integrity check');
      await call({ op: 'init', module: await WebAssembly.compile(bytes) });
    })();
    voices = { worker: w, say: async (x) => { await ready; return call({ op: 'say', notes: x.notes, voice: x.voice || {}, seed: Number(x.uid ?? 0) }); } };
  }
  return voices.say(e).then((got) => Object.assign(e, got));
}
function endVoices() { if (voices) { voices.worker.terminate(); voices = null; } }
window.addEventListener('pagehide', endVoices);
let sayWarned = false;
function sayFailed(error) {  // said once in the console: the words sound as blips until it is fixed
  if (sayWarned) return; sayWarned = true;
  console.warn(`A word's voice could not be made (${error && error.message ? error.message : error}); the calls sound as blips.`);
}
window.wildListen = listen;  // for the checks
function toast(text) {
  const t = $('toast') || Object.assign(document.createElement('div'), { id: 'toast', className: 'toast' });
  if (!t.parentNode) $('world-wrap').appendChild(t);
  t.textContent = text; t.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 4000);
}
function firstAnimal() {  // the oldest grown animal, or the oldest
  const animals = (state.snapshot && state.snapshot.animals) || []; if (!animals.length) return null;
  return animals.reduce((best, a) => (a.age > best.age ? a : best), animals[0]).uid;
}
function passOn(gone, why) {  // when the open animal is gone: its nearest kin, else the nearest animal
  const animals = ((state.snapshot && state.snapshot.animals) || []).filter((a) => a.uid !== gone);
  if (!animals.length) { if (state.selected !== null) select(null); return; }
  const was = state.lastOpen && state.lastOpen.uid === gone ? state.lastOpen : null;
  if (!was) { select(firstAnimal()); return; }
  const kin = animals.filter((a) => a.family === was.family); const pool = kin.length ? kin : animals;
  const next = pool.reduce((best, a) => (Math.hypot(a.x - was.x, a.y - was.y) < Math.hypot(best.x - was.x, best.y - was.y) ? a : best), pool[0]);
  select(next.uid);
  if (why) toast(`Animal ${gone} ${why}. Following ${kin.length ? 'its nearest kin' : 'the nearest animal'}, animal ${next.uid}.`);
}
document.addEventListener('keydown', (e) => {  // H: the open animal's hearing range, shown or not
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
  if (e.key === 'h' || e.key === 'H') { state.hideHearing = !state.hideHearing; e.preventDefault(); }
  if (e.key === 'i' || e.key === 'I') {  // I: the badge of what each animal does, over its head
    const auto = !(view3d && view3d.on && ['follow', 'eyes', 'rays'].includes(view3d.mode)); state.badges = !(state.badges ?? auto); e.preventDefault();
  }
});

function select(uid) {
  if (uid !== null && uid === state.selected && state.read) { $('animal-panel').hidden = false; $('hint').hidden = true; return; }
  state.selected = uid; state.read = null; state.rays = null;
  $('animal-panel').hidden = uid === null; $('hint').hidden = uid !== null;
  const me = uid !== null && state.snapshot && state.snapshot.animals.find((a) => a.uid === uid);
  if (me) state.lastOpen = { uid, x: me.x, y: me.y, family: me.family };
  if (uid !== null) pollAnimal(uid, true);
}
$('animal-close').addEventListener('click', () => { $('animal-panel').hidden = true; $('hint').hidden = false; });  // the panel folds; the animal stays open
async function pollAnimal(uid, first) {
  if (state.selected !== uid) return;
  const here = state.opened && (!state.snapshot || state.snapshot.animals.some((a) => a.uid === uid));  // not while a world opens, nor one gone from the last frame
  if (here) try {
    const [read, rays] = await Promise.all([engine.read(uid), engine.rays(uid)]);
    if (state.selected !== uid) return;
    state.read = read; state.rays = rays && rays.rays ? rays : null; drawAnimalPanel(first);
  } catch { /* it died in between */ }
  setTimeout(() => pollAnimal(uid, false), state.fast ? 1000 : 400);
}

const REGION_NAMES = { sensory: 'senses, coded', module_0: 'region 1', association: 'region 2', prefrontal: 'working trace', recall: 'recall, head 1', recall_1: 'recall, head 2' };
const REGION_EXPLAIN = {
  sensory: 'Where the senses meet: a sparse code of 128 units over eyes, ears, the call it heard, the thing it attends, its body and its map.',
  module_0: 'The first of two regions. Its neurons settle together with the rest; the lesson that reaches it comes down from the region above.',
  association: 'The second region: the brain\'s reading of the moment, which the motor cells and the memories read.',
  prefrontal: 'The working trace: what the brain was just thinking, carried into this moment.',
  recall: 'The recall memory, first head: an earlier moment of this life, brought back by its content.',
  recall_1: 'The recall memory, second head: another earlier moment, read at the same time.',
};
let builtFor = null;

function strip(c, values, colour) {
  const w = c.width = c.clientWidth * 2 || 400; const h = c.height = 24; const k = c.getContext('2d');
  k.fillStyle = '#0d1119'; k.fillRect(0, 0, w, h); const n = values.length; const cw = w / n;
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(1, Math.abs(values[i]))); k.fillStyle = `rgba(${colour},${0.08 + 0.92 * v})`; k.fillRect(i * cw, 0, Math.max(1, cw - 0.6), h); }
}

function drawAnimalPanel(rebuild) {
  const r = state.read; const a = state.snapshot && state.snapshot.animals.find((v) => v.uid === state.selected);
  if (!r || !a) return;
  $('animal-title').textContent = `Animal ${r.uid} · ${r.mind}${a.species !== undefined && state.speciesShown ? ` · ${a.species === 1 ? 'hunter' : 'grazer'}` : ''}${motion2d.isYoung(a) ? ' · young' : ''} · generation ${a.generation}`;
  const v = [[`${Math.round(a.energy * 100)}%`, 'energy'], [`${Math.floor(a.age)} s`, 'age'], [r.mode || '', 'brain'], [String(r.lessons), 'lessons'],
    [(r.surprise || 0).toFixed(2), 'surprise'], [(r.boredom || 0).toFixed(2), 'boredom'], [String(r.neurons || 0), 'neurons'], [String(r.refusals), 'refusals']];
  $('vitals').innerHTML = v.map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  if (r.regions) {
    if (builtFor !== r.uid || rebuild) {
      builtFor = r.uid; const box = $('regions'); box.textContent = '';
      for (const name of Object.keys(REGION_NAMES)) if (r.regions[name]) {
        const row = document.createElement('div'); row.className = 'region';
        row.innerHTML = `<label data-explain="${REGION_EXPLAIN[name]}" data-explain-title="${REGION_NAMES[name]}" data-explain-mark="none">${REGION_NAMES[name]}</label><canvas data-region="${name}"></canvas>`;
        box.appendChild(row);
      }
      const motor = document.createElement('div'); motor.className = 'motor'; motor.id = 'motor';
      motor.setAttribute('data-explain', 'The motor cells, one an action. The action is read from them once the brain has settled: the most active one, or a draw among them while the brain explores.');
      motor.setAttribute('data-explain-title', 'Motor'); motor.setAttribute('data-explain-mark', 'none');
      box.appendChild(motor);
      const genes = $('genes'); genes.textContent = '';
      for (const g of state.genes) {
        const value = r.genes[g.name]; const at = (value - g.low) / (g.high - g.low), st = (g.start - g.low) / (g.high - g.low);
        const row = document.createElement('div'); row.className = 'gene';
        row.setAttribute('data-explain', `Buys: ${g.buys}.\n\nCosts: ${g.costs}.`); row.setAttribute('data-explain-title', g.name); row.setAttribute('data-explain-mark', 'none');
        row.innerHTML = `<label>${g.name}</label><span class="track"><i style="left:${st * 100}%"></i><b style="left:calc(${at * 100}% - 1px)"></b></span><output>${Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(2)}</output>`;
        genes.appendChild(row);
      }
    }
    for (const c of document.querySelectorAll('#regions canvas')) strip(c, r.regions[c.dataset.region], c.dataset.region.startsWith('recall') ? '125,183,255' : '242,193,78');
    const motor = r.regions.motor || []; const top = motor.indexOf(Math.max(...motor));
    $('motor').innerHTML = state.actions.map((name, i) => `<span class="${i === top ? 'on' : ''}">${name}</span>`).join('');
  }
  drawMap(r, a); drawEyes(); drawCalls(r);
}

const KIND_COLOUR = { plant: '110,200,110', animal: '242,160,70', meat: '220,80,70', rock: '160,165,175' };
function drawMap(r, a) {
  const c = $('map'); const k = c.getContext('2d'); const S = c.width; k.fillStyle = '#0d1119'; k.fillRect(0, 0, S, S);
  if (!r.map) return; const [nx, ny] = r.map.cells; const [x0, x1, y0, y1] = r.map.plane; const cw = S / nx, ch = S / ny;
  for (const kind of Object.keys(r.map.sheets)) {
    const sheet = r.map.sheets[kind];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const v = Math.min(1, sheet[i][j]); if (v > 0.03) { k.fillStyle = `rgba(${KIND_COLOUR[kind]},${0.15 + 0.6 * v})`; k.fillRect(i * cw + 1, (ny - 1 - j) * ch + 1, cw - 2, ch - 2); } }
  }
  const px = (x) => (x - x0) / (x1 - x0) * S, py = (y) => S - (y - y0) / (y1 - y0) * S;
  for (const t of r.map.things) if (t.place) { k.fillStyle = `rgba(${KIND_COLOUR[t.kind]},1)`; k.beginPath(); k.arc(px(t.place[0]), py(t.place[1]), t.state === 'seen' ? 2.6 : 1.8, 0, TAU); k.fill(); }
  k.strokeStyle = '#fff'; k.lineWidth = 1.5; const bx = px(a.x), by = py(a.y);
  k.beginPath(); k.moveTo(bx, by); k.lineTo(bx + Math.cos(a.heading) * 10, by - Math.sin(a.heading) * 10); k.stroke(); k.beginPath(); k.arc(bx, by, 2.5, 0, TAU); k.stroke();
  if (r.attended) { const qx = px(r.attended[0]), qy = py(r.attended[1]); k.beginPath(); k.moveTo(qx - 5, qy); k.lineTo(qx + 5, qy); k.moveTo(qx, qy - 5); k.lineTo(qx, qy + 5); k.stroke(); }
}

function drawEyes() {
  const c = $('eyes'); const k = c.getContext('2d'); const W = c.width, H = c.height; k.fillStyle = '#0d1119'; k.fillRect(0, 0, W, H);
  const r = state.rays; if (!r || !r.rays) return; const n = r.near.length; const cw = W / n;
  for (let i = 0; i < n; i++) {
    const col = r.colour[i]; const near = r.near[i]; if (r.rays[i][1] <= 0) { k.fillStyle = '#1a2030'; k.fillRect(i * cw + 1, 84, cw - 2, 4); continue; }
    k.fillStyle = `rgb(${col.map((v) => Math.round(30 + v * 225)).join(',')})`; const h = 8 + near * 76; k.fillRect(i * cw + 1, 88 - h, cw - 2, h);
  }
  k.fillStyle = '#8b94a7'; k.font = '9px system-ui'; k.fillText('left ear', 2, 104); k.fillText('right ear', W / 2 + 2, 104);
  for (let e = 0; e < 2; e++) for (let p = 0; p < 4; p++) {
    const v = Math.min(1, r.ears[e * 4 + p] * 2); k.fillStyle = `hsla(${40 + p * 45}, 90%, 62%, ${0.15 + 0.85 * v})`;
    k.fillRect(e * (W / 2) + 2 + p * (W / 8 - 1), 110 + (1 - v) * 30, W / 8 - 3, 6 + v * 30);
  }
}

function drawCalls(r) {
  const box = $('calls'); const calls = r.calls || [];
  const key = calls.map((c) => c.notes.join('') + (c.kept ? 'k' : '')).join(',');
  if (box.dataset.key === key) return; box.dataset.key = key; box.textContent = '';
  if (!calls.length) { box.innerHTML = '<i>none kept</i>'; return; }
  for (const call of calls.slice(0, 14)) {
    const b = document.createElement('button'); b.type = 'button'; if (call.kept) b.className = 'kept';
    b.textContent = call.notes.map((n) => '▁▃▅▇'[n]).join(''); b.title = `depth ${call.depth}${call.kept ? ', kept for good' : ''}`;
    b.addEventListener('click', () => playCall(call.notes, 0.8, r.uid, null, null, true)); box.appendChild(b);
  }
}

// -- sound: every call as a short melody ---------------------------------------------------------

let audio = null;
window.wildAudio = () => audio;  // (the checks read its state)
function playWord(e, force, heard = null) {  // the word's own samples, made by the same Python as the world's
  if (!state.sound && !force) return;
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  const bytes = unbase64(e.pcm); const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
  const buffer = audio.createBuffer(1, pcm.length, e.rate || 22050); const ch = buffer.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
  const src = audio.createBufferSource(); src.buffer = buffer;
  if (state.speed > 1 && state.speed < 1000) src.playbackRate.value = Math.min(2, Math.sqrt(state.speed));
  const gain = audio.createGain(); gain.gain.value = 0.35 * (0.4 + (e.loud || 0.6)) * (heard ? heard.gain : 1);
  const pan = audio.createStereoPanner ? audio.createStereoPanner() : null;
  if (pan && heard) pan.pan.value = heard.pan;
  else if (pan && state.ground && e.x !== undefined) pan.pan.value = Math.max(-1, Math.min(1, ((e.x - e.y) / (state.ground.width + state.ground.height)) * 2));
  src.connect(gain); if (pan) { gain.connect(pan); pan.connect(audio.destination); } else gain.connect(audio.destination);
  src.start(); state.wordsPlayed = (state.wordsPlayed || 0) + 1; state.lastWord = e.spelled; state.lastWordSeconds = buffer.duration;
}
// The tornado's roar: a low rush, as loud as the open animal hears it (the world's rule: its
// strength, less with distance, none past its reach; half in a cave), panned as a word is.
let roar = null;
function updateRoar(snapshot) {
  const t = (snapshot.extra || {}).tornado; const me = snapshot.animals.find((a) => a.uid === state.selected);
  let level = 0, pan = 0;
  if (t && t.alive && me) {
    const d = Math.hypot(t.x - me.x, t.y - me.y);
    level = Math.max(0, Math.min(1, t.strength || 0)) * Math.max(0, 1 - d / (t.reach || 20)) * (me.cave >= 0 ? 0.5 : 1);
    const follows = view3d && view3d.on && ['follow', 'eyes', 'rays'].includes(view3d.mode);
    pan = follows ? -Math.sin(Math.atan2(t.y - me.y, t.x - me.x) - me.heading) : (zoomed(...iso(t.x, t.y))[0] / Math.max(1, view.w)) * 2 - 1;
  }
  state.roar = level;
  if (!audio || (!roar && (level <= 0 || !state.sound))) return;
  if (!roar) {  // brown noise, looped, through a low pass
    const n = audio.sampleRate * 4; const buffer = audio.createBuffer(1, n, audio.sampleRate); const ch = buffer.getChannelData(0);
    let last = 0; for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; ch[i] = last * 3.5; }
    const src = audio.createBufferSource(); src.buffer = buffer; src.loop = true;
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 200; filter.Q.value = 0.7;
    const gain = audio.createGain(); gain.gain.value = 0; const panner = audio.createStereoPanner();
    src.connect(filter); filter.connect(gain); gain.connect(panner); panner.connect(audio.destination); src.start();
    roar = { filter, gain, panner };
  }
  const now = audio.currentTime; const on = state.sound ? level : 0;  // it rises as it nears
  roar.gain.gain.setTargetAtTime(0.55 * on, now, 0.35); roar.filter.frequency.setTargetAtTime(160 + 320 * on, now, 0.35);
  roar.panner.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), now, 0.2);
}
// A short cue of what the open animal takes part in or hears (the same rule as words): a boop when
// two that court bear young, a pop for one born alone, a clang for a bite on a guard. Quieter with
// distance within its hearing range, panned by direction; none beyond it.
function cue(kind, x, y, who = [], reach = 1) {
  if (!state.sound || !audio) return;
  const me = state.snapshot && state.snapshot.animals.find((a) => a.uid === state.selected); if (!me) return;
  const d = Math.hypot(x - me.x, y - me.y); const H = me.hearing || hearingOf(me.uid);
  const level = who.includes(me.uid) ? 1 : Math.max(0, 1 - d / (H * reach)); if (level <= 0.03) return;
  const pan = audio.createStereoPanner(); pan.pan.value = who.includes(me.uid) ? 0 : Math.max(-0.9, Math.min(0.9, -Math.sin(Math.atan2(y - me.y, x - me.x) - me.heading)));
  const out = audio.createGain(); out.gain.value = 0.3 * level; out.connect(pan); pan.connect(audio.destination);
  const t0 = audio.currentTime + 0.01;
  const tone = (type, f0, f1, at, len, vol) => {
    const o = audio.createOscillator(); const g = audio.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t0 + at); o.frequency.exponentialRampToValueAtTime(f1, t0 + at + len);
    g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(vol, t0 + at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + at + len);
    o.connect(g); g.connect(out); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
  };
  if (kind === 'boop') { tone('sine', 520, 300, 0, 0.16, 1); tone('sine', 660, 420, 0.13, 0.2, 0.8); }
  else if (kind === 'pop') tone('triangle', 900, 1400, 0, 0.08, 0.8);
  else if (kind === 'hoof') { tone('sine', 85, 45, 0, 0.14, 1); tone('sine', 80, 42, 0.16, 0.14, 0.8); }  // a beast's hoofbeats, low
  else if (kind === 'clang') { tone('square', 1600, 1500, 0, 0.25, 0.25); tone('sine', 2400, 2300, 0, 0.35, 0.4); tone('sine', 3700, 3600, 0, 0.18, 0.2); }
  else if (kind === 'bonk') { tone('triangle', 420, 150, 0, 0.13, 1); tone('square', 190, 90, 0, 0.06, 0.25); }  // a hollow knock
  else if (kind === 'smooch') { tone('sine', 1300, 2600, 0, 0.06, 0.7); tone('sine', 900, 480, 0.06, 0.09, 0.6); }  // a kiss, then a pop
  else if (kind === 'wahwah') { tone('triangle', 311, 294, 0, 0.32, 0.6); tone('triangle', 294, 262, 0.34, 0.32, 0.6); tone('triangle', 262, 196, 0.68, 0.7, 0.6); }  // a sad trombone
  else if (kind === 'boing') {  // a spring: a sweep up with a wobble
    const o = audio.createOscillator(); const g = audio.createGain(); const lfo = audio.createOscillator(); const depth = audio.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t0); o.frequency.exponentialRampToValueAtTime(520, t0 + 0.38);
    lfo.frequency.value = 17; depth.gain.value = 45; lfo.connect(depth); depth.connect(o.frequency);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
    o.connect(g); g.connect(out); o.start(t0); lfo.start(t0); o.stop(t0 + 0.47); lfo.stop(t0 + 0.47);
  }
}
window.wildCue = cue;  // for the checks
const PITCH = [392.0, 493.9, 587.3, 784.0];
function playCall(notes, loud, uid, x, y, force, heard = null) {
  if (!state.sound && !force) return;
  if (!force) state.blipsPlayed = (state.blipsPlayed || 0) + 1;
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  const a = state.snapshot && state.snapshot.animals.find((v) => v.uid === uid);
  const size = a ? a.size : 1; const step = state.speed >= 1000 ? 0.09 : 0.2 / Math.max(state.speed, 0.5);
  const pan = audio.createStereoPanner ? audio.createStereoPanner() : null;
  if (pan && heard) pan.pan.value = heard.pan;
  else if (pan && x !== null && state.ground) pan.pan.value = Math.max(-1, Math.min(1, ((x - y) / (state.ground.width + state.ground.height)) * 2));
  const out = audio.createGain(); out.gain.value = 0.16 * (0.4 + loud) * (heard ? heard.gain : 1);
  if (pan) { out.connect(pan); pan.connect(audio.destination); } else out.connect(audio.destination);
  const t0 = audio.currentTime + 0.02;
  notes.forEach((note, i) => {
    const f = PITCH[note] * (1.5 - 0.5 * size); const o = audio.createOscillator(); const g = audio.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.94, t0 + i * step); o.frequency.exponentialRampToValueAtTime(f, t0 + i * step + 0.03);
    g.gain.setValueAtTime(0, t0 + i * step); g.gain.linearRampToValueAtTime(1, t0 + i * step + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + i * step + step * 0.92);
    o.connect(g); g.connect(out); o.start(t0 + i * step); o.stop(t0 + i * step + step);
  });
}

// -- charts ---------------------------------------------------------------------------------------

const SERIES = ['63,193,165', '125,183,255', '154,160,171'];
function chart(id, lines, opts = {}) {
  const c = $(id); const k = c.getContext('2d'); const W = c.width, H = c.height; k.fillStyle = '#0d1119'; k.fillRect(0, 0, W, H);
  const all = lines.flatMap((l) => l.values.filter((v) => v !== null && isFinite(v)));
  if (!all.length) return; let lo = opts.lo ?? Math.min(...all), hi = opts.hi ?? Math.max(...all); if (hi - lo < 1e-9) { hi = lo + 1; }
  const n = Math.max(...lines.map((l) => l.values.length)); const X = (i) => 30 + (W - 36) * (n > 1 ? i / (n - 1) : 0), Y = (v) => H - 14 - (H - 24) * (v - lo) / (hi - lo);
  k.fillStyle = '#8b94a7'; k.font = '9px system-ui'; k.fillText(fmt(hi), 2, 12); k.fillText(fmt(lo), 2, H - 12);
  if (opts.mark !== undefined) { k.strokeStyle = 'rgba(255,255,255,.3)'; k.setLineDash([4, 3]); k.beginPath(); k.moveTo(30, Y(opts.mark)); k.lineTo(W - 6, Y(opts.mark)); k.stroke(); k.setLineDash([]); }
  for (const l of lines) {
    if (l.band) { k.fillStyle = `rgba(${l.colour},.16)`; k.beginPath(); l.values.forEach((v, i) => k.lineTo(X(i), Y(v + l.band[i]))); for (let i = l.values.length - 1; i >= 0; i--) k.lineTo(X(i), Y(l.values[i] - l.band[i])); k.fill(); }
    k.strokeStyle = `rgb(${l.colour})`; k.lineWidth = 1.6; k.beginPath(); let pen = false;
    l.values.forEach((v, i) => { if (v === null || !isFinite(v)) { pen = false; return; } if (pen) k.lineTo(X(i), Y(v)); else { k.moveTo(X(i), Y(v)); pen = true; } }); k.stroke();
  }
}
const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

function fillGenePick() {
  if (!DEV) return;  // (the charts are the developer page's)
  const pick = $('gene-pick'); if (pick.options.length) return;
  for (const g of state.genes) { const o = document.createElement('option'); o.value = o.textContent = g.name; pick.appendChild(o); }
  pick.value = 'size'; pick.addEventListener('change', drawCharts);
}

function drawCharts() {
  if (!DEV) return;  // (the charts are the developer page's)
  const h = state.history; if (!h.length) return;
  chart('chart-pop', [0, 1, 2].map((m) => ({ colour: SERIES[m], values: h.map((r) => r.by_mind[m]) })).filter((l) => l.values.some((v) => v > 0)), { lo: 0 });
  chart('chart-food', [0, 1, 2].map((m) => ({ colour: SERIES[m], values: h.map((r) => (r.counts.moments[m] ? r.counts.income[m] / r.counts.moments[m] : null)) })).filter((l) => l.values.some((v) => v !== null)), { lo: 0 });
  const name = $('gene-pick').value; const gene = state.genes.find((g) => g.name === name);
  chart('chart-gene', [{ colour: '242,193,78', values: h.map((r) => (r.genes ? r.genes[name][0] : null)), band: h.map((r) => (r.genes ? r.genes[name][1] : 0)) }], { mark: gene ? gene.start : undefined });
  const perMinute = 60 / (state.rules.dt * 25);
  chart('chart-calls', [{ colour: '242,193,78', values: h.map((r) => r.counts.calls.reduce((s, v) => s + v, 0) * perMinute) },
    { colour: '63,193,165', values: h.map((r) => r.counts.births * perMinute) },
    { colour: '229,72,77', values: h.map((r) => Object.values(r.counts.deaths).reduce((s, v) => s + v, 0) * perMinute) }], { lo: 0 });
  const two = h.some((r) => r.by_species && r.by_species[1] > 0); state.speciesShown = two;  // two species: grazers and hunters over time
  $('species-head').hidden = $('chart-species').hidden = !two;
  if (two) chart('chart-species', [{ colour: '63,193,165', values: h.map((r) => (r.by_species ? r.by_species[0] : null)) }, { colour: '229,72,77', values: h.map((r) => (r.by_species ? r.by_species[1] : null)) }], { lo: 0 });
  const last = h[h.length - 1]; $('pop-sub').textContent = `generation ${(last.generation || 0).toFixed(1)}`;
}

// -- controls --------------------------------------------------------------------------------------

$('play').addEventListener('click', () => {
  state.playing = !state.playing; $('play').textContent = state.playing ? 'Pause' : 'Play';
  if (engine) engine.control({ playing: state.playing });
});
for (const b of document.querySelectorAll('#speeds button')) b.addEventListener('click', () => {
  state.speed = Number(b.dataset.speed); for (const o of document.querySelectorAll('#speeds button')) o.setAttribute('aria-pressed', String(o === b));
  if (engine) engine.control({ speed: state.speed >= 1000 ? 0 : state.speed });
});
$('fast').addEventListener('click', () => {
  state.fast = !state.fast; $('fast').setAttribute('aria-pressed', String(state.fast));
  $('fast').textContent = state.fast ? 'Show the world' : 'Fast-forward';
  $('world-wrap').classList.toggle('fast', state.fast);
  if (engine) engine.control({ speed: state.fast || state.speed >= 1000 ? 0 : state.speed });
});
// sound turns on with the visitor's first click (a browser lets a page play only after one)
// the visitor's page: a speaker icon; the choice is kept in this browser (a browser lets a page
// play only after a click, so a kept "on" starts with the first click as before)
const SPEAKER = '<svg viewBox="0 0 16 16" aria-hidden="true" class="speaker"><path d="M2.5 6h2.5l3.5-3v10L5 10H2.5z" fill="currentColor"/>'
  + '<path class="waves" d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'
  + '<path class="cross" d="M11 6l3.5 4M14.5 6L11 10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
function keptSound() { try { return localStorage.getItem('wild.sound'); } catch { return null; } }
function setSound(on, remember) {
  state.sound = on; $('sound').setAttribute('aria-pressed', String(on));
  if (DEV) $('sound').textContent = on ? '🔊 Sound: on' : '🔇 Sound: off';
  else { $('sound').innerHTML = `${SPEAKER}<span>Sound</span>`; $('sound').classList.toggle('muted', !on); }
  if (on) { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); }
  else if (audio) audio.suspend();
  if (remember) { try { localStorage.setItem('wild.sound', on ? '1' : '0'); } catch { /* a private window */ } }
}
if (keptSound() === '0') state.soundChosen = true;  // kept off: no sound until the button turns it on
setSound(false);
document.addEventListener('pointerdown', (e) => {
  if (!state.soundChosen && !$('sound').contains(e.target)) setSound(true);
}, { once: true });
$('sound').addEventListener('click', () => { state.soundChosen = true; setSound(!state.sound, true); });
mic = mountMic({
  state, slot: $('sound'), edit, story: (line) => { story.add(line); if (minimal) minimal.caption(line); },
  audio: () => { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); return audio; },
  // a world of this tab that plays here: not a replay, not a world on a remote server
  local: () => !!(state.opened && !player && !state.playback && engine && !(engine instanceof Native)
    && (!minimal || ((window.wildMinimal && window.wildMinimal.current()) || {}).where === 'browser')),
  focus: () => { const b = canvas.getBoundingClientRect(); return groundAt({ clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }); },
  follows: (uid) => !!(view3d && view3d.on && state.selected === uid && ['follow', 'eyes', 'rays', 'map'].includes(view3d.mode)),
  onScreen: (uid) => {
    if (!(view3d && view3d.on)) return true;
    const p = view3d.screenOf(uid); const b = canvas.getBoundingClientRect();
    return !!p && p[0] >= b.left && p[0] <= b.right && p[1] >= b.top && p[1] <= b.bottom;
  },
  screenX: (uid) => { const p = view3d && view3d.on ? view3d.screenOf(uid) : null; const b = canvas.getBoundingClientRect(); return p ? ((p[0] - b.left) / b.width) * 2 - 1 : 0; },
});
$('flip').addEventListener('click', async () => {
  const now = state.snapshot.poison.slice(); now[1] = now[1] > 0 ? 0 : 4;
  await engine.control({ poison: now });
});
$('export').addEventListener('click', async () => {
  $('export').disabled = true;
  try {
    let bytes = await engine.exportFile(); if (mic && !player) bytes = mic.addTo(bytes);  // the words taught by the microphone
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const t = state.snapshot ? Math.floor(state.snapshot.seconds) : 0;
    a.download = `wild-${t}s.wild`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    state.exported = bytes.length;
  } catch (error) { setRuntime(`Export failed: ${error.message}`, 'bad'); } finally { $('export').disabled = false; }
});
$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try { await openWorld({ checkpoint: base64(await file.arrayBuffer()) }); if (engine.run && engine instanceof InTab) engine.run(); }
  catch (error) { fail(error.message); }
});
$('checkpoints').addEventListener('change', async (e) => {
  try {
    const preset = e.target.value.startsWith('preset:') ? state.presets.get(e.target.value.slice(7)) : null;
    if (preset) await openWorld({ seed: 1 + Math.floor(Math.random() * 1e6), rules: { ...preset.rules } });
    else if (e.target.value) await openWorld({ checkpoint: base64(await (await fetch(e.target.value, { cache: 'no-store' })).arrayBuffer()) });
    else await openWorld({ seed: 1 + Math.floor(Math.random() * 1e6) });
    if (engine instanceof InTab) engine.run();
  } catch (error) { fail(error.message); }
});

// -- headless runs on this machine (the native engine only) -------------------------------------------
// A run has one owner and one clock: Continue here takes a run into this page (its job waits),
// Send back gives it to a headless job again; world time, generations, wall time and the chart
// rows go on across both hand-overs.

function wallNow() { return (state.wall0 || 0) + (state.wallSince ? (performance.now() - state.wallSince) / 1000 : 0); }
// -- a run played back (player.js): its frames in place of the engine's world ----------------------

let player = null;
let beforePlay = null;  // the engine and the world the page showed before a run played

// what openWorld sets from an engine's opening, for a played run's opening (no hand: nothing to edit)
function openPlayed(opening) {
  forgetShapes(); if (speciesView) speciesView.reset(); director.reset(); story.reset();
  if (hand) $('tools').textContent = '';
  state.rate = {}; state.ground = opening.ground; state.rules = opening.rules; state.genes = opening.genes;
  state.actions = opening.actions; state.meta = opening.meta;
  state.history = []; state.selected = null; state.read = null; state.rings = []; state.pops = []; state.acts = [];
  state.tickMs = 1000 * state.rules.dt;
  layout(); buildGround();
  state.previous = null; state.snapshot = null;
  fillGenePick(); drawCharts();
  $('loading').hidden = true; state.opened = true;
  state.selectFirst = true;  // the first played frame opens an animal: its calls and what it hears sound
}

// a run's frames played in this page; `source` (player.js) names where its files are
async function playRun(source, atLive, barHost) {
  if (player) closePlayer(false);
  beforePlay = { engine, ground: state.ground, rules: state.rules, genes: state.genes, actions: state.actions, meta: state.meta,
    history: state.history, snapshot: state.snapshot, playing: state.playing };
  state.playback = true; state.playing = true; $('play').textContent = 'Pause';
  const was = engine;
  if (minimal) { if (mic) mic.stop(); if (was instanceof RustTab) was.dispose(); beforePlay.engine = null; }  // the visitor's page: the tab's world ends (kept by minimal.js first)
  else Promise.resolve().then(() => was && was.control({ playing: false })).catch(() => { /* an engine that is gone */ });
  for (const id of ['export', 'checkpoints']) $(id).disabled = true;
  player = new Player({ state, applySnapshot, onEvent, drawCharts, openPlayed, setRuntime,
    continueFrom, close: () => closePlayer(true), barHost, dev: DEV, onChapter: (c) => minimal && minimal.chapter(c) }, source);
  engine = player; window.wildPlayer = player;  // for the page's own checks
  await player.start(atLive);
}
function closePlayer(restore) {
  endVoices();  // the played run's voice ends with it
  if (!player) return;
  player.stop(); player = null; state.playback = false;
  const b = beforePlay; beforePlay = null; if (!b) return;
  engine = b.engine;
  if (!restore) return;
  for (const id of ['export', 'checkpoints']) $(id).disabled = false;
  forgetShapes(); director.reset(); story.reset();
  Object.assign(state, { ground: b.ground, rules: b.rules, genes: b.genes, actions: b.actions, meta: b.meta, history: b.history, previous: null });
  state.tickMs = 1000 * state.rules.dt; layout(); buildGround(); if (b.snapshot) applySnapshot(b.snapshot); fillGenePick(); drawCharts();
  state.playing = b.playing; $('play').textContent = state.playing ? 'Pause' : 'Play';
  engine.control({ playing: state.playing }).catch(() => {});
}
// "Continue from here": the played run's checkpoint opened in the engine the page had, to live on
async function continueFrom(bytes) {
  closePlayer(false);
  for (const id of ['export', 'checkpoints']) $(id).disabled = false;
  state.playing = true; $('play').textContent = 'Pause';
  await openWorld({ checkpoint: base64(bytes) });
  if (engine instanceof InTab) engine.run();
  setRuntime('The run goes on here from its checkpoint: the hand works on it', 'ok');
}

async function refreshRuns() {
  if (!(engine instanceof Native)) return;
  try {
    const { jobs } = await (await engine.get('/jobs')).json();
    const box = $('runs'); box.textContent = '';
    for (const j of jobs.slice(0, 14)) {
      const row = document.createElement('div'); row.className = 'run';
      const t = j.seconds ? `${(j.seconds / 60).toFixed(1)} world min` : 'starting';
      const wall = j.wall ? ` · ${(j.wall / 60).toFixed(0)} wall min` : '';
      row.innerHTML = `<span><b>${j.job}</b> <i>${j.state}${j.speed && j.state === 'running' ? ` · ${j.speed.toFixed(1)}x` : ''} · ${j.threads} thread${j.threads === 1 ? '' : 's'}</i></span><span class="acts"></span>` +
        `<span><i>${t}${wall} · ${j.alive ?? '–'} alive · generation ${j.generation ? j.generation.toFixed(1) : '0'}${j.changed && Object.keys(j.changed).length ? ' · branch' : ''}</i></span>` +
        (j.speed && j.ms_per_animal_moment ? `<span class="why">${j.speed.toFixed(1)}x: ${j.alive} animals × 5 decisions a second at about ${Math.round(j.ms_per_animal_moment)} ms each, on ${j.threads} thread${j.threads === 1 ? '' : 's'}</span>` : '');
      if (j.ms_per_animal_moment) state.nativeMs = j.ms_per_animal_moment;
      const acts = row.querySelector('.acts');
      const add = (label, fn, title) => { const b = document.createElement('button'); b.textContent = label; b.title = title; b.onclick = fn; acts.appendChild(b); };
      const act = (what) => engine.post(`/jobs/${j.job}/${what}`, {}).then(refreshRuns).catch((e) => setRuntime(e.message, 'bad'));
      if (j.frames) {  // its frame log: played back at live, or from its start
        const local = { label: `${j.job} (this computer)`, file: (path) => `${NATIVE}/jobs/${j.job}/${path}` };
        if (j.state === 'running') add('Watch', () => playRun(local, true), 'Play this run as it goes, close to live (its frames)');
        add('Play', () => playRun(local, false), 'Play this run from its start: pause, speed, seek within what it has written');
      } else if (j.live && j.state === 'running') add('Watch', () => watchRun(j.job), 'Draw this run as it goes (a thinned view, every few seconds)');
      if (j.latest && state.holding !== j.job) add('Continue here', () => continueHere(j.job), 'Take the run into this page: its job waits, the page lives on from its newest state');
      if (j.state === 'running') add('Pause', () => act('pause'), 'Pause the job');
      if (j.state === 'paused') add('Resume', () => act('resume'), 'Resume the job');
      if (j.state === 'running' || j.state === 'paused') add('Stop', () => act('stop'), 'End the job; its files stay');
      if (j.state === 'running') {
        const pick = document.createElement('select'); pick.title = 'Brain threads: the run goes on from its newest state on this many';
        for (let n = 1; n <= (state.native.threads || 6); n++) { const o = document.createElement('option'); o.value = n; o.textContent = `${n} thr`; if (n === j.threads) o.selected = true; pick.appendChild(o); }
        pick.onchange = () => engine.post(`/jobs/${j.job}/threads`, { workers: Number(pick.value) }).then(refreshRuns).catch((e) => setRuntime(e.message, 'bad'));
        acts.appendChild(pick);
      }
      if (engine.runActions) engine.runActions(j, add);  // a cloud box's runs: Bring back
      add('Delete', () => { if (confirm(`Delete the run ${j.job} and its files?`)) act('delete'); }, 'End the job and remove its folder');
      box.appendChild(row);
    }
  } catch { /* the list waits for the next refresh */ }
}
async function continueHere(job) {
  state.watching = null; $('watching')?.remove();
  setRuntime(`Taking ${job} into this page…`, '');
  const got = await engine.post(`/jobs/${job}/handover`, {});
  engine.holdingRows = got.rows || [];
  await openWorld({ checkpoint: got.file });
  state.history = (got.rows || []).slice(-2000); drawCharts();
  state.holding = job; $('holding-run').textContent = `this page holds ${job}`; $('send-back').hidden = false;
  refreshRuns();
}
async function sendBack() {
  const job = state.holding; if (!job) return;
  $('send-back').disabled = true;
  try {
    const bytes = await engine.exportFile();
    const rows = state.history.filter((r) => r.engine === 'page' || r.fromPage);
    await engine.post(`/jobs/${job}/send_back`, { file: base64(bytes), rows, workers: Number($('run-threads').value) });
    state.holding = null; $('holding-run').textContent = ''; $('send-back').hidden = true;
    setRuntime(`${job} goes on headless`, 'ok'); refreshRuns();
  } catch (error) { setRuntime(`Could not send the run back: ${error.message}`, 'bad'); } finally { $('send-back').disabled = false; }
}
async function watchRun(job) {
  state.watching = job; state.opened = false;
  const tag = $('watching') || Object.assign(document.createElement('span'), { id: 'watching', className: 'watching' });
  tag.textContent = `watching ${job} · click to stop`; tag.onclick = () => { state.watching = null; tag.remove(); state.opened = true; };
  $('world-wrap').appendChild(tag);
  let rows = 0;
  while (state.watching === job) {
    try {
      const live = await (await engine.get(`/jobs/${job}/live`)).json();
      applySnapshot(live);
      const m = await (await engine.get(`/jobs/${job}/metrics?after=${rows}`)).json();
      if (rows === 0) state.history = [];
      rows = m.count; if (m.rows.length) { state.history.push(...m.rows); drawCharts(); }
    } catch { /* the run writes its view every few seconds */ }
    await sleep(1500);
  }
}
// the start dialog's rules over a scenario's: its map's size, its creatures (room for twice as many)
function dialogRules(preset) {
  const rules = {}; const base = (state.presets && state.presets.get(preset) || {}).rules || {};
  const size = Number($('run-size').value); if (size) { rules.width = size; rules.height = size; }
  const n = Number($('run-founders').value);
  if (n > 0) { rules.founders = n; rules.cap = Math.max(Number(base.cap || 0), 2 * n); }
  return rules;
}
$('evolve').addEventListener('click', async () => {
  $('evolve').disabled = true;
  try {
    const where = $('run-where').value;
    const minutes = Number($('run-minutes').value); const from = $('run-from').value;
    const body = { workers: Number($('run-threads').value), frames: 5, engine: state.native && state.native.brains === 'core' ? 'rust' : undefined };
    if (from) {
      body.preset = from; body.seed = Number($('run-seed').value) || 1; body.rules = dialogRules(from);
      if (minutes) body.world_seconds = minutes * 60; else body.open_ended = true;
    } else {
      const bytes = await engine.exportFile(); body.file = base64(bytes);
      if (minutes) body.world_seconds = (state.snapshot.seconds || 0) + minutes * 60; else body.open_ended = true;
    }
    const job = await engine.post('/jobs', body);
    setRuntime(`Started ${job.job} on ${job.workers} threads`, 'ok'); refreshRuns();
    if (where === 'watch') await playRun({ label: `${job.job} (this computer)`, file: (path) => `${NATIVE}/jobs/${job.job}/${path}` }, true);
  } catch (error) { setRuntime(`Could not start the run: ${error.message}`, 'bad'); } finally { $('evolve').disabled = false; }
});

$('send-back').addEventListener('click', sendBack);
function estimate() {  // what a new run would reach, from the brains' measured cost
  const threads = Number($('run-threads').value) || 1; const ms = state.nativeMs || 27;
  const animals = $('run-from').value ? 12 : (state.snapshot ? state.snapshot.animals.length : 12);
  const times = threads * 1000 / (ms * animals * 5);
  $('estimate').textContent = `about ${times >= 10 ? times.toFixed(0) : times.toFixed(1)}x real time with ${animals} animals on ${threads} thread${threads === 1 ? '' : 's'} (about ${Math.round(ms)} ms a decision); it slows as the population grows`;
}
for (const id of ['run-threads', 'run-from']) $(id).addEventListener('change', estimate);
async function listPresets() {
  if (!(engine instanceof Native)) return;
  const most = state.native.threads || 6;
  for (let n = 1; n <= most; n++) { const o = document.createElement('option'); o.value = n; o.textContent = String(n); if (n === most) o.selected = true; $('run-threads').appendChild(o); }
  estimate(); setInterval(estimate, 5000);
  try {
    const { presets } = await (await engine.get('/presets')).json();
    for (const p of presets) { const o = document.createElement('option'); o.value = p.name; o.textContent = `new world: ${p.name}`; o.title = p.about; $('run-from').appendChild(o); }
  } catch { /* the list stays with this world */ }
}
setInterval(refreshRuns, 5000);

start().then(() => { if (DEV && typeof setupAws === 'function') setupAws(); });  // (the developer page's runs)
