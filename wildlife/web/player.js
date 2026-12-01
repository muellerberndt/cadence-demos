// A run played back from its frame log (wild/framelog.py): a headless run's frames, from this
// Mac's engine (a local run) or from S3 through the page server (a world on a cloud box), fetched
// as the run writes them and played like a streaming video: play and pause on the page's own
// controls, a timeline of the run's frames with the part fetched, seek anywhere on it, and "live".
// Watched live it plays at the run's own speed, a few seconds behind its newest frame; seeked
// back it plays at the page's speed. The run's frames are a window (its newest two world hours, an
// remote world): the player fetches the chunks from where it plays, ahead of it, and lets go of those
// far behind. The Story and the Director read the played events; "Continue from here" (the
// developer page) opens the nearest checkpoint to live on with a hand.
//
// `source`: { label, file(path) -> URL of a file of the run (frames/index.json, frames/c000000.z,
// checkpoint-*.wild), status() -> what the run's box says (a remote run), aws }.
// `page`: the page's hands { state, applySnapshot, onEvent, drawCharts, openPlayed, setRuntime,
// continueFrom, close, barHost (an element for the timeline), dev }.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const text = (v) => JSON.stringify(v);

// a frame back from its record and the frame before it in the chunk (framelog.decode)
export function decodeFrame(record, prev) {
  if (record.w) return record.w;
  const d = record.d;
  const kept = new Set(d.k);
  const before = new Map((prev.animals || []).map((a) => [a.uid, a]));
  const order = d.o || (prev.animals || []).map((a) => a.uid);
  const changed = new Map(d.a.map((a) => [a.uid, a]));
  const animals = order.map((uid) => {
    const c = changed.get(uid);
    if (c && c.n) { const { n, ...a } = c; return a; }
    const a = { ...before.get(uid) };
    if (c) { for (const k of c['x-'] || []) delete a[k]; for (const [k, v] of Object.entries(c)) if (k !== 'x-') a[k] = v; }
    return a;
  });
  const frame = {};
  for (const k of Object.keys(prev)) if (k !== 'animals' && kept.has(k)) frame[k] = prev[k];
  for (const [k, v] of Object.entries(d)) if (k !== 'k' && k !== 'a' && k !== 'o') frame[k] = v;
  frame.animals = animals;
  return frame;
}

// A chunk's frames, each read when it is first asked for: its record parsed, its frame made from
// the one before (in order), so a chunk costs a little at each frame played rather than all at
// once when the playhead reaches it. A frame's brain readings (``b``, evolve --brain-reads: written
// last on its line) stay text until read (`brains`); `hasB` says a frame has them.
export async function readChunk(bytes) {
  const lines = new TextDecoder().decode(await inflate(bytes)).split('\n').filter(Boolean);
  const recs = new Array(lines.length), snaps = new Array(lines.length), brains = new Array(lines.length);
  const cut = lines.map((l) => l.lastIndexOf(',"b":{"'));
  const rec = (j) => recs[j] || (recs[j] = JSON.parse(cut[j] < 0 ? lines[j] : `${lines[j].slice(0, cut[j])}}`));
  const snap = (j) => {
    if (snaps[j]) return snaps[j];
    let i = j; while (i > 0 && !snaps[i - 1]) i--;
    for (; i <= j; i++) snaps[i] = decodeFrame(rec(i).s, i > 0 ? snaps[i - 1] : null);
    return snaps[j];
  };
  const brainsOf = (j) => (cut[j] < 0 ? null : brains[j] || (brains[j] = JSON.parse(lines[j].slice(cut[j] + 5, -1))));
  return lines.map((line, j) => ({
    t: Number(/^\{"t":(-?\d+)/.exec(line)[1]), hasB: cut[j] >= 0,
    get e() { return rec(j).e || []; }, get r() { return rec(j).r || []; }, get s() { return snap(j); }, get b() { return brainsOf(j); },
  }));
}

export class Player {
  constructor(page, source) {
    this.page = page; this.src = source; this.name = 'player';
    this.index = null; this.opening = null; this.chunks = new Map(); this.decoded = new Map(); this.inflight = new Set();
    this.head = 0; this.applied = -1; this.stopped = false; this.waiting = false; this.status = null;
    this.following = false; this.fetched = 0; this.wall = 0;
  }

  // -- the run's files ---------------------------------------------------------------------------
  async json(path) { const r = await fetch(this.src.file(path), { cache: 'no-store' }); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); }
  async bytes(path) {
    const r = await fetch(this.src.file(path), { cache: 'no-store' }); if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.status === 204 ? null : new Uint8Array(await r.arrayBuffer());  // 204: a chunk the run lost (its box went before it was copied)
  }

  get dt() { return (this.index && this.index.dt) || 0.2; }
  list() { return (this.index && this.index.chunks) || []; }
  first() { const c = this.list()[0]; return c ? c.first * this.dt : 0; }  // the run's oldest frame kept
  end() { const l = this.list(); return l.length ? l[l.length - 1].last * this.dt : 0; }  // its newest frame
  chunkSeconds() { const c = this.list()[0]; return c ? Math.max(this.dt, (c.last - c.first + 1) * this.dt) : 10; }
  ended() { return !!(this.index && this.index.done); }
  done() { return this.ended() && this.list().every((c) => this.chunks.has(c.n)); }
  // the fetched stretch from the chunk at `sec` on, without a hole: its last second
  edge(sec = this.head) {
    const l = this.list(); let i = this.at(sec); if (i < 0) return sec; let t = sec;
    for (; i < l.length && this.chunks.has(l[i].n); i++) t = l[i].last * this.dt;
    return t;
  }
  at(sec) {  // the place in the list of the chunk holding world second `sec` (or the last before it)
    const l = this.list(); const t = sec / this.dt + 1e-6; let lo = 0, hi = l.length - 1, best = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (l[m].first <= t) { best = m; lo = m + 1; } else hi = m - 1; }
    return best;
  }
  last() { return this.edge(); }  // what is fetched ahead of the playhead (the page's checks read it)
  // the speed the run lives at: the one asked of the box, or (as fast as it goes) the measured one
  runSpeed() { const i = this.index || {}; const got = Math.max(0.2, i.speed || 1); return i.asked > 0 ? Math.min(i.asked, got * 1.05) : got; }
  lagWanted() { return 1.5 * this.chunkSeconds() + 4 * this.runSpeed(); }  // live: this far behind the newest frame

  async start(atLive) {
    this.bar();
    while (!this.stopped && !this.opening) {  // a run on a box: its files come once the box runs
      try {
        const opening = await this.json('frames/opening.json');
        const index = opening.pending ? null : await this.json('frames/index.json');
        if (opening.pending || !index || index.pending || !(index.chunks || []).length) throw new Error('not yet');
        this.opening = opening; this.index = index;
      } catch { await this.tell(); await sleep(2000); }
    }
    if (this.stopped) return;
    this.page.openPlayed(this.opening);
    this.following = !!atLive && !this.ended();
    this.head = this.following ? Math.max(this.first(), this.end() - this.lagWanted()) : this.first();
    this.fetchLoop();
    this.wall = performance.now();
    this.loop();
  }

  async tell() {  // what the box says while the run has written nothing yet
    if (!this.src.status) { this.tellNote('waiting for the run\'s first frames'); return; }
    try { this.status = await this.src.status(); this.tellNote(this.status.note || this.status.state || 'starting'); } catch { /* the next try */ }
  }

  // the chunks from the playhead on, a few at once, ahead by about a wall minute of playing; the
  // index again every second while the run goes on
  async fetchLoop() {
    let polled = 0;
    while (!this.stopped) {
      if (!this.ended() && performance.now() - polled > 900) {
        polled = performance.now();
        try { const index = await this.json('frames/index.json'); if (!index.pending && (index.chunks || []).length) this.index = index; } catch { /* the next poll */ }
        if (this.src.status) this.src.status().then((s) => { this.status = s; }, () => {});
      }
      const l = this.list(); const from = Math.max(0, this.at(this.head));
      const ahead = Math.max(6, Math.ceil(60 * Math.max(1, this.rate()) / this.chunkSeconds()));
      const want = [];
      for (let i = from; i < l.length && want.length < 6 && this.inflight.size + want.length < 8 && i < from + ahead; i++) if (!this.chunks.has(l[i].n) && !this.inflight.has(l[i].n)) want.push(l[i]);
      for (const c of want) {
        this.inflight.add(c.n);
        this.bytes(`frames/${c.file}?b=${c.bytes}`).then((bytes) => { this.chunks.set(c.n, { ...c, bytes, lost: !bytes }); this.fetched += bytes ? bytes.length : 0; },
          () => {}).finally(() => this.inflight.delete(c.n));
      }
      // let go of chunks far behind the playhead, and of those the run no longer lists
      const keepFrom = from - Math.ceil(1200 / this.chunkSeconds());
      // (a chunk written again after the run went on from a checkpoint on another box: its new one)
      const listed = new Map(l.map((c, i) => [c.n, [c, i]]));
      for (const [n, had] of [...this.chunks]) {
        const got = listed.get(n);
        if (!got || got[1] < keepFrom || got[0].first !== had.first || (had.lost ? false : got[0].bytes !== had.bytes.length)) { this.chunks.delete(n); this.decoded.delete(n); }
      }
      await sleep(want.length || this.inflight.size ? 40 : 250);
    }
  }

  async frames(n) {
    if (this.decoded.has(n)) return this.decoded.get(n);
    const c = this.chunks.get(n); if (!c) return null;
    if (!c.bytes) return [];  // a lost chunk: played over
    const got = readChunk(c.bytes);
    this.decoded.set(n, got);
    if (this.decoded.size > 4) this.decoded.delete(this.decoded.keys().next().value);
    return got;
  }

  // -- playing ------------------------------------------------------------------------------------
  rate() {  // world seconds a wall second
    const { state } = this.page;
    if (this.following) {  // at the run's speed, a little faster or slower to keep its distance
      const lag = this.end() - this.head; const want = this.lagWanted();
      return this.runSpeed() * (1 + 0.25 * Math.max(-1, Math.min(1, (lag - want) / want)));
    }
    let rate = state.speed >= 1000 ? Math.max(this.runSpeed(), 20) : state.speed || 1;
    // a replay's speed ramp: at its chapters (a few seconds before to some after) at most its own clock
    if (this.src.ramp && this.chapters().some((c) => this.head > c.t - 6 && this.head < c.t + 12)) rate = Math.min(rate, 1);
    return rate;
  }
  chapters() { return this.src.chapters || []; }
  nextChapter() {  // the first chapter after the playhead, a few seconds before it
    const c = this.chapters().find((x) => x.t > this.head + 4);
    if (c) { this.seek(Math.max(this.first(), c.t - 3)); if (this.page.onChapter) this.page.onChapter(c); }
    return c || null;
  }

  async loop() {
    while (!this.stopped) {
      const w = performance.now(); const step = Math.min(1, (w - this.wall) / 1000); this.wall = w;
      const { state } = this.page;
      if (state.playing && state.opened) {
        const edge = this.edge();
        const next = this.head + step * this.rate();
        this.waiting = next > edge && !(this.ended() && edge >= this.end() - 1e-6);
        this.head = Math.max(this.first(), Math.min(next, edge));
        if (this.ended() && this.head >= this.end() - 1e-6) this.following = false;
      }
      try { await this.show(this.head); } catch (error) { console.warn('the player could not show a frame', error); this.applied = -1; }
      this.drawBar();
      await sleep(30);
    }
  }

  // the frames up to `sec`: their events and rows given in order (none skipped while playing), the
  // newest one drawn
  async show(sec, jumped = false) {
    const l = this.list(); const i = this.at(sec); if (i < 0 || !this.chunks.has(l[i].n)) return;
    const n = l[i].n;
    const frames = await this.frames(n); if (!frames || !frames.length) return;
    const t = sec / this.dt;
    let k = -1; for (let j = 0; j < frames.length; j++) if (frames[j].t <= t + 1e-6) k = j;
    if (k < 0) return;
    const key = frames[k].t;
    if (key === this.applied) return;
    const { state, onEvent, applySnapshot, drawCharts } = this.page;
    if (!jumped && this.applied >= 0 && key > this.applied && key - this.applied < 2 * (l[i].last - l[i].first + 1)) {  // the events and rows of every frame since the last drawn
      const from = this.applied;
      const passed = [];
      for (const m of [i - 1, i]) { const fs = m >= 0 && this.chunks.has(l[m].n) ? await this.frames(l[m].n) : null; if (fs) for (const f of fs) if (f.t > from && f.t <= key) passed.push(f); }
      for (const f of passed) {
        for (const e of f.e) { try { onEvent(e); } catch (error) { console.warn('an event the page could not take', error); } }
        if (f.r.length) { state.history.push(...f.r); if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000); }
      }
      if (passed.some((f) => f.r.length)) drawCharts();
    }
    this.applied = key;
    // the brains as last read at or before this frame: this chunk's, else the one before's
    if (jumped || (this.brainAt && this.brainAt.t > key)) this.brainAt = null;
    let found = null; for (let j = 0; j <= k; j++) if (frames[j].hasB) found = frames[j];
    if (!found && !this.brainAt && i > 0 && this.chunks.has(l[i - 1].n)) {
      const before = await this.frames(l[i - 1].n); if (before) for (const f of before) if (f.hasB) found = f;
    }
    if (!found && !this.brainAt) found = frames.find((f) => f.hasB) || null;  // the cut's first seconds: its first reading
    if (found && (!this.brainAt || found.t >= this.brainAt.t || this.brainAt.t > key)) this.brainAt = { t: found.t, frame: found };  // its readings parsed when one is read
    applySnapshot(frames[k].s);
  }

  seek(sec) {
    this.head = Math.max(this.first(), Math.min(this.end(), sec)); this.applied = -1;
    this.following = !this.ended() && this.end() - this.head < this.lagWanted() * 1.5;
    this.show(this.head, true).catch(() => {});
  }
  live() { this.seek(this.end() - this.lagWanted()); this.following = !this.ended(); }

  async continueHere() {  // the nearest checkpoint at or before the playhead, opened to live on
    const t = this.head / this.dt;
    const cps = ((this.index && this.index.checkpoints) || []).filter((c) => c.tick <= t + 1e-6);
    const cp = cps.length ? cps[cps.length - 1] : ((this.index && this.index.checkpoints) || [])[0];
    if (!cp) { this.tellNote('the run has written no checkpoint yet'); return; }
    this.tellNote(`opening the checkpoint at ${(cp.tick * this.dt / 60).toFixed(1)} world min…`);
    const bytes = await this.bytes(cp.file);
    await this.page.continueFrom(bytes, cp);
  }

  // -- what the page asks of an engine ------------------------------------------------------------
  async control() { return {}; }
  async read(uid) {  // what the frame holds of an animal, with its brain where the run read it (evolve --brain-reads)
    const a = this.page.state.snapshot && this.page.state.snapshot.animals.find((v) => v.uid === uid); if (!a) return null;
    const names = (this.opening && this.opening.mind_names) || ['learner', 'frozen', 'random'];
    const all = this.brainAt && this.brainAt.frame.b; const brain = all && all[String(uid)];
    if (brain) return { mode: a.mode || '', ...brain, uid, played: true };
    return { uid, mind: names[a.mind] || 'learner', mode: a.mode || '', lessons: '–', surprise: 0, boredom: 0, neurons: 0, refusals: '–', played: true };
  }
  async rays() { return null; }
  async exportFile() {
    if (this.src.exportFile) return this.src.exportFile();
    throw new Error('a played run has no world here: Continue from here opens one');
  }
  stop() { this.stopped = true; if (this.el) this.el.remove(); }

  // -- the timeline -------------------------------------------------------------------------------
  tellNote(t) { this.note = t; if (this.el) this.el.querySelector('.player-note').textContent = t; }
  bar() {
    const el = this.el = document.createElement('div'); el.className = 'player-bar'; el.id = 'player-bar';
    el.innerHTML = '<div class="player-row"><b class="player-label"></b><span class="player-time"></span><span class="player-note"></span>'
      + (this.src.replay ? '<button type="button" class="player-next" title="Go to the next chapter">Next chapter</button>'
        : '<button type="button" class="player-live" title="Jump to the newest frames and follow them">Live</button>')
      + (this.page.dev ? '<button type="button" class="player-continue" title="Open the nearest checkpoint here and live on from it, with a hand">Continue from here</button>'
        + '<button type="button" class="player-close" title="Stop playing this run">Close</button>' : '') + '</div>'
      + '<div class="player-track" title="Click to go to that moment"><div class="player-buffer"></div><div class="player-head"></div></div>';
    el.querySelector('.player-label').textContent = this.src.label;
    if (this.src.replay) el.querySelector('.player-next').onclick = () => this.nextChapter();
    else el.querySelector('.player-live').onclick = () => this.live();
    if (this.page.dev) {
      el.querySelector('.player-continue').onclick = () => this.continueHere().catch((e) => this.tellNote(e.message));
      el.querySelector('.player-close').onclick = () => this.page.close();
    }
    const track = el.querySelector('.player-track');
    track.onclick = (ev) => {
      const r = track.getBoundingClientRect(); const [lo, hi] = this.span();
      this.seek(lo + (hi - lo) * (ev.clientX - r.left) / Math.max(1, r.width));
    };
    this.ticks = document.createElement('div'); this.ticks.className = 'player-ticks'; track.appendChild(this.ticks);
    (this.page.barHost || document.getElementById('world-wrap')).appendChild(el);
  }
  span() { const lo = this.first(); return [lo, Math.max(lo + 1, this.end())]; }
  drawBar() {
    if (!this.el) return;
    const [lo, hi] = this.span(); const w = (x) => (100 * Math.max(0, Math.min(1, (x - lo) / (hi - lo))));
    const buf = this.el.querySelector('.player-buffer'); const from = w(this.head); const to = w(this.edge());
    buf.style.left = `${from.toFixed(2)}%`; buf.style.width = `${Math.max(0, to - from).toFixed(2)}%`;
    this.el.querySelector('.player-head').style.left = `${from.toFixed(2)}%`;
    const m = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600); return h ? `${h}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const behind = this.end() - this.head;
    const where = this.src.replay ? `of ${m(this.end() - this.first())}` : this.ended() ? (this.head >= this.end() - 0.5 ? 'the end' : `${m(behind)} before the end`) : this.following ? 'live' : `${m(behind)} behind live`;
    this.el.classList.toggle('following', this.following);
    const marks = this.chapters().map((c) => `${c.t}`).join(',');
    if (this.ticks && marks !== this.ticksDrawn) {  // the chapters as ticks on the track, each titled
      this.ticksDrawn = marks; this.ticks.textContent = '';
      for (const c of this.chapters()) {
        const t = document.createElement('i'); t.style.left = `${w(c.t).toFixed(2)}%`; t.title = c.title;
        t.onclick = (ev) => { ev.stopPropagation(); this.seek(Math.max(this.first(), c.t - 3)); if (this.page.onChapter) this.page.onChapter(c); };
        this.ticks.appendChild(t);
      }
    }
    const at = this.src.replay ? m(this.head - this.first()) : m(this.head);
    this.el.querySelector('.player-time').textContent = `${at} · ${where}${this.waiting ? ' · buffering' : ''}`;
  }
}
