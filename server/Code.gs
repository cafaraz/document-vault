/**
 * Document Vault server. Runs free inside the vault owner's own Google account.
 * Holds no family names or secrets: people are set up in the app, and keys are
 * created on first run and kept in this script's private properties.
 */
var APP_URL = 'https://cafaraz.github.io/document-vault/';
var VAULT_FOLDER = 'Minshaf Vault';

var MAX_PIN_FAILS = 5;
var MAX_CODE_FAILS = 10;
var SESSION_MS = 12 * 3600 * 1000;
var MAX_FILE = 20 * 1024 * 1024;

var DEFAULT_TYPES = [
  // id, name, group, country, has expiry, remind months, shape
  ['passport', 'Passport', 'id', 'IN', true, 6, 'page'],
  ['emirates-id', 'Emirates ID', 'id', 'AE', true, 2, 'card'],
  ['uae-visa', 'UAE Visa', 'id', 'AE', true, 2, 'page'],
  ['aadhaar', 'Aadhaar card', 'id', 'IN', false, 0, 'card'],
  ['pan', 'PAN card', 'id', 'IN', false, 0, 'card'],
  ['driving-licence', 'Driving licence', 'id', 'AE', true, 2, 'card'],
  ['vehicle-registration', 'Vehicle registration (Mulkiya)', 'id', 'AE', true, 2, 'card'],
  ['bank-card', 'Bank card', 'bank', 'AE', true, 2, 'none'],
  ['school-certificate', 'School certificate', 'certificate', 'IN', false, 0, 'page'],
  ['birth-certificate', 'Birth certificate', 'certificate', 'IN', false, 0, 'page'],
  ['marriage-certificate', 'Marriage certificate', 'certificate', 'IN', false, 0, 'page'],
  ['insurance-card', 'Health insurance card', 'medical', 'AE', true, 2, 'card'],
  ['medical-report', 'Medical report', 'medical', 'AE', false, 0, 'record'],
  ['vaccination', 'Vaccination record', 'medical', 'AE', false, 0, 'record'],
  ['prescription', 'Prescription', 'medical', 'AE', false, 0, 'record'],
  ['photo', 'Photo', 'photo', '', false, 0, 'photo']
];

/* ---------- entry points ---------- */

function doGet() {
  ensureSetup_();
  var id = (/\/s\/([\w-]+)\/exec/.exec(ScriptApp.getService().getUrl() || '') || [])[1] || '';
  return HtmlService.createHtmlOutput(
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<div style="font:18px sans-serif;max-width:24em;margin:3em auto;padding:0 1em;color:#0B2A5B">' +
    '<h2>The vault is ready</h2><p>Continue in the app to link your phone as super admin.</p>' +
    (id ? '<p><a target="_top" style="display:block;background:#0B2A5B;color:#fff;padding:1em;border-radius:14px;text-align:center;text-decoration:none" href="' +
      APP_URL + '#s=' + id + '&admin=1">Continue in the app</a></p>'
      : '<p>Copy this page’s web address and paste it in the app.</p>') + '</div>');
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    out = handle_(req);
  } catch (err) {
    if (err && err.vault) out = { err: err.vault, msg: err.message, left: err.left };
    else { console.error(err && err.stack || err); out = { err: 'server', msg: 'Something went wrong in the vault. Please try again.' }; }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

var PUBLIC_ = { ping: ping_, adminCode: adminCode_, link: link_, login: login_, challenge: challenge_, fingerLogin: fingerLogin_, notices: notices_ };
var MEMBER_ = { sync: sync_, file: file_, setPins: setPins_, pushOn: pushOn_, pushOff: pushOff_, pushTest: pushTest_, fingerOn: fingerOn_, fingerOff: fingerOff_, changePin: changePin_ };
var ADMIN_ = {
  savePeople: savePeople_, saveAccess: saveAccess_, newCode: newCode_, block: block_, removeDevice: removeDevice_,
  saveType: saveType_, saveCountry: saveCountry_, putFile: putFile_, saveDoc: saveDoc_, deleteDoc: deleteDoc_,
  toWaiting: toWaiting_, discard: discard_, scan: scanNow_, ocr: ocr_, health: health_
};

function handle_(req) {
  latest_ = null;
  var a = String(req.a || '');
  if (own_(PUBLIC_, a)) { ensureSetup_(); return PUBLIC_[a](req); }
  var dev = auth_(req.t);
  if (own_(MEMBER_, a)) return MEMBER_[a](req, dev);
  if (own_(ADMIN_, a)) {
    if (!dev.admin) fail_('denied', 'Only the super admin can do this.');
    var out = ADMIN_[a](req, dev);
    // The new state goes back with the answer, so the phone need not ask again.
    if (req.fresh) { var me = getDevice_(dev.id); if (me) out.state = sync_({}, me); }
    return out;
  }
  fail_('unknown', 'Please update the app.');
}

function fail_(code, msg, left) { var e = new Error(msg || code); e.vault = code; e.left = left; throw e; }
function own_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

/* ---------- setup ---------- */

function props_() { return PropertiesService.getScriptProperties(); }

function ensureSetup_() {
  if (props_().getProperty('ready')) return;
  locked_(function () {
    var p = props_();
    if (p.getProperty('ready')) return;
    var root = DriveApp.createFolder(VAULT_FOLDER);
    var app = root.createFolder('_app (do not touch)');
    var set = {
      root: root.getId(),
      inbox: root.createFolder('New').getId(),
      app: app.getId(),
      uploads: app.createFolder('uploads').getId(),
      pepper: randomHex_()
    };
    set.db = app.createFile('records.json', JSON.stringify(emptyDb_()), 'application/json').getId();
    var d = mod_(BigInt('0x' + randomHex_()), N_ - BigInt(1)) + BigInt(1);
    set.vapid = hex32_(d);
    set.vapidPub = b64u_([4].concat(bytes32_(mul_(d, G_)[0]), bytes32_(mul_(d, G_)[1])));
    p.setProperties(set);
    ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
    ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(9).create();
    p.setProperty('ready', '1');
  });
}

function emptyDb_() {
  return {
    rev: 1, people: [], access: {}, pins: {}, docs: [], waiting: [], ignored: [], reminded: {},
    types: DEFAULT_TYPES.map(function (t) {
      return { id: t[0], name: t[1], group: t[2], country: t[3], expiry: t[4], remind: t[5], shape: t[6], builtin: true };
    }),
    countries: [{ id: 'IN', name: 'India' }, { id: 'AE', name: 'UAE' }]
  };
}

function locked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('busy', 'The vault is busy. Please try again.');
  try { return fn(); } finally { lock.releaseLock(); }
}

var latest_ = null; // the records as last written in this run
function readDb_() { return JSON.parse(DriveApp.getFileById(props_().getProperty('db')).getBlob().getDataAsString()); }
function writeDb_(db) {
  db.rev++;
  DriveApp.getFileById(props_().getProperty('db')).setContent(JSON.stringify(db));
  latest_ = db;
}
/** Read, change and save the records as one step. */
function change_(fn) {
  return locked_(function () { var db = readDb_(); var r = fn(db); writeDb_(db); return r === undefined ? { ok: 1 } : r; });
}

/* ---------- codes, PINs, devices ---------- */

function randomHex_() {
  var s = ''; for (var i = 0; i < 4; i++) s += Utilities.getUuid();
  return hex_(sha_(s));
}
function sha_(v) { return u8_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v)); }
function hmac_(v) { return hex_(u8_(Utilities.computeHmacSha256Signature(v, props_().getProperty('pepper')))); }
function u8_(b) { return Array.prototype.map.call(b, function (x) { return x & 255; }); }
function s8_(b) { return Array.prototype.map.call(b, function (x) { return x > 127 ? x - 256 : x; }); }
function hex_(b) { return b.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
function b64u_(b) { return Utilities.base64EncodeWebSafe(typeof b === 'string' ? b : s8_(b)).replace(/=+$/, ''); }
function unb64u_(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return u8_(Utilities.base64Decode(s)); }

function devices_() {
  var all = props_().getProperties(), out = [];
  Object.keys(all).forEach(function (k) { if (k.indexOf('dev_') === 0) out.push(JSON.parse(all[k])); });
  return out;
}
function getDevice_(id) {
  if (!/^[0-9a-f]{16}$/.test(String(id))) return null;
  var v = props_().getProperty('dev_' + id); return v ? JSON.parse(v) : null;
}
function putDevice_(d) { props_().setProperty('dev_' + d.id, JSON.stringify(d)); }
/** Change one device under the lock, so two calls cannot undo each other. */
function editDevice_(id, fn) {
  return locked_(function () { var d = getDevice_(id); if (!d) fail_('unlinked', 'This phone is not linked any more.'); var r = fn(d); putDevice_(d); return r; });
}

function ping_() { return { ok: 1, linked: devices_().some(function (d) { return d.admin; }) }; }

function makeCode_(info, ms) {
  var n = String(parseInt(randomHex_().slice(0, 12), 16) % 1000000);
  while (n.length < 6) n = '0' + n;
  info.exp = Date.now() + ms;
  props_().setProperty('code_' + hmac_('code' + n), JSON.stringify(info));
  return n;
}
function clearCodes_(test) {
  var p = props_(), all = p.getProperties();
  Object.keys(all).forEach(function (k) { if (k.indexOf('code_') === 0 && test(JSON.parse(all[k]))) p.deleteProperty(k); });
}

/** The super admin proves who they are by opening the vault's own Gmail. */
function adminCode_() {
  return locked_(function () {
    var p = props_(), log = JSON.parse(p.getProperty('mails') || '[]').filter(function (t) { return t > Date.now() - 864e5; });
    if (log.length && log[log.length - 1] > Date.now() - 30000) fail_('wait', 'A code was just sent. Please check the vault’s Gmail.');
    if (log.length >= 10) fail_('wait', 'Too many codes today. Please try again tomorrow.');
    log.push(Date.now()); p.setProperty('mails', JSON.stringify(log));
    clearCodes_(function (c) { return c.admin; });
    var code = makeCode_({ admin: true }, 15 * 60000);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), code + ' is your vault code',
      'Super admin code: ' + code + '\n\nIt works once, for 15 minutes. Never give it to anyone.\nIf you did not ask for it, ignore this mail.');
    return { ok: 1 };
  });
}

function checkPin_(pin) { if (!/^\d{4}$/.test(String(pin))) fail_('pin', 'The PIN must be 4 digits.'); return String(pin); }
function setPin_(d, pin) { d.salt = randomHex_().slice(0, 32); d.pin = hmac_('pin' + d.id + d.salt + checkPin_(pin)); d.fails = 0; }

function link_(r) {
  checkPin_(r.pin);
  return locked_(function () {
    var p = props_(), key = 'code_' + hmac_('code' + String(r.code || '').replace(/\D/g, ''));
    clearCodes_(function (c) { return c.exp < Date.now(); });
    var raw = p.getProperty(key);
    if (!raw) {
      var f = Number(p.getProperty('codeFails') || 0) + 1;
      if (f >= MAX_CODE_FAILS) { clearCodes_(function () { return true; }); f = 0; }
      p.setProperty('codeFails', String(f));
      fail_('code', 'This code is wrong or already used. Ask for a new one.');
    }
    p.deleteProperty(key); p.setProperty('codeFails', '0');
    var c = JSON.parse(raw), secret = randomHex_();
    var d = { id: randomHex_().slice(0, 16), admin: !!c.admin, person: c.person || '', secret: hmac_('dev' + secret), label: text_(r.label, 40) || 'Phone', created: Date.now(), seen: Date.now(), ver: 1, unlock: randomHex_() };
    setPin_(d, r.pin); putDevice_(d);
    return { id: d.id, secret: secret, t: token_(d), unlock: d.unlock };
  });
}

function checkDevice_(r) {
  var d = getDevice_(r.d);
  if (!d || d.secret !== hmac_('dev' + String(r.s))) fail_('unlinked', 'This phone is not linked any more. Ask the super admin for a new code.');
  if (d.blocked) fail_('blocked', d.blocked === 'pin' ? 'Too many wrong PINs. Ask the super admin to unblock this phone.' : 'The super admin has blocked this phone.');
  return d;
}

function pinTry_(id, pin) {
  var res = editDevice_(id, function (d) {
    if (d.blocked) return { blocked: 1 };
    if (d.pin === hmac_('pin' + d.id + d.salt + String(pin))) { d.fails = 0; d.seen = Date.now(); return { d: d }; }
    d.fails = (d.fails || 0) + 1;
    if (d.fails >= MAX_PIN_FAILS) { d.blocked = 'pin'; d.blockedAt = Date.now(); }
    return { left: MAX_PIN_FAILS - d.fails };
  });
  if (res.d) return res.d;
  if (res.blocked || res.left <= 0) fail_('blocked', 'Too many wrong PINs. Ask the super admin to unblock this phone.');
  fail_('wrongpin', 'Wrong PIN. ' + res.left + (res.left === 1 ? ' try' : ' tries') + ' left.', res.left);
}

function login_(r) { var d = checkDevice_(r); d = pinTry_(d.id, r.pin); return { t: token_(d), unlock: d.unlock }; }

function changePin_(r, dev) {
  checkPin_(r.pin); pinTry_(dev.id, r.old);
  return editDevice_(dev.id, function (d) { setPin_(d, r.pin); d.ver++; return { t: token_(d) }; });
}

/** Signed pass, so nothing has to be stored; the device is still checked on every call. */
function token_(d) { var b = d.id + '.' + d.ver + '.' + (Date.now() + SESSION_MS); return b + '.' + hmac_('ses' + b); }
function auth_(t) {
  var m = /^(([0-9a-f]{16})\.(\d+)\.(\d+))\.([0-9a-f]{64})$/.exec(String(t || ''));
  if (!m || hmac_('ses' + m[1]) !== m[5] || Number(m[4]) < Date.now()) fail_('session', 'Please enter your PIN again.');
  var d = getDevice_(m[2]);
  if (!d) fail_('unlinked', 'This phone is not linked any more.');
  if (d.blocked) fail_('blocked', 'This phone is blocked. Ask the super admin.');
  if (d.ver !== Number(m[3])) fail_('session', 'Please enter your PIN again.');
  return d;
}

/* ---------- fingerprint (WebAuthn, checked here) ---------- */

function challenge_(r) {
  var d = checkDevice_(r), c = randomHex_();
  CacheService.getScriptCache().put('ch_' + d.id, c, 300);
  return { c: b64u_(c), cred: d.finger ? d.finger.id : null };
}
function fingerOn_(r, dev) {
  var x = unb64u_(r.x), y = unb64u_(r.y);
  if (x.length !== 32 || y.length !== 32 || !onCurve_(big_(x), big_(y))) fail_('finger', 'Fingerprint could not be set up on this phone.');
  editDevice_(dev.id, function (d) { d.finger = { id: text_(r.id, 600), x: hex_(x), y: hex_(y), origin: text_(r.origin, 200) }; });
  return { ok: 1 };
}
function fingerOff_(r, dev) { editDevice_(dev.id, function (d) { delete d.finger; }); return { ok: 1 }; }
function fingerLogin_(r) {
  var d = checkDevice_(r), cache = CacheService.getScriptCache(), want = cache.get('ch_' + d.id);
  cache.remove('ch_' + d.id);
  if (!d.finger || !want) fail_('finger', 'Please use your PIN.');
  var client = unb64u_(r.client), auth = unb64u_(r.auth);
  var info = JSON.parse(Utilities.newBlob(s8_(client)).getDataAsString());
  var ok = info.type === 'webauthn.get' && info.challenge === b64u_(want) && info.origin === d.finger.origin &&
    hex_(auth.slice(0, 32)) === hex_(sha_(d.finger.origin.replace(/^https?:\/\//, '').replace(/:\d+$/, ''))) &&
    (auth[32] & 5) === 5 &&
    verify_(sha_(s8_(auth.concat(sha_(s8_(client))))), unb64u_(r.sig), big_(d.finger.x), big_(d.finger.y));
  if (!ok) fail_('finger', 'Fingerprint did not match. Please use your PIN.');
  d = editDevice_(d.id, function (x) { x.seen = Date.now(); x.fails = 0; return x; });
  return { t: token_(d), unlock: d.unlock };
}

/* ---------- what each person may see ---------- */

function access_(db, dev) {
  if (dev.admin) return { all: true, download: true };
  var a = db.access[dev.person] || { on: false, sees: [] };
  if (!a.on || !db.people.some(function (p) { return p.id === dev.person; })) fail_('blocked', 'Your access is switched off. Ask the super admin.');
  return { sees: a.sees, download: a.mode !== 'view' };
}
function canSee_(acc, doc) { return acc.all || acc.sees.indexOf(doc.person) >= 0; }

function sync_(r, dev) {
  var db = latest_ || readDb_(), acc = access_(db, dev);
  if (Date.now() - dev.seen > 600000) editDevice_(dev.id, function (d) { d.seen = Date.now(); });
  var out = {
    rev: db.rev, vapid: props_().getProperty('vapidPub'), push: !!dev.push, finger: !!dev.finger,
    me: { person: dev.admin ? (db.people[0] || {}).id || '' : dev.person, admin: dev.admin, download: acc.download },
    people: db.people.filter(function (p) { return acc.all || acc.sees.indexOf(p.id) >= 0 || p.id === dev.person; }),
    types: db.types, countries: db.countries,
    docs: db.docs.filter(function (d) { return canSee_(acc, d); }),
    pins: db.pins[dev.admin ? 'admin' : dev.person] || []
  };
  if (dev.admin) {
    out.access = db.access; out.waiting = db.waiting;
    out.folder = 'https://drive.google.com/drive/folders/' + props_().getProperty('inbox');
    out.devices = devices_().map(function (d) {
      return { id: d.id, person: d.person, admin: d.admin, label: d.label, seen: d.seen, blocked: d.blocked || '', blockedAt: d.blockedAt || 0, me: d.id === dev.id };
    });
  }
  return out;
}

function file_(r, dev) {
  var db = readDb_(), acc = access_(db, dev), id = String(r.id);
  var ok = db.docs.some(function (d) { return canSee_(acc, d) && d.files.some(function (f) { return f.id === id; }); }) ||
    (dev.admin && db.waiting.some(function (w) { return w.file === id; }));
  if (!ok) fail_('denied', 'You cannot open this document.');
  var blob;
  try {
    var f = DriveApp.getFileById(id);
    if (f.isTrashed()) throw 0;
    if (f.getSize() > MAX_FILE) fail_('big', 'This file is too large. Please make it smaller than 20 MB.');
    blob = f.getBlob();
  } catch (e) { if (e && e.vault) throw e; fail_('gone', 'This file is no longer in Google Drive.'); }
  return { mime: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) };
}

function setPins_(r, dev) {
  return change_(function (db) {
    db.pins[dev.admin ? 'admin' : dev.person] = (r.pins || []).slice(0, 30).map(String);
  });
}

/* ---------- super admin: people, access, phones ---------- */

function text_(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n || 100); }
function date_(v) { v = String(v || ''); return /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(new Date(v)) ? v : ''; }
function newId_() { return randomHex_().slice(0, 12); }
function pic_(v) { v = String(v || ''); return v.length < 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(v) ? v : ''; }

function savePeople_(r) {
  return change_(function (db) {
    var seen = {};
    var next = (r.people || []).slice(0, 40).map(function (p) {
      var old = db.people.filter(function (o) { return o.id === p.id; })[0];
      var name = text_(p.name, 40);
      if (!name) fail_('name', 'Please enter a name.');
      if (seen[name.toLowerCase()]) fail_('name', 'Two sections have the same name.');
      seen[name.toLowerCase()] = 1;
      return { id: old ? old.id : newId_(), name: name, shared: !!p.shared, pic: pic_(p.pic), look: Number(p.look) || 0, folder: old ? old.folder : '' };
    });
    db.people.forEach(function (o) {
      if (!next.some(function (p) { return p.id === o.id; })) {
        if (db.docs.some(function (d) { return d.person === o.id; })) fail_('name', o.name + ' still has documents. Move or delete them first.');
        delete db.access[o.id];
        Object.keys(db.access).forEach(function (k) { db.access[k].sees = db.access[k].sees.filter(function (s) { return s !== o.id; }); });
        devices_().forEach(function (d) { if (d.person === o.id) props_().deleteProperty('dev_' + d.id); });
      }
    });
    var root = DriveApp.getFolderById(props_().getProperty('root'));
    next.forEach(function (p) {
      if (!p.folder) p.folder = root.createFolder(fileName_(p.name)).getId();
      else { var f = DriveApp.getFolderById(p.folder); if (f.getName() !== fileName_(p.name)) f.setName(fileName_(p.name)); }
      if (!db.access[p.id]) db.access[p.id] = { on: false, sees: p.shared ? [] : [p.id], mode: 'download' };
    });
    db.people = next;
  });
}

function saveAccess_(r) {
  return change_(function (db) {
    var ids = db.people.map(function (p) { return p.id; }), id = String(r.person);
    if (ids.indexOf(id) < 0) fail_('name', 'This person was not found.');
    db.access[id] = {
      on: !!r.on, mode: r.mode === 'view' ? 'view' : 'download',
      sees: (r.sees || []).filter(function (s) { return ids.indexOf(s) >= 0; })
    };
    if (!r.on) clearCodes_(function (c) { return c.person === id; });
  });
}

function newCode_(r) {
  return change_(function (db) {
    var id = String(r.person), p = db.people.filter(function (x) { return x.id === id; })[0];
    if (!p || p.shared) fail_('name', 'This person was not found.');
    db.access[id].on = true;
    clearCodes_(function (c) { return c.person === id; });
    return { code: makeCode_({ person: id }, 48 * 3600000) };
  });
}

function block_(r, dev) {
  if (r.id === dev.id) fail_('denied', 'You cannot block the phone you are using.');
  editDevice_(String(r.id), function (d) {
    if (r.on) { d.blocked = 'admin'; d.blockedAt = Date.now(); } else { delete d.blocked; delete d.blockedAt; d.fails = 0; }
  });
  return { ok: 1 };
}
function removeDevice_(r, dev) {
  if (r.id === dev.id) fail_('denied', 'You cannot remove the phone you are using.');
  if (getDevice_(r.id)) props_().deleteProperty('dev_' + r.id);
  return { ok: 1 };
}

/* ---------- super admin: types and countries ---------- */

function saveType_(r) {
  return change_(function (db) {
    var t = r.type || {}, old = db.types.filter(function (x) { return x.id === t.id; })[0], name = text_(t.name, 50);
    if (r.remove) {
      if (old && db.docs.some(function (d) { return d.type === old.id; })) fail_('name', 'Some documents use this type.');
      db.types = db.types.filter(function (x) { return x !== old || x.builtin; }); return;
    }
    if (!name) fail_('name', 'Please enter a name.');
    if (db.types.some(function (x) { return x !== old && x.name.toLowerCase() === name.toLowerCase(); })) fail_('name', 'This type is already there.');
    var v = old || { id: newId_(), shape: t.shape === 'card' || t.shape === 'record' ? t.shape : 'page', group: ['id', 'certificate', 'medical'].indexOf(t.group) >= 0 ? t.group : 'id' };
    v.name = name; v.country = text_(t.country, 12);
    v.expiry = !!t.expiry; v.remind = v.expiry ? Math.max(0, Math.min(24, Number(t.remind) || 0)) : 0;
    if (!old) db.types.push(v);
    return { id: v.id };
  });
}
function saveCountry_(r) {
  return change_(function (db) {
    var name = text_(r.name, 40);
    if (!name) fail_('name', 'Please enter a name.');
    if (db.countries.some(function (c) { return c.name.toLowerCase() === name.toLowerCase(); })) fail_('name', 'This country is already there.');
    var id = newId_(); db.countries.push({ id: id, name: name }); return { id: id };
  });
}

/* ---------- super admin: documents ---------- */

function fileName_(s) { return text_(s, 120).replace(/[\\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled'; }
function okMime_(m) { return /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(m); }

function putFile_(r) {
  if (!okMime_(r.mime)) fail_('mime', 'Only photos and PDF files can be added.');
  var blob = Utilities.newBlob(Utilities.base64Decode(r.b64), r.mime, fileName_(r.name));
  if (blob.getBytes().length > MAX_FILE) fail_('big', 'This file is too large. Please make it smaller than 20 MB.');
  return { id: DriveApp.getFolderById(props_().getProperty('uploads')).createFile(blob).getId() };
}

function typeFolder_(person, type) {
  var root = DriveApp.getFolderById(person.folder), it = root.getFoldersByName(fileName_(type.name));
  return it.hasNext() ? it.next() : root.createFolder(fileName_(type.name));
}
/** Several Google Drive requests at the same time, which is much quicker than one after another. */
function drive_(list) {
  var key = 'Bearer ' + ScriptApp.getOAuthToken();
  return UrlFetchApp.fetchAll(list.map(function (q) {
    var o = { url: 'https://www.googleapis.com/drive/v3/files' + q.url, method: q.method || 'get', headers: { Authorization: key }, muteHttpExceptions: true };
    if (q.body) { o.contentType = 'application/json'; o.payload = JSON.stringify(q.body); }
    return o;
  })).map(function (r) {
    if (r.getResponseCode() === 404) fail_('gone', 'A file is no longer in Google Drive. Please add it again.');
    if (r.getResponseCode() >= 300) throw new Error('Drive ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
    return JSON.parse(r.getContentText());
  });
}
function trash_(id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* already gone */ } }

function saveDoc_(r) {
  return change_(function (db) {
    var n = r.doc || {}, old = db.docs.filter(function (d) { return d.id === n.id; })[0];
    var person = db.people.filter(function (p) { return p.id === n.person; })[0], type = db.types.filter(function (t) { return t.id === n.type; })[0];
    if (!person || !type) fail_('name', 'Please choose the person and the type.');
    var wait = db.waiting.filter(function (w) { return w.id === r.waiting; })[0];
    var bank = type.shape === 'none';
    var d = {
      id: /^[0-9a-f]{12}$/.test(n.id) ? n.id : newId_(), person: person.id, type: type.id, country: text_(n.country, 12),
      number: bank ? String(n.number || '').replace(/\D/g, '').slice(-4) : text_(n.number, 60),
      issue: date_(n.issue), expiry: type.expiry ? date_(n.expiry) : '',
      title: text_(n.title, 80), place: text_(n.place, 80), owner: person.shared ? text_(n.owner, 60) : '',
      thumb: pic_(n.thumb), files: [], added: old ? old.added : Date.now(), changed: Date.now()
    };
    // A file may be used only if it was just uploaded, was waiting, or already belongs to this document.
    var uploads = props_().getProperty('uploads'), asked = bank ? [] : (n.files || []).slice(0, 40);
    if (!bank && !asked.length) fail_('name', 'Please add a picture or a PDF.');
    if (asked.length) {
      asked.forEach(function (f) { if (!/^[\w-]{5,100}$/.test(String(f.id))) fail_('denied', 'This file does not belong here.'); });
      var found = drive_([{ url: '?fields=files(id)&q=' + encodeURIComponent("'" + person.folder + "' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder' and name = '" + fileName_(type.name).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'") }]
        .concat(asked.map(function (f) { return { url: '/' + f.id + '?fields=id,mimeType,size,parents' }; })));
      var folder = found[0].files.length ? found[0].files[0].id : typeFolder_(person, type).getId();
      var base = [d.owner || person.name, type.name, d.title].filter(String).join(' - '), pages = 0;
      var moves = asked.map(function (f, i) {
        var id = String(f.id), at = found[i + 1], par = (at.parents || [])[0], mine = old && old.files.some(function (o) { return o.id === id; });
        if (!mine && !(wait && wait.file === id) && par !== uploads) fail_('denied', 'This file does not belong here.');
        var rec = { id: id, mime: at.mimeType, role: ['page', 'original'].indexOf(f.role) >= 0 ? f.role : 'page', size: Number(at.size) || 0 };
        var ext = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/webp': '.webp' }[rec.mime] || '.jpg';
        d.files.push(rec);
        return { method: 'patch', url: '/' + id + '?fields=id' + (par !== folder ? '&addParents=' + folder + (par ? '&removeParents=' + par : '') : ''),
          body: { name: fileName_(base + (rec.role === 'original' ? ' - original' : asked.length > 1 ? ' - ' + (++pages) : '')) + ext } };
      });
      drive_(moves);
    }
    var keep = {}; d.files.forEach(function (f) { keep[f.id] = 1; });
    if (old) old.files.forEach(function (f) { if (!keep[f.id]) trash_(f.id); });
    if (wait) { if (!keep[wait.file]) trash_(wait.file); db.waiting = db.waiting.filter(function (w) { return w !== wait; }); }
    db.docs = db.docs.filter(function (x) { return x.id !== d.id; });
    // The renewed one is safely stored now, so the one it replaces can go.
    if (r.replaces && r.replaces !== d.id) {
      var gone = db.docs.filter(function (x) { return x.id === r.replaces && x.person === d.person && x.type === d.type; })[0];
      if (gone) { drop_(db, gone); Object.keys(db.pins).forEach(function (k) { db.pins[k] = db.pins[k].map(function (p) { return p === gone.id ? d.id : p; }); }); }
    }
    db.docs.push(d);
    return { id: d.id };
  });
}
function drop_(db, d) {
  d.files.forEach(function (f) { trash_(f.id); });
  db.docs = db.docs.filter(function (x) { return x !== d; }); delete db.reminded[d.id];
}
function deleteDoc_(r) {
  return change_(function (db) { var d = db.docs.filter(function (x) { return x.id === r.id; })[0]; if (d) drop_(db, d); });
}

/** Files sent from the phone to be checked later. */
function toWaiting_(r) {
  var id = putFile_(r).id;
  DriveApp.getFileById(id).moveTo(DriveApp.getFolderById(props_().getProperty('inbox')));
  return change_(function (db) {
    if (!db.waiting.some(function (w) { return w.file === id; })) db.waiting.push({ id: newId_(), file: id, name: fileName_(r.name), mime: r.mime, person: '', type: guessType_(db, r.name), src: 'phone', at: Date.now() });
  });
}
function discard_(r) {
  return change_(function (db) {
    var w = db.waiting.filter(function (x) { return x.id === r.id; })[0];
    if (w) { trash_(w.file); db.waiting = db.waiting.filter(function (x) { return x !== w; }); }
  });
}

function guessType_(db, name) {
  var s = String(name).toLowerCase().replace(/[^a-z]+/g, ' ');
  var keys = [['passport', 'passport'], ['emirates|eid|e id', 'emirates-id'], ['visa', 'uae-visa'], ['aadh?aa?r|adhar', 'aadhaar'], ['\\bpan\\b', 'pan'], ['licen[cs]e|driving', 'driving-licence'], ['mulkiya|vehicle|registration', 'vehicle-registration'], ['birth', 'birth-certificate'], ['marriage|nikah', 'marriage-certificate'], ['insurance', 'insurance-card'], ['vaccin', 'vaccination'], ['prescription', 'prescription'], ['report|\\blab\\b', 'medical-report'], ['photo|uniform', 'photo'], ['certificate|school|marks?heet', 'school-certificate']];
  var own = db.types.filter(function (t) { return s.indexOf(t.name.toLowerCase().replace(/[^a-z]+/g, ' ').trim()) >= 0 && t.shape !== 'none'; })[0];
  if (own) return own.id;
  for (var i = 0; i < keys.length; i++) if (new RegExp(keys[i][0]).test(s)) return db.types.some(function (t) { return t.id === keys[i][1]; }) ? keys[i][1] : '';
  return '';
}

/** Finds files the owner dropped straight into Google Drive. */
function scan_() {
  var db = readDb_(), found = [], p = props_();
  function look(folder, person, type) {
    var it = folder.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (okMime_(f.getMimeType())) found.push({ file: f.getId(), name: f.getName(), mime: f.getMimeType(), person: person, type: type });
    }
  }
  look(DriveApp.getFolderById(p.getProperty('inbox')), '', '');
  db.people.forEach(function (x) {
    var folder = DriveApp.getFolderById(x.folder); look(folder, x.id, '');
    var subs = folder.getFolders();
    while (subs.hasNext()) {
      var s = subs.next(), t = db.types.filter(function (y) { return y.shape !== 'none' && fileName_(y.name).toLowerCase() === s.getName().toLowerCase(); })[0];
      look(s, x.id, t ? t.id : guessType_(db, s.getName()));
    }
  });
  var known = function (d) {
    var k = {}; d.docs.forEach(function (x) { x.files.forEach(function (f) { k[f.id] = 1; }); }); d.waiting.forEach(function (w) { k[w.file] = 1; }); return k;
  };
  var k = known(db), here = {}; found.forEach(function (f) { here[f.file] = 1; });
  var fresh = found.some(function (f) { return !k[f.file]; }), stale = db.waiting.some(function (w) { return !here[w.file]; });
  if (!fresh && !stale) return 0;
  return change_(function (d) {
    var now = known(d), n = 0;
    d.waiting = d.waiting.filter(function (w) { return here[w.file] || w.at > Date.now() - 600000; });
    found.forEach(function (f) {
      if (now[f.file]) return;
      d.waiting.push({ id: newId_(), file: f.file, name: text_(f.name, 120), mime: f.mime, person: f.person, type: f.type || guessType_(d, f.name), src: 'drive', at: Date.now() }); n++;
    });
    return n;
  });
}
function scanNow_() { return { found: scan_() }; }

/** Reads the text in a picture with Google Drive's own free text recognition. */
function ocr_(r) {
  if (r.mime !== 'image/jpeg') fail_('mime', 'Only pictures can be read.');
  return { text: readText_(Utilities.newBlob(Utilities.base64Decode(r.b64), 'image/jpeg', 'read.jpg')) };
}
function readText_(blob) {
  var tmp = Drive.Files.create({ name: 'reading (temporary)', mimeType: 'application/vnd.google-apps.document', parents: [props_().getProperty('uploads')] }, blob, { ocrLanguage: 'en', fields: 'id' });
  try {
    return UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + tmp.id + '/export?mimeType=text%2Fplain',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getContentText('UTF-8');
  } finally { Drive.Files.remove(tmp.id); }
}

/** Tells the super admin which parts work, in plain words. */
function health_(r, dev) {
  function t(name, fn) { try { return { name: name, ok: true, note: fn() || '' }; } catch (e) { return { name: name, ok: false, note: text_(e.message || e, 200) }; } }
  return {
    checks: [
      t('Google Drive storage', function () { return Math.round(DriveApp.getStorageUsed() / 1048576) + ' MB used in this Google account'; }),
      t('Reading details from pictures', function () {
        var x = readText_(Utilities.newBlob(Utilities.base64Decode(r.b64), 'image/jpeg', 'test.jpg'));
        if (!/VAULT/i.test(x)) throw new Error('The test picture could not be read.');
      }),
      t('Hourly Drive check and daily reminders', function () { if (ScriptApp.getProjectTriggers().length < 2) throw new Error('The timers are missing.'); }),
      t('Notification to this phone', function () { if (!dev.push) throw new Error('Notifications are not switched on for this phone.'); addNotice_(dev.id, 'This is a test from your vault.'); push_(getDevice_(dev.id)); })
    ]
  };
}

/* ---------- reminders ---------- */

function hourly() { ensureSetup_(); scan_(); }

function daily() {
  ensureSetup_();
  var p = props_();
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), due = [];
  change_(function (db) {
    db.docs.forEach(function (d) {
      var t = db.types.filter(function (x) { return x.id === d.type; })[0];
      if (!d.expiry || !t || !t.remind || db.reminded[d.id] === d.expiry) return;
      if (today < addMonths_(d.expiry, -t.remind)) return;
      db.reminded[d.id] = d.expiry;
      if (d.expiry < today) return;
      var who = db.people.filter(function (x) { return x.id === d.person; })[0], a = db.access[d.person];
      due.push({ person: d.person, own: a && a.on && a.sees.indexOf(d.person) >= 0, text: (d.owner || who.name) + ': ' + t.name + ' expires on ' + niceDate_(d.expiry) });
    });
  });
  if (due.length) {
    devices_().forEach(function (dev) {
      if (dev.blocked || !dev.push) return;
      var mine = due.filter(function (x) { return dev.admin || (x.own && x.person === dev.person); });
      if (!mine.length) return;
      mine.forEach(function (x) { addNotice_(dev.id, x.text); });
      try { push_(getDevice_(dev.id)); } catch (e) { console.error(e); }
    });
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Vault reminder: ' + due.length + (due.length === 1 ? ' document' : ' documents') + ' to renew',
      due.map(function (x) { return x.text; }).join('\n') + '\n\nOpen the vault: ' + APP_URL);
  }
  // Keep yesterday's records as a spare copy, and clear uploads that were never saved.
  var app = DriveApp.getFolderById(p.getProperty('app')), it = app.getFilesByName('records-backup.json'), now = JSON.stringify(readDb_());
  if (it.hasNext()) it.next().setContent(now); else app.createFile('records-backup.json', now, 'application/json');
  var up = DriveApp.getFolderById(p.getProperty('uploads')).getFiles();
  while (up.hasNext()) { var f = up.next(); if (f.getDateCreated().getTime() < Date.now() - 864e5) f.setTrashed(true); }
}

function addMonths_(iso, n) {
  var a = iso.split('-').map(Number), m = a[1] - 1 + n, y = a[0] + Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + Math.min(a[2], last)).slice(-2);
}
function niceDate_(iso) { var a = iso.split('-'); return Number(a[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][a[1] - 1] + ' ' + a[0]; }

/** The message text waits here; the push itself is only a knock on the door. */
function addNotice_(id, text) { editDevice_(id, function (d) { d.notices = (d.notices || []).concat([text]).slice(-10); }); }
function notices_(r) {
  var d = checkDevice_(r);
  return { list: editDevice_(d.id, function (x) { var l = x.notices || []; x.notices = []; return l; }) };
}
function pushOn_(r, dev) {
  var m = /^https:\/\/([^\/:]+)\//.exec(String(r.endpoint));
  if (!m || !/(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(m[1])) fail_('push', 'This browser cannot get notifications.');
  editDevice_(dev.id, function (d) { d.push = String(r.endpoint).slice(0, 1000); });
  return { ok: 1 };
}
function pushOff_(r, dev) { editDevice_(dev.id, function (d) { delete d.push; }); return { ok: 1 }; }
function pushTest_(r, dev) { if (!dev.push) fail_('push', 'Notifications are off.'); addNotice_(dev.id, 'Notifications are working on this phone.'); push_(getDevice_(dev.id)); return { ok: 1 }; }

function push_(d) {
  if (!d || !d.push) return;
  var aud = /^https:\/\/[^\/]+/.exec(d.push)[0];
  var res = UrlFetchApp.fetch(d.push, {
    method: 'post', muteHttpExceptions: true, payload: '',
    headers: { TTL: '604800', Urgency: 'high', Authorization: 'vapid t=' + vapid_(aud) + ', k=' + props_().getProperty('vapidPub') }
  });
  var c = res.getResponseCode();
  if (c === 404 || c === 410) { editDevice_(d.id, function (x) { delete x.push; }); fail_('push', 'Notifications must be switched on again on this phone.'); }
  if (c >= 300) throw new Error('Push service answered ' + c + ' ' + res.getContentText().slice(0, 120));
}
function vapid_(aud) {
  var body = b64u_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP_URL }));
  return body + '.' + b64u_(sign_(sha_(body), big_(props_().getProperty('vapid'))));
}

/* ---------- P-256 signatures (Apps Script has none built in) ---------- */

var P_ = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var N_ = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var B_ = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
var G_ = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];

function mod_(a, m) { var r = a % m; return r < BigInt(0) ? r + m : r; }
function inv_(a, m) {
  var x = mod_(a, m), y = m, u = BigInt(1), v = BigInt(0), q, t;
  while (x > BigInt(1)) { q = y / x; t = y - q * x; y = x; x = t; t = v - q * u; v = u; u = t; }
  return mod_(u, m);
}
function big_(b) { return BigInt('0x' + (typeof b === 'string' ? b : hex_(b))); }
function hex32_(n) { var h = n.toString(16); while (h.length < 64) h = '0' + h; return h; }
function bytes32_(n) { return hex32_(n).match(/../g).map(function (h) { return parseInt(h, 16); }); }
function onCurve_(x, y) { return x < P_ && y < P_ && mod_(y * y - (x * x * x - BigInt(3) * x + B_), P_) === BigInt(0); }

function dbl_(p) {
  var X = p[0], Y = p[1], Z = p[2];
  if (!Z || !Y) return [BigInt(0), BigInt(1), BigInt(0)];
  var z2 = Z * Z % P_, y2 = Y * Y % P_, s = BigInt(4) * X * y2 % P_, m = BigInt(3) * mod_(X - z2, P_) * (X + z2) % P_;
  var x = mod_(m * m - BigInt(2) * s, P_);
  return [x, mod_(m * (s - x) - BigInt(8) * y2 * y2, P_), BigInt(2) * Y * Z % P_];
}
function add_(p, q) {
  if (!p[2]) return q; if (!q[2]) return p;
  var a = p[2] * p[2] % P_, b = q[2] * q[2] % P_, u = p[0] * b % P_, h = mod_(q[0] * a - u, P_);
  var s = p[1] * b % P_ * q[2] % P_, r = mod_(q[1] * a % P_ * p[2] - s, P_);
  if (!h) return r ? [BigInt(0), BigInt(1), BigInt(0)] : dbl_(p);
  var h2 = h * h % P_, h3 = h2 * h % P_, v = u * h2 % P_, x = mod_(r * r - h3 - BigInt(2) * v, P_);
  return [x, mod_(r * (v - x) - s * h3, P_), h * p[2] % P_ * q[2] % P_];
}
function affine_(p) { var i = inv_(p[2], P_), i2 = i * i % P_; return [p[0] * i2 % P_, p[1] * i2 % P_ * i % P_]; }
function mulJ_(k, pt) {
  var r = [BigInt(0), BigInt(1), BigInt(0)], p = [pt[0], pt[1], BigInt(1)], bits = k.toString(2);
  for (var i = 0; i < bits.length; i++) { r = dbl_(r); if (bits[i] === '1') r = add_(r, p); }
  return r;
}
function mul_(k, pt) { return affine_(mulJ_(k, pt)); }
function sign_(hash, d) {
  for (;;) {
    var k = mod_(BigInt('0x' + randomHex_()), N_); if (!k) continue;
    var r = mod_(mul_(k, G_)[0], N_), s = mod_(inv_(k, N_) * (big_(hash) + r * d), N_);
    if (r && s) return bytes32_(r).concat(bytes32_(s));
  }
}
/** sig is the DER form that phones send. */
function verify_(hash, sig, x, y) {
  if (sig[0] !== 48 || sig[2] !== 2) return false;
  var rl = sig[3], r = big_(sig.slice(4, 4 + rl)), at = 4 + rl;
  if (sig[at] !== 2) return false;
  var s = big_(sig.slice(at + 2, at + 2 + sig[at + 1]));
  if (!r || !s || r >= N_ || s >= N_ || !onCurve_(x, y)) return false;
  var w = inv_(s, N_), p = add_(mulJ_(mod_(big_(hash) * w, N_), G_), mulJ_(mod_(r * w, N_), [x, y]));
  return !!p[2] && mod_(affine_(p)[0], N_) === r;
}
