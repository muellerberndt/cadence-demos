// The car's brain runs here, off the page's thread, in Python through Pyodide: cadence-net with its
// compiled kernel, the drive (world.py, drive.py) and the watched map of the street. Every file is
// checked against the pack manifest's SHA-256 before anything runs.
//
// Messages in: {command: 'load', pack}, {command: 'start', scene, gen}, {command: 'step', gen}.
// Out: {status} while loading, {loaded, startup_ms}, {started, gen, ...}, {gen, record, brain, ms}
// for a moment, {gen, done, contact} at the end of a drive, {error}.
let host = null;

const status = (message) => self.postMessage({ status: message });

async function checked(url, expected) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error(`Integrity check failed for ${url.pathname}.`);
  return bytes;
}

async function load(pack) {
  const began = performance.now();
  const base = new URL(pack || 'pack/', self.location.href);
  const manifest = await (await fetch(new URL('manifest.json', base))).json();
  if (manifest.schema !== 'cadence-crossing-pack/1') throw new Error('This is not the brain pack of Behind the Van.');
  const cdn = `https://cdn.jsdelivr.net/pyodide/v${manifest.pyodide}/full/`;
  status('Starting Python in your browser');
  const { loadPyodide } = await import(cdn + 'pyodide.mjs');
  const python = await loadPyodide({ indexURL: cdn });
  status('Loading NumPy');
  await python.loadPackage('numpy');
  status(`Loading Cadence ${manifest.cadence}`);
  python.unpackArchive(await checked(new URL(manifest.wheel, base), manifest.wheel_sha256), 'wheel');
  python.FS.writeFile('/home/pyodide/cadence_kernel.wasm', await checked(new URL(manifest.kernel, base), manifest.kernel_sha256));
  python.FS.mkdirTree('/home/pyodide/crossing');
  for (const [name, sum] of Object.entries(manifest.sources)) {
    python.FS.writeFile(`/home/pyodide/crossing/${name}`, await checked(new URL(`py/${name}`, base), sum));
  }
  status('Loading the watched map');
  python.FS.writeFile('/home/pyodide/crossing/street-map.npz', await checked(new URL(manifest.map.file, base), manifest.map.sha256));
  status('Waking the brain');
  python.runPython(`
import os, sys
os.environ['CADENCE_WASM'] = '/home/pyodide/cadence_kernel.wasm'
sys.path.insert(0, '/home/pyodide/crossing')
from host import Host
_host = Host('/home/pyodide/crossing/street-map.npz')
`);
  host = python.globals.get('_host');
  const compiled = python.runPython('from cadence import compiled; compiled.available()');
  return { loaded: true, compiled: Boolean(compiled), startup_ms: Math.round(performance.now() - began) };
}

const call = (message) => JSON.parse(host.handle(JSON.stringify(message)));

let chain = Promise.resolve();
self.onmessage = (event) => {
  const message = event.data;
  chain = chain.then(async () => {
    try {
      if (message.command === 'load') { self.postMessage(await load(message.pack)); return; }
      if (!host) throw new Error('The brain is loading.');
      if (message.command === 'start') { self.postMessage({ started: true, gen: message.gen, ...call(message) }); return; }
      if (message.command === 'step') { self.postMessage({ gen: message.gen, ...call(message) }); }
    } catch (error) {
      self.postMessage({ error: String(error && error.message ? error.message : error) });
    }
  });
};
