// Glosses: what the animals' words go with, read from this world's own history, for the page only.
//
// The reader adds nothing to any brain. It watches every call: the word (its notes), the caller's
// tribe (its family) and the caller's situation as the page's snapshot shows it at that moment
// (food in reach, a beast near, its partner near, its young near, its parent far, hurt, night),
// and whom it may be calling: its own young one farthest away, or an animal that heard it and
// called back within ANSWER seconds. A word earns a gloss for a situation when the word goes with it far more
// often than calls in general do: at least MIN calls, the situation in at least HALF of them, at
// least LIFT times the rate over its group's calls, and a z score of at least Z against that rate (about
// one chance in a thousand). A word said mostly to one particular animal (its answerer, or the
// speaker's far young one), an animal its group's other words are rarely said to, is that
// animal's name. A word goes with night only when said on two
// nights or more. Words are read per species and per tribe (its family) within it, so two kinds of
// animal that meet keep their words apart, and a word one kind takes from the other is told. A tribe's own counts gloss its words once they
// are many enough; else the world's do. Each first gloss is told as a story line.

export const FEATURES = ['food', 'beast', 'partner', 'young', 'parent_far', 'pain', 'night'];
const SHOW = {
  food: '🍓 food', beast: '⚠ beast!', partner: '♥ mate', young: '🐣 little one',
  parent_far: 'Mama?', pain: 'ow!', night: '☾ night',
};
const TELL = {
  food: 'food', beast: 'the beast', partner: 'a mate', young: 'little one',
  parent_far: '"where is mama?"', pain: 'pain', night: 'night',
};
const ARROWS = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
export const MIN = 8, HALF = 0.5, LIFT = 1.6, Z = 3.1;
const NAME_MIN = 6, NAME_SHARE = 0.5, NAME_BASE = 0.15, ANSWER = 3;

function blank() { return { n: 0, f: new Array(FEATURES.length).fill(0), addr: new Map(), addrN: 0, speakers: new Set(), dirs: new Array(8).fill(0), nights: new Set() }; }

// the caller's situation as the snapshot shows it: an object of FEATURES' booleans, the bearing of
// the nearest ripe food within 6 m (an index into ARROWS, screen-up north) and the nearest animal
export function featuresOf(uid, snap, partners = new Map()) {
  if (!snap) return null;
  const a = snap.animals.find((x) => x.uid === uid);
  if (!a) return null;
  const out = { feats: {}, dir: -1, young_far: -1, day: snap.calendar ? snap.calendar.day : 0, time: snap.seconds || 0 };
  let food = Infinity, fx = 0, fy = 0;
  const plants = snap.plants || [], ripe = snap.ripe || [];
  for (let i = 0; i < plants.length; i++) {
    if (!ripe[i]) continue;
    const d = Math.hypot(plants[i][0] - a.x, plants[i][1] - a.y);
    if (d < food) { food = d; fx = plants[i][0]; fy = plants[i][1]; }
  }
  out.feats.food = food < 1.5;
  if (food < 6) out.dir = ((Math.round(Math.atan2(fy - a.y, fx - a.x) / (Math.PI / 4)) % 8) + 8) % 8;
  const extra = snap.extra || {};
  const beasts = [...(extra.predators || []), ...(extra.herd || [])];
  let beast = beasts.some((b) => Math.hypot(b[0] - a.x, b[1] - a.y) < 8);
  let farthest = 4;  // its own young one farthest away, beyond 4 m: whom a parent may be calling
  for (const o of snap.animals) {
    if (o.uid === uid) continue;
    const d = Math.hypot(o.x - a.x, o.y - a.y);
    if (o.species === 1 && a.species !== 1 && d < 6) beast = true;  // a hunter, to a grazer
    if (o.parent === uid && o.young && d > farthest) { farthest = d; out.young_far = o.uid; }
  }
  out.feats.beast = beast;
  const mate = partners.get(uid);
  out.feats.partner = mate !== undefined && snap.animals.some((o) => o.uid === mate && Math.hypot(o.x - a.x, o.y - a.y) < 4);
  out.feats.young = snap.animals.some((o) => o.parent === uid && o.young && Math.hypot(o.x - a.x, o.y - a.y) < 5);
  const parent = a.young && a.parent >= 0 ? snap.animals.find((o) => o.uid === a.parent) : null;
  out.feats.parent_far = Boolean(a.young && (!parent || Math.hypot(parent.x - a.x, parent.y - a.y) > 6));
  out.feats.pain = Boolean(a.sick);
  out.feats.night = (snap.light !== undefined ? snap.light : 1) < 0.5;
  return out;
}

export class Glosses {
  constructor({ story = () => {}, spell = (w) => w } = {}) {
    this.story = story; this.spell = spell;
    this.groups = new Map();  // 's<species>' and 's<species>:<family>' → {words: Map(word → counts), all}
    this.spoken = new Map();  // word → the species that say it
    this.pending = [];        // recent calls: {word, keys, uid, heard, t, answered}
    this.told = new Set();
    this.bubbles = 0; this.glossed = 0;
  }

  _group(key) { let g = this.groups.get(key); if (!g) { g = { words: new Map(), all: blank() }; this.groups.set(key, g); } return g; }

  // one call: its word (notes), who said it ({uid, species, family}) and its situation (featuresOf)
  observe(notes, who, sit) {
    if (!sit || !notes || !notes.length) return;
    const word = notes.join(','), uid = who.uid;
    const add = (c) => {
      c.n++; FEATURES.forEach((f, k) => { if (sit.feats[f]) c.f[k]++; });
      if (sit.dir >= 0 && sit.feats.food !== undefined) c.dirs[sit.dir]++;
      c.speakers.add(uid);
      if (sit.feats.night) c.nights.add(sit.day || 0);
    };
    const keys = [`s${who.species}`, `s${who.species}:${who.family}`];
    for (const key of keys) {
      const g = this._group(key);
      if (!g.words.has(word)) g.words.set(word, blank());
      add(g.words.get(word)); add(g.all);
    }
    const t = sit.time || 0;
    if (sit.young_far >= 0) this._addressed(word, keys, sit.young_far);
    // an answer: a call by an animal that heard another's call within ANSWER seconds
    this.pending = this.pending.filter((p) => t - p.t <= ANSWER);
    for (const p of this.pending) {
      if (p.uid !== uid && !p.answered && p.heard && p.heard.has(uid)) { p.answered = true; this._addressed(p.word, p.keys, uid); }
    }
    this.pending.push({ word, keys, uid, heard: null, t, answered: false });
    const species = this.spoken.get(word) || new Set();
    if (!species.has(who.species) && species.size) this._borrowed(word, notes, who.species, species);
    species.add(who.species); this.spoken.set(word, species);
    this._tell(word, who, notes);
  }

  // who heard a call (a `heard` event: its caller and listeners), for the answers
  heard(caller, listeners) {
    for (let k = this.pending.length - 1; k >= 0; k--) {
      const p = this.pending[k];
      if (p.uid === caller && !p.heard) { p.heard = new Set(listeners.filter((u) => u !== caller)); return; }
    }
  }

  _addressed(word, keys, to) {
    for (const key of keys) {
      const g = this.groups.get(key); const c = g && g.words.get(word);
      if (!c) continue;
      c.addr.set(to, (c.addr.get(to) || 0) + 1); c.addrN++;
      g.all.addr.set(to, (g.all.addr.get(to) || 0) + 1); g.all.addrN++;
    }
  }

  // the gloss of a word as a speaker's tribe uses it (its own counts when it has enough, else its
  // species'): the situation it goes with, or an animal's name, or null when its meaning is not
  // clear. Two species keep their words apart.
  meaning(notes, who) {
    const word = notes.join(',');
    const tribe = this.groups.get(`s${who.species}:${who.family}`);
    const own = tribe && tribe.words.get(word);
    if (own && own.n >= MIN) { const m = this._read(own, tribe.all); if (m) return { ...m, tribe: true }; }
    const sp = this.groups.get(`s${who.species}`);
    const c = sp && sp.words.get(word);
    return c ? this._read(c, sp.all) : null;
  }

  _read(c, base) {
    if (c.n < MIN || base.n < 2 * MIN) return null;
    let best = null;
    FEATURES.forEach((f, k) => {
      const p = base.f[k] / base.n; const share = c.f[k] / c.n;
      if (p <= 0 || p >= 1 || share < HALF || share < LIFT * p) return;
      if (f === 'night' && c.nights.size < 2) return;  // a word of one night is a word of that time, not of night
      const z = (c.f[k] - c.n * p) / Math.sqrt(c.n * p * (1 - p));
      if (z >= Z && (!best || z > best.z)) best = { what: f, z, share };
    });
    if (best) {
      let dir = -1;
      if (best.what === 'food') { const m = Math.max(...c.dirs); const sum = c.dirs.reduce((s, v) => s + v, 0); if (sum >= MIN && m / sum >= 0.6) dir = c.dirs.indexOf(m); }
      return { what: best.what, text: SHOW[best.what] + (dir >= 0 ? ` ${ARROWS[dir]}` : ''), z: best.z };
    }
    if (c.addrN >= NAME_MIN && c.addrN >= 0.3 * c.n) {  // a name: said to one animal, which other words rarely are
      let top = -1, most = 0;
      for (const [u, k] of c.addr) if (k > most) { most = k; top = u; }
      const elsewhere = ((base.addr.get(top) || 0) - most) / Math.max(1, base.addrN - c.addrN);
      if (top >= 0 && most / c.addrN >= NAME_SHARE && elsewhere <= NAME_BASE) {
        return { what: 'name', of: top, text: `→ ${top}`, z: 0 };
      }
    }
    return null;
  }

  // the words a species says most, each with its gloss where the world's calls make it clear
  vocabulary(species = 0, most = 16) {
    const g = this.groups.get(`s${species}`); if (!g) return [];
    return [...g.words.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, most).map(([word, c]) => {
      const notes = word.split(',').map(Number); const m = (this.taught && this.taught.get(word)) || this._read(c, g.all);
      return { word: this.spell(notes), notes, said: c.n, gloss: m ? m.text : null };
    });
  }

  // a taught vocabulary (the scenario taught_words, from the snapshot): its words' glosses are known
  teach(vocab) {
    const SHOWN = { food: SHOW.food, beast: SHOW.beast, where: '❓ where are you?', here: '🙋 here!', mate: SHOW.partner, young: SHOW.young };
    this.taught = new Map();
    for (const words of Object.values(vocab.words || {})) {  // each lineage's vocabulary
      for (const [c, w] of Object.entries(words)) this.taught.set(w.join(','), { what: c, text: SHOWN[c] || c });
    }
    for (const [u, w] of Object.entries(vocab.names || {})) this.taught.set(w.join(','), { what: 'name', of: Number(u), text: `📛 ${u}` });
  }

  // the bubble's text: the gloss beside the syllables, else the syllables alone
  label(notes, who, spelled) {
    const known = this.taught && notes && this.taught.get(notes.join(','));
    const m = known || (notes && notes.length && who ? this.meaning(notes, who) : null);
    this.bubbles++; if (m) this.glossed++;
    return m ? `${m.text} · ${spelled}` : spelled;
  }

  _tell(word, who, notes) {
    const m = this.meaning(notes, who);
    if (!m) return;
    const said = this.spell(notes);
    const key = `${who.species}:${m.tribe ? who.family : '*'}:${word}:${m.what}`;
    if (this.told.has(key)) return;
    this.told.add(key);
    const where = m.tribe ? `In tribe ${who.family}` : 'Among them';
    if (m.what === 'name') this.story(`${where}, '${said}' is said to animal ${m.of}: its name`);
    else this.story(`${where}, '${said}' means ${TELL[m.what]}`);
    const c = this.groups.get(`s${who.species}`).words.get(word);
    if (m.what === 'beast' && c && c.speakers.size >= 5 && !this.told.has(`spread:${who.species}:${word}`)) {
      this.told.add(`spread:${who.species}:${word}`); this.story(`A word for the beast spreads: '${said}', said by ${c.speakers.size} animals`);
    }
  }

  // a word another species says first said by this one: told once, with what it meant there
  _borrowed(word, notes, species, from) {
    const key = `borrow:${species}:${word}`;
    if (this.told.has(key)) return;
    for (const other of from) {
      const g = this.groups.get(`s${other}`); const c = g && g.words.get(word);
      const m = c && this._read(c, g.all);
      if (m && m.what !== 'name') {
        this.told.add(key);
        this.story(`'${this.spell(notes)}', ${TELL[m.what]} to their neighbours, is now said by a second kind of animal: borrowed`);
        return;
      }
    }
  }

  share() { return this.bubbles ? this.glossed / this.bubbles : 0; }
  table() {  // every glossed word of each species: for the checks and the measures
    const out = [];
    for (const [key, g] of this.groups) {
      if (key.includes(':')) continue;
      for (const [word, c] of g.words) { const m = this._read(c, g.all); if (m) out.push({ species: key, word, ...m, n: c.n }); }
    }
    return out;
  }
}
