// M21, question 4: the two local servers of the browser run. Node built-ins only, 127.0.0.1 only.
//   site (8780):    the export in out/ as GitHub Pages would serve it, plus the scratch test page under /__m21/
//   foreign (8781): another origin that answers everything, to see whether a fetch from a worker gets out
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const SITE_PORT = 8780;
export const FOREIGN_PORT = 8781;
/** The planned policy of every page (connections policy E2, the parts that matter to scripts and workers). */
export const POLICY = "connect-src 'self' blob: data:; worker-src 'self' blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

const testPage = (query) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<title>M21</title></head><body><script src="/__m21/page.js?${query}"></script></body></html>`;

// A worker file of the site's own that is started by URL (plan D76, third tier): its first lines are the site's, then
// it hands over to Turbopack's entry file, which reads its chunk list from this file's own URL.
const wrapJs = (entry) => `${fs.readFileSync(path.join(HERE, 'probe.js'), 'utf8')}\nimportScripts(${JSON.stringify(entry)});\n`;

// The start of the 3D viewer's reader worker, as WORKER_SOURCE in lib/viewer3d/occt.ts does it (that file starts it
// from a blob: URL already): load occt-import-js and wait for it, which is when embind builds its functions from text.
const OCCT = `self.onmessage = async (e) => { try { importScripts(e.data.base + 'occt-import-js.js'); await occtimportjs({ locateFile: (n) => e.data.base + n }); self.postMessage({ ok: true }); } catch (err) { self.postMessage({ error: String((err && err.message) || err) }); } };`;

/**
 * Starts both servers. `config` is handed to the page as JSON; `onReport(report)` gets what a page posts back.
 * Returns { close(), requests } where `requests` is the list of paths asked of the site since the last reset.
 */
export async function startServers(outDir, config, onReport) {
  const requests = [];
  const foreignHits = [];
  const site = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${SITE_PORT}`);
    const p = decodeURIComponent(url.pathname);
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (p === '/__m21/test.html') return send(200, TYPES['.html'], testPage(url.searchParams.toString()));
    if (p === '/__m21/page.js') return send(200, TYPES['.js'], fs.readFileSync(path.join(HERE, 'page.js')));
    if (p === '/__m21/probe.js') return send(200, TYPES['.js'], fs.readFileSync(path.join(HERE, 'probe.js')));
    if (p === '/__m21/noop.js') return send(200, TYPES['.js'], 'self.__m21noop = (self.__m21noop || 0) + 1;');
    if (p === '/__m21/wrap.js') return send(200, TYPES['.js'], wrapJs(url.searchParams.get('entry') || ''));
    if (p === '/__m21/occt.js') return send(200, TYPES['.js'], OCCT);
    if (p === '/__m21/x') return send(200, TYPES['.txt'], 'own');
    if (p === '/__m21/config.json') return send(200, TYPES['.json'], JSON.stringify({ ...config, foreign: `http://127.0.0.1:${FOREIGN_PORT}` }));
    if (p === '/__m21/requests') { const body = JSON.stringify(requests.splice(0)); return send(200, TYPES['.json'], body); }
    if (p === '/__m21/report' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => { send(200, TYPES['.txt'], 'ok'); try { onReport(JSON.parse(body)); } catch (e) { onReport({ error: String(e) }); } });
      return;
    }
    // The export: /a/b is out/a/b, out/a/b.html or out/a/b/index.html, never outside out/.
    const rel = path.normalize(p).replace(/^[\\/]+/, '');
    const base = path.join(outDir, rel);
    if (!base.startsWith(outDir)) return send(403, TYPES['.txt'], 'no');
    const file = [base, base + '.html', path.join(base, 'index.html')].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    if (!file) return send(404, TYPES['.txt'], 'not found');
    requests.push(p);
    // An exported page with the planned policy, placed as the plan says: after the charset meta, before any script.
    if (file.endsWith('.html') && url.searchParams.has('m21csp')) {
      const html = fs.readFileSync(file, 'utf8');
      const at = /<meta charSet="utf-8"[^>]*>/i.exec(html);
      if (!at) return send(500, TYPES['.txt'], 'no charset meta in ' + rel);
      const cut = at.index + at[0].length;
      return send(200, TYPES['.html'], html.slice(0, cut) + `<meta http-equiv="Content-Security-Policy" content="${POLICY}">` + html.slice(cut));
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  const foreign = http.createServer((req, res) => {
    foreignHits.push(req.url);
    const js = req.url.split('?')[0].endsWith('.js');
    res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': js ? 'text/javascript' : 'text/plain' });
    res.end(js ? 'self.__m21foreign = 1;' : 'foreign');
  });
  const listen = (srv, port) => new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(port, '127.0.0.1', resolve); });
  await listen(site, SITE_PORT);
  await listen(foreign, FOREIGN_PORT);
  return {
    requests, foreignHits,
    close: () => new Promise((resolve) => { site.closeAllConnections?.(); foreign.closeAllConnections?.(); site.close(() => foreign.close(() => resolve())); }),
  };
}
