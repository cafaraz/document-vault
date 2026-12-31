import { render } from 'preact';
import { useState, useEffect, useReducer, useRef } from 'preact/hooks';
import * as V from './store.js';
import { S, set, api, act, sync, toast, typeOf, personOf, countryOf, subscribe } from './store.js';
import { go, back, backThen, tab, resetNav, ask, Ask, Icon, Logo, Avatar, Flag, TypeIcon, Pill, Head, Btn, Field, DateIn, Switch, Sheet, Empty, useDocPages, docLine, docTitle } from './ui.jsx';
import { Check, Crop } from './check.jsx';
import { docName, makePdf, makeImages, twoSides, share, save, reportPdf, reportXlsx } from './out.js';
import { status, nice, left, plural, today, addMonths, toB64 } from './util.js';
import { toCanvas, thumb, canvas, jpeg } from './imaging.js';
import CONFIG from '../config.json';

S.name = CONFIG.name;
const st = (d) => status(d, typeOf(d.type));
const byExpiry = (a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999');
const canGet = () => S.data.me.download;
const act1 = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); return null; } };
let install = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; set({}); });
const installed = () => matchMedia('(display-mode: standalone)').matches;

/** Make the files, then open the share list; phones may ask for one more tap if it took long. */
async function shareNow(make) {
  const done = busyToast(); try { const files = await make(); done(); if (await share(files) === 'again') go('ready', { files }); } catch (e) { done(); toast(e.message, true); }
}
async function saveNow(make) { const done = busyToast(); try { (await make()).forEach(save); done(); toast(window.SAMPLE_ONLY ? 'In the real app this is saved to Downloads' : 'Saved to Downloads'); } catch (e) { done(); toast(e.message, true); } }
function busyToast() { const t = setTimeout(() => set({ toast: { msg: 'Preparing…' } }), 350); return () => { clearTimeout(t); if (S.toast && S.toast.msg === 'Preparing…') set({ toast: null }); }; }
const pdfOf = (docs, name, front) => async () => [await makePdf(docs, name || docName(docs[0]), front)];

/* ---------- getting in ---------- */
function Keys({ onKey, finger }) {
  return <div class="keys">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button onClick={() => onKey(String(n))}>{n}</button>)}{finger ? <button class="n" aria-label="Use fingerprint" onClick={finger}><Icon n="finger" s={34} /></button> : <span />}<button onClick={() => onKey('0')}>0</button><button class="n" aria-label="Delete" onClick={() => onKey('<')}><Icon n="bksp" s={30} /></button></div>;
}
function Pin({ title, text, onDone, finger, extra }) {
  const [v, sv] = useState(''), [err, se] = useState(''), [busy, sb] = useState(false), ref = useRef('');
  const key = async (k) => {
    if (busy || ref.current.length >= 4 && k !== '<') return; const n = k === '<' ? ref.current.slice(0, -1) : ref.current + k; ref.current = n; sv(n); se('');
    if (n.length === 4) { sb(true); try { await onDone(n); } catch (e) { se(e.message); navigator.vibrate && navigator.vibrate(120); } ref.current = ''; sv(''); sb(false); }
  };
  const kr = useRef(); kr.current = key;
  useEffect(() => { const f = (e) => { if (/^\d$/.test(e.key)) kr.current(e.key); else if (e.key === 'Backspace') kr.current('<'); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const touch = finger && (async () => { if (busy) return; sb(true); se(''); try { await finger(); } catch (e) { se(e.message); } sb(false); });
  return <div class="scr dark"><span class="lg"><Logo s={58} /></span><h1>{title}</h1><p>{text}</p><div class={'dots' + (err ? ' bad' : '')} aria-label={`${v.length} of 4 digits entered`}>{[0, 1, 2, 3].map((i) => <i class={i < v.length ? 'f' : ''} />)}</div><p class="err" role="alert">{busy ? <span class="spin" style="display:inline-block" /> : err}</p><Keys onKey={key} finger={touch} />{extra}</div>;
}
function NewPin({ onDone, first = 'Choose a 4-digit PIN' }) {
  const [a, sa] = useState('');
  return a ? <Pin key="2" title="Type it once more" text="So we know it is right" onDone={async (p) => { if (p !== a) { sa(''); toast('The two PINs were different. Please start again.', true); return; } await onDone(p); }} /> : <Pin key="1" title={first} text="You will type it each time you open the vault" onDone={async (p) => { if (/^(\d)\1{3}$|^1234$|^4321$|^0123$/.test(p)) throw new Error('That PIN is too easy to guess.'); sa(p); }} />;
}
function parseLink(s) { const o = {}, m = /#(.+)$/.exec(s || ''); if (m) for (const x of m[1].split('&')) { const [k, v] = x.split('='); o[k] = decodeURIComponent(v || ''); } const d = /\/s\/([\w-]{20,})\/(?:exec|dev)/.exec(s || ''); if (d) o.s = d[1]; return /^[\w-]{20,200}$/.test(o.s || '') ? o : null; }
function Welcome() {
  const [l, sl] = useState(() => parseLink(location.href)), [code, sc] = useState((l && l.c) || ''), [step, ss] = useState(l && /^\d{6}$/.test(l.c || '') ? 'pin' : 'code'), [url, su] = useState(''), [admin, sa] = useState(!!(l && l.admin)), [sent, sn] = useState(false), [busy, sb] = useState(false);
  const mail = async () => { sb(true); await act1(async () => { await V.call('adminCode', {}, l.s); sn(true); }); sb(false); };
  if (l && step === 'pin') return <NewPin onDone={async (p) => { try { await V.join(l.s, code.replace(/\D/g, ''), p); history.replaceState({ n: 1 }, '', location.pathname); } catch (e) { if (e.code === 'code') { ss('code'); sc(''); } toast(e.message, true); } }} />;
  return <div class="scr dark"><span class="lg"><Logo s={58} /></span><h1>{CONFIG.name}</h1><p>{S.note || (l ? (admin ? (sent ? 'A 6-digit code is on its way to the vault’s own Gmail. Open that Gmail and type the code here.' : 'The code goes to the vault’s own Gmail, so only you can get it.') : 'Type the 6-digit code the super admin gave you.') : 'Open the link the super admin sent you, or paste it here.')}</p>
    <div class="col" style="margin-top:28px">
      {!l && <form onSubmit={(e) => { e.preventDefault(); const x = parseLink(url.trim()); if (!x) return toast('That link does not look right.', true); sl(x); sa(!x.c); if (/^\d{6}$/.test(x.c || '')) { sc(x.c); ss('pin'); } }}><Field label="Your vault link"><input value={url} onInput={(e) => su(e.target.value)} autocomplete="off" /></Field><Btn k="sky">Continue</Btn></form>}
      {l && (!admin || sent) && <form onSubmit={(e) => { e.preventDefault(); if (code.replace(/\D/g, '').length === 6) ss('pin'); else toast('The code has 6 digits.', true); }}><Field label="One-time code"><input value={code} inputMode="numeric" autocomplete="one-time-code" maxLength={7} style="font-size:24px;letter-spacing:5px;text-align:center" onInput={(e) => sc(e.target.value)} /></Field><Btn k="sky">Continue</Btn></form>}
      {l && admin && <Btn k={sent ? 'plain' : 'sky'} busy={busy} onClick={mail}>{sent ? 'Send it again' : 'Send me the code'}</Btn>}
      {l && <Btn k="plain" onClick={() => sa(!admin)}>{admin ? 'I have a code from the super admin' : 'I am the super admin'}</Btn>}
      {!l && <Btn k="plain" busy={busy} onClick={async () => { sb(true); await act1(V.startDemo); sb(false); }}>Try it with sample documents</Btn>}
    </div></div>;
}
function Lock() {
  const [f, sf] = useState(false), auto = useRef(false);
  useEffect(() => { V.hasFinger().then((h) => { sf(h); if (h && !auto.current && document.visibilityState === 'visible') auto.current = true; }); }, []);
  const who = S.lockName || '';
  return <Pin title={who ? `Hello, ${who}` : 'Welcome back'} text={S.note || 'Enter your PIN'} onDone={V.enterPin} finger={f ? V.enterFinger : null} extra={S.demo ? <p>The sample PIN is 1234</p> : null} />;
}
function Setup() {
  const [n, sn] = useState([{ name: '' }, { name: '' }]), [others, so] = useState(true), [busy, sb] = useState(false);
  const ed = (i, name) => sn(n.map((x, j) => (j === i ? { name } : x)));
  return <div class="scr"><header class="head" style="padding-left:18px"><div class="ht"><h1>Who is in the family?</h1><p>Each person gets their own section</p></div></header><div class="body">
    {n.map((p, i) => <Field label={i ? `Person ${i + 1}` : 'You (super admin)'}><input value={p.name} autocapitalize="words" onInput={(e) => ed(i, e.target.value)} /></Field>)}
    <Btn i="plus" onClick={() => sn([...n, { name: '' }])}>Add another person</Btn>
    <div style="height:12px" /><Switch on={others} set={so} label="Add an “Others” section" sub="For relatives’ documents. Only you see it." /></div>
    <div class="foot"><Btn k="navy" busy={busy} onClick={async () => { const p = n.filter((x) => x.name.trim()).map((x, i) => ({ name: x.name.trim(), look: i })); if (!p.length) return toast('Enter at least your own name.', true); sb(true); await act1(() => act('savePeople', { people: others ? [...p, { name: 'Others', shared: true }] : p })); sb(false); }}>Done</Btn></div></div>;
}

/* ---------- lists ---------- */
const Row = ({ d, person, sel, onSel }) => {
  const t = typeOf(d.type), s = st(d), who = d.owner || personOf(d.person).name, on = sel && sel.includes(d.id);
  return <button class={'row' + (on ? ' sel' : '')} onClick={() => (sel ? onSel(d.id) : go('doc', { id: d.id }))} onContextMenu={(e) => { e.preventDefault(); if (!sel && onSel && canGet()) onSel(d.id); }}>
    {sel && <Icon n={on ? 'checked' : 'check'} />}{person ? <Avatar p={personOf(d.person)} cls="s" /> : <TypeIcon t={t} d={d} />}
    <span class="grow"><b>{person ? who : docTitle(d)}{!person && <Flag id={d.country} />}</b><small>{person && d.number && t.shape !== 'none' ? d.number + ', ' : ''}{!person && d.owner ? d.owner + ', ' : ''}{docLine(d)}{d.title && !['photo', 'none', 'record'].includes(t.shape) ? ', ' + d.title : ''}</small></span>
    {s !== 'none' && <Pill s={s} />}</button>;
};
/** A list where several documents can be ticked and sent as one PDF. */
function Docs({ groups, person, foot, title }) {
  const [sel, ss] = useState(null), all = groups.flatMap((g) => g.docs), pick = (id) => ss((s) => (s && s.includes(id) ? s.filter((x) => x !== id) : [...(s || []), id])), chosen = (sel || []).map((id) => all.find((d) => d.id === id)).filter(Boolean), withPic = all.filter((d) => d.files.length);
  return <><div class="body">
    {canGet() && withPic.length > 1 && <div style="display:flex;justify-content:flex-end;margin:-6px 0 0"><button style="color:var(--blue);font-weight:700;padding:8px 0" onClick={() => ss(sel ? null : [])}>{sel ? 'Cancel' : 'Select several'}</button></div>}
    {groups.map((g) => <>{g.name && <h2>{g.name}</h2>}{g.docs.filter((d) => !sel || d.files.length).map((d) => <Row key={d.id} d={d} person={person} sel={sel} onSel={d.files.length ? pick : null} />)}</>)}
    {!all.length && <Empty>No documents here yet.</Empty>}{!sel && foot && <div class="col">{foot}</div>}</div>
    {sel && <div class="foot"><div class="btns"><Btn i="down" disabled={!chosen.length} onClick={() => saveNow(pdfOf(chosen, title))}>Save PDF</Btn><Btn i="chat" k="navy wide" disabled={!chosen.length} onClick={() => shareNow(pdfOf(chosen, title))}>{chosen.length > 1 ? `Send ${chosen.length} as one PDF` : 'Send PDF'}</Btn></div></div>}</>;
}
const groupDocs = (docs) => { const o = S.data.types.map((t) => t.id), by = (f) => docs.filter((d) => f(typeOf(d.type).group)).sort((a, b) => o.indexOf(a.type) - o.indexOf(b.type) || (typeOf(a.type).shape === 'record' ? (b.issue || '').localeCompare(a.issue || '') : byExpiry(a, b))); return [{ docs: by((g) => g === 'id') }, { name: 'Certificates', docs: by((g) => g === 'certificate') }, { name: 'Medical', docs: by((g) => g === 'medical') }, { name: 'Bank cards', docs: by((g) => g === 'bank') }, { name: 'Photos', docs: by((g) => g === 'photo') }].filter((g) => g.docs.length); };

function Home() {
  const [t, sT] = useState('People'), [q, sq] = useState(''), D = S.data, docs = D.docs, bad = docs.filter((d) => ['expired', 'soon'].includes(st(d))), ex = bad.filter((d) => st(d) === 'expired').length, pins = D.pins.map((id) => docs.find((d) => d.id === id)).filter(Boolean);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hits = words.length ? docs.filter((d) => { const s = [d.owner, personOf(d.person).name, typeOf(d.type).name, d.title, d.place, countryOf(d.country), d.number, d.number.replace(/[\s-]/g, ''), nice(d.expiry)].join(' ').toLowerCase(); return words.every((w) => s.includes(w)); }).sort(byExpiry) : null;
  const people = D.people.filter((p) => D.me.admin || !p.shared || docs.some((d) => d.person === p.id));
  return <><header class="head home"><div class="brand"><span><Logo s={36} /></span><h1>{CONFIG.name}</h1>{S.syncing && <span class="spin" style="background:none;width:20px;height:20px;border-radius:50%" />}</div>
    <div class="find"><Icon n="search" s={20} /><input type="search" placeholder="Search: name, type, number" value={q} onInput={(e) => sq(e.target.value)} />{q && <button class="ib" aria-label="Clear" onClick={() => sq('')}><Icon n="x" s={18} /></button>}</div>
    {!hits && <div class="tabs" role="tablist">{['People', 'Type', 'Country'].map((x) => <button role="tab" aria-selected={t === x} class={t === x ? 'on' : ''} onClick={() => sT(x)}>{x}</button>)}</div>}</header>
    {hits ? <div class="body">{hits.map((d) => <div style="display:flex;align-items:center;gap:8px"><div class="grow"><button class="row" onClick={() => go('doc', { id: d.id })}><TypeIcon t={typeOf(d.type)} d={d} /><span class="grow"><b>{docTitle(d)}<Flag id={d.country} /></b><small>{[d.owner || personOf(d.person).name, docLine(d)].filter(Boolean).join(', ')}</small></span></button></div>{canGet() && d.files.length > 0 && <button class="ib" style="background:var(--navy);color:#fff" aria-label="Share" onClick={() => shareNow(pdfOf([d]))}><Icon n="share" s={20} /></button>}</div>)}{!hits.length && <Empty i="search">Nothing found for “{q}”.</Empty>}</div>
      : <div class="body">
        {D.me.admin && D.waiting.length > 0 && <button class="alert amber" onClick={() => tab('add')}><Icon n="folder" /><span class="grow"><b>{plural(D.waiting.length, 'file')} to check</b><small>From Google Drive or the phone</small></span><Icon n="right" /></button>}
        {bad.length > 0 && <button class="alert" onClick={() => go('list', { kind: 'bad' })}><Icon n="bell" /><span class="grow"><b>{plural(bad.length, 'document')} need{bad.length === 1 ? 's' : ''} attention</b><small>{[ex && `${ex} expired`, bad.length - ex && `${bad.length - ex} expiring soon`].filter(Boolean).join(', ')}</small></span><Icon n="right" /></button>}
        {pins.length > 0 && <div class="pins">{pins.map((d) => <div class="pinc"><button onClick={() => go('doc', { id: d.id })}><b>{docTitle(d)}</b><small>{d.owner || personOf(d.person).name}</small></button>{canGet() && d.files.length > 0 && <button class="ib" aria-label={`Share ${docTitle(d)}`} onClick={() => shareNow(pdfOf([d]))}><Icon n="share" s={20} /></button>}</div>)}</div>}
        {t === 'People' && <div class="grid">{people.map((p) => { const m = docs.filter((d) => d.person === p.id), e = m.filter((d) => st(d) === 'expired').length, s = m.filter((d) => st(d) === 'soon').length; return <button class="pc" onClick={() => go('list', { kind: 'person', id: p.id })}><Avatar p={p} /><div><b>{p.name}</b><small>{plural(m.length, 'document')}</small>{e ? <Pill s="expired">{e} expired</Pill> : s ? <Pill s="soon">{s} expiring soon</Pill> : m.length ? <Pill s="valid">All valid</Pill> : <Pill s="none">Empty</Pill>}</div></button>; })}</div>}
        {t === 'Type' && <>{D.types.map((y) => { const m = docs.filter((d) => d.type === y.id), e = m.filter((d) => st(d) === 'expired').length, s = m.filter((d) => st(d) === 'soon').length; return (m.length > 0 || (D.me.admin && !y.builtin)) && <button class="row" onClick={() => go('list', { kind: 'type', id: y.id })}><TypeIcon t={y} /><span class="grow"><b>{y.name}</b><small>{plural(m.length, 'document')}</small></span>{e > 0 && <Pill s="expired">{e}</Pill>}{s > 0 && <Pill s="soon">{s}</Pill>}<Icon n="right" /></button>; })}{!docs.length && <Empty>No documents yet.</Empty>}{D.me.admin && <div class="col"><Btn i="plus" onClick={() => go('type', {})}>Add a new type</Btn></div>}</>}
        {t === 'Country' && <>{D.countries.map((c) => { const m = docs.filter((d) => d.country === c.id); return (m.length > 0 || (D.me.admin && !['IN', 'AE'].includes(c.id))) && <section class="box"><h2><Flag id={c.id} />{c.name}<small>{plural(m.length, 'document')}</small></h2>{D.types.map((y) => { const n = m.filter((d) => d.type === y.id).length; return n > 0 && <button onClick={() => go('list', { kind: 'type', id: y.id, country: c.id })}>{y.name}<b>{n}</b></button>; })}</section>; })}{!docs.length && <Empty>No documents yet.</Empty>}{D.me.admin && <Btn i="plus" onClick={async () => { const n = await ask({ title: 'Add a country', input: 'Country name', ok: 'Add' }); if (n) act1(() => act('saveCountry', { name: n }), 'Added'); }}>Add a country</Btn>}</>}
      </div>}</>;
}

function List({ p }) {
  const A = S.data.me.admin;
  if (p.kind === 'person') { const x = personOf(p.id), m = S.data.docs.filter((d) => d.person === p.id); return <><Head title={x.name} sub={plural(m.length, 'document')} right={<Avatar p={x} cls="s r" />} /><Docs title={x.name + ' documents'} groups={x.shared ? [...new Set(m.map((d) => d.owner || 'No name'))].sort().map((o) => ({ name: o, docs: m.filter((d) => (d.owner || 'No name') === o) })) : groupDocs(m)} foot={A && <><Btn k="navy" i="plus" onClick={() => go('addfor', { person: p.id })}>Add a document for {x.name}</Btn></>} /></>; }
  if (p.kind === 'bad') { const m = S.data.docs.filter((d) => ['expired', 'soon'].includes(st(d))).sort(byExpiry); return <><Head title="Needs attention" sub="Expired or expiring soon" /><Docs title="Documents to renew" groups={[{ name: 'Expired', docs: m.filter((d) => st(d) === 'expired') }, { name: 'Expiring soon', docs: m.filter((d) => st(d) === 'soon') }].filter((g) => g.docs.length)} /></>; }
  const t = typeOf(p.id), m = S.data.docs.filter((d) => d.type === p.id && (!p.country || d.country === p.country)).sort((a, b) => (t.shape === 'record' ? (b.issue || '').localeCompare(a.issue || '') : byExpiry(a, b)));
  return <><Head title={t.name} sub={`${p.country ? countryOf(p.country) + ', ' : ''}${plural(m.length, 'document')}${t.expiry ? ', soonest expiry first' : ''}`} right={A && <button class="ib" aria-label="Edit this type" onClick={() => go('type', { t })}><Icon n="edit" s={21} /></button>} /><Docs title={t.name} person={t.shape !== 'photo'} groups={[{ docs: m }]} foot={canGet() && m.length > 0 && <Btn i="report" onClick={() => tab('reports', { type: p.id, country: p.country })}>Make a report</Btn>} /></>;
}

function Doc({ p }) {
  const d = S.data.docs.find((x) => x.id === p.id); useEffect(() => { if (!d) back(); }, [!d]);
  const files = d ? (d.files.some((f) => f.role !== 'original') ? d.files.filter((f) => f.role !== 'original') : d.files) : [], pg = useDocPages(files); if (!d) return null;
  const t = typeOf(d.type), who = d.owner || personOf(d.person).name, s = st(d), pinned = S.data.pins.includes(d.id), none = t.shape === 'none', get = canGet();
  const pin = () => { const pins = pinned ? S.data.pins.filter((x) => x !== d.id) : [d.id, ...S.data.pins]; S.data.pins = pins; set({}); act1(() => api('setPins', { pins }).then(() => sync()), pinned ? 'Removed from the home page' : 'Pinned to the home page'); };
  const copy = async (v) => { try { await navigator.clipboard.writeText(v); toast('Copied'); } catch { toast(v); } };
  const KV = (l, v, c) => v && (c ? <button class="kv" onClick={() => copy(v)}><span>{l}</span><b>{v}<Icon n="copy" s={18} /></b></button> : <div class="kv"><span>{l}</span><b>{v}</b></div>);
  return <><Head title={docTitle(d)} sub={[who, countryOf(d.country)].filter(Boolean).join(', ')} right={<><button class="ib" aria-pressed={pinned} aria-label={pinned ? 'Unpin' : 'Pin to home'} style={pinned ? 'background:var(--sky);color:var(--navy)' : ''} onClick={pin}><Icon n="pin" s={22} /></button>{S.data.me.admin && <button class="ib" aria-label="Edit" onClick={() => go('docmenu', { d })}><Icon n="edit" s={22} /></button>}</>} />
    <div class={'body' + (get ? '' : ' vo')}>{!none && <div class="view" onContextMenu={(e) => !get && e.preventDefault()}>{pg.pages.map((u, i) => <button aria-label={`Open page ${i + 1} large`} onClick={() => go('full', { files, get })}><img src={u} alt={`${t.name}, page ${i + 1}`} /></button>)}{!pg.pages.length && (pg.err ? <p style="margin:auto">{pg.err}</p> : <span class="spin" />)}</div>}
      {s !== 'none' && <div class="st"><Pill s={s} /><span>{left(d.expiry)}</span></div>}
      {none ? KV('Last 4 digits', d.number) : KV('Number', d.number, true)}{KV(t.shape === 'record' ? 'Date' : 'Issue date', nice(d.issue))}{KV('Expiry date', none ? nice(d.expiry).replace(/^\d+ /, '') : nice(d.expiry))}{t.shape !== 'photo' && t.shape !== 'record' && !none && KV('Label', d.title)}{KV('Hospital or clinic', d.place)}{d.expiry && t.remind > 0 && KV('Reminder', nice(addMonths(d.expiry, -t.remind)))}</div>
    {!none && get && <div class="foot"><Btn k="navy" i="chat" onClick={() => shareNow(t.shape === 'photo' ? () => makeImages(d) : pdfOf([d]))}>Share on WhatsApp</Btn><div class="btns"><Btn i="down" onClick={() => saveNow(pdfOf([d]))}>PDF</Btn><Btn i="img" onClick={() => saveNow(() => makeImages(d))}>Image</Btn><Btn i="share" onClick={() => go('more', { d, n: pg.pages.length })}>More</Btn></div></div>}</>;
}
function Full({ p }) { const pg = useDocPages(p.files), [z, sz] = useState(false); return <div class={'full scr' + (z ? ' z' : '') + (p.get ? '' : ' vo')} onContextMenu={(e) => !p.get && e.preventDefault()}><Head title={plural(pg.pages.length, 'page')} sub="Tap the picture to zoom" /><div class="body" onClick={() => sz(!z)}>{pg.pages.map((u) => <img src={u} alt="" />)}</div></div>; }
function More({ p }) {
  const { d } = p, run = (f) => backThen(f);
  return <Sheet title="Share or save"><div class="col"><Btn i="img" onClick={() => run(() => shareNow(() => makeImages(d)))}>Share as image{twoSides(d) ? ' (both sides in one)' : ''}</Btn><Btn i="report" onClick={() => run(() => shareNow(pdfOf([d])))}>Share as PDF{typeOf(d.type).shape === 'card' && p.n > 1 ? ' (both sides on one A4)' : ''}</Btn>
    {p.n > 1 && <><Btn i="card" onClick={() => run(() => shareNow(() => makeImages(d, true)))}>Share only the {typeOf(d.type).shape === 'card' ? 'front' : 'first page'}, image</Btn><Btn i="card" onClick={() => run(() => shareNow(pdfOf([d], docName(d) + ' front', true)))}>Share only the {typeOf(d.type).shape === 'card' ? 'front' : 'first page'}, PDF</Btn>{twoSides(d) && <Btn i="img" onClick={() => run(() => shareNow(() => makeImages(d, false, true)))}>Share the sides as separate images</Btn>}</>}</div></Sheet>;
}
function DocMenu({ p }) {
  return <Sheet title={docTitle(p.d)}><div class="col"><Btn i="edit" onClick={() => backThen(() => go('check', { doc: p.d }))}>Edit details or pages</Btn>{typeOf(p.d.type).expiry && <Btn i="turn" onClick={() => backThen(() => go('addfor', { person: p.d.person, type: p.d.type }))}>Add the renewed one</Btn>}<Btn i="trash" k="red" onClick={() => backThen(async () => { if (await ask({ title: 'Delete this document?', text: 'It moves to the Google Drive trash, where it stays for 30 days.', ok: 'Delete', danger: true })) if (await act1(() => act('deleteDoc', { id: p.d.id }), 'Deleted')) resetNav(); })}>Delete</Btn></div></Sheet>;
}
const Ready = ({ p }) => <Sheet title="Ready to send"><div class="col"><Btn k="navy" i="chat" onClick={() => { share(p.files); back(); }}>Share now</Btn><Btn i="down" onClick={() => { p.files.forEach(save); back(); }}>Save to phone</Btn></div></Sheet>;

/* ---------- adding ---------- */
function AddButtons({ person, type, sheet }) {
  const start = (e) => {
    const f = [...e.target.files]; e.target.value = ''; if (!f.length) return;
    const one = () => go('check', { blobs: f, person, type });
    const next = f.length === 1 || type === 'photo' && f.length === 1 ? one : async () => { const w = await ask({ title: `${f.length} files chosen`, options: [{ label: 'One document (front and back, or pages)', value: 1, k: 'navy' }, { label: 'Different documents', value: 2 }] }); if (w === 1) one(); if (w === 2) later(f); };
    sheet ? backThen(next) : next();
  };
  const later = async (f) => { let n = 0; for (const x of f) { set({ toast: { msg: `Sending ${n + 1} of ${f.length}…` } }); try { await api('toWaiting', { name: x.name, mime: x.type, b64: toB64(await x.arrayBuffer()) }); n++; } catch (e) { toast(`${x.name}: ${e.message}`, true); await new Promise((r) => setTimeout(r, 1500)); } } await sync(); toast(`${plural(n, 'file')} ready to check`); };
  const B = (i, t, s, o) => <label class="big"><span><Icon n={i} s={28} /></span><span class="grow"><b>{t}</b><small>{s}</small></span><input type="file" onChange={start} {...o} /></label>;
  if (type === 'bank-card') return null;
  return <>{B('camera', 'Take a photo', 'Use the phone camera', { accept: 'image/*', capture: 'environment' })}{B('up', 'Upload from phone', 'Choose PDFs or images', { accept: 'image/*,application/pdf', multiple: true })}</>;
}
function AddFor({ p }) { useEffect(() => { if (p.type === 'bank-card') backThen(() => go('check', { bank: true, ...p })); }, []); return <Sheet title={`Add for ${personOf(p.person).name}`}><AddButtons {...p} sheet />{!p.type && <button class="big" onClick={() => backThen(() => go('check', { bank: true, type: 'bank-card', person: p.person }))}><span><Icon n="card" s={28} /></span><span class="grow"><b>Bank card</b><small>Bank name, last 4 digits and expiry only</small></span></button>}</Sheet>; }
function Add() {
  const D = S.data, [busy, sb] = useState(false);
  const scan = async (quiet) => { sb(true); const r = await act1(() => api('scan')); sb(false); if (!r) return; if (r.found) await sync(); if (!quiet) toast(r.found ? `${plural(r.found, 'new file')} found` : 'No new files in Google Drive'); };
  useEffect(() => { if (S.online) api('scan').then((r) => r.found && sync()).catch(() => {}); }, []);
  return <><Head title="Add a document" /><div class="body"><AddButtons /><button class="big" disabled={busy} onClick={() => scan()}><span>{busy ? <i class="spin" /> : <Icon n="folder" s={28} />}</span><span class="grow"><b>Pick from Google Drive</b><small>“New” and each person’s folder</small></span></button>
    <button class="big" onClick={() => go('check', { bank: true, type: 'bank-card' })}><span><Icon n="card" s={28} /></span><span class="grow"><b>Bank card</b><small>Bank name, last 4 digits and expiry only</small></span></button>
    <h2>Waiting for your check</h2>{D.waiting.map((w) => <button class="row" onClick={() => go('check', { waiting: w })}><TypeIcon t={w.type ? typeOf(w.type) : { shape: 'page' }} /><span class="grow"><b>{w.type ? typeOf(w.type).name : w.name}{w.person && ', ' + personOf(w.person).name}</b><small>{w.src === 'drive' ? 'From Google Drive' : 'Sent from the phone'}{w.type ? ', ' + w.name : ''}</small></span><Pill s="soon">To check</Pill></button>)}{!D.waiting.length && <p class="sub">Nothing is waiting. Files you put in the <a href={D.folder} target="_blank" rel="noopener">New folder in Google Drive</a> show up here.</p>}</div></>;
}

/* ---------- reports ---------- */
function Reports({ p }) {
  const D = S.data, [f, sf] = useState({ person: '', country: p.country || '', type: p.type || '', span: 'All', from: '', to: '' }), ch = (o) => sf({ ...f, ...o });
  const span = (s) => ch({ span: s, from: '', to: s === '3 months' ? addMonths(today(), 3) : s === '6 months' ? addMonths(today(), 6) : s === '1 year' ? addMonths(today(), 12) : s === 'Any dates' ? f.to : '' });
  const docs = D.docs.filter((d) => (!f.person || d.person === f.person) && (!f.country || d.country === f.country) && (!f.type || d.type === f.type) && (f.type || typeOf(d.type).group !== 'photo') && (f.span === 'All' || (d.expiry && (!f.from || d.expiry >= f.from) && (!f.to || d.expiry <= f.to)))).sort(f.span === 'All' ? (a, b) => D.people.findIndex((x) => x.id === a.person) - D.people.findIndex((x) => x.id === b.person) || byExpiry(a, b) : byExpiry);
  const title = [f.person ? personOf(f.person).name : 'Family', f.type ? typeOf(f.type).name.replace(/\s*\(.*\)/, '') : 'documents', 'report'].join(' '), sub = [f.country && countryOf(f.country), f.span !== 'All' && `expiring ${f.from ? 'from ' + nice(f.from) + ' ' : ''}${f.to ? 'up to ' + nice(f.to) : ''}`, plural(docs.length, 'document'), 'made on ' + nice(today())].filter(Boolean).join(', ');
  const pdf = async () => [await reportPdf(docs, title, sub, countryOf)], xls = async () => [reportXlsx(docs, title, countryOf)];
  const Sel = (k, l, all, list) => <Field label={l}><select value={f[k]} onChange={(e) => ch({ [k]: e.target.value })}><option value="">{all}</option>{list.map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>;
  return <><Head title="Reports" sub="Choose what to include" /><div class="body"><div class="two">{Sel('person', 'Person', 'Everyone', D.people)}{Sel('country', 'Country', 'All', D.countries)}</div>{Sel('type', 'Document type', 'All types', D.types)}
    <div class="field" style="margin:0"><span>Expiring within</span></div><div class="chips">{['All', '3 months', '6 months', '1 year', 'Any dates'].map((s) => <button aria-pressed={f.span === s} class={f.span === s ? 'on' : ''} onClick={() => span(s)}>{s}</button>)}</div>
    {f.span === 'Any dates' && <div class="two"><Field label="From"><DateIn value={f.from} onChange={(x) => ch({ from: x })} /></Field><Field label="To"><DateIn value={f.to} onChange={(x) => ch({ to: x })} /></Field></div>}
    <h2>{plural(docs.length, 'document')} in this report</h2>{f.span !== 'All' && f.span !== 'Any dates' && <p class="sub">Already expired ones are included.</p>}{docs.map((d) => <button class="row" onClick={() => go('doc', { id: d.id })}><Avatar p={personOf(d.person)} cls="s r" /><span class="grow"><b>{docTitle(d)}</b><small>{[d.owner || personOf(d.person).name, countryOf(d.country)].filter(Boolean).join(', ')}</small></span><span style="text-align:right"><b style="display:block">{nice(d.expiry) || nice(d.issue)}</b>{['expired', 'soon'].includes(st(d)) && <Pill s={st(d)} />}</span></button>)}</div>
    <div class="foot"><div class="btns"><Btn k="navy" i="down" disabled={!docs.length} onClick={() => saveNow(pdf)}>PDF</Btn><Btn k="navy" i="down" disabled={!docs.length} onClick={() => saveNow(xls)}>Excel</Btn><Btn i="share" disabled={!docs.length} onClick={() => shareNow(pdf)}>Share</Btn></div></div></>;
}

/* ---------- super admin ---------- */
const ago = (t) => { if (!t) return 'Never opened'; const n = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n <= 0 ? 'Opened today' : n === 1 ? 'Opened yesterday' : `Opened ${n} days ago`; };
function seesText(p) { const a = S.data.access[p.id], own = a.sees.includes(p.id), n = a.sees.filter((x) => x !== p.id).length; return n ? (own ? `Own + ${n} more` : plural(n, 'section')) : own ? 'Only own' : 'Nothing'; }
function Access() {
  const D = S.data, me = D.me.person;
  return <><Head title="Access" sub="Only the super admin sees this page" right={<button class="ib" aria-label="Settings" onClick={() => go('settings')}><Icon n="gear" /></button>} /><div class="body"><h2>Who can see what</h2>
    {D.people.map((p) => <button class="row" onClick={() => go('person', { id: p.id })}><Avatar p={p} cls="s r" /><span class="grow"><b>{p.name}</b><small>{p.id === me ? 'Super admin' : p.shared ? 'Shared section' : D.access[p.id].on ? 'App is on' : 'No app yet'}</small></span><span class="btn sm">{p.id === me ? 'Everything' : p.shared ? 'Section' : D.access[p.id].on ? seesText(p) : 'Off'}<Icon n="edit" s={17} /></span></button>)}
    <div class="col"><Btn i="plus" onClick={() => go('person', {})}>Add a person or section</Btn></div>
    <h2>Linked phones</h2>{D.devices.map((d) => <div class="row"><Icon n="phone" s={30} /><span class="grow"><b>{d.admin ? personOf(me).name : personOf(d.person).name}{d.me && ' (this phone)'}</b><small>{d.label}, {d.blocked ? `blocked ${d.blocked === 'pin' ? 'after wrong PINs' : ''} ${d.blockedAt ? nice(new Date(d.blockedAt).toISOString().slice(0, 10)) : ''}` : ago(d.seen).toLowerCase()}</small></span>{!d.me && <Btn k={'sm ' + (d.blocked ? '' : 'red')} onClick={async () => {
      if (d.blocked) { const w = await ask({ title: 'This phone is blocked', options: [{ label: 'Unblock', value: 1, k: 'navy' }, { label: 'Remove this phone', value: 2, k: 'red' }] }); if (w === 1) act1(() => act('block', { id: d.id, on: false }), 'Unblocked'); if (w === 2) act1(() => act('removeDevice', { id: d.id }), 'Removed'); } else if (await ask({ title: 'Block this phone?', text: 'It can no longer open the vault. Its saved copies are cleared the next time it goes online.', ok: 'Block', danger: true })) act1(() => act('block', { id: d.id, on: true }), 'Blocked');
    }}>{d.blocked ? 'Unblock' : 'Block'}</Btn>}</div>)}</div></>;
}
function Person({ p }) {
  const D = S.data, x = p.id ? D.people.find((q) => q.id === p.id) : null, [n, sn] = useState(x ? { ...x } : { name: '', shared: false, look: D.people.length % 5, pic: '' }), [code, sc] = useState(''), [busy, sb] = useState(false), me = x && x.id === D.me.person, a = x && D.access[x.id];
  const savep = async (del) => { sb(true); const list = del ? D.people.filter((q) => q.id !== x.id) : x ? D.people.map((q) => (q.id === x.id ? n : q)) : [...D.people.filter((q) => !q.shared), ...(n.shared ? [] : [n]), ...D.people.filter((q) => q.shared), ...(n.shared ? [n] : [])]; const r = await act1(() => act('savePeople', { people: list }), del ? 'Removed' : 'Saved'); sb(false); if (r) back(); };
  const acc = (o) => { Object.assign(a, o); set({}); act1(() => act('saveAccess', { person: x.id, ...a })); };
  const invite = `${location.origin}${location.pathname}#s=${S.link.server}&c=${code}`;
  return <><Head title={x ? x.name : 'Add a person'} sub={me ? 'Super admin' : ''} /><div class="body">
    <Field label="Name"><input value={n.name} autocapitalize="words" onInput={(e) => sn({ ...n, name: e.target.value })} /></Field>
    {!n.shared && <div class="looks">{[0, 1, 2, 3, 4].map((i) => <button aria-label={`Picture ${i + 1}`} class={!n.pic && n.look === i ? 'on' : ''} onClick={() => sn({ ...n, look: i, pic: '' })}><Avatar p={{ look: i }} cls="s" /></button>)}{n.pic && <button class="on" aria-label="Own photo"><Avatar p={n} cls="s" /></button>}<label class="btn sm pickf"><Icon n="camera" s={20} />Photo<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files[0]; if (f) act1(async () => sn({ ...n, pic: thumb(await toCanvas(f, 1200), 280, 210) })); }} /></label></div>}
    {!x && <Switch on={n.shared} set={(v) => sn({ ...n, shared: v })} label="Shared section" sub="For several people, such as relatives. Each document carries its owner’s name." />}
    {(!x || n.name !== x.name || n.look !== x.look || n.pic !== x.pic) && <div class="col"><Btn k="navy" busy={busy} disabled={!n.name.trim()} onClick={() => savep()}>Save</Btn></div>}
    {x && !me && !x.shared && <><h2>The app for {x.name}</h2><Switch on={a.on} set={(on) => acc({ on })} label="Can use the app" sub={a.on ? '' : 'Switch on to give a phone'} />{a.on && <><Switch on={a.mode !== 'view'} set={(v) => acc({ mode: v ? 'download' : 'view' })} label="Can download and share" sub={a.mode === 'view' ? 'View only. Screenshots are still possible.' : ''} />
      <h2>Can see</h2>{D.people.map((q) => <Switch on={a.sees.includes(q.id)} set={(v) => acc({ sees: v ? [...a.sees, q.id] : a.sees.filter((s) => s !== q.id) })} label={q.id === x.id ? 'Own documents' : q.name} />)}
      <h2>Link a phone</h2>{code ? <div class="codebox"><small>One-time code for {x.name}</small><b>{code.slice(0, 3)} {code.slice(3)}</b><small>Works once, for 2 days</small><div class="col"><Btn k="sky" i="chat" onClick={async () => { const text = `${CONFIG.name}: open this link in Chrome on your phone.\n${invite}`; if (navigator.share) navigator.share({ text }).catch(() => {}); else { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast(invite); } } }}>Send the link</Btn></div></div> : <Btn i="key" busy={busy} onClick={async () => { sb(true); const r = await act1(() => api('newCode', { person: x.id })); sb(false); if (r) sc(r.code); }}>New code for a phone</Btn>}</>}</>}
    {x && !me && <div class="col" style="margin-top:28px"><Btn k="plain" onClick={async () => { if (await ask({ title: `Remove ${x.name}?`, text: 'Only an empty section can be removed. Its phones are unlinked.', ok: 'Remove', danger: true })) savep(true); }}><span style="color:#A31515">Remove this section</span></Btn></div>}</div></>;
}
function TypeEdit({ p }) {
  const [t, sT] = useState(p.t ? { ...p.t } : { name: '', country: '', expiry: true, remind: 2, shape: 'page', group: 'id' }), [busy, sb] = useState(false), ch = (o) => sT({ ...t, ...o });
  const go2 = async (o) => { sb(true); const r = await act1(() => act('saveType', o), o.remove ? 'Removed' : 'Saved'); sb(false); if (r) back(o.remove ? 2 : 1); };
  return <><Head title={p.t ? 'Edit type' : 'Add a new type'} /><div class="body"><Field label="Name"><input value={t.name} onInput={(e) => ch({ name: e.target.value })} /></Field><Field label="Usual country"><select value={t.country} onChange={(e) => ch({ country: e.target.value })}><option value="">None</option>{S.data.countries.map((c) => <option value={c.id}>{c.name}</option>)}</select></Field>
    {!p.t && <><Field label="Shape"><select value={t.shape} onChange={(e) => ch({ shape: e.target.value })}><option value="page">Full page or booklet</option><option value="card">Card (front and back on one A4)</option><option value="record">Record with date and place</option></select></Field><Field label="Shown under"><select value={t.group} onChange={(e) => ch({ group: e.target.value })}><option value="id">Main documents</option><option value="certificate">Certificates</option><option value="medical">Medical</option></select></Field></>}
    {t.shape !== 'photo' && t.shape !== 'record' && <Switch on={t.expiry} set={(v) => ch({ expiry: v })} label="Has an expiry date" />}{t.expiry && t.shape !== 'record' && <div style="margin-top:12px"><Field label="Remind before expiry"><select value={t.remind} onChange={(e) => ch({ remind: +e.target.value })}>{[1, 2, 3, 6, 9, 12].map((m) => <option value={m}>{plural(m, 'month')}</option>)}</select></Field></div>}
    {p.t && !p.t.builtin && <div class="col"><Btn k="red" i="trash" onClick={() => go2({ type: t, remove: true })}>Remove this type</Btn></div>}</div><div class="foot"><Btn k="navy" busy={busy} disabled={!t.name.trim()} onClick={() => go2({ type: { ...t, expiry: t.expiry && t.shape !== 'record' } })}>Save</Btn></div></>;
}

/* ---------- settings ---------- */
function Settings() {
  const D = S.data, [fp, sf] = useState(false), [has, sh] = useState(false), [step, ss] = useState(''), old = useRef(''), [checks, sc] = useState(null);
  useEffect(() => { V.canFinger().then(sf); V.hasFinger().then(sh); }, []);
  if (step === 'old') return <Pin title="Your present PIN" text="Then choose a new one" onDone={async (p) => { old.current = p; ss('new'); }} extra={<Btn k="plain" onClick={() => ss('')}>Cancel</Btn>} />;
  if (step === 'new') return <NewPin first="Choose a new PIN" onDone={async (p) => { await act1(() => V.changePin(old.current, p), 'PIN changed'); if (S.phase === 'open') ss(''); }} />;
  const health = async () => { sc([]); const c = canvas(600, 200), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 200); x.fillStyle = '#000'; x.font = '60px sans-serif'; x.fillText('VAULT TEST', 80, 120); const r = await act1(async () => api('health', { b64: toB64(await (await jpeg(c)).arrayBuffer()) })); sc(r && r.checks); };
  return <><Head title="Settings" sub={personOf(D.me.person).name} /><div class="body">
    {install && !installed() && <Btn k="navy" i="down" onClick={async () => { install.prompt(); await install.userChoice; install = null; set({}); }}>Install on this phone</Btn>}
    {V.canPush() && <Switch on={D.push} set={(v) => act1(v ? V.pushOn : V.pushOff, v ? 'Reminders are on' : 'Reminders are off')} label="Reminders on this phone" sub="Before a document expires" />}
    {D.push && <button class="switch" onClick={() => act1(() => api('pushTest'), 'Sent. It should appear in a moment.')}><span class="grow"><b>Send a test reminder</b></span><Icon n="bell" /></button>}
    {fp && <Switch on={has} set={async (v) => { await act1(v ? V.fingerSetup : V.fingerRemove, v ? 'Fingerprint is on' : 'Fingerprint is off'); sh(await V.hasFinger()); }} label="Open with fingerprint" sub="Your PIN always works too" />}
    <button class="switch" onClick={() => ss('old')}><span class="grow"><b>Change PIN</b></span><Icon n="key" /></button>
    <button class="switch" onClick={() => { resetNav(); V.lock(); }}><span class="grow"><b>Lock now</b></span><Icon n="lock" /></button>
    <div class="kv"><span>Saved on this phone</span><b>{S.saved ? `${S.saved.n} of ${plural(S.saved.of, 'file')}` : 'Checking…'}<Icon n="cloud" s={20} /></b></div>
    {D.me.admin && <><h2>Vault</h2><a class="switch" style="text-decoration:none;color:inherit" href={D.folder} target="_blank" rel="noopener"><span class="grow"><b>Open the New folder in Google Drive</b></span><Icon n="folder" /></a><button class="switch" onClick={health}><span class="grow"><b>Check that everything works</b><small>Drive, reading, timers and notifications</small></span>{checks && !checks.length ? <span class="spin" /> : <Icon n="ok" />}</button>{checks && checks.map((c) => <div class="kv"><span style="flex:1;color:var(--ink)">{c.name}{c.note && <small class="sub" style="display:block">{c.note}</small>}</span><Pill s={c.ok ? 'valid' : 'expired'}>{c.ok ? 'Works' : 'Problem'}</Pill></div>)}</>}
    {S.demo && <div class="col"><Btn onClick={V.endDemo}>Leave the sample vault</Btn></div>}</div></>;
}
function Hello() {
  const D = S.data, [fp, sf] = useState(false), [f, s2] = useState(false), ins = install && !installed(); useEffect(() => { V.canFinger().then(sf); }, []);
  return <Sheet title={`Welcome, ${personOf(D.me.person).name}`}><p class="note">Set up this phone. You can change these later in Settings.</p>{V.canPush() && <Switch on={D.push} set={(v) => v && act1(V.pushOn, 'Reminders are on')} label="Reminders" sub="Before a document expires" />}{fp && <Switch on={f} set={(v) => v && act1(async () => { await V.fingerSetup(); s2(true); }, 'Fingerprint is on')} label="Open with fingerprint" />}<div class="col">{ins && <Btn i="down" onClick={async () => { install.prompt(); await install.userChoice; install = null; set({}); }}>Put the app on the home screen</Btn>}<Btn k="navy" onClick={() => back()}>Done</Btn></div></Sheet>;
}

/* ---------- frame ---------- */
const SCR = { home: Home, list: List, doc: Doc, full: Full, add: Add, check: Check, crop: Crop, reports: Reports, access: Access, person: Person, type: TypeEdit, settings: Settings }, SHEETS = { ask: Ask, more: More, docmenu: DocMenu, ready: Ready, addfor: AddFor, hello: Hello };
const NAVS = ['home', 'list', 'add', 'reports', 'access', 'settings'];
function Nav({ on }) {
  const A = S.data.me.admin, items = [['home', 'home', 'Home'], A && ['add', 'plus', 'Add'], canGet() && ['reports', 'report', 'Reports'], A ? ['access', 'key', 'Access'] : ['settings', 'gear', 'Settings']].filter(Boolean), cur = on === 'list' ? 'home' : on === 'settings' && A ? 'access' : on;
  return <nav class="nav">{items.map(([k, i, l]) => <button class={cur === k ? 'on' : ''} aria-current={cur === k ? 'page' : undefined} onClick={() => (on === k ? 0 : tab(k))}><span><Icon n={i} />{k === 'add' && S.data.waiting.length > 0 && <em>{S.data.waiting.length}</em>}</span>{l}</button>)}</nav>;
}
/** Never leave someone looking at a bare logo. */
function Starting() {
  const [n, sn] = useState(0); useEffect(() => { const a = setTimeout(() => sn(1), 400), b = setTimeout(() => sn(2), 12000); return () => { clearTimeout(a); clearTimeout(b); }; }, []);
  return n > 0 && <><p style="margin-top:24px">{n > 1 ? 'This is taking longer than usual.' : window.SAMPLE_ONLY ? 'Preparing the sample documents…' : 'Opening…'}</p><div style="margin:20px 0"><span class="spin" style="display:block" /></div>{n > 1 && <Btn k="sky" onClick={() => location.reload()}>Try again</Btn>}</>;
}
function App() {
  const [, up] = useReducer((x) => x + 1, 0); useEffect(() => { up(); return subscribe(up); }, []);
  useEffect(() => { if (S.phase === 'open' && S.data && S.data.people.length) { S.lockName = personOf(S.data.me.person).name; if (S.fresh) { S.fresh = false; if (!S.demo) go('hello'); } } }, [S.phase, S.data]);
  const T = S.toast && <div class={'toast' + (S.toast.bad ? ' bad' : '')} role="status">{S.toast.msg}</div>;
  if (S.phase === 'start') return <div class="scr dark"><span class="lg"><Logo s={58} /></span><Starting /></div>;
  if (S.phase === 'broken') return <div class="scr dark"><span class="lg"><Logo s={58} /></span><h1>{CONFIG.name}</h1><p>{S.note}</p><div class="col"><Btn k="sky" onClick={() => location.reload()}>Try again</Btn></div></div>;
  if (S.phase === 'welcome') return <><Welcome />{T}</>;
  const locked = S.phase === 'lock';
  if (!S.data) return <><Lock />{T}</>;
  if (S.data.me.admin && !S.data.people.length) return <><Setup />{T}</>;
  let top = S.stack.length - 1; while (SHEETS[S.stack[top].name]) top--;
  return <>{!locked && !S.online && <div class="noti">No internet. Showing the copies saved on this phone.</div>}{!locked && S.online && S.stale && <button class="noti" style="width:100%" onClick={V.lock}>Showing saved copies. Tap here to refresh.</button>}{S.stack.map((s, i) => { const Sh = SHEETS[s.name], C = Sh || SCR[s.name]; return <div key={s.k || 'home'} class={'scr' + (Sh ? ' over' : '') + (locked || (i < top) ? ' hide' : '')}><C p={s.p || {}} />{!Sh && NAVS.includes(s.name) && <Nav on={s.name} />}</div>; })}{locked && <Lock />}{T}</>;
}

/* Lock again after the app has been away for a while. */
let away = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (S.phase === 'open') { if (away && Date.now() - away > 3 * 60000) V.lock(); else sync(); } });
render(<App />, document.getElementById('app'));
if (window.SAMPLE_ONLY) V.startDemo().catch((e) => { set({ phase: 'welcome', note: e.message }); });
else {
  V.start().catch((e) => set({ phase: 'broken', note: /did not answer/.test(e.message) ? e.message : 'This browser does not allow saving. Please open the link in Chrome.' }));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  setTimeout(() => { import('pdf-lib').catch(() => {}); }, 4000);
}
