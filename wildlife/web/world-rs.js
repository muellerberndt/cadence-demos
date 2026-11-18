// The tab engine's world worker (engine-rs.js): the world held in the crate built to WebAssembly
// (core/src/tab.rs), its moments lived here as Sim.step lives them (wild/sim.py): the animals due
// sense, their minds decide in the brain workers (herd-rs.js, or the herd here with brains=0),
// World.decide, the step. Python (maker-rs.js) makes the worlds, the founders' and each newborn's
// mind, the population files and a hand's edits; no moment waits on it but a birth's.
//
// A newborn's mind is made at the moment it first comes due, its parents as the batch's order
// leaves them (births=exact, the Python's life: wild.core.decide), or beside the loop while the
// newborn waits for it (births=late, at most `late` moments; the world goes on meanwhile).
import { Core, unpack, list, text, int64s, pack, raw } from './named.js';
import { readWild, readZip, readNpy, writeNpy, writeZip, compactCore, expandCore, withUid, deflate } from './wildfile.js';

const encoder = new TextEncoder();
let core = null;
let tab = -1n;
let maker = null;
let herds = [];          // the brain workers' ports (callers); none: the minds live here
let load = [];           // minds a part holds
const where = new Map(); // uid -> part
const options = { births: 'exact', late: 25, makers: 'herds', overlap: true };  // makers, overlap: for the speed checks' before
const run = { opened: false, playing: true, speed: 1, draw: true, generation: 0, tickMs: 200, stopAt: 0 };
let events = [], rows = [], decisions = 0, tick = 0;
const composing = new Map(); // births=late: uid -> { since, done }
let lineStates = {};         // each starting brain's state (the pack's tab/lines), by its instinct's file
let crate = false;
let genesOf = [];            // each gene's range, for the checks
let defaults = null;         // the Python's defaults and the page's lists (the pack's tab/defaults.json)
let defaultsText = '';
let pythonAsked = false;     // the page's Python (maker-rs.js) is started where something needs it
let attached = null;         // the world (its generation) the Python holds the record of
let opened = { files: [], parts: null };  // the open world's starting brains (the pack's instincts) and parts
let written = null;          // what a population file of the open world holds beside the crate's: its starting brains (npz) and their states, its parts
let packBase = '', packInstincts = [];  // the pack, for a new world's starting brain in a file           // the world's lines are held here: newborns' minds are made in the crate
const time = { begin: 0, minds: 0, births: 0, finish: 0, frame: 0, moments: 0, waits: 0, born: 0, made_in_python: 0 };
let chain = Promise.resolve();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const channel = new MessageChannel();
const yielded = [];
channel.port1.onmessage = () => { const r = yielded.shift(); if (r) r(); };
const yieldNow = () => new Promise((r) => { yielded.push(r); channel.port2.postMessage(0); });

// one operation at a time on the world: a moment, an edit, a save
function exclusive(fn) { const p = chain.then(fn); chain = p.catch(() => {}); return p; }

// a call of the page's Python: the page starts it the first time (its own worker, Pyodide), and
// the Python holds the open world's record and its minds' objects before it answers
async function python(op, payload = {}, transfer = []) {
  if (!pythonAsked) { pythonAsked = true; self.postMessage({ kind: 'python' }); }
  if (op !== 'open' && attached !== run.generation) {
    const record = new TextDecoder().decode(check('wild_tab_record', core.take('wild_tab_record', tab)));
    await maker.call('attach', { record, files: opened.files, parts: opened.parts });
    attached = run.generation;
  }
  return maker.call(op, payload, transfer);
}

class Caller {  // calls over a port, answered by id
  constructor(port) {
    this.port = port; this.id = 0; this.waiting = new Map();
    port.onmessage = ({ data }) => {
      const p = this.waiting.get(data.id); if (!p) return;
      this.waiting.delete(data.id);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
    };
  }
  call(op, payload = {}, transfer = []) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.port.postMessage({ id, op, ...payload }, transfer); });
  }
}

function check(name, got) { if (got.code < 0) throw new Error(Core.error(name, got)); return got.bytes; }
const local = () => herds.length === 0;

// -- the minds: where each lives -------------------------------------------------------------------
async function adopt(uid, state) {
  const part = load.indexOf(Math.min(...load));
  load[part] += 1; where.set(uid, part);
  if (local()) {
    const code = core.give('wild_tab_adopt', new Uint8Array(state), tab, BigInt(part));
    if (code < 0) throw new Error(`the mind ${uid} refused (${code})`);
  } else {
    await herds[part].call('adopt', { state }, [state]);
    core.x.wild_tab_place(tab, BigInt(uid), BigInt(part));
  }
}

async function exportMind(uid) {
  if (local()) return check('wild_tab_export', core.take('wild_tab_export', tab, BigInt(uid))).buffer;
  return (await herds[where.get(uid)].call('export', { uid })).state;
}

// the minds of `uids` live this moment: each brain worker its own share, side by side
async function decide(uids, meanwhile = null) {
  if (!uids.length) return;
  if (local()) { if (core.give('wild_tab_live', int64s(uids), tab) < 0) throw new Error('the herd here refused'); return; }
  const shares = herds.map(() => []);
  for (const uid of uids) shares[where.get(uid)].push(uid);
  const asked = shares.map((share, part) => {
    if (!share.length) return null;
    const batch = check('wild_tab_batch', core.withInput('wild_tab_batch', int64s(share), tab)).buffer;
    return herds[part].call('decide', { batch }, [batch]);
  });
  if (meanwhile) meanwhile();  // the world worker's own work while the brain workers decide
  for (const answer of asked) {
    if (!answer) continue;
    const { replies } = await answer;
    if (core.give('wild_tab_reply', new Uint8Array(replies), tab) < 0) throw new Error('the replies refused');
  }
}

// an error told of a mind: its moment fails (`failed`: no mind could be made), or its reply
// carries the error (a newborn that could not inherit)
function tell(uid, error, failed) {
  if (!error && !failed) return;
  const [p, n] = core.put(encoder.encode(error || 'no mind'));
  try { core.x.wild_tab_tell(tab, BigInt(uid), p, n, failed ? 1 : 0); } finally { core.release(p, n); }
}

// a newborn's request (wild.sim.newcomer's arrays) from what the tab gives of it
function newcomer(b, prefix, k) {
  const genome = b[`${prefix}genome`]; const n = genome.shape[1];
  return { uid: list(b, `${prefix}uid`)[k], genome: Array.from(genome.data.slice(k * n, (k + 1) * n)),
    kind: list(b, `${prefix}kind`)[k], parent: list(b, `${prefix}parent`)[k], parent2: list(b, `${prefix}parent2`)[k],
    family: list(b, `${prefix}family`)[k], clone: Boolean(list(b, `${prefix}clone`)[k]), species: list(b, `${prefix}species`)[k],
    // v2: the share its inherited synapses move by (0 where the rule brain_mutation is off)
    brain_mutation: b[`${prefix}brain_mutation`] ? list(b, `${prefix}brain_mutation`)[k] : 0 };
}

// a newborn's request as the crate reads it (`born::birth_of`)
function request(r) {
  const i = (v) => ({ kind: 'i64', shape: [], data: [v] });
  return pack({ uid: i(r.uid), genome: { kind: 'f64', shape: [r.genome.length], data: r.genome }, kind: i(r.kind),
    parent: i(r.parent), parent2: i(r.parent2), clone: { kind: 'bool', shape: [], data: [r.clone] }, species: i(r.species),
    brain_mutation: { kind: 'f64', shape: [], data: [r.brain_mutation || 0] } });
}

// what the maker needs of a parent to make its mind beside its state (`Maker.born`'s infos)
function infoOf(uid) {
  const got = core.take('wild_tab_who', tab, BigInt(uid));
  if (got.code !== 0) return null;
  const b = unpack(got.bytes);
  return list(b, 'uid').length ? newcomer(b, '', 0) : null;
}

// newborns' minds, each with its parents' states as the batch's order leaves them (`parents`:
// [[uid, blob]...]), each adopted where the fewest minds are held: made in the crate from their
// line's starting brain (core/src/born.rs), or by the maker's Python where the crate does not
// make one (a hand's clone, a world without a starting brain). Gives the uids of those made.
async function make(items) {
  const began = performance.now();
  const made = [], rest = [];
  const onHerds = crate && !local() && options.makers === 'herds';
  if (onHerds) {  // each newborn made on the brain worker that will hold it, all at once
    const jobs = items.map((item) => {
      const part = load.indexOf(Math.min(...load));
      load[part] += 1; where.set(item.r.uid, part);
      return herds[part].call('born', { request: request(item.r).buffer, parents: item.parents.map(([p, blob]) => [p, blob]) })
        .then((got) => ({ item, part, got }));
    });
    for (const { item, part, got } of await Promise.all(jobs)) {
      if (got.unmade) { load[part] -= 1; where.delete(item.r.uid); rest.push(item); continue; }
      core.x.wild_tab_place(tab, BigInt(item.r.uid), BigInt(part));
      tell(item.r.uid, got.error, false);
      made.push(item.r.uid);
    }
  }
  for (const item of onHerds ? [] : items) {
    if (crate) {
      for (const [p, blob] of item.parents) core.give('wild_tab_parent', new Uint8Array(blob), tab, BigInt(p));
      const part = load.indexOf(Math.min(...load));
      const got = core.withInput('wild_tab_born', request(item.r), tab, local() ? 1 : 0, BigInt(part));
      if (got.code === 0) {
        load[part] += 1; where.set(item.r.uid, part);
        if (!local()) {
          const state = got.bytes.buffer;
          await herds[part].call('adopt', { state }, [state]);
          core.x.wild_tab_place(tab, BigInt(item.r.uid), BigInt(part));
        }
        made.push(item.r.uid);
        continue;
      }
      if (got.code !== -6) throw new Error(Core.error('wild_tab_born', got));
    }
    rest.push(item);
  }
  if (rest.length) {
    const blobs = [], at = new Map(), list_ = [];
    for (const { r, parents } of rest) {
      const refs = [];
      for (const [p, blob] of parents) {
        if (!at.has(blob)) { at.set(blob, blobs.length); blobs.push(blob); }
        refs.push([p, at.get(blob)]);
      }
      list_.push({ r, parents: refs, infos: parents.map(([p]) => infoOf(p)).filter(Boolean) });
    }
    const got = await python('born', { items: list_, blobs }, []);
    for (const [k, m] of got.made.entries()) {
      if (!m.made) { tell(m.uid, m.error, true); continue; }
      await adopt(m.uid, got.blobs[k]);
      tell(m.uid, m.error, false);
      made.push(m.uid);
    }
    time.made_in_python += rest.length;
  }
  time.births += performance.now() - began; time.born += items.length;
  return made;
}

// births=late: a newborn's mind made beside the loop, its parents as they are now
function startLate(r) {
  if (composing.has(r.uid)) return;
  const entry = { since: tick, done: null };
  entry.done = (async () => {
    const parents = [];
    for (const p of [r.parent, r.parent2]) if (where.has(p) && !parents.some(([q]) => q === p)) parents.push([p, await exportMind(p)]);
    if (!composing.has(r.uid)) return;  // it died, or the world changed
    composing.delete(r.uid);
    await make([{ r, parents }]);
  })();
  composing.set(r.uid, entry);
}

// -- one moment ------------------------------------------------------------------------------------
async function moment() {
  const late = options.births === 'late';
  if (late) {
    for (const [, c] of composing) if (tick - c.since >= options.late) { const w = performance.now(); await c.done; time.waits += performance.now() - w; }
  }
  let began = performance.now();
  const b = unpack(check('wild_tab_begin', core.take('wild_tab_begin', tab, late ? 1 : 0)));
  const uids = list(b, 'uid'), index = list(b, 'newcomer/index');
  time.begin += performance.now() - began;
  const newcomers = index.map((i, k) => ({ i, r: newcomer(b, 'newcomer/', k) }));
  if (late) for (const n of newcomers) startLate(n.r);
  if (uids.length) {
    began = performance.now();
    const fresh = late ? [] : newcomers.filter((n) => n.i >= 0).sort((a, b_) => a.i - b_.i);
    // each newborn's parents as the batch's order leaves them: before their own moment where
    // they come after it in the batch (or are not due), after it where they come before
    const pos = new Map(uids.map((u, i) => [u, i]));
    const before = new Map(), wants = [];
    for (const n of fresh) {
      const want = [];
      for (const p of [n.r.parent, n.r.parent2]) {
        if (!where.has(p) || want.some(([q]) => q === p)) continue;
        const when = (pos.has(p) ? pos.get(p) : uids.length) < n.i ? 'after' : 'before';
        if (when === 'before' && !before.has(p)) before.set(p, await exportMind(p));
        want.push([p, when]);
      }
      wants.push(want);
    }
    // a frame that is due is made while the brain workers decide (the world as the moment's
    // senses left it: the frame reads nothing they change), not after the moment
    await decide(uids.filter((u) => where.has(u)), run.frameDue ? () => { run.frameDue = false; run.posted = true; post(run.draw); } : null);
    time.minds += performance.now() - began;
    if (fresh.length) {
      const after = new Map(), items = [];
      for (const [k, n] of fresh.entries()) {
        const parents = [];
        for (const [p, when] of wants[k]) {
          if (when === 'after' && !after.has(p)) after.set(p, await exportMind(p));
          parents.push([p, when === 'after' ? after.get(p) : before.get(p)]);
        }
        items.push({ r: n.r, parents });
      }
      const newborn = await make(items);
      began = performance.now();
      await decide(newborn);
      time.minds += performance.now() - began;
    }
    decisions += uids.length;
  }
  began = performance.now();
  const f = unpack(check('wild_tab_finish', core.take('wild_tab_finish', tab)));
  time.finish += performance.now() - began;
  time.moments += 1;
  tick = list(f, 'tick')[0];
  const dead = list(f, 'dead'), parts = list(f, 'dead_part');
  if (dead.length) {
    dead.forEach((uid, k) => {
      if (where.has(uid)) { load[where.get(uid)] -= 1; where.delete(uid); }
      if (!local() && parts[k] >= 0) herds[parts[k]].call('drop', { uids: [uid] });
      composing.delete(uid);
    });
    if (pythonAsked) maker.call('drop', { uids: dead });
  }
  if (run.draw) {
    const happened = JSON.parse(text(f, 'events') || '[]');
    if (happened.length) { events.push(...happened); if (events.length > 400) events.splice(0, events.length - 200); }
  }
  if (f.row) rows.push(JSON.parse(text(f, 'row')));
}

function frame() {
  const began = performance.now();
  const got = core.take('wild_tab_frame', tab);
  time.frame += performance.now() - began;
  return new TextDecoder().decode(check('wild_tab_frame', got));
}

function post(withFrame) {
  const out = { kind: 'frame', tick, decisions, alive: where.size, rows, events: events.slice(-200) };
  if (withFrame) out.snapshot = frame();
  rows = []; events = [];
  self.postMessage(out);
}

// the world's moments as the wall clock and the speed ask
async function loop(generation) {
  let began = performance.now(), done = 0, speed = run.speed, shown = 0, yieldAt = performance.now();
  while (generation === run.generation) {
    if (!run.opened || !run.playing) { await sleep(40); began = performance.now(); done = 0; continue; }
    if (speed !== run.speed) { speed = run.speed; began = performance.now(); done = 0; }
    const now = performance.now();
    let due = speed === 0 ? done + 1 : Math.floor((now - began) / run.tickMs * speed);
    if (due - done > 4 * speed + 8) { began = now - (done + 1) * run.tickMs / speed; due = done + 1; }  // too far behind: no catching up
    if (due <= done) { await sleep(Math.max(1, Math.min(15, (began + (done + 1) * run.tickMs / speed) - now))); continue; }
    const showing = performance.now() - shown > (run.draw ? 33 : 250);
    run.frameDue = showing && !run.stopAt && options.overlap;
    run.posted = false;
    await exclusive(moment);
    if (generation !== run.generation) return;
    done += 1;
    if (run.stopAt && tick >= run.stopAt) { run.playing = false; post(true); continue; }  // a check's moment
    const t = performance.now();
    if (showing) { shown = t; if (!run.posted) post(run.draw); }  // made after the moment where none was made during it
    run.frameDue = false; run.posted = false;
    if (t - yieldAt > 8) { yieldAt = t; await yieldNow(); }  // the page's calls between moments
  }
}

// -- the page's calls ------------------------------------------------------------------------------
// `hold_warning`: a world deciding more rarely than twice the schedule its starting brain was taught at
function warningOf(rules, files) {
  const out = [];
  files.forEach((file, i) => {
    const taught = ((defaults.taught || {})[file] || [1, 1])[0];
    if (Number(rules.decide_every) > 2 * taught) out.push(`starting brain ${i} was taught deciding every ${taught} moments; this world decides every ${rules.decide_every}`);
  });
  return out.join('; ') || null;
}

const textOf = (value) => ({ kind: 'i64', shape: [encoder.encode(value).length], data: Array.from(encoder.encode(value)) });

// a new world made in the crate (core/src/world/make.rs) from the rules the page gives over the
// Python's defaults, its founders' minds made from its starting brain at their first moment: no
// Python. Gives what the page reads of it, or null where the crate refused its rules.
function makeHere(payload, files) {
  const seed = Number(payload.seed ?? 1);
  const named = { rules: textOf(JSON.stringify(payload.rules || {})), defaults: textOf(defaultsText), seed: { kind: 'i64', shape: [], data: [seed] } };
  if (payload.minds) named.minds = { kind: 'i64', shape: [payload.minds.length], data: payload.minds };
  const [p, n] = core.put(pack(named));
  const made = core.x.wild_tab_make(p, n); core.release(p, n);
  if (made < 0n) return null;
  if (tab >= 0n) core.x.wild_tab_free(tab);
  tab = made;
  const opening = JSON.parse(new TextDecoder().decode(check('wild_tab_opening', core.take('wild_tab_opening', tab))));
  return { page: { ...defaults.page, ...opening, warning: warningOf(opening.rules, files) }, meta: { seed }, uids: [], seed };
}

// the taught schedule an instinct's file names (`wild.brain.taught_hold`), or null
async function taughtOf(instinct) {
  try {
    const z = await readZip(instinct);
    if (!z['wild_hold.npy']) return null;
    return readNpy(z['wild_hold.npy']).data.map(Number);
  } catch { return null; }
}

// a population file whose every living mind and starting brain has its core entry, opened in the
// crate (core/src/tab.rs `from_state`) with no Python; null for one the page's Python opens (an
// older file, or one without core entries)
async function openHere(buffer) {
  if (!defaults) return null;
  const f = await readWild(buffer);
  const living = f.manifest.living || [];
  if (!living.every((u) => f.cores[u]) || f.lines.some((l) => !l) || f.instincts.some((i) => !i) || !f.world.record) return null;
  const named = {};
  for (const [name, arr] of Object.entries(f.world)) {
    if (name === 'record') continue;
    if (!arr || !['f64', 'i64', 'bool'].includes(arr.kind)) return null;
    named[`state/${name}`] = arr;
  }
  named.record = { kind: 'i64', shape: [f.world.record.data.length], data: Array.from(f.world.record.data) };
  named.defaults = textOf(defaultsText);
  const [p, n] = core.put(pack(named));
  const made = core.x.wild_tab_from_state(p, n); core.release(p, n);
  if (made < 0n) return null;
  if (tab >= 0n) core.x.wild_tab_free(tab);
  tab = made;
  const parts = f.manifest.parts ?? null;
  const voice = !parts || parts.includes('calls');
  f.lines.forEach((line, i) => core.give('wild_tab_line', line, tab, BigInt(i), voice ? 1 : 0));
  const opening = JSON.parse(new TextDecoder().decode(check('wild_tab_opening', core.take('wild_tab_opening', tab))));
  const warnings = [];
  for (const [i, instinct] of f.instincts.entries()) {
    const taught = ((await taughtOf(instinct)) || [1, 1])[0];
    if (Number(opening.rules.decide_every) > 2 * taught) warnings.push(`starting brain ${i} was taught deciding every ${taught} moments; this world decides every ${opening.rules.decide_every}`);
  }
  const uids = [...living].sort((a, b) => a - b);
  written = { instincts: f.instincts, lines: f.lines, parts };
  return { head: { page: { ...defaults.page, ...opening, warning: warnings.join('; ') || null }, meta: f.manifest, uids, seed: f.manifest.seed, here: true },
    blobs: [null, ...uids.map((u) => f.cores[u].slice().buffer)] };
}

// An arena (wild/arena.py open_arena, in the tab): the map's rules with as many founders as the
// species bring, made in the crate; the species put in the founders' slots, each in its corner
// (wild_tab_arena); each species animal's mind adopted under its new uid (the k-th placed is k).
// Species whose starting brains or senses differ are refused, as the Python refuses them.
async function readSpecies(bytes) {
  const z = await readZip(new Uint8Array(bytes));
  const header = JSON.parse(new TextDecoder().decode(z['species.json']));
  const s = await readZip(z['sample.npz']); const arr = (k) => (s[`${k}.npy`] ? readNpy(s[`${k}.npy`]) : null);
  const lines = []; const instincts = [];
  for (let i = 0; z[`instinct/${i}.core`]; i++) { lines.push(z[`instinct/${i}.core`]); instincts.push(z[`instinct/${i}.npz`]); }
  const uids = arr('uid').data.map(Number);
  return { header, lines, instincts, uids, genome: arr('genome'), mind: arr('mind'), species: arr('species'), generation: arr('generation'),
    cores: uids.map((u) => expandCore(z[`mind/${u}.core`], lines)) };
}
async function arenaHead(payload) {
  const sps = [];
  for (const b of payload.species) sps.push(await readSpecies(b));
  if (sps.length < 2) throw new Error('an arena takes two species at least');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const sp of sps.slice(1)) {
    if (!same(sp.header.instincts, sps[0].header.instincts)) throw new Error(`the ${sp.header.name} grew from another starting brain than the ${sps[0].header.name}; an arena puts together species of one starting brain`);
    if (!same(sp.header.rules, sps[0].header.rules)) throw new Error(`the ${sp.header.name}'s brains read different senses than the ${sps[0].header.name}'s (their worlds' rules differ)`);
  }
  const counts = sps.map((sp) => sp.uids.length);
  const a = payload.arena; const out = JSON.parse(JSON.stringify(a.rules || {}));
  out.founders = counts.reduce((t, n) => t + n, 0);
  out.cap = Math.max(Number(out.cap ?? (defaults.rules || {}).cap ?? 0), out.founders + 10);
  out.tallies = true;
  Object.assign(out, sps[0].header.rules || {});
  out.scenarios = { ...(out.scenarios || {}), arena: { ...((out.scenarios || {}).arena || {}), ...(a.minutes ? { minutes: Number(a.minutes) } : {}) } };
  // the starting brain: the pack's line of the same file (the tab's newborns are made from it)
  const sha = sps[0].header.instincts[0];
  const file = (packInstincts.find((i) => i.sha256 === sha) || {}).file;
  if (!file || !lineStates[file]) throw new Error('these species grew from a starting brain this page does not hold');
  return { sps, counts, rules: out, file };
}
async function openArena(payload) {
  const { sps, counts, rules, file } = await arenaHead(payload);
  const head = makeHere({ rules, seed: payload.arena.seed ?? payload.seed ?? 1 }, [file]);
  if (!head) throw new Error('the crate refused the arena\'s rules');
  const named = { 'arena/count': { kind: 'i64', shape: [], data: [sps.length] } };
  sps.forEach((sp, j) => {
    const id = parseInt(sp.header.id, 16); const name = Array.from(sp.header.name || '').slice(0, 24).map((c) => c.codePointAt(0));
    while (name.length < 24) name.push(0);
    const n = sp.uids.length; const G = sp.genome.shape[1];
    named[`arena/${j}/id`] = { kind: 'i64', shape: [], data: [id] };
    named[`arena/${j}/name`] = { kind: 'i64', shape: [24], data: name };
    named[`arena/${j}/hue`] = { kind: 'f64', shape: [], data: [Number(sp.header.hue ?? 0.5)] };
    named[`arena/${j}/genome`] = { kind: 'f64', shape: [n, G], data: Array.from(sp.genome.data, Number) };
    for (const k of ['mind', 'species', 'generation']) named[`arena/${j}/${k}`] = { kind: 'i64', shape: [n], data: Array.from(sp[k].data, Number) };
    named[`arena/${j}/founders`] = { kind: 'i64', shape: [], data: [counts[j]] };
  });
  const code = core.give('wild_tab_arena', pack(named), tab);
  if (code < 0) throw new Error(`the arena refused its species (${code})`);
  // the k-th placed animal's uid is k: each species animal's mind under it
  const blobs = [null]; const uids = [];
  let k = 0;
  for (const sp of sps) for (const c of sp.cores) { uids.push(k); blobs.push(withUid(c, k).buffer); k += 1; }
  written = { pack: file, lines: [lineStates[file]], parts: sps[0].header.parts ?? null };
  return { head: { ...head, uids }, blobs, file };
}

// A world of species slots (wild/slots.py open_species, in the tab): any preset's rules with as
// many founders as the slots bring; a slot is a new species (the preset's own founders, made from
// its starting brain) or a species file (its sample's genes and minds). The crate tags each slot's
// animals with its lineage (wild_tab_species), places them (one slot: the preset's own placement;
// more: a turn of the ground's middle each), and keeps the lineage table (names, hues, parents).
// The file animals take the first founder slots in slot order (the k-th of them has uid k).
async function slotsHead(payload) {
  const slots = [];
  for (const sl of payload.slots) slots.push(sl.kind === 'file' ? { ...sl, sp: await readSpecies(sl.bytes) } : { ...sl });
  const files = slots.filter((x) => x.sp);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const x of files.slice(1)) {
    if (!same(x.sp.header.instincts, files[0].sp.header.instincts)) throw new Error(`the ${x.name} grew from another starting brain than the ${files[0].name}; one world holds species of one starting brain`);
  }
  // wild/slots.py counts_of and slot_rules: a new species brings the preset's founders, a file its
  // sample (or `founders` of it); the rules get as many founders and room for them
  const base = { ...(defaults.rules || {}), ...(payload.rules || {}) };
  const counts = slots.map((x) => (x.sp ? Math.max(1, Math.min(Number(x.founders) || x.sp.uids.length, x.sp.uids.length)) : Number(base.founders)));
  const out = JSON.parse(JSON.stringify(payload.rules || {}));
  out.founders = counts.reduce((t, n) => t + n, 0);
  out.cap = Math.max(Number(base.cap ?? 0), out.founders + 10);
  out.tallies = true;
  let file = (packInstincts[0] || {}).file;
  if (files.length) {
    const sha = files[0].sp.header.instincts[0];
    file = (packInstincts.find((i) => i.sha256 === sha) || {}).file;
    if (!file || !lineStates[file]) throw new Error('these species grew from a starting brain this page does not hold');
  }
  return { slots, counts, rules: out, file };
}
// a fork's lineage id (wild/species.py fork_id): the start of sha256("<source>:<seed>:<slot>")
async function forkId(source, seed, k) { return (await hex(encoder.encode(`${source}:${Math.trunc(seed)}:${Math.trunc(k)}`))).slice(0, 12); }
async function openSlots(payload) {
  const { slots, counts, rules, file } = await slotsHead(payload);
  const seed = Number(payload.seed ?? 1);
  const head = makeHere({ rules, seed }, [file]);
  if (!head) throw new Error('the crate refused the world\'s rules');
  const named = { 'species/count': { kind: 'i64', shape: [], data: [slots.length] } };
  const ids = [];
  for (const [j, x] of slots.entries()) {
    const sid = await forkId(x.sp ? x.sp.header.id : 'generated', seed, j); ids.push(sid);
    const name = Array.from(String(x.name || '')).slice(0, 24).map((c) => c.codePointAt(0)); while (name.length < 24) name.push(0);
    named[`species/${j}/kind`] = { kind: 'i64', shape: [], data: [x.sp ? 1 : 0] };
    named[`species/${j}/id`] = { kind: 'i64', shape: [], data: [parseInt(sid, 16)] };
    named[`species/${j}/parent`] = { kind: 'i64', shape: [], data: [x.sp ? parseInt(x.sp.header.id, 16) : 0] };
    named[`species/${j}/name`] = { kind: 'i64', shape: [24], data: name };
    named[`species/${j}/hue`] = { kind: 'f64', shape: [], data: [Number(x.hue ?? 0.5)] };
    named[`species/${j}/founders`] = { kind: 'i64', shape: [], data: [counts[j]] };
    if (x.sp) {
      const n = x.sp.uids.length; const G = x.sp.genome.shape[1];
      named[`species/${j}/genome`] = { kind: 'f64', shape: [n, G], data: Array.from(x.sp.genome.data, Number) };
      for (const k of ['mind', 'species', 'generation']) named[`species/${j}/${k}`] = { kind: 'i64', shape: [n], data: Array.from(x.sp[k].data, Number) };
    }
  }
  if (!core.x.wild_tab_species) throw new Error('this engine has no species slots yet');
  const code = core.give('wild_tab_species', pack(named), tab);
  if (code < 0) throw new Error(`the world refused its species (${code})`);
  // the file animals take the first founder slots in slot order: the k-th of them has uid k
  const blobs = [null]; const uids = [];
  let k = 0;
  slots.forEach((x, j) => { if (x.sp) for (let i = 0; i < counts[j]; i++) { uids.push(k); blobs.push(withUid(x.sp.cores[i], k).buffer); k += 1; } });
  written = { pack: file, lines: [lineStates[file]], parts: (files0(slots) || {}).parts ?? null };
  return { head: { ...head, uids, ids }, blobs, file };
}
const files0 = (slots) => { const f = slots.find((x) => x.sp); return f ? f.sp.header : null; };
// a lineage's name changed (wild_tab_rename): the next frames and Story lines read it
function rename(k, name) {
  if (!core.x.wild_tab_rename) throw new Error('this engine cannot rename a species yet');
  const code = core.give('wild_tab_rename', encoder.encode(String(name).slice(0, 24)), tab, BigInt(k));
  if (code < 0) throw new Error(`the rename was refused (${code})`);
  post(true);
  return { k, name };
}

async function open(payload, checkpoint) {
  run.generation += 1; run.opened = false;
  await chain;
  composing.clear();
  written = null;
  if (payload.arena || payload.slots) return openPlaced(payload);
  // a new world with a starting brain is made in the crate, its founders' minds with it
  const files = checkpoint ? [] : (payload.instinct_files || []);
  const line = files.length ? lineStates[files[0]] : null;
  let head = line && defaults ? makeHere(payload, files) : null;
  let blobs = [];
  const here = checkpoint ? await openHere(checkpoint) : null;
  if (here) {
    ({ head, blobs } = here);
    opened = { files: null, parts: written.parts }; attached = null; crate = true;
  } else if (head) {
    opened = { files, parts: null }; attached = null;
    written = { pack: files[0], lines: [line], parts: null };
  } else {  // a population file, or a world without a starting brain: the page's Python opens it
    const o = await python('open', { payload: line ? { ...payload, make_minds: false } : payload, checkpoint },
      checkpoint ? [checkpoint] : []);
    ({ head, blobs } = o);
    if (tab >= 0n) core.x.wild_tab_free(tab);
    const [p, n] = core.put(new Uint8Array(blobs[0]));
    tab = core.x.wild_tab_new(p, n); core.release(p, n);
    if (tab < 0n) throw new Error(`the world refused (${tab})`);
    core.give('wild_tab_counts', encoder.encode(head.counts), tab);
    if (head.record) core.give('wild_tab_set_record', encoder.encode(head.record), tab);  // the crate edits it
    opened = { files: null, parts: (head.meta || {}).parts ?? null }; attached = run.generation;  // the Python holds its minds
  }
  if (defaultsText) core.give('wild_tab_defaults', encoder.encode(defaultsText), tab);
  if (!here) {
    crate = false;
    if (line) crate = core.give('wild_tab_line', new Uint8Array(line), tab, 0n, 1) === 0;
    else if (head.lines) crate = core.give('wild_tab_lines', new Uint8Array(blobs[blobs.length - 1]), tab) === 0;
  }
  where.clear();
  load = local() ? [0] : herds.map(() => 0);
  await Promise.all(herds.map((h) => h.call('reset', { seed: head.seed, actions: head.page.actions.length })));
  if (crate && !local()) {  // each brain worker makes the newborns it holds, from the world's lines
    const lines = check('wild_tab_lines_out', core.take('wild_tab_lines_out', tab));
    await Promise.all(herds.map((h) => h.call('lines', { lines: lines.slice().buffer })));
  }
  for (const [k, uid] of head.uids.entries()) await adopt(uid, blobs[k + 1]);
  run.tickMs = 1000 * head.page.rules.dt;
  genesOf = head.page.genes;
  tick = Number(core.x.wild_tab_tick(tab)); decisions = 0; events = []; rows = [];
  for (const key of Object.keys(time)) time[key] = 0;
  run.opened = true;
  const generation = run.generation;
  loop(generation).catch((e) => self.postMessage({ kind: 'failed', error: e.message || String(e) }));
  return { ...head.page, meta: head.meta, snapshot: JSON.parse(frame()), python: pythonAsked };
}

// an arena's world opened: as `open` does for a world made here, with the species' minds adopted
async function openPlaced(payload) {
  const { head, blobs, file } = payload.slots ? await openSlots(payload) : await openArena(payload);
  opened = { files: [file], parts: written.parts }; attached = null; crate = true;
  if (defaultsText) core.give('wild_tab_defaults', encoder.encode(defaultsText), tab);
  crate = core.give('wild_tab_line', new Uint8Array(lineStates[file]), tab, 0n, 1) === 0;
  where.clear();
  load = local() ? [0] : herds.map(() => 0);
  await Promise.all(herds.map((h) => h.call('reset', { seed: head.seed, actions: head.page.actions.length })));
  if (crate && !local()) {
    const lines = check('wild_tab_lines_out', core.take('wild_tab_lines_out', tab));
    await Promise.all(herds.map((h) => h.call('lines', { lines: lines.slice().buffer })));
  }
  for (const [k, uid] of head.uids.entries()) await adopt(uid, blobs[k + 1]);
  run.tickMs = 1000 * head.page.rules.dt;
  genesOf = head.page.genes;
  tick = Number(core.x.wild_tab_tick(tab)); decisions = 0; events = []; rows = [];
  for (const key of Object.keys(time)) time[key] = 0;
  run.opened = true;
  const generation = run.generation;
  loop(generation).catch((e) => self.postMessage({ kind: 'failed', error: e.message || String(e) }));
  return { ...head.page, meta: head.meta, snapshot: JSON.parse(frame()), python: pythonAsked, lineage_ids: head.ids || null };
}

// The population file of the tab's world written here, with no Python (wild/sim.py's
// write_population with core entries alone: world.npz, each living mind's mind/<uid>.core, each
// starting brain's instinct/<i>.npz and instinct/<i>.core); null where the page's Python writes it
// (a world it opened)
async function writeHere(note) {
  if (!written) return null;
  let instincts = written.instincts;
  if (!instincts) {  // a new world's starting brain: the pack's file
    const one = packInstincts.find((i) => i.file === written.pack);
    if (!one) return null;
    const bytes = new Uint8Array(await (await fetch(new URL(`instincts/${one.file}`, packBase), { cache: 'no-store' })).arrayBuffer());
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((v) => v.toString(16).padStart(2, '0')).join('');
    if (digest !== one.sha256) throw new Error(`Integrity check failed for ${one.file}.`);
    instincts = [bytes];
  }
  const state = unpack(check('wild_tab_world', core.take('wild_tab_world', tab)));
  const record = check('wild_tab_record', core.take('wild_tab_record', tab));
  const arrays = [];
  for (const [name, a] of Object.entries(state)) {
    if (!name.startsWith('state/')) continue;
    arrays.push([`${name.slice(6)}.npy`, writeNpy({ kind: { 1: 'f64', 2: 'i64', 3: 'bool' }[a.kind], shape: a.shape, data: a.data })]);
  }
  arrays.push(['record.npy', writeNpy({ kind: 'u8', shape: [record.length], data: record })]);
  const m = JSON.parse(new TextDecoder().decode(check('wild_tab_manifest', core.take('wild_tab_manifest', tab))));
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(m.rules)))].map((v) => v.toString(16).padStart(2, '0')).join('').slice(0, 16);
  const versions = defaults.versions || {};
  const manifest = { format: 'wild-population/2', wild: versions.wild, cadence: versions.cadence, tick: m.tick, seed: m.seed,
    living: m.living, instincts: instincts.length, parts: written.parts, config_hash: hash, summary: m.summary, note };
  const entries = [['manifest.json', encoder.encode(JSON.stringify(manifest, null, 1))], ['world.npz', writeZip(arrays)]];
  // each mind's core entry its difference from its starting brain's, deflated (wild/cores.py's compact)
  const lines = written.lines.map((l) => new Uint8Array(l));
  for (const uid of [...where.keys()].sort((a, b) => a - b)) {
    const entry = compactCore(new Uint8Array(await exportMind(uid)), lines);
    entries.push([`mind/${uid}.core`, entry, await deflate(entry)]);
  }
  for (const [i, data] of instincts.entries()) {
    entries.push([`instinct/${i}.npz`, new Uint8Array(data)]);
    entries.push([`instinct/${i}.core`, lines[i], await deflate(lines[i])]);
  }
  return writeZip(entries).buffer;
}

// A species file (.species, wild/species.py's layout) of a sample of the tab's world, written here
// with no Python: species.json, sample.npz (uid, genome, mind, species, generation, lineage, a row an
// animal), each mind's core entry (its difference from its starting brain's, deflated) and the
// starting brains. The sample: `n` living animals (at most 24) of census clade `clade` (all where
// null), drawn by the tab with its own seeded draw (the id covers whatever was drawn).
const CARRIED = ['seen_looks', 'watching', 'exact_sums', 'v2_genes', 'drives', 'nursing', 'brain_mutation',
  'mate_distance', 'mate_edge', 'hybrid_cost', 'decide_every', 'rest_every', 'pace'];
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((v) => v.toString(16).padStart(2, '0')).join('');
async function startingBrains() {
  if (written.instincts) return written.instincts.map((b) => new Uint8Array(b));
  const one = packInstincts.find((i) => i.file === written.pack);
  if (!one) throw new Error('this world\'s starting brain is not in the pack');
  const bytes = new Uint8Array(await (await fetch(new URL(`instincts/${one.file}`, packBase), { cache: 'no-store' })).arrayBuffer());
  if (await hex(bytes) !== one.sha256) throw new Error(`Integrity check failed for ${one.file}.`);
  return [bytes];
}
function draw(seed) {  // mulberry32: a small seeded draw for the sample
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
async function speciesFile({ n = 20, clade = null, name = 'A species', hue = 0.5, hue2 = null, pattern = null, scenario = '', by = '', seed = 1, more = {} }) {
  return exclusive(async () => {
    if (!written || !crate) throw new Error('a species is taken from a world this page runs in its own engine');
    const state = unpack(check('wild_tab_world', core.take('wild_tab_world', tab)));
    const col = (k) => state[`state/${k}`];
    const alive = col('alive').data; const uid = col('uid').data; const genome = col('genome');
    const G = genome.shape[1] || (genome.data.length / alive.length);
    const cladeCol = state['state/extra/census/clade'] || state['state/census/clade'];
    let slots = []; for (let s = 0; s < alive.length; s++) if (alive[s] && (clade === null || clade === undefined || (cladeCol && Number(cladeCol.data[s]) === Number(clade)))) slots.push(s);
    if (!slots.length) throw new Error('no living animal of that kind');
    n = Math.max(1, Math.min(24, Number(n) || 20));
    if (slots.length > n) {  // a seeded draw, kept in slot order
      const rnd = draw(seed); const pool = slots.slice(); const got = [];
      while (got.length < n) got.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
      slots = got.sort((a, b) => a - b);
    }
    const uids = slots.map((s) => Number(uid[s]));
    const pick = (k, kind) => { const c = col(k); return { kind, shape: [slots.length], data: slots.map((s) => (c ? Number(c.data[s]) : 0)) }; };
    const g = []; for (const s of slots) for (let j = 0; j < G; j++) g.push(Number(genome.data[s * G + j]));
    const genomeArr = { kind: 'f64', shape: [slots.length, G], data: g };
    const sample = [['uid.npy', writeNpy({ kind: 'i64', shape: [uids.length], data: uids })], ['genome.npy', writeNpy(genomeArr)],
      ['mind.npy', writeNpy(pick('mind', 'i64'))], ['species.npy', writeNpy(pick('species', 'i64'))],
      ['generation.npy', writeNpy(pick('generation', 'i64'))], ['lineage.npy', writeNpy(pick('lineage', 'i64'))]];
    // the id: sha256 of the sample's genomes (float64, C order), then each whole core entry's sha256
    const wholes = []; for (const u of uids) wholes.push(new Uint8Array(await exportMind(u)));
    const parts = [new Uint8Array(new Float64Array(g).buffer)];
    for (const w of wholes) parts.push(new Uint8Array(await crypto.subtle.digest('SHA-256', w)));
    const joined = new Uint8Array(parts.reduce((t, p) => t + p.length, 0)); let at = 0; for (const p of parts) { joined.set(p, at); at += p.length; }
    const id = (await hex(joined)).slice(0, 12);
    const m = JSON.parse(new TextDecoder().decode(check('wild_tab_manifest', core.take('wild_tab_manifest', tab))));
    const rules = JSON.parse(m.rules); const carried = {}; for (const k of CARRIED) if (k in rules) carried[k] = rules[k];
    const instincts = await startingBrains();
    const gens = pick('generation', 'i64').data;
    const header = { format: 'wild-species/1', id, name, hue, ...(hue2 !== null ? { hue2 } : {}), ...(pattern !== null ? { pattern } : {}),
      origin: { scenario, seed: m.seed, world_seconds: Math.round(m.tick * (rules.dt || 0.2) * 10) / 10, generation_max: Math.max(...gens), made: new Date().toISOString().slice(0, 10), ...(by ? { by } : {}) },
      sample: uids, clade: clade ?? null, rules: carried, parts: written.parts, instincts: await Promise.all(instincts.map((b) => hex(b))),
      ...more };  // the page's: its identity (sid), forks, the world's readings, the vocabulary
    const lines = written.lines.map((l) => new Uint8Array(l));
    const entries = [['species.json', encoder.encode(JSON.stringify(header, null, 1))], ['sample.npz', writeZip(sample)]];
    for (const [k, u] of uids.entries()) { const e = compactCore(wholes[k], lines); entries.push([`mind/${u}.core`, e, await deflate(e)]); }
    for (const [i, data] of instincts.entries()) {
      entries.push([`instinct/${i}.npz`, data]);
      entries.push([`instinct/${i}.core`, lines[i], await deflate(lines[i])]);
    }
    return writeZip(entries).buffer;
  });
}

async function exportFile(note) {
  return exclusive(async () => {
    const here = await writeHere(note);
    if (here) return here;
    const world = check('wild_tab_world', core.take('wild_tab_world', tab)).buffer;
    const uids = [...where.keys()].sort((a, b) => a - b);
    const blobs = [];
    for (const uid of uids) blobs.push(await exportMind(uid));
    const infos = uids.map(infoOf).filter(Boolean);
    const { file } = await python('export', { world, uids, blobs, note, infos }, [world, ...blobs]);
    return file;
  });
}

async function edit(change) {
  return exclusive(async () => {
    // a hand's edit in the crate (core/src/world/edit.rs); the world's events of it (a call) go
    // with the next moment's
    const got = core.withInput('wild_tab_edit', encoder.encode(JSON.stringify(change)), tab);
    if (got.code === -3) throw new Error(new TextDecoder().decode(got.bytes));
    if (got.code === 0) {
      const o = JSON.parse(new TextDecoder().decode(got.bytes));
      attached = null;  // the Python's copy of the record is behind: it takes the record again
      post(true);
      let sound = null;
      if (change.what === 'call' && o.edit.notes && o.edit.notes.length) {
        const voice = { pitch: 220.0, scale: 1.0, speed: 5.0, accent: 0.5 };
        sound = { what: 'call', uid: -1, notes: o.edit.notes, loud: 0.6, voice, x: o.edit.x, y: o.edit.y, ...say(o.edit.notes, voice, -1) };
      }
      return { edit: o.edit, edits: o.edits, sound };
    }
    const world = check('wild_tab_world', core.take('wild_tab_world', tab)).buffer;
    const o = await python('edit', { world, change }, [world]);
    if (o.all_edits) core.give('wild_tab_edits', encoder.encode(JSON.stringify(o.all_edits)), tab);
    if (core.give('wild_tab_set_world', new Uint8Array(o.world), tab) < 0) throw new Error('the edited world refused');
    if (run.draw) events.push(...o.events);
    post(true);
    return { edit: o.edit, edits: o.edits, sound: o.sound };
  });
}

// the SHA-256 of the world's state and of every mind's (by uid), for a check that two ways of
// holding the minds live one life
async function digest() {
  return exclusive(async () => {
    const parts = [check('wild_tab_world', core.take('wild_tab_world', tab))];
    const uids = [...where.keys()].sort((a, b) => a - b);
    for (const uid of uids) parts.push(new Uint8Array(await exportMind(uid)));
    const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((v) => v.toString(16).padStart(2, '0')).join('');
    const minds = [];
    for (const b of parts.slice(1)) minds.push(await hex(b));
    return { tick, uids, world: await hex(parts[0]), minds: await hex(new TextEncoder().encode(minds.join(''))) };
  });
}

async function read(uid) {
  if (!where.has(uid)) return null;
  if (crate) {  // read in the crate where its mind is held (core/src/read.rs)
    if (local()) return JSON.parse(new TextDecoder().decode(check('wild_tab_read', core.take('wild_tab_read', tab, BigInt(uid)))));
    const input = check('wild_tab_read_input', core.take('wild_tab_read_input', tab, BigInt(uid))).buffer;
    return (await herds[where.get(uid)].call('read', { uid, input }, [input])).read;
  }
  const state = await exportMind(uid);
  return (await python('read', { uid, state, info: infoOf(uid) }, [state])).read;
}

function rays(uid) {
  return JSON.parse(new TextDecoder().decode(check('wild_tab_rays', core.take('wild_tab_rays', tab, BigInt(uid)))));
}

async function control(c) {
  if ('playing' in c) { run.playing = c.playing; if (!c.playing) await exclusive(() => {}); }  // paused: the moment under way finished first
  if ('speed' in c) run.speed = c.speed;
  if ('draw' in c) run.draw = c.draw;
  if ('births' in c) options.births = c.births;
  if ('stopAt' in c) run.stopAt = c.stopAt;
  if ('poison' in c) {
    await exclusive(() => {
      core.give('wild_tab_poison', new Uint8Array(new Float64Array(c.poison).buffer), tab);
      post(true);
    });
    return { poison: c.poison };
  }
  return {};
}

// The arrays a newborn's mind computes with the C library's exp, log and pow: its speaker's table
// (the ear) and the rates its genes give (10 ** gene). In WebAssembly the crate's math is the libm
// crate, within a unit in the last place of Pyodide's musl for each call (cadence's np.rs), so
// these may sit a few units apart there; natively the crate equals the Python to the bit.
const MATH = new Set(['mind.speaker.table', 'brain.learner.config.temperature', 'brain.basal_ganglia.config.eta',
  'brain.basal_ganglia.config.eta_bias', 'brain.basal_ganglia.maturity.scale']);

// The page's checks of what the crate makes against the page's own Python (Pyodide): each
// starting brain's state as the pack ships it, and `n` newborns of genes drawn across their
// ranges (each kind of mind, both species) made both ways, each compared as a herd holds it
// (adopted, then exported), to the byte.
async function gateBorn(n, seed) {
  return exclusive(async () => {
    const out = { lines: {}, minds: 0, apart: [], ulps: {}, entries: {}, ulp_minds: 0 };
    for (const file of Object.keys(lineStates)) {
      const want = [...new Uint8Array(await crypto.subtle.digest('SHA-256', lineStates[file]))].map((v) => v.toString(16).padStart(2, '0')).join('');
      out.lines[file] = (await python('lineSha', { file })).sha256 === want;
    }
    if (!crate) { out.apart.push('the world holds no lines'); return out; }
    let s = seed >>> 0;
    const random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const genes = genesOf;
    const herdA = core.x.wild_herd_new(1, 0n, 14n), herdB = core.x.wild_herd_new(1, 0n, 14n);
    const mutation = genes.findIndex((g) => g.name === 'brain_mutation');
    out.mutated = 0;
    for (let k = 0; k < n; k++) {
      const r = { uid: 9000000 + k, genome: genes.map((g) => g.low + random() * (g.high - g.low)), kind: random() < 0.8 ? 0 : random() < 0.5 ? 1 : 2,
        parent: -1, parent2: -1, family: 9000000 + k, clone: false, species: random() < 0.5 ? 0 : 1 };
      // v2: every other newborn's synapses moved by its gene brain_mutation (rules.brain_mutation)
      r.brain_mutation = mutation >= 0 && k % 2 ? r.genome[mutation] : 0;
      if (r.brain_mutation > 0) out.mutated += 1;
      const mine = core.withInput('wild_tab_born', request(r), tab, 0, 0n);
      if (mine.code !== 0) { out.apart.push(`${r.uid}: ${Core.error('wild_tab_born', mine)}`); continue; }
      const got = await python('born', { items: [{ r, parents: [] }], blobs: [] }, []);
      maker.call('drop', { uids: [r.uid] });
      if (!got.made[0].made) { out.apart.push(`${r.uid}: ${got.made[0].error}`); continue; }
      core.give('wild_herd_adopt', mine.bytes, herdA);
      core.give('wild_herd_adopt', new Uint8Array(got.blobs[0]), herdB);
      const a = core.take('wild_herd_export', herdA, BigInt(r.uid)), b = core.take('wild_herd_export', herdB, BigInt(r.uid));
      core.x.wild_herd_drop(herdA, BigInt(r.uid)); core.x.wild_herd_drop(herdB, BigInt(r.uid));
      if (a.bytes.length !== b.bytes.length || a.bytes.some((v, i) => v !== b.bytes[i])) {
        const x = unpack(a.bytes), y = unpack(b.bytes);
        const names = Object.keys(x).filter((name) => !y[name] || x[name].data.length !== y[name].data.length || x[name].data.some((v, i) => v !== y[name].data[i]));
        // a float apart by units in the last place: the crate's wasm math (the libm crate) against
        // Pyodide's musl
        const hard = [];
        for (const name of names) {
          if (!y[name] || x[name].kind !== 1 || x[name].data.length !== y[name].data.length) { hard.push(name); continue; }
          const bx = new BigInt64Array(Float64Array.from(x[name].data).buffer), by = new BigInt64Array(Float64Array.from(y[name].data).buffer);
          let worst = 0n;
          for (let i = 0; i < bx.length; i++) { const d = bx[i] > by[i] ? bx[i] - by[i] : by[i] - bx[i]; if (d > worst) worst = d; }
          out.ulps[name] = Math.max(out.ulps[name] || 0, Number(worst));
          out.entries[name] = (out.entries[name] || 0) + x[name].data.filter((v, i) => v !== y[name].data[i]).length;
          if (!MATH.has(name)) hard.push(name);
        }
        if (hard.length) out.apart.push(`${r.uid} (kind ${r.kind}): ${hard.slice(0, 8).join(', ')}`);
        out.ulp_minds += 1;
      }
      out.minds += 1;
    }
    core.x.wild_herd_free(herdA); core.x.wild_herd_free(herdB);
    return out;
  });
}

// The page's check of a world made in the crate against the one the page's Python makes (Pyodide):
// each preset given (`given`: name -> rules) at each seed, every array of the world's state and the
// record; a float apart is counted in units in the last place (the wasm math against Pyodide's).
async function gateMake(given, seeds) {
  const out = { worlds: 0, same: 0, apart: [], ulps: {}, record_apart: 0 };
  for (const [name, rules] of Object.entries(given)) {
    for (const seed of seeds) {
      const named = { rules: textOf(JSON.stringify(rules)), defaults: textOf(defaultsText), seed: { kind: 'i64', shape: [], data: [seed] } };
      const [p, n] = core.put(pack(named));
      const t = core.x.wild_tab_make(p, n); core.release(p, n);
      if (t < 0n) { out.apart.push(`${name} ${seed}: refused`); continue; }
      const mine = unpack(check('wild_tab_world', core.take('wild_tab_world', t)));
      const record = new TextDecoder().decode(check('wild_tab_record', core.take('wild_tab_record', t)));
      core.x.wild_tab_free(t);
      const py = await python('makeState', { payload: { rules, seed } });
      const theirs = unpack(new Uint8Array(py.state));
      out.worlds += 1;
      let same = record === py.record;
      if (!same) out.record_apart += 1;
      for (const key of Object.keys(theirs)) {
        const a = theirs[key], b = mine[key];
        if (!b || a.data.length !== b.data.length) { out.apart.push(`${name} ${seed}: ${key}`); same = false; continue; }
        if (a.data.every((v, i) => v === b.data[i])) continue;
        same = false;
        if (a.kind !== 1) { out.apart.push(`${name} ${seed}: ${key}`); continue; }
        const ba = new BigInt64Array(Float64Array.from(a.data).buffer), bb = new BigInt64Array(Float64Array.from(b.data).buffer);
        let worst = 0n;
        for (let i = 0; i < ba.length; i++) { const d = ba[i] > bb[i] ? ba[i] - bb[i] : bb[i] - ba[i]; if (d > worst) worst = d; }
        out.ulps[key] = Math.max(out.ulps[key] || 0, Number(worst));
      }
      if (same) out.same += 1;
    }
  }
  return out;
}

// `World.digest()` of the open world (the SHA-256 of every array of its state and its record, by
// name in order), and of every held mind as its herd exports it (by uid), for the files' gate
async function digestWorld() {
  return exclusive(async () => {
    const state = unpack(check('wild_tab_world', core.take('wild_tab_world', tab)));
    const record = check('wild_tab_record', core.take('wild_tab_record', tab));
    const items = [];
    for (const [name, a] of Object.entries(state)) {
      if (!name.startsWith('state/')) continue;
      let bytes;
      if (a.kind === 1) bytes = new Uint8Array(Float64Array.from(a.data).buffer);
      else if (a.kind === 2) bytes = new Uint8Array(BigInt64Array.from(a.data, (v) => BigInt(v)).buffer);
      else bytes = Uint8Array.from(a.data, (v) => (v ? 1 : 0));
      items.push([name.slice(6), bytes]);
    }
    items.push(['record', record]);
    items.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    const parts = items.flatMap(([n, b]) => [encoder.encode(n), b]);
    const hex = async (chunks) => {
      const total = chunks.reduce((t, c) => t + c.length, 0), all = new Uint8Array(total);
      let at = 0; for (const c of chunks) { all.set(c, at); at += c.length; }
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map((v) => v.toString(16).padStart(2, '0')).join('');
    };
    // each mind's arrays by name in order, their raw bytes (`files_check.py`'s mind digest)
    const minds = [];
    for (const uid of [...where.keys()].sort((a, b) => a - b)) {
      minds.push(encoder.encode(String(uid)));
      const entries = raw(new Uint8Array(await exportMind(uid))).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
      for (const e of entries) minds.push(encoder.encode(e.name), e.bytes);
    }
    return { tick, world: await hex(parts), minds: await hex(minds), held: where.size, python: pythonAsked };
  });
}

// A word said aloud in the crate (core/src/world/say.rs, wild.voice.say): its 16-bit samples,
// base64, at 22050 a second, as the page's playWord takes them
function say(notes, voice, seed) {
  const named = { notes: { kind: 'i64', shape: [notes.length], data: notes },
    pitch: { kind: 'f64', shape: [], data: [Number(voice.pitch ?? 220)] }, scale: { kind: 'f64', shape: [], data: [Number(voice.scale ?? 1)] },
    speed: { kind: 'f64', shape: [], data: [Number(voice.speed ?? 5)] }, accent: { kind: 'f64', shape: [], data: [Number(voice.accent ?? 0.5)] },
    seed: { kind: 'i64', shape: [], data: [((seed % 100000) + 100000) % 100000] } };
  const got = core.withInput('wild_say', pack(named));
  if (got.code < 0) throw new Error(Core.error('wild_say', got));
  let s = '';
  for (let i = 0; i < got.bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, got.bytes.subarray(i, i + 0x8000));
  return { pcm: btoa(s), rate: 22050 };
}

const calls = {
  open: (m) => open(m.payload, m.checkpoint), control: (m) => control(m.control), edit: (m) => edit(m.change),
  read: (m) => read(m.uid), rays: (m) => rays(m.uid), export: (m) => exportFile(m.note), digest: () => digest(), rename: (m) => exclusive(() => rename(m.k, m.name)),
  species: (m) => speciesFile(m.options || {}),
  gateBorn: (m) => gateBorn(m.n || 50, m.seed || 1),
  gateMake: (m) => gateMake(m.given, m.seeds),
  digestWorld: () => digestWorld(),
  say: (m) => say(m.notes, m.voice || {}, m.seed || 0),
  stats: () => ({ ...time, crate, tick, decisions, alive: where.size, parts: local() ? 0 : herds.length, policy: options.births, load: [...load] }),
};

self.onmessage = async ({ data }) => {
  if (data.op === 'init') {
    core = new Core(await WebAssembly.instantiate(data.module, {}));
    maker = new Caller(data.maker);
    herds = data.herds.map((port) => new Caller(port));
    if (data.births) options.births = data.births;
    lineStates = data.lines || {};
    packBase = data.pack || ''; packInstincts = data.instincts || [];
    defaultsText = data.defaults || '';
    defaults = defaultsText ? JSON.parse(defaultsText) : null;
    if (data.late) options.late = data.late;
    if (data.makers) options.makers = data.makers;  // 'world': the newborns made here, one at a time
    if (data.overlap === false) options.overlap = false;  // a due frame made after the moment
    self.postMessage({ id: data.id, result: { ready: true } });
    return;
  }
  try {
    const result = await calls[data.op](data);
    self.postMessage({ id: data.id, result }, result instanceof ArrayBuffer ? [result] : []);
  } catch (error) {
    self.postMessage({ id: data.id, error: error.message || String(error) });
  }
};
