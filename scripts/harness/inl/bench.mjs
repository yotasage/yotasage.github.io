// Step L15: the benchmark. The tool's engine (lib/inl/worker/core, as the page's worker runs it) and three quick
// scripts an engineer would write instead (bench/inl_numpy.py, bench/inl_matlab.m, bench/inl_excel.ps1) on the
// owner's A0/B0 (owner-files.mjs: --a and --b in --dir, one file each, read by exact path, never by listing the folder;
// other files of the folder are not read): wall-clock time, max |DNL| and |INL| with their
// codes, and each script's largest per-code difference from the tool's terminal INL and DNL, for A, B and A − B.
// A missing tool is skipped with a note. External runs have a time limit (MATLAB 300 s, Excel 300 s, Python 120 s),
// and any EXCEL.EXE or MATLAB.exe process that was not running before a run is stopped after it (never one the owner had
// open). `--ui [base URL]` also runs `node ui.mjs --area shell` (next build and next start unless a URL is given) and
// reads the page's own timing of "drop A0 + B0 → summary" (B-OWNER) and of accepting the pair.
// K16 (BL412): when the owner's A0/B0 are not in --dir (or with --synth), the benchmark runs on the owner-like synth
// pair (`synth-owner`, lib/inl/synth.ts ownerPairSpec, one file a log, written to out/bench-synth/A0.CSV and B0.CSV),
// so it runs on any machine; `--ui` then times the page on those files, and the drop is timed on `--drops N` fresh
// pages (default 5) with their median printed, so the browser time is less noisy.
// Usage: npm run bench [-- --dir <folder of the owner's logs>] [-- --a A0.CSV] [-- --b B0.CSV] [-- --ui [URL]]
//        [-- --skip numpy,matlab,excel] [-- --synth] [-- --drops N]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerFiles, printOwnerFiles } from './owner-files.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build-bench');
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : null);
const skip = (opt('--skip') ?? '').split(',');
const owner = ownerFiles(args);
printOwnerFiles(owner, args);
if (owner.a.length !== 1 || owner.b.length !== 1) {
  console.log('The benchmark\'s scripts take one file a log: give --a and --b one name each.');
  process.exit(1);
}
let ownerDir = owner.dir;
let files = owner.all.map((f) => f.path);
const synth = args.includes('--synth') || owner.missing.length > 0;
const LABELS = ['A', 'B', 'A-B'];
const f3 = (v) => v.toFixed(3);
const f4 = (v) => (v >= 0 ? '+' : '') + v.toFixed(4);

// ── The tool's engine ──────────────────────────────────────────────────────────────────────────────────────────────
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
writeFileSync(join(build, 'tsconfig.json'), JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: [join(root, 'lib', 'inl', 'worker', 'core.ts'), join(root, 'lib', 'inl', 'synth.ts')],
}));
const c = spawnSync(tsc, ['-p', join(build, 'tsconfig.json')], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const { InlCore } = createRequire(import.meta.url)(join(build, 'lib', 'inl', 'worker', 'core.js'));

// BL412: the owner-like synth pair in place of A0/B0 (written once a run, under out/, which git ignores).
if (synth) {
  const { ownerPairSpec, synthPair } = createRequire(import.meta.url)(join(build, 'lib', 'inl', 'synth.js'));
  const pair = synthPair(ownerPairSpec({ filesPerLog: 1 }));
  ownerDir = join(root, 'out', 'bench-synth');
  mkdirSync(ownerDir, { recursive: true });
  files = [pair.p, pair.n].map((l) => {
    const f = l.files[0];
    const path = join(ownerDir, f.name);
    writeFileSync(path, f.text);
    return path;
  });
  console.log(`${owner.missing.length ? "the owner's logs are not here" : '--synth'}: the benchmark runs on synth-owner (${files.map((f) => f.split(/[\\/]/).pop()).join(' and ')} in ${ownerDir})`);
}

async function runTool() {
  const t = performance.now();
  const core = new InlCore();
  const input = files.map((p) => ({ name: p.split(/[\\/]/).pop(), data: new Uint8Array(readFileSync(p)), lastModified: statSync(p).mtimeMs }));
  const opened = await core.open(input);
  const [a, b] = ['A', 'B'].map((n) => opened.logs.find((l) => l.name === n)?.id);
  const r = await core.analyse({ v: 1, pairs: [{ p: a, n: b }] });
  const ms = performance.now() - t;
  const pl = r.pairs[0].linearity.value.linearity;
  const per = (table) => {
    const T = table.terminal;
    const inl = new Map(table.levels.map((l, i) => [l.code, T.inl[i]]));
    const dnl = new Map(table.steps.map((s, i) => [s.code, T.dnl[i]]));
    return { inl, dnl, maxDnl: [T.maxDnl.value, T.maxDnl.code], maxInl: [T.maxInl.value, T.maxInl.code] };
  };
  return { ms, engineMs: opened.stats.ms + r.stats.ms, res: { A: per(pl.p.table), B: per(pl.n.table), 'A-B': per(pl.matched.table) }, pooled: per(pl.pooled) };
}

// ── The scripts ────────────────────────────────────────────────────────────────────────────────────────────────────
const pidsOf = (image) => {
  const r = spawnSync('tasklist', ['/FO', 'CSV', '/NH', '/FI', `IMAGENAME eq ${image}`], { encoding: 'utf8' });
  return new Set((r.stdout ?? '').split(/\r?\n/).map((l) => l.split('","')[1]).filter(Boolean).map(Number));
};
function run(cmd, argv, limitS, image) {
  const before = image ? pidsOf(image) : null;
  const t = performance.now();
  const r = spawnSync(cmd, argv, { cwd: join(here, 'bench'), encoding: 'utf8', timeout: limitS * 1000, maxBuffer: 1 << 24, windowsHide: true });
  const s = (performance.now() - t) / 1000;
  if (image) for (const pid of pidsOf(image)) if (!before.has(pid)) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
  if (r.error?.code === 'ETIMEDOUT' || r.signal) return { error: `stopped after ${limitS} s` };
  if (r.status !== 0) return { error: `exit ${r.status}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')}` };
  return { s, ...parse(r.stdout) };
}
function parse(text) {
  const res = {};
  let cur = null;
  let work = null;
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^== (\S+)/);
    const row = line.match(/^(\d+) (\S+) (\S+)$/);
    const w = line.match(/^# work ([\d.]+) s/);
    if (h) res[h[1]] = cur = { inl: new Map(), dnl: new Map() };
    else if (w) work = Number(w[1]);
    else if (row && cur) {
      cur.inl.set(Number(row[1]), Number(row[2]));
      if (row[3] !== 'nan' && row[3] !== 'NaN') cur.dnl.set(Number(row[1]), Number(row[3]));
    }
  }
  for (const v of Object.values(res)) {
    const top = (m) => [...m].reduce((x, y) => (Math.abs(y[1]) > Math.abs(x[1]) ? y : x));
    const [dc, dv] = top(v.dnl);
    const [ic, iv] = top(v.inl);
    v.maxDnl = [dv, dc];
    v.maxInl = [iv, ic];
  }
  return { res, work };
}
const exists = (cmd, argv) => spawnSync(cmd, argv, { encoding: 'utf8', timeout: 30_000 }).status === 0;
const MATLAB = process.env.MATLAB_EXE || 'C:\\Program Files\\MATLAB\\R2023a\\bin\\matlab.exe';
const EXCEL = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE';
const q = (p) => p.replace(/\\/g, '/').replace(/'/g, "''");
const SCRIPTS = [
  { id: 'numpy', label: 'Python + numpy', have: () => exists('python', ['-c', 'import numpy']), go: () => run('python', ['inl_numpy.py', ...files], 120) },
  { id: 'matlab', label: 'MATLAB R2023a', have: () => existsSync(MATLAB), go: () => run(MATLAB, ['-batch', `inl_matlab('${q(files[0])}','${q(files[1])}')`], 300, 'MATLAB.exe') },
  { id: 'excel', label: 'Excel (COM)', have: () => process.platform === 'win32' && existsSync(EXCEL), go: () => run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'inl_excel.ps1', ...files], 300, 'EXCEL.EXE') },
];

// ── Run and print ──────────────────────────────────────────────────────────────────────────────────────────────────
const tool = await runTool();
const rows = [];
const timeCell = (r) => (r.work != null ? `${f3(r.s)} (work ${f3(r.work)})` : f3(r.s));
LABELS.forEach((l, i) => rows.push(['tool engine', i ? '' : `${f3(tool.ms / 1000)} (engine ${f3(tool.engineMs / 1000)})`, l, tool.res[l], null]));
const notes = [];
for (const sc of SCRIPTS) {
  if (skip.includes(sc.id)) { notes.push(`${sc.label}: skipped (--skip)`); continue; }
  if (!sc.have()) { notes.push(`${sc.label}: not found on this machine, skipped`); continue; }
  const r = sc.go();
  if (r.error) { notes.push(`${sc.label}: ${r.error}`); continue; }
  LABELS.forEach((l, i) => rows.push([sc.label, i ? '' : timeCell(r), l, r.res[l] ?? null, tool.res[l]]));
}
const delta = (x, ref, key) => {
  if (!x || !ref) return '';
  let d = 0;
  for (const [code, v] of ref[key]) if (x[key].has(code)) d = Math.max(d, Math.abs(x[key].get(code) - v));
  return d.toExponential(1);
};
const head = ['run', 'wall-clock s', 'log', 'max |DNL| LSB (code)', 'max |INL| LSB (code)', 'max Δ INL', 'max Δ DNL'];
const cells = [head, ...rows.map(([who, t, l, x, ref]) => [who, t, l,
  x ? `${f4(x.maxDnl[0])} (${x.maxDnl[1]})` : 'not done', x ? `${f4(x.maxInl[0])} (${x.maxInl[1]})` : 'not done',
  ref ? delta(x, ref, 'inl') : 'ref', ref ? delta(x, ref, 'dnl') : 'ref'])];
const w = head.map((_, k) => Math.max(...cells.map((r) => r[k].length)));
console.log(`\nL15 benchmark on ${synth ? 'synth-owner, the owner-like synth pair' : "the owner's"} ${files.map((f) => f.split(/[\\/]/).pop()).join(' and ')} (terminal line; Δ = |script − tool| per code, LSB)`);
for (const r of cells) console.log(`| ${r.map((v, k) => v.padEnd(w[k])).join(' | ')} |`);
const pooledD = rows.filter((r) => r[2] === 'A-B' && r[4]).map((r) => `${r[0]} ${delta(r[3], tool.pooled, 'inl')} / ${delta(r[3], tool.pooled, 'dnl')}`);
if (pooledD.length) console.log(`\nA − B against the tool's pooled differential (no time matching), max Δ INL / DNL: ${pooledD.join('; ')}`);
for (const n of notes) console.log(`note: ${n}`);

if (args.includes('--ui')) {
  const url = args[args.indexOf('--ui') + 1];
  if (!owner.defaults && !synth) console.log('\nnote: the page is timed on A0.CSV and B0.CSV of --dir (npm run ui reads no other files)');
  const drops = Math.max(1, Number(opt('--drops') ?? 5) || 5);
  const uiArgs = ['ui.mjs', '--area', 'shell', '--dir', ownerDir, '--drops', String(drops), ...(url && /^https?:/.test(url) ? [url] : [])];
  const r = spawnSync(process.execPath, uiArgs, { cwd: here, encoding: 'utf8', timeout: 900_000, maxBuffer: 1 << 26 });
  const line = (re) => (r.stdout ?? '').split(/\r?\n/).find((l) => re.test(l)) ?? 'not found';
  console.log(`\npage (Edge, npm run ui --area shell, exit ${r.status ?? r.error?.code}${synth ? "; on synth-owner the area's check of the owner's own LSB fails by design, only its times are read here" : ''}):`);
  console.log(`  ${line(/owner's A0 \+ B0 dropped/)}`);
  console.log(`  ${line(/median of \d+ page drops/)}`);
  console.log(`  ${line(/the pair accepted shows the differential/)} (from the drop, the click on Accept included)`);
}
