import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const srv = http.createServer((q, r) => { const f = 'docs' + (q.url.split(/[?#]/)[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' }[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(8123);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true, acceptDownloads: true }), p = await c.newPage(); p.setDefaultTimeout(8000);
p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
const shot = (n) => p.screenshot({ path: `/tmp/shots/${n}.png` }), wait = (n) => p.waitForTimeout(n), vis = (s) => p.locator(s).locator('visible=true');
const dl = async (click, n) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); await d.saveAs('/tmp/shots/' + n); console.log('download', d.suggestedFilename()); };
try {
  await p.goto('http://localhost:8123/'); await wait(500); await shot('01-welcome');
  await p.getByText('Try it with sample documents').click(); await p.getByText('Rahman').first().waitFor(); await wait(400); await shot('02-home');
  await vis('.tabs button').nth(1).click(); await shot('03-type'); await vis('.tabs button').nth(2).click(); await shot('04-country'); await vis('.tabs button').nth(0).click();
  await vis('.pc').nth(3).click(); await shot('05-person');
  await p.getByText('Select several').click(); await vis('.row').nth(0).click(); await vis('.row').nth(1).click(); await vis('.row').nth(3).click(); await shot('06-select');
  await dl(() => p.getByText('Save PDF').click(), 'several.pdf'); await p.getByText('Cancel', { exact: true }).click();
  await vis('.row').nth(1).click(); await vis('.view img').nth(1).waitFor(); await shot('07-doc'); await wait(300);
  await dl(() => vis('button:has-text("PDF")').last().click(), 'emirates.pdf'); await dl(() => vis('button:has-text("Image")').last().click(), 'emirates.jpg');
  await vis('button:has-text("More")').click(); await wait(200); await shot('08-more'); await p.goBack(); await p.goBack(); await p.goBack(); await wait(200);
  await vis('.find input').fill('hana pass'); await shot('09-search'); await vis('.find button').click();
  await vis('.alert.amber').click(); await wait(500); await shot('10-add'); await vis('.row').first().click(); await p.getByText('Reading the details').first().waitFor({ state: 'detached' }); await wait(800); await shot('11-check');
  await vis('.pg').first().click(); await wait(500); await shot('12-crop'); await vis('button:has-text("Done")').click(); await wait(300);
  await p.getByText('OK, save').click(); await p.getByText('Saved', { exact: true }).waitFor(); await wait(400); await shot('13-aftersave');
  await vis('.nav button').nth(2).click(); await wait(200); await p.getByText('6 months').click(); await shot('14-reports'); await p.getByText('All', { exact: true }).last().click(); await wait(300);
  await dl(() => vis('.foot button').nth(0).click(), 'report.pdf'); await dl(() => vis('.foot button').nth(1).click(), 'report.xlsx');
  await vis('.nav button').nth(3).click(); await wait(300); await shot('15-access'); await vis('.row').nth(1).click(); await p.getByText('New code for a phone').click(); await vis('.codebox').waitFor(); await vis('.codebox').scrollIntoViewIfNeeded(); await shot('16-member'); await p.goBack();
  await vis('button[aria-label=Settings]').click(); await wait(300); await p.getByText('Check that everything works').click(); await wait(900); await shot('17-settings');
  await p.getByText('Lock now').click(); await wait(400); await shot('18-lock'); for (const k of '1234') await p.keyboard.press(k); await wait(1500); await shot('19-unlocked');
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 6).join('\n')); await shot('fail'); }
await b.close(); srv.close();
