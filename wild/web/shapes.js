// An animal's body from its look (the engine's v2 shape genes), and the species it belongs to, for
// both renderers.
//
// Each animal's `look`: {hue2, pattern, shade, body, leg_length, ear: [size, form], horn: [size,
// form], tail: [size, form], crest: [size, form], spikes, stalks}. hue2 is the markings' colour;
// pattern falls in four bins (plain, spots, stripes, bands), its place within the bin the density;
// shade the lightness; body the length over the width; a size of 0 means the part is absent. The
// frame's `clades` are the species the census finds: {id, name, count, born, from, hue, hue2, ...};
// each animal carries its `clade`. With ?shapes=stub (before the engine sends them) every family
// gets a random look and stands for a clade.

const params = new URLSearchParams(location.search);
export const STUB = params.get('shapes') === 'stub';

export const DEFAULT = { length: 1, width: 1, leg: 0, legs: 4, ear: 0, earSize: 0, horn: 0, curl: 0, tail: 0, tailSize: 0.5,
  crest: 0, crestHead: false, spikes: 0, stalks: 0, hue2: null, pattern: 0, density: 0, shade: null };
export const EARS = ['none', 'round', 'long', 'pointed'];
export const TAILS = ['stub', 'long', 'fluffy', 'spiked'];
export const PATTERNS = ['plain', 'spots', 'stripes', 'bands'];

const hash = (i, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cache = new Map();

function fromLook(L) {  // the engine's look, as each part of the drawing
  const pair = (v) => (Array.isArray(v) ? v : [v ?? 0, 0.5]);
  const [earS, earF] = pair(L.ear), [hornS, hornF] = pair(L.horn), [tailS, tailF] = pair(L.tail), [crestS, crestF] = pair(L.crest);
  const ratio = clamp(L.body ?? 1, 0.6, 1.8);  // length over width: stubby to snake-like, a little exaggerated
  const p = clamp(L.pattern ?? 0, 0, 0.9999); const bin = Math.floor(p * 4);
  return {
    length: Math.pow(ratio, 0.85), width: Math.pow(ratio, -0.6), leg: clamp(((L.leg_length ?? 0.5) - 0.3) / 1.2, 0, 1), legs: 4,
    ear: earS > 0.02 ? 1 + Math.min(2, Math.floor(earF * 3)) : 0, earSize: earS,
    horn: hornS, curl: hornF, tail: tailS > 0.02 ? Math.min(3, Math.floor(tailF * 4)) : -1, tailSize: tailS,
    crest: crestS, crestHead: crestF >= 0.5, spikes: clamp(L.spikes ?? 0, 0, 1), stalks: clamp(L.stalks ?? 0, 0, 1),
    hue2: L.hue2 ?? null, pattern: bin, density: p * 4 - bin, shade: L.shade ?? null,
  };
}

export function stubLook(a) {  // a random look for each family, varied a little for each animal (the engine's names)
  const f = (a.family ?? a.uid) * 13.7 + 1, u = a.uid * 0.71;
  const pick = (k, spread = 0.16) => clamp(hash(f, k) + (hash(u, k) - 0.5) * spread, 0, 1);
  const wild = hash(f, 99) > 0.55;  // some lines are really strange
  const part = (k, chance) => [hash(f, k) < chance ? 0 : 0.2 + 0.8 * pick(k + 1), pick(k + 2)];
  return {
    hue2: (hash(f, 18) + 0.5) % 1, pattern: pick(19, 0.05), shade: 0.35 + 0.4 * pick(20),
    body: 0.6 + 1.2 * pick(1) ** (wild ? 0.7 : 1.3), leg_length: 0.2 + 1.3 * (wild ? pick(3) : pick(3) * 0.45),
    ear: part(5, 0.25), horn: part(8, 0.55), tail: part(11, 0.1), crest: part(14, 0.6),
    spikes: hash(f, 17) > 0.55 ? pick(18) : 0, stalks: wild && hash(f, 21) > 0.35 ? pick(22) : 0,
  };
}

export function lookOf(a) { return a.look || (STUB && !a.beast ? stubLook(a) : null); }

export function shapeOf(a) {  // a body's drawing; its genes are fixed for its life, so it is kept by uid
  let s = cache.get(a.uid);
  if (!s) { const L = lookOf(a); s = L ? fromLook(L) : DEFAULT; cache.set(a.uid, s); if (cache.size > 6000) cache.clear(); }
  return s;
}
export function forget() { cache.clear(); }  // a new world: its animals' uids start again

// Species: the census's clades. A clade's name is spelled by the engine; with the stub, a family
// stands for a clade and its name is made of syllables.
const SYLL = ['bo', 'ka', 'zu', 'mi', 'ra', 'plo', 'nek', 'tu', 'fi', 'gra', 'wum', 'zee', 'lo', 'pi', 'dru', 'sha', 'kip', 'mo', 'yu', 'vex'];
export function nameOf(id) {
  const n = 2 + Math.floor(hash(id, 5) * 2); let s = '';
  for (let k = 0; k < n; k++) s += SYLL[Math.floor(hash(id, k + 11) * SYLL.length)];
  return s[0].toUpperCase() + s.slice(1);
}
export function speciesName(name, id) { const n = name || nameOf(id); return n[0].toUpperCase() + n.slice(1); }  // the engine spells its clades' names in lower case
export function cladeOf(a) {
  if (a.clade !== undefined && a.clade !== null && a.clade >= 0) return a.clade;
  return STUB && !a.beast ? (a.family ?? 0) : null;
}
// the frame's clades, or with the stub, the families as clades (named, counted, coloured)
export function cladesOf(snap) {
  if (snap && snap.clades) return snap.clades;
  if (!STUB || !snap) return [];
  const by = new Map();
  for (const a of snap.animals) { const id = cladeOf(a); if (id === null) continue; const c = by.get(id) || { id, name: nameOf(id), count: 0, born: 0, from: id % 3 === 0 ? -1 : Math.floor(id / 2), hue: a.hue, hue2: stubLook(a).hue2 }; c.count++; by.set(id, c); }
  return [...by.values()];
}
// a colour each species keeps on the page (rings, legend, charts): spread by the golden ratio, so
// species read apart even when their bodies' colours are alike
export function cladeHue(id) { return ((id * 0.61803398875) % 1 + 1) % 1; }
