// A small in-memory stand-in for the Google services that server/Code.gs uses.
// It runs the real server code in the sample vault and in the tests.
const K = [], H0 = [];
(function () {
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
  for (let n = 2; K.length < 64; n++) {
    let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; }
    if (p) { if (H0.length < 8) H0.push(frac(Math.sqrt(n))); K.push(frac(Math.cbrt(n))); }
  }
})();
const enc = new TextEncoder(), dec = new TextDecoder();
const toU8 = (v) => (typeof v === 'string' ? enc.encode(v) : Uint8Array.from(v, (x) => x & 255));
const toS8 = (u) => Array.from(u, (x) => (x > 127 ? x - 256 : x));

export function sha256(m) {
  const L = m.length, b = new Uint8Array(((L + 72) >> 6) << 6); b.set(m); b[L] = 128;
  const dv = new DataView(b.buffer); dv.setUint32(b.length - 8, Math.floor(L / 536870912)); dv.setUint32(b.length - 4, L << 3);
  const h = H0.slice(), w = new Int32Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? dv.getInt32(o + i * 4) :
      (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, c, d, e, f, g, i2, j] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (j + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & i2)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
      j = i2; i2 = g; g = f; f = (e + t1) | 0; e = d; d = c; c = a; a = (t1 + t2) | 0;
    }
    [a, c, d, e, f, g, i2, j].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer); h.forEach((x, i) => ov.setInt32(i * 4, x)); return out;
}
function hmac(msg, key) {
  if (key.length > 64) key = sha256(key);
  const i = new Uint8Array(64 + msg.length), o = new Uint8Array(96);
  for (let n = 0; n < 64; n++) { i[n] = (key[n] || 0) ^ 0x36; o[n] = (key[n] || 0) ^ 0x5c; }
  i.set(msg, 64); o.set(sha256(i), 64); return sha256(o);
}
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };

export function makeGoogle(hooks = {}) {
  let n = 0; const all = new Map(), props = new Map(), cache = new Map(), triggers = [], log = { mails: [], pushes: [] };
  const iter = (a) => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
  const blob = (bytes, type, name) => ({ getBytes: () => toS8(bytes), getDataAsString: () => dec.decode(bytes), getContentType: () => type, getName: () => name, u8: bytes });
  const must = (id) => { const x = all.get(id); if (!x) throw new Error('No item with the given ID could be found'); return x; };
  function node(kind, name, parent, bytes, mime) {
    const x = {
      kind, name, parent, bytes, mime, trashed: false, id: kind + '_' + (++n) + '_' + Math.random().toString(36).slice(2, 12), at: Date.now(),
      getId: () => x.id, getName: () => x.name, setName: (v) => { x.name = v; return x; },
      getParents: () => iter(x.parent ? [x.parent] : []), isTrashed: () => x.trashed, setTrashed: (v) => { x.trashed = v; },
      getSize: () => x.bytes.length, getMimeType: () => x.mime, getDateCreated: () => new Date(x.at),
      getBlob: () => blob(x.bytes, x.mime, x.name), setContent: (s) => { x.bytes = enc.encode(s); return x; }, moveTo: (f) => { x.parent = f; return x; },
      createFolder: (nm) => node('folder', nm, x),
      createFile: (a, s, m) => (typeof a === 'string' ? node('file', a, x, enc.encode(s), m) : node('file', a.getName(), x, a.u8, a.getContentType())),
      getFiles: () => iter([...all.values()].filter((f) => f.kind === 'file' && f.parent === x && !f.trashed)),
      getFilesByName: (nm) => iter([...all.values()].filter((f) => f.kind === 'file' && f.parent === x && !f.trashed && f.name === nm)),
      getFolders: () => iter([...all.values()].filter((f) => f.kind === 'folder' && f.parent === x && !f.trashed)),
      getFoldersByName: (nm) => iter([...all.values()].filter((f) => f.kind === 'folder' && f.parent === x && !f.trashed && f.name === nm))
    };
    all.set(x.id, x); return x;
  }
  const drive = node('folder', 'My Drive', null);
  let held = false;
  const store = { getProperty: (k) => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); }, setProperties: (o) => Object.keys(o).forEach((k) => props.set(k, String(o[k]))), deleteProperty: (k) => { props.delete(k); }, getProperties: () => Object.fromEntries(props) };
  const trig = (fn) => { const t = { fn, timeBased: () => t, everyHours: () => t, everyDays: () => t, atHour: () => t, create: () => { triggers.push(t); return t; } }; return t; };
  const g = {
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (held) throw new Error('lock taken twice'); held = true; return true; }, releaseLock: () => { held = false; } }) },
    CacheService: { getScriptCache: () => ({ put: (k, v) => cache.set(k, v), get: (k) => (cache.has(k) ? cache.get(k) : null), remove: (k) => cache.delete(k) }) },
    DriveApp: { createFolder: (nm) => node('folder', nm, drive), getFileById: must, getFolderById: must, getStorageUsed: () => 12 * 1048576 },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, computeDigest: (_, v) => toS8(sha256(toU8(v))), computeHmacSha256Signature: (v, k) => toS8(hmac(toU8(v), toU8(k))),
      base64Encode: (b) => b64(toU8(b)), base64EncodeWebSafe: (b) => b64(toU8(b)).replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => toS8(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))),
      getUuid: () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16)).join(''),
      newBlob: (b, type, name) => blob(toU8(b), type, name),
      formatDate: (d) => (hooks.today ? hooks.today() : d.toISOString().slice(0, 10))
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'vault@example.com' }), getScriptTimeZone: () => 'Asia/Dubai' },
    MailApp: { sendEmail: (to, subject, body) => { log.mails.push({ to, subject, body }); } },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/SAMPLE/exec' }), getProjectTriggers: () => triggers.slice(), deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1), newTrigger: trig, getOAuthToken: () => 'x' },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutput: (s) => ({ s }) },
    Drive: { Files: { create: (meta, b) => { log.ocr = b; return { id: 'tmp' }; }, remove: () => {} } },
    UrlFetchApp: {
      fetchAll: (list) => list.map((q) => {
        const u = new URL(q.url), id = u.pathname.split('/files/')[1], P = u.searchParams, say = (c, o) => ({ getResponseCode: () => c, getContentText: () => JSON.stringify(o) });
        if (!id) { const m = /^'(.+?)' in parents .* and name = '(.*)'$/.exec(P.get('q')), nm = m[2].replace(/\\(.)/g, '$1'); return say(200, { files: [...all.values()].filter((f) => f.kind === 'folder' && f.parent && f.parent.id === m[1] && !f.trashed && f.name === nm).map((f) => ({ id: f.id })) }); }
        const x = all.get(id); if (!x) return say(404, {});
        if (q.method === 'patch') { x.name = JSON.parse(q.payload).name; if (P.get('addParents')) x.parent = must(P.get('addParents')); }
        return say(200, { id: x.id, mimeType: x.mime, size: String(x.bytes.length), parents: x.parent ? [x.parent.id] : [] });
      }),
      fetch: (url, o = {}) => {
        if (/\/export\?/.test(url)) return { getContentText: () => (hooks.ocr ? hooks.ocr(log.ocr) : 'VAULT') };
        log.pushes.push({ url, ...o }); if (hooks.push) hooks.push(url, o);
        return { getResponseCode: () => hooks.pushStatus || 201, getContentText: () => '' };
      }
    }
  };
  return { g, log, all, props, drive, triggers };
}
