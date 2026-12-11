// Serves the browser probe page on http://127.0.0.1:<port>/ (localhost is a secure context, so Web Serial and WebUSB
// work) and writes each POSTed result to <outdir>/browser-result-<kind>-<time>.json.
// Usage: node serve.mjs [port=3061] [outdir=.]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 3061);
const outdir = process.argv[3] || '.';

http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(path.join(here, 'index.html')));
  }
  if (req.method === 'POST' && req.url === '/result') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      let kind = 'unknown';
      try { kind = JSON.parse(body).result.kind; } catch {}
      const f = path.join(outdir, `browser-result-${kind}-${Date.now()}.json`);
      fs.writeFileSync(f, body);
      console.log('result written to', f);
      res.writeHead(204); res.end();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1', () => console.log(`probe page on http://127.0.0.1:${port}/`));
