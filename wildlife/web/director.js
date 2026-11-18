// The Director (key D, or its button): a camera that cuts to the most interesting thing happening,
// so the world is watchable without effort. It ranks the scenes of the moment (happenings.js) by
// drama, glides to the best one (the follow view for one or two animals close together, a wider
// shot for a group, the tornado or the herd), holds it four to eight seconds with a caption, and goes
// back to the overview between scenes. It never cuts twice within three seconds, and it prefers what
// the open animal hears: a scene with the open animal in it, or within its hearing, ranks higher.
// The animal a scene follows becomes the open animal, so the sound is what that one hears.
//
// Any camera choice of the visitor (a view key, a drag, a scroll, a click on the world) hands the
// camera back. In 3D it drives render3d.js (its `cut`); in 2D the page zooms its canvas to the
// `shot` this module holds. A Story line's click (story.js) jumps there and opens its animal.

import { createHappenings } from './happenings.js';

const MIN_CUT = 3000;  // ms: never two cuts within three seconds
const THRESHOLD = 2.4;  // the least score worth a cut
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function mountDirector(state, hooks) {
  const button = document.getElementById('director'); const caption = document.getElementById('director-caption');
  const happen = createHappenings(state, { story: (line) => hooks.story(line) });
  const d = { on: false, phase: 'off', scene: null, cutAt: -1e9, hold: 5000, shot: null, recent: [], seen: new Map(), captionAt: 0, log: [] };
  const note = (now, what) => { d.log.push({ t: Math.round(now), ...what }); if (d.log.length > 400) d.log.shift(); };  // the cuts, for the checks

  const v3 = () => { const v = hooks.view3d(); return v && v.on && v.cut ? v : null; };
  function say(text) {
    if (!caption) return;
    if (!text) { caption.classList.remove('shown'); return; }
    caption.textContent = text; caption.hidden = false; caption.classList.add('shown');
  }
  function show() { if (button) { button.setAttribute('aria-pressed', String(d.on)); } }

  // where a shot looks: its cast where they are drawn, the tornado, the herd, else its place
  function centerOf(sc) {
    return (find, snap) => {
      const extra = (snap && snap.extra) || {};
      if (sc.track === 'tornado' && extra.tornado && extra.tornado.alive) return [extra.tornado.x, extra.tornado.y];
      const raiders = (extra.feast && extra.feast.beasts) || [];  // Feast and Fear: the beasts
      const minos = (extra.labyrinth && extra.labyrinth.minotaurs) || [];  // the labyrinth: its minotaur
      if (sc.track === 'minotaur' && minos.length && !sc.cast.length) return [minos[0][0], minos[0][1]];
      if (sc.track === 'beasts' && raiders.length && !sc.cast.length) return [raiders.reduce((v, b) => v + b[0], 0) / raiders.length, raiders.reduce((v, b) => v + b[1], 0) / raiders.length];
      if (sc.track === 'herd' && !sc.cast.length && (extra.herd || []).length) {
        const g = state.ground || { width: 1e9, height: 1e9 }; let sx = 0, sy = 0, n = 0;
        for (const [x, y] of extra.herd) if (x > -1 && y > -1 && x < g.width + 1 && y < g.height + 1) { sx += x; sy += y; n++; }
        if (n) return [sx / n, sy / n];
      }
      let sx = 0, sy = 0, n = 0;
      for (const u of sc.cast) { const p = find(u); if (p) { sx += p.x; sy += p.y; n++; } }
      return n ? [sx / n, sy / n] : [sc.x, sc.y];
    };
  }

  function score(sc, now, sel) {
    let v = sc.drama * Math.exp(-(now - sc.at) / 5000);
    if (sel) {
      if (sc.cast.includes(sel.uid)) v *= 1.35;
      else if (Math.hypot(sc.x - sel.x, sc.y - sel.y) <= (sel.hearing || 14)) v *= 1.2;  // the open animal hears it
    }
    v *= Math.pow(0.72, d.recent.filter((k) => k === sc.kind).length);  // variety
    const seen = d.seen.get(sc.key); if (seen && now - seen.at < 30000 && seen.kind === sc.kind) v *= 0.25;  // shown lately, and it has not turned into more (a fight into a kill, a courtship into young)
    return v;
  }

  function cut(sc, now) {
    const alive = sc.cast.map((u) => happen.alive(u)).filter(Boolean);
    const cx = alive.length ? alive.reduce((s, a) => s + a.x, 0) / alive.length : sc.x, cy = alive.length ? alive.reduce((s, a) => s + a.y, 0) / alive.length : sc.y;
    const spread = alive.reduce((m, a) => Math.max(m, Math.hypot(a.x - cx, a.y - cy)), 0);
    const leadA = happen.alive(sc.lead) || alive[0] || null;
    const small = !sc.wide && !sc.track && leadA && alive.length <= 2 && spread <= 2.2;
    if (leadA && leadA.uid !== state.selected) hooks.select(leadA.uid);
    let shot;
    if (small) {
      const other = alive.find((a) => a.uid !== leadA.uid);
      const rel = other ? Math.sin(Math.atan2(other.y - leadA.y, other.x - leadA.x) - leadA.heading) : ((leadA.uid * 2654435761 >>> 0) % 2 ? 1 : -1);
      shot = { mode: 'follow', uid: leadA.uid, orbit: (rel >= 0 ? 1 : -1) * 0.65, key: sc.key, center: centerOf(sc) };
    } else {
      const radius = Math.max(sc.radius || 0, spread + 2.5, 3.6);
      shot = { mode: 'scene', key: sc.key, cast: alive.map((a) => a.uid), x: cx, y: cy, track: sc.track, radius, dist: clamp(2.7 * radius, 8.5, 60), center: centerOf(sc) };
    }
    d.shot = shot; d.scene = sc; d.phase = 'scene'; d.cutAt = now;
    d.hold = clamp(4000 + (sc.drama - 3) * 700, 4000, 8000);
    d.recent.push(sc.kind); if (d.recent.length > 3) d.recent.shift(); d.seen.set(sc.key, { at: now, kind: sc.kind }); if (d.seen.size > 300) d.seen.delete(d.seen.keys().next().value);
    const v = v3(); if (v) v.cut({ ...shot, glide: 1.8 });
    say(sc.caption + happen.onlookers(sc)); d.captionAt = now;
    note(now, { key: sc.key, kind: sc.kind, drama: sc.drama, mode: shot.mode, caption: sc.caption });
  }
  function toOverview(now) {
    d.phase = 'overview'; d.scene = null; d.shot = null; d.cutAt = now; say('');
    note(now, { key: null, mode: 'overview' });
    const v = v3(); if (v) v.cut({ mode: 'overview', glide: 1.7 });
  }

  function tick() {
    if (!d.on || state.fast || !state.opened || !state.snapshot) return;
    const now = (state.clock ? state.clock() : performance.now());
    const v = v3();
    if (d.phase === 'scene') {
      const sc = d.scene; const held = now - d.cutAt;
      if (d.shot.mode === 'follow' && !happen.alive(d.shot.uid)) {  // the one it follows died: the place, wider
        const radius = Math.max(sc.radius || 0, 5);
        d.shot = { mode: 'scene', key: sc.key, cast: sc.cast.filter((u) => happen.alive(u)), x: sc.x, y: sc.y, track: sc.track, radius, dist: clamp(2.7 * radius, 10, 60), center: centerOf(sc) };
        if (v) v.cut({ ...d.shot, glide: 0.9 });
      }
      if (v && v.mode !== d.shot.mode && held > 600) v.cut({ ...d.shot, glide: 1.2 });  // the 3D view came back on
      if (now - d.captionAt > 1000) { say(sc.caption + happen.onlookers(sc)); d.captionAt = now; }  // a fight that ends in a kill, a courtship in young
      const fresh = now - sc.at < 1500;
      if (state.playing && (held >= 8000 || (held >= d.hold && !fresh) || (held >= 4000 && now - sc.at > 3500))) toOverview(now);
      return;
    }
    if (v && v.mode !== 'overview' && now - d.cutAt > 600) v.cut({ mode: 'overview', glide: 1.2 });
    if (now - d.cutAt < MIN_CUT || !state.playing) return;
    const sel = happen.alive(state.selected);
    let best = null, top = THRESHOLD;
    for (const sc of happen.list(now)) { const s = score(sc, now, sel); if (s > top) { top = s; best = sc; } }
    if (best) cut(best, now);
  }
  setInterval(tick, 250);

  function start() {
    d.on = true; d.phase = 'overview'; d.scene = null; d.shot = null; d.cutAt = (state.clock ? state.clock() : performance.now()) - MIN_CUT + 800;
    show(); say('');
    const v = v3(); if (v && v.mode !== 'overview') v.cut({ mode: 'overview', glide: 1.4 });
  }
  // the visitor takes the camera: a key or the button glides home; a drag, a scroll or a click keeps the view where it is
  function stop(how = 'button') {
    if (!d.on) return;
    d.on = false; d.phase = 'off'; d.scene = null; say(''); show();
    const v = v3();
    if (how === 'pointer') { if (v && v.mode === 'scene') v.here(); if (d.shot) d.shot = { ...d.shot, free: true }; return; }
    if (how === 'button' && v && v.mode === 'scene') v.cut({ mode: 'overview', glide: 1.4 });
    d.shot = null;
  }
  function toggle() { if (d.on) stop('button'); else start(); }

  function jump(line) {  // a Story line: its animal, or its place
    stop('key');
    const uid = [line.uid, ...(line.cast || [])].find((u) => u !== null && u !== undefined && happen.alive(u));
    const v = v3();
    if (uid !== undefined) {
      hooks.select(uid);
      d.shot = { mode: 'follow', uid, orbit: 0.55, free: true };
    } else if (line.x !== undefined) {
      d.shot = { mode: 'scene', x: line.x, y: line.y, cast: [], radius: 6, dist: 16, free: true, center: () => [line.x, line.y] };
    } else return;
    if (v) v.cut({ ...d.shot, glide: 1.4 });
    say(line.text); d.captionAt = (state.clock ? state.clock() : performance.now()); clearTimeout(jump.t); jump.t = setTimeout(() => { if (!d.on) say(''); }, 4000);
  }

  if (button) button.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
    const k = e.key.toLowerCase();
    if (k === 'd') { toggle(); e.preventDefault(); return; }
    if (['f', 'e', 'v', 'm', 'escape'].includes(k)) { if (d.on) stop('key'); else if (k === 'escape') d.shot = null; }
  });
  const wrap = document.getElementById('world-wrap');
  if (wrap) {
    wrap.addEventListener('pointerdown', (e) => { if (e.target.closest('#world, .r3d-modes')) stop(e.target.closest('.r3d-modes') ? 'key' : 'pointer'); }, true);
    wrap.addEventListener('wheel', () => stop('pointer'), { capture: true, passive: true });
  }
  if (new URLSearchParams(location.search).get('director') === 'on') start();

  return {
    event: (e) => { happen.event(e); if (e.what === 'death' && d.on && d.shot && d.shot.mode === 'follow' && d.shot.uid === e.uid) tick(); },
    frame: (snap) => happen.frame(snap),
    species: (kind, c) => happen.species(kind, c),
    reset() { happen.reset(); d.scene = null; d.shot = null; if (d.on) { d.phase = 'overview'; say(''); } },
    jump, toggle, start, stop,
    get on() { return d.on; }, get shot() { return d.shot; }, get scene() { return d.scene; },
    scenes: () => happen.list(), log: () => d.log.slice(),
  };
}
