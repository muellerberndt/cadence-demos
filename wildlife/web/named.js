// The crate's named arrays (cadence's `kernels/core/src/state.rs`, `cadence.core.pack`) read in
// JavaScript, and the calls of the crate built to WebAssembly (`core/`, `wild_*` and the core's
// `core_buffer` / `core_release`): bytes in, bytes out.
const KINDS = { 1: [Float64Array, 8], 2: [BigInt64Array, 8], 3: [Uint8Array, 1], 4: [BigUint64Array, 8] };
const decoder = new TextDecoder();

// Named arrays from their bytes: { name: { kind, shape, data } } in their order; int64 arrays as
// Numbers, bools as 0 and 1.
export function unpack(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (decoder.decode(u8.subarray(0, 4)) !== 'CAD1') throw new Error('not the core\'s named arrays');
  const count = view.getUint32(4, true);
  const out = {};
  let at = 8;
  for (let i = 0; i < count; i++) {
    const start = at;
    const length = view.getUint16(at, true);
    const name = decoder.decode(u8.subarray(at + 2, at + 2 + length));
    at += 2 + length;
    const code = view.getUint8(at), ndim = view.getUint8(at + 1);
    at += 2;
    const shape = [];
    for (let d = 0; d < ndim; d++) { shape.push(Number(view.getBigUint64(at, true))); at += 8; }
    const n = shape.reduce((a, b) => a * b, 1);
    const [Kind, size] = KINDS[code];
    const raw = u8.slice(at, at + n * size);  // a copy, aligned
    let data = new Kind(raw.buffer);
    if (code === 2 || code === 4) data = Array.from(data, Number);
    out[name] = { kind: code, shape, data };
    at += n * size;
    at += (8 - ((at - start) % 8)) % 8;
  }
  return out;
}

// A named array's values as a plain list, and as text where it holds UTF-8 bytes (JSON).
export const list = (named, name) => (named[name] ? Array.from(named[name].data) : []);
export const text = (named, name) => (named[name] ? decoder.decode(Uint8Array.from(named[name].data)) : '');

// The crate's calls on one instance: inputs copied into its memory, outputs copied out and
// released.
export class Core {
  constructor(instance) {
    this.x = instance.exports;
    this.slots = this.x.core_buffer(8);
  }
  put(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const p = this.x.core_buffer(u8.length);
    new Uint8Array(this.x.memory.buffer, p, u8.length).set(u8);
    return [p, u8.length];
  }
  release(p, n) { this.x.core_release(p, n); }
  // one call whose last two arguments receive the answer's address and length: { code, bytes }
  take(name, ...args) {
    const code = this.x[name](...args, this.slots, this.slots + 4);
    const view = new DataView(this.x.memory.buffer);
    const p = view.getUint32(this.slots, true), n = view.getUint32(this.slots + 4, true);
    const bytes = new Uint8Array(this.x.memory.buffer, p, n).slice();
    this.x.core_release(p, n);
    return { code, bytes };
  }
  // a call with one input buffer before its output slots
  withInput(name, input, ...head) {
    const [p, n] = this.put(input);
    try { return this.take(name, ...head, p, n); } finally { this.release(p, n); }
  }
  // a call with one input buffer and no output
  give(name, input, ...head) {
    const [p, n] = this.put(input);
    try { return this.x[name](...head, p, n); } finally { this.release(p, n); }
  }
  // the error a call answered with, as text
  static error(name, got) {
    if (got.code === -3 && got.bytes.length >= 4 && decoder.decode(got.bytes.subarray(0, 4)) === 'CAD1') return `${name}: ${text(unpack(got.bytes), 'error')}`;
    if (got.code === -3) return `${name}: ${decoder.decode(got.bytes)}`;
    return `${name} refused (${got.code})`;
  }
}

// int64 values as their little-endian bytes, for a call that takes a run of them
export function int64s(values) {
  const out = new BigInt64Array(values.length);
  values.forEach((v, i) => { out[i] = BigInt(v); });
  return new Uint8Array(out.buffer);
}

// Named arrays as the crate reads them, from { name: { kind: 'f64' | 'i64' | 'bool', shape, data } }
// in their order.
export function pack(entries) {
  const codes = { f64: [1, 8], i64: [2, 8], bool: [3, 1] };
  const encoder = new TextEncoder();
  const parts = [];
  let total = 8;
  for (const [name, { kind, shape, data }] of Object.entries(entries)) {
    const [code, size] = codes[kind];
    const n = shape.reduce((a, b) => a * b, 1);
    const encoded = encoder.encode(name);
    const head = 2 + encoded.length + 2 + 8 * shape.length;
    const pad = (8 - ((head + n * size) % 8)) % 8;
    parts.push({ encoded, code, shape, data, size, n, pad });
    total += head + n * size + pad;
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(encoder.encode('CAD1'), 0);
  view.setUint32(4, parts.length, true);
  let at = 8;
  for (const { encoded, code, shape, data, size, n, pad } of parts) {
    view.setUint16(at, encoded.length, true); out.set(encoded, at + 2); at += 2 + encoded.length;
    view.setUint8(at, code); view.setUint8(at + 1, shape.length); at += 2;
    for (const d of shape) { view.setBigUint64(at, BigInt(d), true); at += 8; }
    for (let i = 0; i < n; i++) {
      if (code === 1) view.setFloat64(at + 8 * i, Number(data[i]), true);
      else if (code === 2) view.setBigInt64(at + 8 * i, BigInt(data[i]), true);
      else view.setUint8(at + i, data[i] ? 1 : 0);
    }
    at += n * size + pad;
  }
  return out;
}

// Named arrays' raw entries, { name, bytes } in their order (int64 and uint64 as their bytes, not
// as Numbers), for a digest
export function raw(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const count = view.getUint32(4, true);
  const out = [];
  let at = 8;
  for (let i = 0; i < count; i++) {
    const start = at;
    const length = view.getUint16(at, true);
    const name = decoder.decode(u8.subarray(at + 2, at + 2 + length));
    at += 2 + length;
    const code = view.getUint8(at), ndim = view.getUint8(at + 1);
    at += 2;
    let n = 1;
    for (let d = 0; d < ndim; d++) { n *= Number(view.getBigUint64(at, true)); at += 8; }
    const size = KINDS[code][1] * n;
    out.push({ name, bytes: u8.subarray(at, at + size) });
    at += size;
    at += (8 - ((at - start) % 8)) % 8;
  }
  return out;
}
