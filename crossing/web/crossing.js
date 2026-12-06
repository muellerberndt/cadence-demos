// Behind the Van: four recorded drives of a car whose Cadence brain sees through two eyes, keeps a
// map of the street, imagines where a hidden child walks and stops the car. The page plays the
// recordings (data/<scene>.json, written by tools/record.py) and draws every moment of the brain.
import { brainColor } from './cadence-palette.js';

const SCENES = ['crosses', 'stops-at-the-kerb', 'walks-along', 'without-prediction'];
const NS = 'http://www.w3.org/2000/svg';
const sx = (x) => x + 40; // street metres to drawing units: x along, y across (up on the page)
const sy = (y) => 30 - y;
const C = {
  signal: brainColor('signal'), memory: brainColor('memory'), imagine: brainColor('trace'),
  rest: brainColor('rest'), dim: brainColor('dim'), white: brainColor('white'),
  child: [255, 154, 77], van: [112, 128, 138], car: [150, 86, 98], danger: [255, 90, 100],
};
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const BLOCKED = 0.1; // the share of an imagined child in the car's way that brakes the car

const state = { scene: 'crosses', data: {}, t: 0, playing: false, speed: 1, last: 0, ended: false, again: 0 };
window.crossing = state; // read by the promise test

// -- data

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function decode(run) {
  for (const m of run.moments) {
    for (const side of ['left', 'right']) {
      m.eyes[side].whatB = bytes(m.eyes[side].what);
      m.eyes[side].nearB = bytes(m.eyes[side].near);
    }
    m.map.levelB = bytes(m.map.level);
    for (const f of m.futures) f.levelB = bytes(f.level);
    m.blocked = m.shares.map((s) => s >= BLOCKED);
  }
  run.brakes = run.moments.findIndex((m) => m.accel < 0);
  run.hit = run.moments.findIndex((m) => m.hit);
  return run;
}

async function load(scene) {
  if (!state.data[scene]) {
    const res = await fetch(`data/${scene}.json`);
    state.data[scene] = decode(await res.json());
  }
  return state.data[scene];
}

// -- the street (SVG)

const box = document.getElementById('street-box');
const svg = document.getElementById('street');
const el = (name, attrs = {}, parent = svg) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.appendChild(node);
  return node;
};
const rect = (x0, x1, y0, y1, attrs, parent) =>
  el('rect', { x: sx(x0), y: sy(y1), width: x1 - x0, height: y1 - y0, ...attrs }, parent);
const points = (pts) => pts.map(([x, y]) => `${sx(x).toFixed(3)},${sy(y).toFixed(3)}`).join(' ');

function fitView() {
  // the street from x -15 to 43 m and y -6.5 to 8.5 m at least, more of the town where the box has room
  const w = svg.clientWidth || 1, h = svg.clientHeight || 1;
  let spanX = 58, spanY = (58 * h) / w;
  if (spanY < 15) { spanY = 15; spanX = (15 * w) / h; }
  // a wide box shows more of the street ahead, so the legend's corner stays clear of the child
  const x0 = spanX > 58 ? -16 : 14 - spanX / 2;
  svg.setAttribute('viewBox', `${sx(x0)} ${sy(1 + spanY / 2)} ${spanX} ${spanY}`);
}
new ResizeObserver(fitView).observe(svg);

let L = {}; // the street's moving parts

function houses(yNear, yFar, seed) {
  // a row of roofs from yNear away from the street
  const shades = ['#15242b', '#182a31', '#132127', '#1b2e35', '#162630'];
  let x = -64, i = seed;
  const up = yFar > yNear;
  while (x < 110) {
    const w = 5 + ((i * 7919) % 6);
    const depth = 5.5 + ((i * 104729) % 4) * 0.6;
    const y0 = up ? yNear + 0.7 : yNear - 0.7 - depth, y1 = up ? yNear + 0.7 + depth : yNear - 0.7;
    rect(x + 0.2, x + w - 0.2, y0, y1, { fill: shades[i % 5], rx: 0.18 });
    const mid = (y0 + y1) / 2;
    el('line', { x1: sx(x + 0.8), x2: sx(x + w - 0.8), y1: sy(mid), y2: sy(mid), stroke: '#243a42', 'stroke-width': 0.09 });
    x += w; i += 1;
  }
}

function buildStreet(meta) {
  svg.textContent = '';
  L = {};
  fitView();
  const defs = el('defs');
  const grad = el('radialGradient', { id: 'glow', gradientUnits: 'userSpaceOnUse', r: 40 }, defs);
  el('stop', { offset: '0', 'stop-color': css(C.white), 'stop-opacity': 0.2 }, grad);
  el('stop', { offset: '0.5', 'stop-color': css(C.white), 'stop-opacity': 0.08 }, grad);
  el('stop', { offset: '1', 'stop-color': css(C.white), 'stop-opacity': 0 }, grad);
  L.grad = grad;
  L.masks = ['left', 'right'].map((side) => {
    const m = el('mask', { id: `sight-${side}`, maskUnits: 'userSpaceOnUse', x: -100, y: -100, width: 400, height: 300 }, defs);
    return { fan: el('polygon', { fill: 'white' }, m), shadows: meta.vehicles.map(() => el('polygon', { fill: 'black' }, m)) };
  });
  const soft = el('filter', { id: 'soft', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: 0.13 }, soft);
  const bloom = el('filter', { id: 'bloom', x: '-100%', y: '-100%', width: '300%', height: '300%' }, defs);
  el('feGaussianBlur', { stdDeviation: 0.32, result: 'b' }, bloom);
  const merge = el('feMerge', {}, bloom);
  el('feMergeNode', { in: 'b' }, merge);
  el('feMergeNode', { in: 'SourceGraphic' }, merge);

  // the town, the pavements, the road
  rect(-64, 110, -40, 40, { fill: '#0c1619' });
  houses(-6.25, -40, 3);
  houses(8.25, 40, 8);
  rect(-64, 110, -6.95, -6.25, { fill: '#101c20' });
  rect(-64, 110, 8.25, 8.95, { fill: '#101c20' });
  rect(-64, 110, -6.25, 0, { fill: '#18262b' });
  rect(-64, 110, meta.lane[1], 8.25, { fill: '#18262b' });
  for (let x = -64; x < 110; x += 1.5) {
    el('line', { x1: sx(x), x2: sx(x), y1: sy(-6.25), y2: sy(0), stroke: '#1d2e34', 'stroke-width': 0.05 });
    el('line', { x1: sx(x), x2: sx(x), y1: sy(meta.lane[1]), y2: sy(8.25), stroke: '#1d2e34', 'stroke-width': 0.05 });
  }
  rect(24.2, 25.4, -6.75, -6.25, { fill: '#25414a', rx: 0.06 }); // the child's front door
  rect(-64, 110, 0, meta.lane[1], { fill: '#111b1f' });
  for (let x = -60; x < 110; x += 6.2) { // parking bays
    el('line', { x1: sx(x), x2: sx(x), y1: sy(0.1), y2: sy(meta.lane[0] - 0.1), stroke: '#22353b', 'stroke-width': 0.07 });
  }
  for (const y of [0, meta.lane[1]]) {
    el('line', { x1: sx(-64), x2: sx(110), y1: sy(y), y2: sy(y), stroke: '#3a5158', 'stroke-width': 0.14 });
  }
  el('line', { x1: sx(-64), x2: sx(110), y1: sy(meta.lane[0]), y2: sy(meta.lane[0]), stroke: '#2d444b', 'stroke-width': 0.08, 'stroke-dasharray': '1.2 0.9' });
  for (const x of [-27, -9, 3, 15, 38, 52]) { // trees on the far pavement
    el('circle', { cx: sx(x), cy: sy(7.35), r: 1.2, fill: '#15302b' });
    el('circle', { cx: sx(x - 0.3), cy: sy(7.5), r: 0.72, fill: '#1b3d36' });
  }

  // what both eyes see, lit
  const lit = el('g', { mask: 'url(#sight-left)' });
  const lit2 = el('g', { mask: 'url(#sight-right)' }, lit);
  rect(-64, 110, -40, 40, { fill: 'url(#glow)' }, lit2);

  L.way = el('rect', { rx: 0.25, 'stroke-width': 0.08, 'stroke-dasharray': '0.45 0.3' });

  // the parked vehicles
  for (const [name, x0, x1, y0, y1] of meta.vehicles) {
    const van = name === 'van';
    el('rect', { x: sx(x0) + 0.12, y: sy(y1) + 0.18, width: x1 - x0, height: y1 - y0, rx: 0.3, fill: 'rgba(0,0,0,.35)' });
    rect(x0, x1, y0, y1, { fill: van ? '#aab9c2' : '#8a5560', rx: 0.3 });
    rect(x0 + 0.3, x1 - (van ? 1.3 : 1.2), y0 + 0.16, y1 - 0.16, { fill: van ? '#c2cfd7' : '#9d6672', rx: 0.2 });
    rect(x1 - (van ? 1.25 : 1.15), x1 - (van ? 0.55 : 0.5), y0 + 0.2, y1 - 0.2, { fill: '#26363e', rx: 0.12 });
    if (van) {
      for (let x = x0 + 1.2; x < x1 - 1.4; x += 1.1) {
        el('line', { x1: sx(x), x2: sx(x), y1: sy(y1 - 0.24), y2: sy(y0 + 0.24), stroke: '#a1b0b9', 'stroke-width': 0.05 });
      }
    } else {
      rect(x0 + 0.35, x0 + 0.85, y0 + 0.22, y1 - 0.22, { fill: '#26363e', rx: 0.12 });
    }
  }

  // the brain's map of the child, under the child
  L.cells = el('g', { filter: 'url(#bloom)' });
  L.pool = [];
  L.ring = el('circle', { r: 0.62, fill: 'none', stroke: css(C.memory), 'stroke-width': 0.07 });

  // what the brain imagines
  L.path = el('polyline', { fill: 'none', 'stroke-width': 0.06, 'stroke-dasharray': '0.14 0.16' });
  L.ghosts = [0, 1, 2, 3].map(() => {
    const g = el('g');
    return { g, body: el('circle', { r: 0.34, 'stroke-width': 0.06 }, g), head: el('circle', { r: 0.15 }, g) };
  });
  L.ghostLabel = el('text', { 'font-size': 0.62, 'font-family': 'ui-monospace, Menlo, monospace' });

  // the two eyes' lines to where they place the child
  L.rays = [0, 1].map(() => el('line', { stroke: css(C.child, 0.75), 'stroke-width': 0.05 }));
  L.rayDot = el('circle', { r: 0.12, fill: css(C.child) });

  // the child, drawn half as large again as life so it reads at this scale
  L.child = el('g');
  el('circle', { r: 0.75, fill: css(C.child, 0.16) }, L.child);
  L.childBody = el('g', { transform: 'scale(1.5)' }, L.child);
  L.feet = [0, 1].map(() => el('ellipse', { rx: 0.1, ry: 0.065, fill: '#3b2a2a' }, L.childBody));
  L.arms = [0, 1].map(() => el('ellipse', { rx: 0.11, ry: 0.06, fill: '#e08840' }, L.childBody));
  el('ellipse', { cx: 0, cy: 0, rx: 0.16, ry: 0.26, fill: css(C.child) }, L.childBody);
  el('rect', { x: -0.17, y: -0.14, width: 0.1, height: 0.28, rx: 0.04, fill: '#c4642b' }, L.childBody);
  el('circle', { cx: 0.02, cy: 0, r: 0.12, fill: '#ffc89a' }, L.childBody);
  el('path', { d: 'M -0.05 -0.12 A 0.12 0.12 0 0 1 -0.05 0.12 Z', fill: '#e86f2c' }, L.childBody);
  L.hiddenTag = el('text', { x: 0, y: 1.45, 'text-anchor': 'middle', 'font-size': 0.5, fill: css(C.white, 0.75), stroke: '#0b1215', 'stroke-width': 0.16, 'paint-order': 'stroke', 'font-family': 'ui-monospace, Menlo, monospace' }, L.child);
  L.hiddenTag.textContent = 'hidden from the car';

  // the car
  const len = meta.car.length, wid = meta.car.width;
  L.car = el('g');
  el('rect', { x: -len / 2 + 0.12, y: -wid / 2 + 0.18, width: len, height: wid, rx: 0.42, fill: 'rgba(0,0,0,.35)' }, L.car);
  el('rect', { x: -len / 2, y: -wid / 2, width: len, height: wid, rx: 0.42, fill: '#3fc7cf' }, L.car);
  el('rect', { x: -len / 2 + 0.95, y: -wid / 2 + 0.17, width: len - 1.9, height: wid - 0.34, rx: 0.26, fill: '#62e1e7' }, L.car);
  el('rect', { x: len / 2 - 1.42, y: -wid / 2 + 0.2, width: 0.52, height: wid - 0.4, rx: 0.16, fill: '#16343a' }, L.car);
  el('rect', { x: -len / 2 + 0.55, y: -wid / 2 + 0.25, width: 0.38, height: wid - 0.5, rx: 0.12, fill: '#16343a' }, L.car);
  L.glowLights = [-1, 1].map((s) => el('circle', { cx: -len / 2 - 0.1, cy: s * (wid / 2 - 0.3), r: 0, fill: css(C.danger, 0.5), filter: 'url(#soft)' }, L.car));
  L.lights = [-1, 1].map((s) => el('rect', { x: -len / 2 + 0.02, y: s * (wid / 2 - 0.3) - 0.15, width: 0.16, height: 0.3, rx: 0.05, fill: '#5a1f25' }, L.car));
  for (const s of [-1, 1]) {
    el('circle', { cx: len / 2 - 0.1, cy: s * meta.car.eyes, r: 0.15, fill: '#0b1215' }, L.car);
    el('circle', { cx: len / 2 - 0.1, cy: s * meta.car.eyes, r: 0.085, fill: css(C.white) }, L.car);
  }
  L.pulse = el('circle', { r: 0, fill: 'none', stroke: css(C.danger), 'stroke-width': 0.14 });
}

function sight(front, meta) {
  // each eye's view: a fan over 140 degrees and 40 m, less the shadow behind every vehicle
  const half = (meta.car.view * Math.PI) / 180;
  return [1, -1].map((s) => {
    const ex = front, ey = meta.car.y + s * meta.car.eyes;
    const fan = [[ex, ey]];
    for (let k = 0; k <= 32; k += 1) {
      const a = -half + (2 * half * k) / 32;
      fan.push([ex + 40 * Math.cos(a), ey + 40 * Math.sin(a)]);
    }
    const shadows = meta.vehicles.map(([, x0, x1, y0, y1]) => {
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const ang = corners.map(([x, y]) => Math.atan2(y - ey, x - ex));
      const lo = corners[ang.indexOf(Math.min(...ang))], hi = corners[ang.indexOf(Math.max(...ang))];
      const far = ([x, y]) => { const d = Math.hypot(x - ex, y - ey); return [ex + ((x - ex) * 80) / d, ey + ((y - ey) * 80) / d]; };
      const near = corners.reduce((a, c) => (Math.hypot(c[0] - ex, c[1] - ey) < Math.hypot(a[0] - ex, a[1] - ey) ? c : a));
      return [lo, near, hi, far(hi), far(lo)];
    });
    return { fan, shadows };
  });
}

function cellBox(meta, index) {
  const ny = meta.cells[1];
  const size = (meta.plane[1] - meta.plane[0]) / meta.cells[0];
  return { x: meta.plane[0] + Math.floor(index / ny) * size, y: meta.plane[2] + (index % ny) * size, size };
}

// -- the brain's canvases

const eyeCanvases = { left: document.getElementById('eye-left'), right: document.getElementById('eye-right') };
const mapCanvas = document.getElementById('map');
const imagineCanvas = document.getElementById('imagine');
const chips = document.getElementById('chips');
const KIND = [C.rest, C.child, C.van, C.car];

function drawEye(canvas, eye, found) {
  const ctx = canvas.getContext('2d');
  const n = eye.whatB.length, w = canvas.width / n, h = canvas.height;
  ctx.clearRect(0, 0, canvas.width, h);
  let sum = 0, count = 0;
  for (let i = 0; i < n; i += 1) {
    const kind = eye.whatB[i];
    if (kind === 0) {
      ctx.fillStyle = '#16282e';
    } else {
      const b = 0.35 + 0.65 * (eye.nearB[i] / 255);
      ctx.fillStyle = css(KIND[kind].map((v) => Math.round(v * b)));
    }
    if (kind === 1) { sum += i; count += 1; }
    ctx.fillRect(i * w, 0, w, h - 3);
  }
  ctx.fillStyle = '#0f1a1e';
  ctx.fillRect(0, h - 3, canvas.width, 3);
  if (found && count) { // where the eye places the child
    ctx.fillStyle = css(C.child);
    ctx.fillRect((sum / count) * w - 3, h - 2, w + 6, 2);
  }
}

function guides(ctx, meta, X, Y, scale) {
  ctx.lineWidth = 1;
  ctx.strokeStyle = css(C.dim, 0.3);
  for (const y of [0, meta.lane[1]]) { ctx.beginPath(); ctx.moveTo(0, Y(y)); ctx.lineTo(ctx.canvas.width, Y(y)); ctx.stroke(); }
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = css(C.dim, 0.2);
  ctx.beginPath(); ctx.moveTo(0, Y(meta.lane[0])); ctx.lineTo(ctx.canvas.width, Y(meta.lane[0])); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = css(C.dim, 0.08);
  ctx.strokeStyle = css(C.dim, 0.4);
  for (const [, x0, x1, y0, y1] of meta.vehicles) {
    ctx.fillRect(X(x0), Y(y1), (x1 - x0) * scale, (y1 - y0) * scale);
    ctx.strokeRect(X(x0) + 0.5, Y(y1) + 0.5, (x1 - x0) * scale - 1, (y1 - y0) * scale - 1);
  }
}

function carBox(ctx, m, meta, X, Y, scale) {
  ctx.fillStyle = css(C.signal, 0.22);
  ctx.strokeStyle = css(C.signal, 0.7);
  const x = X(m.front - meta.car.length), y = Y(meta.car.y + meta.car.width / 2);
  ctx.fillRect(x, y, meta.car.length * scale, meta.car.width * scale);
  ctx.strokeRect(x + 0.5, y + 0.5, meta.car.length * scale - 1, meta.car.width * scale - 1);
}

function cellsOn(ctx, meta, cells, levels, colour, X, Y, scale, glow, halo = 0) {
  ctx.save();
  if (halo) { // a soft light around the active neurons, so a few of them read on a large sheet
    ctx.globalCompositeOperation = 'lighter';
    cells.forEach((index, k) => {
      const b = cellBox(meta, index);
      const cx = X(b.x + b.size / 2), cy = Y(b.y + b.size / 2);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, halo);
      g.addColorStop(0, css(colour, 0.22 * (levels[k] / 255)));
      g.addColorStop(1, css(colour, 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - halo, cy - halo, 2 * halo, 2 * halo);
    });
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.shadowColor = css(colour, 0.9);
  ctx.shadowBlur = glow;
  cells.forEach((index, k) => {
    const b = cellBox(meta, index);
    ctx.fillStyle = css(colour, 0.3 + 0.7 * (levels[k] / 255));
    ctx.fillRect(X(b.x) + 1, Y(b.y + b.size) + 1, b.size * scale - 2, b.size * scale - 2);
  });
  ctx.restore();
}

function drawMap(m, meta) {
  const ctx = mapCanvas.getContext('2d');
  const [nx, ny] = meta.cells;
  const px = mapCanvas.width / nx;
  const scale = px / ((meta.plane[1] - meta.plane[0]) / nx);
  const X = (x) => (x - meta.plane[0]) * scale;
  const Y = (y) => (meta.plane[3] - y) * scale;
  ctx.fillStyle = css(C.rest);
  ctx.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
  ctx.fillStyle = 'rgba(73,221,228,.09)';
  for (let i = 0; i < nx; i += 1) for (let j = 0; j < ny; j += 1) ctx.fillRect(i * px + px / 2 - 1, j * px + px / 2 - 1, 2, 2);
  guides(ctx, meta, X, Y, scale);
  carBox(ctx, m, meta, X, Y, scale);
  cellsOn(ctx, meta, m.map.cells, m.map.levelB, m.seen ? C.signal : C.memory, X, Y, scale, 14, 34);
}

const WINDOW = { x0: 4, x1: 36, y0: -4.5, y1: 8.5 }; // the stretch of map the futures show

function drawImagine(m, meta, predicts) {
  const ctx = imagineCanvas.getContext('2d');
  const scale = imagineCanvas.width / (WINDOW.x1 - WINDOW.x0);
  const X = (x) => (x - WINDOW.x0) * scale;
  const Y = (y) => (WINDOW.y1 - y) * scale;
  ctx.fillStyle = css(C.rest);
  ctx.fillRect(0, 0, imagineCanvas.width, imagineCanvas.height);
  guides(ctx, meta, X, Y, scale);
  const [x0, x1, y0, y1] = m.corridor;
  const blocked = m.blocked.some(Boolean);
  ctx.fillStyle = blocked ? css(C.danger, 0.13) : css(C.signal, 0.05);
  ctx.strokeStyle = blocked ? css(C.danger, 0.9) : css(C.signal, 0.45);
  ctx.setLineDash([5, 4]);
  ctx.fillRect(X(x0), Y(y1), (x1 - x0) * scale, (y1 - y0) * scale);
  ctx.strokeRect(X(x0) + 0.5, Y(y1) + 0.5, (x1 - x0) * scale - 1, (y1 - y0) * scale - 1);
  ctx.setLineDash([]);
  carBox(ctx, m, meta, X, Y, scale);
  // the map as it is, then its futures
  cellsOn(ctx, meta, m.map.cells, m.map.levelB, m.seen ? C.signal : C.memory, X, Y, scale, 6);
  if (!predicts) return;
  m.futures.forEach((f, k) => {
    ctx.globalAlpha = 1 - k * 0.15;
    cellsOn(ctx, meta, f.cells, f.levelB, m.blocked[k] ? C.danger : C.imagine, X, Y, scale, 10);
  });
  ctx.globalAlpha = 1;
  const last = m.futures[m.futures.length - 1];
  if (last.place) {
    ctx.font = '600 20px ui-monospace, Menlo, monospace';
    ctx.fillStyle = m.blocked[m.futures.length - 1] ? css(C.danger) : css(C.imagine);
    ctx.fillText(`+${last.h} s`, X(last.place[0]) + 16, Y(last.place[1]) + 7);
  }
}

function drawChips(m, predicts) {
  if (chips.dataset.mode !== String(predicts)) {
    chips.dataset.mode = String(predicts);
    chips.textContent = '';
    const n = predicts ? m.futures.length : 1;
    for (let k = 0; k < n; k += 1) chips.appendChild(document.createElement('span'));
  }
  if (!predicts) {
    const b = m.blocked[0];
    const text = `off · the map as it is: ${b ? 'blocked' : 'clear'}`;
    if (chips.firstChild.textContent !== text) chips.firstChild.textContent = text;
    chips.firstChild.className = `wide ${b ? 'way' : ''}`.trim();
    return;
  }
  m.futures.forEach((f, k) => {
    const span = chips.children[k];
    const text = `+${f.h} s ${m.blocked[k] ? '✕' : '✓'}`;
    if (span.textContent !== text) span.textContent = text;
    span.className = m.blocked[k] ? 'way' : 'clear';
  });
}

// -- the timeline

const timeline = document.getElementById('timeline');
const TOTAL = 90;
function drawTimeline(run) {
  const dpr = window.devicePixelRatio || 1;
  const w = timeline.clientWidth, h = timeline.clientHeight;
  if (timeline.width !== Math.round(w * dpr) || timeline.height !== Math.round(h * dpr)) {
    timeline.width = Math.round(w * dpr); timeline.height = Math.round(h * dpr);
  }
  const ctx = timeline.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = run.moments.length;
  const X = (t) => (t / (TOTAL - 1)) * (w - 4) + 2;
  ctx.fillStyle = '#0f1a1e';
  ctx.fillRect(0, 0, w, h);
  run.moments.forEach((m, t) => {
    if (!m.seen) { ctx.fillStyle = css(C.memory, 0.14); ctx.fillRect(X(t) - w / TOTAL / 2, 3, w / TOTAL + 0.6, h - 6); }
  });
  ctx.strokeStyle = css(C.white, 0.6);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  run.moments.forEach((m, t) => { const y = h - 4 - (m.speed / 8.34) * (h - 8); if (t) ctx.lineTo(X(t), y); else ctx.moveTo(X(t), y); });
  ctx.stroke();
  if (run.brakes >= 0) { ctx.fillStyle = css(C.signal); ctx.fillRect(X(run.brakes) - 1, 2, 2.5, h - 4); }
  if (run.hit >= 0) { ctx.fillStyle = css(C.danger); ctx.fillRect(X(run.hit) - 1.5, 0, 3, h); }
  if (n < TOTAL) { ctx.fillStyle = 'rgba(11,18,21,.7)'; ctx.fillRect(X(n - 1) + 3, 0, w, h); }
  ctx.fillStyle = css(C.white);
  ctx.fillRect(X(Math.min(state.t, n - 1)) - 1, 0, 2, h);
}
timeline.addEventListener('click', (ev) => {
  const run = state.data[state.scene];
  if (!run) return;
  const r = timeline.getBoundingClientRect();
  state.t = Math.max(0, Math.min(run.moments.length - 1, ((ev.clientX - r.left) / r.width) * (TOTAL - 1)));
  state.ended = false;
  state.again = 0;
});

// -- one frame

const caption = document.getElementById('caption');
const kmh = document.getElementById('kmh');
const brakeBar = document.getElementById('brake');
const stateText = document.getElementById('state');
const eyeNote = document.getElementById('eye-note');
const mapNote = document.getElementById('map-note');
const imagineNote = document.getElementById('imagine-note');

const setText = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };
function say(text, kind = '') {
  if (caption.textContent !== text) caption.textContent = text;
  const cls = `caption ${kind}`.trim();
  if (caption.className !== cls) caption.className = cls;
}
const lerp = (a, b, f) => a + (b - a) * f;

function words(run, m, i) {
  // the caption, its tone and the car's state for one moment
  const predicts = run.predicts;
  const kmhNow = Math.round(m.speed * 3.6);
  const blocked = m.blocked.findIndex(Boolean);
  const crossed = m.child[1] > run.lane[1];
  const stopped = run.moments.slice(0, i + 1).some((o) => o.speed < 0.05);
  if (m.hit) return [`Too late: the car reaches the child at ${kmhNow} km/h.`, 'danger', `<b>reaches the child</b> at ${kmhNow} km/h`];
  if (blocked >= 0 && m.speed > 0.05) {
    const h = m.futures[blocked].h;
    if (!predicts) return ['Prediction off: the car sees the child only as it steps out.', 'danger', '<b>brakes</b>: the child stands in its way'];
    if (!m.seen) return [`The child is hidden. The brain imagines it in the car's way in ${h} s: brake.`, 'warn', `<b>brakes</b>: it imagines the child in its way in ${h} s`];
    return ['The child steps out where the brain expected it. The car is stopping.', 'warn', '<b>brakes</b>: the child is in its way'];
  }
  if (blocked >= 0) return ['The car waits while the child crosses.', 'calm', '<b>waits</b> for the child to cross'];
  if (crossed || (stopped && m.seen)) return ['The way is clear: the car drives on.', 'calm', '<b>drives on</b>: the way is clear'];
  const braked = run.moments.slice(0, i).some((o) => o.accel < 0);
  if (!m.seen && m.held && braked && predicts) {
    return ['The eyes find the lane empty. The map holds the child behind the van, and the car drives on.', 'calm', '<b>drives on</b>: the map holds the child behind the van'];
  }
  if (!m.seen && m.held) {
    if (!predicts) return ['Prediction off: the map holds the child where it vanished.', 'danger', '<b>drives</b>: nothing in its way on the map'];
    return ['The van hides the child. The brain\'s map carries it on.', '', '<b>drives</b>: nothing in its way in any future'];
  }
  if (m.seen) return ['The car\'s eyes see a child on the pavement.', '', '<b>drives</b>: nothing in its way'];
  return ['', '', '<b>drives</b>'];
}

function draw(now) {
  const run = state.data[state.scene];
  if (!run || !L.car) return;
  const meta = run;
  const ms = run.moments;
  const t = Math.max(0, Math.min(state.t, ms.length - 1));
  const i = Math.floor(t), j = Math.min(i + 1, ms.length - 1), f = t - i;
  const m = ms[i], n = ms[j];
  const front = lerp(m.front, n.front, f);
  const child = [lerp(m.child[0], n.child[0], f), lerp(m.child[1], n.child[1], f)];
  const predicts = run.predicts;

  // the eyes' light
  sight(front, meta).forEach((s, k) => {
    L.masks[k].fan.setAttribute('points', points(s.fan));
    s.shadows.forEach((p, q) => L.masks[k].shadows[q].setAttribute('points', points(p)));
  });
  L.grad.setAttribute('cx', sx(front)); L.grad.setAttribute('cy', sy(meta.car.y));

  // the car's way
  const blocked = m.blocked.some(Boolean);
  const [wx0, wx1, wy0, wy1] = m.corridor;
  const shift = front - m.front;
  L.way.setAttribute('x', sx(wx0 + shift)); L.way.setAttribute('y', sy(wy1));
  L.way.setAttribute('width', Math.max(0, wx1 - wx0)); L.way.setAttribute('height', wy1 - wy0);
  L.way.setAttribute('stroke', blocked ? css(C.danger, 0.9) : css(C.signal, 0.32));
  L.way.setAttribute('fill', blocked ? css(C.danger, 0.1) : css(C.signal, 0.03));

  // the map's child, on the street
  const colour = m.seen ? C.signal : C.memory;
  const cells = m.map.cells;
  while (L.pool.length < cells.length) L.pool.push(el('rect', { width: 0.46, height: 0.46, rx: 0.08 }, L.cells));
  L.pool.forEach((r, k) => {
    if (k >= cells.length) { r.setAttribute('opacity', 0); return; }
    const b = cellBox(meta, cells[k]);
    r.setAttribute('x', sx(b.x) + 0.02); r.setAttribute('y', sy(b.y + b.size) + 0.02);
    r.setAttribute('fill', css(colour));
    r.setAttribute('opacity', 0.25 + 0.75 * (m.map.levelB[k] / 255));
  });
  const peak = m.held && m.held.peak;
  L.ring.setAttribute('opacity', !m.seen && peak ? 0.9 : 0);
  if (peak) { L.ring.setAttribute('cx', sx(peak[0])); L.ring.setAttribute('cy', sy(peak[1])); }

  // the imagined futures, on the street
  const show = predicts && !m.hit && peak;
  const trail = show ? [peak] : [];
  m.futures.forEach((fu, k) => {
    const g = L.ghosts[k];
    const on = show && fu.place;
    g.g.setAttribute('opacity', on ? 0.95 - k * 0.14 : 0);
    if (!on) return;
    trail.push(fu.place);
    const c = m.blocked[k] ? C.danger : C.imagine;
    g.g.setAttribute('transform', `translate(${sx(fu.place[0])},${sy(fu.place[1])})`);
    g.body.setAttribute('fill', css(c, 0.28)); g.body.setAttribute('stroke', css(c));
    g.head.setAttribute('fill', css(c, 0.8));
  });
  L.path.setAttribute('points', trail.length > 1 ? points(trail) : '');
  L.path.setAttribute('stroke', css(blocked ? C.danger : C.imagine, 0.75));
  const last = m.futures[m.futures.length - 1];
  if (show && last.place) {
    L.ghostLabel.setAttribute('x', sx(last.place[0]) + 0.55); L.ghostLabel.setAttribute('y', sy(last.place[1]) + 0.2);
    L.ghostLabel.setAttribute('fill', css(m.blocked[m.futures.length - 1] ? C.danger : C.imagine));
    L.ghostLabel.textContent = `+${last.h} s`;
  } else {
    L.ghostLabel.textContent = '';
  }

  // the child
  const dx = n.child[0] - m.child[0], dy = n.child[1] - m.child[1];
  const moving = Math.hypot(dx, dy) > 1e-3;
  if (moving) L.childDeg = (-Math.atan2(dy, dx) * 180) / Math.PI;
  L.child.setAttribute('transform', `translate(${sx(child[0])},${sy(child[1])})`);
  L.childBody.setAttribute('transform', `scale(1.5) rotate(${L.childDeg ?? -90})`);
  const phase = moving ? Math.sin(t * 2.4) : 0;
  L.feet.forEach((foot, k) => { const s = k ? 1 : -1; foot.setAttribute('cx', 0.12 * phase * s); foot.setAttribute('cy', s * 0.11); });
  L.arms.forEach((arm, k) => { const s = k ? 1 : -1; arm.setAttribute('cx', -0.1 * phase * s); arm.setAttribute('cy', s * 0.25); });
  L.child.setAttribute('opacity', m.seen || m.hit ? 1 : 0.55);
  L.hiddenTag.setAttribute('opacity', !m.seen && !m.hit && m.child[1] < -0.3 ? 1 : 0);

  // the eyes' lines
  const report = m.report && !m.hit ? m.report : null;
  L.rays.forEach((ray, k) => {
    ray.setAttribute('opacity', report ? 1 : 0);
    if (!report) return;
    ray.setAttribute('x1', sx(front)); ray.setAttribute('y1', sy(meta.car.y + (k ? -1 : 1) * meta.car.eyes));
    ray.setAttribute('x2', sx(report[0])); ray.setAttribute('y2', sy(report[1]));
  });
  L.rayDot.setAttribute('opacity', report ? 1 : 0);
  if (report) { L.rayDot.setAttribute('cx', sx(report[0])); L.rayDot.setAttribute('cy', sy(report[1])); }

  // the car
  L.car.setAttribute('transform', `translate(${sx(front - meta.car.length / 2)},${sy(meta.car.y)})`);
  const braking = Math.max(0, -m.accel) / 8;
  L.lights.forEach((l) => l.setAttribute('fill', braking > 0 ? '#ff4b57' : '#5a1f25'));
  L.glowLights.forEach((g) => g.setAttribute('r', braking > 0 ? 0.28 + 0.3 * Math.min(1, braking * 2) : 0));
  L.pulse.setAttribute('cx', sx(child[0])); L.pulse.setAttribute('cy', sy(child[1]));
  L.pulse.setAttribute('r', m.hit ? 0.8 + 0.5 * Math.abs(Math.sin(now / 240)) : 0);
  box.classList.toggle('hit', Boolean(m.hit));

  // the brain
  drawEye(eyeCanvases.left, m.eyes.left, Boolean(m.report));
  drawEye(eyeCanvases.right, m.eyes.right, Boolean(m.report));
  const inEyes = m.eyes.left.whatB.includes(1) || m.eyes.right.whatB.includes(1);
  if (m.report) {
    const d = Math.hypot(m.report[0] - m.front, m.report[1] - meta.car.y);
    setText(eyeNote, `<span class="far">${d.toFixed(1)} m</span>the <b>child</b>, placed by the two eyes`);
  } else if (inEyes) {
    setText(eyeNote, 'the child is partly covered: the eyes give no place');
  } else {
    setText(eyeNote, 'the child is out of sight');
  }
  drawMap(m, meta);
  setText(mapNote, m.seen ? 'the child, from the eyes' : !m.held ? '' : predicts ? 'hidden: carried on as people move' : 'hidden: held where it vanished');
  drawImagine(m, meta, predicts);
  setText(imagineNote, predicts ? 'the map run forward' : 'prediction off');
  drawChips(m, predicts);

  kmh.textContent = Math.round(lerp(m.speed, n.speed, f) * 3.6);
  brakeBar.style.width = `${Math.round(Math.min(1, braking) * 100)}%`;
  const [text, kind, act] = words(run, m, i);
  say(text, kind);
  setText(stateText, act);
  drawTimeline(run);
}

// -- playing

function frame(now) {
  const run = state.data[state.scene];
  if (run) {
    if (state.playing) {
      const dt = Math.max(0, Math.min(0.1, (now - state.last) / 1000));
      state.t += dt * run.hz * state.speed;
      if (state.t >= run.moments.length - 1) {
        state.t = run.moments.length - 1;
        state.playing = false;
        state.ended = true;
        state.again = now + 3500; // the drive plays again after a pause
        playButton();
      }
    } else if (state.ended && state.again && now > state.again) {
      state.t = 0; state.ended = false; state.again = 0; state.playing = true;
      playButton();
    }
  }
  state.last = now;
  draw(now);
  requestAnimationFrame(frame);
}

const play = document.getElementById('play');
function playButton() { play.textContent = state.playing ? '❚❚' : '▶'; play.setAttribute('aria-label', state.playing ? 'Pause' : 'Play'); }
function toggle() {
  if (!state.playing && state.ended) { state.t = 0; state.ended = false; }
  state.again = 0;
  state.playing = !state.playing;
  playButton();
}
play.addEventListener('click', toggle);
document.addEventListener('keydown', (ev) => { if (ev.code === 'Space' && ev.target === document.body) { ev.preventDefault(); toggle(); } });
document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => {
  state.speed = Number(b.dataset.speed);
  document.querySelectorAll('[data-speed]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
}));

async function choose(scene) {
  state.scene = scene;
  document.querySelectorAll('[data-scene]').forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.scene === scene)));
  const run = await load(scene);
  if (state.scene !== scene) return;
  buildStreet(run);
  state.t = 0; state.ended = false; state.again = 0; state.playing = true;
  playButton();
}
document.querySelectorAll('[data-scene]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.scene)));

state.choose = choose;
choose('crosses').then(() => { state.last = performance.now(); requestAnimationFrame(frame); });
SCENES.slice(1).forEach((s) => load(s));
