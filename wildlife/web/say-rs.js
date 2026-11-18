// The crate's voice alone (wild_say, core/src/world/say.rs): a word's samples from its syllables and
// the speaker's voice, for a world the page plays from its frames (a remote server's, a replay),
// where no world runs in the tab. One small worker, ended with the run it voices.
import { Core, pack } from './named.js';

let core = null;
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
self.onmessage = async ({ data }) => {
  try {
    if (data.op === 'init') { core = new Core(await WebAssembly.instantiate(data.module, {})); self.postMessage({ id: data.id, result: true }); return; }
    self.postMessage({ id: data.id, result: say(data.notes, data.voice || {}, data.seed || 0) });
  } catch (error) { self.postMessage({ id: data.id, error: error.message || String(error) }); }
};
