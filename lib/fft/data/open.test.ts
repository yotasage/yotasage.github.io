// A3: the FFT tool's opener (open.ts) through the plotter's readers, one test per format family, the error with its
// line, column and fixes, the pairing, and the resampling of timegrid.ts (anti-alias, the byte budget, the cache).
import assert from 'node:assert/strict';
import test from 'node:test';

import { fixFor, looksSpacedDecimalComma, openFile, openText, openUnit, pairFiles, readProblem } from './open';
import { antiAliasFactor, resampleSignal, uniformDataset } from './timegrid';
import { analyzeDataset, createDefaultSetup } from '../metrics/analyze';
import type { SignalDef } from '../types';
import { WaveformLimitError } from '../../waveforms/limits';

const file = (bytes: Uint8Array | string, name: string): File => new File([bytes as BlobPart], name);

function utf16(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) out[2 * i] = text.charCodeAt(i);
  return out;
}

/** An LTspice binary .raw: UTF-16LE header, then per point a float64 time and float32 values. */
function ltspiceRaw(t: Float64Array, v: Float64Array): Uint8Array {
  const head = ['Title: * open.test', 'Date: Mon Dec  7 00:00:00 2026', 'Plotname: Transient Analysis', 'Flags: real forward', 'No. Variables: 2', `No. Points: ${t.length}`, 'Offset:   0.0000000000000000e+000', 'Command: Linear Technology Corporation LTspice XVII', 'Variables:', '\t0\ttime\ttime', '\t1\tV(out)\tvoltage', 'Binary:', ''].join('\n');
  const hb = utf16(head);
  const d = new DataView(new ArrayBuffer(t.length * 12));
  for (let i = 0; i < t.length; i++) {
    d.setFloat64(12 * i, t[i], true);
    d.setFloat32(12 * i + 8, v[i], true);
  }
  const out = new Uint8Array(hb.length + d.byteLength);
  out.set(hb);
  out.set(new Uint8Array(d.buffer), hb.length);
  return out;
}

test('text families: CSV with names and units, whitespace with decimal commas (E22), SPICE suffixes, pasted text', async () => {
  const csv = await openFile(file('t,v(outp) [V],v(outn) [V]\n0,1,0\n1u,2,-1\n2u,3,-2\n3u,4,-3\n', 'a.csv'), 'a');
  assert.deepEqual(csv.columns.map((c) => c.name), ['t', 'v(outp)', 'v(outn)']);
  assert.equal(csv.columns[1].unit, 'V');
  assert.equal(csv.defaultTimeCol, 0);
  assert.equal(csv.defaultKind, 'diff');
  assert.ok(Math.abs((csv.defaultFs ?? 0) - 1e6) < 1e-3);
  const ws = await openFile(file('0 1,5\n1 -2,25\n2 3,125\n3 0,5\n', 'x.txt'), 'b');
  assert.deepEqual(Array.from(ws.data[ws.defaultSigACol]), [1.5, -2.25, 3.125, 0.5]);
  const pasted = await openText('t,v\n0,1\n1,2\n2,3\n', 'Pasted', 'c');
  assert.deepEqual(Array.from(pasted.data[pasted.defaultSigACol]), [1, 2, 3]);
  assert.equal(pasted.name, 'Pasted');
  const pastedWs = await openText('t v\n0 1,5\n1 2,5\n2 3,5\n', 'Pasted', 'c2');
  assert.deepEqual(Array.from(pastedWs.data[pastedWs.defaultSigACol]), [1.5, 2.5, 3.5]);
  // Not taken for decimal commas: comma-separated with spaces, points as decimal marks.
  assert.equal(looksSpacedDecimalComma('1.5, 2.5\n3.5, 4.5\n'), false);
  assert.equal(looksSpacedDecimalComma('0, 1\n1, 2\n'), false);
  // One column: the reader's sample index is not kept as a column, fs stays for the visitor to type.
  const one = await openFile(file('1\n2\n3\n4\n', 'one.csv'), 'd');
  assert.equal(one.columns.length, 1);
  assert.equal(one.defaultTimeCol, null);
});

test('an unreadable line stops the read with its line, column and fixes; the fix reads it (E23, P23)', async () => {
  // A line with too few fields stops the read.
  const good = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => `${a + i},${(a + i) / 2}\n`).join('');
  const text = `t,v\n${good(0, 20)}20\n${good(21, 30)}`;
  let err: unknown = null;
  try {
    await openFile(file(text, 'bad.csv'), 'e');
  } catch (e) {
    err = e;
  }
  const p = readProblem(err, 'bad.csv');
  assert.ok(p.key === 'lineColumns' || p.key === 'lineNumber', p.key);
  assert.equal(p.line, 22);
  assert.ok(p.column && p.column >= 1);
  assert.ok(p.fixes.includes('skip-bad-lines'));
  const ok = await openFile(file(text, 'bad.csv'), 'e', undefined, fixFor('skip-bad-lines'));
  assert.equal(ok.rows, 29);
  assert.equal(ok.readNotes?.find((n) => n.key === 'skipped')?.params.line, 22);
  // A cell that is not a number in a line that has numbers is kept as a gap and named in a note (E23).
  const gap = await openFile(file('t,v\n0,1\n1,x\n2,3\n', 'gap.csv'), 'e2');
  assert.deepEqual(gap.readNotes?.find((n) => n.key === 'cells')?.params, { count: 1, row: 2, column: 'v' });
});

test('binary families: LTspice .raw with names (E20, E21), .npy, JSON; a digital-only file is refused', async () => {
  const n = 64;
  const t = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
  const v = Float64Array.from({ length: n }, (_, i) => Math.fround(Math.sin(i / 5)));
  const lt = await openFile(file(ltspiceRaw(t, v), 'sim.raw'), 'f');
  assert.deepEqual(lt.columns.map((c) => c.name), ['time', 'V(out)']);
  assert.deepEqual(Array.from(lt.data[lt.defaultSigACol]), Array.from(v));
  assert.equal(lt.defaultTimeCol, 0);

  const npyHead = "{'descr': '<f8', 'fortran_order': False, 'shape': (4,), }";
  let h = npyHead;
  while ((10 + h.length + 1) % 64) h += ' ';
  h += '\n';
  const npy = new Uint8Array(10 + h.length + 32);
  npy.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0, h.length & 255, h.length >> 8]);
  npy.set(new TextEncoder().encode(h), 10);
  npy.set(new Uint8Array(Float64Array.from([1, -1, 0.5, 2]).buffer), 10 + h.length);
  const np = await openFile(file(npy, 'x.npy'), 'g');
  assert.deepEqual(Array.from(np.data[np.defaultSigACol]), [1, -1, 0.5, 2]);

  const json = await openFile(file(JSON.stringify({ t: [0, 1e-3, 2e-3], v: [1, 2, 3] }), 'w.json'), 'h');
  assert.deepEqual(Array.from(json.data[json.defaultSigACol]), [1, 2, 3]);

  const vcd = '$timescale 1ns $end\n$scope module t $end\n$var wire 1 ! clk $end\n$upscope $end\n$enddefinitions $end\n#0\n0!\n#5\n1!\n#10\n0!\n';
  await assert.rejects(openFile(file(vcd, 'd.vcd'), 'i'), (e: unknown) => readProblem(e, 'd.vcd').key === 'digital');
});

test('pairs: a header and data file become one read; a lone data file is refused naming its header', async () => {
  const units = await pairFiles([file('x', 'a.siqd'), file('y', 'b.csv'), file('z', 'a.siqh')]);
  assert.equal(units.length, 2);
  assert.equal(units[0].file.name, 'a.siqh');
  assert.equal(units[0].companion?.name, 'a.siqd');
  assert.equal(units[1].file.name, 'b.csv');
  await assert.rejects(openUnit({ file: file('abc', 'WFM01.BIN') }, 'j'), (e: unknown) => {
    const p = readProblem(e, 'WFM01.BIN');
    return p.key === 'pair' && /BXM|FXM/i.test(p.params.need);
  });
});

test('resampling: anti-alias low-pass on a coarser grid, the byte budget instead of 2^20, one resample per dataset and rate (D14, E26)', () => {
  // A jittered record at 1 MHz median rate: a tone at 50 kHz and one at 330 kHz, resampled to 250 kHz. Without the
  // filter, 330 kHz folds to 80 kHz at full level; with it, it must be at least 60 dB down.
  const n = 1 << 16;
  const rate = 1e6;
  const t = new Float64Array(n);
  const y = new Float64Array(n);
  let s = 12345;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    t[i] = (i + (i > 0 && i < n - 1 ? 0.2 * (s / 2 ** 32 - 0.5) : 0)) / rate;
    y[i] = Math.sin(2 * Math.PI * 50e3 * t[i]) + Math.sin(2 * Math.PI * 330e3 * t[i]);
  }
  assert.equal(antiAliasFactor(250e3, 1 / rate), 4);
  const r = resampleSignal(t, y, 'cubic', 250e3);
  assert.equal(r.report.antiAlias?.factor, 4);
  // Single-bin DFT amplitude at f over the middle of the record (away from the edges).
  const amp = (f: number) => {
    let re = 0;
    let im = 0;
    const a = 512;
    const b = r.yUniform.length - 512;
    for (let j = a; j < b; j++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (j - a)) / (b - a));
      re += w * r.yUniform[j] * Math.cos(2 * Math.PI * f * r.tUniform[j]);
      im += w * r.yUniform[j] * Math.sin(2 * Math.PI * f * r.tUniform[j]);
    }
    return Math.hypot(re, im);
  };
  const tone = amp(50e3);
  const alias = amp(80e3);
  assert.ok(20 * Math.log10(alias / tone) < -60, `alias ${(20 * Math.log10(alias / tone)).toFixed(1)} dBc`);
  assert.ok(Math.abs(20 * Math.log10(tone / amp(50e3))) < 1e-9);
  // The cap: a smaller budget says how much the span wanted.
  const cut = resampleSignal(t, y, 'linear', rate, 1000);
  assert.equal(cut.report.resampledSamples, 1000);
  assert.ok((cut.report.wantedSamples ?? 0) > 60000);

  // The cache: the same dataset, column and rate give the same arrays; another rate makes new ones.
  const ds = {
    id: 'u', name: 'u', format: 'csv' as const, rows: n,
    columns: [
      { index: 0, name: 't', kind: 'float' as const, min: 0, max: t[n - 1], nonFiniteCount: 0, isMonotonic: true },
      { index: 1, name: 'v', kind: 'float' as const, min: -2, max: 2, nonFiniteCount: 0, isMonotonic: false },
    ],
    data: [t, y], defaultTimeCol: 0, defaultSigACol: 1, defaultSigBCol: null, defaultKind: 'single' as const,
    defaultFs: rate, defaultFullScale: 4, defaultBits: null, defaultBand: null,
  };
  const a = uniformDataset(ds, 0, [1], 'cubic', rate);
  const b = uniformDataset(ds, 0, [1], 'cubic', rate);
  assert.equal(a.dataset.data[1], b.dataset.data[1]);
  const c = uniformDataset(ds, 0, [1], 'cubic', rate / 2);
  assert.notEqual(c.dataset.data[1], a.dataset.data[1]);
  const sig: SignalDef = { kind: 'single', timeCol: 0, colA: 1, colB: null, gain: 1, offset: 0, unit: 'V' };
  const res = analyzeDataset(ds, sig, createDefaultSetup({ fs: rate, n: 4096, fullScale: 4, resampleMethod: 'cubic', resampleFs: 250e3 }));
  assert.equal(res.resample?.antiAlias?.factor, 4);
  assert.equal(res.timeGrid.kind, 'nonuniform');
  assert.ok(res.checks.some((ch) => ch.id === 'C15'));
});

test('X1c: a cap names its code and values, so the card words it in the page language', () => {
  const p = readProblem(new WaveformLimitError('rows', { limit: '1,000' }), 'big.csv');
  assert.equal(p.key, 'limit');
  assert.equal(p.params.why, 'rows');
  assert.equal(p.params.limit, '1,000');
  assert.equal(p.params.file, 'big.csv');
  assert.match(p.params.detail, /1,000 rows/);
});
