// The grasshopper's dress and its moving on the spot. Where it sits is the world's (body.py's PREY): the server
// sends its place, ground height and heading in the pose, and the page draws it there and nowhere else. What it does
// it walks round a small circle about its place by the world's clock, and the pose says where on it it is (the
// server's, for the spider's head eats it there). The rest is the page's: it breathes, sways its antennae, and now and
// then sings (its hind legs rubbed on its wings) or hops straight up as it goes. None of this is physics: the body neither feels nor sees
// it, and the reward does not know it. Chosen, not measured; about 40 cm long, twice a grasshopper beside a tarantula, to be seen.

import * as THREE from 'three';
import { Beetle } from '/static/beetle.js';

const UP = new THREE.Vector3(0, 1, 0);
const RIDE = 0.026;                                   // m: the thorax's height above the ground at rest
const SIZE = 2;                                       // the whole drawn twice its own measures (owner's choice, 2026-12-20): about 40 cm long
const CIRCLE = 0.3;                                   // m: the radius of the circle it walks round its place (body.py's PREY_CIRCLE)
const STRIDE = 0.03;                                  // m it walks a step

function random(seed) {                               // mulberry32: the same moves on every load
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// The knee of a leg of two segments of lengths a and b from hip to foot, bent toward pole.
function knee(hip, foot, a, b, pole) {
  const axis = foot.clone().sub(hip);
  const d = Math.min(Math.max(axis.length(), Math.abs(a - b) + 1e-4), a + b - 1e-4);
  axis.normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(a * a - x * x, 0));
  const side = pole.clone().sub(axis.clone().multiplyScalar(pole.dot(axis))).normalize();
  return hip.clone().add(axis.multiplyScalar(x)).add(side.multiplyScalar(h));
}

// The legs, in the body's frame (x forward, y left, z up, the origin on the ground under the thorax): hip, foot at
// rest, the segments' lengths and the way the knee bends. The hind legs are long and thick, the knee high and back.
const LEGS = [
  { hip: [0.040, 0.010, RIDE - 0.004], foot: [0.075, 0.045, 0], a: 0.034, b: 0.036, pole: [0.3, 1, 1.2], thick: [0.0035, 0.0025] },
  { hip: [0.018, 0.012, RIDE - 0.006], foot: [0.012, 0.062, 0], a: 0.036, b: 0.038, pole: [0, 1, 1.2], thick: [0.0035, 0.0025] },
  { hip: [-0.002, 0.014, RIDE - 0.004], foot: [-0.025, 0.046, 0], a: 0.082, b: 0.078, pole: [-1, 0.15, 1.6], thick: [0.0095, 0.0032] },
];

export class Grasshopper {
  constructor(seed = 0x9e3779b9) {
    this.group = new THREE.Group();                   // at the world's place, turned to its heading
    this.body = new THREE.Group();                    // the moving part: hops and turns on the spot
    this.group.add(this.body);
    const stuff = hex => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6 });
    this.green = stuff(0x86873a);                     // olive, half green and half brown: seen on the meadow
    this.dark = stuff(0x5c4524);                      // brown: the rings, the saddle, the antennae
    this.wing = stuff(0x9b7a48);                      // tan
    this.eye = stuff(0x2e2014);
    this.leg = stuff(0x8f8a40);
    const ellipsoid = (material, [x, y, z], [sx, sy, sz], pitch = 0) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), material);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = pitch;
      m.castShadow = true;
      this.body.add(m);
      return m;
    };
    this.abdomen = ellipsoid(this.green, [-0.052, 0, RIDE + 0.001], [0.062, 0.017, 0.018], -0.08);
    for (let k = 1; k < 6; k++)                        // the abdomen's rings
      ellipsoid(this.dark, [-0.018 - k * 0.013, 0, RIDE + 0.001 + 0.001 * k], [0.0022, 0.0172 - k * 0.0011, 0.0182 - k * 0.0011]);
    ellipsoid(this.green, [0.022, 0, RIDE + 0.004], [0.03, 0.019, 0.022]);                 // the thorax
    ellipsoid(this.dark, [0.024, 0, RIDE + 0.016], [0.027, 0.017, 0.008]);                 // the pronotum's saddle on it
    this.head = new THREE.Group();
    this.head.position.set(0.05, 0, RIDE + 0.006);
    this.body.add(this.head);
    const part = (material, geometry, at, scale, parent = this.head) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(...at);
      m.scale.set(...scale);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const ball = new THREE.SphereGeometry(1, 16, 12);
    part(this.green, ball, [0.008, 0, 0], [0.016, 0.0145, 0.02]);                       // the head, tall and blunt
    for (const s of [1, -1]) part(this.eye, ball, [0.012, s * 0.011, 0.008], [0.0065, 0.004, 0.0085]);
    part(this.dark, ball, [0.016, 0, -0.016], [0.006, 0.008, 0.005]);                    // the mouth
    // the wings, folded along the back, longer than the abdomen
    for (const s of [1, -1]) {
      const w = ellipsoid(this.wing, [-0.04, s * 0.008, RIDE + 0.017], [0.074, 0.0085, 0.0025], 0.12);
      w.rotation.x = s * 0.5;
    }
    // the legs and antennae: unit rods laid between points each frame
    this.rods = [];
    this.legs = [];
    for (const side of [1, -1])
      for (const leg of LEGS) {
        const thigh = this.rod(this.leg, leg.thick[0], leg.thick[0] * 0.55), shin = this.rod(this.leg, leg.thick[1] * 0.8, leg.thick[1]);
        this.legs.push({ ...leg, side, thigh, shin,
          hipV: new THREE.Vector3(leg.hip[0], side * leg.hip[1], leg.hip[2]),
          footV: new THREE.Vector3(leg.foot[0], side * leg.foot[1], leg.foot[2]),
          poleV: new THREE.Vector3(leg.pole[0], side * leg.pole[1], leg.pole[2]) });
      }
    this.antennae = [1, -1].map(side => ({ side, base: this.rod(this.dark, 0.0012, 0.0016), tip: this.rod(this.dark, 0.0007, 0.0012) }));
    this.rnd = random(seed);
    this.round = null;                                 // where on its circle it is, radians round its place: the pose's
    this.walked = 0;                                   // its own measures walked: the steps' phase
    this.act = null;                                   // what it does now: null, or { kind, start, length, ... }
    this.next = 1 + 4 * this.rnd();                    // seconds of the page's clock at which it does something
    this.group.scale.setScalar(SIZE);
    this.group.visible = false;
  }

  rod(material, r0, r1) {                             // a rod from r0 at its start to r1 at its end, laid by lay()
    const g = new THREE.CylinderGeometry(r1, r0, 1, 8, 1);
    g.translate(0, 0.5, 0);
    const m = new THREE.Mesh(g, material);
    m.castShadow = true;
    this.body.add(m);
    return m;
  }

  static lay(rod, from, to) {
    const span = to.clone().sub(from), length = span.length();
    rod.position.copy(from);
    rod.quaternion.setFromUnitVectors(UP, span.divideScalar(length || 1));
    rod.scale.set(1, length, 1);
  }

  // where the world puts it: [x, y, ground z, heading] in the body's frame of place, or nothing
  place(prey, reach) {
    this.group.visible = !!prey && Math.hypot(prey[0], prey[1]) < reach;
    if (!this.group.visible) return;
    this.group.position.set(prey[0], prey[1], prey[2]);
    const round = prey[4] ?? 0;
    if (this.round !== null) this.walked += Math.max(0, round - this.round) * CIRCLE / SIZE;
    this.round = round;
    this.caught = !!prey[5];                           // caught: held where it was, struggling, eaten away
    this.group.scale.setScalar(SIZE * (0.35 + 0.65 * (prey[6] ?? 1)));   // smaller as it is eaten
  }

  update(seconds) {
    if (!this.group.visible) return;
    const t = seconds;
    if (this.caught) this.act = null;                 // caught: no song, no hop
    if (!this.act && !this.caught && t >= this.next) {   // now and then it sings or hops
      const kind = this.rnd() < 0.3 ? 'sing' : 'hop';   // mostly a hop
      this.act = { kind, start: t, length: kind === 'sing' ? 1.6 : 0.6 };
    }
    let lift = 0, sing = 0, crouch = 0;
    if (this.act) {
      const a = this.act, u = Math.min((t - a.start) / a.length, 1);
      if (a.kind === 'sing') {
        sing = Math.sin(2 * Math.PI * 9 * (t - a.start)) * Math.sin(Math.PI * u);
      } else {                                         // the hop: crouch, spring straight up, land where it was
        if (u < 0.2) crouch = Math.sin(Math.PI * u / 0.4);
        else lift = 0.13 * Math.sin(Math.PI * (u - 0.2) / 0.8);   // its own measures: about 26 cm up as drawn
      }
      if (u >= 1) { this.act = null; this.next = t + 1.5 + 3.5 * this.rnd(); }
    }
    const ride = -0.008 * crouch;
    this.body.position.set(CIRCLE / SIZE * Math.cos(this.round ?? 0), CIRCLE / SIZE * Math.sin(this.round ?? 0), lift + ride);
    this.body.rotation.z = (this.round ?? 0) + Math.PI / 2;   // along the circle
    this.body.rotation.y = lift > 0 ? -2.5 * lift : 0.12 * crouch;   // nose up in the air, down in the crouch
    // breathing: the abdomen swells and settles
    const breath = 1 + 0.05 * Math.sin(2 * Math.PI * 0.9 * t);
    this.abdomen.scale.set(0.062, 0.017 * breath, 0.018 * breath);
    this.head.rotation.z = 0.12 * Math.sin(0.7 * t) * (this.act ? 0.3 : 1);
    // the legs: feet on the ground but in the air, knees found between hip and foot; walking, in two tripods (the
    // front and hind leg of one side with the middle of the other), each swung forward while the other pushes
    const down = -(lift + ride);                       // the ground in the body's frame
    const phase = 2 * Math.PI * this.walked / (2 * STRIDE);
    this.legs.forEach((leg, n) => {
      const foot = leg.footV.clone();
      const hind = leg.a > 0.06;
      foot.z = down;
      if (!hind || !this.act) {                       // walking: the hind legs leave the steps while it sings or hops
        const pair = (n % 3 === 1) === (leg.side > 0) ? 0 : Math.PI, swing = Math.sin(phase + pair);
        foot.x -= (hind ? 0.5 : 1) * STRIDE / 2 * Math.cos(phase + pair);   // forward while lifted, back while it pushes
        foot.z = down + (hind ? 0.005 : 0.01) * Math.max(0, swing);
      }
      if (lift > 0.004) {                              // in the air: the hind legs stretch out behind, the others hang
        if (hind) foot.copy(leg.hipV).add(new THREE.Vector3(-0.85, 0.2 * leg.side, -0.5).normalize().multiplyScalar((leg.a + leg.b) * 0.97));
        else foot.z = Math.max(down, -0.012);
      }
      if (hind && sing) foot.z = down + 0.012 * (1 + sing);          // the song: the hind legs rubbed up and down on the wings
      if (this.caught) {                               // struggling: every leg kicks, the hind ones hardest
        const kick = Math.sin(2 * Math.PI * 6 * t + 1.7 * n);
        foot.z = down + (hind ? 0.02 : 0.01) * (1 + kick);
        foot.x += (hind ? -0.015 : 0.006) * kick;
      }
      const k = knee(leg.hipV, foot, leg.a, leg.b, leg.poleV);
      Grasshopper.lay(leg.thigh, leg.hipV, k);
      Grasshopper.lay(leg.shin, k, foot);
    });
    // the antennae: up and forward from the head, swaying
    const head = this.head.position;
    for (const { side, base, tip } of this.antennae) {
      const sway = 0.25 * Math.sin(1.7 * t + side) + 0.12 * Math.sin(4.3 * t + 2 * side);
      const from = new THREE.Vector3(head.x + 0.016, side * 0.006, head.z + 0.014);
      const bend = new THREE.Vector3(0.9, side * (0.45 + sway), 0.55 + 0.2 * Math.sin(1.1 * t + side)).normalize();
      const mid = from.clone().add(bend.clone().multiplyScalar(0.035));
      const end = mid.clone().add(new THREE.Vector3(bend.x, bend.y + side * 0.2, bend.z - 0.25).normalize().multiplyScalar(0.03));
      Grasshopper.lay(base, from, mid);
      Grasshopper.lay(tip, mid, end);
    }
  }
}

// All the grasshoppers the pose names, one dress each, kept while it stays where it was.
export class Grasshoppers {
  constructor() {
    this.group = new THREE.Group();
    this.all = new Map();                             // its place's key -> its dress
  }

  draw(list, reach) {
    const keep = new Set();
    for (const prey of list || []) {
      if (Math.hypot(prey[0], prey[1]) >= reach) continue;
      const kind = prey[7] || 'grasshopper';
      const key = prey.slice(0, 4).join(',') + kind;  // its place and kind, not where on its circle it is
      keep.add(key);
      if (!this.all.has(key)) {
        const seed = Math.round(Math.abs(prey[3]) * 1e4) ^ 0x9e3779b9;
        const one = kind === 'beetle' ? new Beetle(seed) : new Grasshopper(seed);
        this.all.set(key, one);
        this.group.add(one.group);
      }
      this.all.get(key).place(prey, reach);
    }
    for (const [key, one] of this.all)
      if (!keep.has(key)) {
        this.group.remove(one.group);
        one.group.traverse(o => o.geometry && o.geometry.dispose());
        this.all.delete(key);
      }
  }

  update(seconds) {
    for (const one of this.all.values()) one.update(seconds);
  }
}
