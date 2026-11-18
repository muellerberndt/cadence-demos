// One brain worker of the tab's WebAssembly engine (engine-rs.js): a herd of the crate (core/,
// built to WebAssembly) holding some animals' minds, each animal's brain moment in the Cadence
// native core. The world worker (world-rs.js) talks to it over a port: it adopts minds, lives the
// moments of the animals a batch names, hands a mind's whole state over and lets the dead go.
import { Core, unpack, text } from './named.js';

let core = null;
let herd = -1n;

function answer(port, id, result, transfer = []) { port.postMessage({ id, result }, transfer); }

function handle(port, { id, op, ...m }) {
  try {
    if (op === 'reset') {  // a new world: a herd of its seed
      if (herd >= 0n) core.x.wild_herd_free(herd);
      herd = core.x.wild_herd_new(1, BigInt(m.seed), BigInt(m.actions));
      return answer(port, id, { herd: Number(herd) });
    }
    if (op === 'adopt') {
      const code = core.give('wild_herd_adopt', new Uint8Array(m.state), herd);
      if (code < 0) throw new Error(`the mind refused (${code})`);
      return answer(port, id, {});
    }
    if (op === 'lines') {  // the world's lines, for the newborns made here (wild_world_lines)
      const code = core.give('wild_world_lines', new Uint8Array(m.lines), herd);
      if (code < 0) throw new Error(`the lines refused (${code})`);
      return answer(port, id, {});
    }
    if (op === 'born') {  // a newborn's mind made here from the lines and its parents as given, adopted here
      for (const [p, state] of m.parents) {
        const code = core.give('wild_herd_parent', new Uint8Array(state), herd, BigInt(p));
        if (code < 0) throw new Error(`a parent refused (${code})`);
      }
      const got = core.withInput('wild_herd_born', new Uint8Array(m.request), herd);
      if (got.code === -6) return answer(port, id, { unmade: true });
      if (got.code < 0) throw new Error(Core.error('wild_herd_born', got));
      const told = unpack(got.bytes);
      return answer(port, id, { error: told.error ? text(told, 'error') : null });
    }
    if (op === 'decide') {
      const began = performance.now();
      const got = core.withInput('wild_herd_decide', new Uint8Array(m.batch), herd);
      if (got.code < 0) throw new Error(Core.error('wild_herd_decide', got));
      return answer(port, id, { replies: got.bytes.buffer, ms: performance.now() - began }, [got.bytes.buffer]);
    }
    if (op === 'export') {
      const got = core.take('wild_herd_export', herd, BigInt(m.uid));
      if (got.code < 0) throw new Error(Core.error('wild_herd_export', got));
      return answer(port, id, { state: got.bytes.buffer }, [got.bytes.buffer]);
    }
    if (op === 'read') {  // the panel's reading of a mind held here (core/src/read.rs)
      const got = core.withInput('wild_herd_read', new Uint8Array(m.input), herd, BigInt(m.uid));
      if (got.code < 0) throw new Error(Core.error('wild_herd_read', got));
      return answer(port, id, { read: JSON.parse(new TextDecoder().decode(got.bytes)) });
    }
    if (op === 'drop') {
      for (const uid of m.uids) core.x.wild_herd_drop(herd, BigInt(uid));
      return answer(port, id, {});
    }
    throw new Error(`no such operation ${op}`);
  } catch (error) {
    port.postMessage({ id, error: error.message || String(error) });
  }
}

self.onmessage = async ({ data }) => {
  if (data.op !== 'init') return;
  core = new Core(await WebAssembly.instantiate(data.module, {}));  // a compiled module: its instance
  const port = data.port;
  port.onmessage = ({ data: m }) => handle(port, m);
  self.postMessage({ ready: true });
};
