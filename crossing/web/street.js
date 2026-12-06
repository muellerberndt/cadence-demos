// The street from above, drawn in SVG: the town, the parked vehicles, the car and its two eyes'
// light, the child, the brain's map of the child under it and what the brain imagines. The live
// page and the video draw the street with it.
//
//   const street = makeStreet(svg, meta);  // meta: the street (drive.meta() of tools/drive.py)
//   street.draw(t, moments, { predicts, now });
//
// `moments` are the drive's records (Drive.step of tools/drive.py), each passed once through
// decodeMoment; `t` is a moment and its fraction, between two records.
import { brainColor } from './cadence-palette.js';

const NS = 'http://www.w3.org/2000/svg';
export const sx = (x) => x + 40; // street metres to drawing units: x along, y across (up on the page)
export const sy = (y) => 30 - y;
const C = {
  signal: brainColor('signal'), memory: brainColor('memory'), imagine: brainColor('trace'),
  white: brainColor('white'), child: [255, 154, 77], danger: [255, 90, 100],
};
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const lerp = (a, b, f) => a + (b - a) * f;
export const BLOCKED = 0.1; // the share of an imagined child in the car's way that brakes the car (drive.CONTACT_SHARE)

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** A moment's record, ready to draw: the eyes' strips, the map's and the futures' levels as bytes,
 *  and which futures have the child in the car's way. */
export function decodeMoment(m) {
  for (const side of ['left', 'right']) {
    m.eyes[side].whatB = bytes(m.eyes[side].what);
    m.eyes[side].nearB = bytes(m.eyes[side].near);
  }
  m.map.levelB = bytes(m.map.level);
  for (const f of m.futures) f.levelB = bytes(f.level);
  m.blocked = m.shares.map((s) => s >= BLOCKED);
  return m;
}

export function cellBox(meta, index) {
  const ny = meta.cells[1];
  const size = (meta.plane[1] - meta.plane[0]) / meta.cells[0];
  return { x: meta.plane[0] + Math.floor(index / ny) * size, y: meta.plane[2] + (index % ny) * size, size };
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

export function makeStreet(svg, meta) {
  const el = (name, attrs = {}, parent = svg) => {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.appendChild(node);
    return node;
  };
  const rect = (x0, x1, y0, y1, attrs, parent) =>
    el('rect', { x: sx(x0), y: sy(y1), width: x1 - x0, height: y1 - y0, ...attrs }, parent);
  const points = (pts) => pts.map(([x, y]) => `${sx(x).toFixed(3)},${sy(y).toFixed(3)}`).join(' ');
  const L = {}; // the street's moving parts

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

  // -- the still street
  svg.textContent = '';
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

  // -- one frame: the moment t of the drive, between two records
  function draw(t, ms, { predicts = true, now = 0 } = {}) {
    if (!ms.length) return;
    t = Math.max(0, Math.min(t, ms.length - 1));
    const i = Math.floor(t), j = Math.min(i + 1, ms.length - 1), f = t - i;
    const m = ms[i], n = ms[j];
    const front = lerp(m.front, n.front, f);
    const child = [lerp(m.child[0], n.child[0], f), lerp(m.child[1], n.child[1], f)];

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
    return { front, child };
  }

  /** Show the street around (cx, cy) metres, w metres wide, at the svg's aspect. */
  function view(cx, cy, w) {
    const box = svg.getBoundingClientRect();
    const h = (w * (box.height || 1)) / (box.width || 1);
    svg.setAttribute('viewBox', `${sx(cx - w / 2).toFixed(3)} ${sy(cy + h / 2).toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}`);
  }
  return { draw, view };
}
