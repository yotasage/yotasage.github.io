// Reads the debug log once: every line but the SCPI send/reply lines to rest.txt, and where the time jumps (a part the cap dropped).
import { createReadStream, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
const [file, outDir] = process.argv.slice(2);
const rest = createWriteStream(`${outDir}/rest.txt`);
let n = 0, prev = 0, prevS = '', scpi = 0;
for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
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
