// The robot: a second dress on the same body. Like the tarantula in app.js it is only drawn: the
// torso, the abdomen and every leg's hip, knee, ankle and foot are the model's (/api/describe and
// the pose), the plates, servos, pistons and lamps are the page's. It knows no physics, and the
// brain senses none of it. Every part stays about inside the model's shapes, so a robot lying on
// its belly or its back meets the floor where the tarantula does.

import * as THREE from 'three';

// The panel's four colours in the robot's own version: the armour, the rear hull, the legs' frames
// and the glow (the lamps, the visor, the core and the servos' caps).
export const ROBOT_OWN = { prosoma: 0xd9dee4, abdomen: 0x4b5664, legs: 0xa3adb8, knees: 0x004257 };

const TIBIA = 0.016, TARSUS = 0.0085, HIP = 0.024, KNEE = 0.023, ANKLE = 0.0135;   // drawn half-widths, m
const GIRTH = 1.35;   // the legs' segments and joints drawn this much thicker across, not longer; only the drawing:
                      // the body's capsules, its contacts and the feet (drawn at their own radius) are unchanged
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Something for metal to mirror: a dark room with a bright ceiling and two strips of light.
function studio(renderer) {
  const room = new THREE.Scene();
  const wall = (w, h, d, x, y, z, hex, side = THREE.FrontSide) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: hex, side }));
    m.position.set(x, y, z);
    room.add(m);
  };
  wall(20, 20, 20, 0, 0, 0, 0x2b323c, THREE.BackSide);
  wall(14, 14, 0.2, 0, 0, 9, 0xe6eeff);
  wall(0.2, 14, 3, 9, 0, 3, 0xffffff);
  wall(0.2, 14, 3, -9, 0, 3, 0xb8c8e0);
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.04).texture;
  maker.dispose();
  room.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return map;
}

export class Robot {
  constructor(renderer) {
    this.group = new THREE.Group();
    const envMap = studio(renderer);
    const metal = (color, roughness, metalness, more = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap, envMapIntensity: 0.9, ...more });
    this.armour = metal(ROBOT_OWN.prosoma, 0.38, 0.45, { flatShading: true });
    this.hull = metal(ROBOT_OWN.abdomen, 0.4, 0.6, { flatShading: true });
    this.frame = metal(ROBOT_OWN.legs, 0.35, 0.7);
    this.dark = metal(0x1a1e24, 0.55, 0.5);
    this.chrome = metal(0xe8eef5, 0.12, 1.0);
    this.rubber = metal(0x101215, 0.95, 0.0);
    this.glow = new THREE.MeshBasicMaterial({ color: ROBOT_OWN.knees });
    this.lampOff = new THREE.MeshBasicMaterial({ color: 0x20303a });   // an ankle's lamp while its foot is in the air
    this.hullParts = [];
    this.legs = [];
    this.name = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      roughness: 0.5, metalness: 0.3, envMap, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }

  paint(skin) {
    this.armour.color.setHex(skin.prosoma);
    this.hull.color.setHex(skin.abdomen);
    this.frame.color.setHex(skin.legs);
    this.glow.color.setHex(skin.knees);
    this.lampOff.color.setHex(skin.knees).multiplyScalar(0.15);
  }

  mesh(geometry, material, parent, shadow = true) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    parent.add(m);
    return m;
  }

  build(shape, count) {
    for (const part of this.hullParts) this.drop(part);
    for (const leg of this.legs) for (const part of leg.parts) this.drop(part);
    this.hullParts = [this.torso(shape), this.head(shape), this.rear(shape), this.neck(shape)];
    for (const part of this.hullParts) this.group.add(part);
    this.legs = Array.from({ length: count }, () => this.leg(shape));
  }

  drop(part) {
    this.group.remove(part);
    part.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }

  // The torso: an eight-sided armoured hull in the model's ellipsoid, a dark seam round its waist,
  // and the reactor's core in a ring on its back.
  torso({ body: [a, b, c] }) {
    const g = new THREE.Group();
    const turned = (profile, sides) =>                  // a profile of (radius, height) shares, turned about z
      new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), sides, Math.PI / sides).rotateX(Math.PI / 2).scale(a, b, c);
    this.mesh(turned([[0.97, 0.1], [0.9, 0.42], [0.6, 0.8], [0.4, 0.86], [0.0001, 0.86]], 8), this.armour, g);
    this.mesh(turned([[0.0001, -0.9], [0.45, -0.88], [0.86, -0.48], [0.97, -0.08]], 8), this.hull, g);
    this.mesh(turned([[0.95, -0.12], [0.95, 0.14]], 8), this.dark, g);
    const top = 0.86 * c;
    const ring = this.mesh(new THREE.TorusGeometry(0.034, 0.005, 10, 40), this.frame, g);
    ring.position.z = top;
    const plate = this.mesh(new THREE.CylinderGeometry(0.033, 0.036, 0.004, 32).rotateX(Math.PI / 2), this.dark, g, false);
    plate.position.z = top + 0.001;
    const core = this.mesh(new THREE.SphereGeometry(0.018, 24, 12), this.glow, g, false);
    core.scale.z = 0.4;
    core.position.z = top + 0.002;
    for (let i = 0; i < 3; i++) {                       // three arcs round the core
      const arc = this.mesh(new THREE.TorusGeometry(0.0265, 0.0018, 6, 16, 1.3), this.glow, g, false);
      arc.rotation.z = i * 2 * Math.PI / 3;
      arc.position.z = top + 0.004;
    }
    return g;
  }

  // The head, inside the model's head sphere: a dark block with a lit visor, two lenses and two grippers.
  head({ head_x, head_radius: r }) {
    const g = new THREE.Group();
    g.position.x = head_x;
    const skull = this.mesh(new THREE.SphereGeometry(r * 0.92, 10, 6), this.hull, g);
    skull.scale.set(0.85, 1, 0.72);
    const brow = this.mesh(new THREE.BoxGeometry(r * 0.9, r * 1.35, r * 0.2), this.armour, g);
    brow.position.set(r * 0.22, 0, r * 0.56);
    brow.rotation.y = 0.28;
    const band = (radius, height, material, z) => {     // a strip bent round the face
      const m = this.mesh(new THREE.CylinderGeometry(radius, radius, height, 24, 1, true, Math.PI / 2 - 0.95, 1.9), material, g, false);
      m.material.side = THREE.DoubleSide;
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
    };
    band(r * 0.9, r * 0.38, this.dark, r * 0.14);
    band(r * 0.93, r * 0.12, this.glow, r * 0.2);
    for (const s of [-1, 1]) {
      const lens = this.mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.14, r * 0.14, 16).rotateZ(Math.PI / 2), this.chrome, g, false);
      lens.position.set(r * 0.82, s * r * 0.24, -r * 0.12);
      const pupil = this.mesh(new THREE.SphereGeometry(r * 0.085, 12, 8), this.glow, g, false);
      pupil.position.set(r * 0.88, s * r * 0.24, -r * 0.12);
      const arm = this.mesh(new THREE.BoxGeometry(r * 0.5, r * 0.2, r * 0.2), this.frame, g);
      arm.position.set(r * 0.48, s * r * 0.42, -r * 0.5);
      arm.rotation.y = 0.5;
      const claw = this.mesh(new THREE.ConeGeometry(r * 0.09, r * 0.36, 4), this.chrome, g);
      claw.position.set(r * 0.68, s * r * 0.3, -r * 0.66);
      claw.quaternion.setFromUnitVectors(Y, new THREE.Vector3(0.35, -s * 0.55, -0.6).normalize());
    }
    return g;
  }

  // The abdomen: the model's ellipsoid in four armoured shells with lit gaps, and a vent at its end.
  rear({ abdomen: [a, b, c], abdomen_pos }) {
    const g = new THREE.Group();
    g.position.set(...abdomen_pos);
    const slice = (from, to, grow, material, steps = 3, shadow = true) => {   // the ellipsoid from x = from to x = to
      const points = [];
      for (let i = 0; i <= steps; i++) {
        const x = from + (to - from) * i / steps;
        points.push(new THREE.Vector2(Math.sqrt(Math.max(0, 1 - x * x)) * grow + 1e-4, x));
      }
      const m = new THREE.LatheGeometry(points, 12, Math.PI / 12).rotateZ(-Math.PI / 2).scale(a, b, c);   // its axis y becomes x
      return this.mesh(m, material, g, shadow);
    };
    const shells = [[-0.9, -0.5], [-0.45, 0.0], [0.05, 0.5], [0.55, 0.97]];
    slice(-0.97, 0.99, 0.92, this.dark, 16);
    shells.forEach(([from, to], i) => slice(from, to, 1.0, i % 2 ? this.armour : this.hull));
    for (const x of [-0.475, 0.025, 0.525]) slice(x - 0.012, x + 0.012, 0.955, this.glow, 1, false);
    const name = decal(a, b, c, -0.45, 0.0, 3, -0.43, -0.02, Math.PI / 3);   // the name across the light shell's back
    if (this.name.map) this.name.map.dispose();
    this.name.map = lettering('cadence', name.userData.aspect);
    this.name.needsUpdate = true;
    this.mesh(name, this.name, g, false);
    const vent = this.mesh(new THREE.TorusGeometry(0.036, 0.006, 8, 24).rotateY(Math.PI / 2), this.frame, g);
    vent.position.x = -0.93 * a;
    const fire = this.mesh(new THREE.CircleGeometry(0.031, 24).rotateY(-Math.PI / 2), this.glow, g, false);
    fire.position.x = -0.955 * a;
    const grille = [-0.018, 0, 0.018];
    for (const z of grille) {
      const bar = this.mesh(new THREE.BoxGeometry(0.005, 0.066, 0.006), this.dark, g, false);
      bar.position.set(-0.965 * a, 0, z);
    }
    return g;
  }

  // The waist: a ribbed bellows between torso and abdomen.
  neck({ waist: [from, to], waist_radius: r }) {
    const g = new THREE.Group();
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), along = new THREE.Vector3().subVectors(b, a);
    g.position.copy(a);
    g.quaternion.setFromUnitVectors(Y, along.clone().normalize());
    const length = along.length();
    const tube = this.mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.8, length, 16), this.dark, g);
    tube.position.y = length / 2;
    for (let i = 0; i < 4; i++) {
      const rib = this.mesh(new THREE.TorusGeometry(r * 0.85, r * 0.14, 8, 20).rotateX(Math.PI / 2), this.frame, g);
      rib.position.y = length * (i + 0.5) / 4;
    }
    return g;
  }

  // One leg. A segment's parts lie along y from 0 at its root to 1 at its end and are stretched to
  // the model's length, x along the hinges' axis; joints are servos with that axis, never stretched.
  leg({ foot_radius, claw_radius }) {
    const part = () => { const g = new THREE.Group(); g.visible = false; this.group.add(g); return g; };
    const box = (w, h, d, material, g, x, y, z) => { const m = this.mesh(new THREE.BoxGeometry(w, h, d), material, g); m.position.set(x, y, z); return m; };
    const rod = (r0, r1, h, material, g, y, z, sides = 12) => { const m = this.mesh(new THREE.CylinderGeometry(r1, r0, h, sides), material, g); m.position.set(0, y, z); return m; };
    const servo = (r, width) => {                        // a motor lying along the hinge, a lit ring on both ends
      const g = part();
      this.mesh(new THREE.CylinderGeometry(r, r, width, 20).rotateZ(Math.PI / 2), this.dark, g);
      this.mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, width * 0.45, 20).rotateZ(Math.PI / 2), this.frame, g);
      for (const s of [-1, 1]) {
        const ring = this.mesh(new THREE.TorusGeometry(r * 0.62, r * 0.12, 8, 20).rotateY(Math.PI / 2), this.glow, g, false);
        ring.position.x = s * width / 2;
      }
      return g;
    };
    const coxa = part();
    rod(0.017, 0.017, 1, this.dark, coxa, 0.5, 0);
    const femur = part();                                // two plates, the beam between them, a piston on top
    for (const s of [-1, 1]) box(0.005, 0.92, 0.026, this.frame, femur, s * 0.0135, 0.5, 0);
    box(0.02, 0.7, 0.014, this.dark, femur, 0, 0.5, -0.003);
    box(0.023, 0.42, 0.007, this.armour, femur, 0, 0.48, 0.0135);
    rod(0.0055, 0.0055, 0.4, this.dark, femur, 0.3, -0.0135);
    rod(0.0028, 0.0028, 0.42, this.chrome, femur, 0.66, -0.0135);
    const tibia = part();                                // a tapering four-sided shin with a lamp down its front
    const shin = this.mesh(new THREE.CylinderGeometry(TIBIA * 0.62, TIBIA * 1.25, 0.86, 4, 1).rotateY(Math.PI / 4), this.armour, tibia);
    shin.position.y = 0.47;
    box(0.027, 0.1, 0.027, this.frame, tibia, 0, 0.2, 0);
    rod(0.0075, 0.0075, 0.14, this.chrome, tibia, 0.93, 0);
    for (const s of [-1, 1]) {
      const strip = box(0.0035, 0.36, 0.002, this.glow, tibia, 0, 0.52, s * 0.0107);
      strip.rotation.x = -s * 0.0083;                  // the shin's taper, in its unstretched length
      strip.castShadow = false;
    }
    const tarsus = part();
    rod(TARSUS * 1.05, TARSUS * 0.7, 1, this.chrome, tarsus, 0.5, 0);
    rod(TARSUS * 1.3, TARSUS * 1.2, 0.3, this.frame, tarsus, 0.18, 0);
    const hip = servo(HIP, 0.04), knee = servo(KNEE * 0.86, 0.044);
    const ankle = part();
    this.mesh(new THREE.SphereGeometry(ANKLE, 14, 10), this.frame, ankle);
    const lamp = this.mesh(new THREE.TorusGeometry(ANKLE, 0.003, 8, 20).rotateX(Math.PI / 2), this.lampOff, ankle, false);   // lit while the foot is down
    const foot = part();
    this.mesh(new THREE.SphereGeometry(foot_radius, 16, 12), this.rubber, foot);
    const claw = part();
    rod(claw_radius || 0.002, claw_radius || 0.002, 1, this.chrome, claw, 0.5, 0);
    return { parts: [coxa, femur, tibia, tarsus, hip, knee, ankle, foot, claw], coxa, femur, tibia, tarsus, hip, knee, ankle, foot, claw, lamp,
             axis: new THREE.Vector3(1, 0, 0) };
  }

  // Leg i at the pose's points, in the torso's frame: where the coxa leaves the body, the hip, the
  // knee, the ankle, the foot and the claw's tip (null for none).
  place(i, root, hip, knee, ankle, foot, claw, planted) {
    const leg = this.legs[i];
    if (!leg) return;
    for (const part of leg.parts) part.visible = true;
    _out.subVectors(ankle, hip).setZ(0);                 // the leg's plane stands on the torso; the hinges lie across it
    if (_out.lengthSq() > 1e-6) leg.axis.crossVectors(_out.normalize(), Z);
    stretch(leg.coxa, root, hip, leg.axis, GIRTH);
    stretch(leg.femur, hip, knee, leg.axis, GIRTH);
    stretch(leg.tibia, knee, ankle, leg.axis, GIRTH);
    stretch(leg.tarsus, ankle, foot, leg.axis, GIRTH);
    for (const [servo, at, along] of [[leg.hip, hip, leg.femur], [leg.knee, knee, leg.tibia], [leg.ankle, ankle, leg.tarsus]]) {
      servo.position.copy(at);
      servo.quaternion.copy(along.quaternion);
      servo.scale.setScalar(GIRTH);
    }
    leg.foot.position.copy(foot);
    leg.lamp.material = planted ? this.glow : this.lampOff;
    leg.claw.visible = claw !== null;
    if (claw) stretch(leg.claw, foot, claw, leg.axis);
  }
}

// A word drawn on a canvas of this width to height, dark on clear, as large as it fits; the canvas's top is the
// texture's top.
function lettering(word, aspect) {
  const canvas = document.createElement('canvas');
  canvas.height = 256;
  canvas.width = Math.min(4096, Math.round(256 * aspect));
  const ctx = canvas.getContext('2d');
  let size = canvas.height * 0.9;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  size *= Math.min(1, canvas.width * 0.92 / ctx.measureText(word).width);
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.fillStyle = '#1a1e24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(word, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// A patch lying on a shell that rear()'s slice() turns (twelve flat sides, the profile in `steps` straight pieces
// from x = from to x = to, in shares of the semi-axis a): x from x0 to x1, and round the back from -spread to
// +spread about the top. The word runs round the body and reads from left to right seen from behind, its letters
// standing toward the head: u grows toward -y, v toward +x. userData.aspect is the patch's length round to its width.
function decal(a, b, c, from, to, steps, x0, x1, spread) {
  const xs = Array.from({ length: steps + 1 }, (_, i) => from + (to - from) * i / steps);
  const radius = x => {                                 // the profile's radius at x: straight between its points
    const j = Math.min(steps - 1, Math.max(0, Math.floor((x - from) / (to - from) * steps)));
    const t = (x - xs[j]) / (xs[j + 1] - xs[j]);
    const r = k => Math.sqrt(Math.max(0, 1 - xs[k] * xs[k])) + 1e-4;
    return r(j) + (r(j + 1) - r(j)) * t;
  };
  const SIDE = Math.PI / 6, START = Math.PI / 12;       // the lathe's corners lie at phi = START + k SIDE (y = -r sin phi, z = r cos phi)
  const round = phi => {                                // the point of the twelve-sided ring at lathe angle phi, unscaled, radius 1
    const k = Math.floor((phi - START) / SIDE), p0 = START + k * SIDE, t = (phi - p0) / SIDE;
    return [-Math.sin(p0) * (1 - t) - Math.sin(p0 + SIDE) * t, Math.cos(p0) * (1 - t) + Math.cos(p0 + SIDE) * t];
  };
  const nphi = 48, nx = 12;
  const phis = Array.from({ length: nphi + 1 }, (_, i) => -spread + 2 * spread * i / nphi);
  const along = [0];                                    // the length round the back at the patch's middle, for u
  const rm = radius((x0 + x1) / 2);
  for (let i = 1; i <= nphi; i++) {
    const [y0, z0] = round(phis[i - 1]), [y1, z1] = round(phis[i]);
    along.push(along[i - 1] + Math.hypot((y1 - y0) * b * rm, (z1 - z0) * c * rm));
  }
  const position = [], uv = [], index = [];
  for (let j = 0; j <= nx; j++) {
    const x = x0 + (x1 - x0) * j / nx, r = radius(x) * 1.003;
    for (let i = 0; i <= nphi; i++) {
      const [y, z] = round(phis[i]);
      position.push(x * a, y * r * b, z * r * c);
      uv.push(along[i] / along[nphi], j / nx);
    }
  }
  for (let j = 0; j < nx; j++) for (let i = 0; i < nphi; i++) {
    const p = j * (nphi + 1) + i, q = p + nphi + 1;
    index.push(p, p + 1, q, q, p + 1, q + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.userData.aspect = along[nphi] / ((x1 - x0) * a);
  return geometry;
}

const _out = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
function stretch(part, from, to, axis, girth = 1) {      // y from one point to the other, x as near the hinge's axis as it goes; girth across
  _y.subVectors(to, from);
  const length = Math.max(_y.length(), 1e-6);
  _y.divideScalar(length);
  _x.copy(axis).addScaledVector(_y, -axis.dot(_y));
  if (_x.lengthSq() < 1e-8) _x.set(_y.y, _y.z, _y.x).cross(_y);
  _x.normalize();
  _z.crossVectors(_x, _y);
  part.position.copy(from);
  part.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  part.scale.set(girth, length, girth);
}
