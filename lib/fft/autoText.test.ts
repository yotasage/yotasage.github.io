// X2d-1: the automatic choices' words as the page writes them (./autoText.ts), the owned choices the palette offers
// Back to Auto for, and the fields table matching autoChoices' own.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from './types';
import { autoAction, autoChoices, keepAction } from './autoChoices';
import { AUTO_FIELDS, autoParams, autoText, backChoices } from './autoText';
import { metaOf, type FftDoc } from './state/doc';
import { createFftState, reduceFft, type FftState } from './state/store';
import { en } from '../ui/i18n/fftAuto';

function file(rows: number, fs: number | null): ParsedDataset {
  return {
    id: 'f',
    name: 'f.csv',
    format: 'csv',
    rows,
    columns: [{ index: 0, name: 'a', unit: 'V', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }],
    data: [new Float64Array(rows)],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: fs,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
  };
}

const t = (key: string, params?: Record<string, string | number>) =>
  (en as Record<string, string>)[key].replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
const doc = (s: FftState): FftDoc => s.history.present;

describe('automatic choices in words (X2d-1)', () => {
  it('formats hertz with a prefix, β as the window name, dB at one decimal and counts grouped', () => {
    assert.deepEqual(autoParams({ hz: 1e6, from: 0, to: 24000, beta: 18.349, sidelobe: -131.04, rows: 1048576, segments: 31 }), {
      hz: '1 MHz', from: '0 Hz', to: '24 kHz', beta: '18.3', sidelobe: '-131.0', rows: '1 048 576', segments: '31',
    });
    assert.equal(autoText({ key: 'fft.auto.why.fsAssumed', params: { hz: 1e6 } }, t), 'The data gives no sample rate, so 1 MHz is assumed: frequencies are in units of it.');
    assert.equal(autoText({ key: 'fft.auto.v.welch', params: { segments: 31 } }, t), 'Welch, 31 segments');
  });

  it('lists the same fields as autoChoices and offers Back to Auto only for what the visitor owns', () => {
    let s = reduceFft(createFftState(), { type: 'openDataset', meta: metaOf(file(1 << 20, null), 'file') });
    const choices = autoChoices(doc(s), metaOf(file(1 << 20, null), 'file'), null);
    for (const c of choices) if (c.id !== 'signal') assert.deepEqual(c.fields, AUTO_FIELDS[c.id], c.id);
    assert.deepEqual(backChoices(doc(s)), []);
    const est = choices.find((c) => c.id === 'estimator')!;
    s = reduceFft(s, keepAction(est)!);
    assert.deepEqual(backChoices(doc(s)).map((c) => c.id), ['estimator']);
    s = reduceFft(s, autoAction(backChoices(doc(s))[0])!);
    assert.deepEqual(backChoices(doc(s)), []);
    s = reduceFft(s, { type: 'setup', patch: { window: 'hann' } });
    assert.deepEqual(backChoices(doc(s)).map((c) => c.id), ['window']);
  });
});
