/* The Doom page: a recorded game of Freedoom E1M1 beside the brain's recorded state.
 *
 * data/run.json holds the run decision by decision (its arrays base64 in bytes): the move sent,
 * the game's pose, health, armour, ammunition and kills, the brain's ten answers, the settled
 * activity of every neuron outside its sensory region, the eye's reading by column and the brain's
 * two map sheets. data/level.json holds the level's walls. The video replays the run's commands at
 * a higher resolution: frame 0 is the game's first moment and each decision takes two frames, so
 * the decision on screen is floor((time * 35 - 1) / 2).
 */
(function () {
  'use strict';

  var DEFAULTS = { signal: '73,221,228', memory: '241,191,98', recall: '102,216,171', white: '220,243,244',
    dim: '132,158,165', rest: '18,34,39' };
  var tokens = getComputedStyle(document.documentElement);
  function colour(role) {
    return (tokens.getPropertyValue('--brain-' + role).trim() || DEFAULTS[role]).split(',').map(Number);
  }
  var SIGNAL = colour('signal'), MEMORY = colour('memory'), RECALL = colour('recall'), WHITE = colour('white'),
    DIM = colour('dim'), REST = colour('rest');
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(a, b, t) { return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')'; }

  var video = document.getElementById('video');
  var brainview = document.getElementById('brainview'), bctx = brainview.getContext('2d');
  var mapc = document.getElementById('map'), mctx = mapc.getContext('2d');
  var eyec = document.getElementById('eye'), ectx = eyec.getContext('2d');
  var timeline = document.getElementById('timeline'), tctx = timeline.getContext('2d');
  var stats = document.getElementById('stats'), answer = document.getElementById('answer');
  var settle = document.getElementById('settle'), status = document.getElementById('status');
  var stage = document.getElementById('brain-stage');

  var run = null, level = null, A = {}, n = 0, last = -1;

  function decode(entry, shape) {
    var bin = atob(entry[1]), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var kind = entry[0];
    var data = kind === 'f32' ? new Float32Array(bytes.buffer) : kind === 'u16' ? new Uint16Array(bytes.buffer) : bytes;
    return { data: data, width: shape ? shape[1] : 1 };
  }
  function at(name, d, k) { var a = A[name]; return a.data[d * a.width + (k || 0)]; }

  // ---- the brain: each region a grid of its neurons, laid out as its pathways run
  var BLOCKS = [
    { name: 'navigation_map', label: 'Walking · map', x: 18, y: 26, cols: 16, cell: 11,
      text: 'The walking pathway\'s first cortex. It reads the brain\'s map of where the body stands, its heading and the floor\'s height, and holds where the way through the level goes.' },
    { name: 'navigation_turn', label: 'Walking · turn', x: 216, y: 26, cols: 8, cell: 11,
      text: 'The walking pathway\'s second cortex. It answers which way to turn and whether to walk on, on the way through the level.' },
    { name: 'doors_map', label: 'Doors · map', x: 18, y: 172, cols: 12, cell: 11,
      text: 'The door pathway\'s first cortex. It reads the map of where the body stands, its heading, how near the surface ahead is and how long ago the brain pressed the use key.' },
    { name: 'doors_turn', label: 'Doors · press', x: 216, y: 172, cols: 8, cell: 11,
      text: 'The door pathway\'s second cortex. It answers when to press the use key: a shut door in reach, a lift, the exit switch.' },
    { name: 'combat_map', label: 'Fighting · map', x: 18, y: 318, cols: 16, cell: 11,
      text: 'The fighting pathway\'s first cortex. It reads where the eye sees enemies, column by column, the map of where it holds enemies and where it stands, its health and ammunition, and how long ago it felled one.' },
    { name: 'combat_turn', label: 'Fighting · aim', x: 216, y: 318, cols: 8, cell: 11,
      text: 'The fighting pathway\'s second cortex. It answers whether to fight, which way to turn to aim at an enemy, and whether to back off while hurt.' },
    { name: 'association', label: 'Association', x: 372, y: 150, cols: 8, cell: 13,
      text: 'Where the three pathways meet. Their answers settle here into one state the motor region reads: walking, doors and fighting agree on one move.' },
    { name: 'prefrontal', label: 'Working memory', x: 372, y: 318, cols: 8, cell: 13,
      text: 'The working memory: it carries what the association region held at the last decision into this one, the brain\'s short-term state from move to move.' },
  ];
  var SLOTS = [
    ['walk_turn', 'walk: turn', ['none', 'left', 'right']], ['walk_move', 'walk: step', ['stay', 'on']],
    ['press', 'doors: press', ['no', 'yes']], ['face_turn', 'fight: aim', ['none', 'left', 'right']],
    ['engage', 'fight: engage', ['no', 'yes']], ['back', 'fight: back off', ['no', 'yes']],
    ['move', 'move', ['none', 'forward', 'back']], ['turn', 'turn', ['none', 'left', 'right']],
    ['fire', 'fire', ['no', 'yes']], ['use', 'use', ['no', 'yes']],
  ];
  var MOTOR_X = 560, MOTOR_Y = 26, SLOT_H = 41;

  function regionSpan(name) { return run.regions[name]; }

  function drawBrain(d) {
    var w = brainview.width, h = brainview.height;
    bctx.fillStyle = '#0b090e'; bctx.fillRect(0, 0, w, h);
    var low = run.activity_range[0], high = run.activity_range[1];
    // the pathways' flow, faint
    bctx.strokeStyle = rgba(DIM, 0.18); bctx.lineWidth = 2;
    [[200, 70, 214, 70], [200, 216, 214, 216], [200, 362, 214, 362], [310, 70, 370, 190], [310, 216, 370, 210],
      [310, 362, 370, 230], [480, 210, 556, 210], [430, 316, 430, 268]].forEach(function (l) {
      bctx.beginPath(); bctx.moveTo(l[0], l[1]); bctx.lineTo(l[2], l[3]); bctx.stroke();
    });
    bctx.font = '600 11px system-ui, sans-serif'; bctx.textBaseline = 'alphabetic';
    BLOCKS.forEach(function (b) {
      var span = regionSpan(b.name), count = span[1] - span[0], rows = Math.ceil(count / b.cols);
      bctx.fillStyle = rgba(DIM, 0.95); bctx.fillText(b.label, b.x, b.y - 6);
      for (var i = 0; i < count; i++) {
        var v = at('activity', d, span[0] + i) / 255 * (high - low) + low;
        var t = Math.max(0, Math.min(1, v));
        bctx.fillStyle = mix(REST, SIGNAL, t);
        bctx.fillRect(b.x + (i % b.cols) * b.cell, b.y + Math.floor(i / b.cols) * b.cell, b.cell - 2, b.cell - 2);
      }
      b.box = { x: b.x - 2, y: b.y - 18, w: b.cols * b.cell + 4, h: rows * b.cell + 22 };
    });
    // the motor slots: each option a cell, the brain's answer framed
    bctx.fillStyle = rgba(DIM, 0.95); bctx.fillText('Motor', MOTOR_X, MOTOR_Y - 6);
    SLOTS.forEach(function (s, k) {
      var span = run.regions['motor/' + s[0]], y = MOTOR_Y + k * SLOT_H, chosen = at('answers', d, k);
      bctx.fillStyle = rgba(DIM, 0.9); bctx.font = '11px system-ui, sans-serif'; bctx.fillText(s[1], MOTOR_X, y + 11);
      for (var j = 0; j < s[2].length; j++) {
        var v = at('activity', d, span[0] + j) / 255 * (high - low) + low, x = MOTOR_X + 100 + j * 64;
        bctx.fillStyle = mix(REST, SIGNAL, Math.max(0, Math.min(1, v)));
        bctx.fillRect(x, y, 60, 18);
        bctx.fillStyle = v > 0.55 ? '#0b090e' : rgba(WHITE, 0.85); bctx.fillText(s[2][j], x + 5, y + 13);
        if (j === chosen) { bctx.strokeStyle = rgba(WHITE, 0.95); bctx.lineWidth = 2; bctx.strokeRect(x - 1, y - 1, 62, 20); }
      }
      if (k === 5) { bctx.strokeStyle = rgba(DIM, 0.35); bctx.beginPath(); bctx.moveTo(MOTOR_X, y + 30); bctx.lineTo(w - 12, y + 30); bctx.stroke(); }
    });
  }

  function spots() {
    if (!window.CadenceExplain) return;
    CadenceExplain.clearSpots(stage);
    var k = brainview.clientWidth / brainview.width;
    BLOCKS.forEach(function (b) {
      if (!b.box) return;
      CadenceExplain.spot(stage, { x: b.box.x * k, y: b.box.y * k, w: b.box.w * k, h: b.box.h * k }, b.text, { title: b.label, id: b.name });
    });
    CadenceExplain.spot(stage, { x: (MOTOR_X - 4) * k, y: (MOTOR_Y - 20) * k, w: (brainview.width - MOTOR_X) * k, h: (6 * SLOT_H + 14) * k },
      'Each pathway\'s own answers: walking (turn, step), doors (press), fighting (aim, engage, back off). Each row is one slot, each box one choice, its brightness the neuron\'s activity; the white frame is the brain\'s answer.',
      { title: 'The pathways\' answers', id: 'motor-pathways' });
    CadenceExplain.spot(stage, { x: (MOTOR_X - 4) * k, y: (MOTOR_Y + 6 * SLOT_H - 6) * k, w: (brainview.width - MOTOR_X) * k, h: (4 * SLOT_H + 8) * k },
      'The move sent to the game, read from the association region where the pathways meet: move forward or back, turn, fire and use. The white frames are what the game receives.',
      { title: 'The move', id: 'motor-move' });
  }

  // ---- the map: the level from above, the trail, the pose and the brain's map sheets
  var base = null, view = null;
  function mapView() {
    var b = level.bounds, pad = 30, size = mapc.width;
    var span = Math.max(b[1] - b[0], b[3] - b[2]) + 2 * pad;
    var k = size / span, ox = (span - (b[1] - b[0])) / 2 - b[0], oy = (span - (b[3] - b[2])) / 2 - b[2];
    return { k: k, x: function (x) { return (x + ox) * k; }, y: function (y) { return size - (y + oy) * k; } };
  }
  function drawBase() {
    view = mapView();
    base = document.createElement('canvas'); base.width = mapc.width; base.height = mapc.height;
    var c = base.getContext('2d');
    c.fillStyle = '#0b090e'; c.fillRect(0, 0, base.width, base.height);
    level.walls.forEach(function (w) {
      c.strokeStyle = w[4] ? rgba(WHITE, 0.55) : rgba(DIM, 0.25); c.lineWidth = w[4] ? 1.2 : 0.8;
      c.beginPath(); c.moveTo(view.x(w[0]), view.y(w[1])); c.lineTo(view.x(w[2]), view.y(w[3])); c.stroke();
    });
  }
  function drawSheet(name, col, d) {
    var cells = run.cells, plane = run.plane, sx = (plane[1] - plane[0]) / cells[0], sy = (plane[3] - plane[2]) / cells[1];
    for (var i = 0; i < cells[0]; i++) for (var j = 0; j < cells[1]; j++) {
      var v = at(name, d, i * cells[1] + j);
      if (v < 8) continue;
      var x0 = view.x(plane[0] + i * sx), x1 = view.x(plane[0] + (i + 1) * sx);
      var y0 = view.y(plane[2] + (j + 1) * sy), y1 = view.y(plane[2] + j * sy);
      mctx.fillStyle = rgba(col, Math.min(0.85, 0.15 + v / 255));
      mctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
  function drawMap(d) {
    mctx.drawImage(base, 0, 0);
    drawSheet('body', RECALL, d);
    drawSheet('hostile', MEMORY, d);
    mctx.strokeStyle = rgba(SIGNAL, 0.9); mctx.lineWidth = 2; mctx.beginPath();
    for (var t = 0; t <= d; t++) {
      var x = view.x(at('pose', t, 0)), y = view.y(at('pose', t, 1));
      if (t === 0) mctx.moveTo(x, y); else mctx.lineTo(x, y);
    }
    mctx.stroke();
    var px = view.x(at('pose', d, 0)), py = view.y(at('pose', d, 1)), a = at('pose', d, 2) * Math.PI / 180;
    mctx.fillStyle = rgba(WHITE, 1); mctx.beginPath();
    mctx.moveTo(px + Math.cos(a) * 11, py - Math.sin(a) * 11);
    mctx.lineTo(px + Math.cos(a + 2.5) * 7, py - Math.sin(a + 2.5) * 7);
    mctx.lineTo(px + Math.cos(a - 2.5) * 7, py - Math.sin(a - 2.5) * 7);
    mctx.closePath(); mctx.fill();
  }

  // ---- the eye: nearness (grey) and enemy evidence (amber) for each of 40 columns
  function drawEye(d) {
    var w = eyec.width, h = eyec.height, cw = w / 40;
    ectx.fillStyle = '#0b090e'; ectx.fillRect(0, 0, w, h);
    for (var c = 0; c < 40; c++) {
      var near = at('near', d, c) / 255, enemy = at('columns', d, c) / 255;
      ectx.fillStyle = rgba(DIM, 0.55); ectx.fillRect(c * cw + 1, h - near * (h - 6), cw - 2, near * (h - 6));
      if (enemy > 0.03) { ectx.fillStyle = rgba(MEMORY, 0.25 + 0.75 * enemy); ectx.fillRect(c * cw + 1, 2, cw - 2, enemy * (h * 0.6)); }
    }
    ectx.strokeStyle = rgba(WHITE, 0.25); ectx.beginPath(); ectx.moveTo(w / 2, 0); ectx.lineTo(w / 2, h); ectx.stroke();
  }

  // ---- the timeline: health, ammunition, kills and fights over the whole game
  var tbase = null;
  function drawTimelineBase() {
    tbase = document.createElement('canvas'); tbase.width = timeline.width; tbase.height = timeline.height;
    var c = tbase.getContext('2d'), w = tbase.width, h = tbase.height;
    c.fillStyle = '#0b090e'; c.fillRect(0, 0, w, h);
    for (var d = 0; d < n; d++) if (at('answers', d, 4) === 1) { c.fillStyle = rgba(MEMORY, 0.10); c.fillRect(d / n * w, 0, Math.ceil(w / n) + 1, h); }
    function line(k, max, col) {
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
      for (var d = 0; d < n; d++) { var x = d / (n - 1) * w, y = h - 4 - Math.min(1, at('vitals', d, k) / max) * (h - 10); if (d === 0) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke();
    }
    line(0, 110, 'rgb(122,208,138)'); line(2, 60, rgba(MEMORY, 0.9));
    for (var t = 1; t < n; t++) if (at('vitals', t, 3) > at('vitals', t - 1, 3)) { c.fillStyle = rgba(WHITE, 0.9); c.fillRect(t / (n - 1) * w - 1, 0, 2, 12); }
  }
  function drawTimeline(d) {
    tctx.drawImage(tbase, 0, 0);
    var x = d / (n - 1) * timeline.width;
    tctx.fillStyle = rgba(WHITE, 0.95); tctx.fillRect(x - 1, 0, 2, timeline.height);
  }

  function showStats(d) {
    var name = run.menu[at('entry', d)], half = at('half', d) && /LEFT|RIGHT/.test(name);
    stats.innerHTML = '<span>decision</span> <b>' + (d + 1) + '</b><span> of ' + n + '</span>' +
      ' <span>health</span> <b>' + at('vitals', d, 0) + '</b>' +
      ' <span>ammunition</span> <b>' + at('vitals', d, 2) + '</b>' +
      ' <span>kills</span> <b>' + at('vitals', d, 3) + '</b>';
    var parts = [['forward', /UP/.test(name)], ['back', /DOWN/.test(name)], ['left', /LEFT/.test(name)],
      ['right', /RIGHT/.test(name)], ['fire', /FIRE/.test(name)], ['use', /USE/.test(name)]];
    answer.innerHTML = parts.map(function (p) { return '<span class="' + (p[1] ? 'on' : '') + '">' + p[0] + '</span>'; }).join('') +
      (half ? '<span class="on">half turn</span>' : '');
    settle.textContent = 'settled in ' + at('sweeps', d) + ' sweeps';
  }

  function decision() {
    var d = Math.floor((video.currentTime * run.fps - run.first_frame) / run.tics);
    return Math.max(0, Math.min(n - 1, d));
  }
  function draw(d) {
    drawBrain(d); drawMap(d); drawEye(d); drawTimeline(d); showStats(d);
    if (last < 0) spots();
    last = d;
  }
  function tick() {
    var d = decision();
    if (d !== last) draw(d);
    requestAnimationFrame(tick);
  }

  timeline.addEventListener('click', function (e) {
    var r = timeline.getBoundingClientRect(), d = Math.round((e.clientX - r.left) / r.width * (n - 1));
    video.currentTime = (run.first_frame + run.tics * d + 0.5) / run.fps;
  });
  document.querySelectorAll('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () {
      video.playbackRate = Number(b.dataset.speed);
      document.querySelectorAll('[data-speed]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
    });
  });
  // the map takes the space left under the brain, square, so the page fits one screen
  function fitMap() {
    var box = mapc.parentElement, top = mapc.getBoundingClientRect().top;
    var size = Math.max(110, Math.min(window.innerHeight - top - 10, box.clientWidth));
    mapc.style.width = size + 'px'; mapc.style.height = size + 'px';
  }
  window.addEventListener('resize', function () { fitMap(); spots(); });

  status.textContent = 'loading the recording';
  status.classList.add('loading');
  Promise.all([fetch('data/run.json').then(function (r) { return r.json(); }), fetch('data/level.json').then(function (r) { return r.json(); })])
    .then(function (got) {
      run = got[0]; level = got[1]; n = run.decisions;
      Object.keys(run.arrays).forEach(function (k) { A[k] = decode(run.arrays[k], run.shapes[k]); });
      fitMap(); drawBase(); drawTimelineBase(); draw(0);
      status.textContent = 'recorded game · seed ' + run.seed + ' · ' + run.outcome;
      status.classList.remove('loading');
      window.__doom = { decisions: n, decision: function () { return last; }, run: run };
      requestAnimationFrame(tick);
    })
    .catch(function (e) { status.textContent = 'the recording did not load: ' + e; });
})();
