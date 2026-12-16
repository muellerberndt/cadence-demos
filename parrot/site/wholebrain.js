// The whole brain, live, twice: as a drawing of every neuron and every synapse, and as a scan.
//
// Everything shown is the running brain's. Each neuron is a point in its zone; each synapse is a curve between its
// two neurons, as bright as its own weight times the activity its sender has at that moment, measured by the strongest
// its zone has lately been (the light running along it
// shows which way it carries, not how fast). Its memories are drawn with it: every record of a moment is a dot in the
// colour of the thing it holds (a gold rim where a pistachio paid it), lit when an answer comes from it and when it is
// paid, and the synapses that keep which acts were paid in its school are the gold curves from the learned code to its turn. The scan glows where synapses are busiest: for every
// neuron the sum of what its synapses bring it, above what they usually bring (what a scanner's signal follows).
//
// 800,000 synapses a frame would take the graphics processor from the parrot's ear and eye, so each frame draws a
// part of them into a picture that fades slowly, as a phosphor does: all of them are drawn several times a second.
const W = 1000, H = 640, SEG = 8, PARTS = 8, FPS = 30;

// Where each zone lies, as in a bird's head seen from the side with the beak to the left: [x, y], half its width and
// height, its tilt, its colour, its name and where the name stands.
const ZONES = {
  'sensory/eyes': { at: [200, 374], r: [62, 54], c: [0.55, 0.78, 1.0], label: 'EYES' },
  'sensory/asked': { at: [300, 494], r: [62, 34], tilt: 0.25, c: [0.62, 0.74, 0.95], label: 'QUESTION' },
  'sensory/ear': { at: [492, 546], r: [68, 38], tilt: 0.1, c: [0.5, 0.86, 0.95], label: 'EAR' },
  'sensory/voice': { at: [640, 568], r: [62, 31], tilt: -0.05, c: [0.62, 0.74, 0.95], label: 'OWN VOICE' },
  'sensory/now': { at: [778, 548], r: [30, 18], c: [0.7, 0.95, 0.6], label: 'CLOCK' },
  'sensory/asks': { at: [716, 488], r: [13, 9], c: [0.7, 0.95, 0.6], label: 'ASKED?' },
  code: { at: [352, 366], r: [86, 60], tilt: -0.2, c: [0.25, 0.85, 1.0], label: 'LEARNED CODE' },
  module_0: { at: [508, 262], r: [98, 58], tilt: -0.1, c: [0.3, 0.62, 1.0], label: 'CORTEX 1' },
  association: { at: [690, 318], r: [100, 66], tilt: 0.12, c: [1.0, 0.72, 0.25], label: 'ASSOCIATION' },
  prefrontal: { at: [262, 212], r: [88, 54], tilt: -0.5, c: [0.72, 0.52, 1.0], label: 'PREFRONTAL' },
  'history/0': { at: [440, 134], r: [92, 34], tilt: -0.12, c: [0.85, 0.5, 0.95], label: 'WORKING MEMORY' },
  history: { at: [440, 134], r: [92, 34], tilt: -0.12, c: [0.85, 0.5, 0.95], label: 'WORKING MEMORY' },
  recall: { at: [652, 168], r: [88, 38], tilt: 0.14, c: [0.35, 0.95, 0.7], label: 'RECALL' },
  next: { at: [862, 286], r: [50, 76], tilt: 0.15, c: [0.55, 0.9, 0.75], label: 'FORECAST' },
  timing: { at: [772, 440], r: [44, 28], c: [0.75, 1.0, 0.45], label: 'TIMING' },
  motor: { at: [880, 466], r: [30, 24], c: [1.0, 0.97, 0.85], label: 'TURN' },
};
const RECORDS = { label: 'MEMORIES', at: [584, 60], c: [0.95, 0.85, 0.5] }; // (along the top of the head, where a bird's hippocampus lies)
// Dopamine: the brain's one number for how much more an answer brought than it expected, shown where a bird's midbrain
// makes it, and spreading from there. No neurons of this brain are drawn here: the size of the burst is the number.
const DOPAMINE = { label: 'DOPAMINE', at: [588, 452], r: [17, 13], c: [1.0, 0.42, 0.16], to: ['motor', 'timing', 'association', 'module_0', 'prefrontal', 'recall', 'code', 'records'] };
// What the brain's eyes and ear hear from, live: the camera's picture on a small retina and the sound's 40 bands along the
// inner ear. They are the page's own sensors, no neurons of the brain: the brain's eyes are given a thing once one is held
// up, and its ear a phrase once it has ended.
const RETINA = { label: 'RETINA', at: [92, 366], r: 38, across: 16, down: 12 }, INNER_EAR = { label: 'INNER EAR', at: [388, 572], r: 25, bands: 40 };
const OUTLINE = [[96, 398], [92, 318], [140, 206], [262, 96], [450, 40], [640, 44], [806, 104], [912, 208], [944, 330], [930, 450], [884, 540], [806, 604], [640, 622], [470, 612], [330, 574], [210, 494], [120, 452]];

const VERTEX_CURVE = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) in uvec2 ends; layout(location=1) in float weight;
uniform sampler2D place, live, hue; uniform float time, gain, still, sway; uniform vec2 pane; uniform float segs; uniform int first;
out vec3 tint;
vec4 at(sampler2D t, uint i) { ivec2 s = textureSize(t, 0); return texelFetch(t, ivec2(int(i) % s.x, int(i) / s.x), 0); }
void main() {
  vec4 a = at(place, ends.x), b = at(place, ends.y); vec2 la = at(live, ends.x).xy;
  float u = float(gl_VertexID) / segs, w = abs(weight);
  vec2 p0 = a.xy + vec2(a.z * sway, 0.0), p1 = b.xy + vec2(b.z * sway, 0.0);
  vec2 c = mix(0.5 * (p0 + p1), vec2(540.0, 330.0), 0.34);
  vec2 p = mix(mix(p0, c, u), mix(c, p1, u), u);
  float h = fract(sin(float(gl_InstanceID + first) * 12.9898) * 43758.5453), run = fract(time * (0.55 + 0.35 * h) + h), d = u - run;
  float signal = w * (abs(la.x) * 0.5 + la.y * 5.0) * (0.35 + 2.4 * exp(-d * d * 70.0));
  vec3 colour = at(hue, ends.x).rgb; if (weight < 0.0) colour = mix(colour, vec3(1.0, 0.32, 0.42), 0.45);
  tint = colour * (gain * signal + still);
  gl_Position = vec4(p.x / pane.x * 2.0 - 1.0, 1.0 - p.y / pane.y * 2.0, 0.0, 1.0);
}`;
const FRAGMENT_TINT = `#version 300 es
precision highp float; in vec3 tint; out vec4 o; void main() { o = vec4(tint, 1.0); }`;

const VERTEX_POINT = `#version 300 es
precision highp float;
layout(location=0) in vec3 at; layout(location=1) in vec4 look; layout(location=2) in float ring;
uniform vec2 pane; uniform float scale, sway; out vec4 c; out float rim;
void main() { gl_Position = vec4((at.x + at.z * sway) / pane.x * 2.0 - 1.0, 1.0 - at.y / pane.y * 2.0, 0.0, 1.0); gl_PointSize = max(1.0, look.a * scale); c = vec4(look.rgb, 1.0); rim = ring; }`;
const FRAGMENT_POINT = `#version 300 es
precision highp float; in vec4 c; in float rim; out vec4 o; uniform float soft;
void main() { float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard;
  if (soft > 0.5) { o = vec4(c.rgb * exp(-3.2 * r * r), 1.0); return; }
  vec3 body = c.rgb * smoothstep(1.0, 0.35, r);
  if (rim > 0.5) body = r > 0.62 ? (rim > 1.5 ? vec3(0.75, 0.2, 0.25) : vec3(1.0, 0.8, 0.3)) * smoothstep(1.0, 0.9, r) : c.rgb * 0.85;
  o = vec4(body, 1.0); }`;

const VERTEX_QUAD = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT_FADE = `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(0.0); }`;
const FRAGMENT_BRAIN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D glow, bones, head; uniform float bonesGain;
void main() { vec3 x = texture(glow, uv).rgb + texture(bones, uv).rgb * bonesGain; vec3 h = texture(head, vec2(uv.x, 1.0 - uv.y)).rgb;
  float l = max(max(x.r, x.g), max(x.b, 1e-5)), k = (1.0 - exp(-1.15 * l)) / l; // (as bright as it can be without losing its colour)
  vec3 c = x * k; float m = max(max(c.r, c.g), c.b); c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 1.35); c += vec3(1.0) * smoothstep(0.86, 1.0, m) * 0.22;
  o = vec4(h + max(c, 0.0), 1.0); }`;
const FRAGMENT_SCAN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D tissue, field; uniform float time;
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float t = texture(tissue, vec2(uv.x, 1.0 - uv.y)).r; float f = texture(field, uv).r;
  float grain = (rand(floor(uv * vec2(420.0, 270.0)) + floor(time * 9.0)) - 0.5) * 0.055 * (0.35 + t);
  vec3 grey = vec3(clamp(t + grain, 0.0, 1.0));
  float v = 1.0 - exp(-1.5 * max(0.0, f - 0.12)); // (a busy zone never burns out to a flat white)
  vec3 hot = vec3(smoothstep(0.0, 0.42, v), smoothstep(0.22, 0.78, v), smoothstep(0.62, 1.0, v));
  o = vec4(mix(grey, hot, smoothstep(0.0, 0.16, v) * 0.88), 1.0); }`;

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class WholeBrain {
  /** ``canvas`` holds both views, one over the other (or side by side when it is wide); ``labels`` is a canvas over it. */
  constructor(canvas, labels) {
    this.canvas = canvas; this.labels = labels; this.ready = false; this.on = true; this.part = 0; this.drawnAt = 0; this.fresh = false;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { this.failed = true; return; }
    gl.getExtension('OES_texture_float_linear'); this.gl = gl;
    const build = (v, f) => {
      const p = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s);
      }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; at[n] = gl.getUniformLocation(p, n); }
      return { p, at };
    };
    this.curve = build(VERTEX_CURVE, FRAGMENT_TINT); this.point = build(VERTEX_POINT, FRAGMENT_POINT);
    this.fade = build(VERTEX_QUAD, FRAGMENT_FADE); this.brain = build(VERTEX_QUAD, FRAGMENT_BRAIN); this.scan = build(VERTEX_QUAD, FRAGMENT_SCAN);
    this.none = gl.createVertexArray();
  }

  /** The brain as its host describes it (``whole``): zones, and for every synapse its two neurons and its weight. */
  setup(info, arrays) {
    if (this.failed) return;
    const gl = this.gl, n = info.neurons; this.info = info; this.n = n; this.synapses = info.synapses;
    this.pre = arrays.whole_pre; this.post = arrays.whole_post; this.weight = arrays.whole_w;
    this.side = Math.ceil(Math.sqrt(n)); const into = new Uint32Array(n); for (const j of this.post) into[j] += 1;
    const place = new Float32Array(4 * this.side * this.side), hue = new Float32Array(4 * this.side * this.side); this.place = place; this.hue = hue; this.zoneOf = new Uint8Array(n);
    this.zones = info.zones.map((z) => ({ ...z, ...(ZONES[z.name] || { at: [540, 330], r: [60, 60], c: [0.6, 0.7, 0.8], label: '' }) }));
    for (const z of this.zones) { z.incoming = 0; for (let i = z.start; i < z.start + z.count; i++) z.incoming += into[i]; }
    this.zones.forEach((z, k) => { // each zone's neurons fill it as seeds fill a sunflower's head
      const [ca, sa] = [Math.cos(z.tilt || 0), Math.sin(z.tilt || 0)];
      for (let i = 0; i < z.count; i++) {
        const r = Math.sqrt((i + 0.5) / z.count), a = i * 2.399963, x = r * Math.cos(a) * z.r[0], y = r * Math.sin(a) * z.r[1], j = z.start + i;
        place[4 * j] = z.at[0] + x * ca - y * sa; place[4 * j + 1] = z.at[1] + x * sa + y * ca; place[4 * j + 2] = (hash(j) * 2 - 1) * Math.sqrt(Math.max(0, 1 - r * r)) + (k % 2 ? 0.4 : -0.4);
        hue.set(z.c, 4 * j); this.zoneOf[j] = k;
      }
    });
    const texture = (data, format, inner, w, h, linear) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, data);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    this.texture = texture;
    this.placeT = texture(place, gl.RGBA, gl.RGBA32F, this.side, this.side); this.hueT = texture(hue, gl.RGBA, gl.RGBA32F, this.side, this.side);
    this.live = new Float32Array(2 * this.side * this.side); this.liveT = texture(this.live, gl.RG, gl.RG32F, this.side, this.side);
    this.most = new Float32Array(this.zones.length).fill(0.12); // (the strongest cell each zone has lately had: what its brightness is measured by)
    this.held = new Float32Array(n); this.sound = new Float32Array(INNER_EAR.bands); this.floor = null; this.sight = null; this.act = new Float32Array(n); this.slow = new Float32Array(n); this.flow = new Float32Array(n); this.usual = new Float32Array(n); this.bold = new Float32Array(n); this.seen = 0;
    const ends = new Uint16Array(2 * this.synapses); for (let i = 0; i < this.synapses; i++) { ends[2 * i] = this.pre[i]; ends[2 * i + 1] = this.post[i]; }
    this.endsB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.endsB); gl.bufferData(gl.ARRAY_BUFFER, ends, gl.STATIC_DRAW);
    this.weightB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.weightB); gl.bufferData(gl.ARRAY_BUFFER, this.weight, gl.STATIC_DRAW);
    this.curves = gl.createVertexArray();
    // the memory of paid acts: a synapse from each cell of the learned code to each act
    const code = this.zones.find((z) => z.name === 'code'), turn = this.zones.find((z) => z.name === 'motor');
    this.paidN = 0;
    if (arrays.whole_paid && code && turn && arrays.whole_paid.length === code.count * turn.count) {
      const m = arrays.whole_paid.length, e = new Uint16Array(2 * m), w = new Int8Array(m); let most = 1e-9; for (const v of arrays.whole_paid) most = Math.max(most, Math.abs(v));
      for (let i = 0; i < m; i++) { e[2 * i] = code.start + Math.floor(i / turn.count); e[2 * i + 1] = turn.start + (i % turn.count); w[i] = Math.round(127 * arrays.whole_paid[i] / most); }
      this.paidE = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.paidE); gl.bufferData(gl.ARRAY_BUFFER, e, gl.STATIC_DRAW);
      this.paidW = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.paidW); gl.bufferData(gl.ARRAY_BUFFER, w, gl.STATIC_DRAW); this.paidN = m;
      const gold = new Float32Array(4 * this.side * this.side); for (let i = 0; i < this.side * this.side; i++) gold.set([1.0, 0.76, 0.22, 1], 4 * i); this.goldT = texture(gold, gl.RGBA, gl.RGBA32F, this.side, this.side);
    }
    this.points = gl.createVertexArray(); this.pointB = gl.createBuffer(); this.spots = gl.createVertexArray(); this.spotB = gl.createBuffer();
    this.records(arrays.whole_records || new Uint8Array(0));
    this.size = null; this.ready = true;
  }

  /** Its records of moments, six bytes each: colour, worth, depth, whether the last answer came from it. */
  records(bytes) {
    const m = Math.floor(bytes.length / 6), old = this.dots?.length || 0, now = performance.now(), rows = Math.max(3, Math.ceil(m / 130)), dots = new Array(m);
    for (let i = 0; i < m; i++) {
      const row = i % rows, along = (Math.floor(i / rows) + 0.5 + 0.5 * (row % 2)) / Math.ceil(m / rows), a = (-152 + 118 * along) * Math.PI / 180;
      const rx = 436 + 9 * (row - rows / 2), ry = 286 + 9 * (row - rows / 2);
      dots[i] = { x: 530 + rx * Math.cos(a), y: 338 + ry * Math.sin(a), z: 0.5 - row / rows, c: [bytes[6 * i] / 255, bytes[6 * i + 1] / 255, bytes[6 * i + 2] / 255], worth: bytes[6 * i + 3], deep: bytes[6 * i + 4] / 255,
        litAt: bytes[6 * i + 5] || (old && this.dots[i] && bytes[6 * i + 3] === 1 && (this.dots[i].worth !== 1 || bytes[6 * i + 4] / 255 > this.dots[i].deep + 0.02)) ? now : this.dots?.[i]?.litAt ?? -1e9, bornAt: old && i >= old ? now : this.dots?.[i]?.bornAt ?? -1e9 };
    }
    this.dots = dots;
  }

  /** A moment of the brain: every neuron's activity, and its records where they changed. */
  moment(act, records = null) {
    if (!this.ready || !act || act.length !== this.n) return;
    const first = !this.seen, { pre, post, weight, flow, usual, bold, slow } = this; this.seen += 1;
    this.zones.forEach((z, k) => { let top = 0; for (let i = z.start; i < z.start + z.count; i++) top = Math.max(top, Math.abs(act[i])); this.most[k] = Math.max(0.12, top, 0.9995 * this.most[k]); });
    for (let i = 0; i < this.n; i++) { slow[i] += first ? act[i] - slow[i] : 0.06 * (act[i] - slow[i]); this.act[i] = act[i]; }
    flow.fill(0);
    for (let k = 0; k < pre.length; k++) { const x = weight[k] * act[pre[k]]; flow[post[k]] += x < 0 ? -x : x; } // (what its synapses bring each neuron)
    for (const z of this.zones) { // (a zone no synapse leads to, a sense or a memory's read, is driven from outside the wiring: its own activity tells its work)
      if (z.incoming) continue;
      for (let i = z.start; i < z.start + z.count; i++) flow[i] = 0;
    }
    let sum = 0; for (let i = 0; i < this.n; i++) sum += flow[i]; const mean = sum / this.n + 1e-6;
    for (let i = 0; i < this.n; i++) {
      if (!this.zones[this.zoneOf[i]].incoming) continue;
      const f = flow[i] / mean; usual[i] += first ? f - usual[i] : 0.02 * (f - usual[i]);
      bold[i] = Math.max(0.8 * bold[i], 0.11 * Math.min(2.5, f) + 2.8 * Math.max(0, f - usual[i]) / (0.25 + usual[i]));
    }
    this.zones.forEach((z, k) => { // (dim while it only holds what it had, bright where it takes up something new)
      if (z.incoming) return; const most = this.most[k];
      for (let i = z.start; i < z.start + z.count; i++) { const a = Math.abs(act[i]) / most; usual[i] += first ? a - usual[i] : 0.05 * (a - usual[i]); bold[i] = Math.max(0.8 * bold[i], (z.name === 'sensory/eyes' ? 1.1 : 0.3) * a + 1.7 * Math.max(0, a - usual[i])); } // (the eyes are at work as long as they look)
    });
    if (records) this.records(records);
    this.fresh = true;
  }

  /** The sound of the last tenth of a second (log-mel frames, ``INNER_EAR.bands`` each) and the camera's picture (``sight``'s pixels). */
  senses(mel, pixels) {
    if (!this.ready) return;
    const n = INNER_EAR.bands;
    if (pixels?.length) {
      let moved = 0; if (this.sight) for (let i = 0; i < pixels.length; i += 4) moved += Math.abs(pixels[i + 1] - this.sight[i + 1]);
      this.sight = Uint8ClampedArray.from(pixels); this.moved = Math.max(Math.min(1, moved / (pixels.length / 4) / 22), 0.7 * (this.moved || 0));
    }
    if (mel?.length >= n) {
      const top = new Float32Array(n).fill(-1e9); for (let i = 0; i < mel.length; i++) if (mel[i] > top[i % n]) top[i % n] = mel[i];
      // (the room as it usually sounds is its silence: each band's quiet level, learned in the first second and followed slowly)
      if (Math.max(...top) > -13.6) this.heardSince ??= performance.now(); // (a microphone not yet open sends nothing at all)
      if (!this.heardSince) return; this.floor ||= top.slice(); let loud = 0; const early = performance.now() - this.heardSince < 700;
      for (let i = 0; i < n; i++) {
        const gap = top[i] - this.floor[i]; this.floor[i] += (early ? 0.5 : gap < 0 ? 0.15 : 0.01) * gap;
        const v = early ? 0 : Math.max(0, Math.min(1, (gap - 1.5) / 5)); this.sound[i] = Math.max(v, this.sound[i] * 0.55); loud += this.sound[i];
      }
      this.loud = loud / n;
    }
  }
  /** Where the sensors stand, as points into ``s`` from ``j`` on: the picture, the bands, and the nerve from each to its zone. */
  sensors(s, j, now) {
    const put = (x, y, r, g, b, size) => { s[8 * j] = x; s[8 * j + 1] = y; s[8 * j + 2] = 0; s[8 * j + 3] = r; s[8 * j + 4] = g; s[8 * j + 5] = b; s[8 * j + 6] = size; s[8 * j + 7] = 0; j += 1; };
    const { at, r, across, down } = RETINA;
    for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
      const u = (x + 0.5) / across * 2 - 1, v = (y + 0.5) / down * 2 - 1; if (u * u + v * v > 1) continue;
      const k = 4 * (y * across + (across - 1 - x)), p = this.sight; put(at[0] + r * u, at[1] + r * v, p ? 0.1 + p[k] / 255 : 0.1, p ? 0.1 + p[k + 1] / 255 : 0.12, p ? 0.1 + p[k + 2] / 255 : 0.14, 7.5);
    }
    for (let i = 0; i < INNER_EAR.bands; i++) { // (the inner ear's coil: low tones at its heart, high ones at its mouth)
      const u = (i + 1) / INNER_EAR.bands, a = 2.3 * 6.2832 * u + 1.2, d = INNER_EAR.r * (0.16 + 0.9 * u), v = this.sound[i]; put(INNER_EAR.at[0] + d * Math.cos(a), INNER_EAR.at[1] + d * Math.sin(a), 0.12 + 0.9 * v, 0.2 + 1.0 * v, 0.28 + 0.9 * v, 5 + 9 * v);
    }
    const nerve = (from, name, level, c) => { const to = this.zones.find((z) => z.name === name); if (!to) return; for (let i = 0; i < 9; i++) { const u = (i / 9 + now / 900) % 1, l = 0.1 + 1.1 * level; put(from[0] + (to.at[0] - from[0]) * u * 0.8, from[1] + (to.at[1] - from[1]) * u * 0.8 + 5 * Math.sin(6 * u + i), c[0] * l, c[1] * l, c[2] * l, 3.5 + 5 * level); } };
    nerve(at, 'sensory/eyes', Math.min(1, 0.25 * !!this.sight + (this.moved || 0)), [0.55, 0.78, 1]); nerve(INNER_EAR.at, 'sensory/ear', Math.min(1, 2.5 * (this.loud || 0)), [0.5, 0.95, 1]);
    return j;
  }

  /** A pistachio, or a "no": what came less what it expected (a pistachio is worth 2). */
  dopamine(value) { if (this.ready && value) this.burst = { at: performance.now(), size: Math.max(-1, Math.min(2, value / 2)) }; }

  /** The burst at ``now``: the nucleus and the wave on its way out, as points written into ``s`` from point ``j`` on. */
  wave(s, j, now, soft) {
    const b = this.burst, age = b ? (now - b.at) / 1000 : 9, [x0, y0] = DOPAMINE.at, put = (x, y, l, r) => { const c = soft ? [l, l, l] : DOPAMINE.c.map((v) => v * l); s.set([x, y, 0, ...c, r, 0], 8 * j); j += 1; };
    const on = b && age < 3.6 ? b.size : 0, glow = on > 0 ? on * Math.exp(-age / 0.9) : 0, calm = on < 0 ? Math.max(0, 1 + 2 * on * Math.exp(-age / 0.8)) : 1;
    if (!soft) for (let i = 0; i < 18; i++) { const r = Math.sqrt((i + 0.5) / 18), a = i * 2.4; put(x0 + r * DOPAMINE.r[0] * Math.cos(a), y0 + r * DOPAMINE.r[1] * Math.sin(a), 0.32 * calm + 1.3 * glow, 7 + 9 * glow); }
    put(x0, y0, soft ? 0.62 * glow : 1.1 * glow, soft ? 120 : 150 * Math.min(1.3, 0.4 + glow) * (glow > 0.02));
    if (on > 0 && !soft) {
      for (const [k, name] of DOPAMINE.to.entries()) {
        const end = name === 'records' ? [560, 62] : this.zones.find((z) => z.name === name)?.at; if (!end) continue;
        const cx = 0.5 * (x0 + end[0]) + (k % 2 ? 26 : -26), cy = 0.5 * (y0 + end[1]) + 18;
        for (let i = 0; i < 16; i++) {
          const u = age * (0.62 + 0.12 * hash(k * 31 + i)) - 0.05 * i; if (u <= 0 || u > 1.25) continue;
          const q = Math.min(1, u), x = (1 - q) * (1 - q) * x0 + 2 * (1 - q) * q * cx + q * q * end[0], y = (1 - q) * (1 - q) * y0 + 2 * (1 - q) * q * cy + q * q * end[1], far = Math.max(0, u - 0.8) / 0.45, d = 42 * far * hash(k * 17 + i * 3), a = 6.28 * hash(k + i * 7);
          put(x + d * Math.cos(a) + 5 * (hash(i + k * 9) - 0.5), y + d * Math.sin(a) + 5 * (hash(i * 5 + k) - 0.5), Math.min(1.2, on) * (1 - 0.8 * far) * 0.55, 20 + 26 * far);
        }
      }
    }
    return j;
  }

  resize() {
    const gl = this.gl, dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(this.canvas.clientWidth * dpr), h = Math.round(this.canvas.clientHeight * dpr);
    if (!w || !h) return false;
    if (this.size && this.size.w === w && this.size.h === h) return true;
    this.canvas.width = w; this.canvas.height = h; this.labels.width = w; this.labels.height = h;
    const wide = w / h > 2.2, pw = wide ? Math.floor(w / 2) : w, ph = wide ? h : Math.floor(h / 2);
    this.size = { w, h, dpr, wide, pw, ph, brain: wide ? [0, 0] : [0, h - ph], scan: wide ? [w - pw, 0] : [0, 0] };
    const target = (tw, th) => {
      const t = this.texture(null, gl.RGBA, gl.RGBA16F, tw, th, true); // (a half-float picture, smooth between its points)
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f, w: tw, h: th };
    };
    for (const x of [this.glow, this.bones, this.field]) if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }
    this.glow = target(pw, ph); this.bones = target(pw, ph); this.field = target(250, 160); this.bonesPart = 0;
    const draw2d = (paint) => { // (the head's outline, the scan's tissue: drawn once, as pictures)
      const c = document.createElement('canvas'); c.width = W; c.height = H; paint(c.getContext('2d')); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    this.headT ||= draw2d((g) => this.paintHead(g)); this.tissueT ||= draw2d((g) => this.paintTissue(g));
    return true;
  }

  path(g, grow = 0) {
    const p = OUTLINE.map(([x, y]) => { const dx = x - 530, dy = y - 340, d = Math.hypot(dx, dy); return [x + grow * dx / d, y + grow * dy / d]; }), n = p.length;
    g.beginPath(); g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
    for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + q[0]) / 2, (p[i][1] + q[1]) / 2); } g.closePath();
  }

  paintHead(g) {
    g.fillStyle = '#04070a'; g.fillRect(0, 0, W, H); this.path(g); const f = g.createRadialGradient(520, 300, 40, 520, 320, 520);
    f.addColorStop(0, '#0b141c'); f.addColorStop(1, '#060a0e'); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(120,170,200,0.28)'; g.lineWidth = 2; g.stroke();
  }

  paintTissue(g) { // a slice of grey: skull, the dark fluid round the brain, grey matter at its rim and in its nuclei, white matter between
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.save(); g.filter = 'blur(5px)';
    this.path(g, 25); g.fillStyle = '#5c5c5c'; g.fill(); this.path(g, 13); g.fillStyle = '#070707'; g.fill(); this.path(g, 2); g.fillStyle = '#7b7b7b'; g.fill(); this.path(g, -26); g.fillStyle = '#5b5b5b'; g.fill(); g.restore();
    g.save(); this.path(g, 0); g.clip(); g.filter = 'blur(7px)';
    for (const z of this.zones) { g.save(); g.translate(...z.at); g.rotate(z.tilt || 0); g.beginPath(); g.ellipse(0, 0, z.r[0] * 1.12, z.r[1] * 1.14, 0, 0, 7); g.fillStyle = '#868686'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#454545'; g.stroke(); g.restore(); }
    g.strokeStyle = '#141414'; g.lineWidth = 11; g.beginPath(); g.moveTo(420, 196); g.quadraticCurveTo(556, 176, 604, 232); g.stroke(); // (the ventricle)
    g.strokeStyle = '#9b9b9b'; g.lineWidth = 5; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(230 + 12 * i, 440 - 14 * i); g.quadraticCurveTo(480, 400 - 10 * i, 800 - 8 * i, 396 - 6 * i); g.globalAlpha = 0.2; g.stroke(); } g.globalAlpha = 1; g.restore();
    const d = g.getImageData(0, 0, W, H), smooth = (x, y, s) => { const a = x / s, b = y / s, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, q = (m, n) => hash(m * 57 + n * 131); const f = (t) => t * t * (3 - 2 * t); return (q(i, j) * (1 - f(u)) + q(i + 1, j) * f(u)) * (1 - f(v)) + (q(i, j + 1) * (1 - f(u)) + q(i + 1, j + 1) * f(u)) * f(v); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = 4 * (y * W + x), v = d.data[k]; if (v < 12) continue; const t = 0.5 * smooth(x, y, 34) + 0.3 * smooth(x + 900, y, 13) + 0.2 * smooth(x, y + 700, 6); d.data[k] = d.data[k + 1] = d.data[k + 2] = Math.max(0, Math.min(255, v * (0.74 + 0.52 * t))); }
    g.putImageData(d, 0, 0);
  }

  bindCurves(ends, weight, first) {
    const gl = this.gl; gl.bindVertexArray(this.curves);
    gl.bindBuffer(gl.ARRAY_BUFFER, ends); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_SHORT, 4, 4 * first); gl.vertexAttribDivisor(0, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, weight); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.BYTE, true, 1, first); gl.vertexAttribDivisor(1, 1);
  }
  sampler(program, name, unit, texture) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(program.at[name], unit); }

  drawCurves(hue, gain, still, time, sway, first, count) {
    const gl = this.gl, c = this.curve; gl.useProgram(c.p);
    this.sampler(c, 'place', 0, this.placeT); this.sampler(c, 'live', 1, this.liveT); this.sampler(c, 'hue', 2, hue);
    gl.uniform1f(c.at.time, time); gl.uniform1f(c.at.gain, gain); gl.uniform1f(c.at.still, still); gl.uniform1f(c.at.sway, sway); gl.uniform2f(c.at.pane, W, H); gl.uniform1f(c.at.segs, SEG); if (c.at.first) gl.uniform1i(c.at.first, first);
    gl.drawArraysInstanced(gl.LINE_STRIP, 0, SEG + 1, count);
  }

  drawPoints(vao, buffer, data, count, scale, soft, sway) {
    const gl = this.gl, p = this.point; gl.useProgram(p.p); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, 8 * count), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.uniform2f(p.at.pane, W, H); gl.uniform1f(p.at.scale, scale); gl.uniform1f(p.at.soft, soft ? 1 : 0); gl.uniform1f(p.at.sway, sway); gl.drawArrays(gl.POINTS, 0, count);
  }

  quad(program, textures) { const gl = this.gl; gl.useProgram(program.p); let k = 0; for (const [name, t] of Object.entries(textures)) this.sampler(program, name, k++, t); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  /** A frame: called at the display's rate, drawn at ``FPS``. */
  frame(now = performance.now()) {
    if (this.failed || !this.ready || !this.on || now - this.drawnAt < 1000 / FPS - 2 || !this.resize()) return;
    this.drawnAt = now; const gl = this.gl, { pw, ph, dpr, brain, scan } = this.size, time = now / 1000, fine = pw / 778, sway = 9 * Math.sin(time * 0.35), part = Math.ceil(this.synapses / PARTS), unit = pw / W;
    { // (an afterglow: a sense at work for one moment is seen for a second)
      const lapse = Math.min(0.2, (now - (this.heldAt || now)) / 1000); this.heldAt = now;
      this.zones.forEach((z, k) => { const keep = Math.exp(-lapse / (z.name.startsWith('sensory') ? 1.3 : 0.3)), most = this.most[k], faint = z.name.startsWith('sensory') ? 0.55 : 1; for (let i = z.start; i < z.start + z.count; i++) this.held[i] = Math.max(0.85 * (Math.abs(this.act[i]) / most) ** faint * (most > 0.12 ? 1 : 0.3), keep * this.held[i]); }); // (a sense's faint cells are shown too: a sound is spread over two hundred)
      for (let i = 0; i < this.n; i++) { this.live[2 * i] = this.held[i]; this.live[2 * i + 1] = Math.abs(this.act[i] - this.slow[i]); }
      gl.bindTexture(gl.TEXTURE_2D, this.liveT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.side, this.side, gl.RG, gl.FLOAT, this.live);
    }
    gl.enable(gl.BLEND); gl.lineWidth(1);
    if (this.bonesPart < PARTS) { // every synapse there is, faint, once: the wiring under the signals
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bones.f); gl.viewport(0, 0, pw, ph); gl.blendFunc(gl.ONE, gl.ONE); const first = this.bonesPart * part, count = Math.min(part, this.synapses - first);
      this.bindCurves(this.endsB, this.weightB, first); this.drawCurves(this.hueT, 0, 0.00055 * fine, 0, 0, first, count); this.bonesPart += 1;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glow.f); gl.viewport(0, 0, pw, ph);
    gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.blendColor(0, 0, 0, 0.84); this.quad(this.fade, {}); // (the phosphor fades)
    gl.blendFunc(gl.ONE, gl.ONE);
    const first = this.part * part, count = Math.min(part, this.synapses - first); this.part = (this.part + 1) % PARTS;
    this.bindCurves(this.endsB, this.weightB, first); this.drawCurves(this.hueT, 0.0095 * fine, 0, time, sway, first, count);
    if (this.paidN) { this.bindCurves(this.paidE, this.paidW, 0); this.drawCurves(this.goldT, 0.03 * fine, 0.0012 * fine, time, sway, 0, this.paidN); }
    if (!this.scratch || this.scratch.length < 8 * (this.n + this.dots.length + 600)) this.scratch = new Float32Array(8 * (this.n + this.dots.length + 600));
    this.drawPoints(this.spots, this.spotB, this.scratch, this.wave(this.scratch, 0, now, false), unit, true, 0); // (into the phosphor: it leaves a trail)
    // the drawing: the head, the wiring, the signals, then the neurons and the records of moments
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.viewport(...brain, pw, ph); gl.useProgram(this.brain.p); gl.uniform1f(this.brain.at.bonesGain, 1.0); this.quad(this.brain, { glow: this.glow.t, bones: this.bones.t, head: this.headT });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const m = this.dots.length, s = this.scratch;
    for (let i = 0; i < this.n; i++) {
      const a = Math.min(1, 1.35 * this.held[i] + 6 * this.live[2 * i + 1]), big = this.zones[this.zoneOf[i]].count <= 8 ? 4.6 : 1; const k = 8 * i, q = 4 * i, l = 0.16 + 0.95 * a;
      s[k] = this.place[q]; s[k + 1] = this.place[q + 1]; s[k + 2] = this.place[q + 2]; s[k + 3] = this.hue[q] * l; s[k + 4] = this.hue[q + 1] * l; s[k + 5] = this.hue[q + 2] * l; s[k + 6] = (3.4 + 5.5 * a) * big; s[k + 7] = 0;
    }
    this.drawPoints(this.points, this.pointB, s, this.n, unit, false, sway);
    for (let i = 0; i < m; i++) {
      const d = this.dots[i], k = 8 * i, lit = Math.exp(-(now - d.litAt) / 900), born = Math.exp(-(now - d.bornAt) / 700), l = 0.35 + 0.4 * d.deep + 1.6 * lit + born;
      s[k] = d.x; s[k + 1] = d.y; s[k + 2] = d.z; s[k + 3] = Math.max(0.09, d.c[0]) * l; s[k + 4] = Math.max(0.09, d.c[1]) * l; s[k + 5] = Math.max(0.09, d.c[2]) * l; s[k + 6] = 8 + 4 * d.deep + 16 * lit + 12 * born; s[k + 7] = d.worth;
    }
    if (m) this.drawPoints(this.spots, this.spotB, s, m, unit, false, sway);
    this.drawPoints(this.spots, this.spotB, s, this.sensors(s, 0, now), unit, false, 0);
    // the scan: what synapses bring each neuron, spread as a scanner's signal is and slow as blood is, over the slice
    if (this.fresh) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.field.f); gl.viewport(0, 0, this.field.w, this.field.h); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.blendColor(0, 0, 0, 0.82); this.quad(this.fade, {}); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = 0; i < this.n; i++) { const k = 8 * i, q = 4 * i, few = this.zones[this.zoneOf[i]].count, v = 0.18 * Math.min(3, this.bold[i]) * Math.min(6, 60 / Math.sqrt(few) / 6); s[k] = this.place[q]; s[k + 1] = this.place[q + 1]; s[k + 2] = 0; s[k + 3] = s[k + 4] = s[k + 5] = v * 0.18; s[k + 6] = 68; s[k + 7] = 0; }
      let j = this.n; // (a record an answer comes from glows too)
      for (const d of this.dots) { const lit = Math.exp(-(now - d.litAt) / 1500); if (lit < 0.05) continue; s.set([d.x, d.y, 0, 0.1 * lit, 0.1 * lit, 0.1 * lit, 80, 0], 8 * j); j++; }
      j = this.wave(s, j, now, true);
      for (const [p, v] of [[RETINA, this.moved || 0], [INNER_EAR, Math.min(1, 3 * (this.loud || 0))]]) if (v > 0.04) { s.set([p.at[0], p.at[1], 0, 0.24 * v, 0.24 * v, 0.24 * v, 92, 0], 8 * j); j += 1; }
      this.drawPoints(this.points, this.pointB, s, j, this.field.w / W, true, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.viewport(...scan, pw, ph); gl.useProgram(this.scan.p); gl.uniform1f(this.scan.at.time, time); this.quad(this.scan, { tissue: this.tissueT, field: this.field.t });
    if (this.fresh || !this.named) { this.name(dpr); this.named = true; }
    this.fresh = false;
  }

  /** The zones' names over both views: brighter where the zone is at work. */
  name() {
    const g = this.labels.getContext('2d'), { w, h, pw, ph, wide } = this.size, k = pw / W, size = Math.max(15, Math.min(24, 9.2 * this.size.dpr / k)); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const [x0, y0, scan] of [[0, 0, false], [wide ? w - pw : 0, wide ? 0 : h - ph, true]]) {
      g.setTransform(k, 0, 0, k, x0, y0); g.font = `600 ${size}px "IBM Plex Sans", "Helvetica Neue", Arial, sans-serif`;
      for (const z of [...this.zones, { ...RECORDS, name: 'records', start: 0, count: 0, r: [0, 0] }, { ...DOPAMINE, name: 'dopamine', start: 0, count: 0 },
        { ...RETINA, name: 'retina', r: [RETINA.r, RETINA.r], start: 0, count: 0 }, { ...INNER_EAR, name: 'inner ear', r: [INNER_EAR.r, INNER_EAR.r], start: 0, count: 0 }]) {
        if (!z.label) continue; let a = 0; for (let i = z.start; i < z.start + z.count; i += 3) a += 1.5 * this.held[i] + 8 * Math.abs(this.act[i] - this.slow[i]); a = z.count ? Math.min(1, 3 * 3 * a / z.count) : z.name === 'dopamine' && this.burst ? Math.exp(-(performance.now() - this.burst.at) / 900) : z.name === 'inner ear' ? Math.min(1, 3 * (this.loud || 0)) : z.name === 'retina' ? Math.min(1, 0.3 + (this.moved || 0)) : 0.3;
        z.shown = (z.shown ?? a) * 0.8 + 0.2 * a; const small = Math.min(z.r[0], 60) < 46, y = small ? z.at[1] + z.r[1] + 0.75 * size : z.at[1];
        g.globalAlpha = (scan ? 0.5 : 0.66) + 0.34 * z.shown; g.strokeStyle = scan ? 'rgba(0,0,0,0.8)' : 'rgba(3,6,9,0.85)'; g.lineWidth = 0.3 * size; g.strokeText(z.label, z.at[0], y); g.fillStyle = scan ? '#f2f2f2' : '#eaf4fb'; g.fillText(z.label, z.at[0], y);
      }
      g.globalAlpha = 1;
    }
  }
}
