// The bodies' forms in 3D: one solid each (shapes.js picks a body's form from its looks, or from its
// line), with what render3d.js needs to dress it: where its surface lies in each direction, how deep
// it reaches below its middle, and where its legs meet it.
//
// Each form's solid lives in a unit frame: x forward, y up, z to the side. Every form fits within the
// unit circle seen from above (x² + z² <= 1 at every point), so a body scaled by its axes (ax, ay, az)
// reaches no further than its oval would, and never past the world's radius (0.3 size).
import * as THREE from './vendor/three/three.module.min.js';
import { FORMS } from './shapes.js';

export { FORMS };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// -- each form: inside(x, y, z) in its unit frame --------------------------------------------------
const BOX = { hx: 0.72, hy: 0.76, hz: 0.72, round: 0.2 };  // corners within the unit circle: (0.52 * sqrt 2) + 0.2 < 0.95
const CAPSULE = { half: 0.34, radius: 0.66 };  // along x: 0.34 + 0.66 = 1
const TEAR = 1.2;  // a teardrop's girth: radius 1.2 sin(t) sin(t / 2), blunt in front, a point behind
const CONE = { base: 0.95, top: 0.07, half: 0.95 };  // upright, a little blunt at its tip

const tearRadius = (x) => { const t = Math.acos(clamp(-x, -1, 1)); return TEAR * Math.sin(t) * Math.sin(t / 2); };

function planes(geo) {  // a convex solid's faces as planes (n, h): inside where n.p <= h for all
  const p = geo.attributes.position; const out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = geo.index ? geo.index.count / 3 : p.count / 3;
  for (let i = 0; i < tri; i++) {
    const at = (k) => (geo.index ? geo.index.getX(i * 3 + k) : i * 3 + k);
    a.fromBufferAttribute(p, at(0)); b.fromBufferAttribute(p, at(1)); c.fromBufferAttribute(p, at(2));
    n.subVectors(c, b).cross(b.clone().sub(a)).normalize(); if (n.dot(a) < 0) n.negate();
    const h = n.dot(a);
    if (!out.some((q) => Math.abs(q[0] - n.x) + Math.abs(q[1] - n.y) + Math.abs(q[2] - n.z) < 1e-4)) out.push([n.x, n.y, n.z, h]);
  }
  return out;
}
const ICO = planes(new THREE.IcosahedronGeometry(1, 0));
const OCTA = planes(new THREE.OctahedronGeometry(1, 0));
const inPlanes = (P, x, y, z) => { for (const [a, b, c, h] of P) if (a * x + b * y + c * z > h) return false; return true; };

const INSIDE = {
  oval: (x, y, z) => x * x + y * y + z * z <= 1,
  sphere: (x, y, z) => x * x + y * y + z * z <= 1,
  box: (x, y, z) => {
    const r = BOX.round; const qx = Math.abs(x) - BOX.hx + r, qy = Math.abs(y) - BOX.hy + r, qz = Math.abs(z) - BOX.hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) <= r;
  },
  capsule: (x, y, z) => { const d = Math.max(Math.abs(x) - CAPSULE.half, 0); return d * d + y * y + z * z <= CAPSULE.radius * CAPSULE.radius; },
  teardrop: (x, y, z) => Math.abs(x) <= 1 && Math.hypot(y, z) <= tearRadius(x),
  icosahedron: (x, y, z) => inPlanes(ICO, x, y, z),
  octahedron: (x, y, z) => inPlanes(OCTA, x, y, z),
  cone: (x, y, z) => Math.abs(y) <= CONE.half && Math.hypot(x, z) <= CONE.top + (CONE.base - CONE.top) * (CONE.half - y) / (2 * CONE.half),
};
const INSIDES = FORMS.map((f) => INSIDE[f]);

// -- where the surface lies -------------------------------------------------------------------------
// k(form, x, y, z): the factor that moves a point given on the oval (the unit sphere) to the same
// place on the form: a point v on the unit sphere goes to k v on the form's surface, and a point a
// little inside or outside the oval keeps its share. The oval's k is 1, so its drawing is unchanged.
const kept = new Map();
export function surface(form, x, y, z) {
  if (form <= 1) return 1;
  const len = Math.hypot(x, y, z); if (len < 1e-6) return 1;
  const dx = x / len, dy = y / len, dz = z / len;
  const key = ((form * 401 + Math.round(dx * 200) + 200) * 401 + Math.round(dy * 200) + 200) * 401 + Math.round(dz * 200) + 200;
  let k = kept.get(key);
  if (k === undefined) {
    const inside = INSIDES[form]; let lo = 0, hi = 1.6;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (inside(m * dx, m * dy, m * dz)) lo = m; else hi = m; }
    k = lo; if (kept.size > 50000) kept.clear(); kept.set(key, k);
  }
  return k;
}

// How deep a form reaches below its middle (the oval: 1), and where each leg meets it: [spread, y],
// the leg's place pulled in by `spread` until it is under the body, `y` the underside there.
const deep = FORMS.map((_, f) => (f <= 1 ? 1 : surface(f, 0, -1, 0)));
export function depth(form) { return deep[form] || 1; }
const legsKept = new Map();
export function legs(form, feet) {  // feet: [[forward, side, phase], ...] as shares of the axes
  const key = form * 10 + feet.length; let got = legsKept.get(key);
  if (got) return got;
  const inside = INSIDES[form];
  got = feet.map(([fx, fz]) => {
    let s = 1; while (s > 0.2 && !inside(s * fx, -0.25, s * fz)) s -= 0.05;
    let lo = -0.25, hi = -1.3;  // lo inside, hi below the body
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (inside(s * fx, m, s * fz)) lo = m; else hi = m; }
    return [s, lo + 0.07];  // the leg's top a little into the body
  });
  legsKept.set(key, got);
  return got;
}
// The height of a form at x along its back (its top at z = 0) and its half width there, as shares
// of its axes: where a band round its middle goes.
const across = new Map();
export function girth(form, x) {
  const key = form * 1000 + Math.round(x * 400); let got = across.get(key);
  if (got) return got;
  const inside = INSIDES[form]; const edge = (dy, dz) => { let lo = 0, hi = 1.6; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (inside(x, m * dy, m * dz)) lo = m; else hi = m; } return lo; };
  got = inside(x, 0, 0) ? [edge(1, 0), edge(0, 1)] : [0, 0];
  across.set(key, got);
  return got;
}
// Forms whose cross-section is round: a band round them is a disc; on the others it is a row of dots.
export const ROUND = new Set([0, 1, 3, 4]);

// -- the solids, one geometry a form (the oval and the sphere share one) ---------------------------
function roundedBox() {
  const { hx, hy, hz, round: r } = BOX; const g = new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz, 10, 10, 10);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cx = clamp(x, -hx + r, hx - r), cy = clamp(y, -hy + r, hy - r), cz = clamp(z, -hz + r, hz - r);
    let dx = x - cx, dy = y - cy, dz = z - cz; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    p.setXYZ(i, cx + dx * r, cy + dy * r, cz + dz * r); n.setXYZ(i, dx, dy, dz);
  }
  return g;
}
function teardrop() {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = Math.PI * i / 24; const x = -Math.cos(t); pts.push(new THREE.Vector2(Math.max(1e-4, TEAR * Math.sin(t) * Math.sin(t / 2)), x)); }
  return new THREE.LatheGeometry(pts, 20).rotateZ(-Math.PI / 2);  // its axis along x, the point behind
}
export function geometries() {  // by form index; the sphere draws with the oval's
  const sphere = new THREE.SphereGeometry(1, 22, 14);
  return [sphere, sphere, roundedBox(),
    new THREE.CapsuleGeometry(CAPSULE.radius, 2 * CAPSULE.half, 6, 16).rotateZ(-Math.PI / 2),
    teardrop(),
    new THREE.IcosahedronGeometry(1, 0), new THREE.OctahedronGeometry(1, 0),
    new THREE.CylinderGeometry(CONE.top, CONE.base, 2 * CONE.half, 22, 1)];
}
