// The beetle's dress and its moving on the spot, beside the grasshopper's (grasshopper.js) and drawn the same way:
// where it sits is the world's (body.py's PREY_KINDS["beetle"]), the pose sends its place, ground height and heading,
// and where on its small circle it walks by the world's clock. The rest is the page's: it plods on six legs in two
// tripods, its antennae feel ahead, now and then it stops and lifts its wing cases a little. Caught, it kicks and is
// eaten away. None of this is physics: the body neither feels nor sees it. Chosen, not measured; about 14 cm long and
// 10 cm wide, twice a big ground beetle, to be seen.

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
function lay(rod, from, to) {                         // a unit rod laid from one point to another
  const span = to.clone().sub(from), length = span.length();
  rod.position.copy(from);
  rod.quaternion.setFromUnitVectors(UP, span.divideScalar(length || 1));
  rod.scale.set(1, length, 1);
}

const RIDE = 0.016;                                   // m: the body's underside above the ground at rest
const SIZE = 2;                                       // drawn twice its own measures, as the grasshopper
const CIRCLE = 0.15;                                  // m: the radius of its circle (body.py's beetle)
const STRIDE = 0.012;                                 // m it walks a step

function random(seed) {                               // mulberry32: the same moves on every load
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function knee(hip, foot, a, b, pole) {
  const axis = foot.clone().sub(hip);
  const d = Math.min(Math.max(axis.length(), Math.abs(a - b) + 1e-4), a + b - 1e-4);
  axis.normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(a * a - x * x, 0));
  const side = pole.clone().sub(axis.clone().multiplyScalar(pole.dot(axis))).normalize();
  return hip.clone().add(axis.multiplyScalar(x)).add(side.multiplyScalar(h));
}

// the legs in its own frame (x forward, y left, z up, the origin on the ground under its middle): splayed wide
const LEGS = [
  { hip: [0.012, 0.008, RIDE + 0.004], foot: [0.03, 0.03, 0], a: 0.017, b: 0.02 },
  { hip: [-0.002, 0.01, RIDE + 0.004], foot: [-0.004, 0.036, 0], a: 0.018, b: 0.021 },
  { hip: [-0.014, 0.009, RIDE + 0.004], foot: [-0.036, 0.03, 0], a: 0.019, b: 0.023 },
];

export class Beetle {
  constructor(seed = 0x9e3779b9) {
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    const stuff = (hex, roughness = 0.35, metalness = 0.25) => new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
    this.shell = stuff(0x3a2a1c);                     // dark brown, glossy
    this.sheen = stuff(0x6b4a2a);                     // the wing cases' lighter ridges
    this.dark = stuff(0x1c140e, 0.5, 0.1);            // the head, the pronotum's rim, the legs
    const ellipsoid = (material, [x, y, z], [sx, sy, sz], parent = this.body) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), material);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    this.cases = [1, -1].map(s => {                   // the wing cases: two halves of a broad dome
      const pivot = new THREE.Group();
      pivot.position.set(0.012, s * 0.0005, RIDE + 0.006);
      this.body.add(pivot);
      ellipsoid(this.shell, [-0.024, s * 0.0115, 0], [0.026, 0.0118, 0.012], pivot);
      ellipsoid(this.sheen, [-0.024, s * 0.006, 0.0105], [0.022, 0.0016, 0.0012], pivot);   // a ridge
      return { pivot, s };
    });
    ellipsoid(this.dark, [-0.004, 0, RIDE + 0.004], [0.028, 0.019, 0.006]);                // the underside
    ellipsoid(this.shell, [0.019, 0, RIDE + 0.007], [0.011, 0.016, 0.009]);                // the pronotum
    this.head = ellipsoid(this.dark, [0.032, 0, RIDE + 0.004], [0.008, 0.0105, 0.007]);
    for (const s of [1, -1]) {                         // the mandibles
      const m = ellipsoid(this.dark, [0.041, s * 0.004, RIDE + 0.001], [0.006, 0.0018, 0.0016]);
      m.rotation.z = -s * 0.5;
    }
    this.legs = [];
    for (const side of [1, -1])
      for (const leg of LEGS)
        this.legs.push({ ...leg, side, thigh: this.rod(0.0022, 0.0018), shin: this.rod(0.0017, 0.0011),
          hipV: new THREE.Vector3(leg.hip[0], side * leg.hip[1], leg.hip[2]),
          footV: new THREE.Vector3(leg.foot[0], side * leg.foot[1], leg.foot[2]),
          poleV: new THREE.Vector3(0, side, 1.4) });
    this.antennae = [1, -1].map(side => ({ side, base: this.rod(0.0009, 0.0011), tip: this.rod(0.0011, 0.0016) }));
    this.rnd = random(seed);
    this.round = null;
    this.walked = 0;
    this.act = null;
    this.next = 2 + 5 * this.rnd();
    this.group.scale.setScalar(SIZE);
    this.group.visible = false;
  }

  rod(r0, r1) {
    const g = new THREE.CylinderGeometry(r1, r0, 1, 8, 1);
    g.translate(0, 0.5, 0);
    const m = new THREE.Mesh(g, this.dark);
    m.castShadow = true;
    this.body.add(m);
    return m;
  }

  place(prey, reach) {
    this.group.visible = !!prey && Math.hypot(prey[0], prey[1]) < reach;
    if (!this.group.visible) return;
    this.group.position.set(prey[0], prey[1], prey[2]);
    const round = prey[4] ?? 0;
    if (this.round !== null) this.walked += Math.max(0, round - this.round) * CIRCLE / SIZE;
    this.round = round;
    this.caught = !!prey[5];
    this.group.scale.setScalar(SIZE * (0.35 + 0.65 * (prey[6] ?? 1)));   // smaller as it is eaten
  }

  update(seconds) {
    if (!this.group.visible) return;
    const t = seconds;
    if (this.caught) this.act = null;
    if (!this.act && !this.caught && t >= this.next) this.act = { start: t, length: 1.4 };   // it stops and lifts its cases
    let lifted = 0;
    if (this.act) {
      const u = Math.min((t - this.act.start) / this.act.length, 1);
      lifted = Math.sin(Math.PI * u);
      if (u >= 1) { this.act = null; this.next = t + 3 + 6 * this.rnd(); }
    }
    const round = this.round ?? 0;
    this.body.position.set(CIRCLE / SIZE * Math.cos(round), CIRCLE / SIZE * Math.sin(round), 0.0006 * Math.sin(2 * Math.PI * this.walked / STRIDE));
    this.body.rotation.z = round + Math.PI / 2;
    for (const { pivot, s } of this.cases) { pivot.rotation.y = -0.35 * lifted; pivot.rotation.x = s * 0.25 * lifted; }
    const phase = 2 * Math.PI * this.walked / (2 * STRIDE);
    this.legs.forEach((leg, n) => {
      const foot = leg.footV.clone();
      const pair = (n % 3 === 1) === (leg.side > 0) ? 0 : Math.PI;
      foot.x -= STRIDE / 2 * Math.cos(phase + pair);
      foot.z = 0.005 * Math.max(0, Math.sin(phase + pair));
      if (this.caught) {                               // kicking on its back legs' ends
        const kick = Math.sin(2 * Math.PI * 7 * t + 1.9 * n);
        foot.z = 0.008 * (1 + kick);
        foot.y += leg.side * 0.004 * kick;
      }
      const k = knee(leg.hipV, foot, leg.a, leg.b, leg.poleV);
      lay(leg.thigh, leg.hipV, k);
      lay(leg.shin, k, foot);
    });
    for (const { side, base, tip } of this.antennae) {   // forward and out, feeling ahead, clubbed at the tips
      const sway = 0.3 * Math.sin(2.1 * t + side) + (this.caught ? 0.4 * Math.sin(11 * t + side) : 0);
      const from = new THREE.Vector3(0.038, side * 0.006, RIDE + 0.006);
      const mid = from.clone().add(new THREE.Vector3(0.012, side * (0.012 + 0.006 * sway), 0.004));
      const end = mid.clone().add(new THREE.Vector3(0.012, side * 0.004, 0.002 + 0.004 * sway));
      lay(base, from, mid);
      lay(tip, mid, end);
    }
  }
}
