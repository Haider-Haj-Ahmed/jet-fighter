// Bundles src/ into one self-contained dist/index.html. `--serve` rebuilds on each page load.
import { build } from 'esbuild';
import http from 'node:http';
import fs from 'node:fs';
const serve = process.argv.includes('--serve');
async function make(minify) {
  const r = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify, write: false, target: 'es2022', logLevel: 'silent' });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  const html = fs.readFileSync('src/index.html', 'utf8').replace('/*__GAME__*/', () => js);
  return html;
}
if (serve) {
  http.createServer(async (q, s) => {
    if (q.url.split('?')[0] !== '/') { s.writeHead(404); return s.end(); }
    try { const h = await make(false); s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(h); }
    catch (e) { console.error(e.message); s.writeHead(500, { 'content-type': 'text/plain' }); s.end(e.message); }
  }).listen(8135, '127.0.0.1', () => console.log('ready http://localhost:8135'));
} else {
  const h = await make(true);
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.html', h);
  console.log('dist/index.html', (h.length / 1024).toFixed(0) + ' KB');
}
