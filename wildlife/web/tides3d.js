// Tides and islands in the 3D view (wild/scenarios/tides.py, the frame's `extra.tides`): the islands
// as raised sandy land, each land bridge as a causeway at its own height, and the sea as a sheet of
// water that rises and falls with the tide and moves in slow waves. A bridge shows above the water
// exactly while the world holds it dry. `rise(x, y)` gives the ground's height there (an island's
// top, a dry causeway's, or the water's surface for a body that swims), for the bodies and the
// plants. It reads the frame and never changes the world.

const LAND = 0.6;  // an island's height, metres
const LOW = 0.1, SPAN = 0.45;  // the water's height: LOW at low tide, LOW + SPAN at high

export function tides3d(THREE, world) {
  const group = new THREE.Group(); world.add(group);
  const sand = new THREE.MeshStandardMaterial({ color: 0xd9c08a, roughness: 1, metalness: 0, flatShading: true });
  const wetSand = new THREE.MeshStandardMaterial({ color: 0xa88f5f, roughness: 1, metalness: 0 });
  const grass = new THREE.MeshStandardMaterial({ color: 0x7fa65a, roughness: 1, metalness: 0 });
  const water = new THREE.MeshStandardMaterial({ color: 0x2f6f9f, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.82 });
  let built = '';
  let sea = null; let seaGeo = null; let base = null;
  const lands = new THREE.Group(); group.add(lands);
  let level = 1; let shape = null;  // the drawn tide (eased), and the islands and bridges as the frame gives them

  function build(t, g) {
    lands.clear();
    for (const [x, y, r] of t.islands) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.5, LAND, 40, 1), sand);
      top.position.set(x, LAND / 2, -y); top.receiveShadow = true; lands.add(top);
      const green = new THREE.Mesh(new THREE.CircleGeometry(r * 0.78, 40).rotateX(-Math.PI / 2), grass);
      green.position.set(x, LAND + 0.01, -y); green.receiveShadow = true; lands.add(green);
    }
    for (const [a, b, h] of t.bridges) {
      const [ax, ay] = t.islands[a]; const [bx, by] = t.islands[b];
      const len = Math.hypot(bx - ax, by - ay); const top = LOW + SPAN * h;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, top, t.width), wetSand);
      m.position.set((ax + bx) / 2, top / 2, -(ay + by) / 2); m.rotation.y = Math.atan2(by - ay, bx - ax);
      m.receiveShadow = true; lands.add(m);
    }
    if (sea) { group.remove(sea); seaGeo.dispose(); }
    const pad = 30; const w = g.width + 2 * pad, d = g.height + 2 * pad;
    seaGeo = new THREE.PlaneGeometry(w, d, 96, 96).rotateX(-Math.PI / 2);
    base = Float32Array.from(seaGeo.attributes.position.array);
    sea = new THREE.Mesh(seaGeo, water); sea.position.set(g.width / 2, 0, -g.height / 2); sea.renderOrder = 4; group.add(sea);
  }

  function draw(snap, now, ground) {
    const t = snap && snap.extra && snap.extra.tides;
    group.visible = !!t; shape = t || null; if (!t) return;
    const g = ground || { width: 48, height: 48 };
    const key = JSON.stringify([t.islands, t.bridges.map((b) => b.slice(0, 3)), t.width, g.width, g.height]);
    if (key !== built) { built = key; build(t, g); }
    level += (t.level - level) * 0.15;  // between frames, the water moves on smoothly
    const h = LOW + SPAN * level;
    sea.position.y = h;
    const p = seaGeo.attributes.position.array; const s = now / 1000;
    for (let i = 0; i < p.length; i += 3) {  // slow waves
      const x = base[i], z = base[i + 2];
      p[i + 1] = 0.03 * Math.sin(x * 0.55 + s * 1.3) + 0.025 * Math.sin(z * 0.7 - s * 1.1) + 0.015 * Math.sin((x + z) * 1.3 + s * 2.1);
    }
    seaGeo.attributes.position.needsUpdate = true; seaGeo.computeVertexNormals();
  }

  function rise(x, y) {  // the ground's height at a place, or null where the scenario is not on
    const t = shape; if (!t) return null;
    for (const [cx, cy, r] of t.islands) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return LAND;
    for (const [a, b, hb, open] of t.bridges) {
      const [ax, ay] = t.islands[a]; const [bx, by] = t.islands[b]; const dx = bx - ax, dy = by - ay;
      const u = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(x - (ax + u * dx), y - (ay + u * dy)) <= t.width / 2 && open) return LOW + SPAN * hb;
    }
    return LOW + SPAN * level - 0.22;  // swimming: low in the water
  }
  return { draw, rise };
}
