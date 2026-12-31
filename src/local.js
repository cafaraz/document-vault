// Everything kept on the phone. Records and files are encrypted with a random key.
// That key is itself locked twice: by the PIN (or fingerprint), and by a key the
// phone's browser will not hand out.
const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
let dbp, mem = null; // mem: the sample vault keeps nothing on the phone
export function useMemory() { mem = { kv: new Map(), files: new Map() }; }
function open() {
  return (dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('vault', 1), late = setTimeout(() => { dbp = null; no(new Error('The phone’s storage did not answer. Please close the app and open it again.')); }, 8000);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
    r.onsuccess = () => { clearTimeout(late); ok(r.result); }; r.onerror = () => { clearTimeout(late); dbp = null; no(r.error); };
  }));
}
async function tx(store, mode, fn) {
  if (mem) { const m = mem[store], r = fn({ get: (k) => m.get(k), put: (v, k) => { m.set(k, v); }, delete: (k) => { m.delete(k); }, clear: () => m.clear(), getAllKeys: () => [...m.keys()] }); return r; }
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); });
}
export const get = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const set = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const del = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const fileKeys = () => tx('files', 'readonly', (s) => s.getAllKeys());
export const dropFile = (id) => tx('files', 'readwrite', (s) => s.delete(id));
export async function wipe(all) { key = null; await tx('files', 'readwrite', (s) => s.clear()); if (all) await tx('kv', 'readwrite', (s) => s.clear()); else for (const k of ['state', 'wrap_pin', 'wrap_srv', 'wrap_prf']) await del(k); }

let key = null;
export const unlocked = () => !!key;
export const forget = () => { key = null; };
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));

async function phoneKey() {
  let k = await get('phoneKey');
  if (!k) { k = await S.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await set('phoneKey', k); }
  return k;
}
const seal = async (k, data) => { const iv = rnd(12); return { iv, ct: await S.encrypt({ name: 'AES-GCM', iv }, k, data) }; };
const unseal = (k, b) => S.decrypt({ name: 'AES-GCM', iv: b.iv }, k, b.ct);

async function wrapKey(kind, secret, salt) {
  if (kind === 'pin') { const m = await S.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']); return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
  const m = await S.importKey('raw', typeof secret === 'string' ? enc.encode(secret) : secret, 'HKDF', false, ['deriveKey']);
  return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('vault') }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** Lets this secret open the phone's copy from now on. */
export async function addLock(kind, secret) {
  if (mem) return set('wrap_' + kind, String(secret));
  const salt = rnd(16), inner = await seal(await wrapKey(kind, secret, salt), key.raw);
  const box = new Uint8Array(12 + inner.ct.byteLength); box.set(inner.iv); box.set(new Uint8Array(inner.ct), 12);
  await set('wrap_' + kind, { salt, ...(await seal(await phoneKey(), box)) });
}
/** true: opened. false: wrong secret. null: nothing stored to open. */
export async function unlock(kind, secret) {
  const w = await get('wrap_' + kind); if (!w) return null;
  if (mem) { if (w !== String(secret)) return false; key = {}; return true; }
  try {
    const box = new Uint8Array(await unseal(await phoneKey(), w));
    await setKey(new Uint8Array(await unseal(await wrapKey(kind, secret, w.salt), { iv: box.slice(0, 12), ct: box.slice(12) })));
    return true;
  } catch { return false; }
}
async function setKey(raw) { key = { raw, k: await S.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
export const freshKey = async () => { if (mem) key = {}; else await setKey(rnd(32)); };

export async function saveState(v) { if (mem) return set('state', JSON.stringify(v)); if (key) await set('state', await seal(key.k, enc.encode(JSON.stringify(v)))); }
export async function loadState() { const b = await get('state'); if (!b || !key) return null; if (mem) return JSON.parse(b); try { return JSON.parse(dec.decode(await unseal(key.k, b))); } catch { return null; } }
export async function saveFile(id, blob) { if (!key) return; if (mem) { mem.files.set(id, blob); return; } const b = await seal(key.k, await blob.arrayBuffer()); await tx('files', 'readwrite', (s) => s.put({ ...b, mime: blob.type }, id)); }
export async function loadFile(id) { const b = await tx('files', 'readonly', (s) => s.get(id)); if (!b || !key) return null; if (mem) return b; try { return new Blob([await unseal(key.k, b)], { type: b.mime }); } catch { return null; } }
