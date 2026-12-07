// npm run ui, areas "formats" and "formatsnb" (N1b-1): recognition by content on the page. A TDMS index file (TDSh)
// gets the card naming the .tdms it needs (every recognised format is read since N1c-2 and N1c-3; a Tektronix .wfm, a
// LeCroy .trc, a MATLAB v5 .mat, an NI TDMS header and a Parquet file stood for "recognised, not read" before);
// a Keysight .bin (N1b-2: agilent_3.bin, or the synthetic ag03-two.bin) opens as a dataset with its two channels;
// a synthetic binary file of 10 000 float32 little-endian samples gets the card for an unknown format, and the form
// with float32, little-endian, 1 channel and 1 µs reads it as one dataset of 10 000 points. N1b-3a: a Rigol DS1054Z
// .wfm (DS1054Z-A.wfm, or a synthetic one) opens with CH1–CH4 and every point, and its info dialog names the Rigol
// DS1000Z series and the firmware. N1b-3b: a DS1000E (DS1000E-A.wfm: CH1, CH2, 8192 points) and a DHO800
// (DHO824-ch1.wfm: CH1, 10 000 points) open the same way and their info dialogs name the family.
// N1d-5: scikit-rf's real ZNB8 .s4p (or a synthetic 4-port with the same *IDN? comment) opens with its 1001 points and
// the 16 S-parameters as dB and degree traces, and its info dialog names the Rohde & Schwarz ZNB series, the model, the
// firmware and 4 ports; a ZNB ASCII export (the synthetic znb-s4p.csv: 16 re/im traces) opens the same way with the
// R&S VNA reader named in the dialog.
// N1d-2: a synthetic Tektronix .tiq opens with I and Q and every point, and a .siqh + .siqd pair opened together as
// one dataset; their info dialogs name the instrument and show the centre frequency.
// N1d-4: a synthetic R&S HMC8043 log (3 channels, 600 rows) opens with U1–U3 in V and I1–I3 in A on a clock-time X
// axis (the figure's time origin is the header's date and first time), and its info dialog names the HMC8043 and shows
// the logging interval.
// N1b-4: a Tektronix .wfm (analog_waveform.wfm, CH1, 50 000 points) and a synthetic .isf (CH2 from its WFID, 2500
// points) open, and their info dialogs name Tektronix.
// N1b-5: a LeCroy .trc (lecroy_2.trc: C2, 100 002 points, or a synthetic one) opens, and its info dialog names Teledyne
// LeCroy and the WavePro model (in both areas).
// N1b-6: a synthetic MATLAB v5 .mat (compressed, a struct of channels with a time field, scalars and a text) opens with
// scope.ch1 and scope.ch2 and every point, and its info dialog lists the scalar and text variables (in both areas).
// N1c-1: an HDF5 file (the real py_data.h5, or one written with h5wasm's Node build) opens with run1/v in V over Time
// and a MATLAB v7.3 .mat (the real matlab_v73.mat) with t as X and s.v, v, vs; the HDF5 library is fetched from
// /h5wasm/ only then (and nothing from another origin), and the data worker mounted the File instead of copying it.
// /licenses lists h5wasm with NIST's notice and the HDF5 library with its LBNL and LLNL notices.
// N1c-2: a synthetic NI TDMS file (clock.tdms of fixtures/tdms.mjs) opens with Ch1 and Ch2 in V and every point, the
// figure's time origin is its wf_start_time (clock time on X), and its info dialog lists the file's, the group's and
// the channels' properties (in both areas).
// N1c-3: a Parquet file and the LZO card, and /licenses for hyparquet (ui-parquet.mjs, in both areas).
// N1d-3: a Tektronix .r3f and a lone .r3a with its card and drop zone (ui-r3f.mjs, in both areas).
// "formatsnb": the card and the form in Norwegian.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keysightBinFile, keysightBinSet, rigolOldBytes, rigolWfmBytes } from './fixtures/formats.mjs';
import { touchstoneCase, znbCsvSet } from './fixtures/touchstone.mjs';
import { siqPairBytes, tiqBytes } from './fixtures/tekiq.mjs';
import { hmcLogSet } from './fixtures/hmclog.mjs';
import { isfBytes, tekWfmBytes } from './fixtures/tek.mjs';
import { lecroyBytes } from './fixtures/lecroy.mjs';
import { clockFile } from './fixtures/tdms.mjs';
import { chr, matFile, num, struct } from './fixtures/mat5gen.mjs';
import { HERE, REAL, expect, section } from './lib.mjs';
import { datasets, openInfo } from './ui-info.mjs';
import { parquetLicenses, parquetRead } from './ui-parquet.mjs';
import { r3fRead } from './ui-r3f.mjs';
import { closeArea, openArea, openFiles, readState, waitFor } from './ui-lib.mjs';

const PUBLIC = join(HERE, 'fixtures', 'out', 'public', 'rigolwfm', 'tests', 'files');
const PUBLIC_BIN = join(PUBLIC, 'bin', 'agilent_3.bin');
const N = 10000;

/**
 * A file recognised and refused with a card of its own: since N1c-2 and N1c-3 every recognised format is read, so the
 * card check uses a TDMS index file (`TDSh`), which is refused naming the `.tdms` it belongs to.
 */
function unreadFile() {
  const b = Buffer.alloc(4000);
  b.write('TDSh', 0, 'latin1');
  b.writeUInt32LE(0x0e, 4);
  b.writeUInt32LE(4713, 8);
  return { name: 'run.tdms_index', mimeType: 'application/octet-stream', buffer: b, source: 'synthetic TDMS index file' };
}

/** N1c-2: an NI TDMS file with a start time: its channels, the clock time on X and its properties in the info dialog. */
async function tdmsRead(page, label) {
  const f = clockFile();
  const r = await openFiles(page, [{ name: f.name, mimeType: 'application/octet-stream', buffer: f.bytes }], 20000);
  const c = await card(page);
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'clock' && d.pts === 1000) ?? null, 15000, 150);
  const st = await waitFor(page, async () => {
    const s = await readState(page);
    // The page opens with its demo traces: wait for the file's own two.
    return s && ds && (s.traces ?? []).filter((t) => t.datasetId === ds.id).length >= 2 ? s : null;
  }, 8000, 200);
  const units = (st?.traces ?? []).filter((t) => t.datasetId === ds?.id).map((t) => t.unit).join('');
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  const info = ds ? await openInfo(page, ds.id) : null;
  const fields = Object.fromEntries((info?.fields ?? []).map((x) => [x[0], x[1]]));
  const origin = st?.figure?.xTimeOrigin;
  expect(`${label}: an NI TDMS file opens with Ch1 and Ch2 in V and every point, clock time on X from its wf_start_time, and its file, group and channel properties in the info dialog (N1c-2)`, [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset clock with 1000 points: ${JSON.stringify(await datasets(page))}`,
    ['Ch1', 'Ch2'].every((n) => panel.includes(n)) ? '' : 'Ch1, Ch2 not in the Data tab',
    units === 'VV' ? '' : `trace units "${units}"`,
    origin === f.want.timeOrigin ? '' : `xTimeOrigin ${origin}, want ${f.want.timeOrigin}`,
    fields['@Author'] === 'harness' && fields['Measured@Operator'] === 'N1c-2' && fields['Ch1@unit_string'] === 'Volts' && fields['Ch1@wf_increment'] === '0.001' ? '' : `fields ${JSON.stringify(info?.fields ?? null)}`,
  ], `X from ${origin ? new Date(origin * 1000).toISOString() : '?'}; ${Object.keys(fields).length} fields`);
  await page.keyboard.press('Escape');
}

/** N1b-6: a MATLAB v5 .mat: a struct of two channels with a time field, a scalar and a text, compressed. */
function matFileK() {
  const n = 5000;
  const t = Array.from({ length: n }, (_, i) => i * 1e-6);
  const ch = (k) => Array.from({ length: n }, (_, i) => Math.sin((i * (k + 1)) / 50));
  const buffer = matFile([struct('scope', [['time', num('', [n, 1], t)], ['ch1', num('', [n, 1], ch(0))], ['ch2', num('', [n, 1], ch(1), { cls: 'single' })], ['unit', chr('', 'V')]]), num('gain', [1, 1], [2.5]), chr('operator', 'bench 4')], { compress: true });
  return { file: { name: 'bench.mat', mimeType: 'application/octet-stream', buffer }, n, source: 'synthetic -v7 .mat' };
}

async function matRead(page, label) {
  const k = matFileK();
  const r = await openFiles(page, [k.file], 20000);
  const c = await card(page);
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'bench' && d.pts === k.n) ?? null, 15000, 150);
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  const info = ds ? await openInfo(page, ds.id) : null;
  const fields = Object.fromEntries((info?.fields ?? []).map((f) => [f[0], f[1]]));
  expect(`${label}: a MATLAB v5 .mat opens with scope.ch1, scope.ch2 and every point; its info dialog lists the scalar gain and the text operator (N1b-6)`, [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset bench with ${k.n} points: ${JSON.stringify(await datasets(page))}`,
    ['scope.ch1', 'scope.ch2'].every((n) => panel.includes(n)) ? '' : 'scope.ch1, scope.ch2 not in the Data tab',
    /^2\.5/.test(fields.gain ?? '') && /bench 4/.test(fields.operator ?? '') ? '' : `fields ${JSON.stringify(info?.fields ?? null)}`,
  ], `${k.source}: gain ${fields.gain}, operator ${fields.operator}`);
  await page.keyboard.press('Escape');
}

/** N1c-1: an HDF5 file: the real py_data.h5, or the same layout written with h5wasm's Node build. */
async function hdf5File() {
  const real = join(REAL, 'py_data.h5');
  if (existsSync(real)) return { file: { name: 'py_data.h5', mimeType: 'application/x-hdf5', buffer: readFileSync(real) }, source: 'py_data.h5 (h5py)' };
  const h5 = await import('h5wasm/node');
  await h5.ready;
  const dir = join(tmpdir(), 'plotter-harness-hdf5');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'ui-py_data.h5');
  const f = new h5.File(path, 'w');
  const g = f.create_group('run1');
  g.create_dataset({ name: 't', data: Float64Array.from({ length: 1000 }, (_, i) => i * 1e-6) });
  g.create_dataset({ name: 'v', data: Float64Array.from({ length: 1000 }, (_, i) => Math.sin(i / 9)) }).create_attribute('unit', 'V');
  f.close();
  return { file: { name: 'py_data.h5', mimeType: 'application/x-hdf5', buffer: readFileSync(path) }, source: 'synthetic (h5wasm)' };
}

async function hdf5Read(page, label, base) {
  const urls = [];
  const onRequest = (r) => urls.push(r.url());
  page.context().on('request', onRequest);
  const p = [];
  const notes = [];
  try {
    const h = await hdf5File();
    await openFiles(page, [h.file], 30000);
    const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'py_data' && d.pts === 1000) ?? null, 30000, 150);
    const c = await card(page);
    if (c) p.push(`error card "${c.message}"`);
    if (!ds) p.push(`no dataset py_data with 1000 points: ${JSON.stringify(await datasets(page))}`);
    const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
    if (!panel.includes('run1/v')) p.push('run1/v not in the Data tab');
    const info = ds ? await openInfo(page, ds.id) : null;
    const fields = Object.fromEntries((info?.fields ?? []).map((f) => [f[0], f[1]]));
    if (fields['run1/v@unit'] !== 'V') p.push(`fields ${JSON.stringify(info?.fields ?? null)}`);
    await page.keyboard.press('Escape');
    notes.push(h.source);
    const v73 = join(REAL, 'matlab_v73.mat');
    if (existsSync(v73)) {
      await openFiles(page, [{ name: 'matlab_v73.mat', mimeType: 'application/octet-stream', buffer: readFileSync(v73) }], 30000);
      const m = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'matlab_v73' && d.pts === 1000) ?? null, 30000, 150);
      const c2 = await card(page);
      if (c2) p.push(`v7.3: error card "${c2.message}"`);
      if (!m) p.push(`no dataset matlab_v73 with 1000 points: ${JSON.stringify(await datasets(page))}`);
      const panel2 = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
      if (!['s.v', 'vs'].every((n) => panel2.includes(n))) p.push('s.v, vs not in the Data tab');
      notes.push('matlab_v73.mat');
    } else notes.push('matlab_v73.mat missing (only the .h5)');
    const modes = [];
    for (const w of page.workers()) modes.push(await w.evaluate(() => globalThis.__plotterH5Open ?? null).catch(() => null));
    if (!modes.includes('mounted')) p.push(`the worker did not mount the File (${JSON.stringify(modes)})`);
  } finally {
    page.context().off('request', onRequest);
  }
  const origin = new URL(base).origin;
  if (!urls.some((u) => u === `${origin}/h5wasm/hdf5_hl.js`) || !urls.some((u) => u === `${origin}/h5wasm/hdf5_util.js`)) p.push(`h5wasm not fetched from /h5wasm/: ${urls.filter((u) => /h5|hdf/i.test(u)).join(', ') || 'none'}`);
  const foreign = urls.filter((u) => /^https?:/.test(u) && new URL(u).origin !== origin);
  if (foreign.length) p.push(`requests to other origins: ${foreign.join(', ')}`);
  expect(`${label}: an HDF5 file opens with run1/v (unit V from its attribute) and a MATLAB v7.3 .mat with s.v and vs; h5wasm is fetched from /h5wasm/ only then, the worker mounts the File, nothing leaves the origin (N1c-1)`, p, notes.join(', '));
}

async function licensesRead(page, base) {
  await page.goto(`${base}/licenses`, { waitUntil: 'load' });
  const text = await page.evaluate(() => document.body.textContent ?? '');
  const want = ['h5wasm', 'HDF5 (compiled into h5wasm)', 'National Institute of Standards and Technology', 'Lawrence Berkeley National Laboratory', 'Lawrence Livermore National Laboratory', 'The HDF Group'];
  expect("licenses: /licenses lists h5wasm with NIST's notice and the HDF5 library with its HDF Group, LBNL and LLNL notices (N1c-1)", want.filter((w) => !text.includes(w)).map((w) => `missing "${w}"`), want.join(', '));
}

/** N1b-5: a LeCroy .trc (the public lecroy_2.trc from a WavePro 254HD, 100 002 points, or a synthetic one). */
function lecroyFile() {
  const p = join(PUBLIC, 'trc', 'lecroy_2.trc');
  if (existsSync(p)) return { file: { name: 'lecroy_2.trc', mimeType: 'application/octet-stream', buffer: readFileSync(p) }, n: 100002, source: 'RigolWFM lecroy_2.trc' };
  return { file: { name: 'lecroy_2.trc', mimeType: 'application/octet-stream', buffer: Buffer.from(lecroyBytes({ points: 100002, instrument: 'LECROYWP254HD-MS' }).bytes) }, n: 100002, source: 'synthetic LECROY_2_3' };
}
const lecroyRead = (p, label) => rigolOldRead(p, lecroyFile(), ['C2'], /Teledyne LeCroy.*WP254HD-MS/, `${label}: a LeCroy .trc opens with C2 and every point; its info dialog names Teledyne LeCroy and the model (N1b-5)`);

/** N1b-4: a Tektronix .wfm (the public analog_waveform.wfm, 50 000 points, or a synthetic one) and a synthetic .isf. */
function tekWfmFile() {
  const p = join(PUBLIC, 'wfm-tek', 'analog_waveform.wfm');
  if (existsSync(p)) return { file: { name: 'analog_waveform.wfm', mimeType: 'application/octet-stream', buffer: readFileSync(p) }, n: 50000, source: 'RigolWFM analog_waveform.wfm' };
  return { file: { name: 'analog_waveform.wfm', mimeType: 'application/octet-stream', buffer: Buffer.from(tekWfmBytes({ points: 50000 }).bytes) }, n: 50000, source: 'synthetic WFM#003' };
}
function tekIsfFile() {
  return { file: { name: 'scope_ch2.isf', mimeType: 'application/octet-stream', buffer: Buffer.from(isfBytes({ points: 2500, channel: 'Ch2' }).bytes) }, n: 2500, source: 'synthetic .isf' };
}

/** N1b-2: a Keysight .bin with two channels: the public agilent_3.bin (4000 points) or the synthetic ag03-two.bin. */
function keysightBin() {
  if (existsSync(PUBLIC_BIN)) return { file: { name: 'agilent_3.bin', mimeType: 'application/octet-stream', buffer: readFileSync(PUBLIC_BIN) }, n: 4000, source: 'RigolWFM agilent_3.bin' };
  const e = keysightBinSet().find((x) => x.name === 'ag03-two.bin');
  return { file: { name: e.name, mimeType: 'application/octet-stream', buffer: Buffer.from(keysightBinFile(e)) }, n: e.expect.n, source: 'synthetic ag03-two.bin' };
}

/** A DS1054Z .wfm: the downloaded DS1054Z-A.wfm (4 channels, 278 points), else a synthetic one. */
function rigolWfm() {
  const p = join(PUBLIC, 'wfm', 'DS1054Z-A.wfm');
  if (existsSync(p)) return { file: { name: 'DS1054Z-A.wfm', mimeType: 'application/octet-stream', buffer: readFileSync(p) }, n: 278, firmware: '00.04.04.SP4', source: 'RigolWFM DS1054Z-A.wfm' };
  const data = Uint8Array.from({ length: 4 * 278 }, (_, i) => (i * 7) & 255);
  const b = rigolWfmBytes({ family: 'ds1000z', channels: [1, 2, 3, 4], data });
  return { file: { name: 'DS1054Z-A.wfm', mimeType: 'application/octet-stream', buffer: Buffer.from(b) }, n: 278, firmware: '00.04.04.SP4', source: 'synthetic DS1054Z .wfm' };
}

/** N1b-3b: a public DS1000E or DHO800 file, else a synthetic one of the same family and size. */
function rigolOld(name, old, n, two) {
  const p = join(PUBLIC, 'wfm', name);
  if (existsSync(p)) return { file: { name, mimeType: 'application/octet-stream', buffer: readFileSync(p) }, n, source: `RigolWFM ${name}` };
  return { file: { name, mimeType: 'application/octet-stream', buffer: Buffer.from(rigolOldBytes({ old, points: n, two })) }, n, source: `synthetic ${old} .wfm` };
}

async function rigolOldRead(page, k, channels, want, title) {
  const r = await openFiles(page, [k.file], 20000);
  const c = await card(page);
  const base = k.file.name.replace(/\.(wfm|isf|trc)$/, '');
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === base && d.pts === k.n) ?? null, 15000, 150);
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  const info = ds ? await openInfo(page, ds.id) : null;
  const ins = info?.rows?.instrument?.value ?? '';
  expect(title, [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset ${base} with ${k.n} points: ${JSON.stringify(await datasets(page))}`,
    channels.every((n) => panel.includes(n)) ? '' : `${channels.join(', ')} not in the Data tab`,
    want.test(ins) ? '' : `instrument "${ins}"`,
  ], `${k.source}: ${ins}`);
  await page.keyboard.press('Escape');
}

async function rigolRead(page) {
  const k = rigolWfm();
  const r = await openFiles(page, [k.file], 20000);
  const c = await card(page);
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'DS1054Z-A' && d.pts === k.n) ?? null, 15000, 150);
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  const info = ds ? await openInfo(page, ds.id) : null;
  const ins = info?.rows?.instrument?.value ?? '';
  expect('formats: a Rigol DS1054Z .wfm opens with CH1–CH4 and every point; its info dialog names the Rigol DS1000Z series and the firmware (N1b-3a)', [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset DS1054Z-A with ${k.n} points: ${JSON.stringify(await datasets(page))}`,
    ['CH1', 'CH2', 'CH3', 'CH4'].every((n) => panel.includes(n)) ? '' : 'CH1–CH4 not in the Data tab',
    /Rigol DS1000Z/.test(ins) && ins.includes(k.firmware) ? '' : `instrument "${ins}"`,
  ], `${k.source}: ${ins}`);
  await page.keyboard.press('Escape');
}

const S4P = Array.from({ length: 16 }, (_, k) => `S${Math.floor(k / 4) + 1}${(k % 4) + 1}`);

/** N1d-5: the public RS_ZNB8.s4p (1001 points), else a synthetic 4-port with the ZNB's *IDN? comment. */
function znbS4p() {
  const p = join(HERE, 'fixtures', 'out', 'public', 'skrf', 'skrf', 'tests', 'RS_ZNB8.s4p');
  if (existsSync(p)) return { file: { name: 'RS_ZNB8.s4p', mimeType: 'application/octet-stream', buffer: readFileSync(p) }, n: 1001, firmware: '2.82', source: 'scikit-rf RS_ZNB8.s4p' };
  const c = touchstoneCase({ name: 'RS_ZNB8.s4p', ports: 4, version: 1, fmt: 'RI', unit: 'Hz', points: 101, seed: 9 });
  return { file: { name: c.name, mimeType: 'application/octet-stream', buffer: Buffer.from(`! Rohde-Schwarz,ZNB8-4Port,0,2.82\n${c.text}`) }, n: 101, firmware: '2.82', source: 'synthetic 4-port .s4p' };
}

/** Opens a VNA file and checks its traces and its info dialog. */
async function vnaRead(page, k, labels, want, title) {
  const r = await openFiles(page, [k.file], 20000);
  const c = await card(page);
  const base = k.file.name.replace(/\.[^.]+$/, '');
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === base && d.pts === k.n) ?? null, 15000, 150);
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  const info = ds ? await openInfo(page, ds.id) : null;
  const ins = info?.rows?.instrument?.value ?? '';
  const reader = info?.rows?.reader?.value ?? '';
  const fields = Object.fromEntries((info?.fields ?? []).map((f) => [f[0], f[1]]));
  const missing = labels.filter((l) => !panel.includes(l));
  expect(title, [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset ${base} with ${k.n} points: ${JSON.stringify(await datasets(page))}`,
    missing.length ? `not in the Data tab: ${missing.slice(0, 5).join(', ')}` : '',
    ...want(ins, reader, fields),
  ], `${k.source}: ${ins}; reader ${reader}; ${labels.length} traces`);
  await page.keyboard.press('Escape');
}

const znbS4pRead = (page) => {
  const k = znbS4p();
  return vnaRead(page, k, S4P.flatMap((s) => [`${s} [dB]`, `${s} [deg]`]), (ins, reader, f) => [
    /Rohde & Schwarz ZNB/.test(ins) && ins.includes('ZNB8-4Port') && ins.includes(k.firmware) ? '' : `instrument "${ins}"`,
    reader === 'touchstone' ? '' : `reader "${reader}"`,
    f.Ports === '4' ? '' : `Ports "${f.Ports}"`,
  ], 'formats: a ZNB8 .s4p opens with every point and the 16 S-parameters in dB and degrees; its info dialog names the R&S ZNB, the model, the firmware and 4 ports (N1d-5)');
};

const znbCsvRead = (page) => {
  const e = znbCsvSet().find((x) => x.name === 'znb-s4p.csv');
  const k = { file: { name: e.name, mimeType: 'text/csv', buffer: Buffer.from(e.text) }, n: e.want.x.length, source: 'synthetic znb-s4p.csv' };
  return vnaRead(page, k, e.want.traces.map((t) => t.name), (ins, reader, f) => [
    /Rohde & Schwarz/.test(ins) ? '' : `instrument "${ins}"`,
    reader === 'rsZnbCsv' ? '' : `reader "${reader}"`,
    f.Traces === '16' ? '' : `Traces "${f.Traces}"`,
  ], 'formats: a ZNB ASCII export (.csv) opens with every point and its 16 traces in dB and degrees; its info dialog names R&S, the VNA reader and 16 traces (N1d-5)');
};

/** N1d-2: a synthetic .tiq (12 345 IQ pairs) and a .siqh + .siqd pair (6 000 pairs), opened by content. */
async function tekIqRead(page) {
  const oct = 'application/octet-stream';
  const tiq = { name: 'capture.tiq', mimeType: oct, buffer: Buffer.from(tiqBytes({ n: 12345, type: 'int16', scale: 3.0517578125e-5, rate: 56e6, centre: 2.4e9, model: 'RSA306B', serial: 'B012345', firmware: '3.11.0047' })) };
  const pair = siqPairBytes({ n: 6000, type: 'int16', scale: 6.103515625e-5, rate: 14e6, centre: 1.5e9, hardware: 'RSA306B-B054321' });
  const files = [[tiq], [{ name: 'rec.siqh', mimeType: oct, buffer: Buffer.from(pair.h) }, { name: 'rec.siqd', mimeType: oct, buffer: Buffer.from(pair.d) }]];
  const want = [
    { base: 'capture', n: 12345, ins: /^Tektronix RSA306B, serial B012345, firmware 3.11.0047$/, key: 'Frequency', centre: '2400000000', what: '.tiq' },
    { base: 'rec', n: 6000, ins: /^Tektronix RSA306B, serial B054321, firmware /, key: 'CenterFrequency', centre: '1500000000', what: '.siqh + .siqd pair' },
  ];
  for (let k = 0; k < 2; k++) {
    const w = want[k];
    const r = await openFiles(page, files[k], 20000);
    const c = await card(page);
    const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === w.base && d.pts === w.n) ?? null, 15000, 150);
    // The dataset's block lists each channel with its unit ("IVQV").
    const block = ds ? await page.evaluate((id) => document.querySelector(`[data-testid=plotter-data-panel] [data-dataset-id="${id}"]`)?.textContent ?? '', ds.id) : '';
    const info = ds ? await openInfo(page, ds.id) : null;
    const ins = info?.rows?.instrument?.value ?? '';
    const centre = info?.fields.find((f) => f[0] === w.key);
    expect(`formats: a Tektronix ${w.what} opens with I and Q and every point; its info dialog names the instrument and the centre frequency (N1d-2)`, [
      r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
      c ? `error card "${c.message}"` : '',
      ds ? '' : `no dataset ${w.base} with ${w.n} points: ${JSON.stringify(await datasets(page))}`,
      /Is*Vs*Qs*V/.test(block) ? '' : `I and Q (V) not in the dataset's block: "${block}"`,
      w.ins.test(ins) ? '' : `instrument "${ins}"`,
      centre?.[1] === w.centre && centre?.[2] === 'Hz' ? '' : `centre ${JSON.stringify(centre)}`,
    ], `${ins}; ${centre?.join(' ')}`);
    await page.keyboard.press('Escape');
  }
}

/** N1d-4: a synthetic HMC8043 log opened by content. */
async function hmcRead(page) {
  const e = hmcLogSet().find((x) => x.name === 'hmc8043-3ch.csv');
  const n = e.want.x.length;
  const r = await openFiles(page, [{ name: e.name, mimeType: 'text/csv', buffer: Buffer.from(e.text) }], 20000);
  const c = await card(page);
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'hmc8043-3ch' && d.pts === n) ?? null, 15000, 150);
  const st = await waitFor(page, async () => {
    const s = await readState(page);
    return s && (s.traces ?? []).length >= 6 ? s : null;
  }, 8000, 200);
  const units = (st?.traces ?? []).map((t) => t.unit).sort().join('');
  const info = ds ? await openInfo(page, ds.id) : null;
  const ins = info?.rows?.instrument?.value ?? '';
  const iv = info?.fields.find((f) => f[0] === 'Logging Interval');
  const origin = st?.figure?.xTimeOrigin;
  expect('formats: an R&S HMC8043 log opens with U1–U3 [V] and I1–I3 [A], every row and clock time on X; its info dialog names the HMC8043 and the logging interval (N1d-4)', [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    ds ? '' : `no dataset hmc8043-3ch with ${n} points: ${JSON.stringify(await datasets(page))}`,
    units === 'AAAVVV' ? '' : `trace units "${units}": ${(st?.traces ?? []).map((t) => t.label ?? t.name).join(', ')}`,
    origin === e.want.timeOrigin ? '' : `xTimeOrigin ${origin}, want ${e.want.timeOrigin}`,
    /^Rohde & Schwarz HMC8043, serial 123456, firmware 00\.014-02\.301-03\.651$/.test(ins) ? '' : `instrument "${ins}"`,
    iv?.[1] === '1.000' && iv?.[2] === 's' ? '' : `logging interval ${JSON.stringify(iv)}`,
  ], `${ins}; Logging Interval ${iv?.slice(1).join(' ')}; X from ${origin ? new Date(origin * 1000).toISOString() : '?'}`);
  await page.keyboard.press('Escape');
}

/** 10 000 float32 LE samples of a sine (zero bytes in the first 4 KiB make it binary). */
function samples() {
  const b = Buffer.alloc(4 * N);
  for (let i = 0; i < N; i++) b.writeFloatLE(Math.sin((2 * Math.PI * i) / 1000), 4 * i);
  return { name: 'capture.f32', mimeType: 'application/octet-stream', buffer: b };
}

const card = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=plotter-load-error]');
    if (!c) return null;
    const m = c.querySelector('[data-testid=plotter-load-message]');
    const form = c.querySelector('[data-testid=plotter-raw-form]');
    return {
      message: m?.textContent ?? '',
      problem: m?.getAttribute('data-problem') ?? null,
      form: !!form,
      title: form?.querySelector('[class*=rawTitle]')?.textContent ?? '',
      type: form?.querySelector('[data-testid=plotter-raw-type]')?.value ?? null,
      order: form?.querySelector('[data-testid=plotter-raw-order]')?.value ?? null,
      frames: form?.querySelector('[data-testid=plotter-raw-frames]')?.textContent ?? '',
      read: form?.querySelector('[data-testid=plotter-raw-read]')?.textContent ?? '',
    };
  });

async function recognised(page, label, words) {
  const file = unreadFile();
  const r = await openFiles(page, [{ name: file.name, mimeType: file.mimeType, buffer: file.buffer }], 20000);
  const c = await card(page);
  expect(`${label}: a TDMS index file (TDSh) gets the card naming the .tdms it needs, without the raw-samples form`, [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c ? '' : 'no error card',
    c?.problem === 'tdms-index' ? '' : `problem ${c?.problem}`,
    words.message.test(c?.message ?? '') ? '' : `message "${c?.message}"`,
    c?.form ? 'a raw-samples form' : '',
  ], `${file.source}: ${c?.message}`);
}

async function rawRead(page) {
  const file = samples();
  const r = await openFiles(page, [file], 20000);
  const c = await card(page);
  expect('formats: a binary file no reader claims gets the card for an unknown format with the raw-samples form', [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c?.problem === 'unknown' ? '' : `problem ${c?.problem}`,
    c?.form ? '' : 'no raw-samples form',
  ], c?.message ?? '');
  if (!c?.form) return;
  await page.selectOption('[data-testid=plotter-raw-type]', 'float32');
  await page.selectOption('[data-testid=plotter-raw-order]', 'le');
  await page.fill('[data-testid=plotter-raw-offset]', '0');
  await page.fill('[data-testid=plotter-raw-channels]', '2');
  const two = await card(page);
  await page.fill('[data-testid=plotter-raw-channels]', '1');
  await page.fill('[data-testid=plotter-raw-interval]', '1e-6');
  await page.fill('[data-testid=plotter-raw-scale]', '1');
  const one = await card(page);
  await page.click('[data-testid=plotter-raw-read]');
  const done = await waitFor(page, () => page.evaluate(() => {
    if (document.querySelector('[data-testid=plotter-load-progress]')) return null;
    const m = document.querySelector('[data-testid=plotter-load-error] [data-testid=plotter-load-message]')?.textContent;
    return m === undefined ? 'gone' : `refused: ${m}`;
  }), 15000, 50);
  // The dataset's points and a value, from the Data tab's meta line.
  await page.click('[data-testid=sidebar-tab-data]');
  const all = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-testid=dataset-precision]')].map((e) => e.closest('[class*=runBlock]')?.textContent ?? e.parentElement?.textContent ?? ''));
  const meta = (await waitFor(page, async () => (await all()).find((t) => /capture/.test(t)) ?? null, 10000, 100)) || (await all()).join(' / ');
  const pts = Number((/([\d,.\s  ]+)\s*pts/.exec(meta || '')?.[1] ?? '').replace(/[^\d]/g, '')) || 0;
  expect('formats: Read as raw samples (float32, little-endian, 1 channel, 1 µs) loads 10 000 points; 2 channels would give 5 000', [
    /5[,.\s  ]?000/.test(two?.frames ?? '') ? '' : `2 channels: "${two?.frames}"`,
    /10[,.\s  ]?000/.test(one?.frames ?? '') ? '' : `1 channel: "${one?.frames}"`,
    done === 'gone' ? '' : `card ${done || 'still shown'}`,
    pts === N ? '' : `meta "${meta}" (card ${done})`,
  ], `${one?.frames}; ${meta}`);
}

async function keysightRead(page) {
  const k = keysightBin();
  const r = await openFiles(page, [k.file], 20000);
  const c = await card(page);
  await page.click('[data-testid=sidebar-tab-data]');
  const all = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-testid=dataset-precision]')].map((e) => e.closest('[class*=runBlock]')?.textContent ?? e.parentElement?.textContent ?? ''));
  const stem = k.file.name.replace(/\.bin$/, '');
  const meta = (await waitFor(page, async () => (await all()).find((t) => t.includes(stem)) ?? null, 10000, 100)) || (await all()).join(' / ');
  // The meta line starts with the dataset's name (agilent_3), whose digits would run into the point count.
  const pts = Number((/([\d,.\s  ]+)\s*pts/.exec((meta || '').slice((meta || '').indexOf(stem) + stem.length))?.[1] ?? '').replace(/[^\d]/g, '')) || 0;
  const panel = await page.evaluate(() => document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '');
  expect('formats: a Keysight .bin opens as a dataset with its two channels and every point (N1b-2)', [
    r.done && r.done.ok === false ? `refused: ${c?.message}` : '',
    c ? `error card "${c.message}"` : '',
    pts === k.n ? '' : `meta "${meta}"`,
    /CH1/.test(panel) && /CH2/.test(panel) ? '' : 'CH1 and CH2 not in the Data tab',
  ], `${k.source}: ${meta}`);
}

export async function runFormats(browser, base) {
  section('formats: files recognised by content, Read as raw samples (N1b-1)');
  for (const [name, fn] of [
    ['formats:keysight', keysightRead],
    ['formats:rigol', rigolRead],
    ['formats:rigol-e', (p) => rigolOldRead(p, rigolOld('DS1000E-A.wfm', 'ds1000e', 8192, true), ['CH1', 'CH2'], /Rigol DS1000E\/D/,'formats: a Rigol DS1000E .wfm opens with CH1, CH2 and every point; its info dialog names the DS1000E/D series (N1b-3b)')],
    ['formats:rigol-dho', (p) => rigolOldRead(p, rigolOld('DHO824-ch1.wfm', 'dho', 10000, false), ['CH1'], /Rigol DHO800/, 'formats: a Rigol DHO800 .wfm opens with CH1 and every point; its info dialog names the DHO800 series (N1b-3b)')],
    ['formats:tek-wfm', (p) => rigolOldRead(p, tekWfmFile(), ['CH1'], /^Tektronix /, 'formats: a Tektronix .wfm opens with CH1 and every point; its info dialog names Tektronix (N1b-4)')],
    ['formats:tek-isf', (p) => rigolOldRead(p, tekIsfFile(), ['CH2'], /^Tektronix/, 'formats: a Tektronix .isf opens with its WFID channel CH2 and every point; its info dialog names Tektronix (N1b-4)')],
    ['formats:znb-s4p', znbS4pRead],
    ['formats:znb-csv', znbCsvRead],
    ['formats:lecroy', (p) => lecroyRead(p, 'formats')],
    ['formats:mat5', (p) => matRead(p, 'formats')],
    ['formats:hdf5', (p) => hdf5Read(p, 'formats', base)],
    ['formats:licenses', (p) => licensesRead(p, base)],
    ['formats:tdms', (p) => tdmsRead(p, 'formats')],
    ['formats:parquet', (p) => parquetRead(p, 'formats', base)],
    ['formats:parquet-licenses', (p) => parquetLicenses(p, base)],
    ['formats:recognised', (p) => recognised(p, 'formats', { message: /^run\.tdms_index is the index of a TDMS file; open run\.tdms instead\.$/ })],
    ['formats:raw', rawRead],
    ['formats:tekiq', tekIqRead],
    ['formats:r3f', (p) => r3fRead(p, 'formats')],
    ['formats:hmc', hmcRead],
  ]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runFormatsNb(browser, base) {
  section('formats: the card in Norwegian (N1b-1)');
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'formatsnb', { prepare });
  try {
    await waitFor(page, () => page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await recognised(page, 'formatsnb', { message: /^run\.tdms_index er indeksen til en TDMS-fil; åpne run\.tdms i stedet\.$/ });
  } finally {
    await closeArea('formatsnb', context, page);
  }
  // A fresh page, as the card above stays open.
  const second = await openArea(browser, base, 'formatsnb', { prepare });
  try {
    await waitFor(second.page, () => second.page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await lecroyRead(second.page, 'formatsnb');
    await matRead(second.page, 'formatsnb');
    await hdf5Read(second.page, 'formatsnb', base);
    await parquetRead(second.page, 'formatsnb', base, 'nb');
  } finally {
    await closeArea('formatsnb', second.context, second.page);
  }
  // A fresh page again: a figure keeps the clock origin of the first dated file (the Parquet file's above).
  const third = await openArea(browser, base, 'formatsnb', { prepare });
  try {
    await waitFor(third.page, () => third.page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await tdmsRead(third.page, 'formatsnb');
    await r3fRead(third.page, 'formatsnb', 'nb');
  } finally {
    await closeArea('formatsnb', third.context, third.page);
  }
}
