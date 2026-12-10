// T2 (D70): the theory's words and the figures: every `{fig:<id>}` placeholder names a registered figure and EN and NB
// carry the same ones; every word a drawn figure uses (its keys, caption and text alternatives) is there in EN and NB
// with the same `{name}` placeholders, each a number the figure has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as th1 from '../../ui/i18n/inlTheory';
import * as th2 from '../../ui/i18n/inlTheory2';
import * as fw from '../../ui/i18n/inlTheoryFig';
import { FIG_BY_ID, figRefIds } from './figures';
import type { FigData } from './frame';
import { anatomyFig, linesFig, sumFig } from './linesFig';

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
  const en = fw.en as Record<string, string>;
  const nb = fw.nb as Record<string, string>;
  for (const k of Object.keys(en)) assert.deepEqual(names(nb[k]), names(en[k]), `${k}: the same placeholders`);
  const figs: FigData[] = [anatomyFig(), linesFig(), sumFig(0), sumFig(-1.6)];
  for (const f of figs) {
    const alts = f.panels.length > 1 ? f.panels.map((p) => `alt${p.id.toUpperCase()}`) : ['alt'];
    for (const key of [...f.keys, 'cap', ...alts]) {
      const k = `inl.th.fig.${f.id}.${key}`;
      assert.ok(en[k] && nb[k], `${k} in EN and NB`);
      for (const n of names(en[k])) assert.ok(n in f.values || f.panels.some((p) => p.items.some((it) => it.t === 'text' && it.key === key && it.vals?.[n])), `${k}: {${n}} is a number of ${f.id}`);
    }
  }
});
