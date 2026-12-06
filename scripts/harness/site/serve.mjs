// A static server for `out/` (the static export of `npm run build:export`), as GitHub Pages serves it: `/a/b` is
// `out/a/b.html` or `out/a/b/index.html`, `/_next/...` and public files as they are. No packages; for the site checks.

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const OUT = join(ROOT, 'out');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split('?')[0])).replace(/^[/\\]+/, '');
  if (clean.startsWith('..')) return null;
  const base = join(OUT, clean);
  for (const f of [base, base + '.html', join(base, 'index.html')]) {
    if (existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}

/** Serves `out/` on `port`; returns `{ base, stop }`. */
export function serveOut(port) {
  if (!existsSync(join(OUT, 'index.html'))) throw new Error('out/ is missing: run `npm run build:export` first');
  const server = createServer((req, res) => {
    const file = resolve(req.url ?? '/');
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/html' });
      const nf = join(OUT, '404.html');
      if (existsSync(nf)) createReadStream(nf).pipe(res); else res.end('404');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${port}`, stop: () => new Promise((r) => server.close(() => r())) }));
  });
}
