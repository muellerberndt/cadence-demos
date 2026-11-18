// The species library on the page: a card for each species (a sample animal drawn from its genes'
// looks, its name, where it came from, its animals, what it was forked from; a badge for the ones on
// the server), and a species opened: its traits in plain words, its behaviour in the world it came
// from, its words, its line of forks and its arena record, with Rename (and a dice for a name),
// Duplicate, Export, Delete and Use in a new world. Names come from the voice's syllables (names.js).

import { library, serverLibrary, entryOf } from './library.js';
import { suggestName } from './names.js';
import { readZip, readNpy } from './wildfile.js';
import { shapeOf } from './shapes.js';
import { drawIcon } from './species.js';

const LOOKS = ['hue2', 'pattern', 'shade', 'body', 'leg_length', 'spikes', 'stalks'];
const PAIRS = { ear: ['ear_size', 'ear_form'], horn: ['horn_size', 'horn_form'], tail: ['tail_size', 'tail_form'], crest: ['crest_size', 'crest_form'] };
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : `${m} min`; };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// the sample's genes, averaged (by name), and its share of hunters
export async function sampleOf(bytes, genes) {
  const z = await readZip(bytes); const s = await readZip(z['sample.npz']);
  const g = readNpy(s['genome.npy']); const sp = s['species.npy'] ? readNpy(s['species.npy']) : null;
  const [n, G] = g.shape; const mean = {};
  (genes || []).forEach((gene, k) => { if (k < G) { let t = 0; for (let i = 0; i < n; i++) t += Number(g.data[i * G + k]); mean[gene.name] = t / Math.max(1, n); } });
  let hunters = 0; if (sp) for (const v of sp.data) if (Number(v) === 1) hunters += 1;
  return { n, mean, hunters: n ? hunters / n : 0 };
}
export function lookOf(mean) {
  const L = {}; for (const k of LOOKS) if (mean[k] !== undefined) L[k] = mean[k];
  for (const [k, [a, b]] of Object.entries(PAIRS)) if (mean[a] !== undefined) L[k] = [mean[a], mean[b] ?? 0.5];
  return L;
}
export function drawSpecies(canvas, entry, mean) {
  const k = canvas.getContext('2d');
  const sh = shapeOf({ uid: `lib-${entry.sid}`, look: mean ? lookOf(mean) : null, family: parseInt(String(entry.sid).slice(0, 6), 16) || 0 });
  drawIcon(k, sh, ((entry.hue ?? 0.5) % 1 + 1) % 1, canvas.width, canvas.height);
}

// traits in plain words: each a gene's mean against its range and the founders' start
function traits(mean, genes, hunters) {
  const g = Object.fromEntries((genes || []).map((x) => [x.name, x]));
  const level = (name, words = ['low', 'middling', 'high']) => {
    const x = g[name]; const v = mean[name]; if (!x || v === undefined) return null;
    const r = (v - x.low) / Math.max(1e-9, x.high - x.low);
    const w = words[r < 0.34 ? 0 : r < 0.67 ? 1 : 2]; const d = v - x.start;
    const vs = Math.abs(d) < 0.03 * (x.high - x.low) ? 'as the founders' : d > 0 ? 'more than the founders' : 'less than the founders';
    return `${w} (${v.toFixed(2)}, ${vs})`;
  };
  const eyes = Math.round(mean.eyes || 2); const ranges = [0, 1, 2, 3].slice(0, eyes).map((i) => mean[`eye${i}_range`]).filter((v) => v !== undefined);
  const diet = hunters > 0.5 ? 'a hunter: it eats other animals' : (mean.gut || 0) > 0.5 ? 'both plants and meat' : 'a plant eater';
  return [
    ['Size', level('size', ['small', 'medium', 'large'])],
    ['Speed', level('legs', ['slow', 'steady', 'fast'])],
    ['Turning', level('agility', ['slow to turn', 'nimble', 'very nimble'])],
    ['Eyes', `${eyes} fields of view${ranges.length ? `, seeing about ${(ranges.reduce((a, b) => a + b, 0) / ranges.length).toFixed(1)} m` : ''}`],
    ['Hearing', mean.hearing !== undefined ? `calls heard from about ${mean.hearing.toFixed(0)} m` : null],
    ['Diet', diet],
    ['Bite and armour', [level('jaw', ['a weak bite', 'a fair bite', 'a hard bite']), level('armour', ['little armour', 'some armour', 'heavy armour'])].filter(Boolean).join('; ')],
    ['Brain', mean.width !== undefined ? `${Math.round(mean.width * 2)} neurons in two regions; recall of ${Math.round(mean.recall || 0)} moments, ${Math.round(mean.records || 0)} kept memories` : null],
    ['Learning', [level('eta', ['learns slowly', 'learns steadily', 'learns fast']), level('inherit', ['young start from scratch', 'young inherit part of what parents learned', 'young inherit what parents learned']), level('imitate', ['young copy little', 'young copy their parents', 'young copy their parents closely'])].filter(Boolean).join('; ')],
    ['Drives', [level('lust', ['little urge to breed', 'a fair urge to breed', 'a strong urge to breed']), level('care_drive', ['little care for young', 'some care for young', 'caring parents']), level('explore', ['cautious', 'curious', 'restless']), level('urge', ['quiet', 'talkative', 'very talkative'])].filter(Boolean).join('; ')],
  ].filter(([, v]) => v);
}
function behaviour(h) {
  const r = h.readings || {}; const out = [];
  const say = { young_per_animal: (v) => `${v.toFixed(1)} young raised each`, young_per_life: (v) => `${v.toFixed(1)} young raised in a life`, kills: (v) => `${v} kills`,
    mean_age_seconds: (v) => `${clock(v)} old on average`, life_seconds: (v) => `lives about ${clock(v)}`, foraging: (v) => `foraging: ${typeof v === 'number' ? v.toFixed(2) : v}` };
  for (const [k, v] of Object.entries(r)) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    out.push(say[k] ? say[k](v) : `${k.replace(/_/g, ' ')}: ${typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(2)) : v}`);
  }
  return out;
}

export function mountLibrary(hooks) {
  const { $, state } = hooks;
  let entries = []; let server = []; let open = null; let samples = new Map();
  const genes = () => (hooks.defaults() && hooks.defaults().page ? hooks.defaults().page.genes : state.genes) || [];

  async function sample(e) {
    if (!samples.has(e.sid)) samples.set(e.sid, await sampleOf(e.bytes, genes()).catch(() => null));
    return samples.get(e.sid);
  }
  function originText(h) {
    const o = h.origin || {};
    return [o.scenario ? `from ${hooks.scenarioName(o.scenario)}` : 'from a world', o.world_seconds ? `${clock(o.world_seconds)} of world time` : '', o.generation_max ? `generation ${o.generation_max}` : ''].filter(Boolean).join(', ');
  }
  async function draw() {
    entries = await library.list();
    const remote = hooks.server(); server = remote ? (await serverLibrary(remote).list()) || [] : [];
    const grid = $('m-lib-grid'); grid.textContent = '';
    if (!entries.length && !server.length) grid.innerHTML = '<p class="m-dim">No species yet. Save one from a world (Export, A species, or Runs), import a .species file, or start a world: its new species are kept here.</p>';
    for (const e of entries) grid.appendChild(card(e, false));
    for (const s of server) if (!entries.some((e) => e.sid === (s.sid || s.id))) grid.appendChild(card({ sid: s.sid || s.id, name: s.name, hue: s.hue, header: s, server: s }, true));
  }
  function card(e, onServer) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'm-sp-card'; b.dataset.sid = e.sid;
    b.innerHTML = '<canvas width="96" height="60"></canvas><div><b></b><span class="m-dim"></span><span class="m-dim m-sp-more"></span></div>';
    b.querySelector('b').textContent = e.name;
    if (onServer) { const t = document.createElement('i'); t.className = 'm-badge'; t.textContent = 'server'; b.querySelector('b').append(' ', t); }
    const h = e.header || {};
    b.querySelector('span').textContent = originText(h);
    b.querySelector('.m-sp-more').textContent = [`${(h.sample || []).length || h.animals || '?'} animals`, e.forked_from ? `forked from ${e.forked_from.name}` : '', e.backup_of ? `a backup of ${e.backup_of.name}` : ''].filter(Boolean).join(' · ');
    const c = b.querySelector('canvas');
    if (e.bytes) sample(e).then((s) => drawSpecies(c, e, s && s.mean)); else drawSpecies(c, e, null);
    b.onclick = () => (onServer ? fetchServer(e) : inspect(e.sid));
    return b;
  }
  async function fetchServer(e) {  // a server's species: brought into this browser to look at and use
    const bytes = await serverLibrary(hooks.server()).bytes(e.server.id || e.sid).catch(() => null);
    if (!bytes) { note('The server did not give the file.'); return; }
    const out = await library.add(bytes, { sid: e.sid, name: e.name });
    if (out.ok) inspect(out.entry.sid); else note(out.error);
  }
  const note = (t) => { $('m-lib-note').textContent = t || ''; };

  async function inspect(sid) {
    const e = await library.get(sid); if (!e) { draw(); return; }
    open = e; const h = e.header || {}; const s = await sample(e);
    const box = $('m-lib-inspect'); $('m-lib-grid').hidden = true; box.hidden = false;
    const kids = entries.filter((x) => (x.ancestry || []).some((a) => a.sid === e.sid));
    const line = [...(e.ancestry || []), { sid: e.sid, name: e.name, here: true }];
    box.innerHTML = `
      <div class="m-sp-top"><canvas width="160" height="100"></canvas>
        <div class="m-sp-name"><label class="m-field"><span>Name</span><span class="m-inline"><input id="m-lib-name" maxlength="24" spellcheck="false"><button type="button" class="m-dice" id="m-lib-dice" title="Another name" aria-label="Another name">🎲</button><button type="button" id="m-lib-rename">Rename</button></span></label>
        <p class="m-dim">${esc(originText(h))} · ${s ? s.n : (h.sample || []).length} animals in the file${e.forked_from ? ` · forked from ${esc(e.forked_from.name)}` : ''}${e.backup_of ? ` · a backup of ${esc(e.backup_of.name)}` : ''}</p></div></div>
      <div class="m-acts m-sp-acts"><button type="button" class="primary" id="m-lib-use">Use in a new world</button><button type="button" id="m-lib-dup">Duplicate</button><button type="button" id="m-lib-export">Export (.species)</button><button type="button" id="m-lib-delete">Delete</button><button type="button" id="m-lib-back">All species</button></div>
      <div class="m-sp-cols">
        <section><h3>Traits</h3><dl class="m-dl">${s ? traits(s.mean, genes(), s.hunters).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') : '<dd>The file’s genes could not be read.</dd>'}</dl></section>
        <section><h3>Behaviour where it came from</h3>${behaviour(h).length ? `<ul>${behaviour(h).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="m-dim">Its file holds no readings of its world.</p>'}
          <h3>Its words</h3>${(h.vocabulary || []).length ? `<ul class="m-words">${h.vocabulary.map((w) => `<li><b>${esc(w.word)}</b>${w.gloss ? ` <span>${esc(w.gloss)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="m-dim">No words in its file yet: words are kept when a species is saved from a world where it talks.</p>'}</section>
        <section><h3>Its line</h3><ol class="m-tree">${line.map((a, i) => `<li style="margin-left:${i * 12}px"${a.here ? ' class="m-here"' : ''}>${esc(a.name)}</li>`).join('')}${kids.map((k) => `<li style="margin-left:${line.length * 12}px" class="m-kid">${esc(k.name)} (forked from it)</li>`).join('')}</ol>
          <h3>Arena record</h3>${(e.record || []).length ? `<ul>${e.record.slice(-8).reverse().map((r) => `<li>${esc(r.text || '')}</li>`).join('')}</ul>` : '<p class="m-dim">No matches yet.</p>'}</section>
      </div>`;
    drawSpecies(box.querySelector('canvas'), e, s && s.mean);
    $('m-lib-name').value = e.name;
    $('m-lib-dice').onclick = () => { $('m-lib-name').value = suggestName(undefined, entries.map((x) => x.name)); };
    $('m-lib-rename').onclick = async () => {
      const name = $('m-lib-name').value.trim(); if (!name || name === e.name) return;
      const out = await library.rename(e.sid, name);
      if (!out.ok) { note(out.error); return; }
      const remote = hooks.server(); if (remote && server.some((x) => (x.sid || x.id) === e.sid)) serverLibrary(remote).rename(e.sid, name).catch(() => {});
      await hooks.renamed(e.sid, name);  // a world that carries it says the new name from its next line
      note(`Renamed: ${name}.`); await draw(); inspect(e.sid);
    };
    $('m-lib-dup').onclick = async () => { const out = await library.duplicate(e.sid); note(out.ok ? `A backup copy: ${out.entry.name}.` : out.error); await draw(); if (out.ok) inspect(out.entry.sid); };
    $('m-lib-export').onclick = async () => { hooks.download(await library.fileOf(e), `${e.name.replace(/[^\w.-]+/g, '-').toLowerCase() || 'species'}.species`); };
    $('m-lib-delete').onclick = async () => {
      if (!confirm(`Delete ${e.name} from this browser’s library? Its exported files and the worlds it lives in keep it.`)) return;
      await library.remove(e.sid); note(`${e.name} is deleted.`); back();
    };
    $('m-lib-use').onclick = () => { $('m-library').hidden = true; hooks.useInWorld(e); };
    $('m-lib-back').onclick = back;
  }
  function back() { open = null; $('m-lib-inspect').hidden = true; $('m-lib-grid').hidden = false; draw(); }

  $('m-lib-file').addEventListener('change', async (ev) => {
    const files = [...ev.target.files]; ev.target.value = ''; const said = [];
    for (const f of files) {
      try { const out = await library.add(new Uint8Array(await f.arrayBuffer())); said.push(out.ok ? (out.again ? `${out.entry.name} was here already` : `${out.entry.name} is in the library`) : `${f.name}: ${out.full ? 'this browser’s storage is full' : out.error}`); }
      catch (error) { said.push(`${f.name}: ${error.message}`); }
    }
    note(said.join('; ')); draw();
  });
  $('m-lib').onclick = async () => { $('m-library').hidden = false; note(''); await library.migrate(); back(); };
  $('m-lib-close').onclick = () => { $('m-library').hidden = true; };

  // a species saved from a world: kept in the library (and given to download where asked)
  async function save(bytes, extra = {}) {
    const out = await library.add(bytes, extra);
    if (out.ok && hooks.server()) serverLibrary(hooks.server()).upload(await library.fileOf(out.entry)).catch(() => {});
    return out;
  }
  return { draw, inspect, save, list: () => library.list(), entryOf };
}
