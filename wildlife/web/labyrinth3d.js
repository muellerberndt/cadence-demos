// The labyrinth in the 3D view (wild/scenarios/labyrinth.py, the frame's `extra.labyrinth`): its
// walls as blocks of dressed stone with height (the world's stones hidden inside them), a door as a
// wooden gate that sinks into the ground while it stands open, a tunnel as a low dark hole under a
// lintel, the garden's chamber as a green floor, and the minotaur built here from plain shapes (a
// heavy dark red body, horns, a lowered head). It reads the frame and never changes the world.

const TAU = Math.PI * 2;
const HEIGHT = 0.85, THICK = 0.86;

function stoneTexture(THREE) {  // courses of stone, drawn once
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#6f6a60'; g.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? 24 : 0;
    for (let col = -1; col < 6; col++) {
      const x = col * 48 + off, y = row * 32; const shade = 96 + ((row * 7 + col * 13) % 5) * 9;
      g.fillStyle = `rgb(${shade + 14},${shade + 8},${shade - 4})`; g.fillRect(x + 2, y + 2, 44, 28);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 2, y + 2, 44, 4);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function labyrinth3d(THREE, world) {
  const group = new THREE.Group(); world.add(group);
  const tex = stoneTexture(THREE);
  const stone = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  const cap = new THREE.MeshStandardMaterial({ color: 0x8c867a, roughness: 0.85 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 });
  const hole = new THREE.MeshBasicMaterial({ color: 0x0b0a08 });
  const green = new THREE.MeshBasicMaterial({ color: 0x5fae4e, transparent: true, opacity: 0.28, depthWrite: false });
  const box = new THREE.BoxGeometry(1, 1, 1);
  let key = '';
  const doors = new Map();  // a door's wall index: its gate
  let floor = null;

  function block(x0, y0, x1, y1, h, mat, lift = 0) {  // a wall piece from (x0, y0) to (x1, y1)
    const len = Math.hypot(x1 - x0, y1 - y0); if (len < 0.05) return null;
    const m = new THREE.Mesh(box, mat); m.castShadow = true; m.receiveShadow = true;
    m.scale.set(len + THICK * 0.5, h, THICK); m.position.set((x0 + x1) / 2, lift + h / 2, -(y0 + y1) / 2);
    m.rotation.y = -Math.atan2(y1 - y0, x1 - x0);
    if (mat === stone) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, len / 1.6), 1); m.material = stone.clone(); m.material.map = t; }
    group.add(m); return m;
  }

  function build(f) {
    group.clear(); doors.clear();
    for (const [x0, y0, x1, y1, kind] of f.walls) {
      if (kind === 0) { block(x0, y0, x1, y1, HEIGHT, stone); block(x0, y0, x1, y1, 0.06, cap, HEIGHT); continue; }
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; const len = Math.hypot(x1 - x0, y1 - y0); const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      if (kind === 1) {  // a tunnel: a gap only a small body fits, under a lintel
        const half = (f.tunnel_gap || 0.6) / 2 + 0.4;
        block(x0, y0, mx - ux * half, my - uy * half, HEIGHT, stone); block(mx + ux * half, my + uy * half, x1, y1, HEIGHT, stone);
        block(mx - ux * half, my - uy * half, mx + ux * half, my + uy * half, HEIGHT - 0.45, stone, 0.45);
        const h = new THREE.Mesh(box, hole); h.scale.set(half * 2 - 0.3, 0.44, THICK * 0.9); h.position.set(mx, 0.22, -my); h.rotation.y = -Math.atan2(uy, ux); group.add(h);
        continue;
      }
      const gate = block(x0, y0, x1, y1, HEIGHT * 0.9, wood);  // a door: a wooden gate
      if (gate) doors.set(gate.userData.e = doors.size, { mesh: gate, down: 0 });
    }
    const size = f.size; floor = new THREE.Group(); group.add(floor);
    for (const c of f.goal) {
      const m = new THREE.Mesh(box, green); m.scale.set(size * 0.96, 0.02, size * 0.96); m.position.set((c % f.cells + 0.5) * size, 0.02, -(Math.floor(c / f.cells) + 0.5) * size); floor.add(m);
    }
  }

  // the minotaur: facing +x, a unit of its radius
  const hide = new THREE.MeshStandardMaterial({ color: 0x5a1c14, roughness: 0.75 });
  const horn = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.4 });
  const eye = new THREE.MeshBasicMaterial({ color: 0xffb02e });
  const sphere = new THREE.SphereGeometry(1, 18, 12); const cone = new THREE.ConeGeometry(1, 1, 8); const leg = new THREE.CylinderGeometry(1, 0.8, 1, 8);
  const minos = []; const was = new Map();
  function mino() {
    const b = new THREE.Group();
    const add = (geo, mat, [x, y, z], [sx, sy, sz], rot = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); if (rot) m.rotation.set(...rot); m.castShadow = true; b.add(m); return m; };
    add(sphere, hide, [0, 1.15, 0], [1.1, 0.8, 0.75]);
    add(sphere, hide, [1.05, 1.15, 0], [0.5, 0.45, 0.45]);
    for (const z of [-0.35, 0.35]) add(cone, horn, [1.05, 1.6, z * 1.3], [0.1, 0.55, 0.1], [z > 0 ? 0.7 : -0.7, 0, 0]);
    for (const z of [-0.18, 0.18]) add(sphere, eye, [1.4, 1.25, z], [0.07, 0.07, 0.07]);
    const legs = [];
    for (const [lx, lz] of [[-0.55, -0.38], [-0.55, 0.38], [0.5, -0.38], [0.5, 0.38]]) { const p = new THREE.Group(); p.position.set(lx, 0.8, lz); b.add(p); const m = new THREE.Mesh(leg, hide); m.position.set(0, -0.4, 0); m.scale.set(0.16, 0.8, 0.16); m.castShadow = true; p.add(m); legs.push(p); }
    b.userData.legs = legs; world.add(b); return b;
  }

  function draw(snap, now) {
    const f = snap && snap.extra && snap.extra.labyrinth;
    group.visible = !!f; for (const m of minos) m.visible = false;
    if (!f) return;
    const k = JSON.stringify([f.walls.length, f.cells, f.goal]);
    if (k !== key) { key = k; build(f); }
    const open = f.doors || []; let i = 0;
    for (const [, d] of doors) {  // a gate sinks while its door stands open
      const want = open[i] && open[i][1] ? 1 : 0; i++;
      d.down += (want - d.down) * 0.12; d.mesh.position.y = HEIGHT * 0.45 - d.down * HEIGHT * 0.88; d.mesh.visible = d.down < 0.97;
    }
    const R = f.minotaur_radius || 0.6;
    (f.minotaurs || []).forEach(([x, y, h, resting], j) => {
      const b = minos[j] || (minos[j] = mino()); b.visible = true;
      let p = was.get(j); if (!p || Math.hypot(p.x - x, p.y - y) > 2) p = { x, y, h }; else { p.x += (x - p.x) * 0.25; p.y += (y - p.y) * 0.25; p.h += (((h - p.h + Math.PI) % TAU + TAU) % TAU - Math.PI) * 0.25; }
      was.set(j, p);
      b.position.set(p.x, 0, -p.y); b.rotation.y = p.h; b.scale.setScalar(R);
      const t = now / 1000 + j; b.userData.legs.forEach((lg, n) => { lg.rotation.z = (resting ? 0 : 0.4) * Math.sin(t * 6 + (n % 2 ? Math.PI : 0)); });
    });
  }
  return { draw };
}
