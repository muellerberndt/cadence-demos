// The video of Behind the Van: the drive "crosses", zoomed in, beside the car's whole brain.
//
// The street and the brain are the live page's own drawings (../web/street.js, ../web/brain.js),
// of the recorded drive (../data/crosses.json, written by tools/record.py) and the brain after
// every moment of it (data/crosses-brain.json, written by tools/trace.py, which checks it against
// the settle's own trace). film.frame(k) sets the frame k; tools/film.py renders the video frame
// by frame.
import { makeStreet, decodeMoment, sx, sy } from '../web/street.js';
import { makeBrain, decodeBrain } from '../web/brain.js';

const FPS = 30;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (f) => { const x = clamp(f, 0, 1); return x * x * (3 - 2 * x); };
const span = (f, a, b) => clamp((f - a) / (b - a), 0, 1);
const lerp = (a, b, f) => a + (b - a) * f;
const frames = (n) => new Promise((r) => { const step = (k) => (k ? requestAnimationFrame(() => step(k - 1)) : r()); step(n); });

// -- the data: the drive, the brain after every moment of it, the recorder's readings

const run = await (await fetch('../data/crosses.json')).json();
const recorded = await (await fetch('../video/data/crosses-brain.json')).json();
const record = await (await fetch('../evidence/record.json')).json();
const ms = run.moments.map(decodeMoment);
const states = recorded.moments.map((s) => decodeBrain(s, run.cells[0] * run.cells[1]));
const street = makeStreet(document.getElementById('street'), run);
const brain = makeBrain(document.getElementById('brain'), run, { text: 1 });

// -- the film's timeline: video seconds to the drive's moments

const LAST = 70; // the drive's last moment on film
const INTRO = 1.0, HOLD = 1.0, CARD = 4.0; // seconds
function rate(t) { // moments a second: half speed, a third while the child is hidden, then 0.6
  return 5 - 2 * ease(span(t, 17, 21)) + 3 * ease(span(t, 45, 50));
}
const plan = [];
for (let v = 0; v < INTRO; v += 1 / FPS) plan.push({ t: 0, card: 0 });
for (let t = 0; t < LAST;) { plan.push({ t, card: 0 }); t += rate(t) / FPS; }
for (let v = 0; v < HOLD; v += 1 / FPS) plan.push({ t: LAST, card: 0 });
for (let v = 0; v < CARD; v += 1 / FPS) plan.push({ t: LAST, card: ease(v / 0.6) });

// -- the street's camera

const svg = document.getElementById('street');
const ASPECT = 890 / 700;
const KEYS = [[0, 8.5, 1.0, 48], [6, 8.5, 1.0, 48], [24, 18.5, 1.0, 28.5], [47, 18.5, 1.0, 28.5], [62, 23.5, 1.5, 21]];
function camera(t, front) {
  let k = 0;
  while (k < KEYS.length - 2 && t > KEYS[k + 1][0]) k++;
  const [t0, ...a] = KEYS[k], [t1, ...b] = KEYS[k + 1];
  const f = ease(span(t, t0, t1));
  const [cx, cy, w] = a.map((v, q) => lerp(v, b[q], f));
  const h = w / ASPECT;
  const x0 = Math.min(cx - w / 2, front - run.car.length - 1.2); // the whole car in view
  svg.setAttribute('viewBox', `${sx(x0).toFixed(3)} ${sy(cy + h / 2).toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}`);
}

// -- the words

const say = document.getElementById('say');
const sub = document.getElementById('brain-sub');
const spent = Math.round(record.scenes.crosses['ms a moment, median']);
sub.textContent = `${recorded.neurons.toLocaleString('en')} neurons · ${recorded.synapses.toLocaleString('en')} synapses · ${spent} ms a moment on a laptop CPU`;
const set = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };

function words(i) {
  const m = ms[i];
  const first = m.blocked.findIndex(Boolean);
  if (i < 21) return 'A child walks towards the road. The car\'s eyes see it.';
  if (!m.seen && first < 0) return 'A van hides the child. The brain keeps it on its <span class="held">map</span>, walking on.';
  if (!m.seen) return `The brain <span class="imagine">imagines</span> the hidden child in the car's way in ${m.futures[first].h} s. <span class="red">The car brakes.</span>`;
  if (m.speed > 0.05 && i < 55) return 'The child steps out where the brain expected it.';
  if (m.child[1] < run.lane[1]) return '<span class="calm">The car stops in time.</span> The child crosses.';
  return 'The child is across. The car drives on.';
}

// -- the film

const end = document.getElementById('end');
async function frame(k) {
  const { t, card } = plan[Math.min(k, plan.length - 1)];
  const i = Math.min(Math.floor(t), ms.length - 1), j = Math.min(i + 1, ms.length - 1);
  camera(t, lerp(ms[i].front, ms[j].front, t - i));
  street.draw(t, ms, { predicts: true, now: 0 });
  brain.draw(t, ms, states);
  set(say, words(i));
  end.style.opacity = String(card);
  await frames(2);
}
window.film = { fps: FPS, frames: plan.length, frame, ready: true };
await frame(0);
