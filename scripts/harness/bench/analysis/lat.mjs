// Every reply's latency per instrument from the debug log's SCPI trace: replies over a threshold and the intervals
// between them. Format 1 (R4): the one file's `reply` lines. Format 2: the session's trace file, whose `same` lines
// count as replies (each fold's max_ms says whether any of its repeats reached the threshold; their own latency and
// time are not kept, and the trace folds none at slow_ms, 60 ms, or slower). Capture files are reported each alone.
//   node lat.mjs <debug log of format 1 | events file [trace file] [capture files…] | download (G9a) [trace file]> [ms] [--json]
// --json prints every slow reply and the counts as JSON instead (check.mjs reads it).
import { label, lines, session, split4, TraceReader } from './debugread.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--json');
const json = process.argv.includes('--json');
const thr = args.length > 1 && /^[0-9.]+$/.test(args[args.length - 1]) ? args.pop() : '60';
const files = await session(args);

const newAcc = () => ({ slow: new Map(), count: new Map(), folds: new Map(), lines: 0 });

/** Reads one file's trace lines into `a`; gives the capture-begin and capture-end details of a capture file. */
async function read(file, a) {
  const rd = new TraceReader();
  const cap = {};
  for await (const line of lines(file)) {
    const p = split4(line);
    if (p === null) {
      if (line.startsWith('# trace: ')) a.traceNote = line.slice(2);
      continue;
    }
    if (p[2] === 'capture-begin' || p[2] === 'capture-end') {
      cap[p[2]] = `${p[0].slice(11, 23)} ${p[3]}`;
      continue;
    }
    const r = rd.read(p, Date.parse(p[0]));
    if (r === null) continue;
    a.lines++;
    if (r.kind === 'reply') {
      if (Number.isNaN(r.ms)) continue; // as format 1's reader: a reply without its ms is not counted
      a.count.set(r.key, (a.count.get(r.key) ?? 0) + 1);
      if (r.ms >= +thr) {
        if (!a.slow.has(r.key)) a.slow.set(r.key, []);
        a.slow.get(r.key).push([r.t, r.ms, p[0].slice(11, 23)]);
      }
    } else if (r.kind === 'same') {
      a.count.set(r.key, (a.count.get(r.key) ?? 0) + r.n);
      let f = a.folds.get(r.key);
      if (f === undefined) a.folds.set(r.key, (f = { lines: 0, n: 0, max: 0, over: 0, overN: 0 }));
      f.lines++;
      f.n += r.n;
      if (r.maxMs > f.max) f.max = r.maxMs;
      if (r.maxMs >= +thr) {
        f.over++;
        f.overN += r.n;
      }
    }
  }
  a.unplaced = rd.unplaced;
  return cap;
}

function report(a, pre = '') {
  for (const [k, v] of a.slow) {
    console.log(`${pre}${k}: ${a.count.get(k)} replies, ${v.length} at ${thr} ms or more`);
    const iv = v.slice(1).map((x, i) => ((x[0] - v[i][0]) / 1000).toFixed(1));
    console.log(`${pre}  first 25: ` + v.slice(0, 25).map((x) => `${x[2]} ${x[1]}`).join(', '));
    console.log(`${pre}  intervals (s): ` + iv.slice(0, 40).join(' '));
  }
}

function foldReport(a, pre = '') {
  if (a.folds.size === 0) return;
  console.log(`${pre}folded repeats (format 2; counted in the replies above, each without its own latency and time):`);
  for (const [k, f] of a.folds) {
    const over = f.over > 0 ? `; ${f.over} folds (${f.overN} repeats) have max_ms at ${thr} or more: which of their repeats is not known` : '';
    console.log(`${pre}  ${k}: ${a.count.get(k)} replies, ${f.n} folded in ${f.lines} same lines, the slowest fold's max_ms ${f.max}${over}`);
  }
}

const plain = (a) => Object.fromEntries([...a.count].map(([k, n]) => [k, { replies: n, slow: (a.slow.get(k) ?? []).map((x) => [x[0], x[1]]), folds: a.folds.get(k) ?? null }]));
if (json) console.log = () => {};
const out = { thr: +thr, captures: [] };
const main = newAcc();
const traces = files.filter((f) => f.kind === 'format1' || f.kind === 'trace' || f.kind === 'one');
for (const f of traces) await read(f, main);
if (traces.length === 0) console.log('no trace file (trace mode faults or off): the captures only');
report(main);
out.main = plain(main);
out.unplaced = main.unplaced;
if (traces.some((f) => f.kind !== 'format1')) {
  if (main.traceNote) console.log(main.traceNote);
  foldReport(main);
  if (main.unplaced > 0) console.log(`${main.unplaced} same lines with no reply line of their instrument before them (a part that starts mid-fold): not counted`);
  const slowMs = /slow_ms=([0-9.]+)/.exec(main.traceNote ?? '');
  if (slowMs && +thr < +slowMs[1]) console.log(`note: the trace folds replies under slow_ms=${slowMs[1]}, so at ${thr} ms it lists only those written in full`);
}
for (const f of files.filter((x) => x.kind === 'capture')) {
  const a = newAcc();
  const cap = await read(f, a);
  console.log(`capture ${label(f)}`);
  console.log(`  begin ${cap['capture-begin'] ?? '(no line)'}`);
  console.log(`  end   ${cap['capture-end'] ?? '(no line: cut short)'}`);
  report(a, '  ');
  out.captures.push({ path: label(f), ...cap, keys: plain(a) });
  if (a.slow.size === 0) console.log(`  no reply at ${thr} ms or more; replies: ` + [...a.count].map(([k, n]) => `${k} ${n}`).join(', '));
}
if (json) process.stdout.write(JSON.stringify(out) + '\n');
