// Every FETC? reply's latency per instrument from the debug log's SCPI trace: replies over a threshold and the intervals between them.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const [file, thr = '60'] = process.argv.slice(2);
const slow = new Map(), count = new Map();
for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
  if (line.charCodeAt(0) === 35) continue;
  const p = line.split('\t');
  if (p[2] !== 'reply') continue;
  const m = /ms=([0-9.]+)/.exec(p[3]);
  if (!m) continue;
  count.set(p[1], (count.get(p[1]) ?? 0) + 1);
  if (+m[1] >= +thr) { if (!slow.has(p[1])) slow.set(p[1], []); slow.get(p[1]).push([Date.parse(p[0]), +m[1], p[0].slice(11, 23)]); }
}
for (const [k, v] of slow) {
  console.log(`${k}: ${count.get(k)} replies, ${v.length} at ${thr} ms or more`);
  const iv = v.slice(1).map((x, i) => ((x[0] - v[i][0]) / 1000).toFixed(1));
  console.log('  first 25: ' + v.slice(0, 25).map((x) => `${x[2]} ${x[1]}`).join(', '));
  console.log('  intervals (s): ' + iv.slice(0, 40).join(' '));
}
