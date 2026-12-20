// T2 (D70): the theory's words and the figures: every `{fig:<id>}` placeholder names a registered figure and EN and NB
// carry the same ones; every word a drawn figure uses (its keys, caption and text alternatives) is there in EN and NB
// with the same `{name}` placeholders, each a number the figure has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as th1 from '../../ui/i18n/inlTheory';
import * as th2 from '../../ui/i18n/inlTheory2';
import * as fw from '../../ui/i18n/inlTheoryFig';
import * as fw2 from '../../ui/i18n/inlTheoryFig2';
import * as fw3 from '../../ui/i18n/inlTheoryFig3';
import { FIG_BY_ID, figRefIds } from './figures';
import type { FigData } from './frame';
import { RAMP_SAMPLES, rampFig, sineFig, steppedFig } from './adcFig';
import { carryFig, weightsFig } from './bitsFig';
import { driftFig } from './driftFig';
import { anatomyFig, linesFig, nonMonoFig, offsetGainFig, sumFig } from './linesFig';
import { allanFig } from './noiseFig';
import { runTermFig, topBitFig, visitsFig } from './poolFig';

const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('{fig:<id>} placeholders name registered figures, the same in EN and NB', () => {
  for (const mod of [th1, th2]) {
    const en = mod.en as Record<string, string>;
    const nb = mod.nb as Record<string, string>;
    for (const k of Object.keys(en)) {
      const ids = figRefIds(en[k]);
      for (const id of ids) assert.ok(FIG_BY_ID.has(id), `${k} refers to an unknown figure ${id}`);
      assert.deepEqual(figRefIds(nb[k]).sort(), [...ids].sort(), `${k}: EN and NB refer to the same figures`);
    }
  }
});

test('the drawn figures have every word in EN and NB, with the same numbers', () => {
  // T4: part 2 of the words (inlTheoryFig2.ts) too.
  // K20b: part 3 (inlTheoryFig3.ts, the drift model's figure).
  const en = { ...fw.en, ...fw2.en, ...fw3.en } as Record<string, string>;
  const nb = { ...fw.nb, ...fw2.nb, ...fw3.nb } as Record<string, string>;
  for (const k of Object.keys(en)) assert.deepEqual(names(nb[k]), names(en[k]), `${k}: the same placeholders`);
  const figs: FigData[] = [anatomyFig(), linesFig(), sumFig(0), sumFig(-1.6), offsetGainFig(), visitsFig(), carryFig(), allanFig(), rampFig(0), rampFig(RAMP_SAMPLES.length - 1),
    nonMonoFig(), runTermFig(), topBitFig(), weightsFig(), sineFig(), steppedFig(), driftFig()];
  for (const f of figs) {
    const alts = f.panels.length > 1 ? f.panels.map((p) => `alt${p.id.toUpperCase()}`) : ['alt'];
    // T3: `ramp`'s slider words (value, busy) are filled with the position's own numbers too; T6: and the wait's share
    // counted and time left (busyLeft), which the page fills.
    const counting = new Set(['pct', 'left']);
    for (const key of [...f.keys, 'cap', ...alts, ...(f.id === 'ramp' ? ['value', 'busy', 'busyLeft'] : [])]) {
      const k = `inl.th.fig.${f.id}.${key}`;
      assert.ok(en[k] && nb[k], `${k} in EN and NB`);
      for (const n of names(en[k])) {
        assert.ok(n in f.values || (f.id === 'ramp' && counting.has(n)) || f.panels.some((p) => p.items.some((it) => it.t === 'text' && it.key === key && it.vals?.[n])), `${k}: {${n}} is a number of ${f.id}`);
      }
    }
  }
});
