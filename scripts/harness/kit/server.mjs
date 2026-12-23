// Servers for a harness: the static export as GitHub Pages serves it (in this process, no packages), `next start`,
// or any other server command. Each is refused when its port already answers, waited for until it answers (with a
// limit), and ended with its children: by `stop()`, on every way out of the process (cleanup.mjs), and, for a Node
// server, by itself when the harness is stopped from outside (orphan.mjs).

import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { killTree, ROOT, track } from './cleanup.mjs';
import { loadSample } from './results.mjs';
import { waitFor } from './wait.mjs';

export { ROOT };
export const OUT = join(ROOT, 'out');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf', '.map': 'application/json',
};

/** Whether anything accepts a connection on `port` of this computer (IPv4 or IPv6 loopback). */
export function portInUse(port, ms = 300) {
  // Asked by connecting, not by binding: Windows lets a second program bind 0.0.0.0 beside one on 127.0.0.1.
  const tryHost = (host) => new Promise((done) => {
    const s = connect({ port, host });
    const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(ms, () => end(false));
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
  return Promise.all([tryHost('127.0.0.1'), tryHost('::1')]).then((r) => r.some(Boolean));
}

/** A port nothing listens on now, for a server that must be told its port (`next start`): asked from the system. */
export function freePort() {
  return new Promise((ok, no) => {
    const s = createServer();
    s.once('error', no);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

const taken = (port) => new Error(`port ${port} is already in use: stop what serves it first, or use another port (the kit never stops a process it did not start)`);

/**
 * Serves the folder `dir` on 127.0.0.1 as GitHub Pages does: `/a/b` is `a/b`, `a/b.html` or `a/b/index.html`, and a
 * path that is not there gets `404.html` with status 404. `virtual` maps paths to bodies kept in memory. `port: 0`
 * (the default) takes any free port, so two harnesses never meet. Returns `{ base, port, stop }`.
 */
export async function serveStatic({ dir = OUT, port = 0, virtual = {} } = {}) {
  const root = resolve(dir);
  if (!existsSync(root)) throw new Error(`${root} is missing${root === resolve(OUT) ? ': run `npm run build:export` first' : ''}`);
  if (port !== 0 && await portInUse(port)) throw taken(port);
  const fileFor = (urlPath) => {
    let clean;
    try { clean = normalize(decodeURIComponent(urlPath.split(/[?#]/)[0])).replace(/^[/\\]+/, ''); } catch { return null; }
    const base = resolve(root, clean);
    if (base !== root && !base.startsWith(root + sep)) return null;
    for (const f of [base, `${base}.html`, join(base, 'index.html')]) {
      if (existsSync(f) && statSync(f).isFile()) return f;
    }
    return null;
  };
  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split(/[?#]/)[0];
    if (Object.hasOwn(virtual, path)) {
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(virtual[path]);
      return;
    }
    const file = fileFor(req.url ?? '/');
    if (!file) {
      const nf = join(root, '404.html');
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      if (existsSync(nf)) createReadStream(nf).pipe(res); else res.end('404');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  await new Promise((ok, no) => {
    server.once('error', (e) => no(e.code === 'EADDRINUSE' ? taken(port) : e));
    server.listen(port, '127.0.0.1', ok);
  });
  const at = server.address().port;
  const stop = track(
    () => { server.closeAllConnections(); server.close(); },
    () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  );
  return { base: `http://127.0.0.1:${at}`, port: at, stop };
}

/**
 * Starts a server command and waits until `http://<host>:<port><path>` answers (`timeout`, 60 s). Refuses a port
 * that already answers. Returns `{ base, port, pid, stop }`; `stop()` ends the process with its children and waits
 * until the port is free again. When the process ends before it answers, the error has the last of what it printed.
 */
export async function startProcess({ command, args = [], cwd = ROOT, env = {}, port, host = '127.0.0.1', path = '/', timeout = 60_000, what = 'the server' }) {
  if (!(port > 0)) throw new Error('startProcess: give the port the server will listen on');
  if (await portInUse(port)) throw taken(port);
  await loadSample();
  const node = command === process.execPath;
  const child = spawn(command, node ? ['--import', new URL('./orphan.mjs', import.meta.url).href, ...args] : args, {
    cwd, env: { ...process.env, ...env, HARNESS_KIT_PARENT: String(process.pid) },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32',
  });
  let tail = '';
  const keep = (d) => { tail = (tail + d).slice(-2000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  let spawnError = null;
  child.once('error', (e) => { spawnError = e; });
  const gone = () => spawnError !== null || child.exitCode !== null || child.signalCode !== null;
  const stop = track(() => killTree(child.pid), async () => {
    killTree(child.pid);
    await waitFor(`${what} (pid ${child.pid}) to end`, gone, { timeout: 10_000 });
    await waitFor(`port ${port} to be free after ${what} was stopped`, async () => !(await portInUse(port)), { timeout: 10_000, every: 100 });
  });
  const base = `http://${host}:${port}`;
  const answers = async () => {
    if (gone()) return 'gone';
    try { return (await fetch(base + path, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
  };
  let state;
  try {
    state = await waitFor(`${what} to answer on ${base}${path}`, answers, { timeout, every: 250 });
  } catch (e) {
    await stop().catch(() => {});
    throw new Error(`${e.message}${tail.trim() ? `; it printed: ${tail.trim().split('\n').slice(-6).join(' | ')}` : ''}`);
  }
  if (state === 'gone') {
    await stop().catch(() => {});
    throw new Error(`${what} ended before it answered (${spawnError ? spawnError.message : `exit ${child.exitCode ?? child.signalCode}`})${tail.trim() ? `; it printed: ${tail.trim().split('\n').slice(-6).join(' | ')}` : ''}`);
  }
  return { base, port, pid: child.pid, stop };
}

const nextBin = (root) => join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

/**
 * `next build` in `root`, as a harness wants it: tried once more when it fails (Next.js stops the first build of an
 * agent session when the installed version has an advisory), and `next-env.d.ts` and `AGENTS.md` written back when
 * the build changed them. Throws when the build fails; returns the seconds it took.
 */
export function buildNext({ root = ROOT } = {}) {
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(root, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync(process.execPath, [nextBin(root), 'build'], { cwd: root, stdio: 'inherit' });
  const t0 = performance.now();
  let b = build();
  if (b.status !== 0) { console.log('=== next build failed once: trying again'); b = build(); }
  for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  if (b.status !== 0) throw new Error(`next build failed (exit ${b.status ?? b.signal})`);
  return +((performance.now() - t0) / 1000).toFixed(0);
}

/** `next start` on `port` for the build in `root/.next` (see `buildNext`). Returns `{ base, port, pid, stop }`. */
export async function startNext({ port, root = ROOT, path = '/', timeout = 60_000 } = {}) {
  if (!existsSync(join(root, '.next', 'BUILD_ID'))) throw new Error('no build in .next: run buildNext() or `npx next build` first');
  return startProcess({ command: process.execPath, args: [nextBin(root), 'start', '-p', String(port)], cwd: root, port, host: 'localhost', path, timeout, what: 'next start' });
}
