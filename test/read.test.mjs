import test from 'node:test';
import assert from 'node:assert/strict';
import { readDetails, verhoeff, luhn } from '../src/read.js';
const types = ['passport', 'emirates-id', 'uae-visa', 'aadhaar', 'pan', 'driving-licence', 'vehicle-registration', 'insurance-card', 'school-certificate', 'medical-report'].map((id) => ({ id, name: id, builtin: true, expiry: !['aadhaar', 'pan', 'school-certificate', 'medical-report'].includes(id) }));
const people = [{ id: 'p1', name: 'Rahman' }, { id: 'p2', name: 'Salma' }];
const o = { types, people };

test('checksums', () => { assert.ok(verhoeff('234123412346')); assert.ok(!verhoeff('234123412345')); assert.ok(luhn('79927398713')); });
test('passport with machine lines (ICAO specimen numbers)', () => {
  const r = readDetails('REPUBLIC OF INDIA\nPassport No.\nL898902C3\nRAHMAN SAMPLE\nDate of Issue\n16/04/2022\nP<UTOERIKSSON<<RAHMAN<MARIA<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F3204153ZE184226B<<<<<10', o);
  assert.deepEqual([r.type, r.number, r.expiry, r.person, r.issue, r.unsure], ['passport', 'L898902C3', '2032-04-15', 'p1', '2022-04-16', []]);
});
test('passport without machine lines is marked to check', () => {
  const r = readDetails('REPUBLIC OF INDIA PASSPORT\nZ1234567\nDate of Birth 01/02/1985\nDate of Issue 15/05/2017\nDate of Expiry 14/05/2027', o);
  assert.deepEqual([r.number, r.issue, r.expiry, r.unsure], ['Z1234567', '2017-05-15', '2027-05-14', ['number']]);
});
test('Emirates ID front', () => {
  const r = readDetails('United Arab Emirates\nResident Identity Card\nID Number / 784-1985-1234567-1\nName: Salma Sample\nDate of Birth: 01/02/1985\nIssuing Date: 28/12/2025\nExpiry Date: 27/12/2027', o);
  assert.deepEqual([r.type, r.number, r.person, r.issue, r.expiry], ['emirates-id', '784-1985-1234567-1', 'p2', '2025-12-28', '2027-12-27']);
});
test('labels and values in separate columns', () => {
  const r = readDetails('Driving License\nIssue Date\nExpiry Date\nLicense No. 1234567\n08/03/2024\n08/03/2029', o);
  assert.deepEqual([r.type, r.number, r.issue, r.expiry], ['driving-licence', '1234567', '2024-03-08', '2029-03-08']);
});
test('Aadhaar and PAN', () => {
  const a = readDetails('Government of India\nUnique Identification Authority\nDOB: 01/02/1985\n2341 2341 2346', o); assert.deepEqual([a.type, a.number, a.expiry, a.unsure], ['aadhaar', '2341 2341 2346', '', []]);
  const p = readDetails('INCOME TAX DEPARTMENT GOVT. OF INDIA\nABCDE1234F\n01/02/1985', o); assert.deepEqual([p.type, p.number], ['pan', 'ABCDE1234F']);
});
test('junk is harmless', () => { for (const s of ['', '99/99/9999', '<<<<<<<<<<<<<<<<<<<<<<<<<', '\u0d2e\u0d32']) assert.equal(readDetails(s, o).number, ''); });
