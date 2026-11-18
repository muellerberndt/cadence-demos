// The microphone: a visitor teaches the animals a word. With Mic on (a world in this browser only),
// a word or a noise above the room's own level is cut out (a noise gate, 1.5 s at most) and enters
// the world as a sound made where the camera looks, or by the open animal where it is followed or on
// screen. The world hears it as the hand's call (`World.edit` "call" with the word's id), so the
// animals within hearing range hear it, and each may keep it as its own by its gene `mimic`, as it
// keeps any word it hears. An animal that says it then says the visitor's own clip, played higher
// (5 to 9 semitones up, by the animal's own pitch); it spreads as any word does.
//
// The audio never leaves this tab: the clips live in this page's memory, and go into a population
// file only when the world is exported (words/index.json and one 16 kHz WAV a word). The world's
// state depends on the edit alone (its notes, place and moment), never on the audio, so a world
// with a taught word replays to the bit.

const MAX_SECONDS = 1.5;    // the longest utterance kept
const QUIET_SECONDS = 0.35; // silence that ends one
const MIN_SECONDS = 0.1;    // the shortest sound kept
const RATE = 16000;         // a clip as kept and exported
const MARK = [75, 82];      // a person's word: '!a', 'rri', then its id in two syllables
const MAX_WORDS = 300;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function notesOf(id) { return [...MARK, Math.floor(id / 85) % 85, id % 85]; }
function idOf(notes) {
  if (!notes || notes.length !== 4 || notes[0] !== MARK[0] || notes[1] !== MARK[1]) return null;
  return notes[2] * 85 + notes[3];
}
const MIC = '<svg viewBox="0 0 16 16" aria-hidden="true" class="mic-icon"><rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" fill="currentColor"/>'
  + '<path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.5 14.5h5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'
  + '<path class="cross" d="M2.5 2.5l11 11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const ON_TIP = 'Lets the animals hear you. Say a word or make a noise: the animals near where the camera looks (or near the animal you follow) hear it, and some keep it as a word of their own and say it back in a high voice. Your voice stays in this tab: nothing is uploaded or stored outside this page\'s memory, and it goes into a file only when you export the world.';
const OFF_TIP = 'The microphone teaches words to a world that runs in this browser. A replay or a world on a server cannot hear you.';

// -- clips ---------------------------------------------------------------------------------------
function resample(chunks, from) {  // Float32 chunks at `from` Hz to Int16 at RATE, its peak at 0.9
  const n = chunks.reduce((t, c) => t + c.length, 0); const all = new Float32Array(n); let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  const m = Math.max(1, Math.floor(n * RATE / from)); const out = new Float32Array(m); let top = 1e-6;
  for (let i = 0; i < m; i++) {
    const p = i * from / RATE; const k = Math.floor(p); const f = p - k;
    out[i] = (all[k] || 0) * (1 - f) + (all[Math.min(n - 1, k + 1)] || 0) * f; top = Math.max(top, Math.abs(out[i]));
  }
  const pcm = new Int16Array(m); const g = 0.9 / top;
  for (let i = 0; i < m; i++) pcm[i] = Math.round(clamp(out[i] * g, -1, 1) * 32767);
  return pcm;
}
function wav(pcm, rate) {
  const out = new Uint8Array(44 + pcm.length * 2); const v = new DataView(out.buffer); const tag = (at, s) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, pcm.length * 2, true); new Uint8Array(out.buffer, 44).set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length * 2));
  return out;
}
function unwav(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let at = 12, rate = RATE;
  while (at + 8 <= u8.length) {
    const id = String.fromCharCode(...u8.subarray(at, at + 4)); const len = v.getUint32(at + 4, true);
    if (id === 'fmt ') rate = v.getUint32(at + 12, true);
    if (id === 'data') { const pcm = new Int16Array(len >> 1); for (let i = 0; i < pcm.length; i++) pcm[i] = v.getInt16(at + 8 + 2 * i, true); return { pcm, rate }; }
    at += 8 + len + (len & 1);
  }
  return null;
}

// -- the population file's words: entries added to a zip, and read from one --------------------------
let crcTable = null;
function crc32(u8) {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function endOf(u8) {  // the zip's end record: [where, entries, directory size, directory offset], or null (zip64)
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) !== 0x06054b50) continue;
    const count = v.getUint16(i + 10, true), size = v.getUint32(i + 12, true), offset = v.getUint32(i + 16, true);
    return count === 0xffff || offset === 0xffffffff ? null : [i, count, size, offset];
  }
  return null;
}
export function appendZip(u8, entries) {  // the file with `entries` ([name, bytes], stored) added; itself where it cannot
  const end = endOf(u8); if (!end) return u8;
  const [, count, size, offset] = end; const enc = new TextEncoder();
  const locals = [], dirs = []; let at = offset;
  for (const [name, data] of entries) {
    const nb = enc.encode(name), crc = crc32(data);
    const local = new Uint8Array(30 + nb.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nb.length, true); local.set(nb, 30);
    const dir = new Uint8Array(46 + nb.length); const dv = new DataView(dir.buffer);
    dv.setUint32(0, 0x02014b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 20, true); dv.setUint16(14, 0x21, true);
    dv.setUint32(16, crc, true); dv.setUint32(20, data.length, true); dv.setUint32(24, data.length, true); dv.setUint16(28, nb.length, true); dv.setUint32(42, at, true); dir.set(nb, 46);
    locals.push(local, data); dirs.push(dir); at += local.length + data.length;
  }
  const dirSize = size + dirs.reduce((t, d) => t + d.length, 0);
  const tail = new Uint8Array(22); const tv = new DataView(tail.buffer);
  tv.setUint32(0, 0x06054b50, true); tv.setUint16(8, count + entries.length, true); tv.setUint16(10, count + entries.length, true);
  tv.setUint32(12, dirSize, true); tv.setUint32(16, at, true);
  const parts = [u8.subarray(0, offset), ...locals, u8.subarray(offset, offset + size), ...dirs, tail];
  const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0)); let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}
export function wordsIn(u8) {  // the stored entries under words/ of a zip: {name: bytes}
  const end = endOf(u8); if (!end) return {};
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const dec = new TextDecoder(); const out = {};
  let at = end[3];
  for (let k = 0; k < end[1]; k++) {
    if (v.getUint32(at, true) !== 0x02014b50) break;
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), offset = v.getUint32(at + 42, true);
    const nl = v.getUint16(at + 28, true), el = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true);
    const name = dec.decode(u8.subarray(at + 46, at + 46 + nl));
    if (name.startsWith('words/') && method === 0 && offset !== 0xffffffff) {
      const local = offset + 30 + v.getUint16(offset + 26, true) + v.getUint16(offset + 28, true);
      out[name] = u8.slice(local, local + size);
    }
    at += 46 + nl + el + cl;
  }
  return out;
}

// -- the page ------------------------------------------------------------------------------------
// `page`: { state, edit(change) -> its result, audio() (the page's audio context), local() (a world
// in this tab plays), focus() -> [x, y] where the camera looks, follows(uid) (the 3D view follows
// it), onScreen(uid), story(line), slot (the element the button goes after) }
export function mountMic(page) {
  const { state } = page;
  const words = new Map();  // id -> {id, notes, key, pcm, rate, tick, x, y, hearers, sayers, ...}
  const byKey = new Map();
  const stats = { utterances: 0, taught: [], plays: [], said: [], asked: 0, errors: [] };
  state.mic = stats;
  let on = false, stream = null, ctx = null, node = null, muteUntil = 0, lastSoft = 0;

  if (!document.getElementById('mic-style')) {
    const style = document.createElement('style'); style.id = 'mic-style';
    style.textContent = '#mic { display: inline-flex; align-items: center; gap: 6px; } #mic .mic-icon { width: 15px; height: 15px; }'
      + ' #mic .cross { display: none; } #mic.muted .cross { display: inline; } #mic.live .mic-icon rect { fill: #e5484d; }'
      + ' #mic:disabled { opacity: .45; cursor: not-allowed; }';
    document.head.appendChild(style);
  }
  const button = document.createElement('button'); button.id = 'mic'; button.type = 'button';
  button.setAttribute('aria-pressed', 'false'); button.setAttribute('data-explain-mark', 'none');
  button.innerHTML = `${MIC}<span>Mic</span>`; button.classList.add('muted');
  if (page.slot && page.slot.parentNode) page.slot.after(button);
  function usable() { return !!page.local(); }
  function showState() {
    if (page.slot && page.slot.parentNode && page.slot.nextElementSibling !== button) page.slot.after(button);  // beside Sound, wherever the page puts it
    const ok = usable();
    button.disabled = !ok; button.setAttribute('data-explain', ok ? ON_TIP : OFF_TIP); button.title = ok ? '' : OFF_TIP;
    button.setAttribute('aria-pressed', String(on)); button.classList.toggle('muted', !on); button.classList.toggle('live', on && !!stream);
    if (!ok && on) stop();
  }
  setInterval(showState, 1000); showState();
  button.addEventListener('click', () => { if (on) stop(); else start(); });

  async function start() {
    if (!usable()) return;
    on = true; showState();
    try {
      stats.asked += 1;  // the browser asks the visitor the first time
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (!on) { stream.getTracks().forEach((t) => t.stop()); stream = null; return; }
      ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      node = ctx.createScriptProcessor(2048, 1, 1);
      const mute = ctx.createGain(); mute.gain.value = 0;
      source.connect(node); node.connect(mute); mute.connect(ctx.destination);
      gate(node, ctx.sampleRate);
      showState();
    } catch (error) {
      stats.errors.push(String(error && error.message || error)); on = false; stream = null; showState();
      page.story({ text: 'The microphone did not start: the browser did not allow it.', seconds: (state.snapshot && state.snapshot.seconds) || 0 });
    }
  }
  function stop() {
    on = false;
    if (node) { node.onaudioprocess = null; node.disconnect(); node = null; }
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    if (ctx) { ctx.close(); ctx = null; }
    showState();
  }

  // the noise gate: a sound above the room's level starts an utterance, a third of a second of
  // quiet (or 1.5 s) ends it
  function gate(proc, rate) {
    const dur = 2048 / rate; let floor = 0.004, live = false, chunks = [], pre = [], quiet = 0, loud = 0;
    proc.onaudioprocess = (ev) => {
      const x = ev.inputBuffer.getChannelData(0); let sum = 0;
      for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
      const rms = Math.sqrt(sum / x.length); const copy = new Float32Array(x);
      const threshold = Math.max(0.02, 4 * floor);
      if (performance.now() < muteUntil) { live = false; chunks = []; pre = []; return; }  // its own clip playing: not heard again
      if (!live) {
        if (rms < threshold) floor = 0.97 * floor + 0.03 * rms;
        pre.push(copy); if (pre.length > 2) pre.shift();
        if (rms > threshold) { live = true; chunks = pre.slice(); pre = []; quiet = 0; loud = 1; }
        return;
      }
      chunks.push(copy);
      if (rms > 0.6 * threshold) { quiet = 0; loud += 1; } else quiet += dur;
      if (quiet >= QUIET_SECONDS || chunks.length * dur >= MAX_SECONDS) {
        live = false; const keep = chunks.slice(0, chunks.length - Math.floor(quiet / dur)); chunks = [];
        if (loud * dur >= MIN_SECONDS) teach(resample(keep, rate)).catch((e) => stats.errors.push(String(e.message || e)));
      }
    };
  }

  function place() {  // the open animal where it is followed or on screen, else where the camera looks
    const snap = state.snapshot; const sel = snap && state.selected !== null ? snap.animals.find((a) => a.uid === state.selected) : null;
    if (sel && (page.follows(sel.uid) || page.onScreen(sel.uid))) return { x: sel.x, y: sel.y, by: sel.uid };
    const [x, y] = page.focus() || [state.ground ? state.ground.width / 2 : 0, state.ground ? state.ground.height / 2 : 0];
    const g = state.ground || { width: 1e9, height: 1e9 };
    return { x: clamp(x, 0.2, g.width - 0.2), y: clamp(y, 0.2, g.height - 0.2), by: null };
  }

  async function teach(pcm) {
    if (!usable() || !state.opened || !state.snapshot) return;
    stats.utterances += 1;
    let id = 0; for (const k of words.keys()) id = Math.max(id, k + 1);
    const notes = notesOf(id); const at = place(); const snap = state.snapshot;
    const word = { id, notes, key: notes.join(','), pcm, rate: RATE, tick: snap.tick, seconds: snap.seconds, x: at.x, y: at.y,
      hearers: new Set(), sayers: new Set(), gens: new Map(), told: new Set(), spread: 0 };
    add(word);
    const out = await page.edit({ what: 'call', x: at.x, y: at.y, notes, word: id, loud: 0.6 });
    const heard = (out && out.edit && out.edit.heard_by) || [];
    for (const uid of heard) {
      word.hearers.add(uid); const a = snap.animals.find((v) => v.uid === uid); if (a) word.gens.set(uid, a.generation ?? 0);
    }
    stats.taught.push({ id, tick: snap.tick, x: at.x, y: at.y, heard: heard.length, seconds: pcm.length / RATE });
    const n = heard.length;
    page.story({ text: n ? `${n === 1 ? 'One animal hears' : `${n} animals hear`} you.` : 'You speak, but no animal is near enough to hear you.', seconds: snap.seconds, x: at.x, y: at.y, uid: at.by ?? undefined });
  }
  function add(word) {
    words.set(word.id, word); byKey.set(word.key, word);
    while (words.size > MAX_WORDS) { const [k, w] = words.entries().next().value; words.delete(k); byKey.delete(w.key); }
  }
  function wordOf(e) {
    if (!e || !e.notes) return null;
    const w = byKey.get(e.notes.join(','));
    return w || null;
  }
  const label = (w) => (words.size > 1 ? `♪ your word ${w.id + 1}` : '♪ your word');
  function rateFor(e) {  // 5 to 9 semitones up, by the animal's own pitch (330 / size^0.8 Hz)
    const pitch = (e.voice && e.voice.pitch) || 330;
    return Math.pow(2, (5 + 4 * clamp((pitch - 200) / 370, 0, 1)) / 12);
  }
  function play(w, e, gain, pan) {
    if (!state.sound) return false;
    const audio = page.audio(); if (!audio) return false;
    const buffer = audio.createBuffer(1, w.pcm.length, w.rate); const ch = buffer.getChannelData(0);
    for (let i = 0; i < w.pcm.length; i++) ch[i] = w.pcm[i] / 32768;
    const src = audio.createBufferSource(); src.buffer = buffer; const rate = rateFor(e);
    src.playbackRate.value = rate;
    const g = audio.createGain(); g.gain.value = 0.55 * gain;
    const p = audio.createStereoPanner ? audio.createStereoPanner() : null; if (p) p.pan.value = clamp(pan || 0, -0.9, 0.9);
    src.connect(g); if (p) { g.connect(p); p.connect(audio.destination); } else g.connect(audio.destination);
    src.start();
    muteUntil = Math.max(muteUntil, performance.now() + 1000 * buffer.duration / rate + 250);  // the mic does not take it in again
    stats.plays.push({ word: w.id, uid: e.uid, rate: Math.round(rate * 1000) / 1000, at: performance.now() }); if (stats.plays.length > 200) stats.plays.shift();
    return true;
  }

  // every event, before the Director and the Story read it: a call of a person's word is spelled
  // as one, and told when it is said back, spreads and outlives its hearers
  function event(e) {
    if (e.what !== 'call' && e.what !== 'heard') return;
    const w = wordOf(e); if (!w) return;
    e.word = w.id; if (e.what === 'call') e.spelled = label(w);
    if (e.uid < 0) return;  // the hand's call: the visitor's own
    if (e.what === 'heard') {  // a word the open animal does not hear: its clip, softly
      const reaches = (e.by || []).some(([uid]) => uid === state.selected);
      if (!reaches && e.uid !== state.selected && performance.now() - lastSoft > 400) {
        const pos = page.screenX ? page.screenX(e.uid) : 0; if (play(w, e, 0.3, pos)) lastSoft = performance.now();
      }
      return;
    }
    const snap = state.snapshot; const sec = snap ? snap.seconds : 0; const a = snap && snap.animals.find((v) => v.uid === e.uid);
    const first = !w.sayers.has(e.uid); w.sayers.add(e.uid);
    stats.said.push({ word: w.id, uid: e.uid, tick: snap ? snap.tick : 0 }); if (stats.said.length > 500) stats.said.shift();
    if (!first) return;
    const where = { seconds: sec, x: e.x, y: e.y, uid: e.uid };
    if (w.hearers.has(e.uid) && !w.told.has('back')) { w.told.add('back'); page.story({ text: `Animal ${e.uid} heard you and says it back.`, ...where }); }
    const others = [...w.sayers].length;
    for (const n of [3, 5, 10, 20, 50, 100]) if (others >= n && w.spread < n) { w.spread = n; page.story({ text: `Your word spreads to ${others} animals.`, ...where }); }
    if (a && !w.told.has('grandchild') && w.gens.size && snap.tick > w.tick) {
      const youngest = Math.min(...w.gens.values()); const born = snap.seconds - (a.age || 0);
      if ((a.generation ?? 0) >= youngest + 2 && born > w.seconds) { w.told.add('grandchild'); page.story({ text: `Your word lives on in a grandchild: animal ${e.uid} says it.`, ...where }); }
    }
  }
  // a call the page voices (the open animal says or hears it): a person's word sounds as the clip
  function voice(e, heard) {
    const w = wordOf(e); if (!w || !heard) return false;
    play(w, e, heard.gain, heard.pan);
    return true;
  }

  // the words with the world's file, and from one
  function addTo(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!words.size) return u8;
    const index = [...words.values()].map((w) => ({ id: w.id, notes: w.notes, rate: w.rate, tick: w.tick, seconds: w.seconds, x: w.x, y: w.y,
      hearers: [...w.hearers], generations: [...w.gens.entries()], sayers: [...w.sayers] }));
    const entries = [['words/index.json', new TextEncoder().encode(JSON.stringify(index))]];
    for (const w of words.values()) entries.push([`words/${w.id}.wav`, wav(w.pcm, w.rate)]);
    return appendZip(u8, entries);
  }
  function reset(bytes) {  // a new world: none; a file: its words
    words.clear(); byKey.clear(); stats.taught = []; stats.said = []; stats.plays = [];
    if (!bytes) return;
    try {
      const got = wordsIn(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      if (!got['words/index.json']) return;
      for (const r of JSON.parse(new TextDecoder().decode(got['words/index.json']))) {
        const clip = got[`words/${r.id}.wav`] && unwav(got[`words/${r.id}.wav`]); if (!clip) continue;
        add({ id: r.id, notes: r.notes, key: r.notes.join(','), pcm: clip.pcm, rate: clip.rate, tick: r.tick, seconds: r.seconds ?? 0, x: r.x, y: r.y,
          hearers: new Set(r.hearers || []), sayers: new Set(r.sayers || []), gens: new Map(r.generations || []), told: new Set(['back']), spread: (r.sayers || []).length });
      }
    } catch (error) { stats.errors.push(String(error.message || error)); }
  }
  const api = { event, voice, addTo, reset, stop, showState, words, get on() { return on; }, idOf };
  window.wildMic = api;  // for the page's own checks
  return api;
}
