// Reads a debug log once: every line but the SCPI trace into <out>/rest.txt, and where the time jumps (a part the cap
// dropped). Format 1 (R4): one file, its `send` and `reply` lines left out. Format 2: the events file whole, with the
// trace file's timeouts put in by time; the trace counted (lines by kind, exchanges, folded repeats), its jumps and
// the events' `dropped` lines (which file, which span); capture files summed up on their own.
//   node split.mjs <debug log of format 1 | events file [trace file] [capture files…] | download (G9a) [trace file]> <out folder>
import { createWriteStream } from 'node:fs';
import { label, lines, session, split4, TraceReader } from './debugread.mjs';

const args = process.argv.slice(2);
const outDir = args.pop();
const files = await session(args);
const rest = createWriteStream(`${outDir}/rest.txt`);

if (files[0].kind === 'format1') {
  let n = 0, prev = 0, prevS = '', scpi = 0;
  for await (const line of lines(files[0])) {
    n++;
    const tab = line.indexOf('\t');
    const ts = line.startsWith('#') ? '' : line.slice(0, tab);
    const t = ts ? Date.parse(ts) : 0;
    if (t && prev && t - prev > 60_000) console.log(`jump of ${((t - prev) / 1000).toFixed(0)} s: ${prevS} -> ${ts} (line ${n})`);
    if (t) { prev = t; prevS = ts; }
    const kind = line.split('\t')[2];
    if (kind === 'send' || kind === 'reply') { scpi++; continue; }
    rest.write(line + '\n');
  }
  rest.end();
  console.log(`lines ${n}, scpi ${scpi}, last ${prevS}`);
} else {
  // Trace and capture files first: their counts, and the trace's timeouts for rest.txt.
  const timeouts = [];
  let restN = 0;
  const put = (l) => { rest.write(l + '\n'); restN++; };
  const traceSum = (f) => {
    const s = { n: 0, kinds: { reply: 0, same: 0, timeout: 0, send: 0 }, folded: 0, above: 0, unplaced: 0, notes: [], jumps: [], prev: 0, prevS: '', cap: [] };
    s.exchanges = () => ({ replies: s.kinds.reply + s.folded, timeouts: s.kinds.timeout, writes: s.kinds.send - s.above });
    return s;
  };
  const sums = new Map();
  const jump = (s, ts, n) => {
    const t = Date.parse(ts);
    if (s.prev && t - s.prev > 60_000) s.jumps.push(`jump of ${((t - s.prev) / 1000).toFixed(0)} s: ${s.prevS} -> ${ts} (line ${n})`);
    s.prev = t;
    s.prevS = ts;
    return t;
  };
  for (const f of files.filter((x) => x.kind !== 'events')) {
    const s = traceSum(f);
    sums.set(f, s);
    const rd = new TraceReader();
    for await (const line of lines(f)) {
      s.n++;
      const p = split4(line);
      if (p === null) {
        if (line.startsWith('# trace')) s.notes.push(line);
        if (f.kind === 'one') put(line);
        continue;
      }
      const t = jump(s, p[0], s.n);
      const r = rd.read(p, t);
      if (r === null) {
        if (f.kind === 'capture') s.cap.push(`${p[2]} ${p[0].slice(11, 23)} ${p[3]}`);
        else if (f.kind === 'one') put(line);
        continue;
      }
      s.kinds[r.kind]++;
      if (r.kind === 'same') s.folded += r.n;
      if (r.above) s.above++;
      if (r.kind === 'timeout' && f.kind !== 'capture') {
        if (f.kind === 'one') put(line);
        else timeouts.push([t, line]);
      }
    }
    s.unplaced = rd.unplaced;
  }
  timeouts.sort((a, b) => a[0] - b[0]);
  let ti = 0;
  for (const f of files.filter((x) => x.kind === 'events')) {
    const s = { n: 0, jumps: [], prev: 0, prevS: '', dropped: [], captures: {} };
    sums.set(f, s);
    for await (const line of lines(f)) {
      s.n++;
      const p = split4(line);
      if (p !== null) {
        const t = Date.parse(p[0]); // no jumps here: the events are not dense, and their `dropped` lines name every cut
        s.prevS = p[0];
        while (ti < timeouts.length && timeouts[ti][0] <= t) put(timeouts[ti++][1]);
        if (p[2] === 'dropped') s.dropped.push(`${p[0].slice(11, 23)} ${p[3]}`);
        if (p[2].startsWith('capture')) s.captures[p[2]] = (s.captures[p[2]] ?? 0) + 1;
      }
      put(line);
    }
  }
  while (ti < timeouts.length) put(timeouts[ti++][1]);
  rest.end();
  for (const [f, s] of sums) {
    console.log(`${f.kind} ${label(f)}: lines ${s.n}, last ${s.prevS}`);
    for (const j of s.jumps) console.log('  ' + j);
    if (s.dropped) for (const d of s.dropped) console.log(`  dropped at ${d}`);
    if (s.captures && Object.keys(s.captures).length > 0) console.log('  capture lines: ' + Object.entries(s.captures).map(([k, v]) => `${k} ${v}`).join(', '));
    if (s.kinds) {
      const e = s.exchanges();
      console.log(`  trace lines: reply ${s.kinds.reply}, same ${s.kinds.same}, timeout ${s.kinds.timeout}, send ${s.kinds.send}`);
      console.log(`  exchanges: replies ${e.replies} (${s.folded} folded), timeouts ${e.timeouts}, writes ${e.writes}${s.above > 0 ? ` (and ${s.above} sends held long, answered later)` : ''}; as format 1's send and reply lines: ${2 * e.replies + e.timeouts + e.writes}`);
      if (s.unplaced > 0) console.log(`  ${s.unplaced} same lines with no reply line of their instrument before them: not counted`);
      for (const x of s.notes) console.log('  ' + x);
      for (const x of s.cap) console.log('  ' + x);
    }
  }
  console.log(`rest.txt: ${restN} lines (the events file${timeouts.length > 0 ? ` and the trace's ${timeouts.length} timeouts` : ''})`);
}
