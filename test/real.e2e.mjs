// The real app path: linked phones, offline, members, fingerprint. The server code runs here in place of Google.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs'; import { load } from './load.mjs'; import { PDFDocument } from 'pdf-lib';
const srv = http.createServer((q, r) => { const f = 'docs' + (q.url.split(/[?#]/)[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png' }[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8124);
let ocr = ''; const v = load({ ocr: (x) => (x.getName() === 'test.jpg' ? 'VAULT' : ocr) }); v.s.doGet();
v.admin0 = () => JSON.parse(new TextDecoder().decode(v.all.get(v.props.get('db')).bytes));
const SID = 'SAMPLEDEPLOYMENTID1234567890', base = 'http://localhost:8124/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let step = ''; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
async function phone(name) {
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true }), p = await c.newPage(); p.setDefaultTimeout(8000); let off = false;
  await c.route('https://script.google.com/**', (r) => { if (off) return r.abort(); const out = v.s.doPost({ postData: { contents: r.request().postData() } }).s; r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: out }); });
  p.on('pageerror', (e) => { console.log(name, step, 'PAGEERR', e.message); process.exitCode = 1; }); p.on('console', (m) => m.type() === 'error' && !/ERR_FAILED|ERR_INTERNET/.test(m.text()) && console.log(name, step, m.text()));
  p.pin = async (s) => { for (const k of s) { await p.waitForTimeout(40); await p.keyboard.press(k); } await p.waitForTimeout(150); }; p.v = (s) => p.locator(s).locator('visible=true'); p.shot = (n) => p.screenshot({ path: `/tmp/shots/r-${n}.png` }); p.off = async (x) => { off = x; await c.setOffline(x); };
  return p;
}
const a = await phone('admin'), m = await phone('member');
try {
  step = 'link admin'; await a.goto(`${base}#s=${SID}&admin=1`); await a.getByText('Send me the code').click(); await a.getByLabel('One-time code').fill(/\d{6}/.exec((await a.waitForTimeout(300), v.log.mails[0].subject))[0]); await a.getByText('Continue').click();
  await a.pin('1111'); ok(await a.getByText('too easy').count(), 'easy PIN refused'); await a.pin('7391'); await a.pin('7391'); await a.getByText('Who is in the family?').waitFor();
  await a.locator('.field input').nth(0).fill('Rahman'); await a.locator('.field input').nth(1).fill('Salma'); await a.getByText('Done').click(); await a.getByText('Welcome, Rahman').waitFor(); await a.shot('welcome'); await a.v('.sheet button:has-text("Done")').click();
  ok(await a.v('.pc').count() === 3, 'three sections made'); ok(!(await a.evaluate(() => location.href)).includes('#'), 'code removed from address');

  step = 'camera photo';
  const mk = (kind) => a.evaluate(async (k) => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1500; c.height = 1100; x.fillStyle = '#6b4a34'; x.fillRect(0, 0, 1500, 1100); x.translate(750, 550); x.rotate(-0.07); x.fillStyle = k === 'back' ? '#dde8f0' : '#eef3f7'; x.fillRect(-506, -319, 1012, 638); x.fillStyle = '#0B2A5B'; x.fillRect(-480, -290, 960, 80); x.font = '60px sans-serif'; x.fillText(k, -300, 50); return c.toDataURL('image/jpeg', .9).split(',')[1]; }, kind);
  const J = async (k, n) => ({ name: n || k + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await mk(k), 'base64') });
  ocr = 'United Arab Emirates\nResident Identity Card\nID Number 784-1990-7654321-6\nName: Salma Sample\nDate of Birth: 01/02/1990\nIssuing Date: 28/12/2026\nExpiry Date: 27/12/2028';
  await a.v('.nav button').nth(1).click(); await a.locator('input[type=file]').nth(1).setInputFiles([await J('front'), await J('back')]); await a.getByText('One document').click(); await a.getByText('Reading the details').first().waitFor(); await a.getByText('Reading the details').first().waitFor({ state: 'detached' }); await a.waitForTimeout(500); await a.shot('photo-check');
  ok(await a.v('.pg').count() === 2, 'front and back'); ok(await a.getByLabel('Person').inputValue() !== '' && await a.getByLabel('Number').inputValue() === '784-1990-7654321-6', 'details filled');
  await a.v('.pg').first().click(); await a.waitForTimeout(300); await a.shot('photo-crop'); await a.v('button:has-text("Turn")').click(); await a.waitForTimeout(200); await a.shot('photo-turned'); for (let i = 0; i < 3; i++) await a.v('button:has-text("Turn")').click(); await a.v('button:has-text("Done")').click();
  await a.getByText('OK, save').click(); await a.getByText('Saved', { exact: true }).waitFor(); await a.waitForTimeout(300);
  let doc = v.admin0().docs[0]; ok(doc.files.length === 2 && doc.type === 'emirates-id' && doc.expiry === '2028-12-27', 'saved with two sides'); const f0 = v.all.get(doc.files[0].id); ok(f0.parent.name === 'Emirates ID' && f0.parent.parent.name === 'Salma', 'filed in Drive as Salma / Emirates ID');

  step = 'pdf'; const pdf = await PDFDocument.create(); pdf.addPage([595, 842]).drawText('Hello'); pdf.addPage([595, 842]).drawText('Two'); ocr = 'Some letter'; const before = Buffer.from(await pdf.save());
  await a.v('.nav button').nth(1).click(); await a.locator('input[type=file]').nth(1).setInputFiles({ name: 'cert.pdf', mimeType: 'application/pdf', buffer: before }); await a.waitForTimeout(1500); await a.getByLabel('Document type').selectOption({ label: 'School certificate' }); await a.getByLabel('Person').selectOption({ label: 'Rahman' }); await a.getByText('OK, save').click(); await a.getByText('Saved', { exact: true }).last().waitFor(); await a.waitForTimeout(400);
  doc = v.admin0().docs.find((d) => d.type === 'school-certificate'); ok(doc && Buffer.compare(Buffer.from(v.all.get(doc.files[0].id).bytes), before) === 0, 'PDF kept exactly as given');
  await a.getByText('Rahman').first().click(); await a.v('.row').first().click(); await a.v('.view img').nth(1).waitFor(); ok(true, 'both PDF pages shown'); await a.goBack(); await a.goBack();

  step = 'bank'; await a.v('.nav button').nth(1).click(); await a.v('.big:has-text("Bank card")').click(); ok(!(await a.v('.scr:not(.hide) .pages').count()), 'no picture box for bank cards'); await a.getByLabel('Person').selectOption({ label: 'Rahman' }); await a.getByLabel('Bank name').fill('Sample Bank'); await a.getByLabel('Last 4').pressSequentially('12345'); await a.getByLabel('Expires').fill('2029-05'); await a.shot('bank'); await a.getByText('OK, save').click(); await a.waitForTimeout(700); doc = v.admin0().docs.find((d) => d.type === 'bank-card'); ok(doc && doc.number === '1234' && doc.expiry === '2029-05-31', 'bank card saved: ' + JSON.stringify(doc && [doc.number, doc.expiry]));

  step = 'several'; await a.v('.nav button').nth(1).click(); await a.locator('input[type=file]').nth(1).setInputFiles([await J('x', 'passport 1.jpg'), await J('y', 'pan.jpg')]); await a.getByText('Different documents').click(); await a.getByText('2 files ready').waitFor(); ok(v.admin0().waiting.length === 2, 'two files waiting');

  step = 'member'; await a.v('.nav button').nth(3).click(); await a.v('.row').nth(1).click(); await a.getByText('Can use the app').click(); await a.waitForTimeout(300); await a.getByText('New code for a phone').click(); const code = (await a.v('.codebox b').innerText()).replace(/\s/g, '');
  await m.goto(`${base}#s=${SID}&c=${code}`); await m.pin('8264'); await m.pin('8264'); await m.getByText('Welcome, Salma').waitFor(); await m.v('.sheet button:has-text("Done")').click(); await m.waitForTimeout(600); await m.shot('member-home');
  ok(await m.v('.pc').count() === 1 && !(await m.getByText('Rahman').count()) && !(await m.v('.nav button:has-text("Add")').count()), 'member sees only their own, cannot add');

  step = 'offline'; await m.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready); await m.waitForTimeout(1200); await m.off(true); await m.goto(base); await m.pin('8264'); await m.getByText('Salma').first().waitFor(); await m.v('.pc').click(); await m.v('.row').first().click(); await m.v('.view img').nth(1).waitFor(); await m.shot('offline'); ok(true, 'offline: opens with PIN and shows the card');
  const [d] = await Promise.all([m.waitForEvent('download'), m.v('.foot button:has-text("PDF")').click()]); ok(/Salma Emirates ID.pdf/.test(d.suggestedFilename()), 'offline: makes the PDF');
  await m.goto(base); await m.pin('0001'); await m.waitForTimeout(500); ok(await m.getByText('Wrong PIN').count(), 'offline: wrong PIN refused');
  const raw = await m.evaluate(() => new Promise((ok) => { const r = indexedDB.open('vault'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAll(); q.onsuccess = () => ok(q.result.map((x) => { try { return x && x.ct ? new TextDecoder('latin1').decode(x.ct) : JSON.stringify(x); } catch { return ''; } }).join()); }; })); ok(!raw.includes('784-1990') && !raw.includes('8264'), 'nothing readable stored on the phone');
  await m.off(false);

  step = 'view only'; await a.getByText('Can download and share').click(); await a.waitForTimeout(400); await m.goto(base); await m.pin('8264'); await m.v('.pc').waitFor(); await m.waitForTimeout(600); await m.v('.pc').click(); await m.v('.row').first().click(); await m.v('.view img').first().waitFor(); ok(!(await m.v('.foot').count()), 'view only: no save or share'); await m.shot('viewonly');

  step = 'finger'; const cdp = await m.context().newCDPSession(m); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
  await m.goBack(); await m.goBack(); await m.v('.nav button').last().click(); await m.getByText('Open with fingerprint').click(); await m.getByText('Fingerprint is on').waitFor(); await m.getByText('Lock now').click(); await m.getByLabel('Use fingerprint').click(); await m.v('.pc').waitFor(); ok(true, 'opens with fingerprint'); await m.waitForTimeout(500);
  await m.v('.nav button').last().click(); await m.getByText('Lock now').click(); await m.off(true); await m.getByLabel('Use fingerprint').click(); await m.v('.pc').waitFor(); ok(true, 'fingerprint works offline where the phone supports it'); await m.off(false); await m.getByText('Tap here to refresh').click(); await m.getByLabel('Use fingerprint').click(); await m.v('.pc').waitFor();

  step = 'change pin'; await m.v('.nav button').last().click(); await m.getByText('Change PIN').click(); await m.pin('8264'); await m.pin('5937'); await m.pin('5937'); await m.getByText('PIN changed').waitFor(); await m.getByText('Lock now').click(); await m.pin('8264'); await m.waitForTimeout(500); ok(await m.getByText('4 tries left').count(), 'old PIN refused'); await m.pin('5937'); await m.v('.pc').waitFor(); ok(true, 'new PIN works');

  step = 'block'; await a.goBack(); await a.v('.row button:has-text("Block")').first().click(); await a.v('.sheet button:has-text("Block")').click(); await a.getByText('Blocked', { exact: true }).waitFor(); await m.goto(base); await m.pin('5937'); await m.getByText('has blocked this phone').waitFor(); await m.waitForTimeout(300); const left = await m.evaluate(() => new Promise((ok) => { const r = indexedDB.open('vault'); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').count(); q.onsuccess = () => ok(q.result); }; })); ok(left === 0, 'blocked phone clears its copies'); await m.shot('blocked');
} catch (e) { ok(false, step + ': ' + e.message.split('\n').slice(0, 5).join(' | ')); await a.shot('fail-a'); await m.shot('fail-m'); }
await b.close(); srv.close();
