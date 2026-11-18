// What this browser keeps for the visitor, in IndexedDB: the runs paused here (a world's population
// file and its card), the scenarios saved as their own (rules over a preset's), the species bred
// here (species-store.js keeps those). Every call is wrapped: a private window, cleared site data
// or a blocked store gives an empty list, and a write that does not fit says so (`full`).

const DB = 'wild-keep';
const STORES = ['runs', 'scenarios'];

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(store, mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode); const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export function shelf(store) {
  return {
    async put(entry) {
      try { await run(store, 'readwrite', (s) => s.put(entry)); return { ok: true }; }
      catch (error) { return { ok: false, full: !!error && /quota/i.test(`${error.name} ${error.message}`), error: error ? error.message || String(error) : 'not kept' }; }
    },
    async get(id) { try { return (await run(store, 'readonly', (s) => s.get(id))) || null; } catch { return null; } },
    async list() { try { return (await run(store, 'readonly', (s) => s.getAll())) || []; } catch { return []; } },
    async remove(id) { try { await run(store, 'readwrite', (s) => s.delete(id)); return true; } catch { return false; } },
  };
}
