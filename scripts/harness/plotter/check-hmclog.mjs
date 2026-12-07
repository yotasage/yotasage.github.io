// N1d-4: the R&S HMC8012 / HMC804x logging files (lib/waveforms/hmcLog.ts).
// 1. Synthetic logs from the manuals' examples (fixtures/hmclog.mjs: HMC8012 in DCV+ACV, DCI, resistance,
//    temperature and frequency, decimal comma or point, `clipped` flags; HMC8043 with 3 channels, decimal comma;
//    HMC8041 across midnight; HMC8042 with 200 000 rows at 200 Sa/s; a tab-separated .txt) read whole and streamed in
//    4093-byte chunks: X (seconds after the first row, midnight added), the time origin, every value, names, units,
//    the instrument and header fields equal to the generator's truth exactly.
// 2. Hostile and broken logs: no header (not taken as an HMC log), ragged lines skipped and counted, huge header
//    counts not trusted, no column line, data before it, a 2 MiB header, no numbers, 5 000 columns, a 2 MB line.

import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { hmcLogHostile, hmcLogSet } from './fixtures/hmclog.mjs';
import { expect, loaders, section } from './lib.mjs';

const stream = importedStream.default ?? importedStream;

function compare(tag, ds, want) {
  const p = [];
  const n = want.x.length;
  if (ds.x.length !== n) return [`${tag}: ${ds.x.length} rows, want ${n}`];
  for (let i = 0; i < n; i++) {
    if (ds.x[i] !== want.x[i]) {
      p.push(`${tag}: x[${i}] ${ds.x[i]} want ${want.x[i]}`);
      break;
    }
  }
  if ((ds.timeOrigin ?? null) !== want.timeOrigin) p.push(`${tag}: time origin ${ds.timeOrigin} want ${want.timeOrigin}`);
  if (ds.channels.length !== want.channels.length) p.push(`${tag}: ${ds.channels.length} channels, want ${want.channels.length}`);
  want.channels.forEach((w, k) => {
    const c = ds.channels[k];
    if (!c) return;
    if (c.name !== w.name || c.unit !== w.unit) p.push(`${tag}: channel ${k} "${c.name}" [${c.unit}], want "${w.name}" [${w.unit}]`);
    for (let i = 0; i < n; i++) {
      const a = c.values[i];
      const b = w.values[i];
      if (a !== b && !(a !== a && b !== b)) {
        p.push(`${tag}: ${w.name}[${i}] ${a} want ${b}`);
        break;
      }
    }
  });
  const si = ds.sourceInfo;
  if (si?.reader !== 'rsHmcLog') p.push(`${tag}: reader ${si?.reader}`);
  if (si?.instrument?.vendor !== 'Rohde & Schwarz' || si?.instrument?.model !== want.model) p.push(`${tag}: instrument ${JSON.stringify(si?.instrument)}`);
  const fields = Object.fromEntries((si?.fields ?? []).map((f) => [f.key, f.value]));
  for (const [k, v] of Object.entries(want.fields)) if (fields[k] !== v) p.push(`${tag}: field ${k} "${fields[k]}" want "${v}"`);
  if (fields['Logging Interval'] && (si.fields.find((f) => f.key === 'Logging Interval')?.unit ?? '') !== 's') p.push(`${tag}: logging interval without its unit s`);
  if (want.clipped && !(fields['Flagged rows (gaps)'] ?? '').startsWith(`${want.clipped} (clipped)`)) p.push(`${tag}: flagged rows "${fields['Flagged rows (gaps)']}"`);
  if (ds.warnings.some((w) => /were logged|Skipped|steps back/.test(w))) p.push(`${tag}: warnings ${JSON.stringify(ds.warnings)}`);
  return p;
}

async function synthetic() {
  const set = hmcLogSet();
  const p = [];
  let rows = 0;
  let longMs = 0;
  for (const e of set) {
    try {
      p.push(...compare(`${e.name} (whole)`, loaders.parseWaveformText(e.text, e.name, {}), e.want));
    } catch (err) {
      p.push(`${e.name} (whole): refused: ${err.message}`);
    }
    const bytes = new TextEncoder().encode(e.text);
    const t0 = performance.now();
    try {
      const r = await stream.streamWaveform(stream.byteSource(bytes), e.name, { precision: 'f64' }, { chunkBytes: 4093 });
      if (e.name.includes('long')) longMs = performance.now() - t0;
      p.push(...compare(`${e.name} (stream)`, r.ds, e.want));
      if (r.skipped.malformed || r.skipped.empty) p.push(`${e.name}: skipped ${JSON.stringify(r.skipped)}`);
    } catch (err) {
      p.push(`${e.name} (stream): refused: ${err.message}`);
    }
    rows += e.want.x.length;
  }
  const mid = set.find((e) => e.name === 'hmc8041-midnight.csv');
  if (mid.want.days !== 1) p.push(`the midnight fixture passes ${mid.want.days} midnights`);
  expect('synthetic HMC8012 and HMC804x logs read as written (DCV/ACV, DCI, RES in Ω, TEMP, FREQ, clipped rows as gaps, decimal comma and point, 3 channels, midnight, 200 000 rows, tab), whole and streamed', p, `${set.length} files, ${rows} rows; values, X and time origins exact; the 200 000-row log streamed in ${longMs.toFixed(0)} ms`);
}

async function hostile() {
  const p = [];
  const list = hmcLogHostile();
  for (const h of list) {
    const bytes = new TextEncoder().encode(h.text);
    let r = null;
    let err = null;
    try {
      r = await stream.streamWaveform(stream.byteSource(bytes), h.name, {}, { chunkBytes: 65521 });
    } catch (e) {
      err = e;
    }
    const why = err ? `${err.code ?? ''} ${err.message}` : '';
    if (h.notHmc) {
      if (r && r.ds.sourceInfo?.reader === 'rsHmcLog') p.push(`${h.name}: read as an HMC log`);
    } else if (h.refuse) {
      if (!err) p.push(`${h.name}: read (${r.ds.x.length} rows)`);
      else if (!h.refuse.test(why)) p.push(`${h.name}: "${why}"`);
    } else if (err) p.push(`${h.name}: refused: ${why}`);
    else {
      const w = h.read;
      if (r.ds.x.length !== w.rows) p.push(`${h.name}: ${r.ds.x.length} rows, want ${w.rows}`);
      if (r.skipped.malformed !== w.malformed) p.push(`${h.name}: malformed ${r.skipped.malformed}, want ${w.malformed}`);
      if (w.empty !== undefined && r.skipped.empty !== w.empty) p.push(`${h.name}: empty ${r.skipped.empty}, want ${w.empty}`);
      if (w.warning && !r.ds.warnings.some((x) => w.warning.test(x))) p.push(`${h.name}: warnings ${JSON.stringify(r.ds.warnings)}`);
    }
  }
  expect('hostile and broken HMC logs: refused with the reason, or read with the bad lines skipped and counted', p, `${list.length} files`);
}

export async function runHmcLogChecks() {
  section('Formats: R&S HMC8012 / HMC804x logs (N1d-4)');
  await synthetic();
  await hostile();
}
