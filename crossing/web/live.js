// Behind the Van, live: the car's Cadence brain runs in this browser (worker.js: cadence-net in
// Pyodide) and drives the car down the street a moment at a time. The page plays the moments as
// the brain makes them: the street on the left (street.js), the whole brain on the right
// (brain.js), in a few words below the street what happens.
import { makeStreet, decodeMoment } from './street.js';
import { makeBrain, decodeBrain } from './brain.js';

const params = new URLSearchParams(location.search);
const RATE = Number(params.get('rate')) || 5; // moments a second: half the drive's own speed
const AGAIN = 3000; // ms the end of a drive holds before the brain drives it again
const AHEAD = 3; // moments the brain is ahead before a drive begins to play

const $ = (id) => document.getElementById(id);
const say = $('say'), sub = $('brain-sub'), loading = $('loading'), play = $('play');
const streetBox = $('street-box'), brainBox = $('brain-box'), main = $('main');

const state = {
  scene: 'crosses', gen: 0, predicts: true, moments: [], states: [], raw: [], ms: [], done: false,
  contact: null, pending: false, t: 0, playing: true, endedAt: 0, loaded: false, error: null,
  drives: {}, // the drives the brain finished: records as sent, contact, ms a moment (for the promise test)
  startup_ms: null, compiled: null,
};
window.crossing = state;

// -- the pack's manifest: the street and the brain at rest while Python loads

const manifest = await (await fetch('pack/manifest.json')).json();
const meta = manifest.street;
const camera0 = { cx: 5, w: 46 };
const street = makeStreet($('street'), meta);
const brain = makeBrain($('brain'), meta, { text: 1.6 });
street.view(camera0.cx, 1.0, camera0.w); // the street before the first moment: the car's start and the van
const counts = `${manifest.neurons.toLocaleString('en')} neurons · ${manifest.synapses.toLocaleString('en')} synapses`;
sub.textContent = `${counts} · loading`;

// -- the brain, in a worker

const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
worker.onmessage = ({ data }) => {
  if (data.status) { loading.textContent = `${data.status}…`; return; }
  if (data.error) { state.error = data.error; loading.textContent = data.error; loading.classList.add('error'); return; }
  if (data.loaded) {
    state.loaded = true; state.startup_ms = data.startup_ms; state.compiled = data.compiled;
    loading.textContent = '';
    choose(state.scene);
    return;
  }
  if (data.gen !== state.gen) return; // a drive left behind: the new one's start follows it
  if (data.started) { state.pending = false; pump(); return; }
  state.pending = false;
  if (data.done) {
    state.done = true; state.contact = data.contact;
    state.drives[state.scene] = { moments: state.raw.slice(), contact: data.contact, ms: state.ms.slice() };
    return;
  }
  state.raw.push(JSON.stringify(data.record));
  state.moments.push(decodeMoment(data.record));
  state.states.push(decodeBrain(data.brain, meta.cells[0] * meta.cells[1]));
  state.ms.push(data.ms);
  pump();
};
worker.postMessage({ command: 'load', pack: new URL('pack/', location.href).href });

function pump() { // one moment at a time, until the drive is over
  if (!state.loaded || state.pending || state.done) return;
  state.pending = true;
  worker.postMessage({ command: 'step', gen: state.gen });
}

function choose(scene) {
  state.scene = scene;
  state.predicts = scene !== 'without prediction';
  state.gen += 1;
  Object.assign(state, { moments: [], states: [], raw: [], ms: [], done: false, contact: null, t: 0, endedAt: 0 });
  document.querySelectorAll('[data-scene]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === scene)));
  camera.snap = true;
  if (!state.loaded) return;
  state.pending = true;
  worker.postMessage({ command: 'start', scene, gen: state.gen });
}
document.querySelectorAll('[data-scene]').forEach((b) => b.addEventListener('click', () => {
  state.playing = true; button(); choose(b.dataset.scene);
}));

function button() { play.textContent = state.playing ? '❚❚' : '▶'; play.setAttribute('aria-label', state.playing ? 'Pause' : 'Play'); }
function toggle() { state.playing = !state.playing; state.endedAt = 0; button(); }
play.addEventListener('click', toggle);
document.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space' && (ev.target === document.body || ev.target === play)) { ev.preventDefault(); if (ev.target !== play) toggle(); }
});

// -- the street's camera: the car and the child in view, the street across

const camera = { ...camera0, snap: true };
function aim(front, child, dt) {
  const left = Math.min(front - meta.car.length - 2, child[0] - 4), right = Math.max(front + 6, child[0] + 4);
  const box = streetBox.getBoundingClientRect();
  const least = Math.max(26, (17 * box.width) / Math.max(1, box.height)); // the street from pavement to pavement
  const w = Math.min(50, Math.max(least, right - left)), cx = (left + right) / 2;
  const k = camera.snap ? 1 : 1 - Math.exp(-dt / 0.6);
  const moved = Math.abs(cx - camera.cx) + Math.abs(w - camera.w) > 1e-3 || camera.snap || camera.box !== box.width * 1e4 + box.height;
  camera.cx += (cx - camera.cx) * k; camera.w += (w - camera.w) * k; camera.snap = false; camera.box = box.width * 1e4 + box.height;
  if (moved) street.view(camera.cx, 1.0, camera.w);
}

// -- the words

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
function words(i) {
  const ms = state.moments, m = ms[i];
  if (!m) return '';
  const kmh = Math.round(m.speed * 3.6);
  const first = m.blocked.findIndex(Boolean);
  const braked = ms.slice(0, i).some((o) => o.accel < 0);
  const stopped = ms.slice(0, i + 1).some((o) => o.speed < 0.05);
  if (m.hit) return `<span class="red">The car reaches the child at ${kmh} km/h.</span>`;
  if (first >= 0 && m.speed > 0.05) {
    if (!state.predicts) return 'Prediction off: the car sees the child only as it steps out. <span class="red">It brakes.</span>';
    if (!m.seen) return `The brain <span class="imagine">imagines</span> the hidden child in the car's way in ${m.futures[first].h}&nbsp;s. <span class="red">The car brakes.</span>`;
    return 'The child steps out where the brain expected it. <span class="red">The car brakes.</span>';
  }
  if (first >= 0) return '<span class="calm">The car stops in time.</span> The child crosses.';
  if (m.child[1] > meta.lane[1] || (stopped && m.seen)) return 'The way is clear. The car drives on.';
  if (!m.seen && m.held) {
    if (!state.predicts) return 'Prediction off: the brain holds the hidden child <span class="held">where it vanished</span>.';
    if (braked) return 'The eyes find the lane empty. The brain holds the child <span class="held">behind the van</span> and drives on.';
    return 'A van hides the child. The brain keeps it on its <span class="held">map</span>, walking on.';
  }
  if (m.seen) return 'The car\'s eyes see a child on the pavement.';
  return '';
}
const set = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };

// -- playing

let last = performance.now(), drawn = null, odd = false;
function frame(now) {
  requestAnimationFrame(frame);
  odd = !odd;
  if (odd) return; // thirty frames a second: the brain in the worker keeps the rest of the processor
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const n = state.moments.length;
  if (n) {
    const ready = state.done || n >= AHEAD || state.t > 0;
    // the drive plays as the brain makes it: at RATE, slower as it nears the brain's newest moment
    const lead = state.done ? Infinity : n - 1 - state.t;
    if (state.playing && ready) state.t = Math.min(state.t + dt * RATE * Math.min(1, Math.max(0.15, lead / 2)), n - 1);
    if (state.done && state.t >= n - 1 && state.playing) {
      if (!state.endedAt) state.endedAt = now;
      else if (now - state.endedAt > AGAIN) choose(state.scene); // the brain drives it again
    }
  }
  const ms = state.moments, t = Math.min(state.t, Math.max(0, ms.length - 1));
  if (ms.length) { // the camera eases towards the car and the child on every frame
    const i = Math.floor(t), j = Math.min(i + 1, ms.length - 1), f = t - i;
    aim(ms[i].front + (ms[j].front - ms[i].front) * f, [ms[i].child[0] + (ms[j].child[0] - ms[i].child[0]) * f], dt);
  }
  const key = `${state.gen}:${t}:${ms.length}`;
  if (ms.length && key !== drawn) { // nothing moved, nothing drawn
    drawn = key;
    street.draw(t, ms, { predicts: state.predicts, now });
    streetBox.classList.toggle('hit', Boolean(ms[Math.floor(t)].hit));
    brain.draw(t, ms, state.states);
    set(say, words(Math.floor(t)));
  }
  if (state.ms.length) {
    set(sub, `${counts} · <b>${Math.round(median(state.ms))} ms</b> a moment in your browser`);
  }
}
requestAnimationFrame(frame);

// -- the layout: the brain as tall as the room allows, the street takes the rest; the brain's parts explained

function layout() {
  const box = main.getBoundingClientRect(), wide = innerWidth >= 900 && innerHeight >= 460;
  const title = $('right').firstElementChild.getBoundingClientRect().height;
  const fit = ((box.height - 18 - title - 6) * 920) / 950;
  document.documentElement.style.setProperty('--brain-w', wide ? `${Math.max(320, Math.min(box.width * 0.56, fit))}px` : '100%');
  spots();
}
const PARTS = {
  eyes: ['Two eyes', 'Each eye is a row of 256 cells across 140 degrees, at a front corner of the car. A cell lights with what it sees along its line: the child in orange, the van, the parked car; nearer is brighter. From the two places of the child the eyes report where it stands, and the report lights the map.'],
  map: ['The map of the street', 'A sheet of 120 by 28 places, half a metre apart, four neurons a place: the child\'s code. The eyes\' report lights the neurons where the child stands. Where the eyes look and find no child the map lets go of it; behind the van, where they cannot look, it keeps the child and carries it on as it learned people walk (the amber arrow).'],
  imagines: ['What it imagines', 'The map copied and run forward with nothing seen: where the brain expects the child in half a second, one, one and a half and two seconds. The dashed box is the car\'s way. A future turns red when the child stands in it, and the car brakes.'],
  where: ['Where', 'A neuron for every place of the map. Each gathers its place\'s four neurons over four synapses: where on the street the brain holds the child.'],
  what: ['What', 'A neuron for each of the four code units. Each gathers its unit over the whole map: what the brain holds, the child\'s code.'],
  doubt: ['Doubt', 'A neuron for every place. It lights where the map holds the child at a place the child was not seen at: the places the map moves a vanished child onto when its old place is seen empty.'],
  clock: ['Clock', 'A neuron for every place. It counts the moments since the eyes last wrote its place.'],
  held: ['Held', 'A second sheet, wired place to place onto the map. A question by kind (where is the child?) drives it from the map\'s carried state. The car asks the map no question, so it rests.'],
  car: ['The car', 'Its speed and how hard it brakes. A rule written for the demo reads the imagined futures: when the child stands in the car\'s way in any of them, it brakes to stop short of the child and waits.'],
};
function spots() {
  if (!window.CadenceExplain) return;
  const canvas = $('brain'), r = canvas.getBoundingClientRect(), b = brainBox.getBoundingClientRect();
  const k = r.width / 920;
  window.CadenceExplain.clearSpots(brainBox);
  for (const [id, [title, text]] of Object.entries(PARTS)) {
    const [x, y, w, h] = brain.parts[id];
    window.CadenceExplain.spot(brainBox, { x: r.left - b.left + x * k, y: r.top - b.top + y * k, w: w * k, h: h * k }, text, { title, id, mark: 'none' });
  }
}
new ResizeObserver(layout).observe(main);
window.addEventListener('load', layout);
