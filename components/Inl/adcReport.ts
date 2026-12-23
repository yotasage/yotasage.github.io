/**
 * L11c: the ADC tests in the one-page report (loaded with exportRun.ts): for each ADC log with a result, the test (mode,
 * chosen by hand or detected) and the page's own tiles (adcTiles.ts `adcTiles`: the input and whether it was assumed,
 * max |DNL| and |INL| with code and bar, missing codes, the sine's amplitude and offset or the ramp's or steps' range,
 * the steps and LSB of a stepped test, the ends' overdrive, RMS DNL; K23: the limits' verdict, the gain and offset errors,
 * the LSB in the input's unit, the hysteresis and the fitted sine, a "–" with its reason among the notes), its charts (code histogram and transition levels,
 * the print look of lib/inl/chart/adc.ts) and its notes in words.
 */
import type { ReportSource } from '../../lib/inl/export/report';
import type { TFunc } from '../../lib/ui/i18n';
import { adcTiles, adcWords, modeShort } from './adcTiles';
import type { AdcShown } from './adcView';
import { adcFigureBuild } from './adcFigure';
import { adcChartWords } from './export/inputs/adc';
import { kindTraces, traceNames } from './plotLooks';
import type { KindLook, PlotWords } from '../../lib/inl/plot/plotState';

/** The tiles the report keeps (β99 and the sample count stay on the page and in the tables). */
const KEEP = new Set(['input', 'max-dnl', 'max-inl', 'missing', 'amplitude', 'offset', 'range', 'steps', 'lsb', 'overdrive', 'rms', 'limits', 'gain', 'sine-offset', 'hysteresis', 'fit']);
/** Rows whose second line is more than a place: set off by a dot in the report's one line. */
const DOT = new Set(['limits', 'gain', 'hysteresis', 'fit', 'lsb', 'steps']);

export function adcReportSources(t: TFunc, all: readonly AdcShown[], looks?: Readonly<Record<string, KindLook>>): ReportSource[] {
  const out: ReportSource[] = [];
  for (const a of all) {
    const r = a.result;
    if (!r) continue;
    const mode = { k: 'mode', label: t('inl.adc.rep.test'), value: `${modeShort(t, a.state.mode)} · ${t(a.state.typed ? 'inl.adc.rep.typed' : 'inl.adc.rep.detected')}` };
    const kept = adcTiles(t, a).filter((q) => KEEP.has(q.k));
    const dot = (q: (typeof kept)[number]) => q.sub !== undefined && (DOT.has(q.k) || (q.k === 'offset' && !!q.data?.pct));
    const tiles = [mode, ...kept.map((q) => ({ k: q.k, label: q.label, value: q.value, sub: q.data?.why ? undefined : dot(q) ? `· ${q.sub}` : q.k === 'missing' && q.sub ? `(${q.sub})` : q.sub }))];
    const whys = kept.filter((q) => q.data?.why && q.sub).map((q) => t('inl.adc.rep.why', { what: q.label, why: q.sub! }));
    const words = adcChartWords(t, a);
    const charts: ReportSource['charts'] = [];
    for (const kind of r.histogram ? (['hist', 'trans'] as const) : (['trans'] as const)) {
      const build = adcFigureBuild(a, kind, words, undefined, { style: { traces: kindTraces(looks, `adc-${kind}`) }, names: traceNames(t as PlotWords) });
      if (build) charts.push({ title: t(kind === 'hist' ? 'inl.adc.rep.histOf' : 'inl.adc.rep.transOf', { name: a.name }), build });
    }
    out.push({ name: t('inl.adc.source', { name: a.name }), colour: a.colour, tiles, charts, notes: [...r.notes.map((n) => adcWords(t, 'note', n, r.settings.level === 'half')), ...whys] });
  }
  return out;
}
