// N1c-3: Parquet through hyparquet and hyparquet-compressors (lib/waveforms/stream/parquet.ts).
// 1. Synthetic files written by pyarrow (ref-parquet.py make, pyarrow as installed, harness only): every numeric type,
//    booleans, decimals, half floats, time of day, nulls, several row groups; every codec pyarrow writes (none, Snappy,
//    gzip, zstd, Brotli, LZ4) with dictionary encoding and data page v2; every timestamp unit zoned and local, INT96,
//    dates; X from a column named t or from the row number; rows with a null time; what is not read (texts, binary,
//    lists, structs, maps, a second time column, an LZO column) listed; a file of texts only and an all-LZO file refused.
// 2. Every channel and X against pyarrow's reading (ref-parquet.py dump, the reader's rules worked out on their own),
//    exact in float64; the time origin within 1 µs (Python's own UTC and local-time conversion). Also the real fixture
//    py_data.parquet and the public parquet-testing files.
// 3. Hostile files stop with a reason: truncation, a footer length past the file, a footer of garbage or of deep
//    nesting, flipped footer bytes, many rows past the row cap. 4. The FFT tool opens a .parquet; reading speed in Node.
// Without Python and pyarrow: the pyarrow parts SKIP.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedLimits from '../../../lib/waveforms/limits.ts';
import * as importedFft from '../../../lib/fft/data/parsers.ts';
import { findPython } from './check-mat5.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, REAL, rng, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;
const limits = importedLimits.default ?? importedLimits;
const fft = importedFft.default ?? importedFft;
const TMP = join(tmpdir(), 'plotter-harness-parquet');

async function read(bytes, name, control = {}) {
  try {
    return { r: await stream.streamWaveform(stream.byteSource(bytes), name, { precision: 'f64' }, { chunkBytes: 4093, ...control }) };
  } catch (e) {
    return { e };
  }
}

const f64 = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b));
const field = (ds, key) => ds.sourceInfo?.fields.find((f) => f.key === key)?.value;
const stops = (e) => e && (e.name === 'FormatError' || e.name === 'WaveformLimitError');

function python(args) {
  const py = findPython();
  if (!py) return { missing: 'Python not found' };
  const r = spawnSync(py[0], [...py[1], '-E', '-P', join(HERE, 'ref-parquet.py'), ...args], { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  try {
    const res = JSON.parse(line);
    return res.missing ? { missing: `pyarrow not importable (${res.missing})` } : res;
  } catch {
    return { missing: `ref-parquet.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}` };
  }
}

function compareArrays(p, label, got, want) {
  if (!got) return p.push(`${label}: missing`);
  if (got.length !== want.length) return p.push(`${label}: ${got.length} values, pyarrow ${want.length}`);
  let bad = 0;
  let first = -1;
  for (let i = 0; i < want.length; i++) if (!same(got[i], want[i])) { bad++; if (first < 0) first = i; }
  if (bad) p.push(`${label}: ${bad} values differ (first [${first}] ${got[first]} vs ${want[first]})`);
}

/** The dataset against pyarrow's reading: X, the time origin, every channel's kind and values. */
function compareRef(p, ds, ref) {
  if (ref.error) return p.push(`pyarrow: ${ref.error}`);
  compareArrays(p, 'X', ds.x, f64(ref.x));
  if (ref.origin === undefined) { if (ds.timeOrigin !== undefined) p.push(`timeOrigin ${ds.timeOrigin}, none expected`); }
  else if (!(Math.abs(ds.timeOrigin - ref.origin) <= 1e-6)) p.push(`timeOrigin ${ds.timeOrigin} vs ${ref.origin}`);
  const names = Object.keys(ref.channels);
  const got = ds.channels.map((c) => c.name);
  if ([...names].sort().join() !== [...got].sort().join()) p.push(`channels ${got.join(', ')} vs ${names.join(', ')}`);
  for (const n of names) {
    const ch = ds.channels.find((c) => c.name === n);
    if (ch && ch.kind !== ref.channels[n].kind) p.push(`${n}: ${ch.kind}, expected ${ref.channels[n].kind}`);
    compareArrays(p, n, ch?.values, f64(ref.channels[n].v));
  }
}

/** The synthetic files and pyarrow's reading of them (for the ui area); null with the reason when pyarrow is missing. */
export function parquetFixtures() {
  const made = python(['make', TMP]);
  if (made.missing) return { missing: made.missing };
  const out = join(TMP, 'ref-ui.json');
  const r = python(['dump', out, join(TMP, 'codec-zstd.parquet')]);
  if (r.missing) return { missing: r.missing };
  return { dir: TMP, ref: JSON.parse(readFileSync(out, 'utf8')) };
}

export async function runParquetChecks() {
  section('Parquet (N1c-3)');
  const made = python(['make', TMP]);
  if (made.missing) skip('Parquet: synthetic files and pyarrow comparison', made.missing);
  const spec = made.missing ? {} : JSON.parse(readFileSync(join(TMP, 'made.json'), 'utf8'));
  const pubAll = publicFiles().filter((e) => e.state === 'ok' && /\.parquet(\.encrypted)?$/i.test(e.path));
  const pub = pubAll.filter((e) => /\.parquet$/i.test(e.path));
  const realPath = join(REAL, 'py_data.parquet');
  const paths = [...Object.keys(spec).filter((n) => !spec[n].refused && !spec[n].noRef && !spec[n].skipRef).map((n) => join(TMP, n)), ...(existsSync(realPath) ? [realPath] : []), ...pub.map((e) => e.path)];
  let ref = {};
  if (!made.missing) {
    const out = join(TMP, 'ref.json');
    const r = python(['dump', out, ...paths]);
    if (r.missing) skip('Parquet: pyarrow reference', r.missing);
    else ref = JSON.parse(readFileSync(out, 'utf8'));
  }

  // 1 and 2: the synthetic files.
  let exact = 0;
  for (const [name, want] of Object.entries(spec)) {
    const bytes = readFileSync(join(TMP, name));
    if (name === 'many-rows.parquet') continue;
    const { r, e } = await read(bytes, name);
    const p = [];
    if (want.refused) {
      if (!e || e.params?.problem !== want.refused) p.push(`expected the refusal ${want.refused}, got ${e ? `${e.params?.problem}: ${e.message}` : 'a dataset'}`);
      else if (want.codec && e.params.codec !== want.codec) p.push(`codec ${e.params.codec}`);
      expect(`${name}: refused (${want.refused})`, p, e?.message ?? '');
      continue;
    }
    if (e) { expect(`${name}: read`, [`${e.name}: ${e.message}`]); continue; }
    const ds = r.ds;
    if (want.x === null ? ds.xName !== 'Row' : want.x === 't' ? ds.xName !== 't' : ds.xName !== 'Time') p.push(`X named ${ds.xName}`);
    if (want.x && !String(field(ds, 'Time column')).startsWith(`${want.x} (`)) p.push(`time column field ${field(ds, 'Time column')}`);
    if (want.local !== undefined && !String(field(ds, 'Time column')).includes(want.local ? 'local time' : 'UTC')) p.push(`zone ${field(ds, 'Time column')}`);
    if (want.local !== undefined && typeof ds.timeOrigin !== 'number') p.push('no timeOrigin');
    for (const c of want.channels) if (!ds.channels.some((x) => x.name === c)) p.push(`channel ${c} missing`);
    if (ds.channels.length !== want.channels.length) p.push(`${ds.channels.length} channels, expected ${want.channels.length}`);
    for (const c of want.digital ?? []) if (ds.channels.find((x) => x.name === c)?.kind !== 'digital') p.push(`${c} not digital`);
    const nr = String(field(ds, 'Not read') ?? '');
    for (const c of want.notRead) if (!nr.includes(`${c} (`)) p.push(`${c} not listed as not read (${nr})`);
    if (name === 'lzo-one.parquet' && !nr.includes('compressed with LZO, which this site does not read yet')) p.push(`LZO reason: ${nr}`);
    for (const [k, v] of Object.entries(want.fields ?? {})) if (field(ds, k) !== v) p.push(`field ${k} = ${field(ds, k)}, expected ${v}`);
    if (want.leftOut && !ds.warnings.some((w) => w.includes(`Left out ${want.leftOut} row(s)`))) p.push(`warnings ${ds.warnings.join(' | ')}`);
    if (ref[name]) {
      compareRef(p, ds, ref[name]);
      if (!p.length) exact++;
    } else if (!want.skipRef && !made.missing) p.push('no pyarrow reference');
    expect(`${name}: ${ds.channels.length} channels × ${ds.x.length} rows${ref[name] ? ', equal to pyarrow' : ''}`, p, `X ${ds.xName}${ds.timeOrigin ? ` from ${new Date(ds.timeOrigin * 1000).toISOString()}` : ''}; ${field(ds, 'Compression')}`);
  }
  if (!made.missing) expect(`synthetic files equal to pyarrow ${pa(ref)}`, exact >= 18 ? [] : [`only ${exact} files exact`], `${exact} files, every channel exact in float64`);

  // The real fixture and the public files.
  for (const path of [...(existsSync(realPath) ? [realPath] : []), ...pub.map((e) => e.path)]) {
    const name = basename(path);
    const { r, e } = await read(readFileSync(path), name);
    const p = [];
    if (e) p.push(`${e.name}: ${e.message}`);
    else if (ref[name]) compareRef(p, r.ds, ref[name]);
    else skip(`${name}: pyarrow reference`, 'none');
    expect(`${name}: equal to pyarrow`, p, r ? `${r.ds.channels.map((c) => c.name).join(', ')} × ${r.ds.x.length}; not read: ${field(r.ds, 'Not read') ?? 'nothing'}` : '');
  }
  for (const e of pubAll.filter((x) => /\.encrypted$/i.test(x.path))) {
    const { r, e: err } = await read(readFileSync(e.path), basename(e.path));
    const nr = r ? String(field(r.ds, 'Not read') ?? '') : '';
    const ok = err ? stops(err) && (e.expect !== 'refused:parquet-encrypted' || err.params?.problem === 'parquet-encrypted') : /\(encrypted\)/.test(nr) && !/^PARE/.test(e.f.note ?? '');
    expect(`${basename(e.path)}: refused, or its encrypted columns listed as not read`, ok ? [] : [err ? `${err.name}: ${err.message}` : `read ${r.ds.channels.map((c) => c.name).join(', ')}; not read: ${nr}`], err?.message ?? `read ${r.ds.channels.map((c) => c.name).join(', ') || 'nothing'}; not read: ${nr}`);
  }

  if (made.missing) return;
  // 3: hostile files.
  const good = readFileSync(join(TMP, 'codec-snappy.parquet'));
  const footerLen = good.readUInt32LE(good.length - 8);
  const hostile = [];
  {
    const b = Buffer.from(good);
    b.writeUInt32LE(b.length, b.length - 8);
    hostile.push(['a footer length past the file', b]);
  }
  {
    const b = Buffer.from(good);
    const r = rng(11);
    for (let i = b.length - 8 - footerLen; i < b.length - 8; i++) b[i] = Math.floor(r() * 256);
    hostile.push(['a footer of random bytes', b]);
  }
  {
    const nest = Buffer.alloc(200_000, 0x1c);
    const tail = Buffer.alloc(8);
    tail.writeUInt32LE(nest.length, 0);
    tail.write('PAR1', 4, 'latin1');
    hostile.push(['a footer nested 200 000 structs deep', Buffer.concat([Buffer.from('PAR1'), nest, tail])]);
  }
  {
    const b = Buffer.from(good);
    b.fill(0x55, 4, b.length - 8 - footerLen);
    hostile.push(['pages overwritten', b]);
  }
  for (const [label, bytes] of hostile) {
    const { r, e } = await read(bytes, 'hostile.parquet');
    expect(`hostile: ${label} stops with a reason`, stops(e) ? [] : [e ? `${e.name}: ${e.message}` : `read ${r.ds.channels.length} channels`], e?.message ?? '');
  }
  {
    const p = [];
    let refused = 0;
    let readOk = 0;
    const r = rng(5);
    const t0 = performance.now();
    for (let k = 0; k < 300; k++) {
      const b = Buffer.from(good);
      const at = b.length - 8 - footerLen + Math.floor(r() * footerLen);
      b[at] ^= 1 << Math.floor(r() * 8);
      const { e } = await read(b, 'flip.parquet');
      if (!e) readOk++;
      else if (stops(e)) refused++;
      else p.push(`flip at ${at}: ${e.name}: ${e.message}`.slice(0, 160));
    }
    if (performance.now() - t0 > 60_000) p.push('slow');
    expect('hostile: 300 single-bit flips in the footer read or stop with a reason', p.slice(0, 5), `${refused} refused, ${readOk} read`);
  }
  {
    const p = [];
    for (let cut = 13; cut < good.length; cut += Math.max(1, Math.floor(good.length / 40))) {
      const b = Buffer.concat([good.subarray(0, cut), good.subarray(good.length - 8 - footerLen)]);
      const { e } = await read(b, 'cut.parquet');
      if (e && !stops(e)) p.push(`cut at ${cut}: ${e.name}: ${e.message}`.slice(0, 160));
    }
    expect('hostile: data cut short before an intact footer: read or stop with a reason', p.slice(0, 5), '40 cuts');
  }
  {
    const bytes = readFileSync(join(TMP, 'many-rows.parquet'));
    const p = [];
    const cap = await limits.withWaveformLimits({ maxRows: 1_000_000 }, () => read(bytes, 'many-rows.parquet'));
    if (cap.e?.name !== 'WaveformLimitError' || cap.e.params?.limit === undefined) p.push(`under a 1 M row cap: ${cap.e ? cap.e.message : 'read'}`);
    const cap2 = await limits.withWaveformLimits({ maxArrayBytes: 16 << 20 }, () => read(bytes, 'many-rows.parquet'));
    if (cap2.e?.name !== 'WaveformLimitError') p.push(`under a 16 MiB cap: ${cap2.e ? cap2.e.message : 'read'}`);
    const t0 = performance.now();
    const all = await read(bytes, 'many-rows.parquet');
    const ms = performance.now() - t0;
    if (all.e) p.push(all.e.message);
    else if (all.r.ds.x.length !== 4_000_000 || all.r.ds.channels[0].values.some((v) => v !== 0)) p.push('the 4 M rows are wrong');
    expect(`many rows in ${bytes.length} bytes: refused by the row and memory caps before allocating, read without them`, p, cap.e?.message ?? '');
    expect('speed: 4 M zstd rows of one column', ms < 20_000 ? [] : [`${ms.toFixed(0)} ms`], `${ms.toFixed(0)} ms in Node`);
  }
  {
    const p = [];
    const ctl = { aborted: false };
    let calls = 0;
    const { e } = await read(good, 'cancel.parquet', { signal: ctl, budgetMs: 0, onProgress: () => { if (++calls === 2) ctl.aborted = true; } });
    if (e?.name !== 'LoadCancelledError') p.push(`not cancelled: ${e ? e.message : 'read'}`);
    expect('a Parquet read is cancelled between column chunks', p, `after ${calls} progress reports`);
  }

  // 4: the FFT tool.
  {
    const p = [];
    try {
      const ds = await fft.parseUploadedFile(new File([readFileSync(join(TMP, 'codec-zstd.parquet'))], 'scope.parquet'), 'fft1');
      const names = ds.columns.map((c) => c.name).join(', ');
      if (ds.format !== 'scope' || ds.rows !== 1000 || !/^Time.*, v, n$/.test(names)) p.push(`FFT: ${ds.format}, ${ds.rows} rows, columns ${names}`);
      const ref = JSON.parse(readFileSync(join(TMP, 'ref.json'), 'utf8'))['codec-zstd.parquet'];
      if (ref && ds.data[1][500] !== f64(ref.channels.v.v)[500]) p.push(`v[500] = ${ds.data[1][500]}`);
    } catch (e) { p.push(e.message); }
    expect('FFT tool: opens a zstd .parquet through the lazy reader (time, v, n)', p);
  }
}

const pa = (ref) => `(${Object.keys(ref).length} pyarrow readings)`;
