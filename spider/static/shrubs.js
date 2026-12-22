// The shrubs' dress: bushes, ferns and tufts of grass. Where they stand is the world's (body.py's
// SHRUBS): the server sends each one's kind, place, size and turn, and the page draws those and no
// others. A bush is solid but for its outer leaves; of a fern or a tuft only the stock is, fronds and
// blades give way.

import * as THREE from 'three';

function random(seed) {                                // mulberry32: the same shrub from the same seed
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cellSeed = (i, j) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x5bd1e995) >>> 0;

// Parts put into one geometry, each vertex in its part's colour (a little lighter or darker by face).
function merge(parts, rnd) {
  const pos = [], normal = [], col = [], c = new THREE.Color();
  for (const { geometry, colour, vary = 0.1 } of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.computeVertexNormals();                          // flat: every face has its own normal
    const p = g.attributes.position, n = g.attributes.normal;
    for (let v = 0; v < p.count; v++) {
      if (v % 3 === 0) c.set(colour).multiplyScalar(1 + vary * (2 * rnd() - 1));
      pos.push(p.getX(v), p.getY(v), p.getZ(v));
      normal.push(n.getX(v), n.getY(v), n.getZ(v));
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
// Every corner of a shape moved a little, the same way wherever faces share it.
function ruffled(geometry, amount, seed) {
  const p = geometry.attributes.position;
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
    const rnd = random(cellSeed(Math.round(x * 1e3) + seed, Math.round(y * 1e3) * 31 + Math.round(z * 1e3)));
    p.setXYZ(v, x + amount * (2 * rnd() - 1), y + amount * (2 * rnd() - 1), z + amount * (2 * rnd() - 1));
  }
  return geometry;
}
const at = (x, y, z) => new THREE.Vector3(x, y, z);

// A round bush: clumps of leaves low on the ground, with blossoms or berries when ``dots`` names their colour.
function bush(seed, leaves, dots) {
  const rnd = random(seed), parts = [];
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4 + rnd(), out = i ? 0.11 + 0.1 * rnd() : 0, size = (i ? 0.12 : 0.17) * (0.85 + 0.3 * rnd());
    const centre = at(out * Math.cos(turn), out * Math.sin(turn), i ? 0.09 + 0.1 * rnd() : 0.2);
    parts.push({ geometry: ruffled(new THREE.IcosahedronGeometry(size * 0.8, 1), size * 0.12, seed + i).translate(centre.x, centre.y, centre.z), colour: new THREE.Color(leaves[i % leaves.length]).multiplyScalar(0.6), vary: 0.2 });   // the shade inside
    const corners = [];
    for (let k = 0; k < 130; k++) {                     // leaves standing off the clump, each a folded diamond
      const a = rnd() * 2 * Math.PI, up = -0.35 + 1.35 * rnd(), flat = Math.sqrt(Math.max(0, 1 - up * up));
      const n = at(flat * Math.cos(a), flat * Math.sin(a), up), long = 0.04 + 0.025 * rnd();
      const tip = at(rnd() - 0.5, rnd() - 0.5, rnd() - 0.2).addScaledVector(n, 0.55).normalize(), side = new THREE.Vector3().crossVectors(tip, n).normalize();
      const root = centre.clone().addScaledVector(n, size * (0.8 + 0.2 * rnd())), end = root.clone().addScaledVector(tip, long), mid = root.clone().lerp(end, 0.45);
      const l = mid.clone().addScaledVector(side, long * 0.3).addScaledVector(n, 0.006), r = mid.clone().addScaledVector(side, -long * 0.3).addScaledVector(n, 0.006);
      corners.push(root, l, end, root, end, r);
    }
    parts.push({ geometry: sheet(corners), colour: new THREE.Color(leaves[(i + 1) % leaves.length]).multiplyScalar(1.5), vary: 0.3 });
    for (let k = 0; dots && k < 5; k++) {
      const a = rnd() * 2 * Math.PI, up = 0.2 + 0.75 * rnd(), flat = Math.sqrt(1 - up * up);
      parts.push({ geometry: new THREE.OctahedronGeometry(0.012, 0).translate(centre.x + (size + 0.02) * flat * Math.cos(a), centre.y + (size + 0.02) * flat * Math.sin(a), centre.z + (size + 0.02) * up), colour: dots });
    }
  }
  return { geometry: merge(parts, rnd) };
}
// Triangles from corner points, for leaves and blades.
function sheet(corners) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(v => [v.x, v.y, v.z]), 3));
  return g;
}
// A fern: fronds arching out from the top of a short stock, each a rib with leaflets that shorten toward its tip.
function fern(seed) {
  const rnd = random(seed), parts = [], fronds = 13, steps = 17;
  // the stock the fronds grow from, the part that is solid (body.py's SHRUB_SOLID), its foot under the ground for a slope
  const stock = new THREE.CylinderGeometry(0.02, 0.032, 0.3, 8, 4).rotateX(Math.PI / 2).translate(0, 0, 0.07);
  parts.push({ geometry: ruffled(stock, 0.004, seed), colour: 0x3a6a2a, vary: 0.2 });
  for (let f = 0; f < fronds; f++) {
    const turn = f * 2 * Math.PI / fronds + 0.4 * rnd(), reach = 0.48 + 0.16 * rnd(), rise = 0.4 + 0.16 * rnd();
    const out = at(Math.cos(turn), Math.sin(turn), 0), side = at(-Math.sin(turn), Math.cos(turn), 0);
    const rib = t => at(0, 0, rise * Math.sin(Math.PI * Math.min(1, 0.12 + 0.75 * t)) - 0.02).addScaledVector(out, reach * t);
    const corners = [];
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.6) / steps, a = rib(t - 0.4 / steps), b = rib(t + 0.4 / steps), long = 0.13 * Math.sin(Math.PI * (0.2 + 0.78 * t));
      for (const s of [-1, 1]) corners.push(a, b, rib(t + 0.7 / steps).addScaledVector(side, s * long).add(at(0, 0, -0.25 * long)));
      const w = 0.006 * (1 - 0.7 * t);                 // the rib itself, a thin strip
      corners.push(rib(i / steps).addScaledVector(side, -w), rib(i / steps).addScaledVector(side, w), rib((i + 1) / steps));
    }
    parts.push({ geometry: sheet(corners), colour: f % 2 ? 0x4f8a35 : 0x427a30, vary: 0.15 });
  }
  return { geometry: merge(parts, rnd) };
}
// A tuft of long grass: bent blades, each narrowing to its tip.
function tuft(seed, colours) {
  const rnd = random(seed), parts = [];
  for (let i = 0; i < 46; i++) {
    const turn = rnd() * 2 * Math.PI, lean = 0.04 + 0.2 * rnd(), tall = 0.16 + 0.2 * rnd(), w = 0.005 + 0.004 * rnd();
    const out = at(Math.cos(turn), Math.sin(turn), 0), side = at(-Math.sin(turn), Math.cos(turn), 0), root = 0.05 * Math.sqrt(rnd());
    const mid = t => at(0, 0, tall * Math.sin(1.45 * t) - 0.01).addScaledVector(out, root + lean * t * t), corners = [];
    for (const [t0, t1] of [[0, 0.4], [0.4, 0.75]]) {
      const l0 = mid(t0).addScaledVector(side, -w * (1 - t0)), r0 = mid(t0).addScaledVector(side, w * (1 - t0));
      const l1 = mid(t1).addScaledVector(side, -w * (1 - t1)), r1 = mid(t1).addScaledVector(side, w * (1 - t1));
      corners.push(l0, r0, r1, l0, r1, l1);
    }
    corners.push(mid(0.75).addScaledVector(side, -w * 0.25), mid(0.75).addScaledVector(side, w * 0.25), mid(1));
    parts.push({ geometry: sheet(corners), colour: colours[i % colours.length], vary: 0.1 });
  }
  return { geometry: merge(parts, rnd) };
}

export class Shrubs {
  constructor() {
    this.group = new THREE.Group();
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    this.kinds = null;                                 // grown on first use, in the order of body.py's SHRUB_KINDS
    this.drawn = '[]';
  }

  // The pose's shrubs, each [kind, x, y, z, size, turn], those within ``reach`` of the drawing's origin.
  draw(shrubs, reach) {
    const key = JSON.stringify(shrubs);
    if (key === this.drawn) return;
    this.drawn = key;
    this.group.clear();                                // the geometries are the kinds', shared and kept
    if (!shrubs.length) return;
    if (!this.kinds) {
      const green = [0x47702f, 0x3b6128, 0x558038], dusky = [0x4d6648, 0x41593f], blade = [0x6f9440, 0x5c8236, 0x8a9a4e];
      this.kinds = [bush(11, green), bush(12, green, 0xe9e3d2), bush(13, dusky, 0xb565c9), bush(14, green, 0xc23b2e),
                    fern(21), fern(22), fern(23), tuft(31, blade), tuft(32, blade), tuft(33, blade)];
    }
    for (const [k, x, y, z, size, turn] of shrubs) {
      if (Math.hypot(x, y) > reach) continue;
      const kind = this.kinds[k], shrub = new THREE.Mesh(kind.geometry, this.solid);
      shrub.position.set(x, y, z);
      shrub.rotation.z = turn;
      shrub.scale.setScalar(size);
      shrub.castShadow = true;
      this.group.add(shrub);
    }
  }
}
