// Feast and Fear in the 2D view (wild/scenarios/feast.py, the frame's `extra.feast`): the feeding
// sites (a faint ring; a glow that tightens in the ten seconds before a burst; green while it
// fruits), the raiding beasts (huge, dark purple, red eyes and big white teeth, drawn here by hand),
// the rumble (dust at the edge they come from, and the view shakes), and how full each hut is.
// It reads the frame and never changes the world.

const TAU = Math.PI * 2;
const near = new Map();  // a beast's last drawn place, for smooth steps between frames

export function feastShake(snap, now) {  // the view's shake while the ground rumbles, in pixels
  const f = snap && snap.extra && snap.extra.feast; if (!f || !f.raid) return [0, 0];
  const r = f.raid; let amp = 0;
  if (r.phase === 'rumble') amp = 1.5 + 5 * Math.min(1, r.since / Math.max(1, r.warn));
  else if (r.phase === 'arrive' && r.since < 2) amp = 6 * (1 - r.since / 2);
  if (amp <= 0) return [0, 0];
  return [amp * Math.sin(now / 23) * Math.sin(now / 71), amp * 0.6 * Math.sin(now / 31 + 1)];
}

export function feastGround(ctx, snap, iso, k, now) {  // the sites, on the ground under everything
  const f = snap && snap.extra && snap.extra.feast; if (!f) return;
  for (const [x, y, r, on, wait] of f.sites || []) {
    const [cx, cy] = iso(x, y); const R = (r + 0.5) * k;
    if (on) {
      ctx.fillStyle = 'rgba(120,205,95,.22)'; ctx.strokeStyle = 'rgba(160,240,120,.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, R * 1.41, R * 0.71, 0, 0, TAU); ctx.fill(); ctx.stroke();
    } else if (wait <= 10) {  // the hint: a ring that tightens and brightens as the burst comes
      const t = 1 - wait / 10; const pulse = 0.5 + 0.5 * Math.sin(now / (260 - 160 * t));
      const RR = R * (1.6 - 0.6 * t);
      ctx.strokeStyle = `rgba(242,193,78,${0.25 + 0.55 * t * pulse})`; ctx.lineWidth = 1.5 + 1.5 * t; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.ellipse(cx, cy, RR * 1.41, RR * 0.71, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(242,193,78,.18)'; ctx.lineWidth = 1; ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.ellipse(cx, cy, R * 1.41, R * 0.71, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
  }
}

export function feastItems(items, ctx, snap, iso, k, now) {  // the beasts, among the bodies by depth
  const f = snap && snap.extra && snap.extra.feast; if (!f) return;
  const R = f.beast_radius || 0.9;
  (f.beasts || []).forEach(([x, y, h, resting], i) => {
    let p = near.get(i); if (!p || Math.hypot(p.x - x, p.y - y) > 2) p = { x, y, h }; else { p.x += (x - p.x) * 0.25; p.y += (y - p.y) * 0.25; p.h = h; }
    near.set(i, p);
    items.push({ d: p.x + p.y, draw: () => drawBeast(ctx, iso, k, p.x, p.y, p.h, R, now + i * 333, !!resting) });
  });
  for (const i of [...near.keys()]) if (i >= (f.beasts || []).length) near.delete(i);
}

function drawBeast(ctx, iso, k, x, y, h, R, now, resting) {
  const [px, py] = iso(x, y);
  const [fx, fy] = iso(x + Math.cos(h), y + Math.sin(h)); let ux = fx - px, uy = fy - py; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
  const side = ux >= 0 ? 1 : -1;  // drawn facing left or right, as it walks
  const s = R * k; const step = Math.sin(now / 120); const up = s * 1.05;
  ctx.save(); ctx.translate(px, py);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.6, s * 0.7, 0, 0, TAU); ctx.fill();  // its shadow
  ctx.scale(side, 1);
  ctx.strokeStyle = '#23122a'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, s * 0.28);  // four heavy legs
  for (const [lx, ph] of [[-0.7, 0], [-0.35, Math.PI], [0.45, Math.PI], [0.8, 0]]) {
    const sw = resting ? 0 : 0.25 * Math.sin(now / 120 + ph);
    ctx.beginPath(); ctx.moveTo(lx * s, -up * 0.75); ctx.lineTo((lx + sw) * s, -s * 0.05); ctx.stroke();
  }
  const bob = resting ? 0 : Math.abs(step) * s * 0.06;
  ctx.fillStyle = '#3b1f45'; ctx.beginPath(); ctx.ellipse(0, -up - bob, s * 1.3, s * 0.72, 0, 0, TAU); ctx.fill();  // the body
  ctx.fillStyle = '#5a3366'; ctx.beginPath(); ctx.ellipse(0, -up * 0.82 - bob, s * 0.95, s * 0.3, 0, 0, Math.PI); ctx.fill();  // its belly
  ctx.fillStyle = '#23122a';  // spikes down its back
  for (let i = 0; i < 5; i++) { const bx = (-0.8 + i * 0.36) * s, by = -up - bob - s * 0.62 + Math.abs(i - 2) * s * 0.06; ctx.beginPath(); ctx.moveTo(bx - s * 0.13, by + s * 0.1); ctx.lineTo(bx, by - s * 0.32); ctx.lineTo(bx + s * 0.13, by + s * 0.1); ctx.closePath(); ctx.fill(); }
  // the head, low and forward, the jaw opening and shutting
  const hx = s * 1.25, hy = -up * (resting ? 0.55 : 0.95) - bob; const open = resting ? 0.15 + 0.15 * Math.abs(Math.sin(now / 90)) : 0.35 + 0.25 * Math.abs(Math.sin(now / 260));
  ctx.fillStyle = '#3b1f45'; ctx.beginPath(); ctx.ellipse(hx, hy, s * 0.62, s * 0.48, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7d1f2c'; ctx.beginPath(); ctx.moveTo(hx + s * 0.1, hy + s * 0.05); ctx.lineTo(hx + s * 0.95, hy - s * 0.05); ctx.lineTo(hx + s * 0.95, hy + s * (0.1 + open * 0.8)); ctx.closePath(); ctx.fill();  // the mouth
  ctx.fillStyle = '#f4efe2';  // big teeth, top and bottom
  for (let i = 0; i < 4; i++) {
    const tx = hx + s * (0.35 + i * 0.17);
    ctx.beginPath(); ctx.moveTo(tx - s * 0.07, hy - s * 0.04); ctx.lineTo(tx, hy + s * (0.16 + 0.04 * (i % 2))); ctx.lineTo(tx + s * 0.07, hy - s * 0.04); ctx.closePath(); ctx.fill();
    const by = hy + s * (0.1 + open * 0.8 * (0.3 + i * 0.22));
    ctx.beginPath(); ctx.moveTo(tx - s * 0.06, by + s * 0.03); ctx.lineTo(tx, by - s * 0.14); ctx.lineTo(tx + s * 0.06, by + s * 0.03); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ff3b30'; ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = 8;  // red eyes that glow
  ctx.beginPath(); ctx.arc(hx + s * 0.18, hy - s * 0.22, Math.max(1.5, s * 0.09), 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
  ctx.restore();
}

export function feastOver(ctx, snap, animals, iso, k, now) {  // above everything: the rumble's dust, how full each hut is
  const f = snap && snap.extra && snap.extra.feast; if (!f) return;
  const r = f.raid || {};
  if (r.phase === 'rumble' || (r.phase === 'arrive' && r.since < 3)) {
    const t = r.phase === 'rumble' ? Math.min(1, r.since / Math.max(1, r.warn)) : 1 - r.since / 3;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996; const d = 0.4 + (i % 5) * 0.45; const life = ((now / 900) + i * 0.13) % 1;
      const [cx, cy] = iso(r.x + Math.cos(a) * d * (0.6 + t), r.y + Math.sin(a) * d * (0.6 + t));
      const rr = k * (0.35 + 0.6 * life) * (0.5 + t);
      ctx.fillStyle = `rgba(170,140,100,${0.32 * (1 - life) * (0.35 + 0.65 * t)})`;
      ctx.beginPath(); ctx.ellipse(cx, cy - life * k * 1.2, rr * 1.3, rr * 0.8, 0, 0, TAU); ctx.fill();
    }
  }
  const caves = snap.caves || []; if (!caves.length) return;
  const per = new Array(caves.length).fill(0); for (const a of animals) if (a.cave >= 0 && a.cave < per.length) per[a.cave]++;
  const full = f.full || 4; const hunting = r.phase === 'arrive' || r.phase === 'rumble';
  ctx.font = `bold ${Math.max(10, Math.round(k * 0.42))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  caves.forEach(([x, y, cr], c) => {
    const [cx, cy] = iso(x, y); const by = cy - (cr + 0.45) * k * 0.71 - k * 0.9; const text = `${per[c]}/${full}`;
    const w = ctx.measureText(text).width + 10, hgt = Math.max(14, k * 0.55);
    ctx.fillStyle = per[c] >= full ? (hunting ? 'rgba(200,50,50,.9)' : 'rgba(150,60,60,.8)') : 'rgba(20,24,32,.72)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx - w / 2, by - hgt / 2, w, hgt, hgt / 2) : ctx.rect(cx - w / 2, by - hgt / 2, w, hgt); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(text, cx, by + 0.5);
  });
  ctx.textBaseline = 'alphabetic';
}
