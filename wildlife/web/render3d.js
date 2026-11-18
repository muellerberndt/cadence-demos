// Wild in three dimensions: three.js (vendored, r160) draws the state the page holds (web/README.md).
// It reads that state and never changes the world or decides for an animal. The overview shows the
// whole ground from above at an angle; an open animal can be followed (F), seen from its head (E),
// read as its eyes give its brain (V) and as its map holds the world (M); Esc goes back. The
// Director (director.js) moves the same camera with `cut`: the overview, the follow view at an angle,
// or a wider shot ('scene') that turns slowly round a group, the tornado or the herd. The 2D
// canvas stays as the page's fallback, and a toggle switches between the two.
import * as THREE from './vendor/three/three.module.min.js';
import { createMotion, iconAtlas, herdEdge } from './motion.js';
import { shapeOf, DEFAULT as SHAPE_DEFAULT, cladeOf, cladesOf, cladeHue } from './shapes.js';
import { feast3d } from './feast3d.js';
import { tides3d } from './tides3d.js';
import { labyrinth3d } from './labyrinth3d.js';
import { FORMS, geometries as formGeometries, surface, depth, legs, girth, ROUND } from './forms.js';

const TAU = Math.PI * 2;
const RAYS = 12;  // the rays an animal's eyes share (wild/genes.py)
const MODES = {
  overview: { key: 'Esc', label: 'Overview', explain: 'The whole world from above at an angle. Drag to move the view, scroll to zoom, drag with the right button or with Shift held to turn it.' },
  follow: { key: 'F', label: 'Follow', explain: 'The camera follows the open animal from behind and above and turns with it. Drag to go round it; scroll to come nearer or go further.' },
  eyes: { key: 'E', label: 'Eyes', explain: 'A camera at the open animal\'s head, looking where it faces: a person\'s view of its surroundings. What its eyes give its brain is V.' },
  rays: { key: 'V', label: 'Rays', explain: 'What its eyes give its brain: one strip an eye, one cell a ray, in the colour the ray meets and as near as the eye judges it. Eyes on the sides leave a blind spot between their strips; eyes that face forward overlap, and where two fields overlap the distance is exact (a dot). On the ground, each ray as far as the brain is told.' },
  map: { key: 'M', label: 'Map', explain: 'What its map holds: plants, animals, meat and rocks, the ones out of sight included. A filled mark is sensed at this moment, a ring is held where it was last sensed, a dashed ring is in doubt. The cross is the thing it attends.' },
};
const KEYS = { f: 'follow', e: 'eyes', v: 'rays', m: 'map' };
const KIND_RGB = { plant: [110, 200, 110], animal: [242, 160, 70], meat: [220, 80, 70], rock: [170, 175, 186] };
const BG = 0x0d1119;
const PLATEAU = 0.4;  // a plateau's drawn height, metres (motion.js uses the same)

const wrapAngle = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function hash(i, j = 0, k = 0) { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }

function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
function stored(key, value) {
  try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch { /* storage off: the default */ }
  return null;
}

// -- geometry ------------------------------------------------------------------------------------

function jittered(geo, amount, seed) {  // a low-poly stone: every copy of a corner moves alike
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amount * (hash(Math.round(x * 97), Math.round(y * 89), Math.round(z * 83) + seed) - 0.5) * 2;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}
function grassTuft() {  // three blades, darker at the foot
  const pos = [], col = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1 + 0.3, lean = 0.25 + 0.15 * b;
    const cx = Math.cos(a), cz = Math.sin(a), w = 0.026;
    const ox = (b - 1) * 0.05, oz = (b % 2) * 0.04;
    pos.push(ox - cz * w, 0, oz + cx * w, ox + cz * w, 0, oz - cx * w, ox + cx * lean * 0.4, 1, oz + cz * lean * 0.4);
    col.push(0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 1, 1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// a disc in the ground plane, radius 1, drawn by the ring material below
const DISC = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

// Rings, arcs and discs on the ground in one draw: per instance its colour and
// (alpha, the share of the circle drawn, the inner radius as a share, dashes).
function ringMaterial(overlay = false) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: !overlay,
    vertexShader: `
      attribute vec4 iParams; varying vec2 vP; varying vec4 vQ; varying vec3 vC;
      void main() {
        vP = position.xz; vQ = iParams;
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vP; varying vec4 vQ; varying vec3 vC;
      void main() {
        float r = length(vP);
        float w = max(fwidth(r) * 1.3, 0.002);
        float a = vQ.x * (1.0 - smoothstep(1.0 - w, 1.0, r)) * smoothstep(vQ.z - w, vQ.z, r);
        float t = fract(atan(vP.x, -vP.y) / 6.28318530718 + 1.0);
        if (vQ.y < 0.999 && t > vQ.y) discard;
        if (vQ.w > 0.0 && fract(t * vQ.w) > 0.55) discard;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vC, a);
        #include <colorspace_fragment>
      }`,
  });
}

// An instanced mesh whose instances are written afresh each frame.
class Layer {
  constructor(parent, geometry, material, { shadow = false, color = true, params = false, order = 0 } = {}) {
    Object.assign(this, { parent, geometry, material, shadow, color, params, order, mesh: null, cap: 0, n: 0 });
    this.grow(64);
  }
  grow(cap) {
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); }
    const m = new THREE.InstancedMesh(this.geometry, this.material, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.color) { m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    if (this.params) { this.paramArray = new Float32Array(cap * 4); const at = new THREE.InstancedBufferAttribute(this.paramArray, 4); at.setUsage(THREE.DynamicDrawUsage); this.geometryFor(m, at); }
    m.castShadow = this.shadow; m.receiveShadow = this.shadow; m.frustumCulled = false; m.count = 0; m.renderOrder = this.order;
    this.parent.add(m); this.mesh = m; this.cap = cap;
  }
  geometryFor(m, attribute) {  // each ring layer keeps its own copy of the disc, with its own parameters
    m.geometry = this.geometry.clone(); m.geometry.setAttribute('iParams', attribute);
  }
  begin(most) { if (most > this.cap) this.grow(Math.max(most, this.cap * 2)); this.n = 0; }
  put(matrix, color, a, b, c, d) {
    const i = this.n++; this.mesh.setMatrixAt(i, matrix);
    if (color && this.color) this.mesh.setColorAt(i, color);
    if (this.params) { const q = this.paramArray; q[i * 4] = a; q[i * 4 + 1] = b; q[i * 4 + 2] = c; q[i * 4 + 3] = d; }
  }
  end() {
    const m = this.mesh; m.count = this.n; m.instanceMatrix.needsUpdate = true;
    if (this.color) m.instanceColor.needsUpdate = true;
    if (this.params) m.geometry.attributes.iParams.needsUpdate = true;
  }
}

// -- sprites: the speaking glyph and the small marks of events ------------------------------------

function noteColour(note) { return `hsl(${40 + note * 45}, 90%, 50%)`; }
function glyphTexture(note) {  // a speech bubble with three bars, tinted by the note it sounds
  const c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d');
  k.fillStyle = 'rgba(255,255,255,.96)'; k.strokeStyle = 'rgba(10,14,22,.55)'; k.lineWidth = 5;
  k.beginPath(); k.ellipse(64, 54, 52, 40, 0, 0, TAU); k.moveTo(36, 86); k.lineTo(22, 118); k.lineTo(60, 92); k.closePath();
  k.stroke(); k.fill();
  k.strokeStyle = noteColour(note); k.lineWidth = 11; k.lineCap = 'round';
  const heights = [[10, 22, 14], [16, 10, 24], [24, 16, 10], [14, 26, 18]][note % 4];
  heights.forEach((h, b) => { const x = 38 + b * 26; k.beginPath(); k.moveTo(x, 54 - h); k.lineTo(x, 54 + h); k.stroke(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function wordTexture(word) {  // a speech bubble with the word spelled out
  const c = document.createElement('canvas'); const k = c.getContext('2d');
  k.font = '600 44px system-ui, sans-serif'; const w = Math.ceil(k.measureText(word).width) + 44;
  c.width = Math.max(96, w); c.height = 96; k.font = '600 44px system-ui, sans-serif';
  k.fillStyle = 'rgba(255,255,255,.96)'; k.strokeStyle = 'rgba(10,14,22,.55)'; k.lineWidth = 4;
  k.beginPath(); k.roundRect(2, 2, c.width - 4, 66, 30); k.moveTo(c.width / 2 - 10, 66); k.lineTo(c.width / 2 - 20, 92); k.lineTo(c.width / 2 + 6, 66); k.closePath();
  k.stroke(); k.fill();
  k.fillStyle = '#1b2333'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(word, c.width / 2, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { aspect: c.width / c.height }; return t;
}
function signTexture(word, lit) {  // the word on a little board
  const c = document.createElement('canvas'); const k = c.getContext('2d'); k.font = '700 40px system-ui, sans-serif';
  c.width = Math.max(110, Math.ceil(k.measureText(word).width) + 34); c.height = 52; k.font = '700 40px system-ui, sans-serif';
  k.fillStyle = lit ? '#ffe9a3' : '#e8d7ae'; k.strokeStyle = lit ? '#f2c14e' : '#8d7650'; k.lineWidth = 5;
  k.beginPath(); k.roundRect(3, 3, c.width - 6, c.height - 6, 6); k.fill(); k.stroke();
  k.fillStyle = '#3a2a12'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(word, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { aspect: c.width / c.height }; return t;
}
function readTexture(word) {  // a reading bubble: cream, dotted, the word in italics
  const c = document.createElement('canvas'); const k = c.getContext('2d'); k.font = 'italic 600 42px system-ui, sans-serif';
  c.width = Math.max(120, Math.ceil(k.measureText(word).width) + 56); c.height = 96; k.font = 'italic 600 42px system-ui, sans-serif';
  k.fillStyle = 'rgba(255,248,225,.96)'; k.strokeStyle = 'rgba(141,118,80,.9)'; k.lineWidth = 4; k.setLineDash([8, 6]);
  k.beginPath(); k.roundRect(3, 3, c.width - 6, 64, 28); k.fill(); k.stroke(); k.setLineDash([]);
  for (const [x, y, r] of [[c.width / 2 - 14, 76, 7], [c.width / 2 - 22, 88, 4]]) { k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.fill(); k.stroke(); }
  k.fillStyle = '#3a2a12'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(word, c.width / 2, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { aspect: c.width / c.height }; return t;
}
function numberTexture(text, colour) {  // a damage number, outlined
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const k = c.getContext('2d');
  k.font = '900 44px system-ui, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.lineWidth = 8; k.strokeStyle = 'rgba(8,10,16,.85)'; k.strokeText(text, 64, 34); k.fillStyle = colour; k.fillText(text, 64, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function comicTexture(text, colour) {  // BONK, BOING, smooch: bold letters on a jagged burst
  const c = document.createElement('canvas'); c.width = 240; c.height = 100; const k = c.getContext('2d');
  k.beginPath(); for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; const r = i % 2 ? 0.78 : 1; k.lineTo(120 + Math.cos(a) * 112 * r, 50 + Math.sin(a) * 46 * r); }
  k.closePath(); k.fillStyle = 'rgba(255,255,255,.92)'; k.fill(); k.lineWidth = 4; k.strokeStyle = 'rgba(8,10,16,.75)'; k.stroke();
  k.font = '900 40px system-ui, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.lineWidth = 7; k.strokeStyle = 'rgba(8,10,16,.9)'; k.strokeText(text, 120, 52); k.fillStyle = colour; k.fillText(text, 120, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function barTexture(level) {  // a tiny health bar, level 0 to 10
  const c = document.createElement('canvas'); c.width = 80; c.height = 16; const k = c.getContext('2d');
  k.fillStyle = 'rgba(8,10,16,.85)'; k.fillRect(0, 0, 80, 16); k.fillStyle = level > 5 ? '#5fd35a' : level > 2 ? '#f2c14e' : '#ff4b3e';
  k.fillRect(3, 3, Math.round(74 * level / 10), 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function textTexture(text, colour) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d');
  k.font = 'bold 44px system-ui, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.lineWidth = 6; k.strokeStyle = 'rgba(8,10,16,.7)'; k.strokeText(text, 32, 35); k.fillStyle = colour; k.fillText(text, 32, 35);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class Sprites {  // a pool of billboards
  constructor(parent) { this.parent = parent; this.pool = []; this.n = 0; this.materials = new Map(); }
  material(key, make) {
    let m = this.materials.get(key);
    if (!m) { m = new THREE.SpriteMaterial({ map: make(), depthTest: false, depthWrite: false, transparent: true }); this.materials.set(key, m); }
    return m;
  }
  begin() { this.n = 0; }
  put(material, x, y, z, size, opacity = 1, aspect = 1) {
    let s = this.pool[this.n];
    if (!s) { s = new THREE.Sprite(material); s.renderOrder = 30; this.parent.add(s); this.pool.push(s); }
    this.n++;
    if (s.material !== material) s.material = material;
    s.visible = true; s.position.set(x, y, z); s.scale.set(size * aspect, size, 1);
    if (opacity < 0.995) {  // one copy of the material a tenth of opacity
      const k = Math.max(0, Math.round(opacity * 10)); const fades = material.userData.fades || (material.userData.fades = []);
      s.material = fades[k] || (fades[k] = Object.assign(material.clone(), { opacity: k / 10 }));
    }
    return s;
  }
  end() { for (let i = this.n; i < this.pool.length; i++) this.pool[i].visible = false; }
}

// -- the renderer --------------------------------------------------------------------------------

export function mount({ state, wrap, canvas, rays, visitor: visitorPage = false }) {
  if (!webglAvailable()) return null;
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('render3d.css', import.meta.url).href;
  document.head.appendChild(link);
  const el = document.createElement('canvas'); el.className = 'r3d-canvas'; el.setAttribute('aria-label', 'The world in three dimensions');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
  } catch { return null; }
  wrap.insertBefore(el, canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 900, 1000);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.03, 600);
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a3f2c, 1.35);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  // a sky for the views from the ground: dark at the top, a muted blue at the horizon
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, transparent: true,
    uniforms: { uMix: { value: 0 }, uLight: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uMix; uniform float uLight; varying vec3 vD;
      void main() { float h = clamp(vD.y * 2.2, 0.0, 1.0);
        vec3 c = mix(vec3(0.24, 0.30, 0.40), vec3(0.05, 0.067, 0.11), h) * (0.35 + 0.65 * uLight);
        gl_FragColor = vec4(c, uMix); }`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  const world = new THREE.Group(); scene.add(world);  // the ground and what stands on it
  const statics = new THREE.Group(); world.add(statics);
  const feast = feast3d(THREE, world);  // Feast and Fear: sites, beasts, the rumble, the huts' signs
  const tides = tides3d(THREE, world);  // Tides and islands: the islands, the causeways, the sea
  const maze = labyrinth3d(THREE, world);  // the labyrinth: walls, doors, tunnels, the garden, the minotaur

  // materials
  const M = {
    body: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }),
    part: new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 }),
    eye: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0 }),
    pupil: new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.2, metalness: 0 }),
    rock: new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true }),
    bush: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true }),
    berry: new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0 }),
    meat: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 }),
    grass: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    plateau: new THREE.MeshStandardMaterial({ color: 0xb79b6c, roughness: 1, metalness: 0, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.95, metalness: 0, flatShading: true, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    debris: new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 1, metalness: 0, flatShading: true }),
    mouth: new THREE.MeshBasicMaterial({ color: 0x3a0f14 }),
    shield: new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0, transparent: true, opacity: 0.25, depthWrite: false }),
    egg: new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.6, metalness: 0 }),
    bit: new THREE.MeshBasicMaterial(),
    wood: new THREE.MeshStandardMaterial({ color: 0xcdb489, roughness: 0.9, metalness: 0 }),
    board: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }),
    ring: ringMaterial(false), overlay: ringMaterial(true),
  };
  const G = {
    body: new THREE.SphereGeometry(1, 22, 14), small: new THREE.SphereGeometry(1, 12, 8), tiny: new THREE.SphereGeometry(1, 8, 6),
    tail: new THREE.ConeGeometry(0.2, 1, 7).rotateZ(Math.PI / 2),
    boulder: jittered(new THREE.IcosahedronGeometry(1, 1), 0.32, 1),
    stone: jittered(new THREE.DodecahedronGeometry(1, 0), 0.28, 2),
    pebble: jittered(new THREE.IcosahedronGeometry(1, 0), 0.3, 3),
    bush: jittered(new THREE.IcosahedronGeometry(1, 1), 0.25, 4),
    cone: new THREE.ConeGeometry(0.5, 1.2, 8).rotateZ(-Math.PI / 2),
    bone: new THREE.CylinderGeometry(0.03, 0.03, 1, 6).rotateZ(Math.PI / 2),
  };
  const L = {
    body: new Layer(world, G.body, M.body, { shadow: true }),
    snout: new Layer(world, G.small, M.part, { shadow: true }),
    tail: new Layer(world, G.tail, M.part, { shadow: true }),
    eye: new Layer(world, G.small, M.eye, { color: false }),
    pupil: new Layer(world, G.tiny, M.pupil, { color: false }),
    held: new Layer(world, G.small, M.berry),
    heldStone: new Layer(world, G.pebble, M.rock),
    leg: new Layer(world, new THREE.CylinderGeometry(0.5, 0.4, 1, 6), M.part, { shadow: true }),
    fx: new Layer(world, G.tiny, M.berry, { shadow: true }),
    fxStone: new Layer(world, G.pebble, M.rock, { shadow: true }),
    flying: new Layer(world, G.bush, M.bush, { shadow: true }),
    foot: new Layer(world, G.tiny, M.part),
    xeye: new Layer(world, new THREE.BoxGeometry(1, 1, 1), M.pupil, { color: false }),
    mouth: new Layer(world, G.small, M.mouth, { color: false }),
    cheek: new Layer(world, G.small, M.part),
    crest: new Layer(world, new THREE.ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0), M.part),
    shield: new Layer(world, new THREE.SphereGeometry(1, 20, 12), M.shield, { order: 6 }),
    egg: new Layer(world, G.body, M.egg, { shadow: true, color: false }),
    bit: new Layer(world, G.tiny, M.bit),
    pattern: new Layer(world, G.small, M.part),
    post: new Layer(world, new THREE.BoxGeometry(1, 1, 1), M.wood, { shadow: true, color: false }),
    board: new Layer(world, new THREE.BoxGeometry(1, 1, 1), M.board, { shadow: true }),
    debris: new Layer(world, G.pebble, M.debris, { color: false }),
    rocks: new Layer(world, G.boulder, M.rock, { shadow: true }),
    stones: new Layer(world, G.stone, M.rock, { shadow: true }),
    pebbles: new Layer(world, G.pebble, M.rock, { shadow: true }),
    bushes: new Layer(world, G.bush, M.bush, { shadow: true }),
    berries: new Layer(world, G.tiny, M.berry),
    loose: new Layer(world, G.tiny, M.berry),
    meat: new Layer(world, G.small, M.meat, { shadow: true }),
    bones: new Layer(world, G.bone, M.eye, { color: false }),
    predators: new Layer(world, G.cone, M.part, { shadow: true }),
    rings: new Layer(world, DISC, M.ring, { params: true, order: 2 }),
    marks: new Layer(world, DISC, M.overlay, { params: true, order: 12 }),
  };
  // the bodies, one layer a form (forms.js; the oval and the sphere share the sphere's)
  const formGeos = formGeometries(); formGeos[0] = formGeos[1] = G.body;
  const formLayers = formGeos.map((geo, f) => (f === 1 ? null : f === 0 ? L.body : new Layer(world, geo, M.body, { shadow: true })));
  const BODIES = formLayers.map((layer, f) => layer || formLayers[f === 1 ? 0 : f]);
  const BODY_LAYERS = formLayers.filter(Boolean);
  const sprites = new Sprites(scene);
  const motion = createMotion(state);
  const glyphs = [0, 1, 2, 3].map((n) => sprites.material(`glyph${n}`, () => glyphTexture(n)));
  const heart = sprites.material('heart', () => textTexture('♥', '#ff8fb1'));

  // the attended thing: a cross on the ground
  const cross = new THREE.Group();
  for (const r of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
    bar.rotation.y = r; bar.renderOrder = 14; cross.add(bar);
  }
  cross.visible = false; scene.add(cross);

  // the rays as the brain is told: one wedge a ray from the body, as far as the eye judges
  const fanGeo = new THREE.BufferGeometry();
  const fanPos = new Float32Array(RAYS * 4 * 9), fanCol = new Float32Array(RAYS * 4 * 9);
  fanGeo.setAttribute('position', new THREE.BufferAttribute(fanPos, 3).setUsage(THREE.DynamicDrawUsage));
  fanGeo.setAttribute('color', new THREE.BufferAttribute(fanCol, 3).setUsage(THREE.DynamicDrawUsage));
  const fan = new THREE.Mesh(fanGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  fan.renderOrder = 11; fan.frustumCulled = false; fan.visible = false; scene.add(fan);
  const edgeGeo = new THREE.BufferGeometry();
  const edgePos = new Float32Array(RAYS * 4 * 6), edgeCol = new Float32Array(RAYS * 4 * 6);
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3).setUsage(THREE.DynamicDrawUsage));
  edgeGeo.setAttribute('color', new THREE.BufferAttribute(edgeCol, 3).setUsage(THREE.DynamicDrawUsage));
  const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
  edges.renderOrder = 12; edges.frustumCulled = false; edges.visible = false; scene.add(edges);

  // the map's cells, a texture over the ground
  let mapPlane = null, mapTexture = null, mapData = null;

  // -- the DOM: the view toggle, the modes, the strips and notes --------------------------------
  const bar = document.createElement('div'); bar.className = 'r3d-bar';
  const modes = document.createElement('div'); modes.className = 'segmented r3d-modes'; modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'Views of the open animal');
  for (const [mode, m] of Object.entries(MODES)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.mode = mode; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `${m.label} <kbd>${m.key}</kbd>`;
    b.setAttribute('data-explain', m.explain); b.setAttribute('data-explain-title', `${m.label} (${m.key})`); b.setAttribute('data-explain-mark', 'none');
    b.addEventListener('click', () => setMode(mode));
    modes.appendChild(b);
  }
  const toggle = document.createElement('div'); toggle.className = 'segmented r3d-toggle'; toggle.setAttribute('role', 'group'); toggle.setAttribute('aria-label', 'How the world is drawn');
  toggle.setAttribute('data-explain', 'How the world is drawn: in three dimensions with WebGL, or flat on a 2D canvas. The world and the brains are the same in both.'); toggle.setAttribute('data-explain-mark', 'none');
  for (const v of ['3D', '2D']) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = v; b.dataset.view = v;
    b.addEventListener('click', () => setOn(v === '3D'));
    toggle.appendChild(b);
  }
  const notice = document.createElement('span'); notice.className = 'r3d-notice'; notice.hidden = true;
  bar.append(notice, modes, toggle); wrap.appendChild(bar);
  const strips = document.createElement('canvas'); strips.className = 'r3d-strips r3d-only'; strips.hidden = true; wrap.appendChild(strips);
  const note = document.createElement('div'); note.className = 'r3d-note r3d-only'; note.hidden = true; wrap.appendChild(note);
  const speaking = document.createElement('img'); speaking.className = 'r3d-speaking r3d-only'; speaking.alt = 'It calls'; speaking.hidden = true; wrap.appendChild(speaking);
  const glyphImages = [0, 1, 2, 3].map((n) => glyphs[n].map.image.toDataURL());
  wrap.classList.add('r3d-ready');

  // -- state of the view ---------------------------------------------------------------------------
  const view = {
    on: false, mode: 'overview', uid: null, size: [1, 1], big: 1,
    over: { x: 12, z: -12, dist: 60, az: Math.PI / 4, el: 0.7, fit: 60 },
    zoom: { follow: 1, eyes: 1, rays: 1, map: 1 }, orbit: 0,
    from: null, t: 1, glide: 0.85, yaw: 0, yawFor: null, pose: null, lost: 0, shot: null, sc: null,
    ground: null, frames: [], gap: 200, last: null, rays: null, raysAt: 0, raysBusy: false,
    fps: { frames: 0, cpu: 0, since: performance.now(), value: 0, ms: 0 }, lastDraw: 0, formCount: [], forms: {},
  };
  const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), d: new THREE.Color(), e: new THREE.Color(), f: new THREE.Color(), v: new THREE.Vector3(), w: new THREE.Vector3() };
  const UP = new THREE.Vector3(0, 1, 0);
  const look = new THREE.Vector3();

  function setOn(on) {
    view.on = !!on && !lostContext;
    wrap.classList.toggle('r3d', view.on);
    for (const b of toggle.children) b.setAttribute('aria-pressed', String((b.dataset.view === '3D') === view.on));
    stored('wild.view', view.on ? '3d' : '2d');
    if (view.on) { const k = canvas.getContext('2d'); k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, canvas.width, canvas.height); resize(); }
    showModes();
  }
  function flash(text) { notice.textContent = text; notice.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { notice.hidden = true; }, 1800); }
  function setMode(mode) {
    if (!view.on) setOn(true);
    if (mode !== 'overview' && state.selected === null) { flash('Click an animal first'); return; }
    if (mode === view.mode && view.uid === state.selected) return;
    view.from = { pos: camera.position.clone(), look: look.clone(), fov: camera.fov }; view.t = 0; view.bigFrom = view.big; view.glide = 0.85;
    view.mode = mode; view.uid = state.selected; view.yawFor = null; if (mode === 'follow') view.orbit = 0;
    showModes();
  }
  function showModes() {
    const open = state.selected !== null && view.on;
    modes.hidden = !open;
    for (const b of modes.children) b.setAttribute('aria-pressed', String(b.dataset.mode === view.mode));
    strips.hidden = !(view.on && view.mode === 'rays');
    note.hidden = !(view.on && (view.mode === 'eyes' || view.mode === 'map' || view.mode === 'rays'));
  }

  // -- the ground, built once a world opens ---------------------------------------------------------
  function terrainOf(g) {  // the v2 map's kinds (0 sand, 1 grass, 2 forest, 3 rich, 4 water, row-major), else the grass map
    const t = g && g.kind ? g : (state.snapshot && state.snapshot.ground && state.snapshot.ground.kind ? state.snapshot.ground : null);
    if (t) return { cols: t.cols, rows: t.rows, cell: t.cell || 1, at: (i, j) => t.kind[j * t.cols + i] | 0 };
    return { cols: g.grass.length, rows: g.grass[0] ? g.grass[0].length : 0, cell: 1, at: (i, j) => (g.grass[i][j] ? 1 : 0) };
  }
  function buildGround(g) {
    statics.clear();
    const W = g.width, H = g.height;
    // the ground's texture: sand and tall grass with soft edges and grain
    const s = clamp(Math.floor(2048 / Math.max(W, H)), 8, 40);
    const tex = document.createElement('canvas'); tex.width = Math.ceil(W * s); tex.height = Math.ceil(H * s);
    const k = tex.getContext('2d');
    const T = terrainOf(g); const gw = T.cols, gh = T.rows;  // the ground's kinds: sand, grass, forest, rich, water
    const low = document.createElement('canvas'); low.width = gw; low.height = gh; const lk = low.getContext('2d'); const img = lk.createImageData(gw, gh);
    for (let i = 0; i < gw; i++) for (let j = 0; j < gh; j++) {
      const n = hash(i, j), o = ((gh - 1 - j) * gw + i) * 4; const kind = T.at(i, j);
      const c = kind === 1 ? [78 + n * 14, 112 + n * 16, 62 + n * 8] : kind === 2 ? [38 + n * 10, 62 + n * 12, 36 + n * 8] : kind === 3 ? [92 + n * 16, 158 + n * 18, 66 + n * 10]
        : kind === 4 ? [44 + n * 8, 100 + n * 12, 156 + n * 14] : [196 + n * 12, 172 + n * 12, 128 + n * 10];
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    lk.putImageData(img, 0, 0);
    k.imageSmoothingEnabled = true; k.filter = `blur(${Math.round(s * 0.35)}px)`;
    k.drawImage(low, -1, -1, tex.width + 2, tex.height + 2); k.filter = 'none';
    for (let n = 0; n < W * H * 30; n++) {  // grain
      const x = hash(n, 1) * tex.width, y = hash(n, 2) * tex.height, v = hash(n, 3);
      k.fillStyle = v > 0.5 ? 'rgba(255,255,240,.10)' : 'rgba(40,30,10,.10)';
      k.fillRect(x, y, 1 + v * 2, 1 + v * 2);
    }
    const map = new THREE.CanvasTexture(tex); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 }));
    ground.position.set(W / 2, 0, -H / 2); ground.receiveShadow = true; statics.add(ground);
    // the slab under it, and the low wall the eyes meet at the edge
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.8, H + 0.5), new THREE.MeshStandardMaterial({ color: 0x5c4c32, roughness: 1 }));
    slab.position.set(W / 2, -0.47, -H / 2); statics.add(slab);  // its top well below the ground: no flicker between the two
    const rim = new THREE.MeshStandardMaterial({ color: 0x3d4350, roughness: 0.9 });
    for (const [x, z, w, d] of [[W / 2, 0.12, W + 0.5, 0.25], [W / 2, -H - 0.12, W + 0.5, 0.25], [-0.12, -H / 2, 0.25, H], [W + 0.12, -H / 2, 0.25, H]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), rim); m.position.set(x, 0.15, z); m.castShadow = m.receiveShadow = true; statics.add(m);
    }
    // tall grass: tufts in every square metre of it
    const tufts = [];
    const trees = [];
    for (let i = 0; i < gw; i++) for (let j = 0; j < gh; j++) {
      const kind = T.at(i, j); const c = T.cell;
      if (kind === 1 || kind === 3) for (let t = 0; t < Math.round((kind === 3 ? 10 : 7) * c * c); t++) tufts.push([(i + hash(i, j, t)) * c, (j + hash(j, i, t + 9)) * c, hash(i + t, j), kind]);
      if (kind === 2) for (let t = 0; t < Math.max(1, Math.round(0.45 * c * c)); t++) if (hash(i * 3 + t, j * 5) < 0.75) trees.push([(i + 0.15 + 0.7 * hash(i, j, t + 3)) * c, (j + 0.15 + 0.7 * hash(j, i, t + 4)) * c, hash(i, j, t + 7)]);
    }
    const grass = new THREE.InstancedMesh(grassTuft(), M.grass, Math.max(1, tufts.length));
    tufts.forEach(([x, y, n, kind], i) => {
      tmp.q.setFromAxisAngle(UP, n * TAU); const h = (kind === 3 ? 0.28 : 0.2) + 0.18 * hash(x * 13, y * 7);
      tmp.m.compose(tmp.p.set(x, 0, -y), tmp.q, tmp.s.set(1.1, h, 1.1)); grass.setMatrixAt(i, tmp.m);
      grass.setColorAt(i, kind === 3 ? tmp.c.setHSL((100 + n * 18) / 360, 0.6, 0.44 + 0.1 * hash(n * 31, x)) : tmp.c.setHSL((96 + n * 22) / 360, 0.42, 0.36 + 0.1 * hash(n * 31, x)));
    });
    grass.count = tufts.length; grass.receiveShadow = true; statics.add(grass);
    if (trees.length) {  // a forest: dark trees, a trunk and a crown each
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 1 }), trees.length);
      const crown = new THREE.InstancedMesh(jittered(new THREE.IcosahedronGeometry(1, 1), 0.2, 6), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees.length);
      trees.forEach(([x, y, n], i) => {
        const h = 0.7 + 0.6 * n; tmp.m.compose(tmp.p.set(x, 0, -y), tmp.q.identity(), tmp.s.set(1, h, 1)); trunk.setMatrixAt(i, tmp.m);
        tmp.q.setFromAxisAngle(UP, n * TAU); tmp.m.compose(tmp.p.set(x, h + 0.35, -y), tmp.q, tmp.s.set(0.55 + 0.3 * n, 0.65 + 0.35 * n, 0.55 + 0.3 * n)); crown.setMatrixAt(i, tmp.m);
        crown.setColorAt(i, tmp.c.setHSL(0.3 + 0.05 * n, 0.45, 0.2 + 0.08 * n));
      });
      for (const m of [trunk, crown]) { m.castShadow = m.receiveShadow = true; statics.add(m); }
    }
    // the sun: shadows over the whole ground
    const R = Math.max(W, H) * 0.75 + 2;
    sun.position.set(W / 2 - 0.45 * R * 2, R * 2, -H / 2 + 0.35 * R * 2); sun.target.position.set(W / 2, 0, -H / 2);
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: R * 0.8, far: R * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    view.over.x = W / 2; view.over.z = -H / 2; view.frames = [];
    fitOverview();
    view.over.dist = view.over.fit;
  }

  function fitOverview() {  // the distance at which the whole slab fits the view
    const g = state.ground; if (!g) return;
    const o = view.over, W = g.width, H = g.height;
    const corners = [[0, 0], [W, 0], [0, H], [W, H]].flatMap(([x, y]) => [new THREE.Vector3(x, 0.3, -y), new THREE.Vector3(x, -0.8, -y)]);
    const cam = camera.clone(); cam.fov = 22; cam.aspect = view.size[0] / view.size[1]; cam.updateProjectionMatrix();
    let lo = 5, hi = 800;
    for (let it = 0; it < 30; it++) {
      const d = (lo + hi) / 2; overviewPose(cam.position, tmp.v, d, W / 2, -H / 2); cam.lookAt(tmp.v); cam.updateMatrixWorld();
      const fits = corners.every((c) => { const p = c.clone().project(cam); return Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.95; });
      if (fits) hi = d; else lo = d;
    }
    o.fit = hi;
  }
  function overviewPose(pos, target, dist, x, z) {
    const o = view.over;
    target.set(x, 0, z);
    pos.set(x + Math.sin(o.az) * Math.cos(o.el) * dist, Math.sin(o.el) * dist, z + Math.cos(o.az) * Math.cos(o.el) * dist);
  }

  // -- the animals between two world moments --------------------------------------------------------
  function take(now) {
    const snap = state.snapshot; if (!snap || snap === view.last) return;
    view.last = snap;
    const frames = view.frames; const top = frames[frames.length - 1];
    if (top && snap.tick === top.tick) { top.snap = snap; top.by = new Map(snap.animals.map((a) => [a.uid, a])); return; }
    if (top && snap.tick < top.tick) frames.length = 0;
    const at = state.snapshotAt && now - state.snapshotAt < 100 ? state.snapshotAt : now;
    if (top) view.gap = 0.8 * view.gap + 0.2 * clamp(at - top.at, 16, 1000);
    const by = new Map(); for (const a of snap.animals) by.set(a.uid, a);
    frames.push({ tick: snap.tick, at, snap, by });
    while (frames.length > 8) frames.shift();
  }
  const shown = [];  // the animals as drawn this frame: {a, x, y, h}
  function interpolate(now) {
    shown.length = 0;
    const frames = view.frames; if (!frames.length) return null;
    const rt = now - Math.min(view.gap * 1.15, 700);
    let i = frames.length - 1; while (i > 0 && frames[i - 1].at > rt) i--;
    const b = frames[i], a = i > 0 ? frames[i - 1] : null;
    const t = a && !state.fast ? clamp((rt - a.at) / Math.max(1, b.at - a.at), 0, 1) : 1;
    view.interp = { a, b, t };  // the same two moments for the herd
    if (state.hideBodies) return b.snap;  // a check's picture of the world without them
    for (const nb of b.snap.animals) {
      const na = a ? a.by.get(nb.uid) : null;
      if (!na || t >= 1) { shown.push({ a: nb, x: nb.x, y: nb.y, h: nb.heading }); continue; }
      shown.push({ a: nb, x: na.x + (nb.x - na.x) * t, y: na.y + (nb.y - na.y) * t, h: na.heading + wrapAngle(nb.heading - na.heading) * t });
    }
    return b.snap;
  }

  // -- drawing ---------------------------------------------------------------------------------------
  const hunterRed = new THREE.Color().setStyle('#7a1f22');
  function bodyColour(a, out) {
    if (a.beast) return out.setHSL(0.07, 0.45, 0.3);  // a beast of the herd: brown
    const sat = a.mind === 0 ? 0.62 : a.mind === 1 ? 0.3 : 0.08; const shade = shapeOf(a).shade;
    out.setHSL(((a.hue % 1) + 1) % 1, sat, a.sick ? 0.36 : shade !== null ? shade : 0.56);  // its look's shade
    return a.species === 1 ? out.lerp(hunterRed, 0.82) : out;  // a hunter: a darker red
  }
  function hearing(uid) {  // the open animal's hearing range, metres (its gene)
    const r = state.read; if (r && r.uid === uid && r.genes && r.genes.hearing) return r.genes.hearing;
    const g = (state.genes || []).find((v) => v.name === 'hearing'); return g ? g.start : 14;
  }
  // an animal's radius as the world has it (0.3 size, where it pushes bodies apart), so two bodies
  // drawn never pass through each other; a beast of the herd, which nothing pushes, larger in the overview
  function radius(a) { return 0.3 * a.size * (a.beast ? view.big : 1); }
  function part(layer, s, lx, ly, lz, sx, sy, sz, colour) {
    const c = Math.cos(s.h), n = Math.sin(s.h);
    tmp.p.set(s.x + lx * c + lz * n, ly, -s.y - lx * n + lz * c);
    tmp.q.setFromAxisAngle(UP, s.h); tmp.m.compose(tmp.p, tmp.q, tmp.s.set(sx, sy, sz));
    layer.put(tmp.m, colour);
  }
  function ground(layer, x, y, r, colour, alpha, arc = 1, width = 0.06, dashes = 0, lift = 0.03) {
    tmp.m.makeScale(r, 1, r); tmp.m.elements[12] = x; tmp.m.elements[13] = lift + rise(x, y); tmp.m.elements[14] = -y;
    layer.put(tmp.m, colour, alpha, arc, width >= r ? 0 : 1 - width / r, dashes);
  }
  const C = { white: new THREE.Color(1, 1, 1), gold: new THREE.Color().setStyle('#f2c14e'), ice: new THREE.Color().setStyle('#cfe4ff'),
    red: new THREE.Color().setStyle('#e5484d'), dim: new THREE.Color().setStyle('#e6e9f0'), dark: new THREE.Color(0, 0, 0),
    meat: new THREE.Color().setStyle('#8b3a2f'), stone: new THREE.Color().setStyle('#a9acb4'), stone2: new THREE.Color().setStyle('#8f939c'),
    hazard: new THREE.Color().setStyle('#c83c28'), hazardEdge: new THREE.Color().setStyle('#e65a3c'), pred: new THREE.Color().setStyle('#c0392b'),
    foot: new THREE.Color().setStyle('#3a3326'), plate: new THREE.Color().setStyle('#efe6cf'), shield: new THREE.Color().setStyle('#8fd0ff'),
    pink: new THREE.Color().setStyle('#ff8fb1'), nut: new THREE.Color().setStyle('#8a5a2b'), pit: new THREE.Color().setStyle('#1d1712'), pitFull: new THREE.Color().setStyle('#7a6a50') };

  // One body: its base frame (place, heading, a roll to tip over, a pitch about its middle, a scale),
  // then each part in that frame. `p` is its pose (motion.js), or null; `tip` and `sink` turn it
  // into a body that dies.
  const B = new THREE.Matrix4(), PM = new THREE.Matrix4(), QM = new THREE.Matrix4();
  function frameOf(x, y, h, r, pitch, roll, scale, drop) {
    B.makeTranslation(x, rise(x, y) - drop, -y); QM.makeRotationY(h); B.multiply(QM);
    if (roll) { QM.makeTranslation(0, 0.85 * r, 0); B.multiply(QM); QM.makeRotationX(roll); B.multiply(QM); QM.makeTranslation(0, -0.85 * r, 0); B.multiply(QM); }
    if (pitch) { QM.makeTranslation(0, 0.85 * r, 0); B.multiply(QM); QM.makeRotationZ(-pitch); B.multiply(QM); QM.makeTranslation(0, -0.85 * r, 0); B.multiply(QM); }
    if (scale !== 1) { QM.makeScale(scale, scale, scale); B.multiply(QM); }
  }
  function partOf(layer, lx, ly, lz, sx, sy, sz, colour) {
    PM.makeScale(sx, sy, sz); PM.setPosition(lx, ly, lz); tmp.m.multiplyMatrices(B, PM); layer.put(tmp.m, colour);
  }
  const flashHit = new THREE.Color(1, 1, 1), flashHurt = new THREE.Color().setStyle('#ff3b30');
  const flashDisplay = new THREE.Color().setStyle('#ffd76a'), flashSick = new THREE.Color().setStyle('#7fe05a'), glowPink = new THREE.Color().setStyle('#ffc2d9');
  const FEET = [[0.55, 0.6, 0], [0.55, -0.6, 0.5], [-0.55, 0.6, 0.5], [-0.55, -0.6, 0]];  // forward, side, step phase
  function partRot(layer, lx, ly, lz, rx, ry, rz, sx, sy, sz, colour) {  // a part turned within the body's frame
    QM.makeTranslation(lx, ly, lz); PM.copy(B).multiply(QM); tmp.q.setFromEuler(EU.set(rx, ry, rz)); QM.makeRotationFromQuaternion(tmp.q); PM.multiply(QM);
    QM.makeScale(sx, sy, sz); tmp.m.multiplyMatrices(PM, QM); layer.put(tmp.m, colour);
  }
  const EU = new THREE.Euler();
  const SPOTS = [[0.35, 0.45, 0.6], [-0.1, -0.5, 0.65], [-0.5, 0.3, 0.55], [0.05, 0.1, 0.95], [-0.35, -0.2, 0.85], [0.45, -0.35, 0.5], [-0.6, -0.4, 0.4], [0.2, 0.55, 0.35], [-0.25, 0.5, 0.45]];
  const FEET_BY = {  // [forward, side, step phase] by how many legs a body has, as shares of its axes
    2: [[0.05, 0.5, 0], [0.05, -0.5, 0.5]],
    4: [[0.48, 0.62, 0], [0.48, -0.62, 0.5], [-0.48, 0.62, 0.5], [-0.48, -0.62, 0]],
    6: [[0.55, 0.64, 0], [0.55, -0.64, 0.5], [0, 0.68, 0.5], [0, -0.68, 0], [-0.55, 0.64, 0], [-0.55, -0.64, 0.5]],
  };
  const pxAt = (x, y, z) => { tmp.w.set(x, z, -y); return 2 * tmp.w.distanceTo(camera.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, view.size[1]); };
  // A body's form (forms.js): the parts below are placed on the oval (the unit sphere scaled by the
  // axes) and `on` moves each to the same place on the body's own form.
  const P = [0, 0, 0]; let fForm = 0, fAx = 1, fAy = 1, fAz = 1, fCy = 0;
  function on(x, y, z) {
    const k = fForm > 1 ? surface(fForm, x, y, z) : 1;
    P[0] = x * k * fAx; P[1] = fCy + y * k * fAy; P[2] = z * k * fAz; return P;
  }
  function bodyAt(snap, a, x, y, h, p, tip, sink) {
    if (p && p.hidden) return;  // in its egg
    const sh = a.beast ? SHAPE_DEFAULT : shapeOf(a);  // its body, from its shape genes
    const form = a.beast ? 0 : sh.form || 0;
    const r = radius(a) / (a.beast ? 1 : Math.max(1, 1.15 * sh.length, 0.95 * sh.width)); const dead = tip > 0 || sink > 0;  // its longest axis within its reach
    let ax = 1.15 * r * sh.length, az = 0.95 * r * sh.width, ay = 0.85 * r * (0.8 + 0.2 * sh.width);
    if (form === 1) { ax = ay = az = Math.min(radius(a), 1.05 * (ax + ay + az) / 3); }  // a sphere: its three axes alike
    if (state.drawn && !dead && !a.beast) state.drawn.push([a.uid, x, y, Math.max(ax, az), p ? Math.hypot(p.dx, p.dy) + (p.fly ? 1 : 0) : 0]);  // a check's record: where it is drawn, how far it reaches
    if (!dead && !a.beast) view.formCount[form]++;
    const legH = sh.leg * 1.0 * r, cy = depth(form) * ay + legH;  // long legs raise it; its underside on them
    fForm = form; fAx = ax; fAy = ay; fAz = az; fCy = cy;
    const fine = r / pxAt(x, y, cy) > 4;  // close enough for its spots, stripes, fins and spikes
    const col = bodyColour(a, tmp.c);
    if (p && p.flash > 0) col.lerp(p.flashKind === 'hurt' ? flashHurt : p.flashKind === 'display' ? flashDisplay : p.flashKind === 'sick' ? flashSick : flashHit, 0.75 * p.flash);
    if (p && p.glow > 0) col.lerp(glowPink, 0.6 * p.glow * (0.7 + 0.3 * Math.sin(state.clock() / 90)));
    if (dead) col.lerp(C.dark, 0.35 + 0.25 * tip);
    const roll = dead ? Math.PI * (tip * tip * (3 - 2 * tip)) * (a.uid % 2 ? 1 : -1) : (p ? p.roll : 0);  // the dead roll onto their backs
    const pitch = dead ? 0 : (p ? p.pitch : 0) + motion.lean(a.holding);
    const scale = (p ? p.scale : 1) * (dead ? 1 - 0.5 * sink : 1);
    frameOf(x, y, h, r, pitch, roll, scale, dead ? sink * 0.9 * r : p ? p.sink * r - p.hop : 0);
    if (p && (p.sx !== 1 || p.sy !== 1)) { QM.makeScale(p.sx, p.sy, 1); B.multiply(QM); }  // squash and stretch
    partOf(BODIES[form], 0, cy, 0, ax, ay, az, col);
    const dc = tmp.d.copy(col).multiplyScalar(0.72);
    const c2 = sh.hue2 === null ? null : tmp.f.setHSL(sh.hue2, 0.65, 0.45);
    if (c2 && fine && sh.pattern === 1) for (const [sx2, sz2, sy2] of SPOTS.slice(0, 3 + Math.round(sh.density * 6))) {  // spots, as dense as its gene
      on(sx2, sy2, sz2 * 0.95 * Math.sqrt(Math.max(0.1, 1 - sx2 * sx2)));
      partOf(L.pattern, P[0], P[1], P[2], 0.17 * r, 0.06 * r + 0.08 * r * (1 - sy2), 0.17 * r, c2);
    }
    if (c2 && fine && sh.pattern >= 2) {  // stripes (thin, many) or bands (wide, few): round a round body, dotted on a flat-sided one
      const n2 = sh.pattern === 2 ? 3 + Math.round(sh.density * 3) : 2 + Math.round(sh.density); const wd = sh.pattern === 2 ? 0.06 : 0.16;
      for (let k = 0; k < n2; k++) {
        const f = -0.65 + 1.3 * (k + 0.5) / n2;
        if (ROUND.has(form)) { const [qy, qz] = girth(form, f); if (qy > 0) partOf(L.pattern, f * ax, cy, 0, wd * r, ay * qy * 1.04, az * qz * 1.04, c2); continue; }
        if (k >= 4) break;
        for (let j = 0; j < 7; j++) { const t = -1.45 + 2.9 * j / 6; on(f, Math.cos(t), Math.sin(t)); const d = 1.5 * wd * r + 0.05 * r; partOf(L.pattern, P[0], P[1], P[2], d, 0.6 * d, d, c2); }
      }
    }
    if (a.species === 1) {  // a hunter: a longer, sharper snout and two fangs
      on(0.97, -0.29, 0); const snx = P[0], sny = P[1];
      partOf(L.snout, snx, sny, 0, 0.5 * r, 0.24 * r, 0.27 * r, dc);
      for (const side of [1, -1]) partRot(L.crest, snx + 0.26 * r, sny - 0.12 * ay, side * 0.11 * r, Math.PI, 0, 0, 0.06 * r, 0.2 * r, 0.06 * r, C.white);
    } else { on(0.87, -0.27, 0); partOf(L.snout, P[0], P[1], 0, 0.36 * r, 0.32 * r, 0.36 * r, dc); }
    if (a.beast) for (const side of [1, -1]) partRot(L.crest, 0.75 * r, 1.45 * r, side * 0.35 * r, side * 0.7, 0, -0.5, 0.1 * r, 0.45 * r, 0.1 * r, C.plate);  // a beast's horns
    // the tail, wagging: a stub, long, fluffy at its end, or spiked
    const wag = p ? 0.7 * p.wag : 0; const tl = (sh.tail === 1 ? 1.5 : sh.tail === 0 ? 0.5 : 0.85) * r * (0.6 + 0.8 * sh.tailSize);
    on(-1, 0.12, 0); const tx = P[0] - 0.05 * r, ty = P[1];
    if (sh.tail >= 0) partRot(L.tail, tx - tl * 0.45 * Math.cos(wag), ty + (sh.tail === 1 ? 0.15 * r : 0), tl * 0.45 * Math.sin(wag), 0, wag, sh.tail === 1 ? -0.25 : 0, tl, sh.tail === 1 ? 0.35 * r : 0.55 * r, sh.tail === 1 ? 0.35 * r : 0.55 * r, dc);
    const tipX = tx - tl * 0.95 * Math.cos(wag), tipZ = tl * 0.95 * Math.sin(wag), tipY = ty + (sh.tail === 1 ? 0.35 * r : 0);
    if (sh.tail === 2) { const fr = 0.3 * r * (0.6 + 0.8 * sh.tailSize); partOf(L.cheek, tipX, tipY, tipZ, fr, fr * 0.9, fr, c2 || tmp.e.copy(col).lerp(C.white, 0.35)); }
    if (sh.tail === 3) for (let k = 0; k < 3; k++) partRot(L.crest, tipX, tipY, tipZ, (k - 1) * 0.9, 0, 0.9, 0.06 * r, 0.32 * r, 0.06 * r, C.plate);
    // legs and feet: two, four or six; long legs stand it up; the feet patter as it walks; each leg
    // meets the body's underside, drawn in under a narrow form
    const step = p ? p.step : -1, amp = p ? p.stepAmp : 0;
    const feet = FEET_BY[sh.legs] || FEET_BY[4]; const meet = legs(form, feet);
    feet.forEach(([fx, fz, ph], i) => {
      const [s, under] = meet[i];
      const w = step >= 0 ? Math.sin((step + ph) * TAU) : 0; let up = Math.max(0, w) * 0.28 * r * amp, fwd = (step >= 0 ? Math.cos((step + ph) * TAU) : 0) * (0.16 * r + 0.2 * legH) * amp;
      if (p && p.windmill) { const q = state.clock() / 55 + ph * TAU; up = 0.3 * r + Math.sin(q) * 0.3 * r; fwd = Math.cos(q) * 0.32 * r; }  // flung: the legs windmill
      const lx = s * fx * ax + fwd, lz = s * fz * az;
      partOf(L.foot, lx, 0.09 * r + up, lz, 0.2 * r, 0.11 * r, 0.16 * r, C.foot);
      if (legH > 0.05 * r || cy + under * ay > 0.45 * ay + 0.1 * r) { const top = cy + under * ay, bot = 0.12 * r + up; if (top > bot) partOf(L.leg, lx, (top + bot) / 2, lz, 0.13 * r, top - bot, 0.13 * r, dc); }
    });
    // ears: none, round, long or pointed
    const droop = p && p.ears < 0 ? -p.ears : 0, perk = p && p.ears > 0 ? p.ears : 0;  // ears down when hurt, up at a call
    if (sh.ear > 0) for (const side of [1, -1]) {
      on(0.55, 0.82, side * 0.4); const ex0 = P[0], ey0 = P[1], ez0 = P[2]; const k = 0.6 + 0.8 * sh.earSize;
      if (sh.ear === 1) partOf(L.cheek, ex0, ey0 + (0.08 - 0.14 * droop + 0.06 * perk) * r, ez0 + side * 0.08 * droop * r, 0.22 * r * k, 0.22 * r * k * (1 - 0.3 * droop), 0.08 * r * k + 0.06 * r, dc);
      else if (sh.ear === 2) partRot(L.cheek, ex0 - 0.05 * r, ey0 + 0.35 * r * k * (1 - 0.7 * droop), ez0 + side * (0.12 + 0.2 * droop) * r * k, -side * (0.35 + 1.3 * droop - 0.25 * perk), 0, 0.25, 0.11 * r, 0.42 * r * k, 0.11 * r, dc);  // long and floppy
      else partRot(L.crest, ex0, ey0 - 0.05 * droop * r, ez0, -side * (0.45 + 1.2 * droop - 0.3 * perk), 0, 0.1, 0.13 * r, 0.45 * r * k, 0.13 * r, dc);  // pointed
    }
    // horns, from none to big and curly: three segments, each bent further back
    if (sh.horn > 0.05) for (const side of [1, -1]) {
      on(0.62, 0.85, side * 0.3); let hx = P[0], hy = P[1], theta = -0.25; const hz = P[2]; const seg = 0.3 * r * (0.4 + 1.2 * sh.horn);
      for (let k = 0; k < 3; k++) {
        const dxh = -Math.sin(theta), dyh = Math.cos(theta);
        partRot(L.crest, hx, hy, hz + side * k * 0.06 * r, -side * 0.3, 0, theta, 0.11 * r * (1 - 0.22 * k) * (0.6 + 0.6 * sh.horn), seg, 0.11 * r * (1 - 0.22 * k) * (0.6 + 0.6 * sh.horn), C.plate);
        hx += dxh * seg * 0.9; hy += dyh * seg * 0.9; theta += 0.35 + 1.5 * sh.curl;
      }
    }
    // fins along the back, and spikes
    if (sh.crest > 0.05 && !sh.crestHead && fine) for (const f of [0.25, -0.1, -0.45]) { on(f, Math.sqrt(1 - f * f) * 0.9, 0); partRot(L.crest, P[0], P[1], 0, 0, 0, 0.35, 0.3 * r, 0.6 * r * sh.crest * (1 - Math.abs(f + 0.1)), 0.025 * r, c2 || dc); }  // fins along its back
    if (sh.crest > 0.05 && sh.crestHead) { on(0.5, 0.88, 0); const chx = P[0], chy = P[1]; for (let k = -1; k <= 1; k++) partRot(L.crest, chx - 0.08 * r * Math.abs(k), chy, k * 0.06 * r, k * 0.4, 0, 0.35, 0.08 * r, 0.75 * r * sh.crest, 0.04 * r, c2 || tmp.e.setHSL((a.hue + 0.5) % 1, 0.8, 0.55)); }  // a crest on its head
    if (fine && sh.spikes > 0.05) { const n2 = 2 + Math.round(sh.spikes * 5); for (let k = 0; k < n2; k++) { const f = 0.35 - 1.05 * k / Math.max(1, n2 - 1); on(f, Math.sqrt(Math.max(0, 1 - f * f)) * 0.95, 0); partRot(L.crest, P[0], P[1], 0, 0, 0, 0.2, 0.07 * r, 0.35 * r * (0.5 + sh.spikes), 0.07 * r, C.plate); } }
    // eyes, on long stalks if its genes say so
    const stalk = sh.stalks * 1.3 * r;
    if (!dead) for (const [face, , range] of a.eyes || []) {
      const er = r * (0.16 + 0.07 * clamp((range - 3) / 13, 0, 1)); const phi = 0.42;
      const dx = Math.cos(face) * Math.cos(phi), dy = Math.sin(phi), dz = -Math.sin(face) * Math.cos(phi);
      on(dx * 0.97, dy, dz * 0.98); let ex = P[0], ey = P[1], ez = P[2];
      if (stalk > 0.05 * r) { partOf(L.leg, ex, ey + stalk / 2, ez, 0.07 * r, stalk, 0.07 * r, dc); ey += stalk + er * 0.5; }
      const ek = p ? p.eyes : 'open';
      if (ek === 'closed') { partOf(L.pupil, ex, ey, ez, er * 1.05, er * 0.16, er * 1.05, null); continue; }  // shut
      // googly: big whites, a pupil that wobbles with the body; wide with alarm, narrowed under a
      // frown, half shut when smug, circling when dizzy
      const ew = ek === 'wide' || ek === 'dizzy' ? 1.3 : 1.12, eh = ek === 'narrow' ? 0.45 : ek === 'half' ? 0.62 : 1;
      partOf(L.eye, ex, ey, ez, er * ew, er * ew * eh, er * ew, null);
      let ox = 0, oy = 0; const tnow = state.clock();
      if (ek === 'dizzy') { ox = Math.cos(tnow / 90) * 0.38; oy = Math.sin(tnow / 90) * 0.38; } else if (p && p.jiggle > 0.02) { ox = Math.sin(tnow / 70 + a.uid) * 0.32 * p.jiggle; oy = Math.cos(tnow / 85 + a.uid) * 0.32 * p.jiggle; }
      const ps = (ek === 'wide' ? 0.32 : 0.5) * (ek === 'narrow' || ek === 'half' ? 0.8 : 1);
      partOf(L.pupil, ex + dx * er * 0.62 * ew, ey + dy * er * 0.62 * ew + (oy - (ek === 'half' ? 0.15 : 0)) * er, ez + dz * er * 0.62 * ew + ox * er, er * ps, er * ps * (eh < 1 ? 0.8 : 1), er * ps, null);
      if (ek === 'half') partOf(L.cheek, ex, ey + er * 0.42, ez, er * ew * 1.06, er * 0.55, er * ew * 1.06, col);  // a heavy lid
      if (ek === 'narrow') { const side = Math.sign(dz) || 1; partRot(L.xeye, ex, ey + er * 0.85, ez, Math.PI / 2 + side * 0.5, Math.atan2(-dz, dx), 0, 0.06 * r, er * 1.6, 0.06 * r, null); }  // a frown
    } else for (const [face] of a.eyes || []) {  // X eyes
      const er = r * 0.2; const phi = 0.42; const dx = Math.cos(face) * Math.cos(phi), dy = Math.sin(phi), dz = -Math.sin(face) * Math.cos(phi);
      on(dx * 1.01, dy * 1.01, dz * 1.02); const xx = P[0], xy = P[1] + stalk, xz = P[2];
      for (const k of [0.785, -0.785]) partRot(L.xeye, xx, xy, xz, k, Math.atan2(-dz, dx), 0, 0.05 * r, er * 1.6, 0.05 * r, null);
    }
    if (p && p.mouth > 0.05) { on(1.13, -0.34, 0); partOf(L.mouth, P[0], P[1], 0, 0.12 * r, 0.24 * r * p.mouth, 0.2 * r, null); }  // the jaw open
    if (p && p.cheeks > 0.05) for (const side of [1, -1]) { on(0.8, -0.29, side * 0.38); partOf(L.cheek, P[0], P[1], P[2], 0.22 * r * p.cheeks, 0.2 * r * p.cheeks, 0.22 * r * p.cheeks, tmp.e.copy(col).lerp(C.white, 0.25)); }
    if (p && p.blush > 0.02) for (const side of [1, -1]) { on(0.82, -0.12, side * 0.6); partOf(L.cheek, P[0], P[1], P[2], 0.15 * r, 0.09 * r, 0.15 * r, tmp.e.copy(col).lerp(C.pink, 0.4 + 0.6 * p.blush)); }  // a blush
    if (p && p.crest > 0) { on(0.35, 0.71, 0); const fx0 = P[0], fy0 = P[1]; for (let k = -2; k <= 2; k++) partRot(L.crest, fx0, fy0, 0, k * 0.32, 0, 0.25, 0.09 * r, 0.75 * r * p.crest, 0.09 * r, tmp.e.setHSL((a.hue + 0.15 + k * 0.05 + 1) % 1, 0.9, 0.6)); }  // a raised fan
    if (p && p.spikes > 0) for (let k = 0; k < 4; k++) { on(0.3 - 0.28 * k, 0.76, 0); partRot(L.crest, P[0], P[1] - 0.05 * r * Math.abs(k - 1.5), 0, 0, 0, 0.35, 0.16 * r, 0.42 * r * p.spikes, 0.06 * r, C.plate); }  // plates up
    if (p && p.shield > 0) partOf(L.shield, 0, cy, 0, 1.48 * ax, 1.65 * ay, 1.7 * az, tmp.e.copy(C.shield).lerp(C.white, p.shieldFlash || 0));
    if (p && p.kick >= 0) {  // a back leg flicks out, big
      const swing = -1.9 * Math.sin(Math.PI * p.kick); const len = 0.7 * r + legH;
      on(-0.39, -0.62, 0.34); QM.makeTranslation(P[0], P[1], P[2]); PM.copy(B).multiply(QM); QM.makeRotationZ(swing); PM.multiply(QM);
      QM.makeScale(0.13 * r, len, 0.13 * r); QM.setPosition(0, -len / 2, 0); tmp.m.multiplyMatrices(PM, QM); L.leg.put(tmp.m, dc);
    }
    if (dead) {  // stiff legs, up once it lies on its back
      feet.forEach(([fx, fz], i) => {
        const len = (0.5 * r + legH) * Math.min(1, tip * 1.5); if (len <= 0) return;
        const [s, under] = meet[i];
        partOf(L.leg, s * fx * ax, cy + (under - 0.3) * ay - len / 2, s * fz * az, 0.12 * r, len, 0.12 * r, dc);
      });
      return;
    }
    if (a.holding < 0) return;
    const lifting = p && p.lift >= 0 && p.liftFrom;
    const bob = p && p.step >= 0 ? 0.05 * r * Math.sin(p.step * TAU * 2) : 0;  // what it carries bobs as it walks
    on(1.2, -0.35, 0); const hxm = P[0], hym = P[1];
    if (a.holding === 0 || a.holding === 1 || a.holding === 4) {
      const c = a.holding === 0 ? heldBerryColour(snap, { x, y }) : a.holding === 4 ? C.nut : C.meat; const q = a.holding === 1 ? 0.13 : 0.09;
      if (lifting) liftItem(L.held, p, hxm + q * 0.5, hym, q * (a.holding === 1 ? 1.4 : 1), q * 0.8, q, c);
      else partOf(L.held, hxm + q * 0.5, hym + bob, 0, q * (a.holding === 1 ? 1.4 : 1), q * 0.8, q, c);
    } else {
      const q = a.holding === 2 ? 0.17 : 0.3; const c = a.holding === 2 ? C.stone : C.stone2;
      if (lifting) liftItem(L.heldStone, p, hxm + q * 0.6, hym, q, q * 0.8, q, c);
      else partOf(L.heldStone, hxm + q * 0.6, hym + bob, 0, q, q * 0.8, q, c);
    }
  }
  function liftItem(layer, p, lx, ly, sx, sy, sz, colour) {  // a grabbed item rises from the ground to the snout
    tmp.v.set(lx, ly, 0).applyMatrix4(B); const t = p.lift * p.lift * (3 - 2 * p.lift);
    tmp.p.set(p.liftFrom[0] + (tmp.v.x - p.liftFrom[0]) * t, sy * 0.5 + (tmp.v.y - sy * 0.5) * t + 0.45 * Math.sin(Math.PI * t), -p.liftFrom[1] + (tmp.v.z + p.liftFrom[1]) * t);  // up in an arc, spinning
    tmp.q.setFromAxisAngle(UP, p.lift * 9); tmp.m.compose(tmp.p, tmp.q, tmp.s.set(sx, sy, sz)); layer.put(tmp.m, colour);
  }

  function drawWorld(snap, now, mo) {
    const g = state.ground;
    const sel = state.selected; const inside = view.on && view.mode === 'eyes' && view.t >= 0.7;
    const hidden = inside ? sel : null;
    // the animals, each in its pose of this frame (motion.js: a dip to eat, a lean under a load, a
    // lunge, a knock and a flash when bitten, a pop at birth, two bodies that face to court), and
    // the bodies of the dead as they tip over
    const n = shown.length; const ghosts = mo.ghosts;
    const herd = beasts(snap, now); const m = n + ghosts.length + herd.length;
    for (const k of ['body', 'snout', 'tail', 'held', 'heldStone', 'mouth', 'shield']) L[k].begin(m);
    for (const layer of BODY_LAYERS) layer.begin(m);
    view.formCount = FORMS.map(() => 0);
    for (const k of ['eye', 'pupil']) L[k].begin(m * 4);
    L.leg.begin(m * 12); L.foot.begin(m * 6); L.pattern.begin(m * 30);
    L.cheek.begin(m * 14); L.crest.begin(m * 30); L.xeye.begin(m * 12);
    for (const s of shown) {
      const a = s.a; if (a.uid === hidden) continue;
      const p = mo.pose(a.uid);
      const fx = p && p.fly ? p.fly[0] : s.x + (p ? p.dx : 0), fy = p && p.fly ? p.fly[1] : s.y + (p ? p.dy : 0);  // a flung body where it flies
      bodyAt(snap, a, fx, fy, motion.heading(p, s.h), p, 0, 0);
    }
    for (const g2 of ghosts) if (g2.type === 'body') bodyAt(snap, g2.a, g2.x, g2.y, g2.h, null, g2.tip, g2.sink);
    for (const bst of herd) bodyAt(snap, bst.a, bst.x, bst.y, bst.h, bst.p, 0, 0);
    for (const g2 of ghosts) if (g2.type === 'beast') bodyAt(snap, beastBody(snap, -999), g2.x, g2.y, g2.h, null, g2.tip, g2.sink);  // a felled beast topples
    for (const k of ['body', 'snout', 'tail', 'held', 'heldStone', 'eye', 'pupil', 'leg', 'foot', 'mouth', 'cheek', 'crest', 'xeye', 'shield', 'pattern']) L[k].end();
    for (const layer of BODY_LAYERS) if (layer !== L.body) layer.end();
    view.forms = Object.fromEntries(FORMS.map((f, i) => [f, view.formCount[i]]).filter(([, n]) => n > 0));
    drawBits(mo, snap); drawRims();
    // passing things: food that shrinks as it is eaten, an item that falls or flies
    L.fx.begin(ghosts.length); L.fxStone.begin(ghosts.length); L.flying.begin(ghosts.length);
    for (const g2 of ghosts) if (g2.type === 'plant') {  // a plant torn up, tumbling to where it lands
      tmp.q.setFromAxisAngle(tmp.v.set(1, 0.4, 0.3).normalize(), g2.spin); tmp.m.compose(tmp.p.set(g2.x, g2.z + 0.2, -g2.y), tmp.q, tmp.s.set(0.24, 0.2, 0.24)); L.flying.put(tmp.m, tmp.c.setHSL(0.15, 0.25, 0.38));
    }
    L.flying.end();
    for (const g2 of ghosts) {
      if (g2.type === 'food') {
        const k = Math.max(0.001, g2.size);
        if (g2.kind === 'meat') { tmp.m.compose(tmp.p.set(g2.x, g2.z, -g2.y), tmp.q.identity(), tmp.s.set(0.2 * k, 0.1 * k, 0.14 * k)); L.fx.put(tmp.m, C.meat); }
        else { tmp.m.compose(tmp.p.set(g2.x, g2.z + 0.05, -g2.y), tmp.q.identity(), tmp.s.setScalar(0.1 * k)); L.fx.put(tmp.m, tmp.c.setHSL(g2.hue, 0.85, 0.58)); }
      } else if (g2.type === 'item') {
        tmp.q.setFromAxisAngle(UP, g2.spin || 0);
        if (g2.kind === 0) { tmp.m.compose(tmp.p.set(g2.x, g2.z + 0.08, -g2.y), tmp.q, tmp.s.setScalar(0.085)); L.fx.put(tmp.m, tmp.c.setHSL(g2.hue >= 0 ? g2.hue : 0.62, 0.85, 0.58)); }
        else if (g2.kind === 1) { tmp.m.compose(tmp.p.set(g2.x, g2.z + 0.06, -g2.y), tmp.q, tmp.s.set(0.17, 0.08, 0.12)); L.fx.put(tmp.m, C.meat); }
        else if (g2.kind === 4) { tmp.m.compose(tmp.p.set(g2.x, g2.z + 0.08, -g2.y), tmp.q, tmp.s.set(0.1, 0.085, 0.1)); L.fx.put(tmp.m, C.nut); }
        else { const q = g2.kind === 2 ? 0.2 : 0.45; tmp.m.compose(tmp.p.set(g2.x, g2.z + q * 0.5, -g2.y), tmp.q, tmp.s.set(q, q * 0.75, q * 0.95)); L.fxStone.put(tmp.m, g2.kind === 2 ? C.stone : C.stone2); }
      }
    }
    L.fx.end(); L.fxStone.end();

    // rings on the ground: energy, the open animal, a learner's arousal, a frozen twin
    const rings = L.rings; const calls = state.rings || []; const extra = snap.extra || {};
    rings.begin(n * 6 + 300 + calls.length * 4 + (state.heard || []).length + (extra.hazards || []).length * 2 + mo.ghosts.length + (snap.pits || []).length + 8);
    for (const s of shown) {
      const a = s.a, r = radius(a);
      if (a.uid === sel) ground(rings, s.x, s.y, Math.max(0.42, r * 1.9), C.white, 0.95, 1, 0.05);
      if (a.uid === sel && !state.hideHearing && view.mode !== 'eyes') ground(rings, s.x, s.y, a.hearing || hearing(a.uid), C.white, 0.3, 1, 0.045, 64);  // its hearing range (H)
      if (a.uid === hidden) continue;
      ground(rings, s.x, s.y, r * 1.38, a.energy > 0.3 ? C.dim : C.red, a.energy > 0.3 ? 0.55 : 0.9, Math.max(0.02, a.energy), 0.045);
      if (a.mind === 0 && a.mode === 'aroused') ground(rings, s.x, s.y, r * 1.62, C.gold, 0.9, 1, 0.05);
      if (a.mind === 1) ground(rings, s.x, s.y, r * 1.62, C.ice, 0.8, 1, 0.04, 14);
      const cl = view.mode === 'overview' || view.mode === 'scene' ? cladeOf(a) : null; if (cl !== null) { tmp.c.setHSL(cladeHue(cl, view.clades), 0.8, 0.6); ground(rings, s.x, s.y, r * 1.95, tmp.c, 0.45, 1, 0.07); }  // its species, a faint tint ring
    }
    // calls: a ring a note, spreading from the caller
    state.rings = calls.filter((c) => now - c.at < 1800);
    for (const c of state.rings) {
      c.notes.forEach((note, k) => {
        const age = (now - c.at) / 1000 - k * 0.2; if (age < 0 || age > 1) return;
        tmp.c.setHSL((40 + note * 45) / 360, 0.9, 0.68);
        ground(rings, c.x, c.y, 0.6 + age * 6 * c.loud, tmp.c, 0.75 * (1 - age), 1, 0.08, 0, 0.05);
      });
    }
    for (const h of state.heard || []) if (now - h.at < 3500) {
      const s = shown.find((v) => v.a.uid === h.uid); if (s) ground(rings, s.x, s.y, 0.85, C.white, 0.9, 1, 0.06);
    }
    const tw = (snap.extra || {}).tornado; const tp = tornadoNow(snap);  // the tornado's wind on the ground, as dust
    if (tw && tp > 0) { tmp.c.setStyle('#8a7558'); ground(rings, tw.x, tw.y, tw.radius, tmp.c, 0.3 * tp, 1, tw.radius + 1, 0, 0.02); ground(rings, tw.x, tw.y, tw.radius * 1.1, tmp.c, 0.55 * tp, 1, 0.14, 18, 0.025); }
    for (const g2 of mo.ghosts) if (g2.type === 'shadow') ground(rings, g2.x, g2.y, g2.r, C.dark, 0.25 + 0.4 * Math.min(1, g2.t / 0.7), 1, g2.r + 1, 0, 0.02);  // a falling stone's shadow
    for (const s of shown) { const p = mo.pose(s.a.uid); if (p && p.glow > 0) ground(rings, s.x, s.y, radius(s.a) * 2.1, C.pink, 0.8 * p.glow, 1, 0.08); }  // the glow after mating
    const ex = snap.extra || {};
    if (ex.herd_route && ex.herd_route.length > 1) {  // the herd's trodden path, faint
      tmp.c.setStyle('#6f5a3e'); const route = ex.herd_route;
      for (let i = 1; i < route.length; i++) { const [x0, y0] = route[i - 1], [x1, y1] = route[i]; const d = Math.hypot(x1 - x0, y1 - y0); const n2 = Math.max(1, Math.floor(d / 0.7));
        for (let k = 0; k < n2; k++) { const f = k / n2; const px = x0 + (x1 - x0) * f, py = y0 + (y1 - y0) * f; if (px < 0.4 || py < 0.4 || px > state.ground.width - 0.4 || py > state.ground.height - 0.4) continue; ground(rings, px, py, 0.42, tmp.c, 0.16, 1, 1, 0, 0.011); } }  // clipped to the ground
    }
    for (const [hx, hy] of ex.herd || []) { const fade = herdEdge(hx, hy, state.ground.width, state.ground.height).fade; if (fade > 0) { tmp.c.setStyle('#cbb48c'); ground(rings, hx, hy, (ex.herd_radius || 0.8) * 2.2, tmp.c, 0.16 * fade, 1, 5, 0, 0.013); } }  // dust under a beast on the ground only
    for (const [px, py, full] of snap.pits || []) ground(rings, px, py, 0.32, full ? C.pitFull : C.pit, full ? 0.6 : 0.85, 1, 1, 0, 0.012);  // pits
    for (const g2 of mo.ghosts) {  // a pulse between two that court, a ring where one is born
      if (g2.type === 'pulse') { tmp.c.setStyle('#ff8fb1'); ground(rings, g2.x, g2.y, 0.25 + 0.45 * g2.t, tmp.c, 0.75 * (1 - g2.t), 1, 0.05, 0, 0.04); }
      else if (g2.type === 'spark' && g2.ring) { tmp.c.setStyle(g2.colour); ground(rings, g2.x, g2.y, 0.15 + 0.8 * g2.t, tmp.c, 0.9 * (1 - g2.t), 1, 0.06, 0, 0.05); }
    }
    for (const [hx, hy, hr] of extra.hazards || []) { ground(rings, hx, hy, hr, C.hazard, 0.22, 1, hr + 1, 0, 0.02); ground(rings, hx, hy, hr, C.hazardEdge, 0.6, 1, 0.06, 0, 0.025); }
    rings.end();

    // the speaking glyph over whoever sounds a call, and a heart over a courting body
    sprites.begin();
    const perPx = (d) => 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, view.size[1]);
    let selfCalling = -1;
    for (const s of shown) {
      const a = s.a; const r = radius(a);
      const said = window.wildTalking ? window.wildTalking(a.uid) : null;
      if (said && a.uid !== hidden) {  // the word spelled out in a bubble over the talker
        tmp.v.set(s.x, 1.9 * r + 0.42, -s.y); const d = tmp.v.distanceTo(camera.position);
        const m = sprites.material(`w${said.spelled}`, () => wordTexture(said.spelled));
        const size = clamp(30 * perPx(d), 0.4, 1.4); const age = (now - said.at) / said.lasts;
        sprites.put(m, s.x, 1.9 * r + 0.3 + 0.5 * size, -s.y, size, age > 0.75 ? (1 - age) / 0.25 : 1, m.map.userData.aspect || 2);
        state.bubbles = state.bubbles || []; state.bubbles.push(said.spelled); if (state.bubbles.length > 50) state.bubbles.shift();
        if (a.calling >= 0 && a.uid === hidden) selfCalling = a.calling;
        continue;
      }
      const talk = state.talk && state.talk.get(a.uid);
      if (a.calling >= 0 && (a.uid === hidden || (talk && now - talk.at < talk.lasts))) {  // only a talker the open animal hears
        if (a.uid === hidden) { selfCalling = a.calling; continue; }
        tmp.v.set(s.x, 1.9 * r + 0.42, -s.y); const d = tmp.v.distanceTo(camera.position);
        sprites.put(glyphs[a.calling % 4], s.x, 1.9 * r + 0.25 + 0.5 * clamp(26 * perPx(d), 0.45, 1.6), -s.y, clamp(26 * perPx(d), 0.45, 1.6));
      }
    }
    // hearts rising between two that court, sparks where a bite lands and where one is born
    for (const g2 of mo.ghosts) {
      if (g2.type === 'heart') { tmp.v.set(g2.x, g2.z, -g2.y); const d = tmp.v.distanceTo(camera.position); sprites.put(heart, g2.x, g2.z, -g2.y, clamp(15 * perPx(d), 0.18, 0.6), 1 - g2.t); }
      else if (g2.type === 'spark' && !g2.ring) { const gl = g2.glyph || '✶'; const m = sprites.material(`t${gl}${g2.colour}`, () => textTexture(gl, g2.colour)); tmp.v.set(g2.x, 0.5, -g2.y); const d = tmp.v.distanceTo(camera.position); sprites.put(m, g2.x, 0.45 + 0.2 * g2.t, -g2.y, clamp((14 + 18 * g2.t) * perPx(d), 0.2, 1), 1 - g2.t); }
    }
    state.pops = (state.pops || []).filter((p) => now - p.at < 900);  // the events show as animations (motion.js)
    // damage numbers and health bars over the hurt
    for (const t of mo.texts) {
      const comic = t.style === 'comic'; const m = sprites.material(`${comic ? 'c' : 'n'}${t.text}${t.colour}`, () => (comic ? comicTexture(t.text, t.colour) : numberTexture(t.text, t.colour)));
      tmp.v.set(t.x, t.z, -t.y); const d = tmp.v.distanceTo(camera.position); sprites.put(m, t.x, t.z, -t.y, Math.max(t.size, (comic ? 24 : 16) * perPx(d)), t.alpha, comic ? 2.4 : 2);
    }
    for (const b of mo.bars) { const k = Math.round(clamp(b.value, 0, 1) * 10); const m = sprites.material(`bar${k}`, () => barTexture(k)); tmp.v.set(b.x, b.z, -b.y); const d = tmp.v.distanceTo(camera.position); sprites.put(m, b.x, b.z, -b.y, Math.max(0.1, 5 * perPx(d)), b.alpha, 5); }
    drawIcons(mo, snap, perPx);
    drawSigns(snap, mo, perPx);  // its sprites, then the pool's end
    speaking.hidden = selfCalling < 0;
    if (selfCalling >= 0) speaking.src = glyphImages[selfCalling % 4];

    // plants, rocks, loose things, carcasses (they change with the world's moments, not with frames)
    const hiding = mo.hides.length > 0 || mo.plants.length > 0;  // things in flight are drawn as they move, not where they land
    if (view.drawnSnap !== snap || view.drawnGround !== g || hiding || view.hid) { view.drawnSnap = snap; view.drawnGround = g; view.hid = hiding; drawThings(snap, g, mo.hides, mo.plants); }
  }

  function heldBerryColour(snap, s) {
    let best = null, bd = 1.5;
    for (const [kind, x, y, hue, held] of snap.items || []) if (held && kind === 0) { const d = Math.hypot(x - s.x, y - s.y); if (d < bd) { bd = d; best = hue; } }
    return tmp.c.setHSL(best === null ? 0.62 : best, 0.85, 0.6);
  }

  // The herd's beasts: big and brown, walking their route with a slow gait, between two moments.
  const beastPose = new Map();
  function beastBody(snap, i) {
    const hr = ((snap.extra || {}).herd_radius) || 0.8;
    return { uid: -100 - i, beast: true, size: hr / 0.3, hue: 0.07, mind: 2, energy: 1, holding: -1, action: 'walk', eyes: [[0.5, 1, 8], [-0.5, 1, 8]] };
  }
  function beasts(snap, now) {
    const it = view.interp || {}; const now2 = (it.b && it.b.snap.extra && it.b.snap.extra.herd) || (snap.extra || {}).herd || [];
    const before = (it.a && it.a.snap.extra && it.a.snap.extra.herd) || null; const t = it.t ?? 1;
    const g = state.ground || { width: 1e9, height: 1e9 }; view.rims = [];
    return now2.map(([x, y, h], i) => {
      const w = before && before[i] && Math.hypot(before[i][0] - x, before[i][1] - y) < 2 ? before[i] : null;
      const bx = w ? w[0] + (x - w[0]) * t : x, by = w ? w[1] + (y - w[1]) * t : y, bh = w ? w[2] + wrapAngle(h - w[2]) * t : h;
      const edge = herdEdge(bx, by, g.width, g.height); if (edge.rim) view.rims.push(edge.rim);
      if (edge.fade <= 0) return null;  // beyond the ground: nothing in the void
      let p = beastPose.get(i); if (!p) { p = { dx: 0, dy: 0, face: null, pitch: 0, roll: 0, scale: 1, sx: 1, sy: 1, flash: 0, flashKind: '', glow: 0, kick: -1, lift: -1, liftFrom: null, hop: 0, sink: 0, fly: null, step: 0, stepAmp: 1, mouth: 0, cheeks: 0, eyes: 'open', crest: 0, spikes: 0, hidden: false, wag: 0, shield: 0, shieldFlash: 0, badge: -1 }; beastPose.set(i, p); }
      p.step = ((now / 520) + i * 0.27) % 1; p.roll = 0.05 * Math.sin(p.step * TAU); p.hop = 0.04 * Math.abs(Math.sin(p.step * TAU)); p.wag = 0.4 * Math.sin(now / 400 + i);  // a heavy gait
      p.scale = 0.35 + 0.65 * edge.fade;  // fading in as it steps onto the ground
      return { a: beastBody(snap, i), x: bx, y: by, h: bh, p };
    }).filter(Boolean);
  }

  // a small arrow on the rim where the herd's hoofbeats come from
  const arrowShape = new THREE.Shape([new THREE.Vector2(0.45, 0), new THREE.Vector2(-0.15, 0.3), new THREE.Vector2(-0.05, 0), new THREE.Vector2(-0.15, -0.3)]);
  const rimArrows = new Layer(world, new THREE.ShapeGeometry(arrowShape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }), { color: false, order: 20 });
  function drawRims() {
    const rims = view.rims || []; rimArrows.begin(rims.length);
    for (const r of rims) {
      const k = 0.6 + 0.6 * r.strength; const pulse = 1 + 0.12 * Math.sin(state.clock() / 160);
      tmp.q.setFromAxisAngle(UP, r.angle); tmp.m.compose(tmp.p.set(r.x + Math.cos(r.angle) * 0.6, 0.12, -(r.y + Math.sin(r.angle) * 0.6)), tmp.q, tmp.s.set(k * pulse * 1.3, 1, k * pulse * 1.3)); rimArrows.put(tmp.m, null);
    }
    rimArrows.end();
  }

  // little bits (dust, crumbs, sweat, a bite's swoosh, a kicked stone's trail), eggs, the hunters
  function drawBits(mo, snap) {
    const bits = mo.bits; const preds = (snap.extra || {}).predators || [];
    // a kicked stone the world flies: a trail from where it was a moment ago
    const items = snap.items || [];
    if (view.itemSnap !== snap) { view.itemBefore = view.itemNow; view.itemNow = items.map((i) => [i[1], i[2]]); view.itemSnap = snap; }
    const before = view.itemBefore;
    L.bit.begin(bits.length + 64 + preds.length * 2);
    for (const b of bits) { tmp.m.compose(tmp.p.set(b.x, b.z, -b.y), tmp.q.identity(), tmp.s.setScalar(Math.max(0.005, b.r))); L.bit.put(tmp.m, tmp.c.setStyle(b.colour)); }
    if (before) items.forEach((it, i) => {
      if (!it[5] || !before[i]) return; const [x0, y0] = before[i];
      for (let k = 1; k <= 5; k++) { const f = k / 6; tmp.m.compose(tmp.p.set(x0 + (it[1] - x0) * f, 0.35, -(y0 + (it[2] - y0) * f)), tmp.q.identity(), tmp.s.setScalar(0.02 + 0.03 * f)); L.bit.put(tmp.m, C.white); }
    });
    // the hunters: lying in wait in tall grass only their eyes show; a pounce is a big leap
    const g = state.ground; const pounce = new Map(); for (const g2 of mo.ghosts) if (g2.type === 'pounce') pounce.set(g2.index, g2.hop);
    if (view.predSnap !== snap) { view.predPrev = view.predCur; view.predCur = preds.map(([x, y]) => [x, y]); view.predSnap = snap; }
    L.predators.begin(preds.length);
    preds.forEach(([x, y, h], i) => {
      const was = view.predPrev && view.predPrev[i]; const still = was && Math.hypot(was[0] - x, was[1] - y) < 0.01;
      const grass = g && g.grass[Math.floor(x)] && g.grass[Math.floor(x)][Math.floor(y)];
      const hop = pounce.get(i) || 0;
      if (still && grass && !hop) {  // only two eyes over the grass
        for (const side of [-1, 1]) { tmp.m.compose(tmp.p.set(x + Math.cos(h) * 0.3 - Math.sin(h) * side * 0.12, 0.33, -(y + Math.sin(h) * 0.3 + Math.cos(h) * side * 0.12)), tmp.q.identity(), tmp.s.setScalar(0.06)); L.bit.put(tmp.m, tmp.c.setStyle('#ffe14a')); }
        return;
      }
      tmp.q.setFromAxisAngle(UP, h); tmp.m.compose(tmp.p.set(x, 0.35 + hop, -y), tmp.q, tmp.s.set(0.9, 0.8 + 0.3 * hop, 0.8)); L.predators.put(tmp.m, C.pred);
    });
    L.predators.end(); L.bit.end();
    // eggs: one wobbles, then cracks in two
    L.egg.begin(mo.eggs.length * 2);
    for (const e of mo.eggs) {
      const r = e.r;
      if (e.crack <= 0) { tmp.q.setFromAxisAngle(tmp.v.set(1, 0, 0), e.wobble); tmp.m.compose(tmp.p.set(e.x, r, -e.y), tmp.q, tmp.s.set(0.75 * r, r, 0.75 * r)); L.egg.put(tmp.m, null); continue; }
      tmp.q.identity(); tmp.m.compose(tmp.p.set(e.x, 0.4 * r, -e.y), tmp.q, tmp.s.set(0.75 * r, 0.45 * r, 0.75 * r)); L.egg.put(tmp.m, null);
      tmp.q.setFromAxisAngle(tmp.v.set(1, 0, 0), 1.2 * e.crack); tmp.m.compose(tmp.p.set(e.x + 0.3 * e.crack, 1.3 * r + 0.5 * e.crack, -e.y), tmp.q, tmp.s.set(0.75 * r, 0.45 * r, 0.75 * r)); L.egg.put(tmp.m, null);
    }
    L.egg.end();
  }
  // icons from the atlas (hearts, stars, z's, drops, a ghost, confetti) and the action badges, in one draw
  const ICONS = 1500; const iconGeo = new THREE.PlaneGeometry(1, 1); const iconAttr = new THREE.InstancedBufferAttribute(new Float32Array(ICONS * 4), 4);
  iconAttr.setUsage(THREE.DynamicDrawUsage); iconGeo.setAttribute('iIcon', iconAttr);
  const iconTex = new THREE.CanvasTexture(iconAtlas()); iconTex.colorSpace = THREE.SRGBColorSpace;
  const iconMesh = new THREE.InstancedMesh(iconGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: { uMap: { value: iconTex } },
    vertexShader: `attribute vec4 iIcon; varying vec2 vUv; varying float vA; varying vec3 vC;
      void main() {
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float r = iIcon.w; vec2 q = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy;
        c.xy += q * iIcon.y; gl_Position = projectionMatrix * c;
        vec2 cell = vec2(mod(iIcon.x, 8.0), floor(iIcon.x / 8.0));
        vUv = vec2((cell.x + uv.x) / 8.0, 1.0 - (cell.y + 1.0 - uv.y) / 8.0); vA = iIcon.z;
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
      }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vA; varying vec3 vC;
      void main() { vec4 t = texture2D(uMap, vUv); if (t.a * vA < 0.02) discard; gl_FragColor = vec4(t.rgb * vC, t.a * vA);
        #include <colorspace_fragment>
      }`,
  }), ICONS);
  iconMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); iconMesh.setColorAt(0, new THREE.Color(1, 1, 1)); iconMesh.frustumCulled = false; iconMesh.renderOrder = 40; iconMesh.count = 0; scene.add(iconMesh);
  function drawIcons(mo, snap, perPx) {
    let n = 0; const q = iconAttr.array;
    const put = (cell, x, y, z, size, alpha, rot, colour, minPx) => {
      if (n >= ICONS) return; tmp.v.set(x, z, -y); const d = tmp.v.distanceTo(camera.position);
      tmp.m.makeTranslation(x, z, -y); iconMesh.setMatrixAt(n, tmp.m); iconMesh.setColorAt(n, colour ? tmp.c.setStyle(colour) : C.white);
      q[n * 4] = cell; q[n * 4 + 1] = Math.max(size, minPx * perPx(d)); q[n * 4 + 2] = alpha; q[n * 4 + 3] = rot; n++;
    };
    for (const i of mo.icons) put(i.cell, i.x, i.y, i.z, i.size, i.alpha, i.rot, i.colour, 12);
    const badges = state.badges ?? ((view.mode === 'overview' || view.mode === 'map') && shown.length <= 150);  // on by default from above, unless a crowd would bury the ground
    if (badges) for (const s of shown) {  // what each animal does, over its head (the key I)
      const p = mo.pose(s.a.uid); if (!p || p.badge < 0 || (view.mode === 'eyes' && s.a.uid === state.selected)) continue;
      const r = radius(s.a); put(p.badge, s.x, s.y, rise(s.x, s.y) + 2.0 * r + 0.36 + (p.hop || 0), 0.34, 0.95, 0, null, 26);
    }
    iconMesh.count = n; iconMesh.instanceMatrix.needsUpdate = true; iconMesh.instanceColor.needsUpdate = true; iconAttr.needsUpdate = true;
  }

  // Signs: a pale wooden post with the word on a little board. From close by the word reads on the
  // board; from the overview it is a tiny post. A post pops up when written, lights up when read,
  // crumbles when it weathers, topples when kicked, hit or pushed, and flies off in the wind.
  const boardLit = new THREE.Color().setStyle('#ffe9a3'), boardWood = new THREE.Color().setStyle('#e8d7ae');
  function drawSigns(snap, mo, perPx) {
    const list = (snap.signs || []).map((g) => ({ ...g, fx: mo.signs.find((f) => !f.gone && Math.abs(f.x - g.x) < 0.06 && Math.abs(f.y - g.y) < 0.06) }));
    for (const f of mo.signs) if (f.gone) list.push({ x: f.x, y: f.y, spelled: f.spelled, fx: f });
    L.post.begin(list.length); L.board.begin(list.length);
    for (const g of list) {
      const f = g.fx || {}; const k = (f.scale ?? 1) * (1 - (f.fade || 0) * 0.7); if (k <= 0.02) continue;
      const yaw = 0.6 + hash(Math.round(g.x * 10), Math.round(g.y * 10)) * 0.8 + (f.spin || 0);
      const base = rise(g.x, g.y) + (f.z || 0) - (f.sink || 0) * 0.5;
      tmp.q.setFromEuler(EU.set(f.topple || 0, yaw, 0, 'YXZ'));
      tmp.m.compose(tmp.p.set(g.x, base, -g.y), tmp.q, tmp.s.set(k, k, k)); B.copy(tmp.m);
      PM.makeScale(0.06, 0.62, 0.06); PM.setPosition(0, 0.31, 0); tmp.m.multiplyMatrices(B, PM); L.post.put(tmp.m, null);
      PM.makeScale(0.46, 0.22, 0.035); PM.setPosition(0, 0.62, 0); tmp.m.multiplyMatrices(B, PM); L.board.put(tmp.m, f.glow ? tmp.e.copy(boardWood).lerp(boardLit, f.glow) : boardWood);
      // the word: readable from close by, lit while it is read
      tmp.v.set(g.x, base + 0.62 * k, -g.y); const d = tmp.v.distanceTo(camera.position); const px = 0.2 / perPx(d);
      if (g.spelled && (px >= 9 || f.glow > 0.05) && !f.topple && !f.spin) {
        const lit = f.glow > 0.3 ? 1 : 0; const m = sprites.material(`sign${g.spelled}${lit}`, () => signTexture(g.spelled, lit));
        sprites.put(m, g.x, base + 0.66 * k + 0.02, -g.y, Math.max(0.2 * k, (f.glow ? 14 : 0) * perPx(d)), 1 - (f.fade || 0), m.map.userData.aspect || 2.5);
      }
    }
    L.post.end(); L.board.end();
    for (const rd of mo.readings) {  // a reading bubble over the reader
      const m = sprites.material(`read${rd.spelled}`, () => readTexture(rd.spelled)); tmp.v.set(rd.x, 2 * rd.r + 0.5, -rd.y); const d = tmp.v.distanceTo(camera.position);
      const size = clamp(28 * perPx(d), 0.35, 1.2); sprites.put(m, rd.x, rise(rd.x, rd.y) + 2 * rd.r + 0.35 + 0.5 * size, -rd.y, size, rd.t > 0.8 ? (1 - rd.t) / 0.2 : 1, m.map.userData.aspect || 2.5);
    }
    sprites.end();
  }

  function drawThings(snap, g, hides = [], flyingPlants = []) {
    const rocks = snap.rocks || g.rocks;
    L.rocks.begin(rocks.length);
    rocks.forEach(([x, y, r], i) => {
      if (x < 0 && y < 0) { tmp.m.makeScale(0, 0, 0); L.rocks.put(tmp.m, tmp.c); return; }  // a stone set aside off the ground (an open door's)
      tmp.q.setFromAxisAngle(UP, hash(i, 7) * TAU);
      tmp.m.compose(tmp.p.set(x, r * 0.32, -y), tmp.q, tmp.s.set(r * 1.05, r * (0.72 + 0.2 * hash(i, 3)), r * 0.98));
      L.rocks.put(tmp.m, tmp.c.setHSL(0.6, 0.05, 0.5 + 0.1 * hash(i, 5)));
    });
    L.rocks.end();
    const plants = snap.plants || g.plants; const ripe = snap.ripe || [];  // the world's plants, a sprout's among them
    const shut = new Set((snap.extra || {}).shut || []);
    L.bushes.begin(plants.length); L.berries.begin(plants.length * 5);
    plants.forEach(([x, y, k0], i) => {
      if (flyingPlants.includes(i)) return;
      const kind = k0 ?? (g.plants[i] || [])[2] ?? 0; const on = !!ripe[i] && !snap.winter; const up = rise(x, y);
      const sz = on ? 0.3 : 0.22;
      tmp.q.setFromAxisAngle(UP, hash(i, 11) * TAU);
      tmp.m.compose(tmp.p.set(x, up + sz * 0.75, -y), tmp.q, tmp.s.set(sz, sz * 0.85, sz));
      L.bushes.put(tmp.m, on ? tmp.c.setHSL(0.33 + 0.03 * hash(i, 2), 0.42, 0.32) : tmp.c.setHSL(0.15, 0.22, 0.4));
      if (!on) return;
      const hue = g.plant_hues[kind] ?? 0.62;
      const col = shut.has(i) ? tmp.c.setHSL(hue, 0.25, 0.4) : tmp.c.setHSL(hue, 0.85, 0.58);
      for (let b = 0; b < 5; b++) {
        const a = hash(i, b) * TAU, e = 0.25 + 0.6 * hash(b, i);
        tmp.m.compose(tmp.p.set(x + Math.cos(a) * Math.cos(e) * sz * 1.02, up + sz * 0.75 + Math.sin(e) * sz * 0.85, -y - Math.sin(a) * Math.cos(e) * sz * 1.02), tmp.q.identity(), tmp.s.set(0.075, 0.075, 0.075));
        L.berries.put(tmp.m, col);
      }
    });
    L.bushes.end(); L.berries.end();
    // loose things on the ground
    const items = snap.items || [];
    L.loose.begin(items.length); L.pebbles.begin(items.length); L.stones.begin(items.length);
    items.forEach(([kind, x, y, hue, held, flying], i) => {
      if (held || hides.some(([hx, hy, hk]) => hk === kind && Math.abs(hx - x) < 0.15 && Math.abs(hy - y) < 0.15)) return;
      tmp.q.setFromAxisAngle(UP, hash(i, 13) * TAU); const up = rise(x, y) + (flying ? 0.3 : 0);  // a kicked stone in the air
      if (kind === 0) { tmp.m.compose(tmp.p.set(x, up + 0.08, -y), tmp.q, tmp.s.set(0.085, 0.085, 0.085)); L.loose.put(tmp.m, tmp.c.setHSL(hue, 0.85, 0.58)); }
      else if (kind === 1) { tmp.m.compose(tmp.p.set(x, up + 0.06, -y), tmp.q, tmp.s.set(0.17, 0.08, 0.12)); L.loose.put(tmp.m, C.meat); }
      else if (kind === 2) { tmp.m.compose(tmp.p.set(x, up + 0.1, -y), tmp.q, tmp.s.set(0.2, 0.15, 0.19)); L.pebbles.put(tmp.m, C.stone); }
      else if (kind === 4) { tmp.m.compose(tmp.p.set(x, up + 0.08, -y), tmp.q, tmp.s.set(0.1, 0.085, 0.1)); L.loose.put(tmp.m, C.nut); }
      else { tmp.m.compose(tmp.p.set(x, up + 0.22, -y), tmp.q, tmp.s.set(0.45, 0.36, 0.42)); L.stones.put(tmp.m, C.stone2); }
    });
    L.loose.end(); L.pebbles.end(); L.stones.end();
    // carcasses: meat by what is left of it, and a bone
    const meat = snap.meat || [];
    L.meat.begin(meat.length); L.bones.begin(meat.length);
    meat.forEach(([x, y, e], i) => {
      const k = clamp(0.55 + 0.35 * Math.sqrt(Math.max(0, e) / 10), 0.4, 1.4);
      tmp.q.setFromAxisAngle(UP, hash(i, 17) * TAU);
      const up = rise(x, y);
      tmp.m.compose(tmp.p.set(x, up + 0.08 * k, -y), tmp.q, tmp.s.set(0.42 * k, 0.15 * k, 0.27 * k)); L.meat.put(tmp.m, C.meat);
      tmp.m.compose(tmp.p.set(x, up + 0.17 * k, -y), tmp.q, tmp.s.set(0.5 * k, 1, 1)); L.bones.put(tmp.m, null);
    });
    L.meat.end(); L.bones.end();
    // plateaus (raised ground) and pits, as the world holds them
    const key = JSON.stringify(snap.plateaus || []);
    if (key !== view.plateauKey) {
      view.plateauKey = key; plateauGroup.clear();
      for (const [x, y, r] of snap.plateaus || []) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.12, PLATEAU, 28, 1), M.plateau);
        m.position.set(x, PLATEAU / 2, -y); m.castShadow = m.receiveShadow = true; plateauGroup.add(m);
      }
    }
  }
  const plateauGroup = new THREE.Group(); world.add(plateauGroup);

  // Caves: a rock roof over each ring, open at its way in. From above it is see-through, so the
  // ones sheltering show; from inside (the follow and eyes views of an animal in a cave) it is solid
  // overhead and the inside dim. The floor is darker than the ground around.
  const caveGroup = new THREE.Group(); world.add(caveGroup);
  function drawCaves(snap, inside) {
    const caves = snap.caves || [];
    const key = JSON.stringify(caves);
    if (key !== view.caveKey) {
      view.caveKey = key; caveGroup.clear();
      for (const [x, y, r, door, gap] of caves) {
        const R = r + 0.45; const open = Math.min(1.2, (gap + 0.5) / R);  // the way in, as an angle
        const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 18, 7, Math.PI + door + open / 2, 2 * Math.PI - open, 0, Math.PI / 2), M.roof);
        dome.scale.set(1, 0.55, 1); dome.position.set(x, 0, -y); dome.renderOrder = 4; caveGroup.add(dome);
        const floor = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x15120e, transparent: true, opacity: 0.55, depthWrite: false }));
        floor.position.set(x, 0.015, -y); floor.renderOrder = 1; caveGroup.add(floor);
      }
    }
    const solid = inside;  // seen from within: a solid roof
    if (M.roof.userData.solid !== solid) {
      M.roof.userData.solid = solid; M.roof.opacity = solid ? 1 : 0.28; M.roof.transparent = !solid; M.roof.depthWrite = solid; M.roof.needsUpdate = true;
    }
  }

  // The tornado: a dark funnel twisting about its axis, debris spinning in it, its wind's radius on
  // the ground as dust. It grows as it forms and fades as it dies down (its strength).
  const funnel = new THREE.Group(); scene.add(funnel); funnel.visible = false;
  const funnelMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: `uniform float uTime; varying vec2 vUv; varying float vH;
      void main() { vUv = uv; vH = uv.y; vec3 p = position;
        float a = uTime * 2.6 + p.y * 0.55; float c = cos(a), s = sin(a);
        p.xz = mat2(c, -s, s, c) * p.xz; p.x += sin(p.y * 0.7 + uTime * 1.3) * 0.25 * vH;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uPower; varying vec2 vUv; varying float vH;
      void main() { float band = 0.5 + 0.5 * sin(vUv.x * 37.7 + vUv.y * 14.0 - uTime * 7.0);
        float streak = 0.5 + 0.5 * sin(vUv.x * 113.0 - vUv.y * 30.0 + uTime * 11.0);
        float a = (0.32 + 0.38 * band * streak) * smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.75, 1.0, vH)) * uPower;
        vec3 c = mix(vec3(0.10, 0.09, 0.085), vec3(0.30, 0.27, 0.23), band * 0.6);
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  for (const [top, bottom, height] of [[2.6, 0.35, 8], [1.9, 0.22, 7.2]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 28, 20, true).translate(0, height / 2, 0), funnelMat);
    m.renderOrder = 16; funnel.add(m);
  }
  function tornadoNow(snap) { const t = (snap.extra || {}).tornado; return t && t.alive ? clamp(t.strength || 0, 0, 1) : 0; }
  function drawTornado(snap, now, power) {
    const t = (snap.extra || {}).tornado;
    L.debris.begin(power > 0 ? 70 : 0);
    if (!t || power <= 0) { funnel.visible = false; L.debris.end(); return; }
    const k = 1.3 * Math.max(0.35, power) * Math.max(0.6, (t.radius || 1.5) / 1.5);
    funnel.visible = true; funnel.position.set(t.x, 0, -t.y); funnel.scale.set(k, 0.6 + 0.4 * power, k);
    funnelMat.uniforms.uTime.value = now / 1000; funnelMat.uniforms.uPower.value = Math.min(1, 0.4 + power);
    for (let i = 0; i < 70; i++) {  // debris: each on its own ring, at its own height, spinning
      const h = 0.2 + 6.5 * hash(i, 1) * (0.6 + 0.4 * power); const rr = (0.3 + 2.2 * h / 8) * k * (0.7 + 0.5 * hash(i, 2));
      const a = now / 1000 * (3.2 - 1.6 * h / 8) * (1 + hash(i, 3)) + hash(i, 4) * TAU; const q = 0.05 + 0.12 * hash(i, 5);
      tmp.q.setFromAxisAngle(UP, a * 3); tmp.m.compose(tmp.p.set(t.x + Math.cos(a) * rr, h, -t.y - Math.sin(a) * rr), tmp.q, tmp.s.setScalar(q));
      L.debris.put(tmp.m, null);
    }
    L.debris.end();
  }
  function rise(x, y) {  // the ground's height at a place: an island's or a causeway's top, the sea's surface, a plateau's top, or 0
    const sea = tides.rise(x, y); if (sea !== null) return sea;
    const snap = state.snapshot; if (!snap || !snap.plateaus) return 0;
    for (const [px, py, pr] of snap.plateaus) if ((x - px) ** 2 + (y - py) ** 2 < pr * pr) return PLATEAU;
    return 0;
  }

  // -- the open animal's views ------------------------------------------------------------------------
  function eyeLayout(a) {  // each ray's eye, angle from the heading and width (wild/genes.py eyes)
    const eyes = a.eyes || []; const count = Math.max(1, eyes.length); const per = Math.floor(RAYS / count);
    const out = [];
    for (let i = 0; i < RAYS; i++) {
      const e = Math.min(Math.floor(i / per), 3); if (i >= per * count || !eyes[e]) { out.push(null); continue; }
      const [face, width, range] = eyes[e]; const share = ((i - e * per) + 0.5) / per - 0.5;
      const angle = face + share * width;
      const exact = eyes.some(([f2, w2], e2) => e2 !== e && Math.abs(wrapAngle(angle - f2)) < w2 / 2);
      out.push({ eye: e, angle, half: width / per / 2, range, exact });
    }
    return out;
  }
  function sightFactor(snap) { const ns = (state.rules && state.rules.night_sight) ?? 0.4; return ns + (1 - ns) * (snap ? snap.light ?? 1 : 1); }

  function drawFan(s, snap) {
    const r = view.rays || state.rays;
    if (!r || !r.near || !s) { fan.visible = edges.visible = false; return; }
    const lay = eyeLayout(s.a); const f = sightFactor(snap);
    let v = 0, e = 0;
    const put = (arr, o, x, y, z) => { arr[o] = x; arr[o + 1] = y; arr[o + 2] = z; };
    lay.forEach((ray, i) => {
      if (!ray) return;
      const near = r.near[i] || 0; const reach = ray.range * f;
      const dist = near > 0 ? (1 - near) * reach : reach;
      const col = r.colour[i] || [0, 0, 0];
      tmp.c.setRGB(near > 0 ? 0.12 + col[0] * 0.88 : 0.5, near > 0 ? 0.12 + col[1] * 0.88 : 0.55, near > 0 ? 0.12 + col[2] * 0.88 : 0.62, THREE.SRGBColorSpace);
      const alpha = near > 0 ? 1 : 0.22;
      const seg = 4;
      for (let k = 0; k < seg; k++) {
        const a0 = s.h + ray.angle - ray.half + (2 * ray.half * k) / seg, a1 = s.h + ray.angle - ray.half + (2 * ray.half * (k + 1)) / seg;
        put(fanPos, v * 3, s.x, 0.07, -s.y); put(fanPos, v * 3 + 3, s.x + Math.cos(a0) * dist, 0.07, -s.y - Math.sin(a0) * dist);
        put(fanPos, v * 3 + 6, s.x + Math.cos(a1) * dist, 0.07, -s.y - Math.sin(a1) * dist);
        for (let q = 0; q < 3; q++) put(fanCol, (v + q) * 3, tmp.c.r * (q ? alpha : alpha * 0.35), tmp.c.g * (q ? alpha : alpha * 0.35), tmp.c.b * (q ? alpha : alpha * 0.35));
        v += 3;
        if (near > 0) {
          put(edgePos, e * 3, s.x + Math.cos(a0) * dist, 0.08, -s.y - Math.sin(a0) * dist); put(edgePos, e * 3 + 3, s.x + Math.cos(a1) * dist, 0.08, -s.y - Math.sin(a1) * dist);
          for (let q = 0; q < 2; q++) put(edgeCol, (e + q) * 3, Math.min(1, tmp.c.r * 1.4 + 0.2), Math.min(1, tmp.c.g * 1.4 + 0.2), Math.min(1, tmp.c.b * 1.4 + 0.2));
          e += 2;
        }
      }
    });
    fanGeo.setDrawRange(0, v); fanGeo.attributes.position.needsUpdate = true; fanGeo.attributes.color.needsUpdate = true;
    edgeGeo.setDrawRange(0, e); edgeGeo.attributes.position.needsUpdate = true; edgeGeo.attributes.color.needsUpdate = true;
    fan.visible = true; edges.visible = e > 0;
  }

  function drawStrips(s) {  // one strip an eye, laid out by direction around the body
    const r = view.rays || state.rays;
    const a = s ? s.a : null; const eyes = a ? a.eyes || [] : [];
    const W = Math.min(760, Math.max(280, view.size[0] - 24)); const rowH = 26; const top = 22; const H = top + Math.max(1, eyes.length) * (rowH + 6) + 18;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (strips.width !== Math.round(W * dpr) || strips.height !== Math.round(H * dpr)) { strips.width = Math.round(W * dpr); strips.height = Math.round(H * dpr); strips.style.width = `${W}px`; strips.style.height = `${H}px`; }
    const k = strips.getContext('2d'); k.setTransform(dpr, 0, 0, dpr, 0, 0); k.clearRect(0, 0, W, H);
    k.fillStyle = 'rgba(11,14,20,.84)'; k.strokeStyle = '#222a3a'; k.lineWidth = 1;
    k.beginPath(); k.roundRect(0.5, 0.5, W - 1, H - 1, 9); k.fill(); k.stroke();
    const left = 54, right = W - 12; const cx = (left + right) / 2; const half = (right - left) / 2;
    const X = (theta) => cx - (theta / Math.PI) * half;  // its left on the left
    k.font = '10px system-ui, sans-serif'; k.textAlign = 'center'; k.fillStyle = '#8b94a7';
    for (const [t, label] of [[Math.PI, 'behind'], [Math.PI / 2, 'left'], [0, 'ahead'], [-Math.PI / 2, 'right'], [-Math.PI, 'behind']]) {
      const x = X(t); k.fillText(label, clamp(x, left + 14, right - 14), 13);
      k.strokeStyle = 'rgba(139,148,167,.25)'; k.beginPath(); k.moveTo(x, top - 3); k.lineTo(x, H - 14); k.stroke();
    }
    if (!a) return;
    const lay = eyeLayout(a);
    eyes.forEach((eye, e) => {
      const y = top + e * (rowH + 6);
      k.textAlign = 'left'; k.fillStyle = '#8b94a7'; k.fillText(`eye ${e + 1}`, 8, y + rowH / 2 + 3);
      lay.forEach((ray, i) => {
        if (!ray || ray.eye !== e) return;
        const near = r && r.near ? r.near[i] || 0 : 0; const col = r && r.colour ? r.colour[i] || [0, 0, 0] : [0, 0, 0];
        const spans = [[ray.angle - ray.half, ray.angle + ray.half]];
        const lo = wrapAngle(ray.angle - ray.half), hi = lo + 2 * ray.half;
        spans[0] = [lo, Math.min(hi, Math.PI)]; if (hi > Math.PI) spans.push([-Math.PI, hi - TAU]);
        for (const [t0, t1] of spans) {
          const x0 = X(t1), x1 = X(t0); const w = Math.max(1, x1 - x0 - 1);
          k.fillStyle = '#161c28'; k.fillRect(x0 + 0.5, y, w, rowH);
          if (near > 0) {
            k.fillStyle = `rgb(${col.map((v) => Math.round(30 + v * 225)).join(',')})`;
            const h = Math.max(3, near * rowH); k.fillRect(x0 + 0.5, y + rowH - h, w, h);
          } else { k.strokeStyle = 'rgba(139,148,167,.35)'; k.strokeRect(x0 + 1, y + 0.5, w - 1, rowH - 1); }
          if (ray.exact && w > 5) { k.fillStyle = '#fff'; k.beginPath(); k.arc(x0 + 0.5 + w / 2, y + 4, 1.6, 0, TAU); k.fill(); }
        }
      });
    });
    k.textAlign = 'left'; k.fillStyle = '#8b94a7';
    k.fillText('a cell a ray · colour: what it meets · height: how near the eye judges it · dot: two eyes, exact distance', 8, H - 5);
  }

  function drawMap(s) {
    const read = state.read; const m = read && read.uid === state.selected ? read.map : null;
    if (!m || !s) { if (mapPlane) mapPlane.visible = false; return; }
    const [nx, ny] = m.cells; const [x0, x1, y0, y1] = m.plane;
    if (!mapPlane || mapData.length !== nx * ny * 4) {
      if (mapPlane) { scene.remove(mapPlane); mapTexture.dispose(); }
      mapData = new Uint8Array(nx * ny * 4);
      mapTexture = new THREE.DataTexture(mapData, nx, ny, THREE.RGBAFormat); mapTexture.colorSpace = THREE.SRGBColorSpace;
      mapTexture.magFilter = THREE.NearestFilter; mapTexture.minFilter = THREE.NearestFilter;
      mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: mapTexture, transparent: true, depthTest: false, depthWrite: false }));
      mapPlane.renderOrder = 10; scene.add(mapPlane);
    }
    if (view.mapFor !== read) {
      view.mapFor = read; mapData.fill(0);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        let best = 0, rgb = null;
        for (const [kind, sheet] of Object.entries(m.sheets)) { const v = Math.min(1, (sheet[i] || [])[j] || 0); if (v > best) { best = v; rgb = KIND_RGB[kind]; } }
        if (best > 0.03 && rgb) { const o = (j * nx + i) * 4; mapData[o] = rgb[0]; mapData[o + 1] = rgb[1]; mapData[o + 2] = rgb[2]; mapData[o + 3] = Math.round(255 * (0.12 + 0.45 * best)); }
      }
      mapTexture.needsUpdate = true;
    }
    mapPlane.scale.set(x1 - x0, 1, y1 - y0); mapPlane.position.set((x0 + x1) / 2, 0.06, -(y0 + y1) / 2); mapPlane.visible = true;
  }
  function drawMarks(s) {
    const marks = L.marks; const read = state.read;
    const things = view.mode === 'map' && read && read.uid === state.selected && read.map ? read.map.things : [];
    marks.begin(things.length * 2 + 4);
    for (const t of things) {
      if (!t.place) continue;
      const rgb = KIND_RGB[t.kind] || [255, 255, 255]; tmp.c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      const sensed = t.state === 'seen' || t.state === 'heard' || t.state === 'felt';
      if (sensed) { ground(marks, t.place[0], t.place[1], 0.3, tmp.c, 0.95, 1, 1, 0, 0.1); ground(marks, t.place[0], t.place[1], 0.36, C.white, 0.9, 1, 0.05, 0, 0.1); }
      else ground(marks, t.place[0], t.place[1], 0.36, tmp.c, 0.95, 1, 0.09, t.state === 'near' ? 8 : 0, 0.1);
    }
    marks.end();
    const at = read && read.uid === state.selected ? read.attended : null;
    cross.visible = !!(at && s && (view.mode === 'map' || view.mode === 'overview' || view.mode === 'rays'));
    if (cross.visible) cross.position.set(at[0], 0.12, -at[1]);
  }

  async function pollRays(now) {
    if (view.raysBusy || now - view.raysAt < 200 || state.selected === null || !rays) return;
    view.raysBusy = true; view.raysAt = now; const uid = state.selected;
    try { const r = await rays(uid); if (state.selected === uid && r && r.near) view.rays = r; } catch { /* it died in between */ }
    view.raysBusy = false;
  }

  // -- the camera ------------------------------------------------------------------------------------
  function desired(mode, s, dt, pos, target) {
    if (mode === 'scene' && view.shot) {  // the Director's wider shot: round a group, the tornado or the herd, turning slowly
      const sh = view.shot; const c = sh.center ? sh.center(shownAt, state.snapshot) : [sh.x, sh.y];
      if (!view.sc) view.sc = { x: c[0], y: c[1] };
      const k = 1 - Math.exp(-dt * 2.2); view.sc.x += (c[0] - view.sc.x) * k; view.sc.y += (c[1] - view.sc.y) * k;
      sh.az += dt * 0.07;
      const dist = sh.dist || 14; const gy = rise(view.sc.x, view.sc.y);
      target.set(view.sc.x, gy + 0.3, -view.sc.y);
      pos.set(target.x + Math.sin(sh.az) * Math.cos(sh.el) * dist, target.y + Math.sin(sh.el) * dist, target.z + Math.cos(sh.az) * Math.cos(sh.el) * dist);
      return 40;
    }
    if (mode === 'overview' || !s) { overviewPose(pos, target, view.over.dist, view.over.x, view.over.z); return 22; }
    const r = radius(s.a);
    if (view.yawFor !== s.a.uid) { view.yawFor = s.a.uid; view.yaw = s.h; }
    const rate = mode === 'eyes' ? 14 : mode === 'map' ? 0 : 4;
    view.yaw += wrapAngle(s.h - view.yaw) * (1 - Math.exp(-dt * rate));
    const fx = Math.cos(view.yaw), fz = -Math.sin(view.yaw); const x = s.x, z = -s.y;
    const zoom = view.zoom[mode] || 1;
    if (mode === 'follow') {
      let back = (2.6 + 4 * r) * zoom, up = (1.9 + 3 * r) * zoom;
      if (s.a.cave >= 0) { back = Math.min(back, 1.5); up = Math.min(up, 0.95); }  // inside a cave, under its roof
      const ox = Math.cos(view.yaw + view.orbit), oz = -Math.sin(view.yaw + view.orbit);  // drag to go round it
      const g0 = rise(s.x, s.y); pos.set(x - ox * back, g0 + up, z - oz * back); target.set(x + fx * 1.4, g0 + 0.25 + r * 0.6, z + fz * 1.4);
      const cave = s.a.cave >= 0 && state.snapshot && (state.snapshot.caves || [])[s.a.cave];
      if (cave) {  // the camera stays under the roof: within most of the cave's inside, low enough
        const cx = cave[0], cz = -cave[1], inner = cave[2] * 0.8; const dx = pos.x - cx, dz = pos.z - cz; const d = Math.hypot(dx, dz);
        if (d > inner) { pos.x = cx + dx / d * inner; pos.z = cz + dz / d * inner; }
        pos.y = Math.min(pos.y, 0.55 * (cave[2] + 0.45) * Math.sqrt(Math.max(0, 1 - (Math.hypot(pos.x - cx, pos.z - cz) / (cave[2] + 0.45)) ** 2)) - 0.15);
      }
      return 50;
    }
    if (mode === 'eyes') {
      const h = rise(s.x, s.y) + 0.85 * r + 0.42 * 0.85 * r + 0.1;  // on a plateau, its top
      pos.set(x + fx * r * 1.05, h, z + fz * r * 1.05);
      target.set(pos.x + fx * 4, h - 0.45, pos.z + fz * 4); return clamp(62 * zoom, 30, 100);
    }
    if (mode === 'rays') {
      const back = 3.2 * zoom, up = 8.5 * zoom;
      pos.set(x - fx * back, up, z - fz * back); target.set(x + fx * 2.6, 0, z + fz * 2.6); return 52;
    }
    // map: from above, north up
    pos.set(x, 24 * zoom, z + 8 * zoom); target.set(x, 0, z - 1); return 45;
  }

  let lastNow = performance.now();
  function placeCamera(now, s) {
    // the camera moves on the wall clock, whoever calls (a frame gives the scene's time, a wheel or a
    // drag the wall's): two clocks in one difference gave a step of minus minutes, an infinite haze
    // and a black world on zooming in
    const wall = performance.now(); const dt = clamp((wall - lastNow) / 1000, 0, 0.1); lastNow = wall;
    const fov = desired(view.mode, s, dt, tmp.p, tmp.v);
    if (view.t < 1 && view.from) {
      view.t = Math.min(1, view.t + dt / (view.glide || 0.85)); const e = ease(view.t);
      camera.position.lerpVectors(view.from.pos, tmp.p, e); look.lerpVectors(view.from.look, tmp.v, e); camera.fov = view.from.fov + (fov - view.from.fov) * e;
    } else { camera.position.copy(tmp.p); look.copy(tmp.v); camera.fov = fov; }
    camera.near = clamp(camera.position.distanceTo(look) * 0.02, 0.03, 3);  // depth precision for the far views
    camera.up.set(0, 1, 0); camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // a sky and haze for the views from the ground
    const goal = view.mode === 'eyes' || view.mode === 'follow' ? 1 : view.mode === 'scene' ? 0.45 : 0;
    view.skyMix = (view.skyMix ?? 0) + (goal - (view.skyMix ?? 0)) * (1 - Math.exp(-dt * 3.5));
    if (!Number.isFinite(view.skyMix)) view.skyMix = goal;
    const m = view.skyMix; sky.material.uniforms.uMix.value = m; sky.position.copy(camera.position);
    scene.fog.near = 900 - m * 885; scene.fog.far = 1000 - m * 945;
    scene.fog.color.setRGB(0.051 + (0.24 - 0.051) * m, 0.067 + (0.30 - 0.067) * m, 0.098 + (0.40 - 0.098) * m, THREE.SRGBColorSpace);
  }

  // -- input -------------------------------------------------------------------------------------------
  const ray = new THREE.Raycaster(); const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundPoint(clientX, clientY, out = new THREE.Vector3()) {
    const box = el.getBoundingClientRect();
    const nd = new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(nd, camera);
    return ray.ray.intersectPlane(plane, out);
  }
  let drag = null, dragged = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (!view.on) return;
    dragged = false;
    const rotate = e.button === 2 || e.shiftKey; const pan = e.button === 0 && !e.shiftKey && !state.tool;
    if ((rotate || pan) && view.mode === 'overview') drag = { x: e.clientX, y: e.clientY, rotate, moved: 0 };
    else if (view.mode === 'follow' && (e.button === 0 || e.button === 2) && !state.tool) drag = { x: e.clientX, y: e.clientY, orbit: true, moved: 0 };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !view.on) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 4) return;
    dragged = true;
    if (drag.orbit) { view.orbit -= dx * 0.008; drag.x = e.clientX; drag.y = e.clientY; return; }
    view.t = 1;
    if (drag.rotate) { view.over.az -= dx * 0.006; view.over.el = clamp(view.over.el + dy * 0.004, 0.32, 1.45); }
    else {
      const a = groundPoint(drag.x, drag.y), b = groundPoint(e.clientX, e.clientY);
      if (a && b) { const g = state.ground || { width: 24, height: 24 }; view.over.x = clamp(view.over.x + a.x - b.x, -2, g.width + 2); view.over.z = clamp(view.over.z + a.z - b.z, -g.height - 2, 2); }
    }
    drag.x = e.clientX; drag.y = e.clientY;
    placeCamera(performance.now(), null);
  });
  window.addEventListener('pointerup', () => { drag = null; });
  wrap.addEventListener('click', (e) => { if (view.on && dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  canvas.addEventListener('contextmenu', (e) => { if (view.on) e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => {
    if (!view.on) return;
    e.preventDefault();
    const k = Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022));
    if (view.mode === 'overview') {
      const before = groundPoint(e.clientX, e.clientY);
      view.over.dist = clamp(view.over.dist * k, 3, view.over.fit * 2.2); view.t = 1;
      placeCamera(performance.now(), null);
      const after = groundPoint(e.clientX, e.clientY);
      if (before && after) { view.over.x += before.x - after.x; view.over.z += before.z - after.z; }
    } else view.zoom[view.mode] = clamp((view.zoom[view.mode] || 1) * k, 0.3, 3.5);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
    if (e.key === 'Escape') { if (view.on && view.mode !== 'overview') { setMode('overview'); e.preventDefault(); } return; }
    const mode = KEYS[e.key.toLowerCase()]; if (!mode || !available) return;
    e.preventDefault(); setMode(mode);
  });

  // -- size, loss and the loop ----------------------------------------------------------------------
  function resize() {
    const box = wrap.getBoundingClientRect(); const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    if (w === view.size[0] && h === view.size[1]) return;
    const wasFit = Math.abs(view.over.dist - view.over.fit) < 0.01 * view.over.fit;
    view.size = [w, h]; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    fitOverview(); if (wasFit) view.over.dist = view.over.fit;
  }
  new ResizeObserver(() => { if (view.on) resize(); }).observe(wrap);
  let lostContext = false, available = true;
  el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lostContext = true; available = false; setOn(false); toggle.hidden = true; });

  function draw(now) {
    if (!view.on) return;
    if (state.fast && now - view.lastDraw < 500) return;  // fast-forward: the world is not drawn
    const t0 = performance.now(); view.lastDraw = now;
    resize();
    const g = state.ground; if (!g) return;
    if (view.ground !== g) { view.ground = g; buildGround(g); }
    take(now);
    const snap = interpolate(now); if (!snap) { renderer.render(scene, camera); return; }
    // the open animal: the views follow it, and go back to the overview when it is gone
    if (state.selected !== view.uid && view.mode !== 'overview' && view.mode !== 'scene') {
      if (state.selected === null) setMode('overview'); else { view.from = { pos: camera.position.clone(), look: look.clone(), fov: camera.fov }; view.t = 0; view.uid = state.selected; view.yawFor = null; view.rays = null; }
    }
    if (modes.hidden === (state.selected !== null)) showModes();
    let s = state.selected === null ? null : shown.find((v) => v.a.uid === state.selected) || null;
    if (s) { view.pose = s; view.lost = 0; } else if (view.mode !== 'overview' && view.mode !== 'scene') { view.lost += 1; s = view.pose; if (view.lost > 90) setMode('overview'); }
    const night = 1 - (Number.isFinite(snap.light) ? snap.light : 1);  // the world's night: on screen a light cool tint only
    const light = 1 - 0.15 * night;
    const storm = tornadoNow(snap); const inside = (view.mode === 'eyes' || view.mode === 'follow') && s && s.a.cave >= 0 && view.t > 0.6;
    const shade = (1 - 0.35 * storm) * (inside ? 0.38 : 1);  // a sky that darkens while a tornado lives; a cave is dim
    hemi.intensity = (0.35 + 1.0 * light) * shade; sun.intensity = (0.25 + 2.05 * light) * shade * (inside ? 0.5 : 1);
    hemi.color.setHSL(snap.winter ? 0.58 : 0.62, (snap.winter ? 0.5 : 0.6) + 0.3 * night, snap.winter ? 0.95 : 0.93 - 0.08 * night);
    sky.material.uniforms.uLight.value = light * (1 - 0.5 * storm);
    drawCaves(snap, inside); drawTornado(snap, now, storm);
    placeCamera(now, view.mode === 'overview' || view.mode === 'scene' ? null : s);
    const far = view.mode === 'overview' ? clamp((camera.position.distanceTo(look) - 12) / 30, 0, 1) : 0;
    const goal = 1 + 0.6 * far; view.big = view.t < 1 ? (view.bigFrom ?? goal) + (goal - (view.bigFrom ?? goal)) * ease(view.t) : goal;
    view.clades = cladesOf(snap);  // the species, for their tint rings
    const perPxK = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, view.size[1]); const cam = camera.position;
    const near = (x, y, r) => r / (Math.hypot(x - cam.x, cam.y, -y - cam.z) * perPxK) >= 5;  // a body five pixels or more across its radius
    const mo = motion.frame(now, Math.min(view.gap * 1.15, 700), shown, near);
    if (mo.shake > 0) {  // a killing blow on the open animal, or by it: the view shakes
      const k = 0.12 * mo.shake * clamp(camera.position.distanceTo(look) / 6, 0.5, 4);
      camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; camera.position.z += (Math.random() - 0.5) * k; camera.updateMatrixWorld();
    }
    tides.draw(snap, now, state.ground);
    const quake = feast.draw(snap, now); maze.draw(snap, now);
    if (quake > 0) {  // the ground shakes as raiders come
      const k = 0.05 * quake * clamp(camera.position.distanceTo(look) / 6, 0.5, 4);
      camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; camera.updateMatrixWorld();
    }
    drawWorld(snap, now, mo);
    const mode = view.mode;
    if (mode === 'rays' && s) { pollRays(now); drawFan(s, snap); drawStrips(s); } else { fan.visible = edges.visible = false; }
    if (mode === 'map' && s) drawMap(s); else if (mapPlane) mapPlane.visible = false;
    drawMarks(s);
    if (!note.hidden) {
      const uid = s ? s.a.uid : '';
      note.textContent = mode === 'eyes' ? `Animal ${uid}, from its head. V: what its eyes give its brain.`
        : mode === 'map' ? `Animal ${uid}'s map. Filled: sensed at this moment. Ring: held where it was last sensed. Dashed: in doubt. Cross: the thing it attends.`
          : `Animal ${uid}: its rays as its brain receives them.`;
    }
    renderer.render(scene, camera);
    const f = view.fps; f.frames += 1; f.cpu += performance.now() - t0;
    if (now - f.since > 1000) { f.value = (f.frames * 1000) / (now - f.since); f.ms = f.cpu / f.frames; f.frames = 0; f.cpu = 0; f.since = now; }
  }

  function animalAt(clientX, clientY) {
    const box = el.getBoundingClientRect(); let best = null, bd = Infinity;
    for (const s of shown) {
      const r = radius(s.a); tmp.v.set(s.x, 0.85 * r, -s.y).project(camera); if (tmp.v.z > 1) continue;
      const px = (tmp.v.x + 1) / 2 * box.width + box.left, py = (1 - tmp.v.y) / 2 * box.height + box.top;
      tmp.w.set(s.x, 0.85 * r + r, -s.y).project(camera); const pr = Math.abs(tmp.w.y - tmp.v.y) / 2 * box.height;
      const d = Math.hypot(px - clientX, py - clientY);
      if (d < Math.max(16, pr * 1.8) && d < bd && !(view.mode === 'eyes' && s.a.uid === state.selected)) { best = s.a; bd = d; }
    }
    return best;
  }
  function groundAt(clientX, clientY) { const p = groundPoint(clientX, clientY); return p ? [p.x, -p.z] : [0, 0]; }
  function screenOf(uid) {
    const s = shown.find((v) => v.a.uid === uid); if (!s) return null;
    const box = el.getBoundingClientRect(); tmp.v.set(s.x, 0.85 * radius(s.a), -s.y).project(camera);
    return [(tmp.v.x + 1) / 2 * box.width + box.left, (1 - tmp.v.y) / 2 * box.height + box.top];
  }

  function shownAt(uid) { for (const v of shown) if (v.a.uid === uid) return v; return null; }
  // the Director's camera (director.js): a glide to the overview, the follow view of the open
  // animal at an angle, or a wider shot round a place; `here` makes the overview of what it shows
  function cut(shot) {
    if (!view.on) return;
    if (shot.mode === 'follow' && state.selected === null) return;
    view.from = { pos: camera.position.clone(), look: look.clone(), fov: camera.fov }; view.t = 0; view.bigFrom = view.big; view.glide = shot.glide || 0.85;
    if (shot.mode === 'scene') {
      const az = Math.atan2(camera.position.x - look.x, camera.position.z - look.z);  // from the side the camera is on
      view.shot = { ...shot, az: az + 0.35 * (Math.random() - 0.5), el: shot.el ?? 0.62 }; view.sc = null; view.mode = 'scene';
    } else if (shot.mode === 'follow') {
      view.mode = 'follow'; view.uid = state.selected; view.yawFor = null; view.orbit = shot.orbit ?? 0;
    } else view.mode = 'overview';
    showModes();
  }
  function here() {
    const dx = camera.position.x - look.x, dy = camera.position.y - look.y, dz = camera.position.z - look.z; const d = Math.hypot(dx, dy, dz) || 1;
    const o = view.over; const g = state.ground || { width: 24, height: 24 };
    o.x = clamp(look.x, -2, g.width + 2); o.z = clamp(look.z, -g.height - 2, 2); o.az = Math.atan2(dx, dz); o.el = clamp(Math.asin(dy / d), 0.32, 1.45);
    o.dist = clamp(d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(11)), 3, o.fit * 2.2);  // the same width of ground at the overview's lens
    view.mode = 'overview'; view.t = 1; showModes();
  }

  const api = {
    get on() { return view.on; }, get mode() { return view.mode; }, cut, here, orbit: (a, zoom) => { view.orbit = a; if (zoom) view.zoom.follow = zoom; }, draw, animalAt, groundAt, screenOf, setMode, setOn,
    formOf: (uid) => { const v = shownAt(uid); return v ? FORMS[v.a.beast ? 0 : shapeOf(v.a).form || 0] : null; },
    stats: () => ({ lag: Math.min(view.gap * 1.15, 700), fps: Math.round(view.fps.value * 10) / 10, cpu_ms: Math.round(view.fps.ms * 100) / 100, animals: shown.length, forms: { ...(view.forms || {}) }, mode: view.mode, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  };
  window.wild3d = api;
  // the visitor's page is 3D only (the flat view stays for the developer page, ?dev=1, and for a
  // check that names it, ?view=2d; and where WebGL fails, the page falls back to it)
  const asked = new URLSearchParams(location.search).get('view');
  const visitor = !!visitorPage;
  setOn(asked ? asked !== '2d' : visitor || stored('wild.view') !== '2d');
  return api;
}
