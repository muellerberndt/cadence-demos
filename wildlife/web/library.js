// The species library: every species the visitor keeps (bred and saved from a world, imported, or
// forked when a world starts with it), in this browser (IndexedDB) and, with a server connected, on
// the server too. A species is its .species file (wild/species.py's layout) and what the library
// knows beside it: its identity (`sid`: a fork or a backup is a new one, the file's `id` stays the
// hash of its sample), its name (renamed at any time; the file says it when exported), what it was
// forked from and its line of forks (`ancestry`), and its arena record.
//
// Every call is wrapped: a private window, cleared site data or a blocked store gives an empty
// library, and a write that does not fit says so (`full`).

import { readZip, writeZip, deflate } from './wildfile.js';
import { list as oldList } from './species-store.js';

const DB = 'wild-library';
const STORE = 'species';
const decoder = new TextDecoder(), encoder = new TextEncoder();

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'sid' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode); const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const failed = (error) => ({ ok: false, full: !!error && /quota/i.test(`${error.name} ${error.message}`), error: error ? error.message || String(error) : 'not kept' });

export async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function newSid() { const b = crypto.getRandomValues(new Uint8Array(6)); return [...b].map((v) => v.toString(16).padStart(2, '0')).join(''); }

// a .species file's header (species.json)
export async function headerOf(bytes) {
  const z = await readZip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!z['species.json']) throw new Error('not a species file (no species.json)');
  const h = JSON.parse(decoder.decode(z['species.json']));
  if (h.format !== 'wild-species/1') throw new Error(`a species file of another format: ${h.format}`);
  return h;
}
// the file with its header changed (the name, the identity, the forks): every other part as it was
export async function withHeader(bytes, patch) {
  const z = await readZip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const h = { ...JSON.parse(decoder.decode(z['species.json'])), ...patch };
  const entries = [];
  for (const [name, data] of Object.entries(z)) {
    if (name === 'species.json') entries.push([name, encoder.encode(JSON.stringify(h, null, 1))]);
    else entries.push([name, data, name.endsWith('.npz') || name.endsWith('.json') ? null : await deflate(data)]);
  }
  return writeZip(entries);
}

// an entry from a file: {sid, name, hue, header, bytes, sha256, forked_from, ancestry, record, created}
export async function entryOf(bytes, extra = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const header = await headerOf(u8);
  return {
    sid: extra.sid || header.sid || header.id, name: extra.name || header.name || 'Unnamed', hue: header.hue ?? 0.5, header, bytes: u8,
    sha256: await sha256(u8), forked_from: extra.forked_from ?? header.forked_from ?? null, ancestry: extra.ancestry ?? header.ancestry ?? [],
    backup_of: extra.backup_of ?? null, record: extra.record ?? header.record ?? [], created: Date.now(), updated: Date.now(),
  };
}

export const library = {
  async list() {
    try { return ((await run('readonly', (s) => s.getAll())) || []).sort((a, b) => b.updated - a.updated); } catch { return []; }
  },
  async get(sid) { try { return (await run('readonly', (s) => s.get(sid))) || null; } catch { return null; } },
  async put(entry) {
    try { entry.updated = Date.now(); await run('readwrite', (s) => s.put(entry)); return { ok: true, entry }; } catch (error) { return failed(error); }
  },
  async remove(sid) { try { await run('readwrite', (s) => s.delete(sid)); return true; } catch { return false; } },
  // a file added (saved from a world, or imported): the same species again is the one kept
  async add(bytes, extra = {}) {
    const e = await entryOf(bytes, extra);
    const had = await this.get(e.sid);
    if (had && (had.sha256 === e.sha256 || had.header.id === e.header.id)) return { ok: true, entry: had, again: true };  // the same animals
    if (had) e.sid = newSid();  // another sample under an identity kept here: a species of its own
    return this.put(e);
  },
  async rename(sid, name) {
    const e = await this.get(sid); if (!e) return { ok: false, error: 'not in the library' };
    e.name = String(name).trim().slice(0, 24) || e.name; return this.put(e);
  },
  async duplicate(sid, name) {  // a backup: the same animals under an identity of its own
    const e = await this.get(sid); if (!e) return { ok: false, error: 'not in the library' };
    return this.put({ ...e, sid: newSid(), name: name || `${e.name} backup`.slice(0, 24), backup_of: { sid: e.sid, name: e.name }, created: Date.now() });
  },
  // a fork: what a world starts from when it takes a species from the library (the original stays)
  async fork(sid, name) {
    const e = await this.get(sid); if (!e) return { ok: false, error: 'not in the library' };
    const fork = { ...e, sid: newSid(), name, forked_from: { sid: e.sid, name: e.name }, ancestry: [...(e.ancestry || []), { sid: e.sid, name: e.name }],
      backup_of: null, record: [], created: Date.now() };
    return this.put(fork);
  },
  async addRecord(sid, row) {
    const e = await this.get(sid); if (!e) return;
    e.record = [...(e.record || []), row].slice(-50); await this.put(e);
  },
  // the file as exported: its header says its name, identity, forks and record
  async fileOf(entry) {
    return withHeader(entry.bytes, { name: entry.name, sid: entry.sid, forked_from: entry.forked_from || null, ancestry: entry.ancestry || [], record: entry.record || [] });
  },
  // the species kept before the library (species-store.js), brought in once
  async migrate() {
    try {
      const old = await oldList(); const have = new Set((await this.list()).map((e) => e.sha256));
      for (const o of old) if (!have.has(o.sha256)) await this.add(o.bytes);
    } catch { /* nothing to bring */ }
  },
};

// a server's species (its /species list), shown with a badge; null where the server keeps none
export function serverLibrary(remote) {
  const base = remote.conf.url.replace(/\/+$/, ''); const headers = remote.headers;
  const call = async (path, opts = {}) => {
    const r = await fetch(`${base}/species${path}`, { cache: 'no-store', ...opts, headers: { ...headers, ...(opts.headers || {}) } });
    if (r.status === 404 || r.status === 501) return null;
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r;
  };
  return {
    async list() { try { const r = await call(''); return r ? ((await r.json()).species || []) : null; } catch { return null; } },
    async bytes(id) { const r = await call(`/${id}`); return r ? new Uint8Array(await r.arrayBuffer()) : null; },
    async upload(bytes) { const r = await call('', { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/octet-stream' } }); return r ? r.json() : null; },
    async rename(id, name) { const r = await call(`/${id}/rename`, { method: 'POST', body: JSON.stringify({ name }), headers: { 'Content-Type': 'application/json' } }); return r ? r.json() : null; },
    async remove(id) { const r = await call(`/${id}/delete`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }); return r ? r.json() : null; },
  };
}
