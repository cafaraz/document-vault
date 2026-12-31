// Adding, checking and editing a document, and the corner editor.
import { useState, useEffect, useRef } from 'preact/hooks';
import { S, api, act, upload, file, toast, typeOf, personOf } from './store.js';
import { go, back, ask, Head, Btn, Field, DateIn, Icon } from './ui.jsx';
import { toCanvas, openPdf, findSheets, flatten, jpeg, thumb, turn, forReading } from './imaging.js';
import { readDetails } from './read.js';
import { nice, status, toB64 } from './util.js';

const whole = [[0, 0], [1, 0], [1, 1], [0, 1]];
const lum = (c, q) => { const x = c.getContext('2d'), m = q.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]); const at = (u, v) => { const d = x.getImageData(Math.min(c.width - 9, Math.max(0, u * c.width | 0)), Math.min(c.height - 9, Math.max(0, v * c.height | 0)), 8, 8).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t / 192; }; const corner = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4; const inside = q.reduce((t, p) => t + at(p[0] + (m[0] - p[0]) * 0.12, p[1] + (m[1] - p[1]) * 0.12), 0) / 4; return inside - corner; };

/** One added file. `bases` are its pages as pictures; `crops` the parts to keep (null = all of it). */
async function intake(blob, fileId) {
  const it = { k: Math.random(), blob, fileId, bases: [], crops: null, touched: false, pdf: blob.type === 'application/pdf', count: 1 };
  if (it.pdf) {
    const p = await openPdf(blob, (again) => ask({ title: 'This PDF has a password', text: again ? 'That password did not work. Please try again.' : 'Type it once. The document is then saved without a password.', input: 'PDF password', ok: 'Open' }));
    it.count = p.count;
    if (p.locked) { const out = []; for (let i = 1; i <= Math.min(p.count, 20); i++) out.push({ k: Math.random(), bases: [await p.page(i, 2400)], crops: null, count: 1, changed: true }); p.close(); out.forEach((o) => { o.found = o.bases.map((b) => findSheets(b)); }); return out; }
    for (let i = 1; i <= Math.min(p.count, 2); i++) it.bases.push(await p.page(i, 2400)); p.close();
  } else it.bases.push(await toCanvas(blob));
  it.found = it.bases.map((b) => findSheets(b)); return [it];
}
/** Trims the background once we know what sort of document it is. */
function autoCrop(it, type) {
  if (it.touched || !it.found || !type) return;
  if (type.shape === 'photo' || type.shape === 'none') { it.crops = null; return; }
  if (type.shape === 'card') {
    const c = it.count > 2 ? [] : it.found.flatMap((qs, b) => qs.map((q) => ({ b, q })));
    it.crops = c.length ? c : null; return;
  }
  // For full pages only trim a table or floor around the paper, never the paper's own margin.
  const q = !it.pdf && it.found[0][0], area = q && Math.abs(q.reduce((t, p, i) => { const n = q[(i + 1) % 4]; return t + p[0] * n[1] - n[0] * p[1]; }, 0) / 2);
  it.crops = q && area > 0.25 && lum(it.bases[0], q) > 35 ? [{ b: 0, q }] : null;
}
const partsOf = (it) => (it.crops ? it.crops.map((c, i) => ({ it, i, c })) : [{ it, i: 0, c: null }]);

function PartPic({ part }) {
  const [u, su] = useState('');
  const key = JSON.stringify(part.c) + (part.it.bases || []).length + (part.it.turns || 0);
  useEffect(() => {
    let url, live = true;
    (async () => {
      const it = part.it; if (!it.bases.length && it.fileId) { const b = await file(it.fileId); it.pdf = b.type === 'application/pdf'; it.blob = b; if (it.pdf) { const p = await openPdf(b); it.count = p.count; it.bases = [await p.page(1, 1600)]; p.close(); it.thin = true; } else it.bases = [await toCanvas(b)]; }
      const c = part.c ? flatten(it.bases[part.c.b], part.c.q, 500) : flatten(it.bases[0], whole, 500), b = await jpeg(c, 0.85);
      if (live) su(url = URL.createObjectURL(b));
    })().catch((e) => toast(e.message, true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [key]);
  return u ? <img src={u} alt="" /> : <div class="empty"><span class="spin" /></div>;
}

/** What will be stored: each part as { key, make } or, when it is in Drive already, { id }. */
function plan(items, type) {
  const page = [], orig = [];
  for (const it of items) {
    const tag = `${it.k}/${it.turns || 0}/`;
    if (!it.crops) {
      const raw = it.blob && /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(it.blob.type) && !it.changed && (it.pdf || type.shape === 'photo');
      page.push({ role: 'page', ...(it.fileId && !it.changed ? { id: it.fileId } : { key: tag + (raw ? 'raw' : 'whole'), name: 'page.jpg', make: async () => (raw ? it.blob : jpeg(it.bases[0], 0.9)) }) });
    } else {
      for (const c of it.crops) page.push({ role: 'page', key: tag + JSON.stringify(c), name: 'page.jpg', make: () => jpeg(flatten(it.bases[c.b], c.q), 0.92) });
      // A page that held both sides is kept as it was, too.
      if (it.crops.length > 1 || it.pdf) orig.push({ role: 'original', ...(it.fileId ? { id: it.fileId } : { key: tag + 'original', name: 'original', make: async () => it.blob || jpeg(it.bases[0], 0.9) }) });
    }
  }
  return [...page, ...orig];
}

export function Check({ p }) {
  const old = p.doc, w = p.waiting;
  const [items, setItems] = useState(() => (old ? old.files.filter((f) => f.role !== 'original').map((f) => ({ k: f.id, fileId: f.id, bases: [], crops: null, touched: true, saved: true, count: 1 })) : []));
  const [v, sv] = useState(() => (old ? { ...old } : { person: p.person || (w && w.person) || '', type: p.type || (w && w.type) || '', country: '', number: '', issue: '', expiry: '', title: '', place: '', owner: '' }));
  const [unsure, setUnsure] = useState([]), [reading, setReading] = useState(''), [saving, setSaving] = useState(''), [swap, setSwap] = useState(null), typed = useRef({}), texts = useRef(''), sent = useRef(new Map()), gone = useRef(false), newId = useRef(p.doc ? p.doc.id : [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('')), [nothing, setNothing] = useState(false);
  const type = v.type ? typeOf(v.type) : null, person = v.person ? personOf(v.person) : null, itemsRef = useRef(items); itemsRef.current = items;
  const put = (k, x) => { typed.current[k] = true; setUnsure((u) => u.filter((n) => n !== k)); sv((o) => { const n = { ...o, [k]: x }; if (k === 'type' && !typed.current.country) n.country = typeOf(x).country; return n; }); };
  useEffect(() => { if (v.type && !v.country && !typed.current.country) sv((o) => ({ ...o, country: typeOf(o.type).country })); setItems((a) => { a.forEach((i) => autoCrop(i, type)); return a.slice(); }); if (v.type && texts.current) fill(v.type); }, [v.type]);

  // Fills what is still empty from the text found so far. Never changes what was typed.
  const fill = (chosen) => sv((o) => {
    const r = readDetails(texts.current, { types: S.data.types, people: S.data.people, type: chosen || o.type }), n = { ...o }, T = typed.current;
    for (const k of ['type', 'person', 'number', 'issue', 'expiry']) if (!n[k] && !T[k] && r[k]) n[k] = r[k];
    if (n.type && !n.country && !T.country) n.country = typeOf(n.type).country;
    setUnsure(r.unsure.filter((k) => !T[k])); return n;
  });
  const ocr = async (c) => (await api('ocr', { mime: 'image/jpeg', b64: toB64(await (await forReading(c)).arrayBuffer()) })).text;
  const worth = (t) => { const r = readDetails(t, { types: S.data.types, people: S.data.people }); return (r.number ? 3 : 0) + (r.type ? 2 : 0) + (r.expiry ? 1 : 0) + (r.issue ? 1 : 0); };
  async function read(all) {
    setNothing(false); setReading('Reading the details…'); let good = 0;
    const pics = all.filter((i) => !i.saved).flatMap((it) => it.bases.map((base, b) => ({ it, base, b }))).slice(0, 3), got = [];
    for (const p1 of pics) { const t = await ocr(p1.base); got.push(t); good = Math.max(good, worth(t)); }
    if (good < 2 && got.join('').replace(/[^a-z]/gi, '').length < 150) {
      // Google found next to nothing: the picture may be sideways, or the card small in it.
      setReading('Trying again, more closely…');
      for (const p1 of pics) {
        const { it, base, b } = p1, near = it.found && it.found[b] && it.found[b][0], cut = near ? flatten(base, near) : base, r1 = turn(cut), r2 = turn(r1), r3 = turn(r2);
        const tries = [near && cut, r1, r2, r3], out = await Promise.all(tries.map((c) => (c ? ocr(c).catch(() => '') : ''))), w = out.map(worth), best = w.indexOf(Math.max(...w));
        if (w[best] < 2) continue;
        got.push(out[best]); good = Math.max(good, w[best]);
        if (best && !it.touched && !it.pdf) { let c = base; for (let i = 0; i < best; i++) c = turn(c); it.bases = it.bases.map((x) => (x === base ? c : x)); it.changed = true; it.turns = (it.turns || 0) + best; it.found = it.bases.map((x) => findSheets(x)); it.crops = null; }
      }
    }
    texts.current = got.join('\n'); fill(); setNothing(!good);
    const n = readDetails(texts.current, { types: S.data.types }).type; all.forEach((i) => autoCrop(i, type || (n ? typeOf(n) : null))); setItems((x) => x.slice());
  }
  async function add(blobs, fileId) {
    setReading('Opening…');
    try {
      const got = []; for (const b of blobs) got.push(...await intake(b, fileId));
      got.forEach((i) => autoCrop(i, type)); const all = [...itemsRef.current, ...got]; setItems(all);
      if (type && type.shape === 'photo') return;
      await read(all);
    } catch (e) { toast(e.code === 'offline' ? e.message : itemsRef.current.length ? 'The details could not be read. Please type them.' : e.message, true); } finally { setReading(''); }
  }
  useEffect(() => {
    if (p.blobs) add(p.blobs);
    if (w) (async () => { setReading('Opening…'); try { await add([await file(w.file)], w.file); } catch (e) { toast(e.message, true); setReading(''); } })();
  }, []);

  // A newer one of the same kind usually replaces the old one.
  const same = !old && type && type.expiry && person ? S.data.docs.filter((d) => d.person === v.person && d.type === v.type && d.country === v.country && (d.owner || '').toLowerCase() === (v.owner || '').trim().toLowerCase() && (type.shape !== 'none' || (d.title || '').toLowerCase() === (v.title || '').trim().toLowerCase())) : [];
  const older = same.sort((a, b) => (a.expiry < b.expiry ? -1 : 1))[0], replace = older && (swap === null ? !!v.expiry && v.expiry > older.expiry : swap);

  // Pictures travel to Google Drive while the details are being checked, so saving has little left to do.
  function send(x) {
    const m = sent.current;
    if (!m.has(x.key)) { const job = (async () => { const blob = await x.make(); return { id: await upload(blob, x.name), blob }; })(); m.set(x.key, job); job.catch(() => { if (m.get(x.key) === job) m.delete(x.key); }); }
    return m.get(x.key);
  }
  async function sendAll(list, tell) {
    const out = [], todo = list.map((x, i) => [x, i]); let n = 0;
    await Promise.all([0, 1, 2].map(async () => { for (let t; (t = todo.shift());) { out[t[1]] = t[0].id ? { id: t[0].id } : await send(t[0]); n++; if (tell) tell(n, list.length); } }));
    return out;
  }
  useEffect(() => () => { gone.current = true; }, []);
  const ready = !old && !reading && !saving && type && type.shape !== 'none' && items.length ? plan(items, type).map((x) => x.key || x.id).join('|') : '';
  useEffect(() => {
    if (!ready) return; const t = setTimeout(() => { if (!gone.current) sendAll(plan(itemsRef.current, type)).catch(() => {}); }, 700); return () => clearTimeout(t);
  }, [ready]);

  async function save() {
    if (!v.person) return toast('Choose whose document this is.', true); if (!v.type) return toast('Choose the document type.', true);
    if (type.shape === 'none' && (!v.title || !/^\d{4}$/.test(v.number))) return toast('Enter the bank name and the last 4 digits.', true);
    if (type.shape !== 'none' && !items.length) return toast('Add a picture or a PDF first.', true);
    if (v.issue && v.expiry && v.issue > v.expiry) return toast('The expiry date is before the issue date.', true);
    setSaving('Saving…');
    try {
      let files = [], pic = v.thumb || ''; const had = new Map();
      if (type.shape !== 'none') {
        const list = plan(items, type), done = await sendAll(list, (n, of) => setSaving(n < of ? `Sending ${n + 1} of ${of}…` : 'Saving…'));
        files = list.map((x, i) => { if (done[i].blob) had.set(done[i].id, done[i].blob); return { id: done[i].id, role: x.role }; });
        if (old) old.files.filter((f) => f.role === 'original').forEach((f) => files.push({ id: f.id, role: 'original' }));
        const f = items[0]; if (type.shape === 'photo' && f.bases[0]) pic = thumb(f.bases[0]);
      }
      // The same id is used on a retry, so a lost answer cannot make a second copy.
      await act('saveDoc', { doc: { ...v, id: newId.current, thumb: type.shape === 'photo' ? pic : '', files }, waiting: w && w.id, replaces: replace ? older.id : '' }, had);
      toast('Saved'); back(old ? 1 : S.stack.length - 1);
    } catch (e) { if (e.code !== 'offline') sent.current.clear(); toast(e.message, true); setSaving(''); }
  }
  async function discard() {
    if (w) { if (await ask({ title: 'Discard this file?', text: 'It moves to the Google Drive trash, where it stays for 30 days.', ok: 'Discard', danger: true })) try { await act('discard', { id: w.id }); back(); } catch (e) { toast(e.message, true); } } else back();
  }
  const sh = type ? type.shape : '', warn = (k) => unsure.includes(k), names = { number: 'number', issue: 'issue date', expiry: 'expiry date' }, un = unsure.filter((k) => names[k] && !(k === 'expiry' && type && !type.expiry));
  const D = (k, l) => <Field label={l} warn={warn(k)}><DateIn value={v[k]} onChange={(x) => put(k, x)} /></Field>;
  const T = (k, l, ph) => <Field label={l} warn={warn(k)}><input value={v[k]} placeholder={ph || ''} autocapitalize={k === 'number' ? 'characters' : 'words'} onInput={(e) => put(k, e.target.value)} /></Field>;
  return <><Head title={old ? 'Edit' : p.bank ? 'Add a bank card' : 'Check the details'} sub={old ? `${typeOf(old.type).name}, ${personOf(old.person).name}` : p.bank ? 'No picture is kept' : reading || 'Correct anything that is wrong'} />
    <div class="body">
      {sh !== 'none' && !p.bank && <div class="pages">
        {items.flatMap(partsOf).map((part, n) => <button class="pg" key={part.it.k + '-' + part.i} aria-label={`Page ${n + 1}, adjust`} onClick={() => go('crop', { part, card: sh === 'card', change: () => setItems((a) => a.slice()), remove: () => setItems((a) => { const it = part.it; if (it.crops && it.crops.length > 1) { it.crops = it.crops.filter((_, i) => i !== part.i); it.touched = true; return a.slice(); } return a.filter((x) => x !== it); }) })}><PartPic part={part} /><span>{part.it.count > 1 && !part.c ? `${part.it.count} pages` : sh === 'card' ? ['Front', 'Back'][n] || n + 1 : n + 1}</span></button>)}
        {reading === 'Opening…' && <div class="addp"><span class="spin" /></div>}
        <label class="addp"><Icon n="plus" />{sh === 'card' ? 'Other side' : 'Add page'}<input type="file" accept="image/*,application/pdf" multiple style="display:none" onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) add(f); }} /></label>
      </div>}
      {reading && <div class="tip blue"><span class="spin" />{reading}</div>}
      {!reading && nothing && <button class="tip" style="width:100%;text-align:left" onClick={async () => { try { await read(itemsRef.current); } catch (e) { toast(e.message, true); } finally { setReading(''); } }}><Icon n="edit" s={20} /><span>No details were found in this picture. Type the details below, or take a clearer, closer photo. <b>Tap here to read it again.</b></span></button>}
      {!reading && !nothing && un.length > 0 && <div class="tip"><Icon n="edit" s={20} />Please check the {un.map((k) => names[k]).join(' and ')}.</div>}
      <div class="two"><Field label="Person"><select value={v.person} onChange={(e) => put('person', e.target.value)}><option value="">Choose</option>{S.data.people.map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Country"><select value={v.country} onChange={(e) => put('country', e.target.value)}><option value="">None</option>{S.data.countries.map((x) => <option value={x.id}>{x.name}</option>)}</select></Field></div>
      {!p.bank && <Field label="Document type"><select value={v.type} onChange={(e) => put('type', e.target.value)}><option value="">Choose</option>{S.data.types.filter((t) => t.shape !== 'none' || v.type === t.id).map((t) => <option value={t.id}>{t.name}</option>)}</select></Field>}
      {person && person.shared && T('owner', 'Whose is it?', 'Name of the person')}
      {sh === 'photo' ? T('title', 'Label', 'Passport size, school uniform…') : sh === 'none' ? <>{T('title', 'Bank name')}<div class="two"><Field label="Last 4 digits only"><input inputMode="numeric" maxLength={4} value={v.number} onInput={(e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); put('number', e.target.value); }} /></Field><Field label="Expires"><input type="month" value={v.expiry.slice(0, 7)} onInput={(e) => { const m = e.target.value; put('expiry', m ? `${m}-${new Date(+m.slice(0, 4), +m.slice(5), 0).getDate()}` : ''); }} /></Field></div></>
        : sh === 'record' ? <>{T('title', 'Title', 'Blood test, eye check…')}{T('place', 'Hospital or clinic')}{D('issue', 'Date')}</>
        : type && <>{T('number', 'Number')}<div class="two">{D('issue', 'Issue date')}{type.expiry && D('expiry', 'Expiry date')}</div>{T('title', 'Label (optional)', type.group === 'certificate' ? 'Grade 10, degree…' : '')}</>}
      {older && <button class="tip blue" style="width:100%;text-align:left" role="checkbox" aria-checked={replace} onClick={() => setSwap(!replace)}><Icon n={replace ? 'checked' : 'check'} /><span>This replaces the old {type.name} ({status(older, type) === 'expired' ? 'expired' : 'expires'} {nice(older.expiry) || 'no date'}). The old one goes to the Drive trash.</span></button>}
    </div>
    <div class="foot"><div class="btns"><Btn i="x" k="sm" disabled={!!saving} onClick={discard}>{w ? 'Discard' : 'Cancel'}</Btn><Btn i="ok" k="navy" busy={!!saving} disabled={!!saving || reading === 'Opening…'} onClick={save}>{saving || 'OK, save'}</Btn></div></div></>;
}

export function Crop({ p }) {
  const { part, card } = p, it = part.it, [base, setBase] = useState(null), [q, sq] = useState((part.c ? part.c.q : whole).map((x) => x.slice())), box = useRef(), cv = useRef(), drag = useRef(-1), [size, setSize] = useState([1, 1]);
  const turned = useRef(false);
  useEffect(() => { (async () => { if (it.thin) { const pdf = await openPdf(it.blob); it.bases = [await pdf.page(1, 2400)]; pdf.close(); it.thin = false; } setBase(it.bases[part.c ? part.c.b : 0]); })(); }, []);
  useEffect(() => { if (!base) return; const r = box.current.getBoundingClientRect(), s = Math.min((r.width - 44) / base.width, (r.height - 44) / base.height), w = base.width * s, h = base.height * s; setSize([w, h]); const c = cv.current, d = Math.min(2, devicePixelRatio || 1); c.width = w * d; c.height = h * d; c.getContext('2d').drawImage(base, 0, 0, c.width, c.height); }, [base]);
  const move = (e) => { if (drag.current < 0) return; const r = cv.current.getBoundingClientRect(), n = q.map((x) => x.slice()); n[drag.current] = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; sq(n); };
  const isWhole = q.every((x, i) => x[0] === whole[i][0] && x[1] === whole[i][1]), many = it.pdf && it.count > 1 && !it.crops;
  function done(second) {
    if (isWhole && it.crops && it.crops.length > 1) it.crops[part.i] = { b: part.c.b, q: whole };
    else if (isWhole && !second) it.crops = null; else if (part.c) it.crops[part.i] = { b: part.c.b, q }; else it.crops = [{ b: 0, q }];
    if (second) it.crops.push({ b: part.c ? part.c.b : 0, q: q.map(([x, y]) => [x, Math.min(1, Math.max(0, 1 - y))]).sort((a, b) => a[1] - b[1]).reduce((o, x, i, a) => (i ? o : [a[0][0] < a[1][0] ? a[0] : a[1], a[0][0] < a[1][0] ? a[1] : a[0], a[2][0] < a[3][0] ? a[3] : a[2], a[2][0] < a[3][0] ? a[2] : a[3]]), 0) });
    it.touched = true; p.change(); back();
  }
  const rot = () => { const b = turn(base); it.bases = it.bases.map((x) => (x === base ? b : x)); it.changed = true; it.turns = (it.turns || 0) + 1; const f = (z) => { const r = z.map(([x, y]) => [1 - y, x]); return [r[3], r[0], r[1], r[2]]; }; if (it.crops) it.crops = it.crops.map((c) => (it.bases[c.b] === b ? { b: c.b, q: f(c.q) } : c)); it.touched = true; turned.current = true; setBase(b); sq(f(q)); };
  return <><Head title="Adjust the corners" sub={many ? 'All pages of this PDF are kept' : 'Drag the dots to the corners'} />
    <div class="crop" ref={box} onPointerMove={move} onPointerUp={() => { drag.current = -1; }} onPointerCancel={() => { drag.current = -1; }}><div style={{ width: size[0] + 'px', height: size[1] + 'px' }}>
      <canvas ref={cv} style="width:100%;height:100%" /><svg viewBox="0 0 1 1" preserveAspectRatio="none"><path fill="#06152E99" fill-rule="evenodd" d={`M0 0H1V1H0Z M${q.map((x) => x.join(' ')).join('L')}Z`} /><path fill="none" stroke="#8FD0F5" stroke-width="2" vector-effect="non-scaling-stroke" d={`M${q.map((x) => x.join(' ')).join('L')}Z`} /></svg>
      {q.map((x, i) => <i style={{ left: x[0] * 100 + '%', top: x[1] * 100 + '%' }} onPointerDown={(e) => { drag.current = i; box.current.setPointerCapture(e.pointerId); }} />)}</div></div>
    <div class="foot"><div class="btns"><Btn i="turn" onClick={rot}>Turn</Btn><Btn i="img" onClick={() => sq(whole.map((x) => x.slice()))}>Whole</Btn><Btn i="trash" k="red" onClick={() => { p.remove(); back(); }}>Remove</Btn></div>
      <div class="btns">{card && (!it.crops || it.crops.length < 2) && <Btn i="plus" onClick={() => done(true)}>Second side here</Btn>}<Btn k="navy" i="ok" onClick={() => done()}>Done</Btn></div></div></>;
}
