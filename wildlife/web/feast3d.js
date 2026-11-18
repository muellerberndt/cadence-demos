// Feast and Fear in the 3D view (wild/scenarios/feast.py, the frame's `extra.feast`): the feeding
// sites as rings on the ground (faint; a gold ring that tightens in the ten seconds before a burst;
// green while it fruits), the raiding beasts built here from plain shapes (a huge dark purple body
// with spikes, red eyes, a jaw of big white teeth that opens and shuts, heavy legs), the rumble's
// dust at the edge they come from, and a sign over each hut of how many it holds. `draw` returns
// how hard the ground shakes, for the camera. It reads the frame and never changes the world.

const TAU = Math.PI * 2;

export function feast3d(THREE, world) {
  const group = new THREE.Group(); world.add(group);
  const ringGeo = new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const sites = [];
  function siteMesh() {
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.2, depthWrite: false }));
    const disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ color: 0x78cd5f, transparent: true, opacity: 0.2, depthWrite: false }));
    ring.renderOrder = 3; disc.renderOrder = 2; group.add(ring, disc); return { ring, disc };
  }

  // a beast: facing +x, a unit of its radius
  const skin = new THREE.MeshStandardMaterial({ color: 0x3b1f45, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23122a, roughness: 0.9 });
  const belly = new THREE.MeshStandardMaterial({ color: 0x5a3366, roughness: 0.8 });
  const mouth = new THREE.MeshStandardMaterial({ color: 0x7d1f2c, roughness: 0.6 });
  const tooth = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.35 });
  const eye = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const sphere = new THREE.SphereGeometry(1, 20, 14); const cone = new THREE.ConeGeometry(1, 1, 8); const leg = new THREE.CylinderGeometry(1, 0.8, 1, 8);
  const box = new THREE.BoxGeometry(1, 1, 1);
  function beastMesh() {
    const b = new THREE.Group(); const body = new THREE.Group(); b.add(body);
    const add = (parent, geo, mat, [x, y, z], [sx, sy, sz], rot = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); if (rot) m.rotation.set(...rot); m.castShadow = true; parent.add(m); return m; };
    add(body, sphere, skin, [0, 1.05, 0], [1.3, 0.75, 0.85]);
    add(body, sphere, belly, [0.05, 0.85, 0], [1.0, 0.45, 0.7]);
    for (let i = 0; i < 6; i++) add(body, cone, dark, [-0.85 + i * 0.33, 1.72 - Math.abs(i - 2.5) * 0.06, 0], [0.12, 0.38, 0.12]);
    const head = new THREE.Group(); head.position.set(1.25, 1.05, 0); body.add(head);
    add(head, sphere, skin, [0, 0.05, 0], [0.62, 0.5, 0.55]);
    add(head, box, skin, [0.62, 0.02, 0], [0.75, 0.22, 0.6]);  // the upper jaw
    for (let i = 0; i < 4; i++) for (const zz of [-0.22, 0.22]) add(head, cone, tooth, [0.4 + i * 0.17, -0.18, zz * (1 - i * 0.12)], [0.06, 0.24, 0.06], [Math.PI, 0, 0]);
    for (const zz of [-0.2, 0.2]) add(head, sphere, eye, [0.35, 0.32, zz], [0.08, 0.08, 0.08]);
    const jaw = new THREE.Group(); jaw.position.set(0.15, -0.12, 0); head.add(jaw);
    add(jaw, box, mouth, [0.45, -0.06, 0], [0.75, 0.16, 0.56]);
    for (let i = 0; i < 3; i++) for (const zz of [-0.2, 0.2]) add(jaw, cone, tooth, [0.3 + i * 0.2, 0.08, zz * (1 - i * 0.1)], [0.05, 0.2, 0.05]);
    const legs = [];
    for (const [lx, lz] of [[-0.7, -0.45], [-0.7, 0.45], [0.6, -0.45], [0.6, 0.45]]) {
      const pivot = new THREE.Group(); pivot.position.set(lx, 0.75, lz); body.add(pivot);
      add(pivot, leg, dark, [0, -0.38, 0], [0.18, 0.75, 0.18]); legs.push(pivot);
    }
    b.userData = { body, head, jaw, legs }; group.add(b); return b;
  }
  const beasts = [];
  const before = new Map();

  // the rumble's dust: puffs that rise and fade at the edge the beasts come from
  const dust = []; const dustMat = () => new THREE.MeshBasicMaterial({ color: 0xaa8c64, transparent: true, opacity: 0, depthWrite: false });
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(sphere, dustMat()); m.visible = false; m.renderOrder = 8; group.add(m); dust.push(m); }

  // a sign over each hut: how many it holds, of how many
  const signs = []; const textures = new Map();
  function label(text, full) {
    const key = `${text}|${full}`; let t = textures.get(key); if (t) return t;
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = full ? 'rgba(200,50,50,.92)' : 'rgba(20,24,32,.78)'; g.beginPath(); (g.roundRect ? g.roundRect(8, 10, 112, 44, 22) : g.rect(8, 10, 112, 44)); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 32px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 33);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; textures.set(key, t); return t;
  }

  function draw(snap, now) {
    const f = snap && snap.extra && snap.extra.feast;
    group.visible = !!f; if (!f) return 0;
    // the sites
    (f.sites || []).forEach(([x, y, r, on, wait], k) => {
      const s = sites[k] || (sites[k] = siteMesh()); const R = r + 0.5;
      s.ring.position.set(x, 0.035, -y); s.disc.position.set(x, 0.03, -y); s.disc.visible = !!on;
      if (on) { s.ring.scale.setScalar(R); s.ring.material.color.setHex(0xa0f078); s.ring.material.opacity = 0.75; s.disc.scale.setScalar(R); s.disc.material.opacity = 0.22; }
      else if (wait <= 10) { const t = 1 - wait / 10; const pulse = 0.5 + 0.5 * Math.sin(now / (260 - 160 * t)); s.ring.scale.setScalar(R * (1.6 - 0.6 * t)); s.ring.material.color.setHex(0xf2c14e); s.ring.material.opacity = 0.25 + 0.55 * t * pulse; }
      else { s.ring.scale.setScalar(R); s.ring.material.color.setHex(0xf2c14e); s.ring.material.opacity = 0.16; }
    });
    // the beasts, between frames
    const R = f.beast_radius || 0.9; const list = f.beasts || [];
    list.forEach(([x, y, h, resting], i) => {
      const b = beasts[i] || (beasts[i] = beastMesh()); b.visible = true;
      let p = before.get(i); if (!p || Math.hypot(p.x - x, p.y - y) > 2) p = { x, y, h, born: now }; else { p.x += (x - p.x) * 0.2; p.y += (y - p.y) * 0.2; p.h += (((h - p.h + Math.PI) % TAU + TAU) % TAU - Math.PI) * 0.2; }
      before.set(i, p);
      const grow = Math.min(1, (now - p.born) / 700); const t = now / 1000 + i;
      b.position.set(p.x, 0, -p.y); b.rotation.y = p.h; b.scale.setScalar(R * (0.4 + 0.6 * grow));
      const u = b.userData; const walk = resting ? 0 : 1;
      u.legs.forEach((lg, j) => { lg.rotation.z = walk * 0.45 * Math.sin(t * 7 + (j % 2 === (j < 2 ? 0 : 1) ? 0 : Math.PI)); });
      u.body.position.y = walk * 0.05 * Math.abs(Math.sin(t * 7));
      u.head.rotation.z = resting ? -0.35 : -0.05 + 0.05 * Math.sin(t * 2);
      u.jaw.rotation.z = -(resting ? 0.15 + 0.2 * Math.abs(Math.sin(t * 11)) : 0.25 + 0.3 * Math.abs(Math.sin(t * 2.7)));
    });
    for (let i = list.length; i < beasts.length; i++) { beasts[i].visible = false; before.delete(i); }
    // the rumble
    const r = f.raid || {}; let quake = 0;
    if (r.phase === 'rumble') quake = 0.3 + 0.7 * Math.min(1, r.since / Math.max(1, r.warn));
    else if (r.phase === 'arrive' && r.since < 2) quake = 1 - r.since / 2;
    const showDust = r.phase === 'rumble' || (r.phase === 'arrive' && r.since < 3);
    const strength = r.phase === 'rumble' ? Math.min(1, r.since / Math.max(1, r.warn)) : Math.max(0, 1 - (r.since || 0) / 3);
    dust.forEach((m, i) => {
      m.visible = showDust; if (!showDust) return;
      const life = ((now / 1100) + i * 0.137) % 1; const a = i * 2.39996; const d = (0.4 + (i % 5) * 0.5) * (0.6 + strength);
      m.position.set(r.x + Math.cos(a) * d, 0.2 + life * 1.6, -(r.y + Math.sin(a) * d)); m.scale.setScalar((0.35 + 0.7 * life) * (0.5 + strength));
      m.material.opacity = 0.3 * (1 - life) * (0.35 + 0.65 * strength);
    });
    // the huts' signs
    const caves = snap.caves || []; const per = new Array(caves.length).fill(0);
    for (const a of snap.animals || []) if (a.cave >= 0 && a.cave < per.length) per[a.cave]++;
    caves.forEach(([x, y, cr], c) => {
      let s = signs[c]; if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); s.renderOrder = 30; group.add(s); signs[c] = s; }
      const full = per[c] >= (f.full || 4); const tex = label(`${per[c]}/${f.full || 4}`, full);
      if (s.material.map !== tex) { s.material.map = tex; s.material.needsUpdate = true; }
      s.position.set(x, 1.3 + cr * 0.9, -y); s.scale.set(1.8, 0.9, 1);
    });
    for (let c = caves.length; c < signs.length; c++) signs[c].visible = false;
    return quake;
  }
  return { draw };
}
