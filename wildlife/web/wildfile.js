// A population file (.wild, wild/sim.py's write_population) read and written in the tab: the zip
// (its entries stored, as Python writes the outer file; an entry deflated is inflated by the
// browser), the world's arrays (world.npz, NumPy's .npy in a zip), each mind's core entry
// (mind/<uid>.core) and each starting brain (instinct/<i>.npz with instinct/<i>.core).
//
// A mind's core entry in a file is its difference from a starting brain's (wild/cores.py's
// compact: the records equal to that brain's named by their places, base.at and base.of, the others
// kept); readWild gives each whole, to the byte (expandCore), and the tab writes each so
// (compactCore), deflated.

import { pack } from './named.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// named arrays' records in their order: [name, its bytes as packed (name, type, shape, data and
// its own padding)]
export function records(u8) {
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (decoder.decode(u8.subarray(0, 4)) !== 'CAD1') throw new Error('not the core\'s named arrays');
  const count = view.getUint32(4, true);
  const out = [];
  let at = 8;
  for (let i = 0; i < count; i++) {
    const start = at;
    const length = view.getUint16(at, true);
    const name = decoder.decode(u8.subarray(at + 2, at + 2 + length));
    at += 2 + length;
    const code = u8[at], ndim = u8[at + 1];
    at += 2;
    let n = 1;
    for (let d = 0; d < ndim; d++) { n *= Number(view.getBigUint64(at, true)); at += 8; }
    at += n * (code === 3 ? 1 : 8);
    at += (8 - ((at - start) % 8)) % 8;
    out.push([name, u8.subarray(start, at)]);
  }
  if (at !== u8.length) throw new Error('named arrays with bytes past their last record');
  return out;
}

export function joined(recs) {
  const out = new Uint8Array(8 + recs.reduce((t, [, r]) => t + r.length, 0));
  out.set(encoder.encode('CAD1'), 0);
  new DataView(out.buffer).setUint32(4, recs.length, true);
  let at = 8;
  for (const [, r] of recs) { out.set(r, at); at += r.length; }
  return out;
}

function same(a, b) {
  if (!b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// an int64 record's values as Numbers
function ints(rec) {
  const view = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
  const length = view.getUint16(0, true), ndim = rec[2 + length + 1];
  let n = 1;
  for (let d = 0; d < ndim; d++) n *= Number(view.getBigUint64(4 + length + 8 * d, true));
  const start = 4 + length + 8 * ndim;
  return Array.from({ length: n }, (_, i) => Number(view.getBigInt64(start + 8 * i, true)));
}

const BASE = ['base.line', 'base.at', 'base.of'];

// a mind's core entry as its difference from the starting brain it shares the most bytes with
// (lines: each instinct/<i>.core), as wild/cores.py's compact writes it
export function compactCore(entry, lines) {
  const mine = records(entry);
  let best = -1, most = 0;
  lines.forEach((line, i) => {
    if (!line) return;
    const theirs = new Map(records(line));
    let shared = 0;
    for (const [name, r] of mine) if (same(r, theirs.get(name))) shared += r.length;
    if (shared > most) { best = i; most = shared; }
  });
  if (best < 0) return entry;
  const baseRecords = records(lines[best]);
  const theirs = new Map(baseRecords), place = new Map(baseRecords.map(([name], k) => [name, k]));
  const at = [], of = [], kept = [];
  mine.forEach(([name, r], k) => {
    if (same(r, theirs.get(name))) { at.push(k); of.push(place.get(name)); } else kept.push([name, r]);
  });
  const head = records(pack({ 'base.line': { kind: 'i64', shape: [], data: [best] },
    'base.at': { kind: 'i64', shape: [at.length], data: at }, 'base.of': { kind: 'i64', shape: [of.length], data: of } }));
  return joined([...head, ...kept]);
}

// a mind's whole core entry from its difference and the starting brains' entries, to the byte;
// an entry that is whole already as it is
// a whole core entry with its `mind.uid` record set to `uid` (each element), every other byte as it
// was (wild/cores.py with_uid: a species' animal put into an arena under a new uid)
export function withUid(entry, uid) {
  return joined(records(entry).map(([name, rec]) => {
    if (name !== 'mind.uid') return [name, rec];
    const v = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    const length = v.getUint16(0, true); const ndim = rec[2 + length + 1];
    let n = 1; for (let d = 0; d < ndim; d++) n *= Number(v.getBigUint64(4 + length + 8 * d, true));
    const out = rec.slice(); const w = new DataView(out.buffer); const start = 4 + length + 8 * ndim;
    for (let k = 0; k < n; k++) w.setBigInt64(start + 8 * k, BigInt(uid), true);
    return [name, out];
  }));
}

export function expandCore(entry, lines) {
  const recs = records(entry);
  if (!recs.length || recs[0][0] !== BASE[0]) return entry;
  if (recs.slice(0, 3).map(([name]) => name).join() !== BASE.join()) throw new Error('a core entry\'s difference without its base');
  const line = ints(recs[0][1])[0], at = ints(recs[1][1]), of = ints(recs[2][1]);
  if (!lines[line]) throw new Error(`a mind's core entry is a difference from instinct/${line}.core, which the file does not hold`);
  const baseRecords = records(lines[line]);
  const whole = new Array(recs.length - 3 + at.length).fill(null);
  at.forEach((k, j) => { whole[k] = baseRecords[of[j]]; });
  let next = 3;
  for (let k = 0; k < whole.length; k++) if (!whole[k]) whole[k] = recs[next++];
  return joined(whole);
}

// a zip's entries by name: { name: Uint8Array }, in their order
export async function readZip(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not a zip');
  let count = view.getUint16(end + 10, true), at = view.getUint32(end + 16, true);
  // zip64: the counts and the directory's place in its own record
  if (count === 0xffff || at === 0xffffffff) {
    const loc = end - 20;
    if (view.getUint32(loc, true) !== 0x07064b50) throw new Error('a zip64 file without its locator');
    const rec = Number(view.getBigUint64(loc + 8, true));
    count = Number(view.getBigUint64(rec + 32, true)); at = Number(view.getBigUint64(rec + 48, true));
  }
  const out = {};
  for (let k = 0; k < count; k++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('a broken zip directory');
    const method = view.getUint16(at + 10, true);
    let size = view.getUint32(at + 20, true), offset = view.getUint32(at + 42, true);
    const nameLen = view.getUint16(at + 28, true), extraLen = view.getUint16(at + 30, true), commentLen = view.getUint16(at + 32, true);
    const name = decoder.decode(u8.subarray(at + 46, at + 46 + nameLen));
    // zip64 extra field: the sizes and the offset where they overflowed
    let e = at + 46 + nameLen;
    const stop = e + extraLen;
    while (e < stop) {
      const id = view.getUint16(e, true), len = view.getUint16(e + 2, true);
      if (id === 0x0001) {
        let p = e + 4;
        if (view.getUint32(at + 24, true) === 0xffffffff) p += 8;  // uncompressed
        if (size === 0xffffffff) { size = Number(view.getBigUint64(p, true)); p += 8; }
        if (offset === 0xffffffff) { offset = Number(view.getBigUint64(p, true)); }
      }
      e += 4 + len;
    }
    const local = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    const data = u8.subarray(local, local + size);
    out[name] = method === 0 ? data : method === 8 ? await inflate(data) : null;
    if (out[name] === null) throw new Error(`a zip entry packed in a way the page does not read (${method})`);
    at = stop + commentLen;
  }
  return out;
}

const DTYPES = { '<f8': [Float64Array, 'f64'], '<i8': [BigInt64Array, 'i64'], '|b1': [Uint8Array, 'bool'], '<u8': [BigUint64Array, 'u64'],
  '|u1': [Uint8Array, 'u8'] };

// one .npy array: { kind, shape, data } as named.js packs it (int64 as Numbers), or null for a
// dtype the core does not hold
export function readNpy(u8) {
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[0] !== 0x93 || decoder.decode(u8.subarray(1, 6)) !== 'NUMPY') throw new Error('not a .npy array');
  const major = u8[6];
  const headerLen = major === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  const start = major === 1 ? 10 : 12;
  const header = decoder.decode(u8.subarray(start, start + headerLen));
  const descr = /'descr':\s*'([^']+)'/.exec(header)[1];
  const fortran = /'fortran_order':\s*(True|False)/.exec(header)[1] === 'True';
  const shape = /'shape':\s*\(([^)]*)\)/.exec(header)[1].split(',').map((v) => v.trim()).filter(Boolean).map(Number);
  if (!DTYPES[descr] || (fortran && shape.length > 1)) return null;
  const [Kind, kind] = DTYPES[descr];
  const n = shape.reduce((a, b) => a * b, 1);
  const raw = u8.slice(start + headerLen, start + headerLen + n * Kind.BYTES_PER_ELEMENT);
  let data = new Kind(raw.buffer);
  if (kind === 'i64' || kind === 'u64') data = Array.from(data, Number);
  return { kind, shape, data };
}

// one .npy array (version 1.0, its header padded to 64 bytes) of { kind, shape, data }
export function writeNpy({ kind, shape, data }) {
  const descr = { f64: '<f8', i64: '<i8', bool: '|b1', u8: '|u1' }[kind];
  const dims = shape.length === 1 ? `(${shape[0]},)` : `(${shape.join(', ')})`;
  let header = `{'descr': '${descr}', 'fortran_order': False, 'shape': ${dims}, }`;
  const pad = 64 - ((10 + header.length + 1) % 64);
  header += ' '.repeat(pad % 64) + '\n';
  const n = shape.reduce((a, b) => a * b, 1);
  const size = kind === 'bool' || kind === 'u8' ? 1 : 8;
  const out = new Uint8Array(10 + header.length + n * size);
  out[0] = 0x93; out.set(encoder.encode('NUMPY'), 1); out[6] = 1; out[7] = 0;
  new DataView(out.buffer).setUint16(8, header.length, true);
  out.set(encoder.encode(header), 10);
  const at = 10 + header.length;
  if (kind === 'f64') out.set(new Uint8Array(Float64Array.from(data).buffer), at);
  else if (kind === 'i64') out.set(new Uint8Array(BigInt64Array.from(data, (v) => BigInt(v)).buffer), at);
  else if (kind === 'u8') out.set(Uint8Array.from(data), at);
  else out.set(Uint8Array.from(data, (v) => (v ? 1 : 0)), at);
  return out;
}

let table = null;
function crc32(u8) {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = table[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// a zip of [name, Uint8Array, deflated?] entries, each stored or, where its deflated bytes are
// given (deflate), deflated (zip64 where an entry or the whole is past 4 GiB is not written: a
// page's world is far below)
export function writeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data, packed] of entries) {
    const nameBytes = encoder.encode(name), crc = crc32(data);
    const body = packed || data, method = packed ? 8 : 0;
    const local = new Uint8Array(30 + nameBytes.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);  // 1980-01-01 00:00
    lv.setUint32(14, crc, true); lv.setUint32(18, body.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true); local.set(nameBytes, 30);
    const dir = new Uint8Array(46 + nameBytes.length); const dv = new DataView(dir.buffer);
    dv.setUint32(0, 0x02014b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 20, true);
    dv.setUint16(10, method, true); dv.setUint16(14, 0x21, true);
    dv.setUint32(16, crc, true); dv.setUint32(20, body.length, true); dv.setUint32(24, data.length, true);
    dv.setUint16(28, nameBytes.length, true); dv.setUint32(42, offset, true); dir.set(nameBytes, 46);
    parts.push(local, body); central.push(dir);
    offset += local.length + body.length;
  }
  const size = central.reduce((a, d) => a + d.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const p of [...parts, ...central, end]) { out.set(p, at); at += p.length; }
  return out;
}

// a population file's parts: its manifest, the world's arrays (name -> array) in their order,
// each mind's core entry by uid, each starting brain and its core entry
export async function readWild(buffer) {
  const z = await readZip(buffer);
  if (!z['manifest.json'] || !z['world.npz']) throw new Error('not a population file');
  const manifest = JSON.parse(decoder.decode(z['manifest.json']));
  const npz = await readZip(z['world.npz']);
  const world = {};
  for (const [name, bytes] of Object.entries(npz)) world[name.replace(/\.npy$/, '')] = readNpy(bytes);
  const cores = {}, checkpoints = {};
  for (const [name, bytes] of Object.entries(z)) {
    const m = /^mind\/(-?\d+)\.(core|npz)$/.exec(name);
    if (m) (m[2] === 'core' ? cores : checkpoints)[Number(m[1])] = bytes;
  }
  const instincts = [], lines = [];
  for (let i = 0; i < Number(manifest.instincts || 0); i++) {
    instincts.push(z[`instinct/${i}.npz`] || null);
    lines.push(z[`instinct/${i}.core`] || null);
  }
  for (const uid of Object.keys(cores)) cores[uid] = expandCore(cores[uid], lines);  // each whole
  return { manifest, world, cores, checkpoints, instincts, lines };
}

export { crc32, encoder };
