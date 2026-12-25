// K28 (BL822): the report's paragraphs on the bars and the method follow the tests it holds, in both languages.
import assert from 'node:assert/strict';
import test from 'node:test';
import { reportWords } from '../../../components/Inl/reportWords';
import { en } from '../../ui/i18n/inlReport';
import { nb } from '../../ui/i18n/inlReportNb';
import { analyseStepped } from '../adc/stepped';
import { DEFAULT_ADC_SETTINGS, type AdcResult } from '../adc/types';
import { analyseHistogram } from '../adc/histogram';
import { caseAdc } from './k23Cases';
import { reportPages, wrap, type ReportInput } from './report';
import { LIGHT_THEME } from '../chart/theme';

const tr = (words: Record<string, string>) => ((k: string, v?: Record<string, unknown>) => (words[k] ?? k).replace(/\{(\w+)\}/g, (m, n: string) => (v && n in v ? String(v[n]) : m))) as never;
const DAC = { interval: 'Bars of the DAC.', method: 'Method of the DAC.' };
const of = (result: AdcResult | null, line: 'terminal' | 'best-fit' = 'terminal', k = 1.96) => ({ result, line, k });

const stepped = (over: object = {}): AdcResult => {
  const x: number[] = [];
  const c: number[] = [];
  for (let i = 0; i < 160; i++) for (let j = 0; j < 8; j++) {
    x.push(i / 10);
    c.push(Math.min(15, Math.max(0, Math.round(i / 10 + (j - 3.5) / 12))));
  }
  return analyseStepped(Float64Array.from(x), (i) => c[i], null, { ...DEFAULT_ADC_SETTINGS, ...over });
};
const ramp = () => analyseHistogram(Float64Array.from({ length: 20_000 }, (_, i) => Math.round((i / 19_999) * 15)), null, { ...DEFAULT_ADC_SETTINGS, input: 'ramp' });

test('DAC only: the DAC\'s texts as they were; ADC only: nothing of visits, runs or bit weights', () => {
  assert.deepEqual(reportWords(tr(en), DAC, []), DAC);
  assert.deepEqual(reportWords(tr(en), DAC, [of(null)]), DAC);
  for (const r of [caseAdc(), ramp(), stepped(), stepped({ level: 'half' }), stepped({ correlated: false })]) {
    const w = reportWords(tr(en), null, [of(r)]);
    assert.ok(!/visit|run |runs|bit weight|DAC|inl\.rep2|\n/.test(w.interval + w.method), w.interval + w.method);
    assert.match(w.interval, /1\.96 u/);
  }
});

test('each kind of test has its own uncertainty and level', () => {
  const w = (r: AdcResult, line: 'terminal' | 'best-fit' = 'terminal', k = 1.96) => reportWords(tr(en), null, [of(r, line, k)]);
  assert.match(w(caseAdc()).method, /with a sine/);
  assert.match(w(caseAdc()).interval, /multinomial/);
  assert.ok(!/binomial\)|stepped/.test(w(caseAdc()).interval.replace('(multinomial', '')));
  assert.match(w(ramp()).method, /with a ramp/);
  assert.match(w(stepped({ correlated: false })).interval, /\(binomial\).*taken as independent/);
  assert.match(w(stepped()).interval, /\(binomial\).*share are counted/);
  assert.match(w(stepped()).method, /balance point/);
  assert.match(w(stepped({ level: 'half' })).method, /crosses ½/);
  assert.match(w(stepped(), 'best-fit').method, /inl\.line\.best/);
  assert.match(w(stepped(), 'terminal', 1).interval, /k = 1/);
});

test('both: a paragraph each, named; a kind once; English and Norwegian alike', () => {
  for (const words of [en, nb] as Record<string, string>[]) {
    const w = reportWords(tr(words), DAC, [of(caseAdc()), of(stepped()), of(caseAdc())]);
    for (const [k, s] of [['bars', w.interval], ['method', w.method]]) {
      const l = s.split('\n');
      assert.equal(l.length, 2, k);
      assert.ok(l[0].startsWith('DAC: ') && l[1].startsWith('ADC'), s);
      assert.ok(!s.includes('inl.rep2'), s);
    }
    assert.equal(w.method.split(words['inl.rep2.adc.m.sine']).length, 2);
  }
  const keys = (o: object) => Object.keys(o).filter((k) => k.startsWith('inl.rep2.adc') || k.endsWith('dacTests'));
  assert.deepEqual(keys(en), keys(nb));
  // The page breaks a paragraph at the line break.
  assert.deepEqual(wrap('one\ntwo', 100, '10px x', (q) => q.length), ['one', 'two']);
});

test('a first page with no room for its charts gives them the next one; a page with room is one page, as it was', () => {
  const pages = (words: number) => {
    const heights: number[] = [];
    const chart = { title: 'INL of it', build: (_: unknown, width: number, height: number) => (heights.push(height), { width, height, items: [] }) };
    const r = {
      title: 't', subtitle: 's', url: 'u', files: [], setup: ['set'], interval: 'bars '.repeat(words), method: 'method',
      sources: ['A', 'B', 'C', 'D'].map((name) => ({ name, colour: '#000000', tiles: [], charts: [chart, chart] })),
      words: { files: 'F', setup: 'S', summary: 'S', charts: 'Charts', method: 'Method', noHash: '', log: '', readings: '', times: '' }, lang: 'en',
    } as unknown as ReportInput;
    const lists = reportPages(r, LIGHT_THEME, (q) => q.length * 5);
    return { heights, texts: lists.map((l) => l.items.flatMap((it) => (it.k === 'text' ? [it.text] : []))) };
  };
  const roomy = pages(100);
  assert.equal(roomy.texts.length, 1);
  assert.ok(roomy.texts[0].includes('Charts') && roomy.heights.length >= 4);
  const tight = pages(1620);
  assert.equal(tight.texts.length, 2);
  assert.ok(!tight.texts[0].includes('Charts') && tight.texts[0].includes('Method'));
  assert.equal(tight.texts[1].filter((q) => q === 'INL of it').length, 8);
  assert.ok(tight.texts[1].includes('Charts') && tight.heights.every((h) => h > 100), String(tight.heights));
});
