// U1a (P27): the settings link of version 2 round trips everything but the samples within 4 KiB; version 1 links
// still decode; hostile links are refused or sanitised.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from '../types';
import { MAX_HASH_BYTES, encodeSettingsHash } from './settings';
import { metaOf, type FftDoc } from './doc';
import { decodeLink, docFromLink, encodeLink } from './link';
import { createFftState, reduceFft, type FftState } from './store';

function ds(id: string, name: string): ParsedDataset {
  return {
    id,
    name,
    format: 'csv',
    rows: 5000,
    columns: [{ index: 0, name: 'v', kind: 'float', min: 0, max: 1, nonFiniteCount: 0, isMonotonic: false }],
    data: [new Float64Array(5000)],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: 1e6,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
  };
}

function edited(name = 'capture.csv'): FftState {
  let s = createFftState();
  s = reduceFft(s, { type: 'openDataset', meta: metaOf(ds('a', name), 'file') });
  s = reduceFft(s, { type: 'setup', patch: { window: 'chebyshev', windowParams: { kaiserBeta: 9.5, chebyshevDb: 120, gaussianSigma: 0.41, tukeyAlpha: 0.33 }, n: 4000, fs: 1.234567e6 } });
  s = reduceFft(s, { type: 'signal', patch: { kind: 'diff', colB: 1, gain: 0.5, offset: -0.01, unit: 'A' } });
  s = reduceFft(s, { type: 'plot', patch: { tab: 'time', yUnit: 'nsd', xScale: 'log', showNoiseFloor: false } });
  s = reduceFft(s, { type: 'markers', markers: [{ id: 'm1', freqHz: 1234.5, label: 'H2' }] });
  s = reduceFft(s, { type: 'view', tab: 'time', limits: { x: [0.001, 0.002], y: null } });
  return s;
}

describe('settings link v2 (P27)', () => {
  it('round trips setup, signal, plot, data, view and markers', () => {
    const s = edited();
    const doc = s.history.present;
    const { hash, dropped } = encodeLink(doc, s.view);
    assert.deepEqual(dropped, []);
    const back = decodeLink(hash);
    assert.ok(back);
    assert.equal(back.version, 2);
    assert.deepEqual(back.problems, []);
    assert.equal(back.samples, false);
    assert.deepEqual(back.setup, doc.setup);
    assert.deepEqual(back.signal, doc.signal);
    assert.deepEqual(back.plot, doc.plot);
    assert.deepEqual(back.data, { name: 'capture.csv', rows: 5000 });
    assert.deepEqual(back.view, { tab: 'time', limits: { x: [0.001, 0.002], y: null } });
    assert.deepEqual(back.markers, doc.markers);
    const applied = reduceFft(createFftState(), { type: 'apply', doc: docFromLink(createFftState().history.present, back), label: { key: 'fft.undo.link' } });
    const d: FftDoc = applied.history.present;
    assert.deepEqual([d.setup, d.signal, d.plot, d.markers], [doc.setup, doc.signal, doc.plot, doc.markers]);
    assert.equal(applied.history.past.length, 1, 'one undo entry');
  });

  it('carries the Compare overlays and maps a link naming the old Compare workspace (U1c-3a, D22)', () => {
    let s = edited();
    s = reduceFft(s, { type: 'plot', patch: { compare: true } });
    const back = decodeLink(encodeLink(s.history.present).hash);
    assert.ok(back);
    assert.equal(back.plot.compare, true);
    assert.equal(back.openCompare, undefined);
    const enc = (o: unknown) => `#s=${Buffer.from(JSON.stringify(o)).toString('base64url')}`;
    const old = decodeLink(enc({ v: 2, setup: {}, workspace: 'compare' }));
    assert.ok(old, 'read without error');
    assert.deepEqual(old.problems, []);
    assert.equal(old.plot.compare, true);
    assert.equal(old.openCompare, true);
    const plain = decodeLink(enc({ v: 2, setup: {}, plot: { yUnit: 'dBV' } }));
    assert.ok(plain);
    assert.equal(plain.plot.compare, undefined, 'an older link leaves the toggle as it is');
  });

  it('maps a link naming the old Examples or Theory workspace to the Analyzer, Theory with its panel (U1c-3b, D22)', () => {
    const enc = (o: unknown) => `#s=${Buffer.from(JSON.stringify(o)).toString('base64url')}`;
    for (const ws of ['examples', 'theory']) {
      const old = decodeLink(enc({ v: 2, setup: { n: 4096 }, workspace: ws }));
      assert.ok(old, `${ws}: read without error`);
      assert.deepEqual(old.problems, [], ws);
      assert.equal(old.setup.n, 4096, `${ws}: the setup kept`);
      assert.equal(old.openTheory, ws === 'theory' ? true : undefined, ws);
      assert.equal(old.openCompare, undefined, ws);
      assert.equal(old.plot.compare, undefined, `${ws}: the overlays left as they are`);
    }
    const back = decodeLink(encodeLink(edited().history.present).hash);
    assert.ok(back);
    assert.equal(back.openTheory, undefined, 'a link written today opens no panel');
  });

  it('names a built-in signal by its id', () => {
    let s = createFftState();
    s = reduceFft(s, { type: 'openDataset', meta: metaOf({ ...ds('p', 'ADC'), format: 'preset' }, 'preset', 'two-tone') });
    assert.deepEqual(decodeLink(encodeLink(s.history.present).hash)?.data, { preset: 'two-tone' });
  });

  it('stays within 4 KiB for a full state, leaving out markers and then the name', () => {
    let s = edited('Ж'.repeat(400));
    const markers = Array.from({ length: 64 }, (_, i) => ({ id: `marker-${i}-${'x'.repeat(40)}`, freqHz: Math.PI * 1e6 * (i + 1), label: '€'.repeat(48) }));
    s = reduceFft(s, { type: 'markers', markers });
    const { hash, dropped } = encodeLink(s.history.present, s.view);
    assert.ok(hash.length <= MAX_HASH_BYTES, `${hash.length} B`);
    assert.ok(dropped.includes('markers'));
    const back = decodeLink(hash);
    assert.ok(back);
    assert.deepEqual(back.setup, s.history.present.setup);
    assert.ok((back.markers?.length ?? 0) <= 16);
    const plain = encodeLink(edited().history.present, edited().view);
    assert.ok(plain.hash.length < 1500, `an ordinary link is short: ${plain.hash.length} B`);
  });

  it('still decodes version 1 links', () => {
    const v1 = encodeSettingsHash({ v: 1, setup: { window: 'hann', n: 2048, fs: 5e5 }, yUnit: 'dBV', scale: 'noise', xScale: 'log', plotTheme: 'mpl-dark' });
    const back = decodeLink(v1);
    assert.ok(back);
    assert.equal(back.version, 1);
    assert.equal(back.setup.window, 'hann');
    assert.equal(back.setup.n, 2048);
    assert.deepEqual(back.plot, { yUnit: 'dBV', scale: 'noise', xScale: 'log', theme: 'mpl-dark' });
    assert.equal(back.signal, undefined);
  });

  it('refuses or sanitises hostile links', () => {
    const enc = (o: unknown) => '#s=' + Buffer.from(JSON.stringify(o)).toString('base64url');
    assert.equal(decodeLink('#s=' + 'A'.repeat(5000)), null);
    assert.equal(decodeLink('#s=%%%'), null);
    assert.equal(decodeLink(enc({ v: 3 })), null);
    assert.equal(decodeLink('#s=' + Buffer.from('{v:2').toString('base64url')), null);
    const back = decodeLink(
      enc({
        v: 2,
        setup: { window: '<img>', n: -5 },
        signal: { colA: 1e9, unit: 'evil' },
        plot: { theme: 'x', tab: 'spectrum' },
        data: { name: 'a\u0000b'.repeat(100), rows: 'x' },
        view: { tab: 'time', x: [2, 1] },
        markers: [{ id: 'm', freqHz: 'x' }],
        ...JSON.parse('{"__proto__":{"polluted":1}}'),
      })
    );
    assert.ok(back);
    assert.notEqual(back.setup.window, '<img>');
    assert.ok(back.setup.n >= 16);
    assert.equal(back.signal?.unit, 'V');
    assert.deepEqual(back.plot, { tab: 'spectrum' });
    assert.ok(back.data && 'name' in back.data && back.data.name.length <= 120 && !back.data.name.includes('\u0000'));
    assert.equal(back.view, undefined);
    assert.deepEqual(back.markers, []);
    for (const p of ['setup.window', 'setup.n', 'signal.colA', 'signal.unit', 'plot.theme', 'view', 'markers[0]']) assert.ok(back.problems.includes(p), p);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  });
});
