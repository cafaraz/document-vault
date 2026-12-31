import * as L from './local.js';
import { b64u, unb64u, fromB64, toB64 } from './util.js';

const MAX_PIN = 5, OFFLINE_DAYS = 30;
export const S = {
  phase: 'start', // start | welcome | lock | open
  data: null, link: null, online: navigator.onLine, syncing: false, saved: null, note: '', toast: null, demo: false, name: ''
};
const subs = new Set();
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const emit = () => subs.forEach((f) => f());
export function set(o) { Object.assign(S, o); emit(); }
let toastTimer;
export function toast(msg, bad) { clearTimeout(toastTimer); set({ toast: { msg, bad } }); toastTimer = setTimeout(() => set({ toast: null }), bad ? 5000 : 2800); }

let token = null, pin = null, demoCall = null;
export class VaultError extends Error { constructor(code, msg, left) { super(msg); this.code = code; this.left = left; } }

async function raw(body, server = S.link && S.link.server) {
  if (demoCall) { await new Promise((r) => setTimeout(r, 120)); return demoCall(body); }
  let res;
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 120000);
    // text/plain keeps this a simple request, which is what Apps Script accepts.
    res = await fetch(`https://script.google.com/macros/s/${server}/exec`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: c.signal, credentials: 'omit' });
    clearTimeout(t);
  } catch { throw new VaultError('offline', 'No internet connection. Please try again.'); }
  try { return await res.json(); } catch { throw new VaultError('server', 'The vault did not answer properly. Please try again.'); }
}
export async function call(a, o = {}, server) {
  const r = await raw({ a, ...o }, server);
  if (r.err) throw new VaultError(r.err, r.msg || 'Something went wrong.', r.left);
  if (!S.online) set({ online: true });
  return r;
}
const creds = () => ({ d: S.link.id, s: S.link.secret });
let relogin = null;
/** A call as this signed-in phone. Renews the pass quietly when it has run out. */
export async function api(a, o) {
  try {
    if (!token && pin) await again();
    try { return await call(a, { t: token, ...o }); } catch (e) {
      if (e.code !== 'session' || !pin) throw e;
      await again(); return await call(a, { t: token, ...o });
    }
  } catch (e) {
    if (e.code === 'session' || e.code === 'wrongpin' && a !== 'changePin') lock();
    if (e.code === 'blocked' || e.code === 'unlinked') await shutOut(e);
    throw e;
  }
}
function again() { return (relogin ||= call('login', { ...creds(), pin }).then((r) => { token = r.t; }).finally(() => { relogin = null; })); }

async function shutOut(e) {
  token = pin = null; await L.wipe(e.code === 'unlinked' && !S.demo);
  if (e.code === 'unlinked') set({ phase: 'welcome', data: null, link: null, note: e.message, saved: null });
  else set({ phase: 'lock', data: null, note: e.message, saved: null });
}

export async function start() {
  addEventListener('online', () => { set({ online: true }); if (S.phase === 'open') sync(); });
  addEventListener('offline', () => set({ online: false }));
  const link = await L.get('link');
  set(link ? { link, phase: 'lock' } : { phase: 'welcome' });
}

export async function startDemo() {
  L.useMemory();
  const { makeDemo } = await import('./demo/demo.js');
  const d = await makeDemo(); demoCall = d.call;
  set({ demo: true }); await join('sample', d.code, '1234');
}
export async function endDemo() { location.href = location.pathname; }

/** First time on this phone: swap the one-time code for this phone's own key. */
export async function join(server, code, newPin) {
  const label = /Android/.test(navigator.userAgent) ? (/Android[^;]*; ([^;)]+)/.exec(navigator.userAgent) || [0, 'Android phone'])[1] : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'Computer';
  const r = await call('link', { code, pin: newPin, label: label === 'K' ? 'Android phone' : label }, server);
  await L.wipe(true);
  const link = { server, id: r.id, secret: r.secret, demo: S.demo };
  await L.set('link', link); token = r.t; pin = newPin; S.link = link;
  await L.freshKey(); await L.addLock('pin', newPin); await L.addLock('srv', r.unlock);
  if (!S.demo) navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {});
  await sync(true); set({ phase: 'open', note: '', fresh: true });
}

async function openLocal() {
  const seen = (await L.get('synced')) || 0;
  if (Date.now() - seen > OFFLINE_DAYS * 864e5) return false;
  const data = await L.loadState(); if (!data) return false;
  set({ data, phase: 'open', note: '' }); return true;
}

export async function enterPin(p) {
  const tries = (await L.get('tries')) || 0;
  const hit = tries < MAX_PIN ? await L.unlock('pin', p) : null;
  if (hit) {
    pin = p; await L.set('tries', 0);
    if (await openLocal()) { sync(); return; }
  } else if (hit === false) await L.set('tries', tries + 1);
  try {
    const r = await call('login', { ...creds(), pin: p });
    token = r.t; pin = p; await L.set('tries', 0);
    if (!L.unlocked()) { if (hit === null || !(await L.unlock('srv', r.unlock))) { await L.wipe(); await L.freshKey(); } await L.addLock('pin', p); await L.addLock('srv', r.unlock); }
    if (!(await openLocal())) { await sync(true); set({ phase: 'open', note: '' }); } else sync();
  } catch (e) {
    if (e.code === 'blocked' || e.code === 'unlinked') { await shutOut(e); return; }
    if (e.code === 'offline') {
      L.forget();
      if (hit === false) { const n = MAX_PIN - tries - 1; if (n <= 0) await L.wipe(); throw new VaultError('wrongpin', n > 0 ? `Wrong PIN. ${n} ${n === 1 ? 'try' : 'tries'} left.` : 'Too many wrong PINs. Connect to the internet to go on.'); }
      throw new VaultError('offline', 'Connect to the internet to open the vault.');
    }
    throw e;
  }
}

/* ---- fingerprint ---- */
const PRF = new TextEncoder().encode('vault offline key');
export const canFinger = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
export async function fingerSetup() {
  const c = await navigator.credentials.create({ publicKey: {
    rp: { name: S.name }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: S.name, displayName: S.name },
    challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 60000,
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, extensions: { prf: {} }
  } });
  const k = await crypto.subtle.importKey('spki', c.response.getPublicKey(), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']), j = await crypto.subtle.exportKey('jwk', k), id = b64u(c.rawId);
  await api('fingerOn', { id, x: j.x, y: j.y, origin: location.origin });
  await L.set('finger', { id, prf: !!(c.getClientExtensionResults().prf || {}).enabled, armed: false });
  S.data.finger = true; emit();
}
export async function fingerRemove() { await api('fingerOff'); await L.del('finger'); await L.del('wrap_prf'); S.data.finger = false; emit(); }
export const hasFinger = async () => !!(await L.get('finger'));
export async function enterFinger() {
  const f = await L.get('finger'); if (!f) return;
  let challenge = null;
  try { challenge = (await call('challenge', creds())).c; } catch (e) { if (e.code !== 'offline') { if (e.code === 'blocked' || e.code === 'unlinked') return shutOut(e); throw e; } if (!f.armed) throw new VaultError('offline', 'No internet. Please use your PIN.'); }
  let a;
  try {
    a = await navigator.credentials.get({ publicKey: { challenge: challenge ? unb64u(challenge) : crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64u(f.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: PRF } } } } });
  } catch { throw new VaultError('finger', 'Fingerprint was not read. Please use your PIN.'); }
  const prf = ((a.getClientExtensionResults().prf || {}).results || {}).first, R = a.response;
  let shown = false;
  if (prf && f.armed && await L.unlock('prf', new Uint8Array(prf))) shown = await openLocal();
  if (!challenge) { if (!shown) throw new VaultError('offline', 'Please use your PIN.'); return; }
  try {
    const r = await call('fingerLogin', { ...creds(), client: b64u(R.clientDataJSON), auth: b64u(R.authenticatorData), sig: b64u(R.signature) });
    token = r.t; await L.set('tries', 0);
    if (!L.unlocked() && !(await L.unlock('srv', r.unlock))) throw new VaultError('finger', 'Please use your PIN this time.');
    if (prf && !f.armed) { await L.addLock('prf', new Uint8Array(prf)); await L.set('finger', { ...f, armed: true }); }
    if (!shown && !(await openLocal())) { await sync(true); set({ phase: 'open', note: '' }); } else sync();
  } catch (e) { if (e.code === 'blocked' || e.code === 'unlinked') return shutOut(e); if (!shown) { L.forget(); throw e; } }
}

export function lock() { token = pin = null; L.forget(); set({ phase: 'lock', note: '', stale: false }); }
export async function changePin(old, next) {
  const r = await api('changePin', { old, pin: next }); token = r.t; pin = next; await L.addLock('pin', next);
}

/* ---- records and files ---- */
let running = null, dirty = false;
export function sync(must) {
  if (running) { dirty = true; return running; }
  // Opened by fingerprint without internet: do not interrupt, offer a refresh instead.
  if (!token && !pin && !must && S.data) { set({ stale: S.online }); return Promise.resolve(); }
  set({ syncing: true, stale: false });
  running = (async () => {
    try {
      await show(await api('sync'));
    } catch (e) { if (e.code === 'offline') set({ online: false }); if (must) throw e; } finally { running = null; set({ syncing: false }); if (dirty) { dirty = false; sync(); } }
  })();
  return running;
}
async function show(data) { await L.set('synced', Date.now()); await L.saveState(data); set({ data, online: true }); keepOffline(); }
/** Do something in the vault, then show the new state. `had` are the files just sent, so they need not be fetched back. */
export async function act(a, o, had) {
  const r = await api(a, { ...o, fresh: 1 });
  if (had) for (const [id, b] of had) await L.saveFile(id, b).catch(() => {});
  if (r.state && !running) await show(r.state); else await sync();
  return r;
}

const mem = new Map(), loading = new Map();
export function file(id) {
  if (mem.has(id)) return Promise.resolve(mem.get(id));
  if (loading.has(id)) return loading.get(id);
  const p = (async () => {
    let b = await L.loadFile(id);
    if (!b) { const r = await api('file', { id }); b = new Blob([fromB64(r.b64)], { type: r.mime }); await L.saveFile(id, b).catch(() => {}); }
    mem.set(id, b); if (mem.size > 24) mem.delete(mem.keys().next().value); return b;
  })().finally(() => loading.delete(id));
  loading.set(id, p); return p;
}
export const upload = async (blob, name) => (await api('putFile', { name, mime: blob.type, b64: toB64(await blob.arrayBuffer()) })).id;

let keeping = false;
/** Brings every document this person may see onto the phone, and removes the rest. */
async function keepOffline() {
  if (keeping) return; keeping = true;
  try {
    const want = S.data.docs.flatMap((d) => d.files.map((f) => f.id)), waiting = (S.data.waiting || []).map((w) => w.file), have = new Set(await L.fileKeys());
    for (const id of have) if (!want.includes(id) && !waiting.includes(id)) { await L.dropFile(id); mem.delete(id); }
    let n = want.filter((id) => have.has(id)).length; set({ saved: { n, of: want.length } });
    for (const id of want) {
      if (have.has(id)) continue;
      if (S.phase !== 'open' || !L.unlocked()) break;
      try { await file(id); mem.delete(id); n++; set({ saved: { n, of: want.length } }); } catch (e) { if (e.code !== 'gone' && e.code !== 'big') break; }
    }
  } finally { keeping = false; }
}

/* ---- notifications ---- */
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushOn() {
  if (S.demo) { await api('pushOn', { endpoint: 'https://fcm.googleapis.com/sample' }); S.data.push = true; emit(); return; }
  if (await Notification.requestPermission() !== 'granted') throw new VaultError('push', 'Notifications are blocked for this app in the phone’s settings.');
  const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(S.data.vapid) });
  await api('pushOn', { endpoint: sub.endpoint }); S.data.push = true; emit();
}
export async function pushOff() { await api('pushOff'); const reg = !S.demo && await navigator.serviceWorker.ready; const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); S.data.push = false; emit(); }

/* ---- lookups ---- */
export const typeOf = (id) => S.data.types.find((t) => t.id === id) || { id, name: 'Document', group: 'id', shape: 'page' };
export const personOf = (id) => S.data.people.find((p) => p.id === id) || { id, name: '' };
export const countryOf = (id) => (S.data.countries.find((c) => c.id === id) || {}).name || '';
