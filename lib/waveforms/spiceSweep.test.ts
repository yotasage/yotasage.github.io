// N2a (docs/plotter/notes-N2a.md): stepped SPICE runs read as one family. LTspice `stepped` files (binary and ASCII,
// transient and complex AC) with and without their .log, ngspice files of appended plots (binary and ASCII), several
// files joined, the streaming reader equal to the whole-file one, the stored record checked, hostile inputs stopped.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Checker } from '../plotter/validate';
import { checkSweep } from '../plotter/validate';
import { parseSpiceRawBuffer } from './spiceRaw';
import { buildSweep, engText, findRunStarts, joinRuns, parseStepLog, spiceNumber, sweepTiles } from './spiceSweep';
import { byteSource, streamWaveform } from './stream';

interface Run {
  x: number[];
  cols: number[][];
}

const utf16 = (s: string): Uint8Array => {
  const b = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    b[2 * i] = s.charCodeAt(i) & 255;
    b[2 * i + 1] = s.charCodeAt(i) >> 8;
  }
  return b;
};
const latin = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const cat = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

function header(flags: string, names: string[], n: number, ending: string, plot = 'Transient Analysis'): string {
  const vars = names.map((v, i) => `\t${i}\t${v}\t${i === 0 ? (plot.startsWith('AC') ? 'frequency' : 'time') : 'voltage'}`).join('\n');
  return `Title: * test\nDate: today\nPlotname: ${plot}\nFlags: ${flags}\nNo. Variables: ${names.length}\nNo. Points: ${n}\nOffset:   0\nCommand: test\nVariables:\n${vars}\n${ending}\n`;
}

/** LTspice binary: UTF-16LE header, float64 X, float32 values; every run in one block. */
function ltBinary(names: string[], runs: Run[]): Uint8Array {
  const n = runs.reduce((a, r) => a + r.x.length, 0);
  const stride = 8 + (names.length - 1) * 4;
  const body = new DataView(new ArrayBuffer(n * stride));
  let pos = 0;
  for (const r of runs)
    r.x.forEach((xv, i) => {
      body.setFloat64(pos, xv, true);
      pos += 8;
      for (const c of r.cols) {
        body.setFloat32(pos, c[i], true);
        pos += 4;
      }
    });
  return cat([utf16(header('real forward stepped', names, n, 'Binary:')), new Uint8Array(body.buffer)]);
}

/** LTspice -ascii: single-byte header, `index\t\tx` then a tab-indented value per line. */
function ltAscii(names: string[], runs: Run[]): Uint8Array {
  const n = runs.reduce((a, r) => a + r.x.length, 0);
  let s = header('real forward stepped', names, n, 'Values:').replace(/\n/g, '\r\n');
  let k = 0;
  for (const r of runs) r.x.forEach((xv, i) => (s += `${k++}\t\t${xv.toExponential(15)}\r\n${r.cols.map((c) => `\t${c[i].toExponential(15)}\r\n`).join('')}`));
  return latin(s);
}

/** ngspice: one full header and body per run, appended (binary float64 or ASCII). */
function ngAppended(names: string[], runs: Run[], mode: 'binary' | 'ascii', plot = 'Transient Analysis'): Uint8Array {
  return cat(
    runs.map((r) => {
      if (mode === 'ascii') {
        let s = header('real', names, r.x.length, 'Values:', plot);
        r.x.forEach((xv, i) => (s += ` ${i}\t${xv.toExponential(12)}\n${r.cols.map((c) => `\t${c[i].toExponential(12)}\n`).join('')}\n`));
        return latin(s);
      }
      const body = new DataView(new ArrayBuffer(r.x.length * names.length * 8));
      let pos = 0;
      r.x.forEach((xv, i) => {
        body.setFloat64(pos, xv, true);
        pos += 8;
        for (const c of r.cols) {
          body.setFloat64(pos, c[i], true);
          pos += 8;
        }
      });
      return cat([latin(header('real', names, r.x.length, 'Binary:', plot)), new Uint8Array(body.buffer)]);
    })
  );
}

/** An RC low-pass step response per R (time restarts at 0 in each run); X steps differ per run. */
function rcRuns(rs: number[], c = 100e-9): Run[] {
  return rs.map((R, k) => {
    const x: number[] = [];
    const vin: number[] = [];
    const vout: number[] = [];
    let t = 0;
    for (let i = 0; i < 50 + 7 * k; i++) {
      x.push(t);
      vin.push(1);
      vout.push(1 - Math.exp(-t / (R * c)));
      t += 2e-5 * (1 + 0.3 * Math.sin(i + k));
    }
    return { x, cols: [vin, vout] };
  });
}

const logOf = (lines: string[]): Uint8Array => latin(`LTspice 26.1.1 for Windows\nCircuit: x.net\n\n${lines.map((l) => `${l}\nsolver = Normal\n.OP point found by inspection.\n`).join('\n')}Total elapsed time: 0.065 seconds.\n`);

test('N2a: SPICE numbers, labels and the .log reader', () => {
  assert.equal(spiceNumber('4.7k'), 4700);
  assert.equal(spiceNumber('2.2Meg'), 2.2e6);
  assert.equal(spiceNumber('1e-07'), 1e-7);
  assert.equal(spiceNumber('100nF'), 100e-9);
  assert.ok(Number.isNaN(spiceNumber('abc')));
  assert.equal(engText(4700), '4.7k');
  assert.equal(engText(1e-7), '100n');
  const log = parseStepLog(logOf(['.step r=1000 c=1e-07', '.step r=4700 c=2.2e-07']));
  assert.deepEqual(log, { params: ['r', 'c'], rows: [[1000, 1e-7], [4700, 2.2e-7]] });
  // UTF-16LE as older LTspice versions wrote it; a line with other names ends the list.
  assert.deepEqual(parseStepLog(utf16('﻿.step r=1k\n.step r=2k\n.step temp=27\n.step r=3k\n')).rows, [[1000], [2000]]);
  assert.deepEqual(parseStepLog(latin('no steps here')), { params: [], rows: [] });
});

test('N2a: runs start where X goes back against its direction', () => {
  assert.deepEqual(findRunStarts([0, 1, 2, 0, 1, 1, 2, 0.5, 3]), [0, 3, 7]);
  assert.deepEqual(findRunStarts([5, 4, 3, 5, 4, 3]), [0, 3]);
  assert.deepEqual(findRunStarts([1, 1, 1]), [0]);
  assert.deepEqual(findRunStarts([0, Number.NaN, 1, 0]), [0, 3]);
  const w: string[] = [];
  const s = buildSweep([0, 3], 5, { params: ['r'], rows: [[1], [2], [3]] }, w);
  assert.equal(s.from, 'index');
  assert.equal(w.length, 1);
  assert.ok(sweepTiles(s, 5) && !sweepTiles(s, 6));
});

test('N2a: an LTspice stepped file (binary and ASCII) opens as one family with the .log values', async () => {
  const rs = [1000, 2000, 4700, 10000];
  const runs = rcRuns(rs);
  const log = logOf(rs.map((r) => `.step r=${r}`));
  for (const [kind, bytes] of [['binary', ltBinary(['time', 'V(in)', 'V(out)'], runs)], ['ascii', ltAscii(['time', 'V(in)', 'V(out)'], runs)]] as const) {
    const ds = parseSpiceRawBuffer(bytes.slice().buffer, 'rc.raw', undefined, log);
    assert.ok(ds.sweep, kind);
    assert.equal(ds.sweep.from, 'log');
    assert.deepEqual(ds.sweep.params, ['r']);
    assert.deepEqual(ds.sweep.runs.map((r) => r.values[0]), rs);
    assert.deepEqual(ds.sweep.runs.map((r) => r.count), runs.map((r) => r.x.length));
    assert.deepEqual(ds.sweep.runs.map((r) => r.label), ['r=1k', 'r=2k', 'r=4.7k', 'r=10k']);
    const out = ds.channels.find((c) => c.name === 'V(out)');
    assert.ok(out);
    const last = ds.sweep.runs[3];
    assert.ok(Math.abs(out.values[last.start + 10] - runs[3].cols[1][10]) < 1e-6);
    // Without the .log: counted runs.
    const bare = parseSpiceRawBuffer(bytes.slice().buffer, 'rc.raw');
    assert.equal(bare.sweep?.from, 'index');
    assert.deepEqual(bare.sweep?.runs.map((r) => r.label), ['run 1', 'run 2', 'run 3', 'run 4']);
    // The streaming reader, with the .log as the companion either way round, equals the whole-file reader.
    for (const [main, comp] of [[{ name: 'rc.raw', b: bytes }, { name: 'rc.log', b: log }], [{ name: 'rc.log', b: log }, { name: 'rc.raw', b: bytes }]]) {
      const { ds: st } = await streamWaveform(byteSource(main.b), main.name, { precision: 'f64', companion: { name: comp.name, source: byteSource(comp.b) } });
      assert.deepEqual(st.sweep, ds.sweep, `${kind} stream ${main.name}`);
      assert.deepEqual(Array.from(st.x), Array.from(ds.x));
    }
  }
});

test('N2a: a stepped AC file unwraps its phase per run', () => {
  const rs = [1000, 2000];
  const f = Array.from({ length: 30 }, (_, i) => 10 * 10 ** (i / 5));
  const n = f.length * rs.length;
  const body = new DataView(new ArrayBuffer(n * 2 * 16));
  let pos = 0;
  for (const R of rs)
    for (const fv of f) {
      // H = 1 / (1 + jωRC)^3: the phase passes −180°, so an unwrap that ran across runs would start run 2 off by 360°.
      const w = 2 * Math.PI * fv * R * 100e-9;
      const mag = 1 / (1 + w * w) ** 1.5;
      const ph = -3 * Math.atan(w);
      for (const [re, im] of [[fv, 0], [mag * Math.cos(ph), mag * Math.sin(ph)]]) {
        body.setFloat64(pos, re, true);
        body.setFloat64(pos + 8, im, true);
        pos += 16;
      }
    }
  const bytes = cat([utf16(header('complex forward log stepped', ['frequency', 'V(out)'], n, 'Binary:', 'AC Analysis')), new Uint8Array(body.buffer)]);
  const ds = parseSpiceRawBuffer(bytes.slice().buffer, 'ac.raw', undefined, logOf(rs.map((r) => `.step r=${r}`)));
  assert.deepEqual(ds.sweep?.runs.map((r) => r.start), [0, 30]);
  const deg = ds.channels.find((c) => c.unit === 'deg');
  assert.ok(deg);
  assert.ok(Math.abs(deg.values[30] - (-3 * Math.atan(2 * Math.PI * 10 * 2000 * 100e-9) * 180) / Math.PI) < 1e-9, 'run 2 starts unwrapped afresh');
  assert.ok(deg.values[29] < -200, 'run 1 is unwrapped past −180°');
});

test('N2a: ngspice appended plots (binary and ASCII) are one run each', async () => {
  const runs = rcRuns([500, 1000, 2000]);
  for (const mode of ['binary', 'ascii'] as const) {
    const bytes = ngAppended(['time', 'v(in)', 'v(out)'], runs, mode);
    const ds = parseSpiceRawBuffer(bytes.slice().buffer, 'loop.raw');
    assert.equal(ds.x.length, runs.reduce((a, r) => a + r.x.length, 0), mode);
    assert.deepEqual(ds.sweep?.runs.map((r) => r.count), runs.map((r) => r.x.length));
    assert.equal(ds.sweep?.from, 'index', 'the plot names are all alike');
    const out = ds.channels.find((c) => c.name === 'v(out)') as { values: Float64Array };
    const r2 = ds.sweep?.runs[2] as { start: number };
    assert.ok(Math.abs(out.values[r2.start + 5] - runs[2].cols[1][5]) < 1e-9);
    const { ds: st } = await streamWaveform(byteSource(bytes), 'loop.raw', { precision: 'f64' });
    assert.deepEqual(st.sweep, ds.sweep, `${mode} stream`);
  }
  // A later plot with other variables ends the family with a warning.
  const mixed = cat([ngAppended(['time', 'v(in)', 'v(out)'], runs.slice(0, 2), 'binary'), ngAppended(['time', 'v(x)'], [{ x: [0, 1], cols: [[0, 1]] }], 'binary')]);
  const dm = parseSpiceRawBuffer(mixed.slice().buffer, 'm.raw');
  assert.equal(dm.sweep?.runs.length, 2);
  assert.ok(dm.warnings.some((w) => /other variables/.test(w)));
});

test('N2a: several files of one circuit join as a family', () => {
  const runs = rcRuns([1000, 2000, 4700]);
  const list = runs.map((r, k) => {
    const d = parseSpiceRawBuffer(ngAppended(['time', 'v(in)', 'v(out)'], [r], 'binary').slice().buffer, `rc_${k}.raw`);
    return d;
  });
  const { ds } = joinRuns(list, 'rc');
  assert.ok(ds?.sweep);
  assert.deepEqual(ds.sweep.runs.map((r) => r.label), ['rc_0', 'rc_1', 'rc_2']);
  assert.ok(sweepTiles(ds.sweep, ds.x.length));
  assert.equal(joinRuns([list[0], { ...list[1], channels: list[1].channels.slice(0, 1) }]).ds, null);
});

test('N2a: the stored sweep record is checked', () => {
  const good = { params: ['r'], runs: [{ start: 0, count: 3, label: 'r=1k', values: [1000] }, { start: 3, count: 2, label: 'r=2k', values: [null] }], from: 'log' };
  const c = new Checker();
  const s = checkSweep(c, 'sweep', JSON.parse(JSON.stringify(good)), 5);
  assert.ok(s && Number.isNaN(s.runs[1].values[0]));
  for (const bad of [{ ...good, runs: [{ start: 1, count: 4, label: '', values: [1] }] }, { ...good, runs: [] }, { ...good, runs: [{ start: 0, count: 5, label: '', values: [] }] }, 'x']) {
    assert.equal(checkSweep(new Checker(), 'sweep', bad, 5), undefined);
  }
  assert.equal(checkSweep(new Checker(), 'sweep', undefined, 5), undefined);
});

test('N2a: hostile stepped inputs stop cleanly', async () => {
  const runs = rcRuns([1000, 2000]);
  const good = ltBinary(['time', 'V(in)', 'V(out)'], runs);
  // A .log with more steps than runs, a 10 MB .log of junk, a log of hostile names.
  const many = parseSpiceRawBuffer(good.slice().buffer, 'a.raw', undefined, logOf(Array.from({ length: 5000 }, (_, i) => `.step r=${i}`)));
  assert.equal(many.sweep?.from, 'index');
  assert.ok(many.warnings.some((w) => /\.log lists 5000/.test(w)));
  const junk = new Uint8Array(10 * 1024 * 1024).fill(0x2e);
  assert.equal(parseSpiceRawBuffer(good.slice().buffer, 'a.raw', undefined, junk).sweep?.from, 'index');
  assert.deepEqual(parseStepLog(latin(`.step ${'x'.repeat(5000)}=1 __proto__=2\n`)).params.map((p) => p.length), [64, 9]);
  // Appended plots: a damaged second header, garbage after the data, a truncated last plot, a header claiming 1e12 points.
  const ng = ngAppended(['time', 'v(in)', 'v(out)'], runs, 'binary');
  const damaged = cat([ngAppended(['time', 'v(in)', 'v(out)'], runs.slice(0, 1), 'binary'), latin('Title: x\nNo. Points: 5\nBinary:\n'), new Uint8Array(64)]);
  const d1 = parseSpiceRawBuffer(damaged.slice().buffer, 'd.raw');
  assert.equal(d1.sweep, undefined, 'one plot left: no family');
  assert.ok(d1.warnings.some((w) => /damaged header/.test(w)), d1.warnings.join("|"));
  assert.equal(parseSpiceRawBuffer(cat([ng, latin('garbage')]).slice().buffer, 'g.raw').sweep?.runs.length, 2);
  const cut = parseSpiceRawBuffer(ng.slice(0, ng.length - 100).buffer, 'c.raw');
  assert.equal(cut.sweep?.runs.length, 2);
  assert.ok(cut.warnings.some((w) => /Truncated/.test(w)), "cut " + cut.warnings.join("|"));
  const claim = latin(header('real forward stepped', ['time', 'v'], 1e12, 'Binary:'));
  const hc = parseSpiceRawBuffer(cat([claim, new Uint8Array(32)]).slice().buffer, 'h.raw');
  assert.ok(hc.x.length === 2 && hc.warnings.some((w) => /Truncated/.test(w)), 'read as far as the bytes go');
  assert.throws(() => parseSpiceRawBuffer(cat([claim, new Uint8Array(8)]).slice().buffer, 'h.raw'), /fewer than 2/);
  // A stepped file whose X jumps back at every point stops at the run cap with every run kept in order.
  const saw = { x: Array.from({ length: 2000 }, (_, i) => (i % 2 === 0 ? 1 : 0)), cols: [Array.from({ length: 2000 }, () => 0), Array.from({ length: 2000 }, () => 0)] };
  const ds = parseSpiceRawBuffer(ltBinary(['time', 'a', 'b'], [saw]).slice().buffer, 's.raw');
  assert.ok(ds.sweep && sweepTiles(ds.sweep, ds.x.length));
  // Random bytes after a valid first plot never throw anything but an Error.
  let seed = 9;
  for (let k = 0; k < 200; k++) {
    const tail = new Uint8Array(1 + (k % 97));
    for (let i = 0; i < tail.length; i++) tail[i] = (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
    const lead = k % 2 === 0 ? latin('Title: ') : new Uint8Array(0);
    try {
      parseSpiceRawBuffer(cat([ng, lead, tail]).slice().buffer, 'f.raw');
    } catch (e) {
      assert.ok(e instanceof Error);
    }
  }
});
