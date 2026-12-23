// U4b-1 (P6, P17): the results rail's words. Every metric the analysis writes has its convention in words (no code
// reaches the page), and the conditions say the estimator, the window, the band, the harmonics and the conventions.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './metrics/analyze';
import type { AnalysisResult, Conventions, Setup } from './types';
import { conditionsLines, conventionWords, metricDescription, metricText, overlapWords, type Words } from './resultsWords';
import { windowLabel, windowShortName } from './format';
import { WINDOW_CATALOGUE } from '../dsp/windows';
import { en } from '../ui/i18n/fftResults';
import { nb } from '../ui/i18n/fftResultsNb';
import { en as plotEn } from '../ui/i18n/fftPlot';
import { nb as plotNb } from '../ui/i18n/fftPlotNb';
import { en as theoryEn } from '../ui/i18n/fftTheoryMetrics';
import { nb as theoryNb } from '../ui/i18n/fftTheoryMetricsNb';

const FS = 1e6;
const words = (dict: Record<string, string>): Words => (key, params) => {
  const w = dict[key];
  assert.ok(w !== undefined, `no words for ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
};
const tEn = words({ ...en, ...plotEn });
const tNb = words({ ...nb, ...plotNb });

/** The page's developer codes as the numbers area finds them (scripts/harness/fft/ui-numbers.mjs DEV_CODES). */
const DEV = /\b[a-z][a-z0-9]*(?:-[a-z0-9]+)*:[^\s/]|\.\.H\d|\bH2\.\.Hn\b|\b(?:excl|incl)-|\bfs-corr\b|\bnon-harm\b|\bfolded-bins\b|log-of-mean-power|all-noise-as-jitter|-SNDR\b/;

function analyse(setup: Partial<Setup>, conv: Partial<Conventions> = {}, tones: number[] = [1]): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5);
  for (let i = 0; i < n; i++) {
    let v = 0;
    tones.forEach((a, k) => (v += 0.4 * a * Math.sin((2 * Math.PI * (127 + 40 * k) * i) / n + 0.2 * k)));
    v += 0.004 * Math.sin((2 * Math.PI * 381 * i) / n) + 1e-4 * rnd();
    x[i] = v;
  }
  const base = createDefaultSetup({ fs: FS, n, fullScale: 1, ...setup });
  return runAnalysis({
    datasetName: 'tone.csv',
    signalLabel: 'tone',
    unit: 'V',
    time: null,
    samples: x,
    cmMonitor: null,
    setup: { ...base, conventions: { ...base.conventions, ...conv } },
  });
}

const CASES: [string, AnalysisResult][] = [
  ['default', analyse({})],
  ['Welch, linear detrend', analyse({ estimator: 'welch', welchSegments: 4, welchOverlap: 0.5, welchDetrend: 'linear' })],
  ['CZT', analyse({ estimator: 'czt', cztF1: 20e3, cztF2: 40e3, cztPoints: 256 })],
  ['harmonics as noise, THD positive, no full scale', analyse({ fullScale: null }, { snrExcludesHarmonics: false, thdNegativeDb: false, harmonicsCount: 6 })],
  ['band, ENOB not referred', analyse({ band: [10e3, 200e3] }, { enobFsCorrection: false, noiseBinCompensation: false })],
  ['two tones, power', analyse({ twoToneMode: true, powerWatts: 1e-3 }, {}, [1, 1])],
  ['interleaved', analyse({ interleaveChannels: 4 })],
];

describe('conventionWords (P6)', () => {
  it('words every metric of every case in EN and NB, with no code left', () => {
    const codes = new Set<string>();
    for (const [name, r] of CASES) {
      for (const m of r.metrics) {
        codes.add(m.convention);
        for (const [lang, t] of [['EN', tEn], ['NB', tNb]] as const) {
          const w = conventionWords(m, t);
          assert.ok(w.length > 0, `${name}: ${m.id} "${m.convention}" has no ${lang} words`);
          assert.ok(!DEV.test(w), `${name}: ${m.id} ${lang} "${w}" holds a code`);
          assert.ok(!/\{\w+\}/.test(w), `${name}: ${m.id} ${lang} "${w}" has an unfilled place`);
        }
      }
    }
    assert.ok(codes.size >= 15, `only ${codes.size} codes seen: ${[...codes].join(', ')}`);
    const all = [...codes].join(' ');
    for (const want of [/snr:excl-H2\.\.H10/, /snr:incl-harm/, /thd:H2\.\.H6:pos/, /enob:no-fs-corr/, /ref:weaker-tone/, /R=\d+Ω/, /:k=\d/, /(?:^| )P=/, /(?:^| )BW=/, /worst:/])
      assert.match(all, want);
    for (const c of codes) assert.ok(c === '' || DEV.test(c) || /^[A-Z]+=/.test(c), `the pattern does not know the code "${c}"`);
  });

  it('says the codes the page used to show in words', () => {
    assert.equal(conventionWords({ id: 'M-SNR', convention: 'snr:excl-H2..H10' }, tEn), 'Leaves out the harmonics H2–H10 (IEEE 1241)');
    assert.equal(conventionWords({ id: 'M-THDN', convention: 'thdn:-SNDR' }, tEn), 'The same power as SINAD, as its negative');
    assert.equal(conventionWords({ id: 'M-ENOB', convention: 'enob:fs-corr' }, tEn), 'From SINAD, referred to full scale');
    assert.equal(conventionWords({ id: 'M-THD', convention: 'thd:H2..H6:pos' }, tNb), 'Summerer H2–H6, som positiv dB');
    assert.equal(conventionWords({ id: 'M-STAT', convention: 'N=65536' }, tEn), 'Over the record’s 65 536 samples');
    assert.equal(conventionWords({ id: 'M-X', convention: 'new:code' }, tEn), '');
  });
});

describe('conditionsLines (P17)', () => {
  it('names the estimator, window, band, harmonics and conventions in words', () => {
    const [d, w, c, h, b] = CASES.map(([, r]) => conditionsLines(r, tEn));
    assert.equal(d[0], 'Data: tone.csv');
    assert.equal(d[1], 'Single DFT, N = 4096, fs = 1 MHz');
    // U4b-2 (D36, P59): the window and who chose it; its ENBW is the dock's Window figures' alone.
    assert.match(d[2], /^Window: [^,]+(, chosen by Auto)?$/);
    assert.equal(d[3], 'Band: the whole spectrum, up to 500 kHz');
    assert.deepEqual(d.slice(4), ['SNR leaves out H2–H10', 'THD sums H2–H10, as negative dBc', 'ENOB referred to full scale',
      'Noise under DC, the tone and the harmonics filled in from the rest; SINAD and THD+N take the harmonics’ bins as measured', 'Power into 50 Ω']);
    assert.match(w[1], /^Welch: \d+ segments of \d+ with 50 % overlap \(N = 4096, fs = 1 MHz\)$/);
    assert.equal(w[2], 'Each segment’s straight-line trend taken out');
    assert.equal(c[2], 'Zoom (CZT) from 20 kHz to 40 kHz in 256 points, for the plot only');
    assert.ok(h.includes('SNR counts H2–H6 as noise') && h.includes('THD sums H2–H6, as positive dB') && h.includes('ENOB from SINAD (no full scale set)'), h.join(' | '));
    assert.ok(b.some((l) => /^Band: 9\.\d+ kHz to 20\d\.?\d* kHz$|^Band: 1\d\.?\d* kHz to 2\d\d\.?\d* kHz$/.test(l)), b.join(' | '));
    assert.ok(b.includes('ENOB from SINAD, not referred to full scale') && b.includes('Noise under DC, the tone and the harmonics left out, not filled in'), b.join(' | '));
    for (const [name, r] of CASES) {
      for (const t of [tEn, tNb]) for (const l of conditionsLines(r, t)) assert.ok(!DEV.test(l) && !/\{\w+\}/.test(l) && !/ENBW/.test(l), `${name}: "${l}"`);
    }
  });
});

describe('metricText, overlapWords and the window names (U6a-1, P41)', () => {
  const bothEn = words({ ...en, ...plotEn });
  const bothNb = words({ ...nb, ...plotNb });
  it("says every metric in English exactly as the engine's text (the exports keep it) and in Norwegian with every place filled", () => {
    let worded = 0;
    for (const [name, r] of CASES) {
      for (const m of r.metrics) {
        const x = metricText(m, tEn);
        assert.deepEqual(x, { label: m.label, formatted: m.formatted, unit: m.unit, sub: m.secondary }, `${name}: ${m.id} reads otherwise in English`);
        const y = metricText(m, tNb);
        for (const v of Object.values(y)) assert.ok(v === undefined || !/\{\w+\}/.test(v), `${name}: ${m.id} NB "${v}" has an unfilled place`);
        if (m.words?.label) {
          worded++;
          assert.notEqual(y.label, x.label, `${name}: ${m.id} has the same label in Norwegian`);
        }
      }
    }
    assert.ok(worded >= 30, `only ${worded} worded labels`);
  });

  it('words a harmonic\'s overlap and keeps the names that read the same', () => {
    assert.equal(overlapWords('the fundamental', tNb), 'grunntonen');
    assert.equal(overlapWords('at Nyquist', tNb), 'ved Nyquist');
    assert.equal(overlapWords('at DC', tEn), 'at DC');
    assert.equal(overlapWords('H3', tNb), 'H3');
  });

  it("names every window of the catalogue in English as the catalogue does and in Norwegian", () => {
    for (const w of WINDOW_CATALOGUE) {
      assert.equal(windowLabel(w.id, bothEn), w.label);
      assert.ok(windowLabel(w.id, bothNb).length > 0);
      assert.equal(windowShortName(w.id, null, bothEn), windowShortName(w.id, null));
    }
    assert.equal(windowShortName('rectangular', null, bothNb), 'Rektangulært');
    assert.equal(windowShortName('flattop', null, bothNb), 'Flattopp');
    assert.equal(windowShortName('kaiser', 14, bothNb), 'Kaiser β 14');
  });
});

describe("the Theory's metric descriptions (U6a-2, P41)", () => {
  // As t(): the key itself when the words have none.
  const say = (dict: Record<string, string>): Words => (key) => dict[key] ?? key;
  it("says every metric's description in English exactly as the engine and in Norwegian otherwise, every key used", () => {
    const seen = new Set<string>();
    for (const [name, r] of CASES) {
      for (const m of r.metrics) {
        const key = `fft.theory.d.${m.id}`;
        assert.ok(key in theoryEn, `${name}: ${m.id} has no description in the words`);
        seen.add(key);
        assert.equal(metricDescription(m, say(theoryEn)), m.description, `${name}: ${m.id} reads otherwise in English`);
        const nbText = metricDescription(m, say(theoryNb));
        assert.notEqual(nbText, m.description, `${name}: ${m.id} has the English description in Norwegian`);
        assert.ok(!/\{\w+\}/.test(nbText), `${name}: ${m.id} NB has an unfilled place`);
        assert.equal(metricDescription(m, say({})), m.description, `${name}: ${m.id} without words`);
      }
    }
    assert.deepEqual([...Object.keys(theoryEn)].filter((k) => !seen.has(k)), [], 'descriptions of no metric');
  });
});
