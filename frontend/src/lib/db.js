/**
 * The visitor's data, kept in this browser only (IndexedDB): the diary, the
 * films TMDB matched, and settings. Nothing is sent anywhere to be stored.
 * Where IndexedDB is blocked (some private windows), it lives in memory for
 * the visit, and `persistent` says so.
 */
const NAME = 'letterboxd-wrapped';          // the app's first name: kept, so saved diaries stay
const STORE = 'kv';
const memory = new Map();
let dbPromise = null;
export let persistent = true;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    }).catch(() => {
      persistent = false;
      return null;
    });
  }
  return dbPromise;
}

/** Runs one request on the store; resolves with its result once the transaction is done. */
async function request(mode, make) {
  const db = await open();
  if (!db) throw new Error('no storage');
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = make(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function load(key, fallback) {
  try {
    const value = await request('readonly', store => store.get(key));
    return value === undefined ? fallback : value;
  } catch {
    return memory.has(key) ? memory.get(key) : fallback;
  }
}

export async function save(key, value) {
  memory.set(key, value);
  try {
    await request('readwrite', store => store.put(value, key));
  } catch {
    persistent = false;
  }
}

export async function clearAll() {
  memory.clear();
  try {
    await request('readwrite', store => store.clear());
  } catch { /* nothing kept to clear */ }
}
