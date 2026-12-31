// The sample must open even where the viewer withholds or never answers browser features.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const cases = {
  normal: ['allow-scripts allow-same-origin', ''],
  'no storage origin': ['allow-scripts', ''],
  'storage never answers': ['allow-scripts allow-same-origin', 'IDBFactory.prototype.open=()=>({});'],
  'canvas.toBlob never answers': ['allow-scripts allow-same-origin', 'HTMLCanvasElement.prototype.toBlob=()=>{};'],
  'history blocked': ['allow-scripts allow-same-origin', 'history.pushState=history.replaceState=()=>{throw new DOMException("no","SecurityError")};'],
  'no crypto.subtle': ['allow-scripts allow-same-origin', 'Object.defineProperty(crypto,"subtle",{value:undefined});'],
  'crypto never answers': ['allow-scripts allow-same-origin', 'for(const k of ["importKey","deriveKey","encrypt","decrypt","generateKey"])SubtleCrypto.prototype[k]=()=>new Promise(()=>{});']
};
await Promise.all(Object.entries(cases).map(async ([name, [sandbox, js]]) => {
  const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage(); if (js) await p.addInitScript(js); let err = ''; p.on('pageerror', (e) => { err += e.message + '; '; });
  await p.route('https://x.test/**', (r) => r.fulfill(r.request().url().endsWith('/f') ? { path: 'dist-single/index.html', contentType: 'text/html' } : { body: `<body style="margin:0"><iframe sandbox="${sandbox}" src="/f" style="border:0;width:390px;height:800px"></iframe>`, contentType: 'text/html' }));
  const t = Date.now(); await p.goto('https://x.test/'); const f = p.frameLocator('iframe'); let r;
  try { await f.locator('.pc').first().waitFor({ timeout: 9000 }); r = `opens in ${Date.now() - t} ms`; await f.locator('.pc').first().click(); await f.locator('.row').first().click(); await f.locator('.view img').first().waitFor({ timeout: 4000 }); for (let i = 0; i < 2; i++) await f.getByLabel('Back').locator('visible=true').click(); await f.locator('.alert.amber').click({ timeout: 3000 }); r += ', moves around'; } catch (e) { r = 'FAIL ' + (r || '') + ' ' + (await f.locator('#app').innerText().catch(() => '')).slice(0, 90).replace(/\n/g, ' ') + ' ' + e.message.split('\n')[0]; process.exitCode = 1; }
  console.log(name.padEnd(28), r, err);
}));
await b.close();
