// M17 and the rest of M8 of the Log hub plan: the local servers of the browser run. Node built-ins only, 127.0.0.1 only.
//   8790        the site over http: the scratch cases under /__m17/, and the export with the temporary m17 pages
//   8791–8793   three other origins over http (f1, f2, f3): they answer everything and count what reaches them
//   8795        the scratch cases over https (self-signed certificate made for the run)
//   8796–8798   the three other origins over https
// Every server also accepts a WebSocket at any path.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
export const PORT = { site: 8790, f: [0, 8791, 8792, 8793], tlsSite: 8795, tlsF: [0, 8796, 8797, 8798] };

/** What a page or worker is told about its surroundings (prepended to every client file as self.M17CFG). */
const config = (tls) => {
  const s = tls ? 's' : '';
  const site = tls ? PORT.tlsSite : PORT.site;
  const f = tls ? PORT.tlsF : PORT.f;
  return {
    tls,
    own: `http${s}://${HOST}:${site}`,
    wsOwn: `ws${s}://${HOST}:${site}/__m17/ws`,
    f: f.map((p) => (p ? `http${s}://${HOST}:${p}` : null)),
    ws: f.map((p) => (p ? `ws${s}://${HOST}:${p}` : null)),
  };
};

// ---- The policies of the temporary Next.js pages (setup.mjs writes the same texts into the pages) ----
const H = config(false);
/** The planned policy of every page (connections policy E2). */
export const SITE_POLICY = "connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; frame-src 'none'; object-src 'none'; form-action 'self'; base-uri 'self'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";
/** The Log hub's strict policy as planned (D64): the same, wss: added, and hashes in place of 'unsafe-inline'. */
export const hubPolicy = (hashes) => `connect-src 'self' blob: data: wss:; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; frame-src 'none'; object-src 'none'; form-action 'self'; base-uri 'self'; worker-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`;
export const PAGE_POLICY = {
  A: `connect-src 'self' ${H.f[1]} ${H.f[2]}`, // m17-a, by next/head
  B: `connect-src 'self' ${H.f[2]} ${H.f[3]}`, // m17-b, by next/head
  S: `connect-src 'self'`, // m17-s, by next/head
  D: `connect-src 'self' ${H.f[1]} ${H.f[3]}`, // m17-d, by pages/_document.tsx
  L: SITE_POLICY, // put into m17-n's exported HTML by this server in the mode "planned"
  // H: hubPolicy(...), put into m17-h's exported HTML in the mode "planned"
};

/**
 * The client-side navigation scenarios. `raw`: the export as built. `planned`: the policies put into the HTML after
 * the build, as the plan says (after the charset meta): the site policy L on m17-n, the hub's policy H on m17-h.
 * A step is "<how> <page>": load (a full load that starts the scenario), link (next/link), href (a plain <a href>).
 */
export const SCENARIOS = [
  ['raw', 'load a', 'link b', 'link n', 'link a'],
  ['raw', 'load b', 'link a'],
  ['raw', 'load a', 'link s', 'link a'],
  ['raw', 'load s', 'link a', 'link n'],
  ['raw', 'load n', 'link a', 'link n'],
  ['raw', 'load a', 'href b', 'href n', 'href s', 'href a'],
  ['raw', 'load d', 'link a', 'link d'],
  ['raw', 'load a', 'link d'],
  ['planned', 'load n', 'link h', 'href h', 'link n', 'link h'],
].map(([mode, ...steps]) => ({ mode, steps: steps.map((s) => { const [how, page] = s.split(' '); return { how, page }; }) }));

// ---- The scratch cases: each is one document with its own meta policy; cases.js holds what each does ----
const caseTable = (c) => ({
  core: { policy: `connect-src 'self'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'` },
  narrow: { policy: `connect-src 'self' ${c.f[1]} ${c.ws[1]}; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'` },
  'data-a': { policy: `connect-src 'self' ${c.f[1]}; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'` },
  'data-b': { policy: `connect-src 'self' ${c.f[1]}` },
  'data-c': { policy: `connect-src 'self' ${c.f[1]}; worker-src 'self' blob: data:; script-src 'self'` },
  early: {
    // An inline and an external script BEFORE the meta, an inline one after it.
    pre: `<script>
window.__early = {
  inlineRan: true,
  fn: function () { try { return 'allowed ' + new Function('return 7')(); } catch (e) { return 'blocked ' + e.name; } },
  fetch: function (tag) { return fetch(${JSON.stringify(c.f[1])} + '/x?early-' + tag, { cache: 'no-store' }).then(function (r) { return 'allowed ' + r.status; }, function (e) { return 'blocked ' + e.name; }); }
};
window.__early.fnBefore = window.__early.fn();
window.__early.fetchBefore = window.__early.fetch('before');
window.__early.timer = new Promise(function (res) { setTimeout(function () { var fn = window.__early.fn(); window.__early.fetch('timer').then(function (f) { res({ fn: fn, fetch: f }); }); }, 400); });
</script><script src="/__m17/early.js"></script>`,
    policy: `script-src 'self'; connect-src 'self'`,
    post: `<script>window.__lateInline = true;</script>`,
  },
  misc: { policy: `form-action 'self'; base-uri 'self'; img-src 'self' blob: data:` },
  'misc-control': { policy: `connect-src 'self'` },
  'ws-self': { policy: `connect-src 'self'` },
  dom: { policy: null },
});
export const CASE_ORDER = ['core', 'narrow', 'data-a', 'data-b', 'data-c', 'early', 'misc', 'misc-control', 'ws-self', 'dom'];
export const casePolicies = (tls) => Object.fromEntries(Object.entries(caseTable(config(tls))).map(([k, v]) => [k, v.policy]));

const caseHtml = (name, c) => {
  const k = caseTable(c)[name];
  return `<!doctype html><html data-case="${name}"><head><meta charset="utf-8">${k.pre || ''}
${k.policy ? `<meta http-equiv="Content-Security-Policy" content="${k.policy}">` : ''}${k.post || ''}
<title>M17 ${name}</title></head><body><script src="/__m17/lib.js"></script><script src="/__m17/cases.js"></script></body></html>`;
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const client = (name) => fs.readFileSync(path.join(HERE, name), 'utf8');

/** The hashes a policy needs for the executable inline scripts of an exported page. */
export function inlineHashes(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=/.test(m[1]) || /type="application\/(ld\+)?json"/.test(m[1]) || !m[2]) continue;
    out.push(`'sha256-${crypto.createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return [...new Set(out)];
}

/** Where the policy metas of an exported page sit: the order of what matters in its static HTML. */
export function headOrder(html) {
  const head = html.slice(0, html.indexOf('</head>'));
  const items = [];
  for (const m of head.matchAll(/<(meta|script|link)\b([^>]*)>/g)) {
    const [, tag, attrs] = m;
    if (tag === 'meta' && /charset/i.test(attrs)) items.push('charset meta');
    else if (tag === 'meta' && /Content-Security-Policy/i.test(attrs)) items.push(`POLICY meta${/data-next-head/.test(attrs) ? ' (next/head)' : ' (no data-next-head)'}`);
    else if (tag === 'script') items.push(/\bsrc=/.test(attrs) ? 'script src' : 'inline script');
    else if (tag === 'link' && /rel="preload"/.test(attrs) && /as="script"/.test(attrs)) items.push('preload of a script');
    else if (tag === 'link' && /rel="stylesheet"/.test(attrs)) items.push('stylesheet');
  }
  const short = [];
  for (const it of items) { const last = short[short.length - 1]; if (last && last[0] === it) last[1]++; else short.push([it, 1]); }
  const firstScript = items.findIndex((x) => x === 'script src' || x === 'inline script');
  const policy = items.findIndex((x) => x.startsWith('POLICY'));
  return {
    order: short.map(([it, n]) => (n > 1 ? `${it} ×${n}` : it)).join(', '),
    policyInHtml: policy >= 0,
    beforeFirstScript: policy >= 0 && (firstScript < 0 || policy < firstScript),
    scriptsInBody: (html.slice(html.indexOf('</head>')).match(/<script\b/g) || []).length,
  };
}

/**
 * Starts every server. `tlsOptions` ({ key, cert }) adds the https ones. Returns the run's state and close().
 * A browser run is started with begin(queue, onDone): the page asks /__m17/next for each next address.
 */
export async function startServers(outDir, tlsOptions) {
  const state = { mode: 'raw', queue: [], cases: {}, steps: [], si: 0, ti: 0, hits: [], onDone: null, hubPolicy: null };

  const insertPolicy = (html, policy) => {
    const at = /<meta charSet="utf-8"[^>]*>/i.exec(html);
    if (!at) return null;
    const cut = at.index + at[0].length;
    return html.slice(0, cut) + `<meta http-equiv="Content-Security-Policy" content="${policy}">` + html.slice(cut);
  };

  // What the driver in a temporary Next.js page gets back after each arrival: the next thing to do.
  const instruction = () => {
    const sc = SCENARIOS[state.si];
    if (state.ti < sc.steps.length) { const st = sc.steps[state.ti]; return { do: 'click', id: `${st.how}-${st.page}` }; }
    return state.si + 1 < SCENARIOS.length ? { do: 'go', url: `/__m17/begin?s=${state.si + 1}` } : { do: 'go', url: '/__m17/next' };
  };

  const site = (tls) => (req, res) => {
    const c = config(tls);
    const url = new URL(req.url, c.own);
    const p = decodeURIComponent(url.pathname);
    const send = (code, type, body, extra) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...extra }); res.end(body); };
    const js = (body) => send(200, TYPES['.js'], `self.M17CFG = ${JSON.stringify(c)};\n${body}`);
    const readBody = (then) => { let b = ''; req.on('data', (x) => (b += x)); req.on('end', () => { let v; try { v = JSON.parse(b); } catch (e) { v = { error: String(e) }; } then(v); }); };
    if (p.startsWith('/__m17/case/')) { const name = p.slice(12); return name in caseTable(c) ? send(200, TYPES['.html'], caseHtml(name, c)) : send(404, TYPES['.txt'], 'no such case'); }
    if (p === '/__m17/lib.js') return js(client('lib.js'));
    if (p === '/__m17/cases.js') return send(200, TYPES['.js'], client('cases.js'));
    if (p === '/__m17/worker.js') return js(client('worker.js'));
    if (p === '/__m17/driver.js') return js(client('lib.js') + '\n' + client('driver.js'));
    if (p === '/__m17/early.js') return send(200, TYPES['.js'], 'window.__earlyExternalRan = true;');
    if (p === '/__m17/x') return send(200, TYPES['.txt'], 'own', { 'access-control-allow-origin': '*' });
    if (p === '/__m17/hits') return send(200, TYPES['.json'], JSON.stringify(state.hits));
    if (p === '/__m17/next') { const to = state.queue.shift() || '/__m17/done'; return send(302, TYPES['.txt'], 'next', { location: to }); }
    if (p === '/__m17/done') { send(200, TYPES['.html'], '<!doctype html><title>done</title>done'); const f = state.onDone; state.onDone = null; if (f) f(); return; }
    if (p === '/__m17/case-report' && req.method === 'POST') return readBody((v) => { state.cases[(tls ? 'https ' : 'http ') + v.case] = v; send(200, TYPES['.txt'], 'ok'); });
    if (p === '/__m17/begin') {
      state.si = Number(url.searchParams.get('s')) || 0; state.ti = 0; state.mode = SCENARIOS[state.si].mode;
      return send(302, TYPES['.txt'], 'begin', { location: `/m17-${SCENARIOS[state.si].steps[0].page}` });
    }
    if (p === '/__m17/arrive' && req.method === 'POST') {
      return readBody((v) => {
        const sc = SCENARIOS[state.si];
        const st = sc.steps[state.ti] || { how: '?', page: '?' };
        state.steps.push({ ...v, scenario: state.si, step: state.ti, how: st.how, want: st.page, hubPolicy: state.hubPolicy });
        if (v.stalled) state.ti = sc.steps.length; else state.ti++;
        send(200, TYPES['.json'], JSON.stringify(instruction()));
      });
    }
    // The export: /a/b is out/a/b, out/a/b.html or out/a/b/index.html, never outside out/.
    if (!outDir) return send(404, TYPES['.txt'], 'no export');
    const rel = path.normalize(p).replace(/^[\\/]+/, '');
    const base = path.join(outDir, rel);
    if (!base.startsWith(outDir)) return send(403, TYPES['.txt'], 'no');
    const file = [base, base + '.html', path.join(base, 'index.html')].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    if (!file) return send(404, TYPES['.txt'], 'not found');
    const page = /^m17-([a-z])\.html$/.exec(path.basename(file));
    if (page && state.mode === 'planned' && (page[1] === 'n' || page[1] === 'h')) {
      const html = fs.readFileSync(file, 'utf8');
      const policy = page[1] === 'n' ? SITE_POLICY : (state.hubPolicy = hubPolicy(inlineHashes(html)));
      const withPolicy = insertPolicy(html, policy);
      return withPolicy ? send(200, TYPES['.html'], withPolicy) : send(500, TYPES['.txt'], 'no charset meta in ' + rel);
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  };

  const foreign = (port) => (req, res) => {
    state.hits.push(`${port} ${req.url}`);
    const p = req.url.split('?')[0];
    if (p.endsWith('.png')) { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return res.end(PNG); }
    if (p.startsWith('/form')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>form</title>got the form'); }
    res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/plain', 'cache-control': 'no-store' });
    res.end('foreign');
  };

  // The least a WebSocket needs: the opening handshake. Nothing is sent afterwards; the page closes it.
  const upgrade = (port) => (req, socket) => {
    state.hits.push(`${port} WS ${req.url}`);
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('error', () => {});
    socket.on('data', () => socket.destroy());
  };

  const servers = [];
  const listen = (srv, port) => new Promise((resolve, reject) => { srv.on('upgrade', upgrade(port)); srv.once('error', reject); srv.listen(port, HOST, resolve); servers.push(srv); });
  await listen(http.createServer(site(false)), PORT.site);
  for (const port of PORT.f.slice(1)) await listen(http.createServer(foreign(port)), port);
  if (tlsOptions) {
    await listen(https.createServer(tlsOptions, site(true)), PORT.tlsSite);
    for (const port of PORT.tlsF.slice(1)) await listen(https.createServer(tlsOptions, foreign(port)), port);
  }
  return {
    state,
    /** Clears what the last browser left and sets the addresses the next one walks through. Resolves at /__m17/done. */
    begin(queue) {
      Object.assign(state, { mode: 'raw', queue: queue.slice(), si: 0, ti: 0, hubPolicy: null });
      state.hits.length = 0;
      return new Promise((resolve) => { state.onDone = resolve; });
    },
    take() { const r = { cases: state.cases, steps: state.steps }; state.cases = {}; state.steps = []; return r; },
    close: () => Promise.all(servers.map((s) => new Promise((resolve) => { s.closeAllConnections?.(); s.close(() => resolve()); }))),
  };
}
