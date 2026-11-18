// The arena: two to four species (.species files: bred at home, from the gallery, or kept in this
// browser) put on one map with a seed, in this tab. A live scoreboard (each species' count and a
// small stream graph), the champions (young raised, life length, kills; a click follows one), Story
// lines for the meetings between species, and at the end the standings, with a match file to share.
// A match is deterministic: its species files, its map, its seed and its rules give the same match
// again, to the bit (the match file names each species by its file's sha256).
//
// The formats (agreed with the engine side): a .species file is a population file (.wild) holding a
// sample of one lineage, its minds as core entries, and species.json {format "wild-species/1", id,
// name, hue, hue2?, pattern?, origin {scenario, seed, world_seconds, generation_max, made, by?},
// sample [uid], clade?}; a .match file is JSON {format "wild-match/1", map, seed, minutes,
// species [{name, sha256, founders}], rules, result?}. A frame names each animal's species `sp` and
// its tallies `raised` (young it bore), `kills`, `born` (its birth tick), the species
// (`lineages` [{id, name, hue}]) and the standings (`extra.arena` {over, minutes, alive, peak, out,
// winner}); the events `contact`, `raid`, `last`, `over`, `hybrid` (and later `friend`) tell what
// happens between species.

import { readZip } from './wildfile.js';
import { sha256 } from './species-store.js';
import { library } from './library.js';

const decoder = new TextDecoder();
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// a .species file's header (species.json) and its hash
export async function readSpecies(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const entries = await readZip(u8);
  const raw = entries['species.json'] || (entries.get && entries.get('species.json'));
  if (!raw) throw new Error('not a species file (no species.json)');
  const header = JSON.parse(decoder.decode(raw));
  if (header.format !== 'wild-species/1') throw new Error(`a species file of another format: ${header.format}`);
  return { header, bytes: u8, sha256: await sha256(u8) };
}

export function mountArena(hooks) {
  const { state } = hooks;
  let match = null;  // {map, seed, minutes, species: [{header, bytes, sha256}], rules}
  let lineages = [];  // [{name, hue, alive, peak, young, kills, last}] by lineage index
  let series = [];  // [[counts by lineage] a sample]
  let ended = null;
  const told = new Set();

  // -- the pick: 2 to 4 species and a map ----------------------------------------------------------
  async function sources(gallery) {
    await library.migrate();
    const kept = (await library.list()).map((e) => ({ sid: e.sid, entry: e, header: { ...e.header, name: e.name }, sha256: e.sha256, from: 'in your library' }));
    let found = [];
    if (gallery) try {
      const r = await fetch(`${gallery}catalogue.json`, { cache: 'no-store' });
      if (r.ok) found = ((await r.json()).species || []).map((s) => ({ header: s, url: `${gallery}${s.file}`, from: 'the gallery' }));
    } catch { /* no gallery of species */ }
    return [...kept, ...found];
  }
  async function bytesOf(item) {
    if (item.entry) return { ...(await readSpecies(await library.fileOf(item.entry))), sid: item.sid };  // the library's name in the file
    if (item.bytes) return item;
    const bytes = new Uint8Array(await (await fetch(item.url, { cache: 'no-store' })).arrayBuffer());
    return readSpecies(bytes);
  }
  async function fromFiles(files) {
    const out = [];
    for (const f of files) out.push(await readSpecies(new Uint8Array(await f.arrayBuffer())));
    return out;
  }

  // -- a match ------------------------------------------------------------------------------------
  async function start(given) {
    const m = { ...given }; delete m.start; delete m.opened;  // a match again starts afresh
    match = m; ended = null; told.clear(); series = [];
    lineages = m.species.map((s) => ({ name: s.header.name, hue: s.header.hue, alive: 0, peak: 0, young: 0, kills: 0, last: null, out: null }));
    await hooks.openArena({ map: m.map, seed: m.seed, minutes: m.minutes, rules: m.rules || {}, species: m.species.map((s) => s.bytes) });
    if (match === m) m.opened = true;  // frames count from here (the world before, an arena too, does not)
  }
  function matchFile(result) {
    return {
      format: 'wild-match/1', map: match.map, seed: match.seed, minutes: match.minutes, rules: match.rules || {},
      species: match.species.map((s) => ({ name: s.header.name, sha256: s.sha256, founders: s.header.sample ? s.header.sample.length : null })),
      ...(result ? { result } : {}),
    };
  }
  function frame(snap) {
    if (!match || !match.opened || !snap || !snap.lineages || snap.lineages.length !== lineages.length) return;  // (the world before the arena opened)
    if (match.start === undefined) match.start = snap.seconds;
    (snap.lineages || []).forEach((l, i) => { if (lineages[i]) { lineages[i].name = l.name || lineages[i].name; lineages[i].hue = l.hue ?? lineages[i].hue; } });
    const counts = lineages.map(() => 0); const young = lineages.map(() => 0);
    for (const a of snap.animals) if (!a.beast && a.sp !== undefined && counts[a.sp] !== undefined) { counts[a.sp] += 1; young[a.sp] += a.raised || 0; }
    const st = (snap.extra || {}).arena || {};
    counts.forEach((n, i) => {
      const l = lineages[i]; l.alive = n; l.peak = Math.max(l.peak, st.peak ? st.peak[i] ?? 0 : 0, l.alive);  // the living, counted in the frame
      l.young = Math.max(l.young, young[i]); if (l.alive) l.last = snap.seconds; else if (l.out === null) l.out = snap.seconds;
    });
    if (!series.length || snap.seconds - series[series.length - 1].t >= 2) series.push({ t: snap.seconds, counts: lineages.map((l) => l.alive) });
    const left = lineages.filter((l) => l.alive > 0).length;
    const began = lineages.filter((l) => l.peak > 0).length >= 2;  // the match has its species on the ground
    if (!ended && began && (st.over || left <= 1 || snap.seconds >= match.start + match.minutes * 60)) ended = results(snap);
  }
  function champions(snap, n = 5) {
    const now = snap ? snap.seconds : 0;
    return (snap ? snap.animals : []).filter((a) => !a.beast && a.sp !== undefined)
      .map((a) => ({ uid: a.uid, sp: a.sp, raised: a.raised || 0, kills: a.kills || 0, age: a.born !== undefined ? now - a.born * 0.2 : 0 }))
      .sort((p, q) => (q.raised - p.raised) || (q.age - p.age) || (q.kills - p.kills)).slice(0, n);
  }
  function results(snap) {
    const standings = lineages.map((l, i) => ({ name: l.name, hue: l.hue, alive: l.alive, peak: l.peak, young: l.young, kills: l.kills,
      last_seen: l.alive ? snap.seconds : l.out ?? l.last, index: i })).sort((p, q) => (q.alive - p.alive) || ((q.last_seen || 0) - (p.last_seen || 0)) || (q.peak - p.peak));
    return { standings, champions: champions(snap), seconds: snap.seconds };
  }
  // what happens between lineages: the Story's lines, and the tallies
  function event(e, tell) {
    // an arena's lineages, or the species of a world started from slots (their names as the last
    // frame says them: a rename shows from the next line on)
    const named = match ? lineages : ((hooks.state.snapshot || {}).lineages || []);
    if (!named.length) return;
    const name = (i) => (named[i] ? `the ${named[i].name}` : `lineage ${i}`);
    if (e.what === 'contact') {
      const key = `contact:${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`;
      if (!told.has(key)) { told.add(key); tell(`First contact: ${name(e.a)} met ${name(e.b)}.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.uid, e.other] }); }
    } else if (e.what === 'raid') {
      if (match && e.killed && lineages[e.by]) lineages[e.by].kills += 1;
      const key = `raid:${e.by}:${e.on}`;
      if (e.killed && !told.has(key)) { told.add(key); tell(`A raid: one of ${name(e.by)} killed one of ${name(e.on)}.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.uid, e.victim] }); }
    } else if (e.what === 'last') {
      tell(`The last of ${name(e.lineage)} died; they are out.`, { uid: e.uid });
    } else if (e.what === 'hybrid') {
      const key = `hybrid:${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`;
      if (!told.has(key)) { told.add(key); tell(`A young one of ${name(e.a)} and ${name(e.b)} together was born.`, { x: e.x, y: e.y, uid: e.uid }); }
    } else if (e.what === 'friend') {
      const key = `friend:${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`;
      if (!told.has(key)) { told.add(key); tell(`A friendship across species: one of ${name(e.a)} and one of ${name(e.b)}.`, { uid: e.uid, cast: [e.uid, e.other] }); }
    } else if (e.what === 'over') {
      tell(e.winner !== undefined && e.winner !== null && e.winner >= 0 ? `The match is over: ${name(e.winner)} hold the ground.` : 'The match is over.', {});
    }
  }

  // -- drawing: the scoreboard's stream graph --------------------------------------------------------
  function stream(canvas) {
    const k = canvas.getContext('2d'); const W = canvas.width, H = canvas.height; k.clearRect(0, 0, W, H);
    if (series.length < 2) return;
    const most = Math.max(1, ...series.map((s) => s.counts.reduce((a, b) => a + b, 0)));
    let below = series.map(() => 0);
    lineages.forEach((l, i) => {
      k.beginPath();
      series.forEach((s, j) => { const x = (j / (series.length - 1)) * W; const y = H - ((below[j] + s.counts[i]) / most) * H; if (j) k.lineTo(x, y); else k.moveTo(x, y); });
      for (let j = series.length - 1; j >= 0; j--) k.lineTo((j / (series.length - 1)) * W, H - (below[j] / most) * H);
      k.closePath(); k.fillStyle = `hsl(${Math.round(l.hue * 360)} 65% 55% / .85)`; k.fill();
      below = below.map((v, j) => v + series[j].counts[i]);
    });
  }

  return {
    sources, bytesOf, fromFiles, start, frame, event, champions, stream, matchFile,
    keep: async (bytes) => { const out = await library.add(bytes); return out.ok ? out.entry : null; },
    species: () => (match ? match.species : []),
    active: () => !!match, lineages: () => lineages, ended: () => ended, clock,
    stop: () => { match = null; ended = null; },
  };
}
