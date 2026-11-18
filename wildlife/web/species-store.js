// The species bred in this browser (.species files, the engine's export_species): kept in
// IndexedDB, each by its file's sha256, with its header (species.json) beside its bytes. Every
// call is wrapped: a private window, cleared site data or a blocked store leaves an empty list.

const DB = 'wild-species';
const STORE = 'species';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'sha256' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode); const store = tx.objectStore(STORE);
      const req = fn(store);
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// { sha256, header (species.json), bytes, kept (a date) }
export async function keep(bytes, header) {
  try {
    const entry = { sha256: await sha256(bytes), header, bytes, kept: Date.now() };
    await run('readwrite', (s) => s.put(entry));
    return entry;
  } catch { return null; }
}

export async function list() {
  try { return ((await run('readonly', (s) => s.getAll())) || []).sort((a, b) => b.kept - a.kept); } catch { return []; }
}

export async function forget(sha) {
  try { await run('readwrite', (s) => s.delete(sha)); return true; } catch { return false; }
}
