// BL766: why a send to the FFT tool could not be prepared, in the page's language. Each fault is made here from a small
// record whose fault is plain by hand; the English sentences (typed here as they were before the codes) are what other
// readers of lib/waveforms/handoff.ts still get, and the Norwegian ones are typed here too.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFftHandoff, handoffLayout, type HandoffColumn, type HandoffSource } from '../waveforms/handoff';
import { HANDOFF_WHY } from '../waveforms/handoffWhy';
import { en, nb } from '../ui/i18n/plotterSend';

const column = (n: number, x0: number, dx: number, label: string, value = (i: number) => i): HandoffColumn => ({
  xAt: (i: number) => x0 + i * dx, i0: 0, i1: n, uniform: true, start: x0, step: dx, gain: 1, offset: 0, label, values: Float64Array.from({ length: n }, (_, i) => value(i)),
}) as HandoffColumn;
const source = (first: HandoffColumn, others: HandoffColumn[] = []): HandoffSource => ({ ...first, xUnit: 's', sourceLabel: first.label ?? '', unit: 'V', others });
const say = (words: Record<string, string>, code: string, params: Record<string, string>) => words[`plotter.send.why.${code}`].replace(/\{(\w+)\}/g, (_, k: string) => params[k]);

const CASES: [HandoffSource, string, string][] = [
  [source(column(0, 0, 1, 'A')), 'The range holds no samples.', 'Området har ingen punkter.'],
  [source(column(5, 0, 1, 'A')), 'The range holds 5 samples; the FFT needs at least 8.', 'Området har 5 punkter; FFT-en trenger minst 8.'],
  [source(column(20, 0, 1, 'A'), Array.from({ length: 8 }, () => column(20, 0, 1, 'B'))), 'A send takes at most 8 traces.', 'En sending tar høyst 8 kurver.'],
  [source(column(20, 0, 1, 'A'), [column(1, 0, 1, 'B')]), 'B has fewer than 2 samples in the range.', 'B har færre enn 2 punkter i området.'],
  [source(column(20, 0, 1, 'A'), [column(20, 50, 1, 'B')]), 'The traces do not overlap in X.', 'Kurvene overlapper ikke i X.'],
  // A has 0 … 19, B 15 … 34: 15, 16, 17, 18 and 19 are shared.
  [source(column(20, 0, 1, 'A'), [column(20, 15, 1, 'B')]), 'The traces share 5 samples of X; the FFT needs at least 8.', 'Kurvene deler 5 punkter i X; FFT-en trenger minst 8.'],
  [source(column(20, 0, 0, 'A')), 'The range has no extent in X.', 'Området har ingen utstrekning i X.'],
  [source(column(20, 0, 1, 'A', () => NaN)), 'The range holds no finite samples.', 'Området har ingen endelige verdier.'],
  [source(column(20, 0, 1, 'A'), [column(20, 0, 1, 'V(out)', () => NaN)]), 'V(out) holds no finite samples in the range.', 'V(out) har ingen endelige verdier i området.'],
];

test('each fault keeps its English sentence and has a code that gives it in both languages', () => {
  for (const [src, english, norwegian] of CASES) {
    const r = buildFftHandoff(src);
    assert.equal(r.ok, false, english);
    assert.equal(r.error, english);
    assert.ok(r.why, `${english}: a code`);
    assert.equal(say(en, r.why.code, r.why.params), english);
    assert.equal(say(nb, r.why.code, r.why.params), norwegian);
  }
  // The layout's answer is still the sentence.
  assert.equal(handoffLayout(CASES[1][0]), CASES[1][1]);
});

test('the English words are the sentences, and the Norwegian ones carry the same values', () => {
  const codes = Object.keys(HANDOFF_WHY) as (keyof typeof HANDOFF_WHY)[];
  assert.equal(codes.length, 13);
  const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const c of codes) {
    const key = `plotter.send.why.${c}`;
    assert.equal((en as Record<string, string>)[key], HANDOFF_WHY[c]);
    const n = (nb as Record<string, string>)[key];
    assert.ok(n && n !== HANDOFF_WHY[c], key);
    assert.deepEqual(holes(n), holes(HANDOFF_WHY[c]), key);
  }
});
