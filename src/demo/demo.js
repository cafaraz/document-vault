// The sample vault: the real server code, running in the browser on made-up data.
import { makeGoogle } from './gas.js';
import server from '../../server/Code.gs';
import { thumb } from '../imaging.js';
import { isoOf, nice } from '../util.js';

const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoOf(d); };
const dmy = (s) => s.split('-').reverse().join('/');
function draw(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
function card(title, lines, tint, back) {
  return draw(1012, 638, (x, w, h) => {
    x.fillStyle = tint; x.fillRect(0, 0, w, h); x.fillStyle = '#ffffff99'; x.fillRect(24, 24, w - 48, h - 48); x.fillStyle = '#0B2A5B'; x.fillRect(24, 24, w - 48, 90);
    x.fillStyle = '#fff'; x.font = '700 40px sans-serif'; x.fillText(title, 50, 84);
    if (back) { x.fillStyle = '#26364f'; x.font = '30px monospace'; lines.forEach((l, i) => x.fillText(l, 60, 440 + i * 46)); } else {
      x.fillStyle = '#BFE3FB'; x.fillRect(60, 160, 250, 310); x.fillStyle = '#1767B1'; x.beginPath(); x.arc(185, 270, 62, 0, 7); x.fill(); x.beginPath(); x.ellipse(185, 470, 105, 110, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#26364f'; lines.forEach((l, i) => { x.font = '24px sans-serif'; x.fillText(l[0], 350, 180 + i * 84); x.font = '700 34px sans-serif'; x.fillText(l[1], 350, 218 + i * 84); });
    }
    x.save(); x.translate(w / 2, h / 2 + 40); x.rotate(-0.22); x.font = '800 120px sans-serif'; x.textAlign = 'center'; x.fillStyle = '#0B2A5B26'; x.fillText('SAMPLE', 0, 40); x.restore();
  });
}
const page = (title, lines) => draw(1000, 1414, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1767B1'; x.lineWidth = 6; x.strokeRect(40, 40, w - 80, h - 80); x.fillStyle = '#0B2A5B'; x.font = '700 52px sans-serif'; x.textAlign = 'center'; x.fillText(title, w / 2, 190); x.fillStyle = '#26364f'; x.font = '34px sans-serif'; lines.forEach((l, i) => x.fillText(l, w / 2, 330 + i * 74)); x.fillStyle = '#0B2A5B22'; x.font = '800 170px sans-serif'; x.translate(w / 2, h * 0.66); x.rotate(-0.4); x.fillText('SAMPLE', 0, 0); });
const face = (bg, shirt) => draw(700, 900, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 700, 900); x.fillStyle = shirt; x.beginPath(); x.ellipse(350, 900, 270, 260, 0, Math.PI, 0); x.fill(); x.fillStyle = '#C98F69'; x.fillRect(295, 560, 110, 120); x.fillStyle = '#D9A27C'; x.beginPath(); x.ellipse(350, 420, 135, 175, 0, 0, 7); x.fill(); x.fillStyle = '#2A1D1A'; x.beginPath(); x.ellipse(350, 310, 145, 100, 0, Math.PI, 0); x.fill(); });
/** A photo of a sample card lying on a table, for trying the camera path. */
export const onTable = (c) => draw(1500, 1100, (x) => { x.fillStyle = '#6b4a34'; x.fillRect(0, 0, 1500, 1100); x.translate(750, 550); x.rotate(-0.06); x.drawImage(c, -506, -319); });
export const twoOnA4 = (a, b) => draw(1654, 2339, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 1654, 2339); x.drawImage(a, 320, 300); x.drawImage(b, 320, 1200); });
const jpg = async (c) => { await new Promise((r) => setTimeout(r)); return c.toDataURL('image/jpeg', 0.88).split(',')[1]; };

export const samples = { card, page, face, inDays };
export async function makeDemo() {
  const newId = { number: '784-1990-7654321-6', issue: inDays(-2), expiry: inDays(728) };
  const env = makeGoogle({ ocr: (b) => (b && b.getName() === 'test.jpg' ? 'VAULT TEST' : window.sampleText !== undefined ? window.sampleText : `United Arab Emirates\nResident Identity Card\nID Number / ${newId.number}\nName: Salma Sample\nDate of Birth: 01/02/1990\nIssuing Date: ${dmy(newId.issue)}\nExpiry Date: ${dmy(newId.expiry)}`) });
  const s = server(env.g), call = (b) => { const r = JSON.parse(s.doPost({ postData: { contents: JSON.stringify(b) } }).s); return r; };
  s.doGet(); call({ a: 'adminCode' }); let code = /\d{6}/.exec(env.log.mails[0].subject)[0];
  const t = call({ a: 'link', code, pin: '1234', label: 'Sample phone' }), ad = (a, o) => { const r = call({ a, t: t.t, ...o }); if (r.err) throw new Error(r.msg); return r; };
  ad('savePeople', { people: [{ name: 'Rahman', look: 0 }, { name: 'Salma', look: 1 }, { name: 'Adil', look: 2 }, { name: 'Hana', look: 3 }, { name: 'Others', shared: true }] });
  const P = Object.fromEntries(ad('sync').people.map((p) => [p.name, p.id]));
  const add = async (who, type, country, o, ...pics) => { const files = []; for (const c of pics) files.push({ id: ad('putFile', { name: 'x', mime: 'image/jpeg', b64: await jpg(c) }).id, role: 'page' }); return ad('saveDoc', { doc: { person: P[who], type, country, files, ...o } }).id; };
  const idc = (title, who, no, exp, tint) => [card(title, [['Name', who + ' Sample'], ['Number', no], ['Expiry date', exp ? nice(exp) : 'None']], tint), card(title, ['SAMPLE<<NOT<A<REAL<CARD<<<<<<', 'SAMPLE<<<<<<<<<<<<<<<<<<<<<<<<'], tint, true)];
  const pp = (who, no, exp) => card('SAMPLE PASSPORT', [['Name', who + ' Sample'], ['Passport no.', no], ['Expiry date', nice(exp)]], '#d6e6f5');
  const pins = [];
  for (const [who, no, d] of [['Rahman', 'SAMPLE-P01', 134], ['Salma', 'SAMPLE-P02', 1706], ['Adil', 'SAMPLE-P03', 1115], ['Hana', 'SAMPLE-P04', -21]]) { const id = await add(who, 'passport', 'IN', { number: no, issue: inDays(d - 3652), expiry: inDays(d) }, pp(who, no, inDays(d))); if (who === 'Rahman' || who === 'Hana') pins.push(id); }
  for (const [who, no, d] of [['Rahman', 'SAMPLE-E01', 324], ['Salma', 'SAMPLE-E02', 42], ['Adil', 'SAMPLE-E03', 500], ['Hana', 'SAMPLE-E04', 610]]) { const id = await add(who, 'emirates-id', 'AE', { number: no, issue: inDays(d - 730), expiry: inDays(d) }, ...idc('SAMPLE IDENTITY CARD', who, no, inDays(d), '#cfe3ea')); if (who === 'Rahman') pins.unshift(id); }
  for (const [who, no] of [['Rahman', 'SAMPLE-A01'], ['Hana', 'SAMPLE-A04']]) await add(who, 'aadhaar', 'IN', { number: no }, ...idc('SAMPLE ID (INDIA)', who, no, '', '#f7e3cf'));
  await add('Rahman', 'pan', 'IN', { number: 'SAMPLE-N01' }, idc('SAMPLE TAX CARD', 'Rahman', 'SAMPLE-N01', '', '#cfe0f2')[0]);
  await add('Rahman', 'driving-licence', 'AE', { number: 'SAMPLE-D01', issue: inDays(-1000), expiry: inDays(797) }, ...idc('SAMPLE DRIVING LICENCE', 'Rahman', 'SAMPLE-D01', inDays(797), '#e6dcf2'));
  await add('Rahman', 'bank-card', 'AE', { title: 'Sample Bank', number: '0000', expiry: '2028-08-31' });
  await add('Adil', 'school-certificate', 'IN', { title: 'Grade 10', issue: inDays(-560) }, page('SAMPLE CERTIFICATE', ['This is a made-up school certificate', 'for Adil Sample', 'Grade 10']));
  await add('Salma', 'medical-report', 'AE', { title: 'Blood test', place: 'Sample Clinic', issue: inDays(-40) }, page('SAMPLE LAB REPORT', ['Salma Sample', 'Sample Clinic', 'All values are made up']));
  for (const [title, bg, shirt] of [['School uniform', '#dfeaf5', '#0B2A5B'], ['Passport size', '#ffffff', '#D9822B']]) { const f = face(bg, shirt); await add('Hana', 'photo', '', { title, thumb: thumb(f) }, f); }
  await add('Others', 'passport', 'IN', { owner: 'Uncle Sample', number: 'SAMPLE-P09', issue: inDays(-1500), expiry: inDays(2150) }, pp('Uncle', 'SAMPLE-P09', inDays(2150)));
  ad('setPins', { pins });
  const inbox = [...env.all.values()].find((f) => f.name === 'New'), a = idc('SAMPLE IDENTITY CARD', 'Salma', newId.number, newId.expiry, '#cfe3ea');
  const raw = atob(await jpg(twoOnA4(...a))); inbox.createFile({ getName: () => 'emirates id salma new.jpg', getContentType: () => 'image/jpeg', u8: Uint8Array.from(raw, (c) => c.charCodeAt(0)) }); s.hourly();
  ad('newCode', { person: P.Salma }); ad('saveAccess', { person: P.Salma, on: true, mode: 'download', sees: [P.Salma, P.Adil, P.Hana] });
  const c2 = ad('newCode', { person: P.Salma }).code; call({ a: 'link', code: c2, pin: '2580', label: 'Android phone' });
  env.log.mails.length = 0; ad('sync'); const left = env.props.get('mails'); if (left) env.props.delete('mails');
  call({ a: 'adminCode' }); code = /\d{6}/.exec(env.log.mails[0].subject)[0]; env.props.delete('dev_' + t.id);
  return { call, code, env, P };
}
