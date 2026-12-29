// Checks split.mjs and lat.mjs on fixture.mjs's synthetic session: the same numbers from format 1 and from format 2
// (events + trace, also with the trace gzipped), the port of expand in debugread.mjs against lib/debuglog/trace2.ts's
// own, every exchange of the source tuples found again, and what a fold cannot give back, measured.
//   node check.mjs [work folder]     (default: a temp folder, removed when all pass; one line a check, exit 1 on a failure)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLib, makeDownload, makeFixture } from './fixture.mjs';
import { lines, session, split4, TraceReader, tuplesOf } from './debugread.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const work = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'debuglog-check-'));
const lib = loadLib();
const fx = makeFixture(work, lib);
const P = fx.paths;
const run = (script, ...a) => execFileSync(process.execPath, [join(here, script), ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
let fails = 0;
const ok = (name, cond, detail = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// lat.mjs: the per-instrument text and the full JSON, format 1 against format 2 (plain and gzipped).
const lat1 = run('lat.mjs', P.f1);
const lat2 = run('lat.mjs', P.events);
ok('lat.mjs text: format 2 starts with format 1\'s whole output', lat2.startsWith(lat1), `${lat1.split('\n').length - 1} lines`);
for (const thr of ['60', '50', '8']) {
  const j1 = JSON.parse(run('lat.mjs', P.f1, thr, '--json')).main;
  const j2 = JSON.parse(run('lat.mjs', P.events, thr, '--json')).main;
  const jz = JSON.parse(run('lat.mjs', P.eventsGz, thr, '--json')).main;
  const keys = Object.keys(j1).sort();
  ok(`lat.mjs ${thr} ms: replies per instrument equal`, keys.every((k) => j1[k].replies === j2[k].replies), keys.map((k) => j1[k].replies).join(', '));
  ok(`lat.mjs ${thr} ms: gzipped trace gives the same`, same(j2, jz));
  if (+thr >= 60) {
    ok(`lat.mjs ${thr} ms: every slow reply, its time and ms equal`, keys.every((k) => same(j1[k].slow, j2[k].slow)), keys.map((k) => j1[k].slow.length).join(', '));
  } else {
    // Below slow_ms the fold hides some: those listed must be format 1's, and the rest must sit in folds that say so.
    let missing = 0, inFolds = 0, extra = 0;
    for (const k of keys) {
      const s1 = new Set(j1[k].slow.map((x) => `${x[0]} ${x[1]}`));
      for (const x of j2[k].slow) if (!s1.has(`${x[0]} ${x[1]}`)) extra++;
      missing += j1[k].slow.length - j2[k].slow.length;
      inFolds += j2[k].folds?.overN ?? 0;
    }
    ok(`lat.mjs ${thr} ms (below slow_ms 60): format 2 lists only replies format 1 lists, the others are in folds flagged by max_ms`, extra === 0 && missing <= inFolds,
      `${missing} not listed (format 1 has them), ${inFolds} repeats in folds with max_ms ≥ ${thr}`);
  }
}

// split.mjs: the jump, the SCPI count, rest.txt.
const o1 = join(work, 'o1'), o2 = join(work, 'o2'), oz = join(work, 'oz');
for (const d of [o1, o2, oz]) mkdirSync(d, { recursive: true });
const sp1 = run('split.mjs', P.f1, o1);
const sp2 = run('split.mjs', P.events, P.capture, o2);
const spz = run('split.mjs', P.eventsGz, oz);
const scpi1 = +/scpi (\d+)/.exec(sp1)[1];
const scpi2 = +/as format 1's send and reply lines: (\d+)/.exec(sp2.slice(sp2.indexOf('\ntrace ')))[1];
ok('split.mjs: format 1\'s send and reply lines = 2 × replies + timeouts + writes of format 2', scpi1 === scpi2, `${scpi1} / ${scpi2}`);
const jumps = (s) => [...s.matchAll(/jump of (\d+) s/g)].map((m) => +m[1]);
// Format 2's last line before the cut can be a status question's fold, whose time is its last answer's (asked every 2 s).
ok('split.mjs: the dropped span is the same jump in both (format 2: in the trace), to 3 s', jumps(sp1).length === 1 && jumps(sp2).length === 1 && Math.abs(jumps(sp1)[0] - jumps(sp2)[0]) <= 3, `${jumps(sp1)} s, ${jumps(sp2)} s`);
ok('split.mjs: the events\' dropped line names the trace and the same span', /dropped at .*file=trace;.*span_s=180/.test(sp2));
ok('split.mjs: gzipped trace gives the same counts', sp2.includes(/trace lines: [^\n]*/.exec(spz)[0]) && sp2.includes(/exchanges: [^\n]*/.exec(spz)[0]));
const data = (f) => readFileSync(f, 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
const r1 = data(join(o1, 'rest.txt'));
const only2 = new Set(['dropped', 'capture-begin', 'capture-end', 'start']);
const r2 = data(join(o2, 'rest.txt')).filter((l) => {
  const p = split4(l);
  const t = Date.parse(p[0]);
  return !only2.has(p[2]) && (t < fx.B1 || t >= fx.B2);
});
ok('split.mjs: rest.txt the same lines in the same order (format 2\'s own lines and the span format 1 lost left out)', same(r1, r2), `${r1.length} lines`);

// The port of expand against the lib's, on the trace and the capture.
for (const [name, path] of [['trace', P.trace], ['capture', P.capture]]) {
  const text = readFileSync(path, 'utf8');
  const want = lib.trace2.expand(text).tuples;
  const rd = new TraceReader();
  const got = [];
  for (const l of text.split('\n')) {
    const p = split4(l);
    if (p === null) continue;
    const r = rd.read(p, Date.parse(p[0]));
    if (r !== null) got.push(...tuplesOf(r));
  }
  ok(`debugread.mjs reads the ${name} as trace2.ts's expand`, got.length === want.length && same(got, want), `${got.length} tuples`);
}

// Against the source tuples: per instrument and command in order, every reply written in full with its time and ms; every folded
// one no slower than its fold's max_ms and inside its span; and how far the spread puts a folded repeat's time.
const kept = (t) => t < fx.B1 || t >= fx.B2;
const kc = (x) => `${x.key} ${x.cmd}`;
const src = new Map();
for (const x of fx.tuples) if (x.kind === 'reply' && kept(x.t)) (src.get(kc(x)) ?? src.set(kc(x), []).get(kc(x))).push(x);
const exp = new Map();
for (const x of lib.trace2.expand(fx.traceText).tuples) if (x.kind === 'reply') (exp.get(kc(x)) ?? exp.set(kc(x), []).get(kc(x))).push(x);
let bad = 0, full = 0, folded = 0, devMax = 0, devSum = 0;
for (const [k, a] of src) {
  const b = exp.get(k);
  if (b.length !== a.length) { bad++; continue; }
  a.forEach((x, i) => {
    const y = b[i];
    if (x.cmd !== y.cmd || x.text !== y.text) bad++;
    else if (y.folded) {
      folded++;
      if (!(x.ms <= y.maxMs)) bad++;
      const d = Math.abs(x.t - y.t);
      devSum += d;
      if (d > devMax) devMax = d;
    } else {
      full++;
      if (Math.abs(x.t - y.t) >= 1 || Math.round(x.ms * 10) !== Math.round(y.ms * 10)) bad++;
    }
  });
}
ok('every reply of the source found again in order: in full to the ms and 0.1 ms, or folded no slower than max_ms', bad === 0, `${full} in full, ${folded} folded, ${bad} wrong`);
console.log(`      what the fold does not keep: each folded repeat's own ms (NaN; max_ms bounds it) and time: the spread is off by ${(devSum / folded).toFixed(1)} ms on average, at most ${devMax.toFixed(0)} ms`);

// The capture: its replies are the source's in its window, every slow one as format 1 lists it.
const cj = JSON.parse(run('lat.mjs', P.events, P.capture, '--json'));
const cap = cj.captures[0];
const j1 = JSON.parse(run('lat.mjs', P.f1, '--json')).main;
let capBad = 0;
for (const [k, v] of Object.entries(cap.keys)) {
  const n = fx.tuples.filter((x) => x.key === k && x.kind === 'reply' && x.t >= fx.capture.from && x.t < fx.capture.until).length;
  const slow1 = j1[k].slow.filter((x) => x[0] >= fx.capture.from && x[0] < fx.capture.until);
  if (n !== v.replies || !same(slow1, v.slow)) capBad++;
}
ok('lat.mjs on the capture: its replies and slow replies are the source\'s in its window', capBad === 0 && /capture-begin|reason=worker-late/.test(cap['capture-begin']), Object.values(cap.keys).map((v) => v.replies).join(', '));

// G9a: the worker's download (lib's own eventsDownload): the events file and its capture cut out of it again, the
// trace found beside it, and lat.mjs and split.mjs giving what they give on the separate files.
const dl = await makeDownload(work, lib, fx);
const ses = await session([dl.download]);
ok('debugread.mjs: a download is its events, its capture and the trace beside it',
  same(ses.map((f) => [f.kind, f.section ?? null, f.path === dl.trace]), [['events', 'events', false], ['capture', `fixture_${fx.capName}.txt`, false], ['trace', null, true]]), ses.map((f) => `${f.kind} ${f.section ?? f.path}`).join(', '));
const linesOf = async (f) => { const a = []; for await (const l of lines(f)) a.push(l); return a; };
const asLines = (t) => t.split('\n').slice(0, -1);
ok('debugread.mjs: the events section is the events file, line for line (its second part was kept compressed)', same(await linesOf(ses[0]), asLines(fx.evText)), `${asLines(fx.evText).length} lines`);
ok('debugread.mjs: the capture section is the capture file, line for line', same(await linesOf(ses[1]), asLines(fx.capText)));
const head = readFileSync(dl.download, 'utf8').split('\n').filter((l) => l.startsWith('# contents: '));
ok('the download\'s contents block names the capture with its reasons and the trace\'s missing part', head.some((l) => l.includes(`capture ${fx.capName}; file=fixture_${fx.capName}.txt; from=`) && l.includes('reasons=worker-late worker x1')) && head.some((l) => /^# contents: trace dropped parts=2; why=cap/.test(l)), head.length + ' lines');
const lj = (a) => { const j = JSON.parse(a); for (const c of j.captures) delete c.path; return j; };
for (const thr of ['60', '8']) {
  ok(`lat.mjs ${thr} ms on the download = on the events file with its capture`, same(lj(run('lat.mjs', dl.download, thr, '--json')), lj(run('lat.mjs', P.events, P.capture, thr, '--json'))));
}
const od = join(work, 'od');
mkdirSync(od, { recursive: true });
const spd = run('split.mjs', dl.download, od);
const strip = (t) => t.split('\n').map((l) => l.replace(/^(\w+) \S+( \[[^\]]+\])?: /, '$1: ')).join('\n');
ok('split.mjs on the download = on the events file with its capture: the same report and rest.txt', strip(spd) === strip(sp2) && readFileSync(join(od, 'rest.txt'), 'utf8') === readFileSync(join(o2, 'rest.txt'), 'utf8'), `${spd.split('\n').length} lines`);

rmSync(lib.dir, { recursive: true, force: true });
if (fails === 0 && process.argv[2] === undefined) rmSync(work, { recursive: true, force: true });
console.log(fails === 0 ? 'all passed' : `${fails} failed (files in ${work})`);
process.exit(fails === 0 ? 0 : 1);
