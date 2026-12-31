// Turns the text found in a picture into document details. Everything here is a
// suggestion: the super admin checks it before it is saved.
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const p2 = (n) => String(n).padStart(2, '0');
function iso(y, m, d) {
  y = +y; m = +m; d = +d; if (y < 100) y += y > 60 ? 1900 : 2000;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return '';
  return `${y}-${p2(m)}-${p2(d)}`;
}

export function findDates(text) {
  const out = []; let m;
  const add = (v) => { if (v) out.push({ date: v, at: m.index, end: m.index + m[0].length }); };
  const a = /(?<!\d)(\d{1,2})\s?[\/.\-]\s?(\d{1,2})\s?[\/.\-]\s?(\d{4}|\d{2})(?!\d)/g; while ((m = a.exec(text))) add(iso(m[3], m[2], m[1]));
  const b = /(?<!\d)(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?!\d)/g; while ((m = b.exec(text))) add(iso(m[1], m[2], m[3]));
  const c = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.,]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-\/.,]*(\d{4})/gi; while ((m = c.exec(text))) add(iso(m[3], MON[m[2].toLowerCase()], m[1]));
  return out.sort((x, y) => x.at - y.at);
}

const val = (c) => (c === '<' ? 0 : /\d/.test(c) ? +c : c.charCodeAt(0) - 55);
const check = (s) => String([...s].reduce((t, c, i) => t + val(c) * [7, 3, 1][i % 3], 0) % 10);
const digits = (s) => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
const mrzDate = (s, future) => { let y = +s.slice(0, 2); y += future ? 2000 : y > new Date().getFullYear() % 100 ? 1900 : 2000; return iso(y, s.slice(2, 4), s.slice(4, 6)); };

/** The machine-readable lines at the foot of a passport or the back of an Emirates ID. */
export function readMrz(text) {
  const L = text.toUpperCase().split(/\n/).map((l) => l.replace(/[«‹]/g, '<').replace(/\s/g, '')).filter((l) => /^[A-Z0-9<]{20,}$/.test(l));
  for (const l of L) {
    const m = /^([A-Z0-9<]{9})([0-9OQDILSBZ<])([A-Z]{3})([0-9OQDILSBZ]{6})([0-9OQDILSBZ])([MFX<])([0-9OQDILSBZ]{6})([0-9OQDILSBZ])/.exec(l);
    if (!m) continue;
    let no = m[1]; const dob = digits(m[4]), exp = digits(m[7]);
    if (check(no) !== digits(m[2])) { const fixed = no[0] + digits(no.slice(1)); if (check(fixed) === digits(m[2])) no = fixed; }
    return { kind: 'passport', number: no.replace(/</g, ''), dob: mrzDate(dob), expiry: mrzDate(exp, true), nation: m[3], sure: check(no) === digits(m[2]) && check(exp) === digits(m[8]) };
  }
  const i = L.findIndex((l) => /^I[A-Z<]ARE/.test(l));
  if (i >= 0) {
    const id = /784\d{12}/.exec(digits(L[i].slice(5)));
    for (const l of L.slice(i + 1)) {
      const m = /^([0-9OQDILSBZ]{6})([0-9OQDILSBZ])([MFX<])([0-9OQDILSBZ]{6})([0-9OQDILSBZ])/.exec(l);
      if (m) { const exp = digits(m[4]); return { kind: 'emirates-id', number: id ? eid(id[0]) : '', dob: mrzDate(digits(m[1])), expiry: mrzDate(exp, true), sure: check(exp) === digits(m[5]) && !!id && luhn(id[0]) }; }
    }
  }
  return null;
}
const eid = (s) => `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7, 14)}-${s.slice(14)}`;
export const luhn = (s) => [...s].reverse().reduce((t, c, i) => { let n = +c; if (i % 2) { n *= 2; if (n > 9) n -= 9; } return t + n; }, 0) % 10 === 0;
const D = [], PERM = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4]];
for (let i = 0; i < 10; i++) { D[i] = []; for (let j = 0; j < 10; j++) D[i][j] = i < 5 ? (j < 5 ? (i + j) % 5 : ((i + j) % 5) + 5) : (j < 5 ? ((i - j) % 5) + 5 : (i - j + 5) % 5); }
for (let i = 2; i < 8; i++) PERM[i] = PERM[i - 1].map((x) => PERM[1][x]);
export const verhoeff = (s) => [...s].reverse().reduce((c, d, i) => D[c][PERM[i % 8][+d]], 0) === 0;

const KINDS = [
  ['aadhaar', /aadhaar|unique identification|uidai/i], ['pan', /income tax department|permanent account number/i],
  ['vehicle-registration', /vehicle licen[cs]e|registration card|mulkiya|chassis|certificate of registration/i],
  ['driving-licence', /driving licen[cs]e/i],
  ['emirates-id', /\b784[\s-]?\d{4}[\s-]?\d{7}[\s-]?\d\b|resident identity card|identity card|id number\s*[:\/]?\s*784|federal authority/i],
  ['uae-visa', /\b(residence|entry permit|visa)\b/i],
  ['insurance-card', /insurance|policy no|member id|\btpa\b/i],
  ['birth-certificate', /birth certificate|certificate of birth/i], ['marriage-certificate', /marriage certificate|certificate of marriage|marriage contract/i],
  ['vaccination', /vaccin|immuni[sz]ation/i], ['prescription', /prescription|\brx\b/i], ['medical-report', /laborator|diagnos|test report|radiology|patient/i],
  ['school-certificate', /certificate|school|university|board of|mark\s?sheet/i], ['passport', /passport/i]
];

function near(text, dates, re) {
  const m = re.exec(text); if (!m) return '';
  const end = m.index + m[0].length;
  const d = dates.find((x) => x.at >= end - 2 && x.at - end < 45); return d ? d.date : '';
}

export function readDetails(text, { types = [], people = [], type = '' } = {}) {
  const t = String(text || ''), out = { type: '', person: '', number: '', issue: '', expiry: '', unsure: [] };
  const mrz = readMrz(t), dates = findDates(t), has = (id) => types.some((x) => x.id === id);
  const passportPage = mrz && mrz.kind === 'passport';
  let kind = passportPage ? 'passport' : mrz ? 'emirates-id' : (KINDS.find((k) => k[1].test(t)) || [''])[0];
  if (!mrz && /(republic of india|passport no)/i.test(t) && /passport/i.test(t) && !/visa|residence/i.test(t)) kind = 'passport';
  const own = types.find((x) => !x.builtin && x.name.length > 3 && t.toLowerCase().includes(x.name.toLowerCase()));
  if (own) kind = own.id;
  out.type = has(kind) ? kind : '';
  const k = type || out.type;

  const flat = t.toUpperCase().replace(/[^A-Z]+/g, ' ');
  const hit = people.filter((p) => !p.shared && p.name.toUpperCase().split(/\s+/).some((w) => w.length > 2 && new RegExp(`\\b${w.replace(/[^A-Z]/g, '')}\\b`).test(flat) && w.replace(/[^A-Z]/g, '').length > 2));
  if (hit.length === 1) out.person = hit[0].id;

  const get = (re) => { const m = re.exec(t); return m ? (m[1] || m[0]).trim() : ''; };
  let sureNo = false;
  if (mrz && (k === mrz.kind || !type)) { out.number = mrz.number; out.expiry = mrz.expiry; sureNo = mrz.sure; if (!mrz.sure) out.unsure.push('expiry'); }
  if (k === 'emirates-id' && !out.number) { const m = /784[\s-]?(\d{4})[\s-]?(\d{7})[\s-]?(\d)/.exec(t); if (m) { const n = '784' + m[1] + m[2] + m[3]; out.number = eid(n); sureNo = luhn(n); } }
  if (k === 'aadhaar') { const all = [...t.matchAll(/(?<![\d ]{2})([2-9]\d{3})\s?(\d{4})\s?(\d{4})(?!\s?\d)/g)].map((m) => [m[1], m[2], m[3]]); const g = all.find((x) => verhoeff(x.join(''))) || all[0]; if (g) { out.number = g.join(' '); sureNo = verhoeff(g.join('')); } }
  if (k === 'pan') { out.number = get(/\b([A-Z]{5}\d{4}[A-Z])\b/); sureNo = !!out.number; }
  if (k === 'passport' && !out.number) out.number = get(/\b([A-Z]\d{7})\b/);
  if (!out.number && !['aadhaar', 'pan', 'emirates-id', 'passport'].includes(k))
    out.number = get(/(?:licen[cs]e|policy|member(?:ship)?|card|file|certificate|registration|reg|traffic plate|identity|document|serial|id)\s*(?:no|number|num|#|id)\b[.:\s\/]*([A-Z0-9][A-Z0-9\/\-]{3,24})/i);
  if (out.number && !sureNo) out.unsure.push('number');

  const dob = (mrz && mrz.dob) || near(t, dates, /birth|\bdob\b/i);
  if (!out.expiry) out.expiry = near(t, dates, /(?:expiry|expiration|expires|exp\.?)(?:\s*date)?|valid (?:until|till|upto|up to|to)|date of expiry/i);
  out.issue = near(t, dates, /(?:issue|issuing|issued|reg(?:istration)?)(?:\s*date)?|date of issue|valid from/i);
  const rest = [...new Set(dates.map((d) => d.date))].filter((d) => d !== dob).sort();
  const today = new Date().toISOString().slice(0, 10), def = types.find((x) => x.id === k);
  // Labels and values are often read in separate columns, so check the order makes sense.
  if (out.issue && out.expiry && out.issue >= out.expiry) { if (!mrz) out.expiry = ''; out.issue = ''; }
  if (out.issue === dob) out.issue = '';
  if (!out.expiry && (!def || def.expiry)) { const l = rest[rest.length - 1]; if (l && l > today) out.expiry = l; if (out.expiry) out.unsure.push('expiry'); }
  if (!out.issue) { const l = rest.filter((d) => d <= today && d !== out.expiry).pop(); if (l && (!out.expiry || l < out.expiry)) { out.issue = l; out.unsure.push('issue'); } }
  if (def && !def.expiry) out.expiry = '';
  if (def && def.expiry && !out.expiry) out.unsure.push('expiry');
  out.unsure = [...new Set(out.unsure)];
  return out;
}
