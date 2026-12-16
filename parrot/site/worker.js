// The parrot's brain runs here, off the page's thread, in Python through Pyodide (INTERFACES P6).
// The pack's manifest names the host's sources, any brain files (`host_files`: a brain's own, loaded
// only for it) and any wheel; each is checked
// against its SHA-256 before anything runs. Messages: {rid, command, payload} in; {rid, result,
// arrays} or {rid, error} out; {status} while loading. A step carries `meta` (JSON) and named typed
// arrays (the eyes' images, proprioception, the moment's sound); a reply's `arrays` holds the typed
// arrays it names in `buffers`.
let python = null;
let manifest = null;
let chain = Promise.resolve();
const status = (message) => self.postMessage({ status: message });

async function checked(url, expected) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (expected) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const actual = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join('');
    if (actual !== expected) throw new Error(`Integrity check failed for ${url.pathname}.`);
  }
  return bytes;
}

async function present(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok && !/text\/html/.test(r.headers.get('content-type') || ''); } catch { return false; }
}

async function initialize(payload) {
  const began = performance.now();
  const base = new URL(payload?.pack || 'pack/', self.location.href);
  status('Opening the brain pack');
  const response = await fetch(new URL('manifest.json', base));
  if (!response.ok) throw new Error('The brain pack is missing.');
  manifest = await response.json();
  if (manifest.schema !== 'cadence-parrot-pack/1') throw new Error('This is not a parrot brain pack.');
  // (a site may keep a large file elsewhere: manifest.urls names its address; its SHA-256 is checked all the same)
  const at = (name) => new URL(manifest.urls?.[name] || name, base);
  // Pyodide from the site's vendor folder where it is there (tools/vendor_runtimes.py), else from jsDelivr
  const vendored = new URL(`vendor/pyodide/v${manifest.pyodide}/full/`, self.location.href).href;
  const cdn = (await present(vendored + 'pyodide.mjs')) ? vendored : `https://cdn.jsdelivr.net/pyodide/v${manifest.pyodide}/full/`;
  status('Starting Python in your browser');
  const { loadPyodide } = await import(cdn + 'pyodide.mjs');
  python = await loadPyodide({ indexURL: cdn });
  status('Loading NumPy');
  await python.loadPackage(manifest.packages || ['numpy']);
  if (manifest.wheel) {
    status(`Loading Cadence ${manifest.cadence || ''}`.trim());
    python.unpackArchive(await checked(at(manifest.wheel), manifest.wheel_sha256), 'wheel');
  }
  // the release's compiled kernels (cadence._wasm): named before cadence is imported, the brain settles in WebAssembly
  for (const [name, sha] of Object.entries(manifest.kernel || {})) {
    python.FS.writeFile(`/home/pyodide/${name}`, await checked(at(name), sha));
    python.runPython(`import os; os.environ['CADENCE_WASM'] = '/home/pyodide/${name}'`);
  }
  const pkg = manifest.package || 'parrotbrain';
  python.FS.mkdirTree(`/home/pyodide/${pkg}`);
  for (const name of manifest.sources) { // (a subpackage's file: its folder first)
    if (name.includes('/')) python.FS.mkdirTree(`/home/pyodide/${pkg}/${name.slice(0, name.lastIndexOf('/'))}`);
    python.FS.writeFile(`/home/pyodide/${pkg}/${name}`, await checked(at(`py/${pkg}/${name}`), manifest.sources_sha256[name]));
  }
  python.FS.mkdirTree('/home/pyodide/brain');
  for (const [name, sha] of Object.entries(manifest.files || {})) {
    status(`Loading ${name}`);
    python.FS.writeFile(`/home/pyodide/brain/${name}`, await checked(at(name), sha));
  }
  const hosts = manifest.hosts || { placeholder: `${pkg}.host` };
  const chosen = hosts[payload?.brain] ? payload.brain : (hosts.composed ? 'composed' : 'placeholder');
  // a brain's own files (the trained brain's weights, records and spec), loaded only for that brain
  const own = manifest.host_files?.[chosen] || {};
  if (Object.keys(own).length) python.FS.mkdirTree(`/home/pyodide/${chosen}`);
  for (const [name, sha] of Object.entries(own)) {
    status(`Loading ${name.split('/').pop()}`);
    python.FS.writeFile(`/home/pyodide/${chosen}/${name.split('/').pop()}`, await checked(at(name), sha));
  }
  status('Waking the brain');
  python.globals.set('_parrot_config', JSON.stringify({ ...(manifest.config || {}), ...(payload?.config || {}), files: '/home/pyodide/brain', host_files: `/home/pyodide/${chosen}` }));
  python.globals.set('_parrot_module', hosts[chosen]);
  python.runPython(`
import sys, json, warnings
import numpy as np
warnings.simplefilter('ignore')
if '/home/pyodide' not in sys.path:
    sys.path.insert(0, '/home/pyodide')
import importlib
Host = importlib.import_module(_parrot_module).Host
_parrot_host = Host(json.loads(_parrot_config))
def _parrot_handle(text):
    return json.dumps(_parrot_host.handle(json.loads(text)), allow_nan=False)
_DTYPES = {'left': np.uint8, 'right': np.uint8}
def _parrot_step(text, names, arrays):
    meta = json.loads(text)
    got = {str(n): np.frombuffer(a.to_bytes(), dtype=_DTYPES.get(str(n), np.float32)) for n, a in zip(names, arrays)}
    out = _parrot_host.step(meta, got)
    return json.dumps(out, allow_nan=False)
def _parrot_buffer(name):
    return _parrot_host.buffers[name]
`);
  const out = call({ command: 'describe' });
  out.reply.kernel = !!python.runPython(`import sys; m = sys.modules.get('cadence._wasm'); bool(m and m.available())`);
  out.reply.startup_ms = Math.round(performance.now() - began);
  out.reply.manifest = { schema: manifest.schema, packed: manifest.packed, cadence: manifest.cadence || null, brain: manifest.brain || null, school: manifest.school || null };
  out.reply.brain_kind = chosen;
  return out;
}

function arraysOf(reply) {
  const arrays = {};
  if (!reply.buffers?.length) return arrays;
  const fetchBuffer = python.globals.get('_parrot_buffer');
  try {
    for (const name of reply.buffers) {
      const proxy = fetchBuffer(name);
      const view = proxy.getBuffer();
      try { arrays[name] = view.data.slice(); } finally { view.release(); proxy.destroy(); }
    }
  } finally { fetchBuffer.destroy(); }
  return arrays;
}

function call(message) {
  if (!python) throw new Error('The brain is loading.');
  const handle = python.globals.get('_parrot_handle');
  const began = performance.now();
  try {
    const reply = JSON.parse(handle(JSON.stringify(message)));
    reply.worker_ms = Math.round((performance.now() - began) * 100) / 100;
    return { reply, arrays: arraysOf(reply) };
  } finally { handle.destroy(); }
}

function step(payload) {
  if (!python) throw new Error('The brain is loading.');
  const fn = python.globals.get('_parrot_step');
  const began = performance.now();
  try {
    const names = Object.keys(payload.arrays || {});
    const reply = JSON.parse(fn(JSON.stringify(payload.meta || {}), names, names.map((n) => payload.arrays[n])));
    reply.worker_ms = Math.round((performance.now() - began) * 100) / 100;
    return { reply, arrays: arraysOf(reply) };
  } finally { fn.destroy(); }
}

self.onmessage = ({ data }) => {
  chain = chain.then(async () => {
    const { rid, command, payload } = data;
    try {
      const outcome = command === 'init' ? await initialize(payload) : command === 'step' ? step(payload) : call({ command, ...(payload || {}) });
      const transfer = Object.values(outcome.arrays).map((a) => a.buffer);
      self.postMessage({ rid, result: outcome.reply, arrays: outcome.arrays }, transfer);
    } catch (error) {
      if (command === 'init') python = null;
      self.postMessage({ rid, error: error?.message || String(error) });
    }
  });
};
