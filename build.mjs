import { build } from 'esbuild';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeGoogle } from './src/demo/gas.js';
const C = JSON.parse(fs.readFileSync('config.json')), single = process.argv[2] === 'single', out = single ? 'dist-single' : 'docs';
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const gas = { name: 'gas', setup(b) { b.onLoad({ filter: /\.gs$/ }, (a) => { const g = Object.keys(makeGoogle().g); return { loader: 'js', contents: `export default function(google){const {${g}}=google;${fs.readFileSync(a.path, 'utf8')};return {doGet,doPost,hourly,daily};}` }; }); } };
const opt = { entryPoints: ['src/app.jsx'], bundle: true, minify: true, format: 'esm', target: 'es2022', jsx: 'automatic', jsxImportSource: 'preact', plugins: [gas], charset: 'utf8', legalComments: 'none', external: ['canvas'] };
const html = fs.readFileSync('static/index.html', 'utf8').replaceAll('{{name}}', C.name);
const css = fs.readFileSync('src/style.css', 'utf8'), font = 'node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2';
if (single) {
  const r = await build({ ...opt, charset: 'ascii', format: 'iife', splitting: false, write: false, outdir: out, logOverride: { 'empty-import-meta': 'silent' } });
  const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const style = css.replace('url(figtree.woff2)', `url(data:font/woff2;base64,${fs.readFileSync(font).toString('base64')})`);
  fs.writeFileSync(out + '/index.html', html.replace(/<!--head-->[\s\S]*<!--\/head-->/, () => `<meta name="claude:search" content="A working sample of a family document vault app for the phone, filled with made-up people and documents. Browse by person, type or country, search, check a new file, make reports and see who has access. Navy, sky blue and white."><style>${style}</style>`).replace(/<script type="module"[^>]*><\/script>/, () => `<script>window.SAMPLE_ONLY=true</script><script>${js}</script>`));
} else {
  await build({ ...opt, splitting: true, outdir: out, entryNames: 'app-[hash]', chunkNames: 'c-[hash]' });
  const app = fs.readdirSync(out).find((f) => f.startsWith('app-')), hc = crypto.createHash('sha256').update(css).digest('hex').slice(0, 8);
  fs.writeFileSync(`${out}/style-${hc}.css`, css.replace(/\n/g, '')); fs.copyFileSync(font, out + '/figtree.woff2'); fs.copyFileSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', out + '/pdf.worker.mjs');
  fs.writeFileSync(out + '/index.html', html.replace('{{css}}', `style-${hc}.css`).replace('{{js}}', app));
  fs.writeFileSync(out + '/manifest.webmanifest', JSON.stringify({ name: C.name, short_name: C.short, id: './', start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#0B2A5B', theme_color: '#0B2A5B', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }));
  for (const f of fs.readdirSync('static')) if (/\.png$/.test(f)) fs.copyFileSync('static/' + f, `${out}/${f}`);
  fs.writeFileSync(out + '/.nojekyll', '');
  const files = fs.readdirSync(out).filter((f) => !/^\./.test(f) && f !== 'index.html'), h = crypto.createHash('sha256'); for (const f of [...files, 'index.html']) h.update(fs.readFileSync(`${out}/${f}`));
  fs.writeFileSync(out + '/sw.js', fs.readFileSync('static/sw.js', 'utf8').replace('__VERSION__', 'dv-' + h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files])));
}
