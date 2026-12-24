/**
 * K22 (from adcView.ts, L11b; B-JS: loaded with the ADC charts, adcPart.tsx): an ADC log's tiles (the verdict on the
 * typed limits, max |DNL| and |INL| with code and bar, missing codes, the sine's amplitude and offset or the ramp's or
 * steps' input range, the ends' overdrive, the gain and offset errors, the LSB in the input's unit, the hysteresis, the
 * sine fitted in time, RMS DNL, β99, samples), the picked code's block, the reasons and notes in words, and the notes
 * as the status line's warnings. A figure the test cannot give is "–" with its reason (`data-why`). The engine's results
 * and reasons: docs/inl-dnl/notes-K21.md.
 */
import '../../lib/ui/i18nRegister/inlAdc2';
import type { AdcReason, AdcResult, InlMode } from '../../lib/inl/adc/types';
import { checkAdcLimits } from '../../lib/inl/adc/limits';
import type { AdcMore } from '../../lib/inl/adc/more';
import { formOf, limitSet } from '../../lib/inl/limits';
import type { TFunc } from '../../lib/ui/i18n';
import { countText, signed, voltText } from './format';
import { limitsText } from './limitWords';
import type { AdcShown } from './adcView';
import type { InlWarning } from './warnings';

/** The unit of a histogram's typed amplitude, range and full scale (its codes have none of their own): K32: the one typed
 *  in the Inspector, else V. */
export const histUnit = (more: AdcMore | null | undefined): string => more?.unit ?? 'V';
/** The unit of the levels in the input's own unit: the column's, or a histogram's typed input's. */
export const inputUnitOf = (a: AdcShown): string => (a.result?.histogram ? histUnit(a.edit?.more) : a.unit);

export const modeShort = (t: TFunc, m: InlMode | null | undefined): string => (m ? t(`inl.adc.modeShort.${m}`) : '–');

/** A reason or note `{ key, params }` in words (`inl.adc.reason.*`, `inl.adc.inputReason.*`, `inl.adc.note.*`). */
export function adcWords(t: TFunc, group: 'reason' | 'inputReason' | 'note', r: AdcReason, half = false): string {
  const p: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(r.params)) p[k] = typeof v === 'number' && Number.isInteger(v) && Math.abs(v) >= 10_000 ? countText(v) : v;
  if (r.key === 'adc-unresolved' && half) return t('inl.adc.note.adc-unresolved-half', p);
  if (r.key === 'adc-not-clipped') p.which = t(`inl.adc.note.which.${p.low && p.high ? 'both' : p.low ? 'low' : 'high'}`);
  return t(`inl.adc.${group}.${r.key}`, p);
}

/** A level in the result's unit (V with its prefix, LSB plain, any other unit with 6 significant digits). */
export function levelText(v: number, unit: string, digits = 4): string {
  if (!Number.isFinite(v)) return '–';
  if (unit === 'V') return voltText(v, digits + 2);
  if (unit === 'LSB') return `${signed(v, digits)} LSB`;
  return numText(v, unit);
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

const numText = (v: number, unit: string) => `${String(Number(v.toPrecision(6))).replace(/-/g, '−')}${unit ? ` ${unit}` : ''}`;
const whyTile = (k: string, label: string, sub: string, key: string): AdcTile => ({ k, label, value: '–', sub, data: { value: '', why: key } });

/**
 * BL443: the verdict on the Inspector's limits, null without one. `data-state` is pass, fail or `open` (nothing outside,
 * but not everything could be checked); `data-inl-fails` and `data-dnl-fails` are empty when that limit cannot be decided.
 */
export function limitsTile(t: TFunc, a: AdcShown): AdcTile | null {
  const r = a.result;
  const l = a.limits;
  const chk = r && l ? checkAdcLimits(r, a.line === 'best-fit' ? 'bestFit' : 'terminal', l, inputUnitOf(a)) : null;
  if (!r || !l || !chk) return null;
  const what = limitsText(t, l);
  const label = t('inl.lim.tile2', { what });
  const inV = (['inl', 'dnl'] as const).filter((k) => limitSet(l, k) && formOf(l, k).unit === 'v');
  const unit = inputUnitOf(a);
  const g = r.transitions.gain;
  const title = [
    t(l.check === 'value' ? 'inl.lim.titleValue' : 'inl.lim.title'),
    what.includes('%') && g.kind === 'none' && !(r.settings.fullScale !== null && r.transitions.unit === 'input') ? t('inl.unit.pctSpan') : '',
    inV.length && !chk.why && unit !== 'V' ? t(unit ? 'inl.adc.lim.unit' : 'inl.adc.lim.noUnit', { unit }) : '',
  ].filter(Boolean).join('. ');
  const decided = (k: 'inl' | 'dnl') => {
    const n = k === 'inl' ? chk.inlFails : chk.dnlFails;
    return n > 0 || (!chk.noValue[k] && chk[k].some((q) => q !== null)) ? String(n) : '';
  };
  const lost = chk.noValue.inl + chk.noValue.dnl;
  const why = chk.why ? t(`inl.adc.lim.${chk.why.key}`, chk.why.params) : lost ? t('inl.adc.lim.noValue', { n: lost }) : t('inl.adc.lim.noCode');
  const data = {
    fails: chk.failCodes.join(','), 'inl-fails': decided('inl'), 'dnl-fails': decided('dnl'), checked: String(chk.checked),
    chart: chk.failCodes.length && chk.inl[chk.failCodes[0] - r.transitions.codeMin] === 'fail' ? 'inl' : 'dnl',
  };
  if (chk.failCodes.length) {
    const codes = chk.failCodes.slice(0, 6).join(', ') + (chk.failCodes.length > 6 ? ', …' : '');
    return { k: 'limits', label, title, value: t('inl.lim.fail', { n: chk.failCodes.length }), sub: t('inl.lim.failAt', { codes, i: chk.inlFails, d: chk.dnlFails }), data: { state: 'fail', ...data } };
  }
  if (chk.pass) return { k: 'limits', label, title, value: t('inl.lim.pass'), sub: t('inl.lim.allIn', { n: chk.checked }), data: { state: 'pass', ...data } };
  if (!chk.checked) return { ...whyTile('limits', label, why, chk.why?.key ?? 'limit-none'), title, data: { ...data, state: 'open', why: chk.why?.key ?? 'limit-none' } };
  return { k: 'limits', label, title, value: t('inl.adc.lim.open'), sub: `${t('inl.lim.allIn', { n: chk.checked })}; ${why}`, data: { state: 'open', ...data } };
}

/** BL402, BL444: the offset error of the chosen line against the typed range, or why there is none; null on a histogram
 *  whose input and range are not typed (it is not about the ADC's range then). */
function offsetTile(t: TFunc, a: AdcShown, r: AdcResult, bar: (u: number) => string): AdcTile | null {
  const o = r.transitions.offset;
  const label = t('inl.adc.tile.offsetErr');
  if (!o) return null;
  if (o.kind === 'none') {
    if (r.histogram && r.settings.rangeLow === null && !(r.histogram.input === 'sine' ? r.settings.sine : r.settings.ramp)) return null;
    const { key, params } = o.why;
    return whyTile('offset', label, t(`inl.adc.${key.startsWith('gain-') ? 'gain' : 'offset'}.${key}`, params), key);
  }
  const q = a.line === 'best-fit' ? o.bestFit : o.terminal;
  const unit = inputUnitOf(a);
  return {
    k: 'offset', label, value: `${signed(q.offsetLsb, 3)} ± ${bar(q.offsetLsbU)} LSB`,
    sub: `${signed(q.pctFs, 3)} ± ${bar(q.pctFsU)} % FS · ${t('inl.adc.offset.at', { v: levelText(q.offset, unit), low: numText(o.rangeLow, unit) })}`,
    title: t('inl.adc.offset.ieee', { g: q.g.toFixed(6), v: levelText(q.vos, unit) }),
    data: { value: String(q.offsetLsb), u: String(q.offsetLsbU), pct: String(q.pctFs), 'pct-u': String(q.pctFsU), v: String(q.offset), ideal: '1', g: String(q.g), vos: String(q.vos) },
  };
}

/** BL403: the largest hysteresis (the level with the input rising less the level with it falling), or why there is none. */
function hysteresisTile(t: TFunc, a: AdcShown, r: AdcResult, bar: (u: number) => string): AdcTile | null {
  const h = r.stepped?.hysteresis;
  if (!h) return null;
  const label = t('inl.adc.tile.hyst');
  if (h.kind === 'none') return whyTile('hysteresis', label, t(`inl.adc.hyst.${h.why.key}`, h.why.params), h.why.key);
  return {
    k: 'hysteresis', label, value: `${signed(h.max.value / h.lsb, 3)} ± ${bar(h.max.u / h.lsb)} LSB`,
    sub: t('inl.adc.hyst.sub', { c: h.max.code, m: signed(h.mean / h.lsb, 3), u: bar(h.meanU / h.lsb), v: levelText(h.max.value, a.unit) }), title: t('inl.adc.hyst.title'),
    data: { value: String(h.max.value / h.lsb), u: String(h.max.u / h.lsb), code: String(h.max.code), mean: String(h.mean / h.lsb), 'mean-u': String(h.meanU / h.lsb), up: String(h.steps.up), down: String(h.steps.down) },
  };
}

/** BL402: the sine fitted to the codes in time, or why it could not be; null when not asked for. */
function fitTile(t: TFunc, r: AdcResult, bar: (u: number) => string): AdcTile | null {
  const f = r.histogram?.fit;
  if (!f) return null;
  const label = t('inl.adc.tile.fit');
  if (f.kind === 'none') return whyTile('fit', label, t(`inl.adc.fit.${f.why.key}`, f.why.params), f.why.key);
  return {
    k: 'fit', label, value: `${f.amplitudeLsb.toFixed(3)} ± ${bar(f.amplitudeU)} LSB`,
    sub: t('inl.adc.fit.sub', { o: signed(f.offsetLsb, 3), u: bar(f.offsetU), r: f.residualLsb.toFixed(3), n: Number(f.cycles.toPrecision(6)) }), title: t('inl.adc.fit.title', { used: countText(f.used), clipped: countText(f.clipped) }),
    data: { value: String(f.amplitudeLsb), u: String(f.amplitudeU), offset: String(f.offsetLsb), 'offset-u': String(f.offsetU), residual: String(f.residualLsb), cycles: String(f.cycles), used: String(f.used), clipped: String(f.clipped) },
  };
}

/** H1b (D47, D48), K22 (BL444, BL445): the gain error on the chosen line in LSB with its % FS, against the typed full
 *  scale or the one assumed from the levels; "–" with the reason in the sub-line (and `data-why`) when there is none. */
function gainTile(t: TFunc, a: AdcShown, r: AdcResult, bar: (u: number) => string): AdcTile {
  const g = r.transitions.gain;
  const label = t('inl.adc.tile.gain');
  if (!g || g.kind === 'none') {
    const why = g?.kind === 'none' ? g.why : { key: 'gain-hist', params: {} };
    return { k: 'gain', label, value: '–', sub: t(`inl.adc.gain.${why.key}`, why.params), data: { value: '', why: why.key } };
  }
  const q = a.line === 'best-fit' ? g.bestFit : g.terminal;
  const fs = numText(g.fullScale, inputUnitOf(a));
  return {
    k: 'gain', label, value: `${signed(q.gainLsb, 3)} ± ${bar(q.gainU)} LSB`, sub: `${signed(q.pctFs, 3)} ± ${bar(q.pctFsU)} % FS · ${t(g.from === 'typed' ? 'inl.adc.gain.fsTyped' : 'inl.adc.gain.fs', { fs })}`,
    data: { value: String(q.gainLsb), u: String(q.gainU), pct: String(q.pctFs), 'pct-u': String(q.pctFsU), fs: String(g.fullScale), 'fs-from': g.from },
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
  // BL445: a histogram's level also in the input's unit when the input is typed.
  const kn = a.result?.histogram?.known;
  const kT = kn && fin(kn.t[k]) ? { v: kn.t[k], u: kn.tU[k] } : null;
  const iu = inputUnitOf(a);
  const inVolts = kT ? ` · T ${levelText(kT.v, iu)} ± ${levelText(kT.u * a.k, iu)}${kn!.positioned ? '' : ` ${t('inl.adc.fromCentre')}`}` : '';
  const value = !fin(T) ? '–' : a.unit === 'LSB' ? `${T.toFixed(3)} ± ${fin(tu) ? tu.toFixed(3) : '–'} LSB` : `${levelText(T, a.unit)} ± ${fin(tu) ? levelText(tu, a.unit) : '–'}`;
  return {
    k: 'pick', label: t('inl.sum.pick', { c: code }), value, sub: `DNL ${lsb(line.dnl[k], line.dnlU[k])} · INL ${lsb(line.inl[k], line.inlU[k])} LSB${inVolts}`,
    data: { code: String(code), t: String(T), tu: String(tr.tU[k]), dnl: String(line.dnl[k]), 'dnl-u': String(line.dnlU[k]), inl: String(line.inl[k]), 'inl-u': String(line.inlU[k]), ...(kT ? { v: String(kT.v), 'v-u': String(kT.u) } : {}) },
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
  const verdict = limitsTile(t, a);
  if (verdict) tiles.push(verdict);
  const off = offsetTile(t, a, r, bar);
  tiles.push(ext('dnl', line.maxDnl), ext('inl', line.maxInl));
  tiles.push({ k: 'missing', label: t('inl.adc.tile.missing'), value: tr.missing.length ? String(tr.missing.length) : t('inl.adc.tile.none'), sub: tr.missing.length ? tr.missing.slice(0, 8).join(', ') + (tr.missing.length > 8 ? ' …' : '') : undefined, data: { value: String(tr.missing.length), codes: tr.missing.join(',') } });
  if (h?.sine) {
    const s = h.sine;
    tiles.push({ k: 'amplitude', label: t('inl.adc.tile.amplitude'), value: `${s.amplitudeLsb.toFixed(3)} ± ${bar(s.amplitudeU)} LSB`, data: { value: String(s.amplitudeLsb), u: String(s.amplitudeU) } });
    tiles.push({ k: off ? 'sine-offset' : 'offset', label: t('inl.adc.tile.offset'), value: `${signed(s.offsetLsb, 3)} ± ${bar(s.offsetU)} LSB`, sub: t('inl.adc.tile.offsetSub'), data: { value: String(s.offsetLsb), u: String(s.offsetU) } });
  } else if (h?.ramp) {
    tiles.push({ k: 'range', label: t('inl.adc.tile.range'), value: `${signed(h.ramp.fromLsb, 2)} … ${signed(h.ramp.toLsb, 2)} LSB`, data: { from: String(h.ramp.fromLsb), to: String(h.ramp.toLsb) } });
  } else if (r.stepped) {
    const st = r.stepped;
    tiles.push({ k: 'range', label: t('inl.adc.tile.range'), value: `${levelText(st.inputFrom, a.unit)} … ${levelText(st.inputTo, a.unit)}`, data: { from: String(st.inputFrom), to: String(st.inputTo) } });
    tiles.push({ k: 'steps', label: t('inl.adc.tile.steps'), value: countText(st.steps), sub: t('inl.adc.tile.stepsSub', { n: countText(st.perStep) }), data: { value: String(st.steps) } });
    tiles.push({ k: 'lsb', label: t('inl.adc.tile.lsb'), value: levelText(line.lsb, a.unit), data: { value: String(line.lsb), unit: a.unit } });
  }
  if (h?.known) {
    const q = a.line === 'best-fit' ? h.known.bestFit : h.known.terminal;
    const u = inputUnitOf(a);
    tiles.push({ k: 'lsb', label: t('inl.adc.tile.lsb'), value: levelText(q.lsb, u), sub: t('inl.adc.tile.lsbKnown', { u: levelText(q.lsbU * a.k, u) }), data: { value: String(q.lsb), u: String(q.lsbU), unit: u } });
  }
  if (off) tiles.push(off);
  const over = overText(t, r);
  if (h) {
    const s = h.sine;
    tiles.push({ k: 'overdrive', label: t('inl.adc.tile.overdrive'), value: over.value, sub: s && h.clipped.low && h.clipped.high ? t('inl.adc.over.by', { lo: s.overdriveLowLsb.toFixed(1), hi: s.overdriveHighLsb.toFixed(1) }) : undefined, data: { state: over.state } });
  }
  tiles.push(gainTile(t, a, r, bar));
  for (const q of [hysteresisTile(t, a, r, bar), fitTile(t, r, bar)]) if (q) tiles.push(q);
  tiles.push({ k: 'rms', label: t('inl.adc.tile.rms'), value: `${line.rmsDnl.toFixed(3)} LSB`, data: { value: String(line.rmsDnl) } });
  if (h) {
    tiles.push({ k: 'beta', label: t('inl.adc.tile.beta'), value: `± ${h.beta99Lsb.toFixed(3)} LSB`, sub: t('inl.adc.tile.betaSub'), data: { value: String(h.beta99Lsb) } });
    tiles.push({ k: 'samples', label: t('inl.adc.tile.samples'), value: countText(h.total), data: { value: String(h.total) } });
  }
  const pt = pick === null ? null : adcPickTile(t, a, pick);
  if (pt) tiles.push(pt);
  return tiles;
}

/** The notes of a result in words. */
export const adcNotes = (t: TFunc, a: AdcShown): { key: string; text: string }[] =>
  (a.result?.notes ?? []).map((n) => ({ key: n.key, text: adcWords(t, 'note', n, a.result!.settings.level === 'half') }));

/** The code a note is about (the first of them), or null. */
function noteCode(a: AdcShown, key: string): number | null {
  const tr = a.result!.transitions;
  const of = key === 'adc-missing' ? tr.missing : key === 'adc-not-found' ? tr.notFound : key === 'adc-nonmonotonic' ? tr.nonMonotonic : null;
  return of?.[0] ?? null;
}

/** BL405: each ADC log's notes as the status line's warnings: a few words on the chip, the note itself in the dock's Notes
 *  tab; a press shows the log's ADC charts, with the note's first code picked. */
export function adcWarnings(t: TFunc, all: readonly AdcShown[]): InlWarning[] {
  return all.flatMap((a) =>
    adcNotes(t, a).map((n, i): InlWarning => {
      const p = a.result!.notes[i].params;
      const code = noteCode(a, n.key);
      return {
        key: `${a.id}:${n.key}`, kind: 'adc', log: a.id, note: n.key, text: `${a.name}: ${t(`inl.adc.warn.${n.key}`, { ...p, n: countText(Number(p.count ?? 0)), c: code ?? '' })}`, full: `${a.name}: ${n.text}`,
        tab: null, pick: code === null ? null : { code, visitMs: null, run: null }, zoom: null,
      };
    }));
}
