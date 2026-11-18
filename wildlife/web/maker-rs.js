// The tab engine's Python, in one Pyodide worker beside the moment loop (engine-rs.js): it makes
// a world and its founders' minds, makes each newborn's mind, opens and writes population files,
// carries out a hand's edit and reads one mind for the panel (wild/tab.py). It runs no moment:
// the world's and the minds' moments run in WebAssembly (world-rs.js, herd-rs.js). Its files are
// checked against the SHA-256 in the pack's manifest before anything runs.
let python = null;
const status = (message) => self.postMessage({ status: message });

async function checked(url, expected) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!expected) throw new Error(`No checksum for ${url.pathname} in the manifest.`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error(`Integrity check failed for ${url.pathname}.`);
  return bytes;
}

async function initialize(pack) {
  const began = performance.now();
  const base = new URL(pack);
  const response = await fetch(new URL('manifest.json', base), { cache: 'no-store' });
  if (!response.ok) throw new Error('The runtime pack is missing. Run tools/pack.py first.');
  const manifest = await response.json();
  if (!manifest.tab) throw new Error('This pack holds no WebAssembly engine (kernel/tab, tools/pack.py).');
  const cdn = `https://cdn.jsdelivr.net/pyodide/v${manifest.pyodide}/full/`;
  status('Starting Python for births and files…');
  const { loadPyodide } = await import(cdn + 'pyodide.mjs');
  python = await loadPyodide({ indexURL: cdn });
  await python.loadPackage('numpy');
  python.unpackArchive(await checked(new URL(manifest.tab.wheel, base), manifest.tab.wheel_sha256), 'wheel');
  python.FS.mkdirTree('/home/pyodide/wild');
  for (const name of manifest.sources) {
    const bytes = await checked(new URL(`py/wild/${name}`, base), manifest.sources_sha256[name]);
    if (name.includes('/')) python.FS.mkdirTree(`/home/pyodide/wild/${name.slice(0, name.lastIndexOf('/'))}`);
    python.FS.writeFile(`/home/pyodide/wild/${name}`, bytes);
  }
  python.FS.mkdirTree('/home/pyodide/instincts');
  for (const one of manifest.instincts || []) {
    python.FS.writeFile(`/home/pyodide/instincts/${one.file}`, await checked(new URL(`instincts/${one.file}`, base), one.sha256));
  }
  python.runPython(`
import sys, json
if '/home/pyodide' not in sys.path:
    sys.path.insert(0, '/home/pyodide')
import numpy as np
import wild.page as _p
_p.fit_32_bit_numpy()
import wild.tab as _t
_maker = _t.Maker()

def _bytes(x):
    if x is None or type(x).__name__ == "JsNull":
        return None
    return x.to_bytes() if hasattr(x, "to_bytes") else bytes(x)

def _open(text, checkpoint):
    p = json.loads(text)
    if checkpoint is not None:
        p["checkpoint"] = _bytes(checkpoint)
    instincts = []
    for name in p.get("instinct_files") or []:
        with open(f"/home/pyodide/instincts/{name}", "rb") as f:
            instincts.append(f.read())
    o = _maker.open(p, instincts)
    uids = sorted(o["minds"])
    head = {"meta": o["meta"], "page": o["page"], "counts": o["counts"], "uids": uids, "seed": o["seed"],
            "lines": o["lines"] is not None, "record": json.dumps(_maker.record)}
    return json.dumps(_p.plain(head)), [o["world"]] + [o["minds"][u] for u in uids] + ([o["lines"]] if o["lines"] else [])

def _born(text, blobs):
    items = json.loads(text)
    blobs = [_bytes(b) for b in blobs]
    out, data = [], []
    for item in items:
        parents = {int(p): blobs[k] for p, k in item["parents"]}
        made = _maker.born(item["r"], parents, item.get("infos"))
        out.append({"uid": item["r"]["uid"], "error": made["error"], "made": made["state"] is not None})
        data.append(made["state"] or b"")
    return json.dumps(out), data

def _line_sha(name):
    import hashlib
    from cadence.core import pack
    with open(f"/home/pyodide/instincts/{name}", "rb") as f:
        return hashlib.sha256(pack(_t.line_state(f.read()))).hexdigest()

def _attach(record, files, parts):
    names = json.loads(files)
    instincts = None if names is None else []
    for name in names or []:
        with open(f"/home/pyodide/instincts/{name}", "rb") as f:
            instincts.append(f.read())
    _maker.attach(record, instincts, json.loads(parts))

def _make_state(text):
    from cadence.core import pack
    from wild import core as WC
    from wild.world import Rules, World
    p = json.loads(text)
    given = {k: tuple(v) if isinstance(v, list) else v for k, v in p["rules"].items()}
    world = World(Rules(**given), seed=int(p["seed"]))
    state = world.state()
    return bytes(np.asarray(state["record"], dtype=np.uint8)).decode(), [pack(WC.world_named(state))]

def _drop(text):
    _maker.drop(json.loads(text))

def _read(uid, state, info):
    return json.dumps(_p.plain(_maker.read(int(uid), _bytes(state), json.loads(info))))

def _export(world, uids, blobs, note, infos):
    minds = {int(u): _bytes(b) for u, b in zip(json.loads(uids), blobs)}
    return [_maker.export(_bytes(world), minds, json.loads(note), json.loads(infos))]

def _edit(world, change):
    o = _maker.edit(_bytes(world), json.loads(change))
    calls = _p.with_sound([e for e in o["events"] if e.get("what") == "call" and e.get("uid") == -1][-1:])
    head = {"edit": o["edit"], "edits": o["edits"], "events": o["events"], "sound": calls[0] if calls else None,
            "all_edits": o["all_edits"]}
    return json.dumps(_p.plain(head)), [o["world"]]
`);
  return { ready: true, startup_ms: Math.round(performance.now() - began), cadence: manifest.tab.cadence };
}

// bytes of Python (a proxy of a bytes object) as an ArrayBuffer of their own, the proxy let go
function bytesOf(proxy) {
  const view = proxy.getBuffer('u8');
  try { return view.data.slice().buffer; } finally { view.release(); proxy.destroy(); }
}

// a list of Python bytes as ArrayBuffers
function blobsOf(proxy) {
  const out = [];
  for (let i = 0; i < proxy.length; i++) out.push(bytesOf(proxy.get(i)));
  proxy.destroy();
  return out;
}

// a Python call: text as it is; a pair (JSON text, a list of bytes) as [text, ArrayBuffers]; a
// list of bytes as ArrayBuffers; the proxies let go
function call(name, ...args) {
  const fn = python.globals.get(name);
  try {
    const got = fn(...args);
    if (got === undefined || got === null || typeof got === 'string') return got;
    if (got.type === 'tuple') {
      const text = got.get(0);
      const blobs = blobsOf(got.get(1));
      got.destroy();
      return [text, blobs];
    }
    return blobsOf(got);
  } finally { fn.destroy(); }
}


function handle(m) {
  if (m.op === 'open') {
    const [text, blobs] = call('_open', JSON.stringify(m.payload), m.checkpoint ? new Uint8Array(m.checkpoint) : undefined);
    return { head: JSON.parse(text), blobs };
  }
  if (m.op === 'born') {
    const [text, data] = call('_born', JSON.stringify(m.items), m.blobs.map((b) => new Uint8Array(b)));
    return { made: JSON.parse(text), blobs: data };
  }
  if (m.op === 'drop') { call('_drop', JSON.stringify(m.uids)); return {}; }
  if (m.op === 'attach') { call('_attach', m.record, JSON.stringify(m.files ?? null), JSON.stringify(m.parts || null)); return {}; }
  if (m.op === 'makeState') {
    const [record, [state]] = call('_make_state', JSON.stringify(m.payload));
    return { record, state };
  }
  if (m.op === 'lineSha') return { sha256: call('_line_sha', m.file) };
  if (m.op === 'read') {
    const text = call('_read', m.uid, new Uint8Array(m.state), JSON.stringify(m.info || null));
    return { read: JSON.parse(text) };
  }
  if (m.op === 'export') {
    const [file] = call('_export', new Uint8Array(m.world), JSON.stringify(m.uids), m.blobs.map((b) => new Uint8Array(b)),
      JSON.stringify(m.note || {}), JSON.stringify(m.infos || []));
    return { file };
  }
  if (m.op === 'edit') {
    const [text, [after]] = call('_edit', new Uint8Array(m.world), JSON.stringify(m.change));
    return { ...JSON.parse(text), world: after };
  }
  throw new Error(`no such operation ${m.op}`);
}

// the world worker's port: one call at a time, in order
function listen(port) {
  port.onmessage = ({ data: m }) => {
    try {
      const result = handle(m);
      const transfer = [];
      for (const v of [result.blobs, result.world, result.file]) {
        if (Array.isArray(v)) transfer.push(...v); else if (v) transfer.push(v);
      }
      port.postMessage({ id: m.id, result }, transfer);
    } catch (error) {
      port.postMessage({ id: m.id, error: error.message || String(error) });
    }
  };
}

self.onmessage = async ({ data }) => {
  if (data.op !== 'init') return;
  try {
    const ready = await initialize(data.pack);
    listen(data.port);
    self.postMessage({ ready });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
