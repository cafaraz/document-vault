import { useState, useEffect } from 'preact/hooks';
import { S, emit, file, typeOf, personOf, countryOf } from './store.js';
import { status, STATUS, nice } from './util.js';
import { openPdf } from './imaging.js';

/* ---- moving between screens; the phone's own back button works ---- */
S.stack = [{ name: 'home' }];
// The sample may run inside another app's viewer, so there it leaves the browser history alone.
const useHistory = !window.SAMPLE_ONLY;
let after = null;
function shown(n) { if (n < S.stack.length) S.stack = S.stack.slice(0, Math.max(1, n)); emit(); const f = after; after = null; if (f) f(); }
const goBack = (n) => { if (useHistory) history.go(-n); else setTimeout(() => shown(S.stack.length - n)); };
export const go = (name, p = {}) => { S.stack = [...S.stack, { name, p, k: Math.random() }]; if (useHistory) history.pushState({ n: S.stack.length }, ''); emit(); };
export const back = (n = 1) => goBack(n);
/** Go back, then do something once the screen has changed. */
export const backThen = (fn, n = 1) => { after = fn; goBack(n); };
export const tab = (name, p = {}) => {
  if (name === 'home') { if (S.stack.length > 1) back(S.stack.length - 1); return; }
  const open = () => go(name, p); if (S.stack.length > 1) backThen(open, S.stack.length - 1); else open();
};
if (useHistory) { history.replaceState({ n: 1 }, ''); addEventListener('popstate', (e) => shown((e.state && e.state.n) || 1)); }
export const resetNav = () => { const n = S.stack.length; S.stack = [{ name: 'home' }]; if (n > 1 && useHistory) history.go(1 - n); else emit(); };

const P = {
  cal: 'M4 6h16v14H4zM4 10.5h16M8 3.500v4M16 3.500v4', home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5', plus: 'M12 5v14M5 12h14', report: 'M6 3h8l4 4v14H6zM9 12h6M9 16h6', key: 'M8 11.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M11.2 12.8L20 4M16.5 7.5l3 3M14 10l2 2', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3', right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', chat: 'M12 4a8 8 0 0 0-7 12l-1 4 4-1a8 8 0 1 0 4-15z', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', up: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01', share: 'M17 5a2 2 0 1 0 0 .01M6 12a2 2 0 1 0 0 .01M17 19a2 2 0 1 0 0 .01M7.8 11l7.4-4.6M7.8 13l7.4 4.6', camera: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4', folder: 'M4 6h6l2 2h8v11H4z', x: 'M6 6l12 12M18 6L6 18', ok: 'M5 12.5l4.5 4.5L19 7', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', card: 'M3 6h18v12H3zM3 10h18M6 15h4', phone: 'M8 3h8v18H8zM11 18h2',
  finger: 'M7 18c1-2 1-4 1-6a4 4 0 0 1 8 0c0 3 0 5-1 8M12 12c0 3 0 6-1.5 8.500M5 14c.3-1 .3-1.5.3-2.500a6.7 6.7 0 0 1 11-5M19 11c.2 2 0 4-.3 6', bksp: 'M9 6h11v12H9l-6-6zM12 9.500l5 5M17 9.500l-5 5', turn: 'M19 12a7 7 0 1 1-2-5M19 3v5h-5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', check: 'M4 4h16v16H4z', checked: 'M4 4h16v16H4zM8 12l3 3 5-6', cloud: 'M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.500A3.3 3.3 0 0 1 17 18zM9.5 14l2 2 3.5-4'
};
export const Icon = ({ n, s = 24 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;

export const Logo = ({ s = 40 }) => (
  <svg width={s} height={s} viewBox="0 0 100 100" aria-hidden="true"><path fill="#8FD0F5" d="M26 80h12v7a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3zM62 80h12v7a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3z" /><rect x="14" y="12" width="72" height="72" rx="11" fill="#8FD0F5" /><rect x="22" y="20" width="56" height="56" rx="7" fill="#fff" /><rect x="12" y="29" width="9" height="11" rx="2" fill="#1767B1" /><rect x="12" y="55" width="9" height="11" rx="2" fill="#1767B1" /><circle cx="52" cy="48" r="18.5" fill="#8FD0F5" stroke="#0B2A5B" stroke-width="5.5" /><path d="M52 48V27M52 48L34 59M52 48l18 11" stroke="#0B2A5B" stroke-width="5.5" stroke-linecap="round" /><circle cx="52" cy="48" r="6" fill="#0B2A5B" /></svg>
);

const LOOKS = [['#BFE3FB', '#0B2A5B', 'M35 34c0-11 7-15 15-15s15 4 15 15c-3-6-7-8-15-8s-12 2-15 8z'], ['#F6D9C9', '#8A3A5E', 'M31 60V36c0-13 9-19 19-19s19 6 19 19v24h-7V38c-7-1-13-4-16-9-1 5-4 8-8 9v22z'], ['#CFE6C8', '#1767B1', 'M35 36c-1-12 6-17 15-17s16 5 15 17l-4-6-6 2-6-4-6 5-5-3z'], ['#E3D9F7', '#D9822B', 'M35 38c0-13 7-19 15-19s15 6 15 19c-5-2-10-5-13-9-4 5-10 8-17 9zM24 25a7 7 0 1 0 14 0 7 7 0 1 0-14 0M62 25a7 7 0 1 0 14 0 7 7 0 1 0-14 0'], ['#FBE8B8', '#2E7D6B', 'M34 40c-2-14 6-22 16-22s18 8 16 22c-2-7-5-10-9-11-6 2-14 2-18 1-2 2-4 5-5 10z'], ['#D8E4F0', '#48607F', '']];
export const Avatar = ({ p, cls = '' }) => {
  if (p.pic) return <img class={'av ' + cls} src={p.pic} alt="" />;
  if (p.shared) return <svg class={'av ' + cls} viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" style="background:#D8E4F0" aria-hidden="true"><rect width="100" height="100" fill="#D8E4F0" /><g fill="#7E95B5"><circle cx="30" cy="46" r="12" /><path d="M8 100c0-24 8-36 22-36s22 12 22 36z" /><circle cx="70" cy="46" r="12" /><path d="M48 100c0-24 8-36 22-36s22 12 22 36z" /></g><g fill="#0B2A5B"><circle cx="50" cy="42" r="15" /><path d="M22 100c0-26 10-38 28-38s28 12 28 38z" /></g></svg>;
  const l = LOOKS[(p.look || 0) % 5];
  return <svg class={'av ' + cls} viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" style={{ background: l[0] }} aria-hidden="true"><rect width="100" height="100" fill={l[0]} /><path d={`M18 100c4-20 14-26 32-26s28 6 32 26z`} fill={l[1]} /><path d="M42 62h16v14c-3 5-13 5-16 0z" fill="#C98F69" /><ellipse cx="50" cy="43" rx="15" ry="20" fill="#D9A27C" /><path d={l[2]} fill="#2A1D1A" /></svg>;
};

export const Flag = ({ id }) => {
  if (id === 'IN') return <svg class="flag" viewBox="0 0 30 20" aria-label="India"><path fill="#FF9933" d="M0 0h30v7H0z" /><path fill="#fff" d="M0 7h30v6H0z" /><path fill="#138808" d="M0 13h30v7H0z" /><circle cx="15" cy="10" r="2.3" fill="none" stroke="#000080" /></svg>;
  if (id === 'AE') return <svg class="flag" viewBox="0 0 30 20" aria-label="UAE"><path fill="#00732F" d="M0 0h30v7H0z" /><path fill="#fff" d="M0 7h30v6H0z" /><path d="M0 13h30v7H0z" /><path fill="#E00" d="M0 0h8v20H0z" /></svg>;
  const n = countryOf(id); return n ? <span class="flag flagtxt">{n.slice(0, 2).toUpperCase()}</span> : null;
};

export const TypeIcon = ({ t, d }) => {
  if (d && d.thumb) return <span class="ti pic"><img src={d.thumb} alt="" /></span>;
  const line = { fill: 'none', stroke: '#1767B1', 'stroke-width': 3 };
  const inner = t.id === 'passport' ? <><rect x="14" y="6" width="32" height="48" rx="4" fill="#0B2A5B" /><circle cx="30" cy="25" r="8" fill="none" stroke="#8FD0F5" stroke-width="2.5" /><path d="M22 41h16M25 46h10" stroke="#8FD0F5" stroke-width="2.5" /></>
    : t.shape === 'none' ? <><rect x="5" y="13" width="50" height="34" rx="4" fill="#0B2A5B" /><path fill="#8FD0F5" d="M5 20h50v7H5z" /><path d="M11 39h12" stroke="#fff" stroke-width="2.5" /></>
    : t.group === 'photo' ? <><rect x="13" y="7" width="34" height="46" rx="4" fill="#fff" {...line} /><circle cx="30" cy="24" r="7" fill="#8FD0F5" /><path d="M17 48c1-10 6-14 13-14s12 4 13 14z" fill="#8FD0F5" /></>
    : t.group === 'medical' && t.shape !== 'card' ? <><path d="M13 6h34v48H13z" {...line} /><path d="M30 16v16M22 24h16" stroke="#1767B1" stroke-width="5" /><path d="M20 42h20M20 47h12" stroke="#8FD0F5" stroke-width="3" /></>
    : t.shape === 'card' ? <><rect x="5" y="12" width="50" height="36" rx="5" {...line} /><rect x="12" y="20" width="13" height="17" rx="2" fill="#8FD0F5" /><path d="M31 22h17M31 29h17M31 36h11" stroke="#1767B1" stroke-width="2.5" />{t.group === 'medical' && <path d="M18.5 23.500v9M14 28h9" stroke="#0B2A5B" stroke-width="2.5" />}</>
    : <><path d="M14 6h32v48H14z" {...line} /><path d="M20 16h20M20 23h20M20 30h12" stroke="#1767B1" stroke-width="2.5" /><circle cx="37" cy="43" r="6" fill="#8FD0F5" /></>;
  return <span class="ti"><svg viewBox="0 0 60 60" aria-hidden="true">{inner}</svg></span>;
};

export const Pill = ({ s, children }) => <span class={'pill ' + s}><i />{children || STATUS[s]}</span>;
export const Head = ({ title, sub, right }) => <header class="head"><button class="ib" aria-label="Back" onClick={() => back()}><Icon n="left" /></button><div class="ht"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{right}</header>;
export const Btn = ({ i, children, k = '', busy, ...o }) => <button class={'btn ' + k} disabled={busy || o.disabled} {...o}>{busy ? <span class="spin" /> : i && <Icon n={i} s={21} />}{children && <span>{children}</span>}</button>;
export const Field = ({ label, warn, children }) => <label class={'field' + (warn ? ' warn' : '')}><span>{label}</span>{children}</label>;
/** The phone's own calendar, with the date always shown as 31 Dec 2026 (browsers show it in the phone's order, often month first). */
export const DateIn = ({ value, onChange }) => <div class="date"><span class={value ? '' : 'sub'}>{nice(value) || 'Choose a date'}</span><Icon n="cal" s={21} /><input type="date" value={value} onInput={(e) => onChange(e.target.value)} onClick={(e) => { if (matchMedia('(pointer:fine)').matches) try { e.target.showPicker(); } catch { /* typing still works */ } }} /></div>;
export const Switch = ({ on, set: f, label, sub, disabled }) => <button class="switch" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => f(!on)}><span class="grow"><b>{label}</b>{sub && <small>{sub}</small>}</span><i class={on ? 'on' : ''} /></button>;
export const Sheet = ({ title, children }) => <div class="shade" onClick={(e) => e.target === e.currentTarget && back()}><div class="sheet" role="dialog" aria-label={title}><div class="bar" />{title && <h2>{title}</h2>}{children}</div></div>;
export const Empty = ({ i = 'folder', children }) => <div class="empty"><Icon n={i} s={40} /><p>{children}</p></div>;

/** Ask a question in a sheet. Resolves with the value, or null when closed. */
export const ask = (p) => new Promise((ok) => go('ask', { ...p, done: ok }));
export function Ask({ p }) {
  const [v, sv] = useState(p.value || ''), done = (x) => { const f = p.done; p.done = () => {}; backThen(() => f(x)); };
  useEffect(() => () => p.done(null), []);
  return <Sheet title={p.title}>{p.text && <p class="note">{p.text}</p>}
    {p.input && <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) done(v); }}><Field label={p.input}><input value={v} type={p.type || 'text'} autoFocus onInput={(e) => sv(e.target.value)} /></Field></form>}
    <div class="col">{(p.options || [{ label: p.ok || 'OK', k: p.danger ? 'red' : 'navy' }]).map((o) => <Btn k={o.k || 'pale'} i={o.i} disabled={p.input && !v.trim()} onClick={() => done(p.input ? v : 'value' in o ? o.value : true)}>{o.label}</Btn>)}<Btn k="plain" onClick={() => done(null)}>Cancel</Btn></div></Sheet>;
}

/** First page (or every page) of a document as pictures. */
export function useDocPages(files) {
  const [st, setSt] = useState({ pages: [], err: '' }), key = files.map((f) => f.id).join();
  useEffect(() => {
    let live = true; const urls = [];
    (async () => {
      const pages = [];
      const put = (b) => { const u = URL.createObjectURL(b); urls.push(u); pages.push(u); if (live) setSt({ pages: pages.slice(), err: '' }); };
      try {
        for (const f of files) {
          const b = await file(f.id); if (!live) return;
          if (b.type === 'application/pdf') { const p = await openPdf(b); for (let i = 1; i <= Math.min(p.count, 30) && live; i++) put(await new Promise(async (r) => (await p.page(i, 1800)).toBlob(r, 'image/jpeg', 0.88))); p.close(); } else put(b);
        }
      } catch (e) { if (live) setSt({ pages: pages.slice(), err: e.message }); }
    })();
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);
  return st;
}

export function docLine(d) {
  const t = typeOf(d.type);
  if (t.shape === 'none') return `Ends ${d.number}${d.expiry ? ', expires ' + nice(d.expiry).replace(/^\d+ /, '') : ''}`;
  if (d.expiry) return (status(d, t) === 'expired' ? 'Expired ' : 'Expires ') + nice(d.expiry);
  return [d.number, d.place, nice(d.issue)].filter(Boolean).slice(0, 2).join(', ');
}
export const docTitle = (d) => (d.title && ['photo', 'none', 'record'].includes(typeOf(d.type).shape) ? d.title : typeOf(d.type).name);
