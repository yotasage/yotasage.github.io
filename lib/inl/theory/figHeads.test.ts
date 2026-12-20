// T4 (phase 9, D72): the placeholders' table (figHeads.ts) against the figures' own data and words, so a placeholder
// shows the same caption, titles and slider words as its figure and takes its exact size. `FIG_HEADS_PRINT=1` prints
// the table to paste into figHeads.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fw from '../../ui/i18n/inlTheoryFig';
import * as fw2 from '../../ui/i18n/inlTheoryFig2';
import * as fw3 from '../../ui/i18n/inlTheoryFig3';
import { RAMP_DEFAULT, RAMP_SAMPLES, rampFig, sineFig, steppedFig } from './adcFig';
import { carryFig, weightsFig } from './bitsFig';
import { driftFig } from './driftFig';
import { FIG_HEADS, type FigHead } from './figHeads';
import { THEORY_FIGS } from './figures';
import { fillWords, val, type FigData, type FigValue } from './frame';
import { bit0Fig, lsbDefFig } from './fullscaleFig';
import { anatomyFig, dacAdcFig, linesFig, nonMonoFig, offsetGainFig, SUM_SLIDER, sumFig } from './linesFig';
import { allanFig, resolutionFig } from './noiseFig';
import { blocksFig, normaliseFig, runTermFig, topBitFig, visitsFig } from './poolFig';

const EN = { ...fw.en, ...fw2.en, ...fw3.en } as Record<string, string>;
const NB = { ...fw.nb, ...fw2.nb, ...fw3.nb } as Record<string, string>;

/** Every figure with words: its data as first drawn, and for a slider the extra numbers of its words and its range. */
const FIGS: Record<string, () => { fig: FigData; vals?: Record<string, FigValue>; slider?: FigHead['slider'] }> = {
  dacAdc: () => ({ fig: dacAdcFig() }),
  anatomy: () => ({ fig: anatomyFig() }),
  lines: () => ({ fig: linesFig() }),
  sum: () => ({ fig: sumFig(SUM_SLIDER.value), slider: { min: SUM_SLIDER.min, max: SUM_SLIDER.max, step: SUM_SLIDER.step, value: SUM_SLIDER.value, out: [['readout'], ['mono', 'good']] } }),
  offsetGain: () => ({ fig: offsetGainFig() }),
  nonMono: () => ({ fig: nonMonoFig() }),
  visits: () => ({ fig: visitsFig() }),
  blocks: () => ({ fig: blocksFig() }),
  runTerm: () => ({ fig: runTermFig() }),
  normalise: () => ({ fig: normaliseFig() }),
  drift: () => ({ fig: driftFig() }),
  topBit: () => ({ fig: topBitFig() }),
  weights: () => ({ fig: weightsFig() }),
  carry: () => ({ fig: carryFig() }),
  allan: () => ({ fig: allanFig() }),
  resolution: () => ({ fig: resolutionFig() }),
  ramp: () => ({ fig: rampFig(RAMP_DEFAULT), vals: { n: val(RAMP_SAMPLES[RAMP_DEFAULT], 0) }, slider: { min: 0, max: RAMP_SAMPLES.length - 1, step: 1, value: RAMP_DEFAULT, out: [['readout']] } }),
  sine: () => ({ fig: sineFig() }),
  stepped: () => ({ fig: steppedFig() }),
  bit0: () => ({ fig: bit0Fig() }),
  lsbDef: () => ({ fig: lsbDefFig() }),
};

/** The words a placeholder shows. */
const headKeys = (fig: FigData, slider?: FigHead['slider']): string[] => [
  'cap', ...fig.panels.flatMap((p) => (p.key ? [p.key] : [])), ...(slider ? ['slider', 'value', ...slider.out.map((o) => o[0])] : []),
];

function headOf(id: string): FigHead {
  const { fig, vals, slider } = FIGS[id]();
  const values: Record<string, FigValue> = {};
  for (const key of headKeys(fig, slider)) {
    for (const words of [EN, NB]) {
      for (const m of (words[`inl.th.fig.${id}.${key}`] ?? '').matchAll(/\{(\w+)\}/g)) {
        const x = vals?.[m[1]] ?? fig.values[m[1]];
        if (x) values[m[1]] = { ...x, v: Number(x.v.toFixed(x.d)) };
      }
    }
  }
  const head: FigHead = { values };
  if (fig.panels.some((p) => p.key)) head.titles = fig.panels.map((p) => p.key ?? '');
  if (slider) head.slider = slider;
  return head;
}

const withWords = THEORY_FIGS.filter((f) => EN[`inl.th.fig.${f.id}.cap`]).map((f) => f.id);

test('every figure with words has a placeholder head written from its own data', () => {
  const want = Object.fromEntries(withWords.map((id) => [id, headOf(id)]));
  if (process.env.FIG_HEADS_PRINT) console.log(JSON.stringify(want));
  for (const id of withWords) assert.ok(FIGS[id], `${id}: add it to FIGS here`);
  assert.deepEqual(Object.keys(FIG_HEADS).sort(), [...withWords].sort(), 'the table names the figures with words');
  for (const id of withWords) assert.deepEqual(FIG_HEADS[id], want[id], `${id}: the head differs from the figure's data; FIG_HEADS_PRINT=1 prints the table`);
});

test('a placeholder shows the same words as its figure, in EN and NB', () => {
  for (const id of withWords) {
    const { fig, vals, slider } = FIGS[id]();
    const ghost = { ...fig, values: { ...FIG_HEADS[id].values } } as FigData;
    for (const key of headKeys(fig, slider)) {
      for (const [loc, words] of [['en', EN], ['nb', NB]] as const) {
        const w = words[`inl.th.fig.${id}.${key}`];
        assert.ok(w, `${id}.${key} in ${loc}`);
        assert.equal(fillWords(w, ghost, loc), fillWords(w, fig, loc, vals), `${id}.${key} ${loc}`);
      }
    }
  }
});
