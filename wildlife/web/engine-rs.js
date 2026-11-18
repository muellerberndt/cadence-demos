// The page's engine in this tab, in WebAssembly: the world and its moments in one worker
// (world-rs.js), the animals' minds in brain workers (herd-rs.js), each brain's moment in the
// Cadence native core, all of it the crate core/ built to WebAssembly. One Pyodide worker
// (maker-rs.js) makes worlds, the founders' and the newborns' minds, population files and a hand's
// edits; no moment runs in Python. The address chooses it with ?engine=rs; ?brains=N sets the
// brain workers (0: the minds live in the world's worker), ?births=late lets a newborn wait for
// its mind while the world goes on.

async function checked(url, expected) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status}).`);
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error(`Integrity check failed for ${url.pathname}.`);
  return bytes;
}

class Caller {  // calls to a worker, answered by id
  constructor(worker, onOther) {
    this.w = worker; this.id = 0; this.waiting = new Map();
    worker.onmessage = ({ data }) => {
      const p = data.id !== undefined && this.waiting.get(data.id);
      if (!p) { onOther(data); return; }
      this.waiting.delete(data.id);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
    };
  }
  call(op, payload = {}, transfer = []) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.w.postMessage({ id, op, ...payload }, transfer); });
  }
}

export class RustTab {
  // `page`: the page's own hands (state, params, PACK, onEvent, applySnapshot, showClock,
  // drawCharts, showRate, wallNow, fail, unbase64, status)
  constructor(page) {
    this.name = 'in this tab'; this.page = page; this.marks = []; this.started = false;
    this.world = { call: (command, payload) => (command === 'edit' ? this.w.call('edit', { change: payload }) : Promise.reject(new Error(command))) };
    window.wildEngine = this; page.state.engineStats = () => this.stats();  // for the page's own checks
  }

  async init() {
    const { state, params, PACK, status } = this.page;
    const manifest = state.manifest;
    if (!manifest.tab) throw new Error('This pack holds no WebAssembly engine: run tools/pack.py with kernel/tab built.');
    status('Loading the WebAssembly engine…');
    const module = await WebAssembly.compile(await checked(new URL(manifest.tab.wasm, PACK), manifest.tab.wasm_sha256));
    const cores = navigator.hardwareConcurrency || 4;
    const asked = params.get('brains');
    this.brains = asked !== null && asked !== '' ? Math.max(0, Number(asked)) : Math.max(1, Math.min(8, cores - 1));
    const world = new Worker(new URL('world-rs.js', import.meta.url), { type: 'module' });
    this.workers = [world];  // every worker of this engine, ended by dispose()
    this.w = new Caller(world, (data) => this.onWorld(data));
    world.onerror = (e) => this.page.fail(`The world worker failed: ${e.message || e}`);
    // the page's Python (maker-rs.js: population files, a hand's edits, the panel's reading until
    // the crate gives them), started the first time the world worker asks for it
    const toMaker = new MessageChannel();
    this.startPython = () => {
      if (this.maker) return;
      this.maker = new Worker(new URL('maker-rs.js', import.meta.url), { type: 'module' }); this.workers.push(this.maker);
      this.maker.onmessage = ({ data }) => {
        if (data.error) this.page.fail(`The page's Python failed: ${data.error}`);
        else if (data.ready) this.python = data.ready;
      };
      this.maker.onerror = (e) => this.page.fail(`The Python worker failed: ${e.message || e}`);
      this.maker.postMessage({ op: 'init', pack: PACK, port: toMaker.port2 }, [toMaker.port2]);
    };
    if (params.get('python') === 'eager') this.startPython();
    const herdPorts = [];
    this.herds = [];
    for (let i = 0; i < this.brains; i++) {
      const h = new Worker(new URL('herd-rs.js', import.meta.url), { type: 'module' }); this.workers.push(h);
      const c = new MessageChannel();
      const ready = new Promise((resolve) => { h.onmessage = ({ data }) => { if (data.ready) resolve(); }; });
      h.onerror = (e) => this.page.fail(`A brain worker failed: ${e.message || e}`);
      h.postMessage({ op: 'init', module, port: c.port2 }, [c.port2]);
      herdPorts.push(c.port1); this.herds.push(ready);
    }
    await Promise.all(this.herds);
    // the Python's defaults a new world's rules are given over, and the page's lists
    const defaults = manifest.tab.defaults ? new TextDecoder().decode(await checked(new URL(manifest.tab.defaults.file, PACK), manifest.tab.defaults.sha256)) : '';
    // each starting brain's state, for the crate to make newborns' minds from (tools/build_tab.py)
    const lines = {};  // the starting brain a new world's founders come of (the pack's first), as the page opens worlds
    const first = (manifest.instincts || [])[0];
    const one = first && (manifest.tab.lines || {})[first.file];
    if (one && params.get('instinct') !== 'none') lines[first.file] = await checked(new URL(one.state, PACK), one.sha256);
    await this.w.call('init', { module, maker: toMaker.port1, herds: herdPorts, births: params.get('births') || 'exact', makers: params.get('makers') || 'herds', overlap: params.get('overlap') !== '0',
      late: Number(params.get('late') || 25), lines, defaults, pack: PACK, instincts: manifest.instincts || [] },
    [toMaker.port1, ...herdPorts, ...Object.values(lines)]);
    this.label = `WebAssembly in this tab · ${this.brains || 1} brain ${this.brains > 1 ? 'workers' : 'worker'}`;
  }

  async open(payload) {
    const { state, params, unbase64 } = this.page;
    const lines = params.get('instinct') === 'none' ? [] : (state.manifest.instincts || []);
    let checkpoint = null;
    const plain = { ...payload };
    if (payload.checkpoint) { checkpoint = unbase64(payload.checkpoint).buffer; delete plain.checkpoint; }
    else plain.instinct_files = lines.slice(0, 1).map((l) => l.file);
    this.marks = [];
    const opening = await this.w.call('open', { payload: plain, checkpoint }, checkpoint ? [checkpoint] : []);
    await this.control({ playing: state.playing, speed: state.fast || state.speed >= 1000 ? 0 : state.speed });
    return opening;
  }

  async control(c) {
    if (this.disposed) return null;
    const { state } = this.page;
    if ('speed' in c) this.marks = [];
    const out = await this.w.call('control', { control: { ...c, draw: !state.fast } });
    return out;
  }

  async read(uid) { return this.w.call('read', { uid }); }
  // a word an animal says, its samples made in the crate (wild.voice.say: the voice the event
  // names, the speaker's uid its seed), kept on the event so it is made once
  async say(e) {
    if (!e.pcm) Object.assign(e, await this.w.call('say', { notes: e.notes, voice: e.voice || {}, seed: Number(e.uid ?? 0) }));
    return e;
  }
  async rays(uid) { return this.w.call('rays', { uid }); }
  async stats() { return this.w.call('stats'); }
  async digest() { return this.w.call('digest'); }
  async rename(k, name) { return this.w.call('rename', { k, name }); }  // a lineage's name, from the next frame on

  // a sample of this world as a species file (.species; world-rs.js speciesFile)
  async exportSpecies(options) { return new Uint8Array(await this.w.call('species', { options })); }

  async exportFile() {
    const file = await this.w.call('export', { note: { engine: 'page', wall_seconds: Math.round(this.page.wallNow() * 100) / 100 } });
    return new Uint8Array(file);
  }

  run() { this.started = true; }

  // the engine ended: its world worker, its brain workers and the page's Python terminated, their
  // WebAssembly memory with them (a world left: its state is in its file, or gone)
  dispose() {
    this.disposed = true;
    for (const w of this.workers || []) { try { w.terminate(); } catch { /* gone already */ } }
    this.workers = []; this.maker = null;
    if (this.w) for (const p of this.w.waiting.values()) p.reject(new Error('the world was closed'));
    if (window.wildEngine === this) window.wildEngine = null;
  }  // the world worker runs its moments from the moment a world opens

  // what the world worker sends on its own: a frame (the snapshot, the events, chart rows), or
  // the clock alone while the page fast-forwards
  onWorld(data) {
    const { state, onEvent, applySnapshot, showClock, drawCharts, showRate, wallNow, fail } = this.page;
    if (data.kind === 'failed') { fail(data.error); return; }
    if (state.playback) return;  // a run plays in this world's place (player.js)
    if (data.kind === 'python') { this.startPython(); return; }
    if (data.kind !== 'frame' || !state.opened) return;
    for (const e of data.events) onEvent(e);
    if (data.snapshot) applySnapshot(JSON.parse(data.snapshot)); else showClock(data.tick);
    if (data.rows.length) {
      for (const row of data.rows) { row.engine = 'page'; row.wall = { seconds: Math.round(wallNow() * 100) / 100 }; }
      state.history.push(...data.rows); if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000); drawCharts();
    }
    const now = performance.now();
    if (!this.marks.length || now - this.marks[this.marks.length - 1][0] > 100) this.marks.push([now, data.tick, data.decisions]);
    while (this.marks.length > 30) this.marks.shift();
    if (this.marks.length > 4) {
      const [t0, m0, d0] = this.marks[0], [t1, m1, d1] = this.marks[this.marks.length - 1]; const span = (t1 - t0) / 1000;
      const alive = Math.max(1, data.alive);
      state.rate = { times: (m1 - m0) * state.rules.dt / span, moments_a_second: (m1 - m0) / span, decisions_each: (d1 - d0) / span / alive,
        decision_interval: (m1 - m0) * state.rules.dt / Math.max((d1 - d0) / alive, 1e-9) };
      showRate();
    }
  }
}
