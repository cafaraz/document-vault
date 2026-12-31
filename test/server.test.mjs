import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { load } from './load.mjs';

const b64 = (s) => Buffer.from(s).toString('base64');
const b64u = (b) => Buffer.from(b).toString('base64url');

function vault(hooks) {
  const v = load(hooks); v.s.doGet();
  assert.ok(v.call('adminCode').ok);
  const code = /\d{6}/.exec(v.log.mails[0].subject)[0];
  const ad = v.call('link', { code, pin: '1234', label: 'Admin phone' });
  assert.ok(ad.t);
  v.admin = (a, o) => v.call(a, { t: ad.t, ...o }); v.ad = ad;
  assert.ok(v.admin('savePeople', { people: [{ name: 'Rahman' }, { name: 'Salma' }, { name: 'Adil' }, { name: 'Others', shared: true }] }).ok);
  v.P = Object.fromEntries(v.admin('sync').people.map((p) => [p.name, p.id]));
  v.phone = (name, pin = '1111') => { const c = v.admin('newCode', { person: v.P[name] }); const d = v.call('link', { code: c.code, pin }); assert.ok(d.t, JSON.stringify(d)); return d; };
  v.add = (person, type, extra = {}) => { const f = v.admin('putFile', { name: 'a.jpg', mime: 'image/jpeg', b64: b64('pic' + Math.random()) }); const r = v.admin('saveDoc', { doc: { person: v.P[person], type, country: 'IN', files: [{ id: f.id, role: 'page' }], ...extra }, ...(extra.req || {}) }); assert.ok(r.id, JSON.stringify(r)); return { id: r.id, file: f.id }; };
  return v;
}

test('nothing works without a linked phone', () => {
  const v = load(); v.s.doGet();
  for (const a of ['sync', 'file', 'saveDoc', 'savePeople', 'newCode', 'scan', 'health']) assert.equal(v.call(a).err, 'session');
  assert.equal(v.call('sync', { t: 'aaaaaaaaaaaaaaaa.1.99999999999999.' + '0'.repeat(64) }).err, 'session');
  assert.equal(v.call('constructor').err, 'session');
  assert.equal(v.call('link', { code: '000000', pin: '1111' }).err, 'code');
});

test('admin code goes only to the vault mail, works once', () => {
  const v = load(); const r = v.call('adminCode');
  assert.deepEqual(r, { ok: 1 }); assert.equal(v.log.mails[0].to, 'vault@example.com');
  assert.equal(v.call('adminCode').err, 'wait');
  const code = /\d{6}/.exec(v.log.mails[0].subject)[0];
  assert.ok(v.call('link', { code, pin: '1234' }).t);
  assert.equal(v.call('link', { code, pin: '1234' }).err, 'code');
});

test('guessing codes kills open codes', () => {
  const v = vault(); const c = v.admin('newCode', { person: v.P.Adil });
  for (let i = 0; i < 10; i++) v.call('link', { code: c.code === '000000' ? '000001' : '000000', pin: '1111' });
  assert.equal(v.call('link', { code: c.code, pin: '1111' }).err, 'code');
});

test('each person sees only what the admin allows', () => {
  const v = vault(), a = v.add('Rahman', 'passport', { expiry: '2030-01-01' }), b = v.add('Adil', 'aadhaar'), o = v.add('Others', 'passport', { owner: 'Uncle' });
  const s = v.phone('Salma'), k = v.phone('Adil');
  v.admin('saveAccess', { person: v.P.Salma, on: true, mode: 'download', sees: [v.P.Salma, v.P.Adil] });
  let r = v.call('sync', { t: s.t });
  assert.deepEqual(r.docs.map((d) => d.id), [b.id]); assert.ok(!r.people.some((p) => p.name === 'Rahman' || p.name === 'Others'));
  for (const x of ['access', 'devices', 'waiting', 'folder']) assert.equal(r[x], undefined);
  assert.ok(v.call('file', { t: s.t, id: b.file }).b64);
  assert.equal(v.call('file', { t: s.t, id: a.file }).err, 'denied'); assert.equal(v.call('file', { t: k.t, id: o.file }).err, 'denied');
  assert.equal(v.call('file', { t: s.t, id: v.props.get('db') }).err, 'denied');
  assert.equal(v.call('file', { t: v.ad.t, id: v.props.get('db') }).err, 'denied');
  for (const x of ['saveDoc', 'deleteDoc', 'putFile', 'savePeople', 'saveAccess', 'newCode', 'block', 'scan', 'ocr']) assert.equal(v.call(x, { t: s.t }).err, 'denied');
  v.admin('saveAccess', { person: v.P.Salma, on: true, mode: 'view', sees: [v.P.Salma, v.P.Rahman] });
  r = v.call('sync', { t: s.t }); assert.deepEqual(r.docs.map((d) => d.id), [a.id]); assert.equal(r.me.download, false);
  v.admin('saveAccess', { person: v.P.Salma, on: false, sees: [] }); assert.equal(v.call('sync', { t: s.t }).err, 'blocked');
});

test('wrong PINs lock the phone until the admin unblocks', () => {
  const v = vault(), k = v.phone('Adil');
  for (let i = 4; i > 0; i--) assert.equal(v.call('login', { d: k.id, s: k.secret, pin: '9999' }).left, i);
  assert.equal(v.call('login', { d: k.id, s: k.secret, pin: '9999' }).err, 'blocked');
  assert.equal(v.call('login', { d: k.id, s: k.secret, pin: '1111' }).err, 'blocked');
  assert.equal(v.call('sync', { t: k.t }).err, 'blocked');
  v.admin('block', { id: k.id, on: false }); assert.ok(v.call('login', { d: k.id, s: k.secret, pin: '1111' }).t);
  assert.equal(v.call('login', { d: k.id, s: 'x', pin: '1111' }).err, 'unlinked');
  v.admin('block', { id: k.id, on: true }); assert.equal(v.call('sync', { t: k.t }).err, 'blocked');
  assert.equal(v.admin('block', { id: v.ad.id, on: true }).err, 'denied');
  v.admin('removeDevice', { id: k.id }); assert.equal(v.call('sync', { t: k.t }).err, 'unlinked');
});

test('changing the PIN ends older passes', () => {
  const v = vault(), k = v.phone('Adil');
  assert.equal(v.call('changePin', { t: k.t, old: '2222', pin: '3333' }).err, 'wrongpin');
  const n = v.call('changePin', { t: k.t, old: '1111', pin: '3333' }); assert.ok(n.t);
  assert.equal(v.call('sync', { t: k.t }).err, 'session'); assert.ok(v.call('sync', { t: n.t }).rev);
});

test('documents are filed by person and type; renewed one replaces the old', () => {
  const v = vault(), a = v.add('Rahman', 'passport', { expiry: '2027-01-01' }); const f = v.all.get(a.file);
  assert.equal(f.parent.name, 'Passport'); assert.equal(f.parent.parent.name, 'Rahman'); assert.equal(f.parent.parent.parent.name, 'Minshaf Vault'); assert.equal(f.name, 'Rahman - Passport.jpg');
  v.admin('setPins', { pins: [a.id] });
  const b = v.add('Rahman', 'passport', { expiry: '2037-01-01', req: { replaces: a.id } });
  assert.ok(f.trashed); const s = v.admin('sync'); assert.deepEqual(s.docs.map((d) => d.id), [b.id]); assert.deepEqual(s.pins, [b.id]);
  const other = v.add('Adil', 'passport'); v.add('Rahman', 'passport', { req: { replaces: other.id } }); assert.ok(!v.all.get(other.file).trashed);
  assert.equal(v.admin('saveDoc', { doc: { person: v.P.Adil, type: 'passport', files: [{ id: v.props.get('db') }] } }).err, 'denied');
  assert.equal(v.admin('saveDoc', { doc: { person: v.P.Adil, type: 'passport', files: [] } }).err, 'name');
});

test('bank cards never keep a picture or a full number', () => {
  const v = vault(), f = v.admin('putFile', { name: 'c.jpg', mime: 'image/jpeg', b64: b64('x') });
  v.admin('saveDoc', { doc: { person: v.P.Rahman, type: 'bank-card', number: '4111 1111 1111 1234', title: 'Sample Bank', expiry: '2028-08-31', files: [{ id: f.id }] } });
  const d = v.admin('sync').docs[0]; assert.equal(d.number, '1234'); assert.deepEqual(d.files, []);
});

test('files dropped in Drive wait for a check', () => {
  const v = vault(), root = [...v.all.values()].find((x) => x.name === 'Minshaf Vault'), dir = (p, n) => [...v.all.values()].find((x) => x.kind === 'folder' && x.parent === p && x.name === n);
  const put = (folder, name, mime = 'image/jpeg') => folder.createFile({ getName: () => name, getContentType: () => mime, u8: new Uint8Array([1, 2]) });
  const x = put(dir(root, 'New'), 'scan0001.pdf', 'application/pdf'); put(dir(root, 'New'), 'notes.txt', 'text/plain');
  put(dir(root, 'Adil').createFolder('Emirates ID'), 'img.jpg');
  v.s.hourly(); v.s.hourly();
  let w = v.admin('sync').waiting; assert.equal(w.length, 2);
  assert.deepEqual([w[1].person, w[1].type], [v.P.Adil, 'emirates-id']);
  const r = v.admin('saveDoc', { waiting: w[0].id, doc: { person: v.P.Salma, type: 'birth-certificate', files: [{ id: x.getId(), role: 'original' }] } }); assert.ok(r.id, JSON.stringify(r));
  assert.equal(x.parent.name, 'Birth certificate');
  v.s.hourly(); w = v.admin('sync').waiting; assert.equal(w.length, 1);
  v.admin('discard', { id: w[0].id }); v.s.hourly(); assert.equal(v.admin('sync').waiting.length, 0);
});

test('reminders: 6 months for passport, 2 for others, once, to admin and owner', () => {
  let day = '2026-07-01'; const v = vault({ today: () => day }), k = v.phone('Adil'), s = v.phone('Salma');
  const E = (n) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n });
  v.admin('pushOn', E('admin')); v.call('pushOn', { t: k.t, ...E('adil') }); v.call('pushOn', { t: s.t, ...E('salma') });
  assert.equal(v.call('pushOn', { t: s.t, endpoint: 'https://evil.example/x' }).err, 'push');
  v.add('Adil', 'passport', { expiry: '2027-01-02' }); v.add('Adil', 'emirates-id', { expiry: '2026-10-15' }); v.add('Others', 'passport', { owner: 'Uncle', expiry: '2020-01-01' });
  v.s.daily(); assert.equal(v.log.pushes.length, 0);
  day = '2026-07-02'; v.s.daily(); v.s.daily();
  assert.deepEqual(v.log.pushes.map((p) => p.url.split('/').pop()).sort(), ['adil', 'admin']);
  assert.deepEqual(v.call('notices', { d: k.id, s: k.secret }).list, ['Adil: Passport expires on 2 Jan 2027']);
  assert.deepEqual(v.call('notices', { d: k.id, s: k.secret }).list, []);
  day = '2026-08-15'; v.s.daily(); assert.equal(v.log.pushes.length, 4);
  assert.equal(v.s.addMonths_('2027-08-31', -6), '2027-02-28');
});

test('signatures agree with a standard library', async () => {
  const v = vault({}), jwt = v.s.vapid_('https://fcm.googleapis.com').split('.'), pub = Buffer.from(v.props.get('vapidPub'), 'base64url');
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(jwt[0] + '.' + jwt[1]), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(jwt[2], 'base64url')));
  for (let i = 0; i < 20; i++) {
    const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), j = kp.publicKey.export({ format: 'jwk' }), m = crypto.randomBytes(50);
    const sig = crypto.sign('sha256', m, kp.privateKey), x = v.s.big_([...Buffer.from(j.x, 'base64url')]), y = v.s.big_([...Buffer.from(j.y, 'base64url')]), h = [...crypto.createHash('sha256').update(m).digest()];
    assert.ok(v.s.verify_(h, [...sig], x, y)); h[3] ^= 1; assert.ok(!v.s.verify_(h, [...sig], x, y));
  }
});

test('fingerprint is checked by the server and a challenge works once', () => {
  const v = vault(), k = v.phone('Adil'), kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), j = kp.publicKey.export({ format: 'jwk' }), origin = 'https://demo.example';
  v.call('fingerOn', { t: k.t, id: 'abc', x: j.x, y: j.y, origin });
  const go = (flags, o = origin, chal) => {
    const c = chal || v.call('challenge', { d: k.id, s: k.secret }).c, client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: c, origin: o }));
    const auth = Buffer.concat([crypto.createHash('sha256').update('demo.example').digest(), Buffer.from([flags, 0, 0, 0, 0])]);
    const sig = crypto.sign('sha256', Buffer.concat([auth, crypto.createHash('sha256').update(client).digest()]), kp.privateKey);
    return [v.call('fingerLogin', { d: k.id, s: k.secret, client: b64u(client), auth: b64u(auth), sig: b64u(sig) }), c];
  };
  const [ok, c] = go(5); assert.ok(ok.t, JSON.stringify(ok));
  assert.equal(go(5, origin, c)[0].err, 'finger'); assert.equal(go(1)[0].err, 'finger'); assert.equal(go(5, 'https://evil.example')[0].err, 'finger');
});
