// Made lib/serial/logger/oldDataFixture.ts once (step L0 of docs/log-hub/engine-steps.md): two sessions in a browser's
// private storage as released code wrote them, and what that code itself said and did when it found them. It takes the
// code from the history, compiles it in a temporary folder and never touches today's. Do not run it again for a newer
// commit: the fixture is worth something because it is old. `node make-old-data.mjs [file]` writes to another file, to
// compare.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';

const enc = new TextEncoder();
const tmp = mkdtempSync(join(tmpdir(), 'yotasage-old-data-'));

/** `require` over the modules `files` (and what they import) of `lib/` at `commit`. */
function released(commit, files) {
  const src = join(tmp, commit);
  const out = join(src, 'compiled');
  mkdirSync(out, { recursive: true });
  spawnSync('tar', ['-xf', '-'], { cwd: src, input: execFileSync('git', ['archive', commit, 'lib'], { cwd: ROOT, maxBuffer: 1 << 30 }) });
  const compilerOptions = {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', skipLibCheck: true, strict: false,
    outDir: out, rootDir: join(src, 'lib'), typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'],
  };
  writeFileSync(join(src, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: files.map((f) => join(src, 'lib', `${f}.ts`)) }));
  const r = spawnSync(process.execPath, [join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(src, 'tsconfig.json')], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${commit}: ${r.stdout}${r.stderr}`);
  writeFileSync(join(out, 'package.json'), '{"type":"commonjs"}');
  const req = createRequire(join(out, 'x.js'));
  return (f) => req(`./${f}.js`);
}

// --- a folder as text, and back ------------------------------------------------------------------------------------

/** Path → its bytes: as they are when they are text, else `{ b64 }`. */
function pack(dir, prefix = '', out = {}) {
  for (const it of dir.items.values()) {
    if (it.kind === 'directory') pack(it, `${prefix}${it.name}/`, out);
    else {
      const b = Buffer.from(it.bytes());
      const s = b.toString('utf8');
      out[prefix + it.name] = Buffer.from(s, 'utf8').equals(b) && !/[\0-\x08\x0e-\x1f]/.test(s) ? s : { b64: b.toString('base64') };
    }
  }
  return out;
}

async function unpack(MemDir, name, files) {
  const root = new MemDir(name);
  for (const [path, data] of Object.entries(files)) {
    const parts = path.split('/');
    let d = root;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
    await w.write(typeof data === 'string' ? enc.encode(data) : new Uint8Array(Buffer.from(data.b64, 'base64')));
    await w.close();
  }
  return root;
}

// --- what the code finds and does (oldData.test.ts asks today's code the same) ---------------------------------------

const DAY = 86_400_000;
const no = () => false;

/** The names of every file under `dir`, and a hash of their names and bytes. */
function tree(dir) {
  const files = [];
  const walk = (d, prefix) => {
    for (const it of d.items.values()) {
      if (it.kind === 'directory') walk(it, `${prefix}${it.name}/`);
      else files.push([prefix + it.name, it.bytes()]);
    }
  };
  walk(dir, '');
  files.sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const h = createHash('sha256');
  for (const [name, bytes] of files) h.update(`${name} ${bytes.length}\n`).update(bytes);
  return { left: files.map(([name]) => name.slice(name.indexOf('/') + 1)).join(' '), hash: h.digest('hex').slice(0, 16) };
}

async function observe(code, name, files, wall) {
  const { MemDir } = code('serial/logger/fakefs');
  const { prune, scanLogs, settle } = code('serial/logger/recover');
  const load = (f = files) => unpack(MemDir, name, f);
  const list = (logs) => logs.map((l) => [l.entry.id, l.entry.name, l.status, l.size, l.keep]);
  const seqs = Object.keys(files).filter((p) => p.includes('/manifest-')).sort((a, b) => JSON.parse(files[a]).seq - JSON.parse(files[b]).seq);
  const newest = seqs.at(-1);
  const out = { scan: list(await scanLogs(await load(), no)), scanNewestSlotCut: list(await scanLogs(await load({ ...files, [newest]: files[newest].slice(0, 200) }), no)), settle: {}, prune: {} };
  const pruned = async (root, days) => ({ ...(await prune(root, no, wall + days * DAY)), ...tree(root) });
  for (const how of ['done', 'keep', 'discard']) {
    const root = await load();
    for (const log of await scanLogs(root, no)) await settle(log, how, wall);
    out.settle[how] = { scan: list(await scanLogs(root, no)), ...tree(root), sameDay: await pruned(root, 0.5), twoDays: await pruned(root, 2) };
  }
  out.prune.sameDay = await pruned(await load(), 0.5);
  out.prune.twoDays = await pruned(await load(), 2);
  return out;
}

/** JSON with a line for each short value. */
function lay(v, pad = '') {
  const flat = JSON.stringify(v);
  if (typeof v !== 'object' || flat.length < 150) return flat;
  const inner = `${pad} `;
  if (Array.isArray(v)) return `[\n${v.map((x) => inner + lay(x, inner)).join(',\n')}\n${pad}]`;
  return `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${lay(x, inner)}`).join(',\n')}\n${pad}}`;
}

// --- the serial monitor's session at 1e2d669b ------------------------------------------------------------------------

async function serial() {
  const code = released('1e2d669b', ['serial/logger/fakefs', 'serial/logger/recover', 'serial/logger/logger', 'serial/logger/copy']);
  const { MemDir, rig, settle } = code('serial/logger/fakefs');
  const { DiskCopy } = code('serial/logger/copy');
  const { LoggerSet } = code('serial/logger/logger');
  const { LineSplitter } = code('serial/lines');
  const { LineStore } = code('serial/store');
  const { BASE, euZone } = code('serial/logger/testkit');
  const { root, time, j } = await rig();
  j.destOf = (f) => (f.format === 'raw' || f.format === 'json' ? 'folder' : 'browser');
  const copy = new DiskCopy(j, new MemDir('picked'), { mono: time.clock, timer: time.timer, clear: time.clear });
  copy.start();
  const opened = [];
  const sink = { open: (f) => (opened.push(f), j.open(f)), write: (f, d) => j.write(f, d), close: (f, r) => j.close(f, r) };
  const set = new LoggerSet({ sink, zone: euZone(), clock: () => ({ stamp: time.now, wall: BASE + time.now }), cpu: () => 0 });
  const capture = { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) (?<unit>\S+)` };
  const [temp, text, json, raw] = [
    set.add({ name: 'board-temp', format: 'csv', captures: [capture] }), set.add({ name: 'board-text', format: 'text' }),
    set.add({ name: 'board-json', format: 'json', captures: [capture] }), set.add({ name: 'board-raw', format: 'raw' }),
  ];
  const store = new LineStore();
  const sp = new LineSplitter(store, {});
  const step = async (s, ms) => {
    const bytes = enc.encode(s);
    set.bytes(bytes, time.now);
    const n = store.end;
    sp.push(bytes, time.now);
    set.lines(store, n, store.end);
    await settle();
    time.advance(ms);
    await settle();
  };
  await step('boot ok\r\nT1 21.50 °C, fan "auto"\r\n', 400);
  await step('T1 21.75 °C\r\nT1 -0.5 °C\r\n', 700);
  await copy.copyNow(); // the first parts of the two files that go to the folder
  raw.stopNow(); // joined in the folder: saved
  await step('T1 22 °C\r\n', 300);
  await copy.idle();
  copy.stop(); // the folder's permission is gone: the JSON log is closed without reaching it
  json.stopNow();
  text.stopNow();
  await step('T1 22.25 °C\r\n', 1200);
  j.write(opened.find((f) => f.logger === 'board-temp'), enc.encode('2026-03-28T12:00:0')); // the row a crash cut
  root.crash();
  if (temp.state !== 'running') throw new Error(temp.state);
  const files = pack(root);
  return { commit: '1e2d669b', root: 'serial', wall: BASE + 60_000, files, old: await observe(code, 'serial', files, BASE + 60_000) };
}

// --- Instrument control's session at 8ae9f6a0 ------------------------------------------------------------------------

async function bench() {
  const code = released('8ae9f6a0', ['serial/logger/fakefs', 'serial/logger/recover', 'bench/log/store', 'bench/log/hmcFormat', 'bench/clock']);
  const { MemDir, settle } = code('serial/logger/fakefs');
  const { BASE, euZone } = code('serial/logger/testkit');
  const { FakeClock } = code('bench/clock');
  const clock = new FakeClock(1000);
  const root = new MemDir('bench');
  const s = await code('bench/log/store').BenchStore.open(root, { clock, time: code('bench/log/hmcFormat').logTime({ stamp: 1000, wall: BASE }, euZone()), lock: false });
  const add = async (k) => {
    const f = s.create(`HMC8012_02997060${k}_2026-03-28_120000_1.csv`, `HMC8012:02997060${k}`, 'csv', clock.now());
    await settle();
    let n = 0;
    const rows = (count) => {
      let t = '';
      for (let i = 0; i < count; i++, n++) t += `2026-03-28 12:00:${String(n % 60).padStart(2, '0')},${(1.25 + n / 1000 + k).toFixed(4)},V\r\n`;
      f.records += count;
      s.write(f, enc.encode(t));
    };
    const batch = (o) => s.batch(s.entry(f), o);
    const close = async () => {
      s.close(f);
      await clock.advance(1500);
    };
    return { f, rows, batch, close, entry: s.entry(f) };
  };
  const [writing, rest, whole, plain] = [await add(1), await add(2), await add(3), await add(4)];
  for (const x of [writing, rest, whole]) {
    x.rows(12);
    await x.batch();
    x.rows(9);
    await x.batch();
    x.rows(3); // stays in the plain file
  }
  plain.rows(5);
  for (const x of [rest, whole, plain]) await x.close();
  await s.compress(whole.entry); // members only
  await s.compress(plain.entry); // `<id>.gz`
  await clock.advance(1500);
  // A batch the crash cut before the manifest named it: a third member and a new plain file nobody lists.
  await writing.batch({ cutAt: () => { throw new Error('crash'); } }).catch((e) => { if (e.message !== 'crash') throw e; });
  s.write(writing.f, enc.encode('2026-03-28 12:0'));
  root.crash();
  const files = pack(root);
  return { commit: '8ae9f6a0', root: 'bench', wall: BASE + 60_000, files, old: await observe(code, 'bench', files, BASE + 60_000) };
}

try {
  let r = 0;
  Math.random = () => (r = (r + 0.6180339887) % 1); // the session names
  const head = `// Two sessions of logs in a browser's private storage as released code wrote them, and in \`old\` what that same code found
// in them and left of them: the serial monitor's by the code at 1e2d669b and Instrument control's, with files cut into
// compressed members, by the code at 8ae9f6a0. Made once by scripts/harness/serial/make-old-data.mjs, on ${process.version}
// (2026-12-30). Never regenerate it from newer code and never edit it by hand: oldData.test.ts reads it to show that
// visitors' logs from before are still found.

/** Bytes that are text as they are, others in base64. */
export type OldBytes = string | { b64: string };
/** A log found: id, name, status, the plain journal file's size and its bytes up to the last whole record. */
export type OldLog = [string, string, string, number, number];
/** The session's files by name, and a hash of the names and bytes of them all. */
export interface OldTree { left: string; hash: string }
export interface OldPruned extends OldTree { files: number; sessions: number }
export interface OldSettled extends OldTree { scan: OldLog[]; sameDay: OldPruned; twoDays: OldPruned }
export interface OldData {
  commit: string;
  root: string;
  /** The clock when the logs are settled; pruned half a day and two days later. */
  wall: number;
  files: Record<string, OldBytes>;
  old: { scan: OldLog[]; scanNewestSlotCut: OldLog[]; settle: Record<'done' | 'keep' | 'discard', OldSettled>; prune: { sameDay: OldPruned; twoDays: OldPruned } };
}

`;
  const text = `${head}export const OLD_SERIAL: OldData = ${lay(await serial())};\n\nexport const OLD_BENCH: OldData = ${lay(await bench())};\n`;
  writeFileSync(process.argv[2] ?? join(ROOT, 'lib', 'serial', 'logger', 'oldDataFixture.ts'), text);
  console.log(`${text.length} characters`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
