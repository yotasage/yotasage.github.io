/**
 * L11b: what the page shows of the ADC tests: the ADC log shown (the shared source choice when it names an ADC log,
 * else the first), its result on the Linearity section's line with bars 95 % (k = 1.96, the counts' normal
 * approximation) or u, the tiles (max |DNL| and |INL| with code and bar, missing codes, the sine's amplitude and
 * offset or the ramp's or steps' input range, the ends' overdrive, the gain error (H1b), RMS DNL, β99, samples) and the reasons and notes
 * in words. Levels are in LSB for a histogram and in the input's unit for a stepped test. The charts' words and
 * figures are in adcFigure.ts (V6d), loaded with the ADC charts on first use.
 */
import type { AdcReason, AdcResult, InlMode } from '../../lib/inl/adc/types';
import type { TFunc } from '../../lib/ui/i18n';
import type { AdcLogState } from './adcRuns';
import { countText, signed, voltText } from './format';
import { logColour, logName } from './logLook';
import type { InlSession } from './useInlSession';

export interface AdcShown {
  id: string;
  name: string;
  colour: string;
  state: AdcLogState;
  result: AdcResult | null;
  /** The input column's unit (stepped) or `LSB`. */
  unit: string;
  line: 'terminal' | 'best-fit';
  /** The bar's factor: 1.96 for the 95 % interval, 1 for u. */
  k: number;
}

export const adcLineOf = (x: InlSession): 'terminal' | 'best-fit' => (x.edit.stages.linearity.line === 'best' ? 'best-fit' : 'terminal');

/** Every log in an ADC mode, in the logs' order. */
export function adcShownAll(x: InlSession): AdcShown[] {
  const logs = x.logs?.logs ?? [];
  const out: AdcShown[] = [];
  const line = adcLineOf(x);
  const k = x.edit.stages.interval === '95' ? 1.96 : 1;
  for (const id of x.adc.ids) {
    const i = logs.findIndex((l) => l.id === id);
    const st = x.adc.logs[id];
    if (i < 0 || !st) continue;
    const log = logs[i];
    const result = st.payload?.result ?? null;
    const part = x.logs?.parts.find((p) => p.id === log.parts[0]);
    const unit = result?.transitions.unit === 'input' ? part?.unit || '' : 'LSB';
    out.push({ id, name: logName(x.edit, log), colour: logColour(x.edit, log, i), state: st, result, unit, line, k });
  }
  return out;
}

export const adcShownOf = (all: readonly AdcShown[], chosen: string | null): AdcShown | null => all.find((a) => a.id === chosen) ?? all[0] ?? null;

export const modeShort = (t: TFunc, m: InlMode | null | undefined): string => (m ? t(`inl.adc.modeShort.${m}`) : '–');

/** A reason or note `{ key, params }` in words (`inl.adc.reason.*`, `inl.adc.inputReason.*`, `inl.adc.note.*`). */
export function adcWords(t: TFunc, group: 'reason' | 'inputReason' | 'note', r: AdcReason): string {
  const p: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(r.params)) p[k] = typeof v === 'number' && Number.isInteger(v) && Math.abs(v) >= 10_000 ? countText(v) : v;
  if (r.key === 'adc-not-clipped') p.which = t(`inl.adc.note.which.${p.low && p.high ? 'both' : p.low ? 'low' : 'high'}`);
  return t(`inl.adc.${group}.${r.key}`, p);
}

/** A level in the result's unit (V with its prefix, LSB plain, any other unit with 6 significant digits). */
export function levelText(v: number, unit: string, digits = 4): string {
  if (!Number.isFinite(v)) return '–';
  if (unit === 'V') return voltText(v, digits + 2);
  if (unit === 'LSB') return `${signed(v, digits)} LSB`;
  return `${Number(v.toPrecision(6))}${unit ? ` ${unit}` : ''}`;
}

export interface AdcTile {
  k: string;
  label: string;
  value: string;
  sub?: string;
  title?: string;
  data?: Record<string, string>;
}

/** The ends: clipped (IEEE 1241's overdrive), or which end the input does not reach. */
export function overText(t: TFunc, r: AdcResult): { value: string; state: string } {
  const h = r.histogram;
  if (!h) return { value: t('inl.adc.over.stepped', { from: String(Number(r.stepped!.inputFrom.toPrecision(6))), to: String(Number(r.stepped!.inputTo.toPrecision(6))) }), state: 'stepped' };
  const state = h.clipped.low && h.clipped.high ? 'both' : !h.clipped.low && !h.clipped.high ? 'neither' : !h.clipped.low ? 'low' : 'high';
  return { value: t(`inl.adc.over.${state}`), state };
}

/** H1b (D47, D48): the gain error on the chosen line in LSB with its % FS, against the full scale assumed from a
 *  stepped test's data; "–" with the reason in the sub-line (and `data-why`) when there is none. */
function gainTile(t: TFunc, a: AdcShown, r: AdcResult, bar: (u: number) => string): AdcTile {
  const g = r.transitions.gain;
  const label = t('inl.adc.tile.gain');
  if (!g || g.kind === 'none') {
    const why = g?.kind === 'none' ? g.why : { key: 'gain-hist', params: {} };
    return { k: 'gain', label, value: '–', sub: t(`inl.adc.gain.${why.key}`, why.params), data: { value: '', why: why.key } };
  }
  const q = a.line === 'best-fit' ? g.bestFit : g.terminal;
  const fs = `${Number(g.fullScale.toPrecision(6))}${a.unit ? ` ${a.unit}` : ''}`;
  return {
    k: 'gain', label, value: `${signed(q.gainLsb, 3)} ± ${bar(q.gainU)} LSB`, sub: `${signed(q.pctFs, 3)} ± ${bar(q.pctFsU)} % FS · ${t('inl.adc.gain.fs', { fs })}`,
    data: { value: String(q.gainLsb), u: String(q.gainU), pct: String(q.pctFs), 'pct-u': String(q.pctFsU), fs: String(g.fullScale) },
  };
}

/**
 * K11b (BL419): the picked code's block, as a DAC source has: the transition level into it ± its bar (T[k] in the
 * result's unit) and its DNL and INL on the shown line ± theirs (LSB), the bars a.k × the standard uncertainties.
 */
export function adcPickTile(t: TFunc, a: AdcShown, code: number): AdcTile | null {
  const tr = a.result?.transitions;
  if (!tr) return null;
  const k = code - tr.codeMin;
  if (!Number.isInteger(k) || k < 0 || k >= tr.m) return null;
  const line = a.line === 'best-fit' ? tr.bestFit : tr.terminal;
  const fin = Number.isFinite;
  const bar = (u: number) => (fin(u) ? (u * a.k).toFixed(3) : '–');
  const lsb = (v: number, u: number) => (fin(v) ? `${signed(v, 3)} ± ${bar(u)}` : '–');
  const T = tr.t[k];
  const tu = tr.tU[k] * a.k;
  const value = !fin(T) ? '–' : a.unit === 'LSB' ? `${T.toFixed(3)} ± ${fin(tu) ? tu.toFixed(3) : '–'} LSB` : `${levelText(T, a.unit)} ± ${fin(tu) ? levelText(tu, a.unit) : '–'}`;
  return {
    k: 'pick', label: t('inl.sum.pick', { c: code }), value, sub: `DNL ${lsb(line.dnl[k], line.dnlU[k])} · INL ${lsb(line.inl[k], line.inlU[k])} LSB`,
    data: { code: String(code), t: String(T), tu: String(tr.tU[k]), dnl: String(line.dnl[k]), 'dnl-u': String(line.dnlU[k]), inl: String(line.inl[k]), 'inl-u': String(line.inlU[k]) },
  };
}

export function adcTiles(t: TFunc, a: AdcShown, pick: number | null = null): AdcTile[] {
  const r = a.result;
  if (!r) return [];
  const tr = r.transitions;
  const line = a.line === 'best-fit' ? tr.bestFit : tr.terminal;
  const bar = (u: number) => (Number.isFinite(u) ? (u * a.k).toFixed(3) : '–');
  const ext = (k: 'dnl' | 'inl', e: typeof line.maxDnl): AdcTile => ({
    k: `max-${k}`,
    label: t(k === 'dnl' ? 'inl.adc.tile.maxDnl' : 'inl.adc.tile.maxInl'),
    value: e ? `${signed(e.value, 3)} ± ${bar(e.u)} LSB` : '–',
    sub: e ? t('inl.adc.tile.atCode', { c: e.code }) : undefined,
    data: e ? { value: String(e.value), code: String(e.code), u: String(e.u) } : { value: '' },
  });
  const tiles: AdcTile[] = [];
  const h = r.histogram;
  if (h) {
    tiles.push({ k: 'input', label: t('inl.adc.tile.input'), value: t(`inl.adc.input.${h.input}`) + (h.inputFrom === 'assumed' ? ` · ${t('inl.adc.assumed')}` : ''), title: adcWords(t, 'inputReason', h.inputReason), data: { value: h.input, from: h.inputFrom } });
  }
  tiles.push(ext('dnl', line.maxDnl), ext('inl', line.maxInl));
  tiles.push({ k: 'missing', label: t('inl.adc.tile.missing'), value: tr.missing.length ? String(tr.missing.length) : t('inl.adc.tile.none'), sub: tr.missing.length ? tr.missing.slice(0, 8).join(', ') + (tr.missing.length > 8 ? ' …' : '') : undefined, data: { value: String(tr.missing.length), codes: tr.missing.join(',') } });
  if (h?.sine) {
    const s = h.sine;
    tiles.push({ k: 'amplitude', label: t('inl.adc.tile.amplitude'), value: `${s.amplitudeLsb.toFixed(3)} ± ${bar(s.amplitudeU)} LSB`, data: { value: String(s.amplitudeLsb), u: String(s.amplitudeU) } });
    tiles.push({ k: 'offset', label: t('inl.adc.tile.offset'), value: `${signed(s.offsetLsb, 3)} ± ${bar(s.offsetU)} LSB`, sub: t('inl.adc.tile.offsetSub'), data: { value: String(s.offsetLsb), u: String(s.offsetU) } });
  } else if (h?.ramp) {
    tiles.push({ k: 'range', label: t('inl.adc.tile.range'), value: `${signed(h.ramp.fromLsb, 2)} … ${signed(h.ramp.toLsb, 2)} LSB`, data: { from: String(h.ramp.fromLsb), to: String(h.ramp.toLsb) } });
  } else if (r.stepped) {
    const st = r.stepped;
    tiles.push({ k: 'range', label: t('inl.adc.tile.range'), value: `${levelText(st.inputFrom, a.unit)} … ${levelText(st.inputTo, a.unit)}`, data: { from: String(st.inputFrom), to: String(st.inputTo) } });
    tiles.push({ k: 'steps', label: t('inl.adc.tile.steps'), value: countText(st.steps), sub: t('inl.adc.tile.stepsSub', { n: countText(st.perStep) }), data: { value: String(st.steps) } });
    tiles.push({ k: 'lsb', label: t('inl.adc.tile.lsb'), value: levelText(line.lsb, a.unit), data: { value: String(line.lsb) } });
  }
  const over = overText(t, r);
  if (h) {
    const s = h.sine;
    tiles.push({ k: 'overdrive', label: t('inl.adc.tile.overdrive'), value: over.value, sub: s && h.clipped.low && h.clipped.high ? t('inl.adc.over.by', { lo: s.overdriveLowLsb.toFixed(1), hi: s.overdriveHighLsb.toFixed(1) }) : undefined, data: { state: over.state } });
  }
  tiles.push(gainTile(t, a, r, bar));
  tiles.push({ k: 'rms', label: t('inl.adc.tile.rms'), value: `${line.rmsDnl.toFixed(3)} LSB`, data: { value: String(line.rmsDnl) } });
  if (h) {
    tiles.push({ k: 'beta', label: t('inl.adc.tile.beta'), value: `± ${h.beta99Lsb.toFixed(3)} LSB`, sub: t('inl.adc.tile.betaSub'), data: { value: String(h.beta99Lsb) } });
    tiles.push({ k: 'samples', label: t('inl.adc.tile.samples'), value: countText(h.total), data: { value: String(h.total) } });
  }
  const pt = pick === null ? null : adcPickTile(t, a, pick);
  if (pt) tiles.push(pt);
  return tiles;
}
