// M21, question 3: how the Turbopack build emits the site's workers. Static reading of out/_next/static/chunks.
// Usage: node workers.mjs [outDir] [--json]
//
// What Next.js 16.4.6 (Turbopack) does with `new Worker(new URL('./x.worker.ts', import.meta.url), opts)`:
//   page:   <require>(LOADER_ID)(Worker, opts)
//   loader: LOADER_ID, e => e.v(e.r(F_ID).f("static/chunks/turbopack-worker-<hash>.js", [chunk, ..., runtime]))
//   f:      builds  new URL(base + entry, location.origin)  with  #params=<JSON [chunk URLs reversed, suffix, base, ...]>
//           and calls  new Worker(url, { ...opts, type: undefined })
// so every worker shares one entry file, is a classic worker, and gets its chunk list in the URL's fragment.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');

// Strings that only one worker's code holds, to name the loaders the browser run drives (and a few more).
export const MARKERS = {
  'hash (lib/hash/hash.worker.ts)': { has: ['BLAKE2s-256', 'RIPEMD-160', 'jobId'] },
  'serial trial (lib/logging/worker/trial.worker.ts)': { has: ['slowLine', 'type:"ready"'], not: ['__SERIAL_WORKER__'] },
  'fft dsp (lib/fft/worker/dspWorker.ts)': { has: ['phase:"reading"'] },
  'qr scan (lib/qrread/scan.worker.ts)': { has: ['/qr/zxing_reader.wasm'] },
  'resistor combine (lib/resistor/combine.worker.ts)': { has: ['suggestions:', 'progress:'] },
  'serial (lib/serial/worker/serial.worker.ts)': { has: ['__SERIAL_WORKER__'] },
  'plotter engine (lib/plotter/worker/entry.ts)': { has: ['no 2D context in the worker'] },
  'em-sim fdtd (lib/emsim/fdtd.worker.ts, new Function in fdtd/cpu.ts)': { has: ['Function(`return ('] },
};

// What a worker's code could use to reach the network or to make code from text.
const APIS = {
  fetch: /(?<![.\w$])fetch\(/g,
  XMLHttpRequest: /XMLHttpRequest/g,
  WebSocket: /new WebSocket\(/g,
  EventSource: /new EventSource\(/g,
  importScripts: /importScripts\s*[.(]/g,
  'import()': /(?<![.\w$])import\(/g,
  'lazy chunks': /\b\w\.A\(\d+\)/g,
  eval: /(?<![.\w$])eval\(/g,
  'new Function': /new Function\(|(?<![.\w$])Function\(/g,
  WebAssembly: /WebAssembly\.(?:instantiate|compile|Module|instantiateStreaming|compileStreaming)/g,
  'self.location': /(?<![.\w$])(?:self\.|globalThis\.)?location\.(?:href|origin|pathname)/g,
};

function count(text, re) { re.lastIndex = 0; let n = 0; while (re.exec(text)) n += 1; return n; }

export function readBuild(outDir) {
  const dir = path.join(outDir, '_next', 'static', 'chunks');
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.js'));
  const text = new Map();
  const get = (name) => { let t = text.get(name); if (t === undefined) text.set(name, (t = fs.readFileSync(path.join(dir, name), 'utf8'))); return t; };
  const loaders = new Map();
  const calls = [];
  const others = [];
  let fModule = null;
  const loaderRe = /(\d+),(\w)=>\{\2\.v\(\2\.r\((\d+)\)\.f\("([^"]+)",\[([^\]]*)\]\)\)\}/g;
  const callRe = /\w\.r\((\d+)\)\((Worker|SharedWorker)(?:,(\{[^}]*\}))?\)/g;
  const otherRe = /new (Worker|SharedWorker)\(([^)]{0,70})/g;
  for (const name of names) {
    const t = get(name);
    if (!t.includes('Worker')) continue;
    let m;
    loaderRe.lastIndex = 0;
    while ((m = loaderRe.exec(t))) {
      if (!loaders.has(m[1])) loaders.set(m[1], { id: m[1], fId: m[3], entry: m[4], chunks: m[5].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean), definedIn: name });
    }
    callRe.lastIndex = 0;
    while ((m = callRe.exec(t))) calls.push({ id: m[1], ctor: m[2], opts: m[3] || '', in: name });
    otherRe.lastIndex = 0;
    while ((m = otherRe.exec(t))) others.push({ ctor: m[1], arg: m[2], in: name });
    const f = /\.name,\w=\w\.b,[\s\S]{0,520}?new \w\(\w,\w\?\{\.\.\.\w,type:void 0\}:void 0\)/.exec(t);
    if (f && !fModule) fModule = { in: name, text: f[0] };
  }
  const size = (name) => fs.statSync(path.join(dir, path.basename(name))).size;
  const list = [...loaders.values()].map((l) => {
    const files = l.chunks.map((c) => path.basename(c));
    const own = files.filter((f) => !f.startsWith('turbopack-'));
    const apis = {};
    for (const [api, re] of Object.entries(APIS)) { const n = own.reduce((a, f) => a + count(get(f), re), 0); if (n) apis[api] = n; }
    const all = own.map(get).join('\n');
    const name = Object.keys(MARKERS).find((k) => MARKERS[k].has.every((s) => all.includes(s)) && !(MARKERS[k].not || []).some((s) => all.includes(s))) || '';
    const mine = calls.filter((c) => c.id === l.id);
    return {
      ...l, name, files, bytes: files.reduce((a, f) => a + size(f), 0), apis,
      callSites: mine.length, callerChunks: new Set(mine.map((c) => c.in)).size,
      opts: [...new Set(mine.map((c) => c.opts || '(none)'))].join(' '), ctor: [...new Set(mine.map((c) => c.ctor))].join(' '),
    };
  }).sort((a, b) => Number(a.id) - Number(b.id));
  const entries = [...new Set(list.map((l) => l.entry))].map((e) => {
    const t = get(path.basename(e));
    return {
      path: e, bytes: Buffer.byteLength(t), text: t,
      readsLocationHref: /new URL\(location\.href\)/.test(t), readsParams: t.includes('#params=') && t.includes('searchParams.get("params")'),
      resolvesAgainstOrigin: /new URL\(\w,location\.origin\)/.test(t), refusesForeignOrigin: t.includes('Refusing to load script from foreign origin'),
      importScripts: t.includes('importScripts.apply(self,'),
      setsGlobals: ['TURBOPACK_NEXT_CHUNK_URLS', 'TURBOPACK_ASSET_SUFFIX', 'TURBOPACK_CHUNK_BASE_PATH'].filter((g) => t.includes(g)),
    };
  });
  const runtimes = [...new Set(list.flatMap((l) => l.files.filter((f) => f.startsWith('turbopack-'))))].map((f) => {
    const t = get(f);
    const apis = {};
    for (const [api, re] of Object.entries(APIS)) { const n = count(t, re); if (n) apis[api] = n; }
    return {
      file: f, bytes: Buffer.byteLength(t), apis, isRuntime: t.includes('loadChunkCached'),
      basePath: (/"string"==typeof TURBOPACK_CHUNK_BASE_PATH\?TURBOPACK_CHUNK_BASE_PATH:"([^"]*)"/.exec(t) || [])[1],
      workerLoad: /"function"==typeof importScripts\)[\s\S]{0,120}?importScripts\(\w\)/.test(t),
    };
  });
  // Worker constructors that do not go through the loader: vendor code that makes its own blob:, or a URL in public/.
  const direct = others.filter((o) => !/^\w,\w\?\{/.test(o.arg)).map((o) => ({ ...o, how: /createObjectURL|workerSourceURL|Blob/.test(o.arg) ? 'blob: made by the library' : 'a URL from a variable or function' }));
  return { dir, chunkFiles: names.length, loaders: list, entries, runtimes, fModule, direct, calls };
}

export function report(outDir) {
  const b = readBuild(outDir);
  const L = [];
  L.push(`Workers in the Turbopack build (${b.chunkFiles} .js chunks in ${b.dir})`);
  for (const e of b.entries) L.push(`  entry file shared by every worker: ${e.path} (${e.bytes} bytes): reads location.href ${e.readsLocationHref ? 'yes' : 'NO'}, takes ?params= or #params= ${e.readsParams ? 'yes' : 'NO'}, resolves chunk URLs against location.origin ${e.resolvesAgainstOrigin ? 'yes' : 'NO'}, refuses another origin ${e.refusesForeignOrigin ? 'yes' : 'NO'}, importScripts ${e.importScripts ? 'yes' : 'NO'}`);
  L.push(`  the loader's constructor call: ${b.fModule ? b.fModule.text.slice(-44) + '  (in ' + b.fModule.in + ': the type option is dropped, every worker is classic)' : 'NOT FOUND (the build changed: read the chunk that defines .f)'}`);
  const rt = b.runtimes.filter((r) => r.isRuntime);
  for (const r of rt) L.push(`  runtime in the worker: ${r.file} (${r.bytes} bytes), default chunk base "${r.basePath}" unless TURBOPACK_CHUNK_BASE_PATH is set, loads later chunks with importScripts(base + path) ${r.workerLoad ? 'yes' : 'NO'}; APIs in it: ${Object.keys(r.apis).join(', ') || 'none'}`);
  L.push(`  loaders: ${b.loaders.length}, call sites: ${b.calls.length} in ${new Set(b.calls.map((c) => c.in)).size} chunks, entry files: ${b.entries.length}`);
  L.push('  loader   written as        chunks   bytes  sites  APIs in the worker\'s own chunks (count)                      name');
  for (const l of b.loaders) L.push(`  ${l.id.padStart(6)}   ${(l.opts.includes('module') ? 'module' : 'classic').padEnd(8)} ${String(l.files.length).padStart(13)} ${String(l.bytes).padStart(8)} ${String(l.callSites).padStart(5)}   ${(Object.entries(l.apis).map(([k, v]) => `${k} ${v}`).join(', ') || 'none').padEnd(60)} ${l.name}`);
  const by = new Map();
  for (const d of b.direct) { const k = `${d.how}: new ${d.ctor}(${d.arg.slice(0, 34)}…`; by.set(k, (by.get(k) || 0) + 1); }
  L.push(`  worker constructors outside the loader: ${b.direct.length}`);
  for (const [k, n] of by) L.push(`    ${n} × ${k}`);
  return { text: L.join('\n'), build: b };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outDir = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'out'));
  if (!fs.existsSync(outDir)) { console.error(`No ${outDir}: run npm run build:export first.`); process.exit(2); }
  const r = report(outDir);
  if (args.includes('--json')) console.log(JSON.stringify({ ...r.build, entries: r.build.entries.map(({ text, ...e }) => e) }, null, 1));
  else console.log(r.text);
}
