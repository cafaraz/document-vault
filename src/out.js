// Everything that leaves the app: PDFs, pictures, Excel sheets, sharing.
import { file, typeOf, personOf, toast } from './store.js';
import { toCanvas, jpeg, openPdf } from './imaging.js';
import { nice, safeName, status, STATUS, today } from './util.js';

const A4 = [595.28, 841.89], MM = 72 / 25.4;
export const docName = (d) => safeName([d.owner || personOf(d.person).name, typeOf(d.type).name.replace(/\s*\(.*\)/, ''), d.title].filter(Boolean).join(' '));
const pagesOf = (d) => { const p = d.files.filter((f) => f.role !== 'original'); return p.length ? p : d.files; };
const isCard = (d) => typeOf(d.type).shape === 'card';

/** Every page of the document as a picture on screen, one after another. */
export async function pictures(d, max = 2400, only) {
  const out = [];
  for (const f of pagesOf(d)) {
    const b = await file(f.id);
    if (b.type === 'application/pdf') { const p = await openPdf(b); for (let i = 1; i <= p.count && !(only && out.length >= only); i++) out.push(await p.page(i, max)); p.close(); }
    else out.push(await toCanvas(b, max));
    if (only && out.length >= only) break;
  }
  return out;
}

async function addTo(pdf, lib, d, front) {
  const files = pagesOf(d); let cards = [];
  const flush = () => {
    // Front above back on one A4 page, at the card's real size.
    while (cards.length) {
      const two = cards.splice(0, 2), pg = pdf.addPage(A4);
      two.forEach((im, i) => {
        const wide = im.width >= im.height, w = (wide ? 85.6 : 54) * MM, h = w * im.height / im.width;
        pg.drawImage(im, { x: (A4[0] - w) / 2, y: two.length === 1 ? A4[1] - 60 * MM - h / 2 - 20 : A4[1] / 2 + (i ? -h - 7 * MM : 7 * MM), width: w, height: h });
      });
    }
  };
  let seen = 0;
  for (const f of files) {
    if (front && seen) break;
    const b = await file(f.id);
    if (b.type === 'application/pdf') {
      flush(); let src;
      try { src = await lib.PDFDocument.load(await b.arrayBuffer()); } catch {
        // Some official PDFs open but refuse to be merged; use pictures of their pages.
        const p = await openPdf(b), n = front ? 1 : p.count;
        for (let i = 1; i <= n; i++) { const im = await pdf.embedJpg(await (await jpeg(await p.page(i, 2600), 0.9)).arrayBuffer()), s = Math.min(A4[0] / im.width, A4[1] / im.height); pdf.addPage(A4).drawImage(im, { x: (A4[0] - im.width * s) / 2, y: A4[1] - im.height * s, width: im.width * s, height: im.height * s }); }
        p.close(); seen++; continue;
      }
      const idx = src.getPageIndices();
      for (const p of await pdf.copyPages(src, front ? idx.slice(0, 1) : idx)) pdf.addPage(p); seen += idx.length; continue;
    }
    const im = await pdf.embedJpg(await (b.type === 'image/jpeg' ? asUpright(b) : toCanvas(b, 3000).then((c) => jpeg(c, 0.92))).then((x) => x.arrayBuffer())); seen++;
    if (isCard(d)) { cards.push(im); continue; }
    const wide = im.width > im.height * 1.05 && typeOf(d.type).shape !== 'page', size = wide ? [A4[1], A4[0]] : A4, m = 24, s = Math.min((size[0] - m * 2) / im.width, (size[1] - m * 2) / im.height, typeOf(d.type).shape === 'photo' ? 0.6 : 9), pg = pdf.addPage(size);
    pg.drawImage(im, { x: (size[0] - im.width * s) / 2, y: size[1] - m - im.height * s, width: im.width * s, height: im.height * s });
  }
  flush();
}
// Phone photos can carry a "turn me" note that PDF readers ignore, so redraw those.
async function asUpright(b) {
  const u = new Uint8Array(await b.slice(0, 65536).arrayBuffer());
  for (let i = 2; i < u.length - 12 && u[i] === 255; i += 2 + (u[i + 2] << 8) + u[i + 3]) if (u[i + 1] === 0xe1) return jpeg(await toCanvas(b, 4000), 0.93);
  return b;
}

export async function makePdf(docs, name, front) {
  const one = docs.length === 1 && !front && pagesOf(docs[0]);
  if (one && one.length === 1 && one[0].mime === 'application/pdf') return new File([await file(one[0].id)], safeName(name) + '.pdf', { type: 'application/pdf' });
  const lib = await import('pdf-lib'), pdf = await lib.PDFDocument.create();
  for (const d of docs) if (d.files.length) await addTo(pdf, lib, d, front);
  pdf.setTitle(name); return new File([await pdf.save()], safeName(name) + '.pdf', { type: 'application/pdf' });
}
// Both sides of a card in one picture. The cards fill it, so the text stays readable after WhatsApp shrinks it.
function joined(cs) {
  const out = [];
  for (let i = 0; i < cs.length; i += 2) {
    const two = cs.slice(i, i + 2); if (two.length < 2) { out.push(two[0]); break; }
    const wide = two[0].width >= two[0].height, side = Math.min(1800, Math.max(...two.map((c) => (wide ? c.width : c.height)))), gap = Math.round(side * 0.05);
    const box = two.map((c) => (wide ? [side, Math.round(side * c.height / c.width)] : [Math.round(side * c.width / c.height), side]));
    const o = document.createElement('canvas'), x = o.getContext('2d');
    o.width = wide ? side + gap * 2 : box[0][0] + box[1][0] + gap * 3; o.height = wide ? box[0][1] + box[1][1] + gap * 3 : side + gap * 2;
    x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.imageSmoothingQuality = 'high';
    two.forEach((c, n) => x.drawImage(c, wide || !n ? gap : gap * 2 + box[0][0], wide && n ? gap * 2 + box[0][1] : gap, ...box[n])); out.push(o);
  }
  return out;
}
export const twoSides = (d) => isCard(d) && pagesOf(d).length > 1 && pagesOf(d).every((f) => f.mime !== 'application/pdf');
export async function makeImages(d, front, apart) {
  const f = pagesOf(d), nm = docName(d);
  if (typeOf(d.type).shape === 'photo') { const b = await file(f[0].id); return [new File([b], nm + (b.type === 'image/png' ? '.png' : b.type === 'image/webp' ? '.webp' : '.jpg'), { type: b.type })]; }
  let cs = await pictures(d, 2600, front ? 1 : 0);
  if (!front && !apart && twoSides(d)) cs = joined(cs);
  return Promise.all(cs.map(async (c, i) => new File([await jpeg(c, 0.92)], nm + (cs.length > 1 ? ' ' + (i + 1) : '') + '.jpg', { type: 'image/jpeg' })));
}

/** Opens the phone's share list. Returns 'again' if the phone wants one more tap. */
export async function share(files) {
  if (window.SAMPLE_ONLY) { toast('On your phone, WhatsApp opens here with ' + files[0].name); return 'ok'; }
  if (!navigator.canShare || !navigator.canShare({ files })) { files.forEach(save); toast('Saved to Downloads. Share it from there.'); return 'saved'; }
  try { await navigator.share({ files }); return 'ok'; } catch (e) { if (e.name === 'AbortError') return 'ok'; if (e.name === 'NotAllowedError') return 'again'; throw e; }
}
export function save(f) { if (window.SAMPLE_ONLY) return; const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.style.display = 'none'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

/* ---- reports ---- */
const COLS = ['Person', 'Document', 'Country', 'Number', 'Issued', 'Expires', 'Status'];
const row = (d, country) => [d.owner || personOf(d.person).name, typeOf(d.type).name + (d.title ? ': ' + d.title : ''), country(d.country), typeOf(d.type).shape === 'none' ? 'Ends ' + d.number : d.number, nice(d.issue), nice(d.expiry), STATUS[status(d, typeOf(d.type))]];

export async function reportPdf(docs, title, sub, country) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib'), pdf = await PDFDocument.create(), F = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(F.getCharacterSet()), clean = (s) => [...String(s || '')].map((c) => (ok.has(c.codePointAt(0)) ? c : '?')).join('');
  const W = A4[1], H = A4[0], M = 36, X = [M, 150, 345, 405, 530, 610, 690], wd = X.map((x, i) => (X[i + 1] || W - M) - x - 8), navy = rgb(0.043, 0.165, 0.357), grey = rgb(0.35, 0.4, 0.5);
  const col = { Expired: rgb(0.72, 0.1, 0.1), 'Expiring soon': rgb(0.6, 0.42, 0), Valid: rgb(0.06, 0.45, 0.25), 'No expiry': grey };
  const wrap = (s, f, w) => { const L = ['']; for (let word of clean(s).split(' ')) { while (f.widthOfTextAtSize(word, 9) > w) { let n = word.length; while (f.widthOfTextAtSize(word.slice(0, n), 9) > w) n--; if (L[L.length - 1]) L.push(''); L[L.length - 1] = word.slice(0, n); L.push(''); word = word.slice(n); } const t = L[L.length - 1] ? L[L.length - 1] + ' ' + word : word; if (f.widthOfTextAtSize(t, 9) > w) L.push(word); else L[L.length - 1] = t; } return L; };
  let pg, y; const page = () => { pg = pdf.addPage([W, H]); y = H - M; if (pdf.getPageCount() === 1) { pg.drawText(clean(title), { x: M, y: y - 14, size: 18, font: B, color: navy }); pg.drawText(clean(sub), { x: M, y: y - 32, size: 10, font: F, color: grey }); y -= 52; } pg.drawRectangle({ x: M - 6, y: y - 18, width: W - 2 * M + 12, height: 20, color: navy }); COLS.forEach((c, i) => pg.drawText(c, { x: X[i], y: y - 12, size: 9, font: B, color: rgb(1, 1, 1) })); y -= 20; };
  page();
  for (const d of docs) {
    const cells = row(d, country).map((s, i) => wrap(s, i ? F : B, wd[i])), h = Math.max(...cells.map((c) => c.length)) * 12 + 9; if (y - h < M + 10) page();
    cells.forEach((L, i) => L.forEach((t, n) => pg.drawText(t, { x: X[i], y: y - 14 - n * 12, size: 9, font: i ? F : B, color: i === 6 ? col[row(d, country)[6]] : rgb(0.06, 0.11, 0.2) }))); y -= h;
    pg.drawLine({ start: { x: M - 6, y }, end: { x: W - M + 6, y }, thickness: 0.5, color: rgb(0.8, 0.86, 0.92) });
  }
  pdf.getPages().forEach((p, i, a) => p.drawText(`Page ${i + 1} of ${a.length}`, { x: W - M - 50, y: 18, size: 8, font: F, color: grey }));
  return new File([await pdf.save()], safeName(title) + ' ' + today() + '.pdf', { type: 'application/pdf' });
}

const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files) {
  const e = new TextEncoder(), parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const n = e.encode(name), b = e.encode(text); let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const head = (sig, extra) => { const u = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let o = 0; const p2 = (v) => { u.setUint16(o, v, true); o += 2; }, p4 = (v) => { u.setUint32(o, v, true); o += 4; }; p4(sig); if (extra) p2(20); p2(20); p2(0x800); p2(0); p2(0); p2(0x5c21); p4(c); p4(b.length); p4(b.length); p2(n.length); p2(0); if (extra) { p2(0); p2(0); p2(0); p4(0); p4(at); } return new Uint8Array(u.buffer); };
    dir.push(head(0x02014b50, true), n); const h = head(0x04034b50); parts.push(h, n, b); at += h.length + n.length + b.length;
  }
  const size = dir.reduce((t, x) => t + x.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end]);
}
const x = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const serial = (iso) => Math.round(Date.UTC(...iso.split('-').map((n, i) => (i === 1 ? n - 1 : +n))) / 864e5) + 25569;
export function reportXlsx(docs, title, country) {
  const T = (s, st) => `<c t="inlineStr"${st ? ` s="${st}"` : ''}><is><t xml:space="preserve">${x(s)}</t></is></c>`, N = (iso) => (iso ? `<c s="2"><v>${serial(iso)}</v></c>` : '<c/>');
  const rows = [COLS.map((c) => T(c, 1)).join(''), ...docs.map((d) => { const r = row(d, country); return [T(r[0]), T(r[1]), T(r[2]), T(r[3]), N(d.issue), N(d.expiry), T(r[6])].join(''); })].map((r) => `<row>${r}</row>`).join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const b = zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="Documents" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d mmm yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B2A5B"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="34" customWidth="1"/><col min="3" max="3" width="12" customWidth="1"/><col min="4" max="4" width="24" customWidth="1"/><col min="5" max="7" width="15" customWidth="1"/></cols><sheetData>${rows}</sheetData><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`]
  ]);
  return new File([b], safeName(title) + ' ' + today() + '.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
