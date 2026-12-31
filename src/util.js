export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const nice = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
export const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => isoOf(new Date());
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number), t = new Date(y, m - 1 + n, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return isoOf(new Date(t.getFullYear(), t.getMonth(), Math.min(d, last)));
}
export const days = (iso) => Math.round((new Date(iso + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
export function left(iso) {
  const n = days(iso), a = Math.abs(n), s = a < 60 ? `${a} day${a === 1 ? '' : 's'}` : a < 730 ? `${Math.floor(a / 30.44)} months` : `${Math.floor(a / 365.25)} years`;
  return n === 0 ? 'Expires today' : n > 0 ? `${s} left` : `${s} ago`;
}
export function status(doc, type) {
  if (!doc.expiry) return 'none';
  if (doc.expiry < today()) return 'expired';
  return today() >= addMonths(doc.expiry, -((type && type.remind) || 2)) ? 'soon' : 'valid';
}
export const STATUS = { expired: 'Expired', soon: 'Expiring soon', valid: 'Valid', none: 'No expiry' };
export const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\.\.+/g, '.').replace(/\s+/g, ' ').trim().replace(/\.$/, '') || 'Document';
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function toB64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64u = (buf) => toB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s) => fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
