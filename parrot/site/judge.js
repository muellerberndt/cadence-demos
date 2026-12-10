// The judged eye: one photo of the thing held up, one call to OpenAI's Decisions API, and back the
// percept the parrot's brain takes (hue, saturation, lightness, width, six shape readings, four
// surface readings). Each reading is a question with levels anchored on everyday things, each level
// carrying the value the brain's training world gives such a thing; the answer's probabilities give
// the expected value. The local proxy holds the API key and forwards a crop only after opt-in.

const HUES = ['red', 'orange', 'yellow', 'lime', 'green', 'spring green', 'cyan', 'azure', 'blue', 'violet', 'magenta', 'rose'];
const LEVELS = {
  round: ["How round is the object's form?", [['straight edges and corners, like a box or a book', 0.05], ['mostly straight, like a key or a banana', 0.13], ['partly round, like a bottle', 0.4], ['rounded, like a nut or an egg', 0.7], ['round, like a mug or an apple', 0.88], ['a sphere, like a ball', 0.95]]],
  long: ['How elongated is the object?', [['as wide as long, like a ball or an apple', 0.1], ['a little longer than wide, like a mug or a cube', 0.25], ['clearly longer than wide, like a book or a nut', 0.4], ['long, like a bottle', 0.6], ['very long and thin, like a banana or a key', 0.9]]],
  hollow: ['How hollow is the object: could it hold something inside?', [['solid, like a fruit, a key or a book', 0.0], ['a closed shell, like a hollow ball', 0.1], ['a closed container, like a bottle', 0.8], ['an open vessel, like a mug', 0.9]]],
  handle: ['Does a handle, stem or grip stick out of the object?', [['nothing sticks out', 0.0], ["a small stem, like an apple's", 0.3], ["a ring or bow at one end, like a key's", 0.6], ["a full handle, like a mug's", 0.9]]],
  flat: ['How flat is the object?', [['not flat at all, like a bottle', 0.0], ['as thick as wide, like a ball or an apple', 0.1], ['a little flat, like a banana or a mug', 0.2], ['flat faces, like a cube', 0.3], ['flat, like a key', 0.7], ['very flat, like a closed book', 0.9]]],
  tall: ['How tall is the object against its width, as it normally rests?', [['lies very low, like a key', 0.1], ['low, like a banana, a nut or a book lying down', 0.2], ['about as tall as wide, like an apple, a ball, a cube or a mug', 0.5], ['tall, like a bottle', 0.9]]],
  gloss: ["How glossy is the object's surface?", [['matt, like cloth', 0.05], ['low, like bare wood', 0.2], ['medium, like plastic or fruit skin', 0.57], ['high, like polished metal or glass', 0.9]]],
  rough: ["How rough is the object's surface?", [['very smooth, like glass or polished metal', 0.07], ['smooth, like plastic or fruit skin', 0.2], ['rough, like wood grain or woven cloth', 0.75]]],
  clear: ['How much light passes through the object?', [['opaque, like metal or wood', 0.0], ['barely, like fruit or cloth', 0.08], ['a little, like coloured plastic', 0.25], ['clear, like glass', 0.8]]],
  soft: ['How soft is the object to the touch?', [['hard, like metal or glass', 0.0], ['firm, like wood or hard plastic', 0.22], ['yields to a squeeze, like fruit', 0.75], ['soft, like cloth', 0.9]]],
};
const SAT = [['no colour: white, grey or black', 0.05], ['a muted colour', 0.4], ['a clear colour', 0.7], ['a vivid colour', 0.9]];
const LIGHT = [['black', 0.08], ['dark', 0.3], ['middle', 0.5], ['light', 0.7], ['white', 0.95]];
const WIDTH = [['about 3 cm, a nut', 0.03], ['about 5 cm', 0.05], ['about 7 cm', 0.07], ['about 9 cm, a fist', 0.09], ['about 12 cm', 0.12], ['about 18 cm, a hand’s length', 0.18], ['about 25 cm', 0.25], ['40 cm or more', 0.4]];
const SHAPE = ['round', 'long', 'hollow', 'handle', 'flat', 'tall'];
const SURFACE = ['gloss', 'rough', 'clear', 'soft'];
export const MODEL = 'gpt-6-luna';

/** The questions of one look: the hue as a choice, every other reading as a score over its levels. */
export function panel() {
  const pre = 'Look only at the object held up in the photo. ';
  const score = (name, text, levels) => ({ type: 'score', name, instructions: pre + text, levels: levels.map(([label]) => ({ label })) });
  return [
    { type: 'choice', name: 'hue', instructions: pre + "Which hue is nearest the object's main colour? If it has no colour (white, grey, black), pick the nearest tint.", choices: HUES.map((value) => ({ value })) },
    score('sat', "How strong is the object's main colour?", SAT),
    score('light', "How light is the object's main colour?", LIGHT),
    score('width', 'How wide is the object in real life, along its longest side?', WIDTH),
    ...Object.entries(LEVELS).map(([name, [text, levels]]) => score(name, text, levels)),
  ];
}

function distribution(answer, values) {
  const entries = answer?.probabilities;
  if (!Array.isArray(entries) || entries.length !== values.length) throw new Error('Incomplete eye reading');
  const byValue = new Map(entries.map((p) => [p.value, p.probability]));
  const weights = values.map((v) => byValue.get(v));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (weights.some((p) => !Number.isFinite(p) || p < 0 || p > 1) || total <= 0) throw new Error('Invalid eye reading');
  return weights.map((p) => p / total);
}

function expect(answer, values) {
  return distribution(answer, values.map((_, i) => i)).reduce((sum, p, i) => sum + p * values[i], 0);
}

/** The percept from the answers: the hue as the circular mean of the choice's probabilities. */
export function percept(answers) {
  const a = Object.fromEntries(answers.map((x) => [x.name, x]));
  const p = distribution(a.hue, HUES);
  let s = 0, c = 0;
  p.forEach((q, i) => { s += q * Math.sin(i * Math.PI / 6); c += q * Math.cos(i * Math.PI / 6); });
  const levels = (name) => LEVELS[name][1].map(([, v]) => v);
  return {
    hue: Math.atan2(s, c),
    saturation: expect(a.sat, SAT.map(([, v]) => v)), lightness: expect(a.light, LIGHT.map(([, v]) => v)),
    width: Math.exp(expect(a.width, WIDTH.map(([, v]) => Math.log(v)))),
    shape: SHAPE.map((n) => expect(a[n], levels(n))), surface: SURFACE.map((n) => expect(a[n], levels(n))),
  };
}

/** One look judged by the local proxy. Resolves to {percept, seconds, tokens}. */
export async function judge(image, { signal } = {}) {
  const body = JSON.stringify({ model: MODEL, input: [{ role: 'user', content: [{ type: 'input_image', image_url: image }] }], questions: panel() });
  const t0 = performance.now();
  const response = await fetch('/judge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal });
  if (!response.ok) throw new Error(`The judged eye returned HTTP ${response.status}`);
  const d = await response.json();
  return { percept: percept(d.answers), seconds: (performance.now() - t0) / 1000, tokens: d.usage?.total_tokens ?? null };
}

/** Whether the page is served by the local proxy, which holds a key of its own. */
export async function proxied() {
  try { const r = await fetch('/judge', { method: 'GET' }); return r.ok && (await r.json()).judge === true; } catch { return false; }
}
