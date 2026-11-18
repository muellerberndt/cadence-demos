// What happens in the world, read from its events and frames: the scenes the Director cuts to
// (director.js) and the sentences of the Story (story.js). The same in every engine: it reads only
// the events and the snapshots the page receives.
//
// A scene: {key, kind, drama, at, x, y, cast, lead, wide, track, caption}. `drama` ranks it (kills
// and fellings highest, a read sign lowest), `at` is the page time it last changed (an ongoing
// fight or courtship keeps it fresh), `cast` the animals in it, `lead` the one the camera follows,
// `wide` a scene for a wider shot, `track` a thing the wide shot keeps in frame (the tornado, the
// herd). A story line: {text, seconds, x, y, uid, cast}.
//
// Cheap at 400 animals: each event costs a few map lookups; each frame one map of the animals;
// the scans that look at the whole population (meetings, hunters in the grass, the young watching
// their parents, who shelters from a tornado) run once a second, on a grid.
//
// The v2 fields (clade, clades, watching, copied, young, parent, the refused event) are read when
// the engine sends them. With ?shapes=stub, families stand for species (shapes.js), a young near
// its parent doing what its parent does stands for one copying it, and a body asking to mate while
// touching one of another family stands for a refused courtship.

import { cladeOf, cladesOf, speciesName, STUB } from './shapes.js';
import { feastStory } from './feast-story.js';
import { tidesStory } from './tides-story.js';
import { labyrinthStory } from './labyrinth-story.js';
import { Glosses, featuresOf } from './glosses.js';

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const number = (n) => (n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const quote = (w) => `“${w}”`;
const plural = (n, one, many) => (n === 1 ? one : many);
const MILESTONES = [10, 20, 30, 50, 100, 200, 400];
const GENERATIONS = [2, 3, 5, 10, 20, 30, 50, 100, 150, 200, 300, 500];
const COPY = { kick: 'kick', call: 'call', grab: 'grab', drop: 'drop', bite: 'bite', guard: 'shield', display: 'display', mark: 'writing', mate: 'courting', run: 'run', left: 'turn', right: 'turn', walk: 'walk', rest: 'rest', eat: 'meal', push: 'push' };
const SMALL = { attack: 1, birth: 1, mate: 1, refused: 1, fed: 1, nursed: 1, mark: 1, read: 1 };  // kinds the onlookers are named for

export function createHappenings(state, { story = () => {} } = {}) {
  const scenes = new Map();
  let by = new Map(); let snap = null; let seconds = 0; let twoKinds = false;
  let cladeById = new Map();
  const parentOf = new Map();  // young → parent, from the births (the v2 `parent` field when sent)
  const courting = new Map();  // uid → partner, from the courtships
  const hits = new Map();      // victim → its recent bites [{by, at, guard}]
  const hurtBy = new Map();    // uid → {by, at}: what hurt it last
  const lastWord = new Map();  // speaker → its last word
  const spelled = new Map();   // a word's notes → its spelling, from the calls and signs that carry both
  const posts = new Map();     // a sign's place → its word
  const lastHeard = new Map(); // listener → {from, word, at}: the last call it heard
  const heardWords = new Map(); // listener → Map(word → from): the words it heard others say
  const words = new Map();     // word → {first, took: Set, next}: who took it up after hearing it
  const talks = new Map();     // 'a:b' → an exchange of calls {turns, words, last, speaker}
  const still = new Map();     // hunter → {x, y, since, waited}: lying in wait in the grass
  const met = new Map();       // 'p:q' → page time two kinds last met
  const told = new Map();      // a story's rate limit: key → world seconds
  const firsts = new Set();
  const kills = new Map(), broods = new Map(), readers = new Map();  // kills by a killer, young by a parent, readers by a sign
  const tally = { storm: null, genTop: -1, startGen: -1, spread: 0 };
  // what each word goes with, read from this world's calls (glosses.js): display only, shown in the
  // bubbles beside the syllables, each first meaning told
  state.glosses = new Glosses({ story: (text) => tell(text), spell: (notes) => spelled.get(notes.join(',')) || notes.join('·') });
  let lastScan = 0;

  // -- naming ------------------------------------------------------------------------------------------
  function kindOf(a) {  // a species' name, or hunter / grazer in a world of two, or null
    if (!a) return null;
    const cl = cladeOf(a); if (cl !== null) { const c = cladeById.get(cl); return speciesName(c && c.name, cl); }
    if (twoKinds) return a.species === 1 ? 'hunter' : 'grazer';
    return null;
  }
  const many = (k) => (k === 'hunter' || k === 'grazer' ? `${k}s` : k);  // a species' name is its own plural
  const article = (k) => (/^[aeiou]/i.test(k) ? 'an' : 'a');
  function one(uid, a = by.get(uid)) { const k = kindOf(a); return k ? `${article(k)} ${k}` : `animal ${uid}`; }
  function other(uid, ref, a = by.get(uid)) {  // "another Bofu" beside one of its kind, else as one()
    const k = kindOf(a); return k && k === kindOf(by.get(ref)) ? `another ${k}` : one(uid, a);
  }
  function edge(x, y) {  // where a thing comes from, as a compass side of the ground
    const g = state.ground || { width: 24, height: 24 }; const dx = x - g.width / 2, dy = y - g.height / 2;
    return Math.abs(dx) / g.width > Math.abs(dy) / g.height ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'north' : 'south');
  }
  const ORDINAL = { 3: 'third', 5: 'fifth', 10: 'tenth', 20: 'twentieth', 50: 'fiftieth' };
  function group(uids) {  // "four Bofu", "three hunters", "five animals"
    const ks = new Set(uids.map((u) => kindOf(by.get(u))));
    const n = uids.length; const k = ks.size === 1 ? [...ks][0] : null;
    return k ? `${number(n)} ${n === 1 ? k : many(k)}` : `${number(n)} ${plural(n, 'animal', 'animals')}`;
  }
  function pair(a, b) {  // "two Bofu", "a Bofu and a Lili", "animal 3 and animal 9"
    const ka = kindOf(by.get(a)), kb = kindOf(by.get(b));
    return ka && ka === kb ? `two ${many(ka)}` : `${one(a)} and ${one(b)}`;
  }
  function caveName(c) {  // the east cave, the cave in the middle, the cave
    const caves = (snap && snap.caves) || []; const cave = caves[c]; if (!cave || caves.length < 2) return 'the cave';
    const g = state.ground || { width: 24, height: 24 }; const dx = cave[0] - g.width / 2, dy = cave[1] - g.height / 2;
    if (Math.hypot(dx, dy) < 0.18 * Math.min(g.width, g.height)) return 'the cave in the middle';
    const names = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
    return `the ${names[Math.round(((Math.atan2(dy, dx) / (Math.PI * 2)) * 8 + 8)) % 8]} cave`;
  }
  function span(s) { const n = s < 90 ? Math.max(1, Math.round(s)) : Math.round(s / 60); return `${n} ${s < 90 ? plural(n, 'second', 'seconds') : plural(n, 'minute', 'minutes')}`; }
  function inGrass(x, y) {
    const g = state.ground; if (!g) return false;
    const t = g.kind ? g : (snap && snap.ground && snap.ground.kind ? snap.ground : null);  // the v2 map's kinds: grass, forest, rich hide a body
    if (t) { const i = Math.floor(x / (t.cell || 1)), j = Math.floor(y / (t.cell || 1)); const k = t.kind[j * t.cols + i] | 0; return k === 1 || k === 2 || k === 3; }
    return !!(g.grass && g.grass[Math.floor(x)] && g.grass[Math.floor(x)][Math.floor(y)]);
  }

  // -- scenes and lines ---------------------------------------------------------------------------------
  function scene(key, kind, drama, props) {
    const now = performance.now(); let s = scenes.get(key);
    if (!s) { s = { key, kind, born: now, cast: [], wide: false }; scenes.set(key, s); if (scenes.size > 90) scenes.delete(scenes.keys().next().value); }
    Object.assign(s, props, { kind, drama, at: now });
    return s;
  }
  function tell(text, where = {}, key = null, gap = 0) {
    if (key) { const t = told.get(key); if (t !== undefined && seconds - t < gap && seconds >= t) return; told.set(key, seconds); }
    story({ text, seconds, x: where.x, y: where.y, uid: where.uid ?? null, cast: where.cast || [] });
  }
  const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const feast = feastStory({ scene, tell, one, edge, caveName, number, cap });
  const tides = tidesStory({ scene, tell, one, number, cap, state });
  const maze = labyrinthStory({ scene, tell, one, number, cap });

  // -- events -----------------------------------------------------------------------------------------------
  function event(e) {
    const now = performance.now();
    switch (e.what) {
      case 'attack': {
        const v = by.get(e.victim); const guard = !!(v && v.action === 'guard');
        let list = hits.get(e.victim); if (!list) { list = []; hits.set(e.victim, list); }
        list.push({ by: e.uid, at: now, guard }); if (list.length > 16) list.shift();
        hurtBy.set(e.victim, { by: 'bite', at: now });
        const recent = list.filter((h) => now - h.at < 6000); const biters = [...new Set(recent.map((h) => h.by))];
        if (recent.length < 2 && !guard) break;  // one bite is a nip; two or more, or a raised shield, a fight
        const shields = recent.some((h) => h.guard);
        const caption = biters.length >= 2 ? `${cap(group(biters))} gang up on ${one(e.victim)}`
          : shields ? `${cap(one(e.uid))} bites; ${other(e.victim, e.uid)} raises its shield` : `${cap(pair(e.uid, e.victim))} fight`;
        scene(`fight:${e.victim}`, 'fight', biters.length >= 2 ? 7 : shields ? 6 : 5, { x: e.x, y: e.y, cast: [e.uid, e.victim, ...biters.filter((u) => u !== e.uid)], lead: e.uid, wide: biters.length >= 3, caption });
        break;
      }
      case 'hit': if (e.uid >= 0) scene(`hit:${e.uid}`, 'stone', 5, { x: e.x, y: e.y, cast: [e.uid, e.victim], lead: e.uid, caption: `${cap(one(e.uid))} kicks a stone into ${one(e.victim)}` }); break;
      case 'hurt': hurtBy.set(e.uid, { by: e.by, at: now }); break;
      case 'trapped': scene(`trap:${e.uid}`, 'trap', 5, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} falls into a pit` }); break;
      case 'death': death(e, now); break;
      case 'birth': birth(e, now); break;
      case 'mate': {
        courting.set(e.uid, e.partner); courting.set(e.partner, e.uid);
        scene(`court:${pairKey(e.uid, e.partner)}`, 'court', 6, { x: e.x, y: e.y, cast: [e.uid, e.partner], lead: e.uid, caption: `${cap(pair(e.uid, e.partner))} court` });
        break;
      }
      case 'refused': refused(e); break;
      case 'tornado': {
        if (e.formed) {
          tally.storm = { at: seconds, flung: new Set(), burst: [], dead: 0, shelter: new Map(), x: e.x, y: e.y };
          tell(`A tornado formed at the ${edge(e.x, e.y)} edge.`, { x: e.x, y: e.y });
          scene('tornado', 'tornado', 7, { x: e.x, y: e.y, cast: [], wide: true, track: 'tornado', radius: 9, caption: 'A tornado forms at the edge of the world' });
        } else {
          stormTold(e); scenes.delete('tornado');
        }
        break;
      }
      case 'flung': {
        const st = tally.storm || (tally.storm = { at: seconds, flung: new Set(), burst: [], dead: 0, shelter: new Map(), x: e.x0, y: e.y0 });
        st.flung.add(e.uid); st.burst = st.burst.filter((b) => now - b.at < 4000); st.burst.push({ uid: e.uid, at: now });
        const n = new Set(st.burst.map((b) => b.uid)).size;
        scene('tornado', 'tornado', n >= 3 ? 9 : 8, { x: e.x0, y: e.y0, cast: st.burst.map((b) => b.uid), wide: true, track: 'tornado', radius: 9, caption: `The tornado flings ${n === 1 ? one(e.uid) : `${number(n)} animals`}` });
        break;
      }
      case 'herd': if (e.arrived) tell(`A herd came through from the ${edge(e.x, e.y)}.`, { x: e.x, y: e.y }, 'herd', 60); if (e.arrived) scene('herd', 'herd', 4, { x: e.x, y: e.y, cast: [], wide: true, track: 'herd', radius: 10, caption: 'A herd comes through' }); break;
      case 'hunted': scene('herd-kick', 'herd', 6, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, wide: true, track: 'herd', radius: 6, caption: `A herd beast kicks back at ${one(e.uid)}` }); break;
      case 'felled': {
        const n = (e.by || []).length;
        scene('felled', 'felled', 10, { x: e.x, y: e.y, cast: e.by || [], lead: (e.by || [])[0], wide: true, radius: 6, caption: `${cap(group(e.by || []))} bring down a herd beast` });
        tell(`${cap(group(e.by || []))} brought down a herd beast.`, { x: e.x, y: e.y, uid: (e.by || [])[0], cast: e.by }, n < 3 ? 'felled-few' : null, 20);
        break;
      }
      case 'mark': {
        const first = !firsts.has('sign'); firsts.add('sign');
        posts.set(`${Math.round(e.x * 20)},${Math.round(e.y * 20)}`, e.spelled); if (posts.size > 600) posts.delete(posts.keys().next().value);
        spelled.set((e.notes || []).join(','), e.spelled);
        scene(`sign:${e.uid}`, 'sign', first ? 7 : 4, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} writes ${quote(e.spelled)} on a post` });
        if (first) tell(`The first sign was written: ${quote(e.spelled)}.`, { x: e.x, y: e.y, uid: e.uid });
        break;
      }
      case 'read': {
        const sg = ((snap && snap.signs) || []).find((g) => Math.abs(g.x - e.x) < 0.05 && Math.abs(g.y - e.y) < 0.05);
        const w = posts.get(`${Math.round(e.x * 20)},${Math.round(e.y * 20)}`) || (sg && sg.spelled) || spelled.get((e.notes || []).join(',')) || (e.notes || []).join('·');
        const writer = e.by === e.uid ? 'itself' : one(e.by);
        scene(`read:${e.uid}`, 'sign', 4, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} reads ${quote(w)}, written by ${writer}` });
        const sk = `${e.by}:${w}`; let rs = readers.get(sk); if (!rs) { rs = new Set(); readers.set(sk, rs); if (readers.size > 400) readers.delete(readers.keys().next().value); }  // a writer's word, on all its posts
        if (e.by !== e.uid && !rs.has(e.uid)) { rs.add(e.uid); if ([5, 10, 20, 40].includes(rs.size)) tell(`Animal ${e.by}'s sign ${quote(w)} has been read by ${rs.size} animals.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.by] }); }
        if (!firsts.has('read') && e.by !== e.uid) { firsts.add('read'); tell(`A sign was read for the first time: animal ${e.uid} read ${quote(w)}, written by animal ${e.by}.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.by] }); }
        break;
      }
      case 'fed': {
        const other = e.relation === 'other';
        const whose = other ? "a stranger's young" : e.relation === 'kin' ? 'a young of its kin' : 'its young';
        scene(`fed:${e.uid}`, 'fed', other ? 6 : 4, { x: e.x, y: e.y, cast: [e.uid, e.young], lead: e.uid, caption: `${cap(one(e.uid))} feeds ${whose}` });
        if (other) tell(`Animal ${e.uid} fed a stranger's young.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.young] }, `fed:${e.uid}`, 60);
        else if (!firsts.has('fed')) { firsts.add('fed'); tell(`Animal ${e.uid} fed ${e.relation === 'kin' ? 'a young of its kin' : 'its own young'}: the first young fed here.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.young] }); }
        break;
      }
      case 'nursed': {  // a young one nurses from its parent (the engine's uid is the young)
        const young = e.young ?? e.uid; const k = kindOf(by.get(young)); const who = k ? `a young ${k}` : `young animal ${young}`;
        scene(`nursed:${young}`, 'nursed', 5, { x: e.x, y: e.y, cast: [young, e.parent].filter((u) => u !== undefined && u >= 0), lead: young, caption: `${cap(who)} nurses from its parent` });
        if (!firsts.has('nursed')) { firsts.add('nursed'); tell(`The first young nursed: animal ${young}, from its parent, animal ${e.parent}.`, { x: e.x, y: e.y, uid: young, cast: [e.parent] }); }
        break;
      }
      case 'gift': scene(`gift:${e.uid}`, 'gift', 3, { x: e.x, y: e.y, cast: [e.uid, e.to], lead: e.uid, caption: `${cap(one(e.uid))} sets food before ${one(e.to)}` }); break;
      case 'call': call(e, now); break;
      case 'heard': {
        state.glosses.heard(e.uid, (e.by || []).map(([u]) => u));  // for the answers that name an animal
        const w = lastWord.get(e.uid) || (e.notes || []).join('·');
        for (const [listener] of e.by || []) {
          if (listener === e.uid) continue;
          lastHeard.set(listener, { from: e.uid, word: w, at: now });
          let m = heardWords.get(listener); if (!m) { m = new Map(); heardWords.set(listener, m); }
          m.delete(w); m.set(w, e.uid); if (m.size > 24) m.delete(m.keys().next().value);
        }
        break;
      }
      default: feast.event(e); tides.event(e); maze.event(e); break;  // Feast and Fear, Tides and islands, the labyrinth (feast-story.js, tides-story.js, labyrinth-story.js)
    }
  }

  function death(e, now) {
    const list = (hits.get(e.uid) || []).filter((h) => now - h.at < 9000); hits.delete(e.uid);
    const hurt = hurtBy.get(e.uid); hurtBy.delete(e.uid);
    const victim = by.get(e.uid) || { uid: e.uid, species: 0 };
    lastHeard.delete(e.uid); heardWords.delete(e.uid); courting.delete(e.uid); by.delete(e.uid);  // gone from the scenes' cast
    if (hurt && hurt.by === 'tornado' && now - hurt.at < 6000 && tally.storm) tally.storm.dead += 1;
    if (e.cause === 'old age' && e.age > 0) {  // the oldest in the world
      let oldest = true; for (const a of by.values()) if (a.age > e.age) { oldest = false; break; }
      if (oldest) tell(`Animal ${e.uid}, the oldest in the world, died of old age at ${span(e.age)}.`, { x: e.x, y: e.y, cast: [...by.values()].filter((a) => a.family === victim.family).slice(0, 3).map((a) => a.uid) }, 'oldest', 120);
    }
    if (e.cause !== 'killed' || !list.length) return;
    const biters = [...new Set(list.map((h) => h.by))].filter((u) => u !== e.uid);
    if (!biters.length) return;
    const who = biters.length === 1 ? other(e.uid, biters[0], victim) : one(e.uid, victim);
    const caption = biters.length >= 2 ? `${cap(group(biters))} bring down ${who}` : `${cap(one(biters[0]))} kills ${who}`;
    scene(`fight:${e.uid}`, 'kill', biters.length >= 2 ? 10 : 8, { x: e.x, y: e.y, cast: biters, lead: biters[0], wide: biters.length >= 3, caption });
    // the story: hunters that lay in wait, a pack, the first kill
    const hunters = biters.filter((u) => (by.get(u) || {}).species === 1);
    const waited = hunters.filter((u) => { const s = still.get(u); return s && s.waited && now - s.waited < 10000; });
    if (twoKinds && victim.species === 0 && waited.length) {
      tell(waited.length > 1 ? 'Hunters waited in the grass and caught a grazer.' : 'A hunter waited in the grass and caught a grazer.', { x: e.x, y: e.y, uid: waited[0], cast: biters }, 'ambush', 25);
    } else if (biters.length >= 3) {
      tell(`${cap(group(biters))} brought down ${who}.`, { x: e.x, y: e.y, uid: biters[0], cast: biters }, 'pack', 20);
    } else if (!firsts.has('kill')) {
      tell(`The first kill: ${one(biters[0])} killed ${who}.`, { x: e.x, y: e.y, uid: biters[0], cast: biters });
    }
    firsts.add('kill');
    for (const u of biters) {  // a killer's count: its third, fifth, tenth
      const n = (kills.get(u) || 0) + 1; kills.set(u, n);
      if (ORDINAL[n] && by.has(u)) tell(`Animal ${u} made its ${ORDINAL[n]} kill.`, { x: e.x, y: e.y, uid: u });
    }
  }

  function birth(e, now) {
    parentOf.set(e.uid, e.parent); if (parentOf.size > 4000) parentOf.delete(parentOf.keys().next().value);
    const had = (broods.get(e.parent) || 0) + 1; broods.set(e.parent, had); if (broods.size > 4000) broods.delete(broods.keys().next().value);
    if (ORDINAL[had] && had >= 5) tell(`Animal ${e.parent} had its ${ORDINAL[had]} young.`, { x: e.x, y: e.y, uid: e.parent, cast: [e.uid] });
    const mate = courting.get(e.parent);
    const key = mate !== undefined ? `court:${pairKey(e.parent, mate)}` : `birth:${e.parent}`;
    const s = scenes.get(key); const young = [...new Set([...((s && s.young) || []), e.uid])];
    const n = young.length; const brood = n === 1 ? 'young' : `${number(n)} young`;
    const caption = mate !== undefined ? `${cap(pair(e.parent, mate))} have ${brood}` : n === 1 ? `${cap(one(e.parent))}'s egg hatches` : `${cap(one(e.parent))} has ${brood}`;
    scene(key, 'birth', mate !== undefined ? 7 : 5, { x: e.x, y: e.y, cast: mate !== undefined ? [e.parent, mate, ...young] : [e.parent, ...young], lead: e.parent, young, caption });
    if (!firsts.has('birth') && tally.startGen === 0) tell(`The first young was born, to animal ${e.parent}${mate !== undefined ? ` and animal ${mate}` : ''}.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.parent] });
    firsts.add('birth');
  }

  function refused(e) {
    const kind = e.reason === 'incompatible' ? 'cannot have young together' : e.reason === 'choosy' ? 'is choosy' : 'is not willing';
    const caption = e.reason === 'incompatible' ? `${cap(one(e.uid))} courts ${one(e.partner)}; they ${kind}` : `${cap(one(e.uid))} courts ${one(e.partner)}, who turns away`;
    scene(`refused:${e.uid}`, 'refused', e.reason === 'incompatible' ? 6 : 5, { x: e.x, y: e.y, cast: [e.uid, e.partner], lead: e.uid, caption });
    if (e.reason !== 'incompatible') return;
    const ka = kindOf(by.get(e.uid)), kb = kindOf(by.get(e.partner));
    if (ka && kb && ka !== kb) tell(`${cap(article(ka))} ${ka} courted ${article(kb)} ${kb} and was refused: the two species cannot have young together.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.partner] }, `refused:${[ka, kb].sort().join(':')}`, 180);
  }

  function call(e, now) {
    if (e.uid < 0) return;  // the visitor's own call
    const w = e.spelled || (e.notes || []).join('·'); lastWord.set(e.uid, w);
    if (e.spelled) { spelled.set((e.notes || []).join(','), e.spelled); if (spelled.size > 3000) spelled.delete(spelled.keys().next().value); }
    { const a = by.get(e.uid); if (a) state.glosses.observe(e.notes || [], { uid: e.uid, species: a.species || 0, family: a.family }, featuresOf(e.uid, snap, courting)); }
    // an exchange: it answers the one it heard last, a turn each
    const h = lastHeard.get(e.uid);
    if (h && now - h.at < 4000 && h.from !== e.uid && by.has(h.from)) {
      const k = pairKey(e.uid, h.from); let t = talks.get(k);
      if (!t || now - t.last > 9000) { t = { turns: 1, words: [h.word], last: now, speaker: h.from, told: false }; talks.set(k, t); }
      if (t.speaker !== e.uid) { t.turns += 1; t.words.push(w); if (t.words.length > 8) t.words.shift(); }
      t.last = now; t.speaker = e.uid;
      if (t.turns >= 3) scene(`talk:${k}`, 'talk', Math.min(7, 2.5 + 0.6 * t.turns), { x: e.x, y: e.y, cast: [e.uid, h.from], lead: e.uid, caption: `${cap(pair(e.uid, h.from))} trade calls: ${t.words.slice(-3).map(quote).join(', ')}` });
      if (t.turns >= 6 && !t.told) { t.told = true; tell(`Animal ${h.from} and animal ${e.uid} traded ${t.turns} calls: ${[...new Set(t.words)].slice(-3).map(quote).join(', ')}.`, { x: e.x, y: e.y, uid: e.uid, cast: [h.from] }, `talk:${k}`, 120); }
    }
    // a word that spreads: said by animals that heard another say it
    let ws = words.get(w);
    if (!ws) { ws = { first: seconds, took: new Set(), next: 0 }; words.set(w, ws); if (words.size > 3000) { for (const [k2, v] of words) { if (v.took.size < 2) words.delete(k2); if (words.size < 2400) break; } } }
    const from = (heardWords.get(e.uid) || new Map()).get(w);
    if (from !== undefined && from !== e.uid && !ws.took.has(e.uid)) {
      ws.took.add(e.uid);
      while (ws.next < MILESTONES.length && ws.took.size >= MILESTONES[ws.next]) {
        if (ws.next === 0 && tally.spread >= 2) { ws.next += 1; continue; }  // ten: told for the first two words, the rest from twenty
        if (ws.next === 0) tally.spread += 1;
        tell(`The word ${quote(w)} spread to ${ws.took.size} animals in ${span(seconds - ws.first)}.`, { x: e.x, y: e.y, uid: e.uid });
        ws.next += 1;
      }
    }
  }

  function stormTold(e) {
    const st = tally.storm; tally.storm = null; if (!st) return;
    const n = st.flung.size;
    let best = -1, most = 0; for (const [c, m] of st.shelter) if (m > most) { most = m; best = c; }
    let text = n ? `A tornado flung ${n} ${plural(n, 'animal', 'animals')}` : 'A tornado crossed the world and flung no animal';
    if (most) text += `; ${most} sheltered in ${caveName(best)}`;
    if (st.dead) text += `; ${st.dead} died of ${st.dead === 1 ? 'its' : 'their'} fall`;
    const cave = best >= 0 && snap && snap.caves && snap.caves[best];
    tell(`${text}.`, cave ? { x: cave[0], y: cave[1] } : { x: e.x, y: e.y });
  }

  // -- frames -------------------------------------------------------------------------------------------------
  function frame(s) {
    snap = s; seconds = s.seconds || 0;
    by = new Map(); let top = 0; twoKinds = false;
    for (const a of s.animals) { by.set(a.uid, a); if (a.generation > top) top = a.generation; if (a.species === 1) twoKinds = true; if (a.parent !== undefined && a.parent >= 0) parentOf.set(a.uid, a.parent); }
    if (twoKinds && !s.animals.some((a) => a.species === 0)) twoKinds = false;
    cladeById = new Map(); for (const c of cladesOf(s)) cladeById.set(c.id, c);
    if (tally.startGen < 0) { tally.startGen = top; tally.genTop = top; }
    if (top > tally.genTop) {  // generations: the first born of each milestone
      tally.genTop = top;
      if (GENERATIONS.includes(top)) { const a = s.animals.find((v) => v.generation === top); tell(`The first animal of generation ${top} was born.`, a ? { x: a.x, y: a.y, uid: a.uid } : {}); }
    }
    const now = performance.now();
    if (now - lastScan > 1000) { lastScan = now; scan(s, now); }
  }

  function scan(s, now) {
    const cell = 4; const grid = new Map();
    for (const a of s.animals) { const k = `${Math.floor(a.x / cell)},${Math.floor(a.y / cell)}`; let g = grid.get(k); if (!g) { g = []; grid.set(k, g); } g.push(a); }
    const near = (x, y, r, test) => {  // the animals within r metres that pass test
      const out = []; const i0 = Math.floor((x - r) / cell), i1 = Math.floor((x + r) / cell), j0 = Math.floor((y - r) / cell), j1 = Math.floor((y + r) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const a of grid.get(`${i},${j}`) || []) if (Math.hypot(a.x - x, a.y - y) <= r && test(a)) out.push(a);
      return out;
    };
    const extra = s.extra || {};
    // courtships in progress stay fresh while the pair courts
    for (const [a, b] of courting) {
      if (a > b) continue; const pa = by.get(a), pb = by.get(b);
      if (!pa || !pb || !pa.mating || !pb.mating) { if (!pa || !pa.mating) courting.delete(a); if (!pb || !pb.mating) courting.delete(b); continue; }
      const sc = scenes.get(`court:${pairKey(a, b)}`); if (sc && sc.kind === 'court') { sc.at = now; sc.x = pa.x; sc.y = pa.y; }
    }
    // a hunt on the herd: two or more biting one beast
    for (const [hx, hy] of extra.herd || []) {
      const biters = near(hx, hy, (extra.herd_radius || 0.8) + 1.4, (a) => a.action === 'bite');
      if (biters.length >= 2) scene('herd-hunt', 'herd', 7, { x: hx, y: hy, cast: biters.map((a) => a.uid), lead: biters[0].uid, wide: true, radius: 6, caption: `${cap(group(biters.map((a) => a.uid)))} bite a herd beast` });
    }
    // the tornado: who shelters, cave by cave; the storm keeps its scene while it lives
    const tw = extra.tornado;
    if (tw && tw.alive) {
      const st = tally.storm || (tally.storm = { at: seconds, flung: new Set(), burst: [], dead: 0, shelter: new Map(), x: tw.x, y: tw.y });
      const per = new Map(); for (const a of s.animals) if (a.cave >= 0) per.set(a.cave, (per.get(a.cave) || 0) + 1);
      for (const [c, m] of per) st.shelter.set(c, Math.max(st.shelter.get(c) || 0, m));
      const sc = scenes.get('tornado'); if (sc) sc.at = Math.max(sc.at, now - 3000);
      else scene('tornado', 'tornado', 6, { x: tw.x, y: tw.y, cast: [], wide: true, track: 'tornado', radius: 9, caption: 'A tornado crosses the world' });
    }
    // hunters lying in wait in the grass, and the grazers that come near them
    if (twoKinds) {
      for (const a of s.animals) {
        if (a.species !== 1) continue;
        let w = still.get(a.uid); const moved = !w || Math.hypot(a.x - w.x, a.y - w.y) > 0.15;
        if (moved || !inGrass(a.x, a.y)) { w = { x: a.x, y: a.y, since: now, waited: w ? w.waited : 0 }; still.set(a.uid, w); continue; }
        if (now - w.since < 3000) continue;
        w.waited = now;
        const prey = near(a.x, a.y, 5, (b) => b.species === 0);
        if (prey.length) scene(`ambush:${a.uid}`, 'ambush', 6, { x: a.x, y: a.y, cast: [a.uid, prey[0].uid], lead: a.uid, caption: `A hunter waits in the grass; ${prey.length === 1 ? 'a grazer comes' : `${number(prey.length)} grazers come`} near` });
      }
      if (still.size > 2 * s.animals.length + 50) for (const u of still.keys()) if (!by.has(u)) still.delete(u);
    }
    // two kinds meeting: species, or a hunter and grazers in the open
    let meetings = 0;
    for (const g of grid.values()) {
      if (meetings >= 2 || g.length < 2) continue;
      for (let i = 0; i < g.length && meetings < 2; i++) for (let j = i + 1; j < g.length && meetings < 2; j++) {
        const a = g[i], b = g[j]; const ka = kindOf(a), kb = kindOf(b);
        if (!ka || !kb || ka === kb || Math.hypot(a.x - b.x, a.y - b.y) > 2.5) continue;
        const k = [ka, kb].sort().join(':'); if (now - (met.get(k) || -1e9) < 90000) continue;
        met.set(k, now); meetings += 1;
        const hunt = twoKinds && !cladeOf(a) && a.species !== b.species;
        const h = hunt ? (a.species === 1 ? a : b) : a, o = h === a ? b : a;
        scene(`meet:${k}`, 'meet', hunt ? 5 : 4, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, cast: [h.uid, o.uid], lead: h.uid, caption: hunt ? `A hunter comes upon a grazer` : `${cap(one(a.uid, a))} meets ${one(b.uid, b)}` });
      }
    }
    // the young watching their parents, and copying them (the v2 fields; with the stub, a young near
    // its parent doing what its parent does)
    for (const a of s.animals) {
      let parent = a.watching, copied = a.copied;
      if (parent === undefined && STUB) {
        const p = by.get(parentOf.get(a.uid)); const young = a.young !== undefined ? a.young : a.generation > 0 && a.age < 40;
        if (!p || !young || Math.hypot(p.x - a.x, p.y - a.y) > 4) continue;
        parent = p.uid; copied = a.action === p.action && !['rest', 'walk', 'left', 'right'].includes(a.action) ? a.action : '';
      }
      if (parent === undefined || parent === null || parent < 0 || !by.has(parent)) continue;
      const k = kindOf(a); const young = k ? `a young ${k}` : `young animal ${a.uid}`;
      const what = COPY[copied] || copied;
      scene(`watch:${a.uid}`, 'watch', copied ? 5 : 3, { x: a.x, y: a.y, cast: [a.uid, parent], lead: a.uid, caption: copied ? `${cap(young)} copies its parent's ${what}` : `${cap(young)} watches its parent` });
      if (copied && !['walk', 'rest', 'left', 'right', 'run'].includes(copied)) tell(`${cap(young)} copied its parent's ${what}.`, { x: a.x, y: a.y, uid: a.uid, cast: [parent] }, 'copied', 45);  // one such line in 45 seconds
    }
    // with the stub: a body asking to mate while touching one of another family is refused
    if (STUB && cladesOf(s).length) {
      let n = 0;
      for (const a of s.animals) {
        if (n >= 2 || a.action !== 'mate' || a.mating) continue;
        const o = near(a.x, a.y, 1.0, (b) => b.uid !== a.uid && b.mind === a.mind && !b.mating && cladeOf(b) !== cladeOf(a))[0];
        if (!o || now - (met.get(`refused:${a.uid}`) || -1e9) < 15000) continue;
        met.set(`refused:${a.uid}`, now); n += 1;
        refused({ what: 'refused', uid: a.uid, partner: o.uid, reason: 'incompatible', x: a.x, y: a.y });
      }
    }
    // stale exchanges and scenes go
    for (const [k, t] of talks) if (now - t.last > 20000) talks.delete(k);
    for (const [k, sc] of scenes) if (now - sc.at > 12000) scenes.delete(k);
    for (const [k, list] of hits) if (!list.length || now - list[list.length - 1].at > 10000) hits.delete(k);
  }

  // -- species (from the species panel's notes) ------------------------------------------------------------
  const fresh = [];  // the species one census finds, told in one line
  function flush() {
    const groups = new Map(); for (const c of fresh.splice(0)) { const k = c.fromName || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    for (const [from, cs] of groups) {
      const at = { x: cs[0].x, y: cs[0].y, uid: cs[0].uid };
      if (cs.length === 1) { tell(from ? `A new species, the ${cs[0].name}, split from the ${from}.` : `A new species appeared: the ${cs[0].name}.`, at); continue; }
      const names = cs.map((c) => `the ${c.name}`); const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      tell(from ? `${cap(number(cs.length))} new species split from the ${from}: ${list}.` : `${cap(number(cs.length))} new species appeared: ${list}.`, at);
    }
  }
  function species(kind, c) {
    if (kind === 'new') {
      fresh.push(c); if (fresh.length === 1) queueMicrotask(flush);
      if (c.x !== undefined) scene(`species:${c.id}`, 'species', 6, { x: c.x, y: c.y, cast: c.cast || [], lead: c.uid, wide: true, radius: 7, caption: `A new species: the ${c.name}${c.fromName ? `, split from the ${c.fromName}` : ''}` });
    } else tell(`The last ${c.name} died; the species is gone.`, { x: c.x, y: c.y });
  }

  function onlookers(sc) {  // "the Lili watch": animals of another kind nearby, facing the scene
    if (!sc || !SMALL[sc.kind === 'court' || sc.kind === 'birth' ? 'mate' : sc.kind === 'fight' ? 'attack' : sc.kind === 'sign' ? 'mark' : sc.kind] || !snap) return '';
    const kinds = new Set(sc.cast.map((u) => kindOf(by.get(u))).filter(Boolean)); if (!kinds.size) return '';
    const count = new Map();
    for (const a of snap.animals) {
      if (sc.cast.includes(a.uid)) continue; const d = Math.hypot(a.x - sc.x, a.y - sc.y); if (d > 7 || d < 0.3) continue;
      const k = kindOf(a); if (!k || kinds.has(k)) continue;
      const turn = Math.atan2(sc.y - a.y, sc.x - a.x) - a.heading; if (Math.cos(turn) < 0.5) continue;
      count.set(k, (count.get(k) || 0) + 1);
    }
    let best = null, n = 0; for (const [k, m] of count) if (m > n) { n = m; best = k; }
    if (!best) return '';
    return n === 1 ? `; ${article(best)} ${best} watches` : `; the ${many(best)} watch`;
  }

  function list(now = performance.now()) {
    for (const [k, sc] of scenes) if (now - sc.at > 12000) scenes.delete(k);
    return [...scenes.values()];
  }
  function reset() {
    scenes.clear(); parentOf.clear(); courting.clear(); hits.clear(); hurtBy.clear(); lastWord.clear(); lastHeard.clear(); heardWords.clear();
    words.clear(); talks.clear(); still.clear(); met.clear(); told.clear(); firsts.clear(); kills.clear(); broods.clear(); readers.clear();
    tally.storm = null; tally.genTop = -1; tally.startGen = -1; tally.spread = 0; spelled.clear(); posts.clear(); by = new Map(); snap = null;
    state.glosses = new Glosses({ story: (text) => tell(text), spell: (notes) => spelled.get(notes.join(',')) || notes.join('·') });
  }
  return { event, frame, list, reset, species, onlookers, one, kindOf, alive: (uid) => by.get(uid) || null, get snap() { return snap; } };
}
