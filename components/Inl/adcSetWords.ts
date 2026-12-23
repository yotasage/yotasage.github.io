/**
 * K23: an ADC test's typed settings in the words of the Inspector's Test section (InspectorAdcMore.tsx), for the report,
 * the session script and the results' CSV: only those typed by hand that this test uses, in the section's order. And
 * the test's results as rows with their numbers (`adcResultRows`), for the CSV: the rail's tiles with the page's reason
 * where one is "–". Loaded with exportRun.ts.
 */
import '../../lib/ui/i18nRegister/inlAdc2';
import type { AdcResultRow } from '../../lib/inl/export/adcTables';
import type { TFunc } from '../../lib/ui/i18n';
import { adcTiles, adcNotes, HIST_UNIT, modeShort } from './adcTiles';
import type { AdcShown } from './adcView';

export interface TypedSetting {
  k: string;
  label: string;
  /** In words, with its unit. */
  text: string;
  value: number | null;
  u: number | null;
  unit: string;
}

const plain = (v: number): string => String(Number(v.toPrecision(12))).replace(/-/g, '−');

export function typedSettings(t: TFunc, a: AdcShown): TypedSetting[] {
  const r = a.result;
  const out: TypedSetting[] = [];
  if (!r) return out;
  const h = r.histogram;
  const more = a.edit?.more ?? {};
  const word = (k: string, label: string, text: string) => out.push({ k, label, text, value: null, u: null, unit: '' });
  const num = (k: string, label: string, v: number, unit: string, u: number | null = null) =>
    out.push({ k, label, text: `${plain(v)}${unit ? ` ${unit}` : ''}${u === null ? '' : `, u ${plain(u)}${unit ? ` ${unit}` : ''}`}`, value: v, u, unit });
  const has = (v: unknown): v is number => typeof v === 'number';
  if (h && h.inputFrom === 'typed') word('input', t('inl.adc.input'), t(`inl.adc.input.${h.input}`));
  if (!h && more.columns) {
    word('col-input', t('inl.adc.set.colInput'), more.columns.input);
    word('col-codes', t('inl.adc.set.colCodes'), more.columns.codes);
  }
  if (has(more.bits)) num('bits', t('inl.adc.set.bits'), more.bits, '');
  if (has(more.codeMin)) num('codeMin', t('inl.adc.set.codeMin'), more.codeMin, '');
  if (!h && has(more.groupTol)) num('groupTol', t('inl.adc.set.groupTol'), more.groupTol, a.unit);
  const sine = h?.input === 'sine' ? (more.sine ?? null) : null;
  const ramp = h?.input === 'ramp' ? (more.ramp ?? null) : null;
  if (sine) {
    num('amplitude', t('inl.adc.set.amplitude'), sine.amplitude, HIST_UNIT, sine.u);
    if (has(sine.centre)) num('centre', t('inl.adc.set.centre'), sine.centre, HIST_UNIT);
  }
  if (ramp) {
    num('from', t('inl.adc.set.from'), ramp.from, HIST_UNIT, ramp.u);
    num('to', t('inl.adc.set.to'), ramp.to, HIST_UNIT, ramp.u);
  }
  if (!h || sine || ramp) {
    const unit = h ? HIST_UNIT : a.unit;
    if (has(more.fullScale)) num('fullScale', t('inl.adc.set.fullScale'), more.fullScale, unit);
    if (has(more.rangeLow)) num('rangeLow', t('inl.adc.set.rangeLow'), more.rangeLow, unit);
  }
  if (h?.input === 'sine' && more.sineFit) word('sineFit', t('inl.adc.set.sineFit'), t('inl.adc.set.on'));
  if (!h && more.level === 'half') word('level', t('inl.adc.set.level'), t('inl.adc.set.level.half'));
  if (!h && more.correlated) word('correlated', t('inl.adc.set.correlated'), t('inl.adc.set.on'));
  return out;
}

/** The typed settings in one line of the report's setup, or null when none is typed. */
export function typedLine(t: TFunc, a: AdcShown): string | null {
  const l = typedSettings(t, a);
  return l.length ? t('inl.adc.rep.typedSet', { name: a.name, list: l.map((q) => `${q.label}: ${q.text}`).join('; ') }) : null;
}

/** The unit of a tile's `data.value` (none: a count). */
const LSB_TILES = new Set(['max-dnl', 'max-inl', 'amplitude', 'offset', 'sine-offset', 'hysteresis', 'fit', 'gain', 'rms', 'beta']);

/** Every tile of the test as a row of the results' CSV: its number in full with u, the text shown and what stands below
 *  it (its place, or why there is no value); the offset and gain errors also in % FS and the offset in the input's unit. */
export function adcResultRows(t: TFunc, a: AdcShown): AdcResultRow[] {
  const r = a.result;
  if (!r) return [];
  const unit = r.histogram ? HIST_UNIT : a.unit;
  const n = (s: string | undefined): number => (s === undefined || s === '' ? NaN : Number(s));
  const out: AdcResultRow[] = [{ item: t('inl.adc.rep.test'), value: NaN, u: NaN, unit: '', shown: modeShort(t, a.state.mode), more: t(a.state.typed ? 'inl.adc.rep.typed' : 'inl.adc.rep.detected') }];
  for (const q of adcTiles(t, a)) {
    const d = q.data ?? {};
    out.push({ item: q.label, value: n(d.value), u: n(d.u), unit: LSB_TILES.has(q.k) ? 'LSB' : (d.unit ?? ''), shown: q.value, more: q.sub ?? '' });
    if (d.pct) out.push({ item: q.label, value: n(d.pct), u: n(d['pct-u']), unit: '% FS', shown: '', more: '' });
    if (q.k === 'offset' && d.v) out.push({ item: q.label, value: n(d.v), u: NaN, unit, shown: '', more: '' });
  }
  for (const s of typedSettings(t, a)) out.push({ item: s.label, value: s.value ?? NaN, u: s.u ?? NaN, unit: s.unit, shown: s.text, more: t('inl.adc.rep.set') });
  for (const q of adcNotes(t, a)) out.push({ item: t('inl.adc.rep.note'), value: NaN, u: NaN, unit: '', shown: q.text, more: '' });
  return out;
}
