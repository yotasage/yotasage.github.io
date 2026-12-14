// The kit's server: the scratch pages, and the snapshots they POST. 127.0.0.1 only, Node built-ins only.
//   node server.mjs [port]     (alone: for plainly opened windows; GET /reports shows what arrived)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pages');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

/** Starts the server. `reports` holds, per page id, sender (page, worker, source, waiter) and page load, the last snapshot and the silences between POSTs. */
export function startServer(port = 8800) {
  const reports = new Map();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && u.pathname === '/report') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const id = u.searchParams.get('id'), from = u.searchParams.get('from'), gen = u.searchParams.get('gen'), key = `${id}|${from}|${gen}`, now = Date.now();
        let r = reports.get(key);
        if (!r) reports.set(key, (r = { id, from, gen, first: now, last: now, count: 0, maxSilence: 0, silences: [], body: null }));
        const gap = now - r.last;
        if (gap > r.maxSilence) r.maxSilence = gap;
        if (gap > 15000 && r.silences.length < 60) r.silences.push([r.last, now]);
        r.last = now; r.count++;
        try { r.body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { r.body = null; }
        res.writeHead(204).end();
      });
      return;
    }
    if (u.pathname === '/reports') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify([...reports.values()]));
      return;
    }
    const file = path.join(DIR, path.basename(u.pathname));
    if (req.method !== 'GET' || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store' }).end(fs.readFileSync(file));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ reports, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) }));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 8800);
  await startServer(port);
  console.log(`http://127.0.0.1:${port}/hub.html?id=hub&recv=both&lock=1   http://127.0.0.1:${port}/source.html?id=s1&auto=1&rate=100   http://127.0.0.1:${port}/reports   (Ctrl+C stops)`);
}
