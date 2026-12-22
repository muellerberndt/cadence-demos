// The world: a z-up three.js scene whose camera orbits the spider horizontally. Everything
// drawn comes from the server's latest moment: the torso's place and quaternion (it tilts, and
// it can fall) and the world points of every leg's hip, knee, ankle and foot, as MuJoCo computed them.
// The page does no kinematics and no physics; the body's shapes are the model's (/api/describe),
// the eyes and chelicerae are the page's. A second dress, the robot, is in robot.js.

import * as THREE from 'three';
import { OrbitControls } from '/static/vendor/three/jsm/controls/OrbitControls.js';
import { BrainView } from '/static/vendor/brain_view.js';
import { Robot, ROBOT_OWN } from '/static/robot.js';
import { Shrubs } from '/static/shrubs.js';
import { Grasshoppers } from '/static/grasshopper.js';

// --- scene ---------------------------------------------------------------------------------
const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1116);
scene.fog = new THREE.Fog(0x0e1116, 4, 14);

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 50);
camera.up.set(0, 0, 1);                               // z is up, before the controls read it
camera.position.set(-1.2, -1.0, 0.75);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;
controls.minPolarAngle = 1.15;                        // horizontal rotation only
controls.maxPolarAngle = 1.15;
controls.minDistance = 0.6;
controls.maxDistance = 24;                            // far enough to see the whole arena, its rim 10 m from the centre
// The fog begins beyond the spider at every distance, so zooming out shows the arena and not a haze.
function fogFor(r) { scene.fog.near = r + 3; scene.fog.far = r + 11; }
fogFor(camera.position.length());
// The wheel zooms by the distance scrolled, in the page's own handler: OrbitControls r160
// divides the wheel's delta by the device pixel ratio truncated to an integer, which is zero
// under a browser zoom below 100% (and on any display reporting a ratio under 1), so that one
// notch jumped to the nearest or the farthest distance and the zoom had two steps.
controls.enableZoom = false;
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 288 : 1);   // lines and pages as pixels
  const k = Math.exp(px * 0.0015);                      // a 100 px notch: 16% nearer or farther
  const offset = camera.position.clone().sub(controls.target);
  const r = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * k));
  camera.position.copy(controls.target).add(offset.setLength(r));
  fogFor(r);
}, { passive: false });

const sky = new THREE.HemisphereLight(0xd9e6ff, 0x202830, 0.9);
scene.add(sky);
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
const LIGHT = { sky: sky.intensity, sun: sun.intensity };   // the page's own; the world panel scales both
sun.position.set(2, -3, 5).multiplyScalar(4);          // fixed over the arena's middle, its shadows' box round the whole ground
sun.castShadow = true;
sun.shadow.mapSize.setScalar(Math.min(4096, renderer.capabilities.maxTextureSize));   // half a centimetre a texel
sun.shadow.camera.left = sun.shadow.camera.bottom = -11;
sun.shadow.camera.right = sun.shadow.camera.top = 11;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 45;
scene.add(sun);
scene.add(sun.target);

const GROUND_COLOUR = '#1b2230';                      // the page's own; the view panel changes it, for this browser only
// The ground's height, the body's ground_height: 0 on the flat arena (MuJoCo's plane), the sum of
// the server's waves (wavelength, direction, amplitude, phase) on the hills and the steep hills,
// read at the drawing's point plus the pose's offset (a recentre moves the ground with the body).
// The page draws the server's terrain; it never has one of its own.
let waves = [], offset = [0, 0];
let plateaus = [];                                     // the rocks arena's raised ground, in the terrain's frame
let rockHills = [];                                    // the rocks arena's rolling floor: body.py's ROCK_HILLS
function setArena(name, terrains, at) {
  waves = ((terrains || {})[name] || []).map(([w, d, a, ph]) => [2 * Math.PI / w * Math.cos(d), 2 * Math.PI / w * Math.sin(d), a, ph]);
  offset = at || [0, 0];
  const law = name === 'rocks' && described && described.rocks, reach = GROUND_RADIUS;
  plateaus = [];
  rockHills = law ? law.hills.map(([w, d, a, ph]) => [2 * Math.PI / w, d, a, ph]) : [];
  if (law)
    for (let i = Math.floor((offset[0] - reach - law.plateau_shift[0]) / law.plateau_cell) - 1; i <= Math.floor((offset[0] + reach - law.plateau_shift[0]) / law.plateau_cell) + 1; i++)
      for (let j = Math.floor((offset[1] - reach - law.plateau_shift[1]) / law.plateau_cell) - 1; j <= Math.floor((offset[1] + reach - law.plateau_shift[1]) / law.plateau_cell) + 1; j++) {
        const r = rockOf(i, j, law, PLATEAU);
        if (r.height) plateaus.push(r);
      }
}
function plateauHeight(X, Y) {                         // body.py's plateau layer at terrain point X, Y (0 off them)
  let h = 0;
  for (const r of plateaus) h = Math.max(h, rockHeight(r, X, Y));
  return h;
}
function hillsHeight(X, Y) {                          // body.py's _rock_hills at terrain point X, Y
  let h = 0;
  for (const [k, d, a, ph] of rockHills) h += a * (1 + Math.cos(k * Math.cos(d) * X + k * Math.sin(d) * Y + ph));
  return h;
}
function floorHeight(X, Y) {                           // the rocks' floor: the higher of the hills and a plateau
  return Math.max(hillsHeight(X, Y), plateauHeight(X, Y));
}
function groundHeight(x, y) {
  let h = plateaus.length || rockHills.length ? floorHeight(x + offset[0], y + offset[1]) : 0;
  for (const [kx, ky, a, ph] of waves) h += a * Math.cos(kx * (x + offset[0]) + ky * (y + offset[1]) + ph);
  return h;
}
function lay(geometry, lift) {                        // lifts every vertex of a z-up geometry onto the ground
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, groundHeight(p.getX(i), p.getY(i)) + lift);
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}
const ARENA_RADIUS = 10;                              // body.py's ARENA_RADIUS: the recentre's rim
const GROUND_RADIUS = ARENA_RADIUS + 0.5;
const ground = new THREE.Mesh(new THREE.RingGeometry(0.001, GROUND_RADIUS, 320, 220), new THREE.MeshStandardMaterial({ color: GROUND_COLOUR, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);
const GRID_COLOUR = '#262e3c';                        // the page's own; the two axes through the origin a shade lighter
let grid = null, gridHex = GRID_COLOUR;
function makeGrid(hex) {                              // the lines follow the ground: built from short segments, rebuilt to recolour
  gridHex = hex;
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  const line = new THREE.Color(hex), axes = new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.12);
  const pos = [], col = [], STEP = waves.length || plateaus.length || rockHills.length ? 0.05 : 11;   // flat: each line one segment
  for (let i = -Math.floor(GROUND_RADIUS / 0.25); i <= Math.floor(GROUND_RADIUS / 0.25); i++) {
    const c = i === 0 ? axes : line, u = i * 0.25, end = Math.sqrt(Math.max(0, GROUND_RADIUS * GROUND_RADIUS - u * u));   // the grid ends with the ground disc
    for (let t = -end; t < end - 1e-9; t += STEP) {
      const t1 = Math.min(t + STEP, end);
      for (const [x0, y0, x1, y1] of [[t, u, t1, u], [u, t, u, t1]]) {
        pos.push(x0, y0, groundHeight(x0, y0) + 0.001, x1, y1, groundHeight(x1, y1) + 0.001);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  grid = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
  scene.add(grid);
}
// The rocks: spider/body.py's rocks, cell by cell, from the server's law (describe's rocks) and the
// fixed hash (body.py's _grain), so the page draws the rocks the body meets: each rock the field MuJoCo holds,
// sampled on the same lattice (the law's step) and flat shaded, drawn around the pose's offset.
const M64 = (1n << 64n) - 1n;
function grain(i, j) {                                // body.py's _grain: the same 64-bit hash, in -1..1
  let h = ((BigInt.asUintN(64, BigInt(i)) * 0x9E3779B97F4A7C15n) ^ (BigInt.asUintN(64, BigInt(j)) * 0xC2B2AE3D27D4EB4Fn)) & M64;
  h ^= h >> 29n;
  h = (h * 0xBF58476D1CE4E5B9n) & M64;
  h ^= h >> 32n;
  return Number(h >> 11n) / 9007199254740992 * 2 - 1;
}
const GIANT_ROW = 2 ** 40;                            // body.py's GIANT_ROW: a lattice's draws lie this far along j times its number
const SMALL = 0, GIANT = 1, PLATEAU = 2;              // body.py's lattices
const plateauCache = new Map();
function offPlateaus(cx, cy, radius, law, giant) {    // body.py's _off_plateaus: off every bare plateau's foot (a giant off every one)
  const pi = Math.floor((cx - law.plateau_shift[0]) / law.plateau_cell), pj = Math.floor((cy - law.plateau_shift[1]) / law.plateau_cell);
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++) {
      const key = (pi + di) + ',' + (pj + dj);
      if (!plateauCache.has(key)) plateauCache.set(key, rockOf(pi + di, pj + dj, law, PLATEAU));
      const p = plateauCache.get(key);
      if (p.height && !(p.rocky && !giant) && Math.hypot(cx - p.cx, cy - p.cy) < p.radius + radius) return false;
    }
  return true;
}
function rockOf(i, j, law, layer = SMALL) {           // body.py's _rock_shape: 0 height for none
  const u = Array.from({ length: 48 }, (_, k) => (grain(48 * i + k, j + layer * GIANT_ROW) + 1) / 2), F = law.facets;
  const big = u[10] < law.big, giant = layer !== SMALL;
  const [cell, share, hr, rr] = layer === PLATEAU ? [law.plateau_cell, law.plateau_share, law.plateau_height, [0, 0]]
    : layer === GIANT ? [law.giant_cell, law.giant_share, law.giant_height, law.giant_radius]
    : [law.cell, law.share, big ? law.big_height : law.height, big ? law.big_radius : law.radius];
  const height = hr[0] + u[1] * (hr[1] - hr[0]), plateau = layer === PLATEAU;
  const narrow = plateau ? law.plateau_stretch + u[45] * (1 - law.plateau_stretch) : law.stretch + u[45] * (1 - law.stretch);
  const ramp = law.plateau_slope[0] + u[6] * (law.plateau_slope[1] - law.plateau_slope[0]);   // a plateau's: its top's reach chosen, its ramps added
  const level = Array.from({ length: F }, (_, k) => (law.plateau_top[0] + u[13 + k] * (law.plateau_top[1] - law.plateau_top[0])) / narrow + height / ramp);
  const radius = plateau ? 1.25 * Math.max(...level) : rr[0] + u[2] * (rr[1] - rr[0]);
  const [sx, sy] = plateau ? law.plateau_shift : [0, 0];   // body.py's _shift
  const cx = sx + i * cell + radius + u[3] * (cell - 2 * radius), cy = sy + j * cell + radius + u[4] * (cell - 2 * radius);
  const flanks = Array.from({ length: F }, (_, k) => {
    const angle = 2 * Math.PI * u[5] + 2 * Math.PI * (k + law.jitter * (u[21 + k] - 0.5)) / F;
    return [Math.cos(angle), Math.sin(angle), plateau ? level[k] : radius * (law.foot[0] + u[13 + k] * (law.foot[1] - law.foot[0])), angle + Math.PI / F];
  });
  const reach = law.apex * radius * u[11], turn = 2 * Math.PI * u[12];
  const there = u[0] < share && Math.hypot(cx, cy) - (giant ? radius : 0) >= law.clear && (plateau || offPlateaus(cx, cy, radius, law, layer === GIANT));
  if (plateau)                                        // level-topped, ramped all round, never a spike
    return { cx, cy, radius, flanks, spike: false, rocky: u[9] < law.plateau_rocky, height: there ? height : 0, slope: ramp,
             crown: flanks.map(f => [Math.cos(f[3]), Math.sin(f[3]), 0, height]),
             lean: 2 * Math.PI * u[7], tilt: 0, apex: [0, 0],
             axis: 2 * Math.PI * u[44], narrow, tone: u[46], warm: u[47] };
  const spike = u[9] < law.spike;
  return { cx, cy, radius, flanks, spike, height: there ? height : 0,
           slope: spike ? 1.05 * height / Math.min(...flanks.map(f => f[2])) : law.slope[0] + u[6] * (law.slope[1] - law.slope[0]),
           crown: flanks.map((f, k) => [Math.cos(f[3]), Math.sin(f[3]), law.crown[0] + u[29 + k] * (law.crown[1] - law.crown[0]), height * (0.85 + 0.15 * u[37 + k])]),
           lean: 2 * Math.PI * u[7], tilt: spike ? 0 : law.tilt * u[8],
           apex: spike ? [reach * Math.cos(turn), reach * Math.sin(turn)] : [0, 0],
           axis: 2 * Math.PI * u[44], narrow, tone: u[46], warm: u[47] };                // the page's own: the rock's colour, not the world's
}
function rockHeight(r, x, y) {                        // body.py's _rocks_height for one rock
  const dx = x - r.cx, dy = y - r.cy, ax = Math.cos(r.axis), ay = Math.sin(r.axis);
  const px = ax * dx + ay * dy - r.apex[0], py = (-ay * dx + ax * dy) / r.narrow - r.apex[1];
  if (!r.height || Math.hypot(dx, dy) >= r.radius) return 0;
  let h = r.height * (1 - r.tilt * (1 + (Math.cos(r.lean) * dx + Math.sin(r.lean) * dy) / r.radius) / 2);
  for (const [nx, ny, foot] of r.flanks) h = Math.min(h, r.slope * (foot - (nx * px + ny * py)));
  for (const [ux, uy, crown, rise] of r.crown) h = Math.min(h, rise - (r.spike ? r.slope : crown) * (ux * px + uy * py));
  return Math.max(h, 0);
}
const rockSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, flatShading: true, side: THREE.DoubleSide });
const rocks = new THREE.Group();
scene.add(rocks);
function rockMesh(r, law, ox, oy, s, lift = 0) {      // the field's triangles over the rock (every s m), its bare ground left out, raised by lift
  const i0 = Math.floor((r.cx - r.radius) / s), i1 = Math.ceil((r.cx + r.radius) / s);
  const j0 = Math.floor((r.cy - r.radius) / s), j1 = Math.ceil((r.cy + r.radius) / s), n = i1 - i0 + 1;
  const position = [], z = [], colour = [], inside = [];
  const base = new THREE.Color().setHSL(r.warm < 0.5 ? 0.6 : 0.08, 0.01 + 0.07 * Math.abs(2 * r.warm - 1), 0.2 + 0.42 * r.tone), c = new THREE.Color();   // basalt to limestone, cool or warm grey
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const hills = hillsHeight(i * s, j * s), speck = (grain(i, j) + 1) / 2;   // a fleck per node, darker at the foot
      const h = rockHeight(r, i * s, j * s), under = r.plateau ? lift : floorHeight(i * s, j * s);
      z.push(r.plateau ? Math.max(h - hills, 0) : h);   // a plateau of rock shows where it rises out of the hills
      inside.push(Math.hypot(i * s - ox, j * s - oy) <= GROUND_RADIUS);   // cut at the ground's disc, as the ground is
      position.push(i * s - ox, j * s - oy, under + (r.plateau ? Math.max(h, hills) : h));   // a small rock on the hill or plateau it lies on
      c.copy(base).multiplyScalar(0.72 + 0.28 * Math.min(1, h / Math.max(r.height, 1e-9) * 1.6) + 0.12 * (speck - 0.5));
      colour.push(c.r, c.g, c.b);
    }
  const index = [], at = (i, j) => (j - j0) * n + (i - i0);
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      if ((z[a] || z[b] || z[c]) && inside[a] && inside[b] && inside[c]) index.push(a, b, c);
      if ((z[a] || z[c] || z[d]) && inside[a] && inside[c] && inside[d]) index.push(a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, rockSkin);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function drawRocks(law, at) {                         // the small rocks on the field's lattice, the giants on every second node of it, the plateaus of rock every 10 cm
  for (const m of rocks.children) m.geometry.dispose();
  rocks.clear();
  if (!law) return;
  const [ox, oy] = at || [0, 0], reach = GROUND_RADIUS;
  for (const p of plateaus)                           // a plateau of rock: drawn as rock, a little above the ground it covers
    if (p.rocky && Math.hypot(p.cx - ox, p.cy - oy) <= reach + p.radius) rocks.add(rockMesh({ ...p, plateau: true }, law, ox, oy, 0.1, 0.004));
  for (const [layer, cell, step] of [[SMALL, law.cell, law.step], [GIANT, law.giant_cell, 2 * law.step]])
    for (let i = Math.floor((ox - reach) / cell) - 1; i <= Math.floor((ox + reach) / cell) + 1; i++)
      for (let j = Math.floor((oy - reach) / cell) - 1; j <= Math.floor((oy + reach) / cell) + 1; j++) {
        const r = rockOf(i, j, law, layer);
        if (r.height && Math.hypot(r.cx - ox, r.cy - oy) <= reach + r.radius) rocks.add(rockMesh(r, law, ox, oy, step));
      }
}
const rim = new THREE.Mesh(new THREE.RingGeometry(ARENA_RADIUS - 0.03, ARENA_RADIUS + 0.03, 512), new THREE.MeshBasicMaterial({ color: 0x357a38, side: THREE.DoubleSide }));
scene.add(rim);
let arenaDrawn = null;
function drawArena(name, terrains, at) {               // the ground, its grid and the rim, laid on the arena's terrain
  const key = name + ' ' + (name === 'flat' ? '' : (at || [0, 0]).join(','));
  if (key === arenaDrawn || (name !== 'flat' && !terrains)) return;   // a terrain is drawn once its waves are described
  arenaDrawn = key;
  setArena(name, terrains, at);
  drawRocks(name === 'rocks' ? described && described.rocks : null, at);
  lay(ground.geometry, 0);
  lay(rim.geometry, 0.002);
  makeGrid(gridHex);
}
drawArena('flat');

// --- the boulders: body.py's stones, each the hull MuJoCo holds as a solid of the world, fetched (/api/stones) when the
// pose's world changes (at a recentre, a change of arena or shrubs): per stone a tone for its rock, its corners in the
// body's frame of place and its faces. The page has none of its own: it shades what the physics holds.
const stones = new THREE.Group();
scene.add(stones);
const stoneSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, flatShading: true });
let stonesWorld = null, stonesAsked = null;
function stoneGeometry([tone, corners, faces]) {   // flat faces, each a little lighter or darker, darker toward the foot
  const position = [], colour = [], c = new THREE.Color();
  const base = new THREE.Color().setHSL(0.07 + 0.05 * tone, 0.06 + 0.06 * tone, 0.32 + 0.2 * tone);
  let top = 0;
  for (let i = 2; i < corners.length; i += 3) top = Math.max(top, corners[i]);
  for (let f = 0; f < faces.length; f += 3) {
    const shade = 0.86 + 0.28 * ((grain(f, Math.round(tone * 1000)) + 1) / 2 - 0.5);   // a fixed speck per face
    for (let k = 0; k < 3; k++) {
      const i = 3 * faces[f + k], z = corners[i + 2];
      position.push(corners[i], corners[i + 1], z);
      c.copy(base).multiplyScalar(shade * (0.7 + 0.3 * Math.min(1, Math.max(0, z) / Math.max(top, 1e-6) * 1.5)));
      colour.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.computeVertexNormals();
  return g;
}
function drawStones(list) {
  for (const m of stones.children) m.geometry.dispose();
  stones.clear();
  for (const stone of list) {
    const corners = stone[1];
    let near = Infinity;                               // a stone wholly beyond the ground drawn is left out, as a shrub is
    for (let i = 0; i < corners.length; i += 3) near = Math.min(near, Math.hypot(corners[i], corners[i + 1]));
    if (near > GROUND_RADIUS) continue;
    const mesh = new THREE.Mesh(stoneGeometry(stone), stoneSkin);
    mesh.castShadow = mesh.receiveShadow = true;
    stones.add(mesh);
  }
}
async function showStones(world, arena) {
  if (arena !== 'boulders') { if (stonesWorld !== null) { drawStones([]); stonesWorld = null; } return; }
  if (world === stonesWorld || world === stonesAsked) return;
  stonesAsked = world;
  try {
    const r = await (await fetch('/api/stones')).json();
    stonesWorld = r.world;
    drawStones(r.stones);
  } catch (e) { /* the next pose asks again */ }
  stonesAsked = null;
}

// --- the grasshoppers (grasshopper.js): their places the world's, from the pose; their moving on the spot the page's
const grasshopper = new Grasshoppers();
scene.add(grasshopper.group);

// Placing food: the food panel's place button, then a click on the ground (not a drag, which turns the view) sends
// the point to the server, which keeps it as the world's. The page places nothing itself.
let placing = false;
const pointer = { x: 0, y: 0 }, raycaster = new THREE.Raycaster();
function setPlacing(on) {
  placing = on;
  canvas.classList.toggle('placing', on);
  document.getElementById('food-place').classList.toggle('on', on);
}
canvas.addEventListener('pointerdown', e => { pointer.x = e.clientX; pointer.y = e.clientY; });
canvas.addEventListener('pointerup', async e => {
  if (!placing || e.button !== 0 || Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 5) return;
  const box = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1), camera);
  const hit = raycaster.intersectObjects([ground, stones, rocks], true)[0];
  if (!hit) return;
  setPlacing(false);
  await control({ op: 'prey', value: { x: hit.point.x, y: hit.point.y, kind: $('food').value } });
});
window.addEventListener('keydown', e => { if (e.key === 'Escape' && placing) setPlacing(false); });
document.getElementById('food-place').addEventListener('click', () => setPlacing(!placing));
document.getElementById('food-scatter').addEventListener('click', () => control({ op: 'prey_scatter' }));
document.getElementById('food-clear').addEventListener('click', () => control({ op: 'prey_clear' }));
document.getElementById('food-refill').addEventListener('change', e => control({ op: 'prey_refill', value: e.target.checked }));

// --- the shrubs (shrubs.js): the world's, drawn where the pose says they stand (none from a server older than they are)
const shrubs = new Shrubs();
scene.add(shrubs.group);

// --- the surface: a meadow, gravel, or both, painted on the ground. How the world is drawn, not
// its law: the body's contact and the reward are the same on every surface, the brain senses no
// colour, and the choice lives in this browser only. Drawn on canvases here, nothing is loaded.
const SURFACE_TILE = 0.5;                             // metres one tile covers
function seeded(seed) {                               // a small deterministic generator, so a surface looks the same on every load
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function tileCanvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }
function wrapped(size, x, y, r, draw) {               // draws at a point and at its copies across the edges, so the tile repeats seamlessly
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    if (x + dx < -r || x + dx > size + r || y + dy < -r || y + dy > size + r) continue;
    draw(x + dx, y + dy);
  }
}
function meadowTile(size = 512) {
  const colour = tileCanvas(size), height = tileCanvas(size), rnd = seeded(7);
  const c = colour.getContext('2d'), h = height.getContext('2d');
  c.fillStyle = '#2f4a1f'; c.fillRect(0, 0, size, size);
  h.fillStyle = '#404040'; h.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {                     // soft patches of lighter and darker soil under the grass
    const x = rnd() * size, y = rnd() * size, r = 10 + rnd() * 40, g = rnd() < 0.5 ? 'rgba(70,95,35,0.25)' : 'rgba(25,40,15,0.3)';
    wrapped(size, x, y, r, (px, py) => { c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 2 * Math.PI); c.fill(); });
  }
  c.lineCap = h.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {                    // blades: short strokes leaning one way, lighter at the tip
    const x = rnd() * size, y = rnd() * size, len = 4 + rnd() * 10, lean = -0.6 + rnd() * 1.2 - 1.57;
    const ex = Math.cos(lean) * len, ey = Math.sin(lean) * len;
    const l = 22 + rnd() * 22, hue = 78 + rnd() * 34, w = 0.8 + rnd() * 1.1;
    wrapped(size, x, y, len, (px, py) => {
      c.strokeStyle = `hsl(${hue},${45 + rnd() * 20}%,${l}%)`; c.lineWidth = w;
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + ex, py + ey); c.stroke();
      const v = 90 + Math.round(rnd() * 120); h.strokeStyle = `rgb(${v},${v},${v})`; h.lineWidth = w;
      h.beginPath(); h.moveTo(px, py); h.lineTo(px + ex, py + ey); h.stroke();
    });
  }
  for (let i = 0; i < 40; i++) {                      // a few small flowers, white and yellow
    const x = rnd() * size, y = rnd() * size, col = rnd() < 0.6 ? '#e8e4d0' : '#e2c43c';
    wrapped(size, x, y, 3, (px, py) => { c.fillStyle = col; c.beginPath(); c.arc(px, py, 1.6, 0, 2 * Math.PI); c.fill(); });
  }
  return { colour, height };
}
function gravelTile(size = 512) {
  const colour = tileCanvas(size), height = tileCanvas(size), rnd = seeded(11);
  const c = colour.getContext('2d'), h = height.getContext('2d');
  c.fillStyle = '#3a352e'; c.fillRect(0, 0, size, size);
  h.fillStyle = '#202020'; h.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {                    // stones: rounded, of greys and browns, lit from one side
    const x = rnd() * size, y = rnd() * size, rx = 3 + rnd() * 9, ry = rx * (0.55 + rnd() * 0.45), rot = rnd() * Math.PI;
    const base = 70 + rnd() * 90, warm = rnd() * 18;
    const fill = `rgb(${base + warm},${base + warm * 0.6},${base})`, lit = `rgba(255,250,240,${0.12 + rnd() * 0.12})`;
    const hv = 120 + Math.round(rnd() * 135);
    wrapped(size, x, y, rx + 2, (px, py) => {
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(px + 1.2, py + 1.6, rx, ry, rot, 0, 2 * Math.PI); c.fill();
      c.fillStyle = fill; c.beginPath(); c.ellipse(px, py, rx, ry, rot, 0, 2 * Math.PI); c.fill();
      c.fillStyle = lit; c.beginPath(); c.ellipse(px - rx * 0.25, py - ry * 0.3, rx * 0.5, ry * 0.45, rot, 0, 2 * Math.PI); c.fill();
      const g = h.createRadialGradient(px, py, 0, px, py, rx);
      g.addColorStop(0, `rgb(${hv},${hv},${hv})`); g.addColorStop(1, 'rgb(40,40,40)');
      h.fillStyle = g; h.beginPath(); h.ellipse(px, py, rx, ry, rot, 0, 2 * Math.PI); h.fill();
    });
  }
  return { colour, height };
}
// Meadow and gravel together: the whole disc on one canvas, gravel under a meadow cut by a
// smooth mask of the same waves wherever it is drawn, so paths of gravel wind through the grass.
function mixedDisc(meadow, gravel, per = 186) {
  const span = 11, size = per * (span / SURFACE_TILE);   // whole tiles, so the disc's canvas repeats seamlessly every 11 m
  const out = { colour: tileCanvas(size), height: tileCanvas(size) };
  const M = 256, mask = tileCanvas(M), m = mask.getContext('2d'), img = m.createImageData(M, M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const u = 2 * Math.PI * i / M, w = 2 * Math.PI * j / M;   // whole waves over the 11 m, so the mask repeats with the canvas
    const v = Math.sin(2 * u + 0.4) + Math.sin(2 * w - 1.1) + 0.8 * Math.sin(u + w + 2.0) + 0.6 * Math.sin(4 * u - 3 * w);
    const a = Math.max(0, Math.min(1, (v + 0.35) / 0.5));   // meadow where the sum is high, a soft edge of a few centimetres
    img.data[(j * M + i) * 4 + 3] = Math.round(255 * a);
  }
  m.putImageData(img, 0, 0);
  for (const key of ['colour', 'height']) {
    const ctx = out[key].getContext('2d'), layer = tileCanvas(size), l = layer.getContext('2d');
    const paint = (target, src) => { const p = target.createPattern(src[key], 'repeat'); p.setTransform(new DOMMatrix().scale(per / src[key].width)); target.fillStyle = p; target.fillRect(0, 0, size, size); };
    paint(ctx, gravel);
    paint(l, meadow);
    l.globalCompositeOperation = 'destination-in'; l.imageSmoothingEnabled = true; l.drawImage(mask, 0, 0, size, size);
    ctx.drawImage(layer, 0, 0);
  }
  return out;
}
const surfaces = {};                                   // built on first use, then kept
function surfaceMaps(name) {
  if (surfaces[name]) return surfaces[name];
  const made = name === 'meadow' ? meadowTile() : name === 'gravel' ? gravelTile()
    : mixedDisc(surfaceMaps('meadow').source, surfaceMaps('gravel').source);
  const repeat = name === 'mixed' ? 1 : 11 / SURFACE_TILE;   // the ring's uv spans its 11 m diameter once
  const texture = (canvas, colour) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return (surfaces[name] = { source: made, map: texture(made.colour, true), bump: texture(made.height, false) });
}
let surfaceName = 'plain', groundHex = GROUND_COLOUR;
function setSurface(name) {
  surfaceName = name;
  const mat = ground.material;
  if (name === 'plain') { mat.map = null; mat.bumpMap = null; mat.color.set(groundHex); }
  else {
    const s = surfaceMaps(name);
    mat.map = s.map; mat.bumpMap = s.bump; mat.bumpScale = name === 'meadow' ? 1.2 : 2.5;
    mat.color.set('#ffffff');
  }
  mat.needsUpdate = true;
}
let viewFollows = true;                             // the view panel's choice: the camera follows the spider, or stays
function setView(value) { viewFollows = value !== 'fixed'; }
function setGroundColour(hex) { groundHex = hex; if (surfaceName === 'plain') ground.material.color.set(hex); }

// --- the spider ----------------------------------------------------------------------------
// The tarantula's dress on the model's body: the torso ellipsoid is the prosoma that
// carries the legs, the abdomen and waist are the model's too; eyes and chelicerae are the page's
// (the model's head sphere is under the chelicerae). The group is posed by the torso's place and quaternion;
// a leg runs from inside the prosoma (the coxa) to MuJoCo's hip, knee, ankle and foot, brought into the
// torso's frame. The page does no kinematics: every joint point is the model's.
// Drawn radii, chosen by eye after a red-knee tarantula's photograph (a leg about a fifth of the
// prosoma's width, hair included); the model's femur and tibia capsules are as thick (shape.leg_radius:
// femur, tibia, tarsus); its tarsus stays thinner than the foot, so the foot meets the floor.
const FEMUR_R = 0.021, TIBIA_R = 0.018, COXA_R = 0.024, TARSUS_R = 0.013;
const ROOT_Y = 0.03;                                  // where a leg leaves the body: well inside the ellipsoid
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _c3 = new THREE.Vector3(), _yUp = new THREE.Vector3(0, 1, 0);
function placeCylinder(mesh, a, b, radius) {
  _d.subVectors(b, a);
  const length = _d.length();
  mesh.position.copy(a).addScaledVector(_d, 0.5);
  mesh.scale.set(radius, length, radius);
  mesh.quaternion.setFromUnitVectors(_yUp, _d.normalize());
}
const spider = new THREE.Group();
scene.add(spider);
// Two dresses on the one body, one of them shown: the tarantula, and the robot (robot.js).
const tarantula = new THREE.Group();
const robot = new Robot(renderer);
spider.add(tarantula, robot.group);
let look = 'robot';                                  // the page's first look; a choice in the body panel is kept in this browser
function setLook(name) {
  look = name === 'tarantula' ? 'tarantula' : 'robot';
  tarantula.visible = look === 'tarantula';
  robot.group.visible = look === 'robot';
  if (lastPose) draw(lastPose);                      // a paused life sends no new pose: dress the last one
}
// Colours after a red-knee tarantula's photograph: black legs with orange knees and pale rings,
// an orange-tan prosoma with a dark star at its centre, a dark brown abdomen with brown hair.
// Underneath, as on a tarantula's ventral side: a black sternum under the prosoma and a black
// belly under the abdomen with two pairs of pale book-lung patches at its front, so a body on
// its back shows its underside.
const BLACK = 0x15110e, ORANGE = 0xe0662a, RING = 0xd08850, TAN = 0xd48a4c, STAR = 0x2a1a12;
const ABDOMEN_BROWN = 0x24170f, STERNUM = 0x0b0807, BELLY = 0x0a0706, BOOK_LUNG = 0xb8a07a;
// The body panel's colours (how the spider is drawn, never a law: the brain senses no colour): the
// prosoma, the abdomen, the legs and the knees, each the photograph's until this browser picks another.
// The markings (the star, the sternum, the belly, the book lungs, the eyes and fangs) keep theirs; the
// hair, the rings and the black bristles follow the colour they grow on, by the same channel ratios.
const SKIN_OWN = { prosoma: TAN, abdomen: ABDOMEN_BROWN, legs: BLACK, knees: ORANGE };
const SKIN = { ...SKIN_OWN };
const ROBOT_SKIN = { ...ROBOT_OWN };       // the robot keeps colours of its own in the same four fields
function shade(base, from, to) {           // base moved as from moved to, channel by channel
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const b = (base >> shift) & 255, f = (from >> shift) & 255, t = (to >> shift) & 255;
    out |= Math.min(255, Math.round(f ? b * t / f : t)) << shift;
  }
  return out;
}
const painted = [], legPainted = [];        // every painted geometry and its colour, to paint again
let paintingLegs = false;                   // buildBody's legs are made again with every description
const legSkin = new THREE.MeshStandardMaterial({ color: BLACK, roughness: 0.85, metalness: 0.05 });
const bandSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });   // painted legs
const proSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });     // painted prosoma
const abdomenSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });   // painted abdomen
const kneeSkin = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.8, metalness: 0.0 });
const ankleSkin = new THREE.MeshStandardMaterial({ color: RING, roughness: 0.85, metalness: 0.0 });
const hairSkin = new THREE.LineBasicMaterial({ color: 0x0a0807, transparent: true, opacity: 0.8 });
const paintedHair = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 });
const _c = new THREE.Color();
// Paint a geometry vertex by vertex: colour(x, y, z) in its own unit space gives a hex colour.
function paint(geometry, colour) {
  const p = geometry.attributes.position, cols = [];
  for (let i = 0; i < p.count; i++) { _c.setHex(colour(p.getX(i), p.getY(i), p.getZ(i))); cols.push(_c.r, _c.g, _c.b); }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  (paintingLegs ? legPainted : painted).push({ geometry, colour, pairs: false });
  return geometry;
}
// Paint a painted geometry again from its colour: a surface vertex by vertex, a bristle by its root.
function repaint({ geometry, colour, pairs }) {
  const p = geometry.attributes.position, c = geometry.attributes.color;
  for (let i = 0; i < p.count; i += pairs ? 2 : 1) {
    _c.setHex(typeof colour === 'function' ? colour(p.getX(i), p.getY(i), p.getZ(i)) : colour);
    c.setXYZ(i, _c.r, _c.g, _c.b);
    if (pairs) c.setXYZ(i + 1, _c.r, _c.g, _c.b);
  }
  c.needsUpdate = true;
}
function paintSkin() {
  legSkin.color.setHex(SKIN.legs);
  padSkin.color.setHex(SKIN.legs);
  hairSkin.color.setHex(shade(0x0a0807, BLACK, SKIN.legs));
  kneeSkin.color.setHex(SKIN.knees);
  ankleSkin.color.setHex(shade(RING, ORANGE, SKIN.knees));
  for (const entry of painted.concat(legPainted)) repaint(entry);
  robot.paint(ROBOT_SKIN);
}
// The prosoma: tan, with a dark star of eight rays at the top centre and the black sternum below.
const prosomaColour = (x, y, z) => (z < -0.3 ? STERNUM : z + 0.14 * Math.cos(8 * Math.atan2(y, x)) > 0.72 ? STAR : SKIN.prosoma);
// The abdomen in its own unit space (x toward the prosoma, z up): brown above, black below, and
// the book lungs as two pale pairs on the belly's front.
const bookLung = (x, y, z) => z < -0.45 && Math.abs(Math.abs(y) - 0.3) < 0.12 && (Math.abs(x - 0.62) < 0.08 || Math.abs(x - 0.38) < 0.08);
const abdomenColour = (x, y, z) => (bookLung(x, y, z) ? BOOK_LUNG : z < -0.25 ? BELLY : SKIN.abdomen);
// Along a leg segment (y from -0.5 at its root to 0.5 at its end): the femur's end, the patella
// and a ring before the ankle are orange; the rest is black.
const ring = () => shade(RING, ORANGE, SKIN.knees);
const femurColour = (x, y) => (y > 0.38 ? SKIN.knees : SKIN.legs);
const tibiaColour = (x, y) => (y < -0.3 ? SKIN.knees : y > 0.2 && y < 0.32 ? ring() : SKIN.legs);
const tarsusColour = (x, y) => (y < -0.3 ? ring() : SKIN.legs);
let hairSeed = 7;
const hairRand = () => (hairSeed = (hairSeed * 1664525 + 1013904223) % 4294967296) / 4294967296;
// Bristles in a mesh's own unit space: they inherit its scale, so a scaled cylinder or sphere stays hairy.
// colour: a hex, a function (x, y, z) -> hex for painted hair, or none for black.
function hairs(count, onSphere, lengthMin, lengthMax, colour) {
  const pts = [], cols = [];
  for (let i = 0; i < count; i++) {
    const len = lengthMin + (lengthMax - lengthMin) * hairRand();
    if (onSphere) {
      const u = 2 * hairRand() - 1, t = 2 * Math.PI * hairRand(), r = Math.sqrt(1 - u * u);
      const x = r * Math.cos(t), y = u, z = r * Math.sin(t);
      pts.push(x, y, z, x * (1 + len), y * (1 + len), z * (1 + len));
      if (colour) { _c.setHex(typeof colour === 'function' ? colour(x, y, z) : colour); cols.push(_c.r, _c.g, _c.b, _c.r, _c.g, _c.b); }
    } else {
      const t = 2 * Math.PI * hairRand(), y = hairRand() - 0.5, tilt = 0.06 * (hairRand() - 0.5);
      const x = Math.cos(t), z = Math.sin(t);
      pts.push(x, y, z, x * (1 + len), y + tilt, z * (1 + len));
      if (colour) { _c.setHex(typeof colour === 'function' ? colour(x, y, z) : colour); cols.push(_c.r, _c.g, _c.b, _c.r, _c.g, _c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  if (!colour) return new THREE.LineSegments(g, hairSkin);
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  (paintingLegs ? legPainted : painted).push({ geometry: g, colour, pairs: true });
  return new THREE.LineSegments(g, paintedHair);
}
const prosoma = new THREE.Mesh(paint(new THREE.SphereGeometry(1, 48, 32), prosomaColour), proSkin);   // the model's torso ellipsoid
prosoma.castShadow = true;
prosoma.add(hairs(500, true, 0.08, 0.18, (x, y, z) => (z < -0.3 ? 0x1a1410 : prosomaColour(x, y, z) === STAR ? STAR : shade(0xf0b070, TAN, SKIN.prosoma))));
tarantula.add(prosoma);
const abdomen = new THREE.Mesh(paint(new THREE.SphereGeometry(1, 64, 48), abdomenColour), abdomenSkin);
abdomen.castShadow = true;
abdomen.add(hairs(1200, true, 0.08, 0.22, (x, y, z) => (z < -0.25 ? 0x1a1410 : shade(0x7a5034, ABDOMEN_BROWN, SKIN.abdomen))));   // brown hair above, black below
tarantula.add(abdomen);
const waist = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), legSkin);   // the pedicel
tarantula.add(waist);
const eyeSkin = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.08, metalness: 0.3 });   // black and glossy
// Eight eyes on the prosoma's front, after a tarantula's face: two large ones in the middle, a row
// of four small ones below them, and one small eye on each side, higher and further out.
// Each is (y, z, radius) in metres; buildBody seats it on the torso ellipsoid.
const EYES = [
  [0.012, 0.040, 0.009], [-0.012, 0.040, 0.009],      // the large middle pair
  [0.006, 0.026, 0.005], [-0.006, 0.026, 0.005],      // the row of four below
  [0.019, 0.027, 0.0045], [-0.019, 0.027, 0.0045],
  [0.030, 0.044, 0.0045], [-0.030, 0.044, 0.0045],    // the side pair, higher and further out
];
const EYE_SINK = 0.4;                                  // share of an eye's radius set into the body
const eyes = EYES.map(([, , r]) => {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), eyeSkin);
  tarantula.add(eye);
  return eye;
});
function seatEyes([a, b, c]) {
  // An eye's centre lies on the torso ellipsoid at its (y, z), moved inward along the surface
  // normal so the eye sits in the body instead of floating in front of it.
  EYES.forEach(([y, z, r], i) => {
    const x = a * Math.sqrt(Math.max(0, 1 - (y / b) ** 2 - (z / c) ** 2));
    const n = new THREE.Vector3(x / (a * a), y / (b * b), z / (c * c)).normalize();
    eyes[i].position.set(x, y, z).addScaledVector(n, -EYE_SINK * r);
  });
}
// Chelicerae: two stout basal segments reaching forward and down from under the eyes, each
// ending in a fang that curves down and inward, the way a tarantula's hang. Drawn in the frame of
// the model's head sphere (buildBody puts the group at head_x) and kept inside it (radius 0.055):
// the floor stops at that sphere, so a fang inside it never reaches into the ground.
const fangSkin = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.3, metalness: 0.45 });
const chelicerae = new THREE.Group();
tarantula.add(chelicerae);
for (const sgn of [-1, 1]) {
  const root = new THREE.Vector3(-0.015, sgn * 0.022, -0.010), joint = new THREE.Vector3(0.020, sgn * 0.024, -0.028);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), legSkin);
  placeCylinder(base, root, joint, 0.013);
  base.castShadow = true;
  base.add(hairs(40, false, 0.3, 0.6));
  chelicerae.add(base);
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), legSkin);   // rounds the joint
  knuckle.position.copy(joint);
  chelicerae.add(knuckle);
  const curve = new THREE.QuadraticBezierCurve3(joint, new THREE.Vector3(0.032, sgn * 0.020, -0.036),
                                                new THREE.Vector3(0.027, sgn * 0.013, -0.042));
  const fang = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0045, 8, false), fangSkin);
  fang.castShadow = true;
  chelicerae.add(fang);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.010, 8), fangSkin);   // the point, along the curve's end
  const end = curve.getPoint(1), tangent = curve.getTangent(1);
  tip.position.copy(end).addScaledVector(tangent, 0.004);
  tip.quaternion.setFromUnitVectors(_yUp, tangent);
  chelicerae.add(tip);
}
const unit = new THREE.CylinderGeometry(1, 1, 1, 12);
const femurShape = paint(new THREE.CylinderGeometry(1, 0.85, 1, 12, 16), femurColour);   // +y end goes to the knee
const tibiaShape = paint(new THREE.CylinderGeometry(0.8, 1, 1, 12, 16), tibiaColour);   // knee (-y) to ankle (+y), tapering a little
let tarsusShape = null;                              // ankle to foot: tapers to the model's foot sphere, made in buildBody
const padSkin = new THREE.MeshStandardMaterial({ color: BLACK, roughness: 0.95, metalness: 0.0 });   // the foot's tip: black and matt
const padShape = new THREE.SphereGeometry(1, 12, 10);   // scaled to the model's foot sphere
const legs = [];                                     // built from /api/describe: the world says how many legs
function buildBody(shape, count) {
  robot.build(shape, count);
  prosoma.scale.set(...shape.body);
  seatEyes(shape.body);
  chelicerae.position.set(shape.head_x, 0, 0);
  abdomen.scale.set(...shape.abdomen);               // the model's abdomen and waist: they lie on the floor, never in it
  abdomen.position.set(...shape.abdomen_pos);
  placeCylinder(waist, new THREE.Vector3(...shape.waist[0]), new THREE.Vector3(...shape.waist[1]), shape.waist_radius);
  for (const leg of legs) { tarantula.remove(leg.coxa, leg.hipJoint, leg.femur, leg.tibia, leg.knee, leg.tarsus, leg.ankle, leg.pad, leg.claw); scene.remove(leg.foot); }
  legs.length = 0;
  legPainted.length = 0;                             // the old legs' paint goes with them
  paintingLegs = true;
  tarsusShape = paint(new THREE.CylinderGeometry(shape.foot_radius / TARSUS_R, 1, 1, 12, 8), tarsusColour);   // its tip is the foot sphere
  for (let i = 0; i < count; i++) {
    const femur = new THREE.Mesh(femurShape, bandSkin), tibia = new THREE.Mesh(tibiaShape, bandSkin);
    femur.castShadow = tibia.castShadow = true;
    femur.add(hairs(160, false, 0.3, 0.7, femurColour));
    tibia.add(hairs(200, false, 0.3, 0.8, tibiaColour));
    const tarsus = new THREE.Mesh(tarsusShape, bandSkin);   // the model's tarsus: the foot, a fixed bend at the ankle
    tarsus.castShadow = true;
    tarsus.add(hairs(60, false, 0.3, 0.7, tarsusColour));
    const ankle = new THREE.Mesh(new THREE.SphereGeometry(TIBIA_R * 0.8, 10, 8), ankleSkin);   // rounds the bend
    const knee = new THREE.Mesh(new THREE.SphereGeometry(FEMUR_R * 1.15, 12, 10), kneeSkin);   // the patella
    const coxa = new THREE.Mesh(unit, legSkin);       // body to hip: the model's hip sits at the ellipsoid's rim
    coxa.castShadow = true;
    coxa.add(hairs(60, false, 0.2, 0.5));
    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(COXA_R, 12, 10), legSkin);
    hipJoint.castShadow = true;
    const pad = new THREE.Mesh(padShape, padSkin);   // the foot's rounded tip: the model's foot sphere, no ball of its own
    pad.scale.setScalar(shape.foot_radius);
    pad.castShadow = true;
    pad.add(hairs(25, true, 0.2, 0.5));
    const claw = new THREE.Mesh(unit, padSkin);     // the model's claw, when the body has one: drawn where the pose puts its tip
    claw.castShadow = true;
    claw.visible = false;
    tarantula.add(claw);
    const foot = new THREE.Mesh(new THREE.CircleGeometry(0.02, 16), new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.8 }));
    for (const m of [coxa, hipJoint, femur, tibia, knee, tarsus, ankle, pad]) { m.visible = false; tarantula.add(m); }   // until the first pose places them
    foot.visible = false;
    scene.add(foot);                                 // planted discs lie in the world, on the ground
    legs.push({ coxa, hipJoint, femur, tibia, knee, tarsus, ankle, pad, claw, foot, clawRadius: shape.claw_radius || 0.002 });
  }
  paintingLegs = false;
}

const target = new THREE.Vector3();
let firstFrame = true;
let lastPose = null;
function draw(pose) {
  lastPose = pose;
  drawArena(pose.arena || 'flat', described && described.terrains, pose.offset);
  shrubs.draw(pose.shrubs || [], GROUND_RADIUS - 0.3);
  showStones(pose.world, pose.arena);
  grasshopper.draw(pose.prey, GROUND_RADIUS - 0.3);
  const fed = (pose.prey || []).length;
  if (pose.refill !== undefined && document.activeElement !== $('food-refill')) $('food-refill').checked = pose.refill;
  const count = kind => (pose.prey || []).filter(p => (p[7] || 'grasshopper') === kind).length;
  const placed = [['grasshopper', count('grasshopper')], ['beetle', count('beetle')]].filter(([, n]) => n)
    .map(([kind, n]) => `${n} ${kind}${n === 1 ? '' : 's'}`).join(', ');
  $('food-line').textContent = (fed ? `${placed} placed` : 'none placed')
    + (lastEaten ? ` · ${lastEaten} eaten` : '');
  spider.position.set(pose.x, pose.y, pose.z);
  const [w, x, y, z] = pose.quat;                    // MuJoCo's order; three.js takes x, y, z, w
  spider.quaternion.set(x, y, z, w);
  spider.updateMatrixWorld();                        // the legs' world points come into the torso's frame
  for (let i = 0; i < legs.length && i < pose.legs.length; i++) {
    const [hx, hy, hz, kx, ky, kz, ax, ay, az, fx, fy, fz, cx, cy, cz] = pose.legs[i];
    const leg = legs[i];
    spider.worldToLocal(_h.set(hx, hy, hz));
    spider.worldToLocal(_a.set(kx, ky, kz));
    spider.worldToLocal(_b.set(fx, fy, fz));
    spider.worldToLocal(_k.set(ax, ay, az));
    // Where the coxa leaves the body. Its own vector: placeCylinder works in _d, so passing _d as
    // the start point would place every coxa by its direction instead (stubs mid-body).
    _r.set(_h.x * 0.85, Math.sign(_h.y) * ROOT_Y, _h.z - 0.004);
    leg.foot.visible = pose.planted[i];              // a foot on the floor: a disc on the floor under it
    leg.foot.position.set(fx, fy, groundHeight(fx, fy) + 0.003);
    if (look === 'robot') {
      const tip = cx === undefined ? null : spider.worldToLocal(_c3.set(cx, cy, cz));
      robot.place(i, _r, _h, _a, _k, _b, tip, pose.planted[i]);
      continue;
    }
    placeCylinder(leg.coxa, _r, _h, COXA_R);
    leg.hipJoint.position.copy(_h);
    placeCylinder(leg.femur, _h, _a, FEMUR_R);
    placeCylinder(leg.tibia, _a, _k, TIBIA_R);
    placeCylinder(leg.tarsus, _k, _b, TARSUS_R);
    leg.ankle.position.copy(_k);
    leg.knee.position.copy(_a);
    leg.pad.position.copy(_b);
    leg.coxa.visible = leg.hipJoint.visible = leg.femur.visible = leg.tibia.visible = leg.knee.visible = leg.tarsus.visible = leg.ankle.visible = leg.pad.visible = true;
    leg.claw.visible = cx !== undefined;            // the pawl's claw, from the foot's centre to its tip
    if (leg.claw.visible) placeCylinder(leg.claw, _b, spider.worldToLocal(_r.set(cx, cy, cz)), leg.clawRadius);
  }
  const next = new THREE.Vector3(pose.x, pose.y, groundHeight(pose.x, pose.y) + 0.08);
  if (!viewFollows && !firstFrame) next.copy(target);   // a fixed view: the camera stays where it is, the spider may walk out of it
  if (firstFrame || next.distanceTo(target) > 1.0) {   // a recentre: jump with the spider
    camera.position.sub(target).add(next);
    target.copy(next);
    firstFrame = false;
  } else {
    const before = target.clone();
    target.lerp(next, 0.15);
    camera.position.add(target).sub(before);
  }
  controls.target.copy(target);
}


function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
(function frame() {
  controls.update();
  grasshopper.update(performance.now() / 1000);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
})();

// --- HUD -----------------------------------------------------------------------------------
const $ = id => document.getElementById(id);
const fmt = (v, d = 3) => (v === null || v === undefined) ? '–' : Number(v).toFixed(d);

// The reward & pay panel: one bar per term of the law on one scale (given green, taken red), the
// terms' sum before the cap against the cap and what was paid after it, and the mean reward of
// every block since the page opened. Readings of the blocks the server sends; it computes no reward.
const PAY_SCALES = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25];
const payHistory = new Map();                // block moment -> its mean reward a moment
const PAY_HISTORY = 300;
// the term bars, their sum, "paid" and the capped share read the last PAY_BLOCKS blocks (of
// spider/life.py's BLOCK, 100 moments each): 300 moments, a few seconds behind the body; the
// server sends 12, and the reward line above keeps the mean over all of them
const PAY_BLOCKS = 3;
// Rows read from the blocks change with every block, several times a second at a fast pace:
// each is rewritten at most once a second, with the newest values then, so it can be read.
const STEADY_EVERY_MS = 1000;
const steadyAt = new Map();
function steady(id, text, className) {
  const now = performance.now();
  if (now - (steadyAt.get(id) || -Infinity) < STEADY_EVERY_MS) return;
  steadyAt.set(id, now);
  const el = $(id);
  el.textContent = text;
  if (className !== undefined) el.className = className;
}
// The long record's verdict in one line: the best window's reward and when it came, how long ago
// the last progress was, the last full window against what progress needs; red once that is past
// the stall the server names.
function showProgress(p, moments) {
  const el = $('progress');
  if (!p) { el.textContent = '–'; el.className = 'v'; return; }
  const n = v => Math.round(v).toLocaleString('en-US');
  const from = p.since > 0 ? ` · counted from ${n(p.since)}` : '';
  if (p.best === null) {
    el.textContent = `first window at ${n(p.since + p.span)}` + (p.quiet > p.span ? ` · ${n(p.quiet)} moments` : '') + from;
  } else {
    // the last full window counted under this law, and what the next must beat to be progress
    const rows = (p.rows || []).filter(r => r.moment > p.since);
    const last = rows.length ? rows[rows.length - 1] : null;
    const next = last && last.moment !== p.best_at
      ? ` · last window ${fmt(last.reward_per_moment, 3)}, needs over ${fmt(p.best + p.margin, 3)}` : '';
    el.textContent = (p.stalled ? '⚠ no progress for ' : 'last progress ') + `${n(p.quiet)} moments`
      + ` · best ${fmt(p.best, 3)} at ${n(p.best_at)}` + next + from;
  }
  el.className = 'v' + (p.stalled ? ' warn' : '');
}
// The motor outputs on a rail, as a bar. Not coloured as an alarm: an output at rest counts as on
// a rail, so a slot of twenty-seven with one clear answer reads 0.96 and a newborn about 0.9.
// No brain, or no settled state yet, is no reading and an empty bar.
function saturationBar(value) {
  const none = value === null || value === undefined;
  const now = performance.now();
  if (now - (steadyAt.get('saturation') || -Infinity) < STEADY_EVERY_MS) return;
  steadyAt.set('saturation', now);
  $('saturation-fill').style.width = (none ? 0 : Math.max(0, Math.min(1, value)) * 100) + '%';
  $('saturation').textContent = none ? '–' : fmt(value, 2);
}
// The recall memory's slots as one bar, oldest on the left: empty dark, a held moment from blue
// (one telling) to gold (the living brain's `kept` or more tellings, where cadence keeps a depth whole).
const MEMORY_LOW = [0x3a, 0x6f, 0xb8], MEMORY_HIGH = [0xff, 0xc8, 0x3d];
function memoryBar(canvas, slots, capacity, kept = 8) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, n = Math.max(capacity || 0, slots.length);   // the room not yet written stays dark
  ctx.fillStyle = '#0a0d12';
  ctx.fillRect(0, 0, w, h);
  if (!n) return;
  for (let i = 0; i < slots.length; i++) {
    const d = slots[i];
    if (!(d > 0)) continue;
    const t = d >= kept ? 1 : Math.max(0, 0.75 * (d - 1) / (kept - 1));   // the full gold only for a slot kept for good
    const c = MEMORY_LOW.map((lo, k) => Math.round(lo + t * (MEMORY_HIGH[k] - lo)));
    ctx.fillStyle = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    const x0 = Math.floor(i * w / n), x1 = Math.floor((i + 1) * w / n);
    ctx.fillRect(x0, 0, Math.max(1, x1 - x0 - (n <= w / 3 ? 1 : 0)), h);
  }
}
// The recall memory under the brain line: what it holds, at most once a second; hidden without one.
function memoryLine(r) {
  const el = $('memoryline'), bar = $('memorybar');
  if (!r) { el.hidden = bar.hidden = true; return; }
  const now = performance.now();
  if (!el.hidden && now - (steadyAt.get('memory') || -Infinity) < STEADY_EVERY_MS) return;
  steadyAt.set('memory', now);
  el.hidden = bar.hidden = false;
  memoryBar(bar, r.slots || [], r.capacity, r.kept_from);
  const parts = [`memory: ${r.held} of ${r.capacity} moments held`];
  if (r.depth !== undefined) parts.push(`depth ${fmt(r.depth, 1)}, deepest ${fmt(r.deepest, 1)}`);
  if (r.kept !== undefined) parts.push(`${r.kept} kept for good (from ${r.kept_from})`);
  if (r.match !== undefined) parts.push(`match ${fmt(r.match, 2)}`);
  if (r.written !== undefined) parts.push(`${r.written.toLocaleString('en')} written`);
  if (r.journal !== undefined) parts.push(`${r.journal} ${r.journal === 1 ? 'act' : 'acts'} in the journal (paid ${r.journal_paid}×)`);
  el.textContent = parts.join(' · ');
}
const payRows = new Map();
const payShown = new Set();   // the terms the panel has shown on this page

function payBar(bar, v, scale) {
  const w = Math.min(50, 50 * Math.abs(v) / scale);
  const fill = bar.querySelector('.fill');
  fill.style.left = (v >= 0 ? 50 : 50 - w) + '%';
  fill.style.width = w + '%';
  fill.className = 'fill ' + (v >= 0 ? 'give' : 'take');
}

// a term's name on the page where the reward's own key says less: "idle" is charged per foot held up
const TERM_LABELS = { idle: 'idle feet' };

function payRow(name) {
  let row = payRows.get(name);
  if (!row) {
    row = document.createElement('div');
    row.className = 'pay-row';
    row.innerHTML = `<span class="k"></span><div class="pay-bar"><div class="zero"></div><div class="cap lo"></div><div class="cap hi"></div><div class="fill"></div></div><span class="v"></span>`;
    row.querySelector('.k').textContent = TERM_LABELS[name] || name;
    payRows.set(name, row);
  }
  return row;
}

function placeCaps(bar, cap, scale) {
  for (const [cls, sign] of [['lo', -1], ['hi', 1]]) {
    const line = bar.querySelector('.cap.' + cls);
    line.style.display = cap <= scale ? 'block' : 'none';
    line.style.left = (50 + sign * 50 * cap / scale) + '%';
  }
}

function drawPay(blocks, recent, terms, cap, cappedShare) {
  for (const b of blocks) if (b.reward_per_moment !== null && b.reward_per_moment !== undefined) payHistory.set(b.moment, b.reward_per_moment);
  while (payHistory.size > PAY_HISTORY) payHistory.delete(payHistory.keys().next().value);
  const box = $('pay-terms');
  if (!terms.length) { box.replaceChildren(); $('pay-sum').textContent = '–'; $('pay-summary').textContent = '–'; drawPayHistory(cap); return; }
  const sum = terms.reduce((a, [, v]) => a + v, 0);
  const paidBlocks = recent.filter(b => b.terms && b.reward_per_moment !== null && b.reward_per_moment !== undefined);
  const paid = paidBlocks.length ? paidBlocks.reduce((a, b) => a + b.reward_per_moment, 0) / paidBlocks.length : null;
  const need = Math.max(...terms.map(([, v]) => Math.abs(v)), Math.abs(sum), 0.05);
  const scale = PAY_SCALES.find(s => s >= need) || need;
  box.replaceChildren(...terms.map(([name, v]) => {
    const row = payRow(name);
    const bar = row.querySelector('.pay-bar');
    payBar(bar, v, scale);
    placeCaps(bar, cap, scale);
    const label = row.querySelector('.v');
    label.textContent = (v > 0 ? '+' : '') + fmt(v, 3);
    label.className = 'v ' + (v > 0 ? 'give' : v < 0 ? 'take' : '');
    return row;
  }));
  const sumRow = document.querySelector('#pay .pay-sum .pay-bar');
  payBar(sumRow, sum, scale);
  placeCaps(sumRow, cap, scale);
  const tick = sumRow.querySelector('.tick');
  tick.style.display = paid === null ? 'none' : 'block';
  if (paid !== null) tick.style.left = (50 + 50 * Math.max(-1, Math.min(1, paid / scale))) + '%';
  const over = Math.abs(sum) > cap;
  steady('pay-sum', (sum > 0 ? '+' : '') + fmt(sum, 3), 'v ' + (over ? 'warn' : sum > 0 ? 'give' : sum < 0 ? 'take' : ''));
  steady('pay-summary', `paid ${paid === null ? '–' : fmt(paid, 3)} · scale ±${scale}`
    + (cappedShare === null || cappedShare === undefined ? '' : ` · capped ${Math.round(100 * cappedShare)}%`)
    + (over ? ' · beyond the cap' : ''));
  drawPayHistory(cap);
}

function drawPayHistory(cap) {
  const canvas = $('pay-history');
  const w = canvas.clientWidth || 300, h = canvas.clientHeight || 44, dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const values = [...payHistory.values()];
  const top = Math.max(cap, ...values.map(Math.abs), 0.05) * 1.05;   // the reward is held within the cap, so this is the cap
  const y = v => h / 2 - (v / top) * (h / 2 - 2);
  g.strokeStyle = '#4a556b'; g.lineWidth = 1; g.setLineDash([]);
  g.beginPath(); g.moveTo(0, y(0)); g.lineTo(w, y(0)); g.stroke();
  g.strokeStyle = '#8b94a7'; g.setLineDash([3, 3]);
  for (const c of [cap, -cap]) { g.beginPath(); g.moveTo(0, y(c)); g.lineTo(w, y(c)); g.stroke(); }
  g.setLineDash([]);
  const last = values.length ? values[values.length - 1] : null;
  steady('pay-last', last === null ? '–' : (last > 0 ? '+' : '') + fmt(last, 3),
    'v ' + (last === null ? '' : last <= -cap + 0.001 ? 'warn' : last > 0 ? 'give' : 'take'));
  if (values.length < 2) return;
  const step = w / (PAY_HISTORY - 1), x0 = w - (values.length - 1) * step;
  g.lineWidth = 1.5;
  for (let i = 1; i < values.length; i++) {
    const a = values[i - 1], b = values[i];
    g.strokeStyle = (a + b) / 2 >= 0 ? '#7ee787' : '#ff6b6b';
    g.beginPath(); g.moveTo(x0 + (i - 1) * step, y(a)); g.lineTo(x0 + i * step, y(b)); g.stroke();
  }
}
// The stance hint in one line: what each count of feet down costs at the values in the fields,
// so the pay and the floor read as the one charge they make (and the stand pay as its other side).
function stanceSum() {
  const pay = Number($('law-stance_pay').value) || 0, floor = Math.round(Number($('law-stance_floor').value) || 4);
  const stand = Number($('law-stand_pay').value) || 0;
  if (!pay) { $('stance-sum').textContent = `stance off · floor ${floor}` + (stand ? `: stand pay +${stand} from ${floor} feet` : ' acts on nothing'); return; }
  const steps = [];
  for (let n = 0; n <= floor; n++) steps.push(`${n}${n === floor && floor < 8 ? '+' : ''}: ${n === floor ? '0' : '−' + fmt(pay * (floor - n), 3)}`);
  $('stance-sum').textContent = `feet → charge  ${steps.join(' · ')}` + (stand ? ` · stand pay +${stand} from ${floor}` : '');
}
for (const id of ['law-stance_pay', 'law-stance_floor', 'law-stand_pay']) $(id).addEventListener('input', stanceSum);
// The worst charge at the values in the fields (spider/life.py's worst_charge): every charge at its
// worst, no foot down, every leg held up, lying, head down, on its back at full effort. At the cap
// or over it the hints alone can hold a moment's reward at the cap, where every act pays the same
// and nothing is learned from the difference; the names of the fields that make it turn red.
const CHARGE_FIELDS = ['stance_pay', 'stance_floor', 'idle_leg_pay', 'low_pay', 'rear_pay', 'head_pay', 'sway_pay', 'upright_pay', 'torque_pay'];
function worstSum() {
  const v = k => Number($('law-' + k).value) || 0;
  const floor = $('law-stance_floor').value === '' ? 4 : v('stance_floor');
  const worst = v('stance_pay') * floor + 8 * v('idle_leg_pay') + v('low_pay') + v('rear_pay') + v('head_pay')
    + 0.5 * v('sway_pay')
    + 2 * v('upright_pay') + v('torque_pay');
  const cap = (described && described.reward && described.reward.cap) || 0.5;
  for (const k of CHARGE_FIELDS) {
    const label = $('law-' + k).closest('label');
    label.classList.toggle('over-cap', worst >= cap);
  }
}
for (const k of CHARGE_FIELDS) $('law-' + k).addEventListener('input', worstSum);
// A number field keeps its own range: a value past min or max is set back to that end when the
// field is left, and when it is read (40 typed into backward pay, a share 0 to 1, becomes 1).
function clamp(field) {
  if (field.type !== 'number' || field.value === '') return;
  let v = Number(field.value);
  if (!Number.isFinite(v)) { field.value = ''; return; }
  if (field.min !== '' && v < Number(field.min)) v = Number(field.min);
  if (field.max !== '' && v > Number(field.max)) v = Number(field.max);
  if (field.step === '1') v = Math.round(v);
  if (String(v) !== field.value) field.value = v;
}
const num = field => { clamp(field); return Number(field.value); };
for (const f of document.querySelectorAll('input[type=number]')) f.addEventListener('change', () => clamp(f));
let described = null;
fetch('/api/describe').then(r => r.json()).then(d => {
  describedBy(d);
  buildBody(d.shape, d.legs);
  if (lastPose) draw(lastPose);                      // a frame may have arrived first (a paused server sends one)
  const b = d.brain;
  $('brainline').textContent = b
    ? `${b.neurons} neurons · ${b.parameters} parameters · ${b.placement.backend}${b.placement.device ? ':' + b.placement.device : ''} ${b.placement.precision} · seed ${d.seed}`
    : `control: ${d.control && d.control.policy}`;
  if (b) openBrainView();
  else $('brainpanel-note').textContent = '· no brain in this life';
}).catch(() => {});
// What the description settles on the page: the law line, the body line and the settings' fields.
// Called again after a control that changes the description (a law change, a load).
let lawFilled = null;                                  // the law the fields were last filled from
// unfilled until the first description: then a field the server leaves out is emptied and locked
// too, never left as the browser restored it on a reload
const UNFILLED = Symbol('unfilled');
let entropyFilled = UNFILLED;                                    // the living brain's entropy the field was last filled from
let needFilled = UNFILLED;                                         // the living brain's arousal need the field was last filled from
let temperatureFilled = UNFILLED;                                  // the living brain's temperature the field was last filled from
let stuckTemperatureFilled = UNFILLED;                             // the stuck temperature the field was last filled from (undefined: a server older than it)
let fallenTemperatureFilled = UNFILLED;                            // the fallen temperature the field was last filled from (undefined: a server older than it)
let heatFilled = UNFILLED;                                         // the living brain's arousal heat the field was last filled from
let consolidationFilled = UNFILLED;                                // the living brain's recall consolidation the field was last filled from
let keptFilled = UNFILLED;                                         // the depth the living brain's recall memory keeps a slot from, as last filled
let etaFilled = UNFILLED;                                          // the living brain's actor learning rate the field was last filled from
function describedBy(d) {
  described = d;
  if (lastState) $('law').textContent = law(lastState);
  $('body').textContent = `MuJoCo ${d.mujoco} · model ${d.model}` + ({ leg: ', a slot per leg', pair: ', a slot per pair' }[d.layout] || '') + (d.compass ? ', a compass' : '') + (d.ground ? ', the ground sense' : '') + (d.up ? ', the up sense' : '') + (d.load ? ', the load sense' : '') + (d.touch ? ', the touch sense' : '') + (d.sight ? ', the sight' : '') + (d.vibration ? ', the vibration sense' : '') + (d.prey_sight ? ', the prey sight' : '');
  $('cadence-version').textContent = d.cadence || '–';
  $('mujoco-version').textContent = d.mujoco || '–';
  const r = d.reward || {};
  // The fields are filled from the server's law only when that law is new to the page: a
  // description re-read for another reason (the socket reconnecting) leaves a half-made edit alone.
  const lawNow = JSON.stringify(LAW_KEYS.map(k => r[k]));
  if (lawNow !== lawFilled) {
    for (const k of LAW_KEYS) {
      const field = $('law-' + k);
      if (field.type === 'checkbox') field.checked = r[k] !== null && r[k] !== undefined && r[k] !== false; else field.value = r[k];
    }
    lawFilled = lawNow;
  }
  stanceSum();
  worstSum();
  $('arena').value = r.arena || 'flat';
  $('shrubs').value = r.shrubs || 'some';
  if (lastPose) drawArena(r.arena || 'flat', d.terrains, lastPose.offset);
  $('birth-seed').value = d.seed;
  $('birth-layout').value = d.layout || 'leg';
  $('birth-compass').checked = !!d.compass;
  $('birth-ground').checked = !!d.ground;
  $('birth-up').checked = !!d.up;
  $('birth-load').checked = !!d.load;
  const genes = { ...(d.genes || {}) };
  $('birth-hold').value = genes.hold == null ? '' : genes.hold;
  $('birth-entropy').value = genes.entropy == null ? FOUNDER_ENTROPY : genes.entropy;
  // hold=none (the founder's since 2026-12-16) has no number for the field, so it stays in the text
  // the heard history's blocks: a list, or one number; the empty field is the founder's, and a
  // life born without one (history_decays=none) shows the word
  const history = genes.history_decays;
  $('birth-history').value = !('history_decays' in genes) ? '' : history == null ? 'none' : Array.isArray(history) ? history.join(',') : history;
  delete genes.history_decays;
  for (const k of ['hold', 'entropy']) if (!(k === 'hold' && k in genes && genes.hold == null)) delete genes[k];   // maturity and the codes stay in the text: off the page
  $('birth-genes').value = geneWords(genes);
  const retunes = d.gene_changes ? d.gene_changes.length : 0;
  $('genesline').textContent = 'live brain: ' + (geneWords(d.genes) || 'founder genes') + ' · seed ' + d.seed
    + (retunes ? ` · entropy ${d.entropy}, need ${d.need}, temperature ${d.temperature}, heat ${d.heat}, consolidation ${d.consolidation}, kept ${d.kept}, eta ${d.eta} (${retunes} live ${retunes === 1 ? 'change' : 'changes'}: a schedule of genes)` : '');
  // the live entropy field is filled only when the brain's value is new to the page, as the law's
  if (d.entropy !== entropyFilled) {
    $('live-entropy').value = d.entropy === null || d.entropy === undefined ? '' : d.entropy;
    $('live-entropy').disabled = $('apply-entropy').disabled = d.entropy === null || d.entropy === undefined;
    entropyFilled = d.entropy;
  }
  if (d.need !== needFilled) {
    $('live-need').value = d.need === null || d.need === undefined ? '' : d.need;
    $('live-need').disabled = $('apply-need').disabled = d.need === null || d.need === undefined;
    needFilled = d.need;
  }
  if (d.temperature !== temperatureFilled) {
    $('live-temperature').value = d.temperature === null || d.temperature === undefined ? '' : d.temperature;
    $('live-temperature').disabled = $('apply-temperature').disabled = d.temperature === null || d.temperature === undefined;
    temperatureFilled = d.temperature;
  }
  if (d.fallen_temperature !== fallenTemperatureFilled) {      // null is off, an empty field
    $('live-fallen_temperature').value = d.fallen_temperature ?? '';
    $('live-fallen_temperature').disabled = $('apply-fallen_temperature').disabled = d.fallen_temperature === undefined || d.temperature == null;
    fallenTemperatureFilled = d.fallen_temperature;
  }
  if (d.stuck_temperature !== stuckTemperatureFilled) {        // null is off, an empty field
    $('live-stuck_temperature').value = d.stuck_temperature ?? '';
    $('live-stuck_temperature').disabled = $('apply-stuck_temperature').disabled = d.stuck_temperature === undefined || d.temperature == null;
    stuckTemperatureFilled = d.stuck_temperature;
  }
  if (d.heat !== heatFilled) {
    $('live-heat').value = d.heat === null || d.heat === undefined ? '' : d.heat;
    $('live-heat').disabled = $('apply-heat').disabled = d.heat === null || d.heat === undefined;
    heatFilled = d.heat;
  }
  if (d.consolidation !== consolidationFilled) {
    $('live-consolidation').value = d.consolidation === null || d.consolidation === undefined ? '' : d.consolidation;
    $('live-consolidation').disabled = $('apply-consolidation').disabled = d.consolidation === null || d.consolidation === undefined;
    consolidationFilled = d.consolidation;
  }
  if (d.kept !== keptFilled) {
    $('live-kept').value = d.kept === null || d.kept === undefined ? '' : d.kept;
    $('live-kept').disabled = $('apply-kept').disabled = d.kept === null || d.kept === undefined;
    keptFilled = d.kept;
  }
  if (d.eta !== etaFilled) {
    $('live-eta').value = d.eta === null || d.eta === undefined ? '' : d.eta;
    $('live-eta').disabled = $('apply-eta').disabled = d.eta === null || d.eta === undefined;
    etaFilled = d.eta;
  }
}
// high_water and old_ground stay law settings (the nursery's --high-water and --old-ground) but are
// not on the page: unmeasured on this body and off; a life born with them still shows its mark.
const FOUNDER_ENTROPY = 0.0;   // spider/brain.py's founder gene (tests/test_server.py holds them equal)
const LAW_KEYS = ['stance_pay', 'yaw_pay', 'window', 'pay_per_metre', 'backward_pay', 'course', 'strict', 'upright_pay', 'stance_upright', 'torque_pay', 'stance_floor', 'stand_pay', 'carry', 'carry_back', 'idle_leg_pay', 'idle_moments', 'idle_height', 'low_pay', 'rear_pay', 'head_pay', 'touchdown_pay', 'sway_pay', 'sway_moments', 'meal_pay', 'approach_pay', 'slip_pay'];
// The nursery's words for a brain's gene overrides: {gamma: 0.99, arousal: {need: 0}} → "gamma=0.99 arousal.need=0".
function geneWords(genes, prefix = '') {
  return Object.entries(genes || {}).map(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? geneWords(v, prefix + k + '.') : `${prefix}${k}=${Array.isArray(v) ? v.join(',') : v}`
  ).join(' ');
}
async function refreshDescription() {
  try { describedBy(await (await fetch('/api/describe')).json()); } catch (e) { /* the socket shows the state anyway */ }
}

// The reward law, from the settings the server described and the mark of the moment: "progress"
// is the plain law (each moment's progress); a window pays the mean of the last N moments; the
// high-water mark pays only ground beyond the farthest point reached, so the mark is shown with it.
function law(m) {
  const r = described && described.reward;
  if (!r) return '–';
  const parts = [r.window > 1 ? `window ${r.window}` : 'progress'];
  if (r.course !== null && r.course !== undefined) parts.push(`course ${fmt(r.course, 2)} rad${r.strict ? ', strict' : ''} · along it ${fmt(m.distance_course)} m`);
  if (r.pay_per_metre !== 20) parts.push(`${r.pay_per_metre}/m`);                 // life.py's defaults since 2026-12-19: 20 a metre,
  if (r.backward_pay !== 1) parts.push(r.backward_pay ? `backward ${r.backward_pay}` : 'backward free');   // backward charged in full
  if (r.high_water) parts.push(`high-water${r.old_ground ? ' leaking ' + r.old_ground : ''} · mark ${fmt(m.mark)} m`);
  // the charge a foot and the floor it is short of, both named: "stance 0.1 of 1" read as a share
  if (r.stance_pay) { const floor = r.stance_floor || 4;
    parts.push(`stance ${r.stance_pay}/foot under ${floor} foot${floor === 1 ? '' : 's'}${r.stance_upright === false ? ' (any foot)' : ''}`); }
  if (r.stand_pay) parts.push(`stand ${r.stand_pay}`);
  if (r.carry) parts.push('carried' + (r.carry_back === false ? ', backward charged' : ''));
  if (r.low_pay) parts.push(`low ${r.low_pay}`);
  if (r.rear_pay) parts.push(`rear ${r.rear_pay}`);
  if (r.head_pay) parts.push(`head ${r.head_pay}`);
  if (r.approach_pay) parts.push(`approach ${r.approach_pay}/m`);
  if (r.slip_pay) parts.push(`slip ${r.slip_pay}/m`);
  if (r.touchdown_pay) parts.push(`touchdown ${r.touchdown_pay}`);
  if (r.meal_pay !== undefined && r.meal_pay !== 1) parts.push(r.meal_pay ? `meal ${r.meal_pay}` : 'food unpaid');   // life.py's MEAL_PAY
  if (r.sway_pay) parts.push(`sway ${r.sway_pay}${r.sway_moments && r.sway_moments !== 10 ? ' over ' + r.sway_moments : ''}`);
  if (r.idle_leg_pay) parts.push(`idle leg ${r.idle_leg_pay}${r.idle_moments && r.idle_moments !== 10 ? ' after ' + r.idle_moments : ''}`);
  if (r.upright_pay) parts.push(`upright ${r.upright_pay}`);
  if (r.torque_pay) parts.push(`torque ${r.torque_pay}`);
  if (r.yaw_pay) parts.push(`yaw ${r.yaw_pay}`);
  if (r.arena && r.arena !== 'flat') parts.push(r.arena);
  if (r.shrubs && r.shrubs !== 'some') parts.push(r.shrubs === 'none' ? 'no shrubs' : `${r.shrubs} shrubs`);   // some: the default since 2026-12-19
  const changes = described.law_changes ? described.law_changes.length : 0;
  if (changes) parts.push(`a schedule: changed ${changes}×`);
  return parts.join(' · ');
}
let lastState = null;

// The speed as a bar under the reading. The moment's speed is a sample of the stride, swinging
// each way within one step, so the bar shows means: the fill is the mean forward speed of the
// last 1000 moments (the learning bar's horizon, 50 s of the body's clock), the tick the last 100.
// The scale is 0.05 m/s each way: the fastest gait measured (1.55 m per 1000 moments) fills 60%.
const SPEED_SCALE = 0.05;
const SPEED_BLOCKS = 10;
function speedbar(m) {
  const dt = (described && described.dt) || 0.05;
  const mean = blocks => blocks.length ? blocks.reduce((a, b) => a + b.forward_m, 0) / (blocks.length * 100 * dt) : 0;
  const share = Math.max(-1, Math.min(1, mean(m.blocks.slice(-SPEED_BLOCKS)) / SPEED_SCALE)) * 50;
  const fill = $('speed-fill');
  fill.classList.toggle('back', share < 0);
  fill.style.left = (share < 0 ? 50 + share : 50) + '%';
  fill.style.width = Math.abs(share) + '%';
  $('speed-mean').style.left = (50 + Math.max(-1, Math.min(1, mean(m.blocks.slice(-1)) / SPEED_SCALE)) * 50) + '%';
  $('speed-label').textContent = fmt(mean(m.blocks.slice(-SPEED_BLOCKS))) + ' m/s';
  // the speed row above: the last 100 moments' mean (the tick), not the moment's sample of the stride
  steady('speed', m.blocks.length ? fmt(mean(m.blocks.slice(-1))) + ' m/s' : '–');
}

// --- the brain view: the whole connectome in three dimensions, on the right -----------------
// The view is the connectome demo's (static/vendor/brain_view.js); the payload is this brain's
// connectome laid out as an ellipsoid, senses at the back, motor cortex at the front, each
// neuron's lines its incoming synapses. Every frame paints the settled state blue and, on a learning
// moment, flashes gold where incoming synapses changed; the flash fades over the next frames.
let brainView = null, flash = null;
async function openBrainView() {
  try {
    const payload = await (await fetch('/api/brainview')).json();
    if (!payload || brainView) return;
    brainView = new BrainView($('view-host'), payload, {
      // some forty fibres cross every pixel of the ball, so each one is faint and the tone
      // map's exposure low; the demo's colours would burn the ball white
      spin: true, controls: 'legend', scale: 'auto', gamma: 0.8, floor: 0.05, exposure: 0.09,
      rest: [0.002, 0.005, 0.012], lit: [0.05, 0.13, 0.32], flash: [0.6, 0.22, 0.01],   // blue for the state, gold for learning
      somaRadius: 0.012, pointRadius: 0.8, pointDim: 0.35, fitScale: 0.95,
    });
    flash = new Float32Array(payload.order.length);
    brainView.start();
    $('brainpanel-note').textContent = `· ${payload.counts.neurons} neurons, ${payload.counts.synapses} synapses`;
    window.addEventListener('resize', () => brainView.resize());
    $('view-fit').addEventListener('click', () => brainView.fit());
    $('view-spin').addEventListener('click', () => {
      brainView.options.spin = !brainView.options.spin;
      $('view-spin').classList.toggle('on', brainView.options.spin);
    });
  } catch (e) {
    $('brainpanel-note').textContent = '· view unavailable';
  }
}
const FLASH_FADE = 0.96;                              // per frame received, as the demo's page
function paintBrain(m) {
  if (!brainView) return;
  const a = m.activity;
  if (!a || !a.all) return;                           // the random control: the last brain state stays
  const repair = a.repair;
  for (let i = 0; i < flash.length; i++) {
    const f = flash[i] * FLASH_FADE;
    flash[i] = repair && repair[i] > f ? repair[i] : f < 0.01 ? 0 : f;
  }
  brainView.setActivity(a.all, flash);
}

// The wait until the spider moves: the page opens with it shown (the server may still be
// composing or loading the brain), a Reset and a lost connection show it again, and it goes
// once the moments count on, or at once on a paused life, which will not move until resumed.
let initFrom = null;
function initializing(on) {
  $('init').classList.toggle('show', on);
  if (on) initFrom = null;
}
function settled(m) {
  if (!$('init').classList.contains('show')) return;
  if (m.paused) { initializing(false); return; }
  if (initFrom === null) initFrom = m.moments;
  else if (m.moments > initFrom) initializing(false);
}

let lastEaten = 0;                                    // grasshoppers eaten in this life, from the moment's reading
function update(m) {
  settled(m);
  lastEaten = m.eaten || 0;
  // the meals: how many, and how long ago the last (in moments of the body's world)
  $('eaten').textContent = m.eaten === undefined ? '–' : !m.eaten ? 'none'
    : `${m.eaten}` + (m.last_eaten >= 0 ? ` · last ${(m.moments - m.last_eaten).toLocaleString('en')} moments ago` : '');   // a life saved before the count of the last: the number alone
  draw(m.pose);
  $('policy').textContent = m.policy;
  $('moments').textContent = m.moments;
  const mode = $('mode');
  mode.textContent = m.refused ? 'refused' : m.mode;
  mode.className = m.refused ? 'refused' : m.mode;
  $('forward').textContent = fmt(m.distance_forward) + ' m';
  $('net').textContent = fmt(m.displacement_m) + ' m' + (m.recentres ? ` · recentred ${m.recentres}×` : '');
  speedbar(m);
  // the moment's reward changes every moment: the row shows its mean over the last 1000 moments
  // (the last ten blocks, as the speed bar), and is rewritten at most once a second
  const rewardBlocks = (m.blocks || []).slice(-SPEED_BLOCKS);
  const rewardMean = rewardBlocks.length ? rewardBlocks.reduce((a, b) => a + b.reward_per_moment, 0) / rewardBlocks.length : null;
  steady('reward', (rewardMean === null ? '–' : fmt(rewardMean, 3))
    + (m.owed !== null && m.owed !== undefined ? ` (owed ${fmt(m.owed, 3)})` : ''));
  lastState = m;
  $('law').textContent = law(m);
  // a want of 1 is the whole of it: the recent reward is at or below nothing the brain could need,
  // so the arousal law cannot calm whatever the need is set to (cadence arousal.py's want)
  const wantFull = m.want !== null && m.want !== undefined && m.want >= 0.99;
  // a full want is shown in red, not in words: the row stays one line; rewritten at most once a second
  steady('arousal', `${fmt(m.level, 2)} / ${fmt(m.want, 2)}`, 'v' + (wantFull ? ' warn' : ''));
  saturationBar(m.saturation);
  memoryLine(m.memory);
  $('sweeps').textContent = `${m.sweeps} (${m.learning_sweeps} learning)`;
  $('ms').textContent = fmt(m.ms, 1);
  $('pace').textContent = (m.pace > 0 ? `${m.pace}/s` : 'max') + (m.rate > 0 ? ` · ${fmt(m.rate, 0)}/s made` : '');
  showProgress(m.progress, m.moments);
  $('falls').textContent = (m.upright_share === null || m.upright_share === undefined ? '–' : Math.round(100 * m.upright_share) + '%') + ` · ${m.falls} fall${m.falls === 1 ? '' : 's'}`
    + (m.warm ? ' · fallen temperature' : '') + (m.stuck ? ' · stuck temperature' : '');
  // beside the feet planted now, their mean over the last 1000 moments: the last ten blocks' mean stance
  const last10 = m.blocks.filter(b => b.mean_stance !== undefined && b.mean_stance !== null).slice(-10);
  const touching = (m.pose.touches || []).flatMap((t, i) => t ? [['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4', 'front'][i]] : []);
  // the sight's nearest obstacle: eight sectors, the left four from ahead to behind, then the right
  const sight = m.pose.sight, nearest = sight ? sight.indexOf(Math.min(...sight)) : -1;
  $('sight').textContent = !sight ? '–' : sight[nearest] >= 1.5 ? 'nothing near'
    : sight[nearest].toFixed(2) + ' m ' + ['ahead', 'front', 'side', 'behind'][nearest % 4] + (nearest < 4 ? ' left' : ' right');
  $('touching').textContent = m.pose.touches ? touching.join(' ') || 'nothing' : '–';
  // the vibration: the leg that feels the grasshoppers most, and how strongly (0 to 1)
  const shaking = m.pose.vibration, most = shaking ? shaking.indexOf(Math.max(...shaking)) : -1;
  $('vibration').textContent = !shaking ? '–' : shaking[most] <= 0 ? 'nothing'
    : ['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4'][most] + ' ' + shaking[most].toFixed(2);
  // the prey sight's nearest food, in the sight's sectors
  const prey = m.pose.prey_sight, nearestPrey = prey ? prey.indexOf(Math.min(...prey)) : -1;
  $('prey-sight').textContent = !prey ? '–' : prey[nearestPrey] >= 4 ? 'none within 4 m'
    : prey[nearestPrey].toFixed(2) + ' m ' + ['ahead', 'front', 'side', 'behind'][nearestPrey % 4] + (nearestPrey < 4 ? ' left' : ' right');
  $('stance').textContent = m.pose.planted.filter(Boolean).length + ' / ' + m.pose.planted.length
    + (last10.length ? ` · ⌀ ${fmt(last10.reduce((a, b) => a + b.mean_stance, 0) / last10.length, 2)}` : '');
  const paid = m.blocks.filter(b => b.reward_per_moment !== undefined && b.reward_per_moment !== null);
  const lastPaid = paid.length ? paid[paid.length - 1].reward_per_moment : null;
  const meanPaid = paid.length ? paid.reduce((a, b) => a + b.reward_per_moment, 0) / paid.length : null;
  // one line of fixed width: both numbers signed, below 0 said by the red alone (a suffix
  // that came and went wrapped the row and moved everything under it)
  const signed = v => (v > 0 ? '+' : v < 0 ? '' : ' ') + fmt(v, 3);
  steady('reward-mean', paid.length
    ? `${signed(meanPaid)} over ${paid.length * 100} · last ${signed(lastPaid)}` + (lastPaid <= -0.499 ? ' · cap' : '')
    : '–', 'v' + (paid.length && (lastPaid <= -0.499 || meanPaid < 0) ? ' warn' : ''));
  const recent = m.blocks.slice(-PAY_BLOCKS);
  const termed = recent.filter(b => b.terms);
  // the page's order, not the sum's (spider/life.py's TERMS): what is given first, then what is taken
  const TERM_NAMES = ['progress', 'eat', 'approach', 'stand', 'touchdown', 'backward', 'idle', 'low', 'rear', 'head', 'sway', 'slip', 'stance', 'yaw', 'upright', 'torque'];
  const termMean = k => termed.reduce((a, b) => a + (b.terms[k] || 0), 0) / termed.length;
  // a term once shown stays shown (at 0 when it pays nothing now), so the rows below do not move
  for (const k of TERM_NAMES) if (termed.some(b => b.terms[k])) payShown.add(k);
  const shown = termed.length ? TERM_NAMES.filter(k => k === 'progress' || payShown.has(k)) : [];
  // what the law gives against what it takes, before the cap: a charge larger than every gift
  // leaves no act that pays, only acts that cost less
  const given = termed.length ? TERM_NAMES.reduce((a, k) => a + Math.max(0, termMean(k)), 0) : 0;
  const taken = termed.length ? TERM_NAMES.reduce((a, k) => a + Math.min(0, termMean(k)), 0) : 0;
  // two lines of fixed width, each one number: the charges outweighing every gift is said by the
  // red alone (a suffix that came and went, and one line of two numbers, wrapped and jumped)
  const outweighed = termed.length && given + taken < 0;
  steady('reward-given', termed.length ? '+' + fmt(given, 3) : '–', 'v' + (outweighed ? ' warn' : ''));
  steady('reward-taken', termed.length ? (taken < 0 ? '' : ' ') + fmt(taken, 3) : '–', 'v' + (outweighed ? ' warn' : ''));
  const r = described && described.reward;
  const worst = r && r.worst_charge !== undefined ? r.worst_charge : null;
  const cap = (r && r.cap) || 0.5;
  const shared = recent.filter(b => b.capped_share !== undefined);
  const cappedShare = shared.length ? shared.reduce((a, b) => a + b.capped_share, 0) / shared.length : null;
  $('worst-charge').textContent = (worst === null ? '–' : `${fmt(worst, 3)} of ${fmt(cap, 2)}${worst >= cap ? ' · can reach the cap' : ''}`)
    + (cappedShare === null ? '' : ` · capped ${Math.round(100 * cappedShare)}% of ${shared.length * 100}`);
  $('worst-charge').className = 'v' + ((worst !== null && worst >= cap) || cappedShare > 0.05 ? ' warn' : '');
  drawPay(m.blocks, recent, termed.length ? shown.map(k => [k, termMean(k)]) : [], cap, cappedShare);
  const stanced = m.blocks.filter(b => b.mean_stance !== undefined && b.mean_stance !== null);
  steady('mean-stance', stanced.length
    ? `${fmt(stanced.reduce((a, b) => a + b.mean_stance, 0) / stanced.length, 2)} over ${stanced.length * 100} · last 100: ${fmt(stanced[stanced.length - 1].mean_stance, 2)}`
    : '–');
  $('turned').textContent = `${fmt(m.turned, 1)} rad (${fmt(m.omega, 2)} rad/s)`;
  $('refusals').textContent = m.refusals;
  $('pause').textContent = m.paused ? 'Resume' : 'Pause';
  $('pause').dataset.op = m.paused ? 'resume' : 'pause';
  for (const b of document.querySelectorAll('button[data-op=policy]')) b.classList.toggle('on', b.dataset.value === m.policy);
  for (const b of document.querySelectorAll('button[data-op=pace]')) b.classList.toggle('on', Number(b.dataset.value) === m.pace);
  const notes = $('notes');
  const pinned = notes.scrollHeight - notes.scrollTop - notes.clientHeight < 4;   // at the end, or not yet scrolling
  notes.textContent = m.notes.join('\n');
  if (pinned) notes.scrollTop = notes.scrollHeight;
  learning(m);
  strip(m);
  paintBrain(m);
}

// --- the learning bar: 0 "Brain Stall" to 100 "Learning" ------------------------------------
// The brain learns only while aroused (routine moments are greedy and change nothing), so the
// bar is the aroused share of the brain's last LEARNING_BLOCKS blocks, 0-100. Before the first
// block closes it follows the mode of the moment. Random and frozen never learn: the bar stays
// empty and the note says why. It is a reading of the arousal law, not a measure of a gait.
const LEARNING_BLOCKS = 10;
function learning(m) {
  const pct = $('learning-pct'), cover = $('learning-cover'), note = $('learning-note');
  let score = null, text = '';
  if (m.policy !== 'brain') {
    score = 0;
    text = m.policy === 'random' ? 'the random control never learns' : 'the frozen copy never learns';
  } else {
    const blocks = m.blocks.filter(b => b.policy === 'brain').slice(-LEARNING_BLOCKS);
    if (blocks.length) {
      const share = blocks.reduce((s, b) => s + b.aroused_share, 0) / blocks.length;
      const sweeps = blocks.reduce((s, b) => s + b.learning_sweeps, 0);
      score = Math.round(100 * share);
      text = `aroused in ${score}% of the last ${blocks.length * 100} moments · ${sweeps} learning sweeps`;
    } else {
      score = m.mode === 'aroused' ? 100 : 0;
      text = 'no block of 100 moments closed · following the mode of the moment';
    }
  }
  pct.textContent = score;
  cover.style.width = (100 - score) + '%';
  note.textContent = text;
}

// --- the brain strip: sensory, association and motor activity of the moment ----------------
const brainCanvas = $('brain'), ctx = brainCanvas.getContext('2d');
function strip(m) {
  const W = brainCanvas.width, H = brainCanvas.height;
  ctx.clearRect(0, 0, W, H);
  const a = m.activity;
  if (!a) {
    ctx.fillStyle = '#8b94a7';
    ctx.font = '11px system-ui';
    ctx.fillText(m.policy === 'random' ? 'random policy: no brain' : 'no settled state', 8, 20);
    return;
  }
  row(a.sensory, 7, 26, W - 8, 1);                  // each label sits above its row with a clear gap
  row(a.association, 43, 20, W - 8, 1);
  // One column per joint, as many as the body has (twenty-four), with its three answers. Under a
  // slot per joint the motor units are the joint's own; under a slot per leg or pair they are the
  // slot's joint answers (27 each), not the joint's, so their row is drawn above the joints' commands.
  const motor = a.motor, joints = m.commands ? m.commands.length : motor.length / 3;
  const perJoint = motor.length === 3 * joints, cell = (W - 8) / joints;
  const top = perJoint ? 76 : 85, h = perJoint ? 24 : 15;
  if (!perJoint) row(motor, 68, 15, W - 8, 0);
  for (let j = 0; j < joints; j++) {
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = perJoint ? heat(motor[3 * j + k]) : '#1b2230';
      ctx.fillRect(4 + j * cell, top + k * (h / 3), cell - 1, h / 3 - 1);
    }
    if (m.commands) {
      ctx.strokeStyle = '#5ad1ff';
      ctx.strokeRect(4 + j * cell + 0.5, top + m.commands[j] * (h / 3) + 0.5, cell - 2, h / 3 - 2);
    }
  }
  ctx.fillStyle = '#8b94a7';
  ctx.font = '9px system-ui';
  ctx.fillText('sensory', 6, 10); ctx.fillText('association', 6, 46);
  ctx.fillText(perJoint ? `motor: to low end · hold setpoint · to high end, per joint (${joints})`
    : `motor (${motor.length}) · each joint's command (${joints}): low end · hold · high end`, 6, 72);
}
function row(values, y, h, w, pad) {
  const cell = w / values.length;
  for (let i = 0; i < values.length; i++) {
    ctx.fillStyle = heat(values[i]);
    ctx.fillRect(4 + i * cell, y + 8, Math.max(1, cell - pad), h - 8);
  }
}
function heat(v) {
  const t = Math.max(0, Math.min(1, v));
  return `rgb(${Math.round(20 + 235 * t)}, ${Math.round(40 + 160 * t)}, ${Math.round(70 + 40 * (1 - t))})`;
}

// --- controls and the socket ---------------------------------------------------------------
// Reset gives birth to what the settings name; genes are composed once, so this is the one
// place they are set. The page reloads on the new life: a reset is a new life, not a new frame.
function birth() {
  // hold, entropy and the heard history have fields of their own; the rest (maturity and the codes among it) is the text, in the nursery's words
  const words = [$('birth-genes').value.trim()];
  if ($('birth-hold').value !== '') words.push('hold=' + num($('birth-hold')));
  // entropy is sent whenever it is not the founder's, 0 included: an empty word would be the founder's 0
  if ($('birth-entropy').value !== '' && Number($('birth-entropy').value) !== FOUNDER_ENTROPY) words.push('entropy=' + Number($('birth-entropy').value));
  // the heard history: decays between commas, spaces dropped (a word may hold none), or the word none; empty is the founder's
  const history = $('birth-history').value.replace(/\s+/g, '').replace(/^,+|,+$/g, '');
  if (history !== '') words.push('history_decays=' + history);
  return { seed: num($('birth-seed')), layout: $('birth-layout').value,
           compass: $('birth-compass').checked, ground: $('birth-ground').checked,
           // up only when it matters (ticked, or a life that has it): a server older than the up
           // sense refuses a birth that names it, and a birth that leaves it out keeps the life's
           ...($('birth-up').checked || (described && described.up) ? { up: $('birth-up').checked } : {}),
           ...($('birth-load').checked || (described && described.load) ? { load: $('birth-load').checked } : {}),
           touch: true,                              // the founder's: every newborn of the page has it, also after a life without
           ...(described && 'sight' in described ? { sight: true } : {}),   // the founder's too; a server older than it refuses the word
           ...(described && 'vibration' in described ? { vibration: true } : {}),   // the founder's since 2026-12-20, likewise
           ...(described && 'prey_sight' in described ? { prey_sight: true } : {}),   // and the prey sight, likewise
           genes: words.filter(Boolean).join(' ') };
}
function resetQuestion(b) {
  return 'Reset everything?\n\nA newborn brain replaces the live one: seed ' + b.seed + ({ leg: ', a slot per leg', pair: ', a slot per pair' }[b.layout] || '')
    + (b.compass ? ', a compass' : '') + (b.ground ? ', the ground sense' : '') + (b.up ? ', the up sense' : '') + (b.load ? ', the load sense' : '') + (b.touch ? ', the touch sense' : '') + (b.sight ? ', the sight' : '') + (b.vibration ? ', the vibration sense' : '') + (b.prey_sight ? ', the prey sight' : '') + ', ' + (b.genes ? 'genes ' + b.genes : 'founder genes') + '.\n'
    + 'The world returns to the origin, every counter goes to zero and the saved life in runs/ is deleted.\n\n'
    + 'The brain that lived this life is gone for good.';
}
// A word that hovers over a button for a moment and fades: the page's answer to a click
// whose result shows nowhere else (a save changes nothing on the panel).
function toast(anchor, text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  const r = anchor.getBoundingClientRect();
  t.style.left = (r.left + r.width / 2) + 'px';
  t.style.top = r.top + 'px';
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1100);
}
let lastRefusal = '';
async function control(body) {
  const r = await fetch('/api/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { lastRefusal = await r.text(); $('notes').textContent = lastRefusal; return null; }
  return r.json();
}
document.querySelectorAll('button[data-op]').forEach(b => b.addEventListener('click', async () => {
  const body = { op: b.dataset.op };
  if (b.dataset.op === 'reset') {
    body.value = birth();
    if (!window.confirm(resetQuestion(body.value))) return;
    initializing(true);
  } else if (b.dataset.value !== undefined) body.value = isNaN(b.dataset.value) ? b.dataset.value : Number(b.dataset.value);
  const result = await control(body);
  if (!result && b.dataset.op === 'reset') {                       // refused: the old life goes on, and says why
    initializing(false);
    window.alert('No birth: ' + lastRefusal + '\nThe old life goes on.');
  }
  if (result && b.dataset.op === 'reset') location.reload();
  else if (result && b.dataset.op === 'load') refreshDescription();
  else if (result && b.dataset.op === 'save') toast(b, result.saved ? 'saved' : (result.why || 'not saved'));
}));
async function applyLaw() {
  const value = {};
  for (const k of LAW_KEYS) {
    const field = $('law-' + k);
    value[k] = field.type === 'checkbox' ? field.checked : num(field);
  }
  // the course box: ticked on a life with a course keeps that heading; ticked on one without, the
  // server takes the heading the body holds now (true); unticked is off (null)
  const had = described && described.reward ? described.reward.course : null;
  value.course = value.course ? (had === null || had === undefined ? true : had) : null;
  if (await control({ op: 'law', value })) refreshDescription();
}
// the law's fields stand in two columns, each with its own button: both apply the whole law
$('apply-law').addEventListener('click', applyLaw);
$('apply-law-progress').addEventListener('click', applyLaw);
// The arena and the shrubs: the ground and what stands on it are the world's law, unlike the colours
// below them, so a change is a law change on the living brain and makes the life a schedule.
for (const [name, founder] of [['arena', 'flat'], ['shrubs', 'some']]) {
  $(name).addEventListener('change', async (e) => {
    const was = (described && described.reward && described.reward[name]) || founder;
    if (await control({ op: 'law', value: { [name]: e.target.value } })) refreshDescription();
    else e.target.value = was;
  });
}
$('apply-entropy').addEventListener('click', async () => {
  if (await control({ op: 'entropy', value: num($('live-entropy')) })) refreshDescription();
});
$('apply-need').addEventListener('click', async () => {
  if (await control({ op: 'need', value: num($('live-need')) })) refreshDescription();
});
$('apply-temperature').addEventListener('click', async () => {
  if (await control({ op: 'temperature', value: num($('live-temperature')) })) refreshDescription();
});
$('apply-stuck_temperature').addEventListener('click', async () => {
  const field = $('live-stuck_temperature');
  if (await control({ op: 'stuck_temperature', value: field.value === '' ? null : num(field) })) refreshDescription();
});
$('apply-fallen_temperature').addEventListener('click', async () => {
  const field = $('live-fallen_temperature');
  if (await control({ op: 'fallen_temperature', value: field.value === '' ? null : num(field) })) refreshDescription();
});
$('apply-heat').addEventListener('click', async () => {
  if (await control({ op: 'heat', value: num($('live-heat')) })) refreshDescription();
});
$('apply-consolidation').addEventListener('click', async () => {
  if (await control({ op: 'consolidation', value: num($('live-consolidation')) })) refreshDescription();
});
$('apply-kept').addEventListener('click', async () => {
  if (await control({ op: 'kept', value: num($('live-kept')) })) refreshDescription();
});
$('apply-eta').addEventListener('click', async () => {
  if (await control({ op: 'eta', value: num($('live-eta')) })) refreshDescription();
});

function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { $('link').textContent = 'live'; if (described) refreshDescription(); };   // a restarted server may hold another life
  ws.onmessage = e => update(JSON.parse(e.data));
  ws.onclose = () => { $('link').textContent = 'reconnecting…'; initializing(true); setTimeout(connect, 1000); };
  ws.onerror = () => ws.close();
}
connect();

// --- the world panel: the surface and the colours of the ground and the grid, how the world is drawn, not its law
// (the brain senses joints, feet and motion, never a colour; the choices live in this browser only)
const VIEW = {
  ground: { own: GROUND_COLOUR, field: 'ground-colour', paint: hex => setGroundColour(hex) },
  surface: { own: 'plain', field: 'surface', paint: name => setSurface(name) },
  follow: { own: 'follows', field: 'follow', paint: value => setView(value) },
  grid: { own: GRID_COLOUR, field: 'grid-colour', paint: hex => makeGrid(hex) },
  light: { own: '1', field: 'light', paint: v => { sky.intensity = LIGHT.sky * Number(v); sun.intensity = LIGHT.sun * Number(v); } },
};
function paintView(name, value) {
  VIEW[name].paint(value);
  $(VIEW[name].field).value = value;
  if (name === 'light') $('light-value').textContent = Number(value).toFixed(1) + '×';
}
function rememberView(name, value) {
  const key = 'world-' + name;
  try { if (String(value) === VIEW[name].own) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) { /* no storage: the choice lasts the page */ }
}
for (const name of Object.keys(VIEW)) {
  paintView(name, VIEW[name].own);
  try { const kept = localStorage.getItem('world-' + name); if (kept) paintView(name, kept); } catch (e) { /* no storage */ }
  $(VIEW[name].field).addEventListener('input', (e) => { paintView(name, e.target.value); rememberView(name, e.target.value); });
}
$('view-default').addEventListener('click', () => {
  for (const name of Object.keys(VIEW)) { paintView(name, VIEW[name].own); rememberView(name, VIEW[name].own); }
});

// --- the body panel: the spider's look and colours, how it is drawn, not the body (kept in this browser only)
const hexText = n => '#' + n.toString(16).padStart(6, '0');
// Each look keeps colours of its own: what it was made with, what it shows now, and the names it remembers them under.
const LOOKS = {
  tarantula: { own: SKIN_OWN, skin: SKIN, key: 'body-', words: { prosoma: 'prosoma', abdomen: 'abdomen', legs: 'legs', knees: 'knees' } },
  robot: { own: ROBOT_OWN, skin: ROBOT_SKIN, key: 'robot-', words: { prosoma: 'armour', abdomen: 'hull', legs: 'frame', knees: 'glow' } },
};
for (const { own, skin, key } of Object.values(LOOKS)) {
  for (const name of Object.keys(own)) {
    try { const kept = localStorage.getItem(key + name); if (kept) skin[name] = parseInt(kept.slice(1), 16); } catch (e) { /* no storage */ }
  }
}
function showLook(name) {
  setLook(name);
  $('look').value = look;
  for (const part of Object.keys(SKIN_OWN)) {
    $('skin-' + part).value = hexText(LOOKS[look].skin[part]);
    $('skin-' + part + '-name').textContent = LOOKS[look].words[part];
  }
}
for (const name of Object.keys(SKIN_OWN)) {
  $('skin-' + name).addEventListener('input', (e) => {
    const { own, skin, key } = LOOKS[look];
    skin[name] = parseInt(e.target.value.slice(1), 16);
    paintSkin();
    try { if (skin[name] === own[name]) localStorage.removeItem(key + name); else localStorage.setItem(key + name, e.target.value); } catch (err) { /* no storage */ }
  });
}
paintSkin();
let keptLook = null;
try { keptLook = localStorage.getItem('look'); } catch (e) { /* no storage */ }
showLook(keptLook || 'robot');
$('look').addEventListener('change', (e) => {
  showLook(e.target.value);
  try { localStorage.setItem('look', look); } catch (err) { /* no storage */ }   // kept either way: an empty key is the first look
});
$('skin-default').addEventListener('click', () => {        // the shown look's colours only
  const { own, skin, key } = LOOKS[look];
  Object.assign(skin, own);
  try { for (const name of Object.keys(own)) localStorage.removeItem(key + name); } catch (e) { /* no storage */ }
  paintSkin();
  showLook(look);
});
