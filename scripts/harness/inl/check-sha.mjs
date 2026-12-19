// Step K12 (BL281): the analyser's own streamed SHA-256 (lib/inl/worker/sha256.ts) against Web Crypto's digest of the
// whole file: on the owner's A0.CSV (exact path; --dir <folder> or the default) read by the real reader
// (lib/inl/logs.ts `readPart`, each read tapped, nothing left for the end), and on a file over 512 MiB made here in
// out/ (read in order as a CSV would be, then again with every read out of order so `finish` reads it all), its
// throughput printed; the file is deleted after. Compiles only what it needs into out/.build-sha.
// Usage: node check-sha.mjs [--dir <folder of A0.CSV>] [--mib 560]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openAsBlob, readFileSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, 'out', '.build-sha');
const args = process.argv.slice(2);
const dir = args.includes('--dir') ? args[args.indexOf('--dir') + 1] : 'C:\\Users\\jonathse\\OneDrive - NTNU\\MEAS';
const mib = args.includes('--mib') ? Number(args[args.indexOf('--mib') + 1]) : 560;
let fails = 0;
const ok = (c, what, detail = '') => {
  if (!c) fails++;
  console.log(`${c ? 'PASS' : 'FAIL'} ${what}${detail ? ` — ${detail}` : ''}`);
};

const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
const cfg = join(build, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: ['lib/inl/worker/sha256.ts', 'lib/inl/logs.ts'].map((f) => join(root, f)),
}));
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const { StreamHash } = require(join(build, 'lib', 'inl', 'worker', 'sha256.js'));
const { readPart } = require(join(build, 'lib', 'inl', 'logs.js'));
const { byteSource } = require(join(build, 'lib', 'waveforms', 'stream', 'index.js'));
const web = async (buf) => Buffer.from(await webcrypto.subtle.digest('SHA-256', buf)).toString('hex');

// The owner's A0.CSV through the real reader.
const a0 = join(dir, 'A0.CSV');
if (existsSync(a0)) {
  const bytes = readFileSync(a0);
  const want = await web(bytes);
  const h = new StreamHash();
  const part = await readPart({ name: 'A0.CSV', data: new Blob([bytes]) }, { wrap: (s) => h.wrap(s) });
  const tapped = h.done;
  const got = await h.finish(byteSource(new Blob([bytes])));
  ok(got === want && tapped === bytes.length && part.values.length > 0, `A0.CSV (${(bytes.length / 2 ** 20).toFixed(2)} MiB, ${part.values.length} readings): hashed as the reader streamed it, equal to Web Crypto`, `${got.slice(0, 16)}… tapped ${tapped} of ${bytes.length} B`);
} else console.log(`NOTE ${a0} not found: the A0 check is left out`);

// A file over 512 MiB made here.
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const big = join(out, 'k12-sha-big.bin');
try {
  const n = mib * 2 ** 20;
  await new Promise((res, rej) => {
    const ws = createWriteStream(big);
    const piece = Buffer.alloc(4 * 2 ** 20);
    let s = 0x9e3779b9;
    let left = n;
    const more = () => {
      while (left > 0) {
        for (let i = 0; i < piece.length; i += 4) {
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          piece.writeInt32LE(s | 0, i);
        }
        const k = Math.min(left, piece.length);
        left -= k;
        if (!ws.write(Buffer.from(piece.subarray(0, k)))) return void ws.once('drain', more);
      }
      ws.end(res);
    };
    ws.on('error', rej);
    more();
  });
  ok(n > 512 * 2 ** 20, `made ${big} of ${mib} MiB (over 512 MiB)`);
  const want = await web(readFileSync(big));
  const blob = await openAsBlob(big);
  // In order, 1 MiB reads, as a CSV is read.
  const a = new StreamHash();
  const src = a.wrap(byteSource(blob));
  const t0 = performance.now();
  for (let o = 0; o < n; o += 2 ** 20) await src.read(o, 2 ** 20);
  const got = await a.finish(byteSource(blob));
  const s1 = (performance.now() - t0) / 1000;
  ok(got === want, `${mib} MiB read in order: the streamed SHA-256 equals Web Crypto's`, `${got.slice(0, 16)}…, ${(mib / s1).toFixed(0)} MiB/s with the reads`);
  // Out of order: the end read first, nothing tapped in order, all read again by finish.
  const b = new StreamHash();
  const sb = b.wrap(byteSource(blob));
  await sb.read(n - 4096, 4096);
  const t1 = performance.now();
  const got2 = await b.finish(byteSource(blob), {}, () => {});
  const s2 = (performance.now() - t1) / 1000;
  ok(got2 === want, `${mib} MiB read out of order: finish reads it all and equals Web Crypto's`, `${(mib / s2).toFixed(0)} MiB/s`);
} finally {
  rmSync(big, { force: true });
  console.log(`deleted ${big}: ${!existsSync(big)}`);
  rmSync(build, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
