export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const jpeg = (c, q = 0.9) => new Promise((ok, no) => {
  // Some viewers never answer toBlob; the slower way always does.
  const slow = () => { try { const s = atob(c.toDataURL('image/jpeg', q).split(',')[1]); ok(new Blob([Uint8Array.from(s, (x) => x.charCodeAt(0))], { type: 'image/jpeg' })); } catch { no(new Error('Could not save the picture.')); } };
  const t = setTimeout(slow, 5000); c.toBlob((b) => { clearTimeout(t); b ? ok(b) : slow(); }, 'image/jpeg', q);
});

export async function toCanvas(blob, max = 3000) {
  let bmp; try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { throw new Error('This picture could not be opened.'); }
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = canvas(bmp.width * s, bmp.height * s), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); return c;
}
export function shrink(c, max) { const s = Math.min(1, max / Math.max(c.width, c.height)); if (s === 1) return c; const o = canvas(c.width * s, c.height * s), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; }
export function turn(c) { const o = canvas(c.height, c.width), x = o.getContext('2d'); x.translate(o.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return o; }
/** Google reads pictures up to 2 MB. */
export async function forReading(c) { for (const [m, q] of [[2200, 0.85], [1800, 0.75], [1400, 0.7]]) { const b = await jpeg(shrink(c, m), q); if (b.size < 1.9e6) return b; } return jpeg(shrink(c, 1100), 0.6); }
export function thumb(c, w = 160, h = 200) {
  const o = canvas(w, h), s = Math.max(w / c.width, h / c.height), x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high'; x.drawImage(c, (w - c.width * s) / 2, Math.min(0, (h - c.height * s) * 0.25), c.width * s, c.height * s); return o.toDataURL('image/jpeg', 0.8);
}

let pdfjs;
async function pdfLib() { if (!pdfjs) { pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.mjs', document.baseURI).href; } return pdfjs; }
/** ask(again) is called when the PDF has a password (e-Aadhaar does). */
export async function openPdf(blob, ask) {
  const lib = await pdfLib(), task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
  let locked = false, gaveUp = false;
  task.onPassword = async (give, why) => { locked = true; const p = ask ? await ask(why === lib.PasswordResponses.INCORRECT_PASSWORD) : null; if (p == null) { gaveUp = true; task.destroy(); } else give(p); };
  let pdf; try { pdf = await task.promise; } catch { throw new Error(gaveUp || locked ? 'This PDF has a password.' : 'This PDF could not be opened.'); }
  return {
    count: pdf.numPages, locked, close: () => pdf.destroy(),
    async page(n, max = 2400) {
      const p = await pdf.getPage(n), v = p.getViewport({ scale: 1 }), s = Math.min(max / Math.max(v.width, v.height), 4), vp = p.getViewport({ scale: s }), c = canvas(vp.width, vp.height);
      await p.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise; return c;
    }
  };
}

/* ---- finding the card or page in a photo ---- */

/** Returns up to `most` corner sets [tl, tr, br, bl] as fractions, top to bottom; [] when nothing clear. */
export function findSheets(c, most = 2) {
  const s = shrink(c, 360), w = s.width, h = s.height, d = s.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1], edge = [[], [], []];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) { const i = (y * w + x) * 4; for (let k = 0; k < 3; k++) edge[k].push(d[i + k]); }
  const bg = edge.map(med), dist = (i) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  const noise = med(edge[0].map((v, i) => Math.abs(v - bg[0]) + Math.abs(edge[1][i] - bg[1]) + Math.abs(edge[2][i] - bg[2])));
  const lim = Math.max(24, noise * 4); let m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = dist(i * 4) > lim ? 1 : 0;
  // Close small gaps so that text on a pale card joins into one block.
  const spread = (a, r, v) => { const pass = (src, dx, dy) => { const o = src.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (src[y * w + x] === v) for (let k = -r; k <= r; k++) { const X = x + dx * k, Y = y + dy * k; if (X >= 0 && Y >= 0 && X < w && Y < h) o[Y * w + X] = v; } return o; }; return pass(pass(a, 1, 0), 0, 1); };
  const R = Math.max(2, Math.round(Math.min(w, h) / 45)); m = spread(spread(m, R, 1), R, 0);
  const seen = new Uint8Array(w * h), found = [], q = new Int32Array(w * h);
  for (let st = 0; st < w * h; st++) {
    if (!m[st] || seen[st]) continue;
    let a = 0, b = 0; q[b++] = st; seen[st] = 1; let tl = [1e9], tr = [-1e9], br = [-1e9], bl = [1e9], x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (a < b) {
      const i = q[a++], x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (x + y < tl[0]) tl = [x + y, x, y]; if (x - y > tr[0]) tr = [x - y, x + 1, y]; if (x + y > br[0]) br = [x + y, x + 1, y + 1]; if (x - y < bl[0]) bl = [x - y, x, y + 1];
      for (const n of [x > 0 && i - 1, x < w - 1 && i + 1, y > 0 && i - w, y < h - 1 && i + w]) if (n !== false && m[n] && !seen[n]) { seen[n] = 1; q[b++] = n; }
    }
    const box = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (box < w * h * 0.04 || (x1 - x0 > w * 0.97 && y1 - y0 > h * 0.97) || b < box * 0.45) continue;
    // Rounded corners pull the points inwards; when it is nearly straight use the box.
    const quad = [tl, tr, br, bl].map((p) => [p[1], p[2]]), bx = [[x0, y0], [x1 + 1, y0], [x1 + 1, y1 + 1], [x0, y1 + 1]], near = Math.max(3, Math.min(x1 - x0, y1 - y0) * 0.07);
    const straight = quad.every((p, i) => Math.hypot(p[0] - bx[i][0], p[1] - bx[i][1]) < near);
    found.push({ size: box, y: y0, x: x0, h: y1 - y0, quad: (straight ? bx : quad).map(([x, y]) => [x / w, y / h]) });
  }
  let top = found.sort((a, b) => b.size - a.size).slice(0, most); if (top[1] && top[1].size < top[0].size * 0.4) top = [top[0]];
  return top.sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x)).map((f) => f.quad);
}

/** Cuts out the four-cornered area and makes it a flat rectangle. */
export function flatten(c, quad, max = 2000) {
  const Q = quad.map(([x, y]) => [x * c.width, y * c.height]), len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(len(Q[0], Q[1]), len(Q[3], Q[2])), H = Math.max(len(Q[0], Q[3]), len(Q[1], Q[2])); const s = Math.min(1, max / Math.max(W, H)); W = Math.max(8, Math.round(W * s)); H = Math.max(8, Math.round(H * s));
  const o = canvas(W, H), ox = o.getContext('2d');
  if (Math.abs(Q[0][1] - Q[1][1]) + Math.abs(Q[0][0] - Q[3][0]) + Math.abs(Q[2][1] - Q[3][1]) + Math.abs(Q[1][0] - Q[2][0]) < 2) { ox.imageSmoothingQuality = 'high'; ox.drawImage(c, Q[0][0], Q[0][1], Q[1][0] - Q[0][0], Q[3][1] - Q[0][1], 0, 0, W, H); return o; }
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = Q, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det, a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  const src = c.getContext('2d').getImageData(0, 0, c.width, c.height), S = src.data, w = c.width, h = c.height, out = ox.createImageData(W, H), D = out.data;
  for (let Y = 0, i = 0; Y < H; Y++) for (let X = 0; X < W; X++, i += 4) {
    const u = (X + 0.5) / W, v = (Y + 0.5) / H, z = g * u + k * v + 1, fx = Math.min(w - 1.001, Math.max(0, (a * u + b * v + x0) / z - 0.5)), fy = Math.min(h - 1.001, Math.max(0, (d * u + e * v + y0) / z - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, p = (iy * w + ix) * 4;
    for (let n = 0; n < 3; n++) D[i + n] = (S[p + n] * (1 - tx) + S[p + 4 + n] * tx) * (1 - ty) + (S[p + w * 4 + n] * (1 - tx) + S[p + w * 4 + 4 + n] * tx) * ty;
    D[i + 3] = 255;
  }
  ox.putImageData(out, 0, 0); return o;
}
