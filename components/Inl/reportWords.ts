/**
 * K28 (BL822): the report's paragraph on its error bars and its Method, for the tests it holds: the DAC's texts, the
 * ADC tests' own (one sentence per kind of test in the report, from what lib/inl/adc/ does: notes-K21.md, 2 and 3), or
 * both, each on lines of its own that start with whose they are.
 */
import '../../lib/ui/i18nRegister/inlReport';
import type { TFunc } from '../../lib/ui/i18n';
import type { AdcShown } from './adcView';

/** The kinds of ADC test the report tells apart. */
type Kind = 'ramp' | 'sine' | 'mean' | 'half';
const kindOf = (r: NonNullable<AdcShown['result']>): Kind => (r.histogram ? r.histogram.input : r.settings.level === 'half' ? 'half' : 'mean');

type Test = Pick<AdcShown, 'result' | 'line' | 'k'>;

function adcLines(t: TFunc, adc: readonly Test[]): { bars: string; method: string } | null {
  const done = adc.filter((a) => a.result);
  if (!done.length) return null;
  const kinds = [...new Set(done.map((a) => kindOf(a.result!)))];
  const hist = kinds.some((k) => k === 'ramp' || k === 'sine');
  const steps = done.filter((a) => a.result!.stepped);
  const how: string[] = [];
  if (hist) how.push(t('inl.rep2.adc.uHist'));
  if (steps.length) how.push(t('inl.rep2.adc.uStep'));
  if (steps.some((a) => a.result!.settings.correlated)) how.push(t('inl.rep2.adc.uShared'));
  if (steps.some((a) => !a.result!.settings.correlated)) how.push(t('inl.rep2.adc.uApart'));
  return {
    bars: `${t(done[0].k === 1 ? 'inl.rep2.adc.barU' : 'inl.rep2.adc.bar95')} ${how.join(' ')} ${t('inl.rep2.adc.notIn')}`,
    method: `${kinds.map((k) => t(`inl.rep2.adc.m.${k}`)).join(' ')} ${t('inl.rep2.adc.against', { line: t(`inl.line.${done[0].line === 'best-fit' ? 'best' : 'terminal'}`) })}`,
  };
}

/** The two paragraphs: `dac` the DAC's texts, or null when the report holds ADC tests only. */
export function reportWords(t: TFunc, dac: { interval: string; method: string } | null, adc: readonly Test[]): { interval: string; method: string } {
  const a = adcLines(t, adc);
  if (!a) return dac ?? { interval: '', method: '' };
  const of = (d: string | undefined, own: string) => (d === undefined ? own : `${t('inl.rep2.dacTests', { text: d })}\n${t('inl.rep2.adcTests', { text: own })}`);
  return { interval: of(dac?.interval, a.bars), method: of(dac?.method, a.method) };
}

/** BL829: the sources the report has results for: beside an ADC test's result, a log with no line through any levels (the
 *  test's input signal) is no DAC test. `out`: those left out, each said in the setup. */
export function reportSources<S extends { table: { chosen: unknown } }>(all: readonly S[], adc: ReadonlyArray<Pick<AdcShown, 'result'>>): { kept: readonly S[]; out: readonly S[] } {
  if (!adc.some((a) => a.result)) return { kept: all, out: [] };
  return { kept: all.filter((q) => q.table.chosen), out: all.filter((q) => !q.table.chosen) };
}
