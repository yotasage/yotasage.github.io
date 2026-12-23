/**
 * L8a: the summary tiles (design.md: the summary strip; tiles state facts, never a judgement), in place of L6a's
 * readout. Per source (the pair's differential first, then each log): LSB on the chosen line, the line at code 0, the
 * offset and gain errors against a typed ideal line, max |DNL| and max |INL| with their code and bar (95 % interval
 * or u by L7a's setting, k and the degrees of freedom in the tooltip), RMS DNL, monotonic, runs used, readings used,
 * levels, the common mode for a pair, and the picked code's row. While an analysis runs, the tiles from before are
 * dimmed with a note. Each tile is a `dt`/`dd` pair with `data-k` (and `data-value`, `data-code` for the extremes).
 * V1c: the tiles are drawn by the Results rail (ResultsRail.tsx, rows by railRows.ts); this file builds them, also
 * for the report (reportInput.ts).
 */
import type { Extreme, LinearityTable } from '../../lib/inl/linearityTypes';
import type { TFunc } from '../../lib/ui/i18n';
import { reasonText, tableAssumed } from './assumedWords';
import { countText, signed, voltText } from './format';
import type { ResultSource } from './resultSources';
import { dfOfK } from './stageEdit';
import { checkLimits, type Limits } from '../../lib/inl/limits';
import { limitsText } from './limitWords';
import { voltForm, withVolt, type VoltForm } from '../../lib/inl/headline/volt';
import { ratioText } from '../../lib/inl/unitWords';

type Tile = { k: string; label: string; value: string; sub?: string; title?: string; data?: Record<string, string> };

/** H2a: the row's data with its volt form (`data-v`) when it has one. */
const withV = (data: Record<string, string>, f: VoltForm | null): Record<string, string> => (f ? { ...data, v: String(f.v) } : data);

/** The value with its bar: the 95 % interval k·u (default) or the standard uncertainty u. */
function extremeText(e: Extreme, interval: '95' | 'u'): string {
  return `${signed(e.value, 3)} ± ${(interval === '95' ? e.k * e.u : e.u).toFixed(3)} LSB`;
}

/** The bar's tooltip: what it is, its coverage factor and degrees of freedom (notes-CPE.md: another run narrows it). */
export function barTitle(t: TFunc, k: number, u: number, interval: '95' | 'u'): string {
  const df = dfOfK(k);
  const dfText = Number.isFinite(df) ? df.toFixed(df < 10 ? 1 : 0) : '∞';
  return t(interval === '95' ? 'inl.sum.bar95' : 'inl.sum.barU', { k: k.toFixed(2), df: dfText, u: u.toFixed(4) });
}

/** K24b (BL297): the tiles of a ratio to a reference say V/V where they would say volts (`data-unit` too). */
export function summaryTiles(t: TFunc, src: ResultSource, interval: '95' | 'u', pick: number | null, limits: Limits): Tile[] {
  const out = voltTiles(t, src, interval, pick, limits);
  if (!src.unit) return out;
  const u = (s: string | undefined) => (s === undefined ? s : ratioText(s));
  return out.map((q) => ({ ...q, value: ratioText(q.value), ...(q.sub !== undefined && { sub: u(q.sub) }), ...(q.title !== undefined && { title: u(q.title) }), label: ratioText(q.label), data: { ...q.data, unit: src.unit! } }));
}

function voltTiles(t: TFunc, src: ResultSource, interval: '95' | 'u', pick: number | null, limits: Limits): Tile[] {
  const table: LinearityTable = src.table;
  const line = table.chosen;
  // K26a (BL586): `fs` says where the full scale comes from ("measured": % FS is of the measured span; no ideal line).
  const out: Tile[] = [{ k: 'lsb', label: t('inl.sum.lsb', { line: line ? t(`inl.line.${line.kind}`) : '' }), value: line ? voltText(line.lsb) : '–', data: line ? { value: String(line.lsb), fs: table.fullScaleFrom } : undefined }];
  if (line) out.push({ k: 'zero', label: t('inl.res.zero'), value: voltText(line.offsetV), data: { value: String(line.offsetV) } });
  const ie = table.idealErrors;
  if (ie) {
    // L13c (D25): against a line assumed from the data the tiles say so, with the reason in the tooltip.
    const assumed = tableAssumed(table);
    const used = src.pairLin && src.id === 'pair' ? src.pairLin.diffIdealUsed : src.lin?.idealUsed;
    const tag = assumed ? ` ${t('inl.fs.tag')}` : '';
    const title = assumed && used?.guess ? reasonText(t, used.guess) : undefined;
    // H1: every row a headline tile points at carries its numbers (`data-value`, `data-pct` for % FS).
    const data: Record<string, string> = assumed ? { assumed: 'true' } : {};
    // H2a: the offset, max |INL| and max |DNL| rows end their sub-line with the volt form a headline tile in V shows.
    const ov = line ? voltForm(ie.offsetLsb, line.lsb) : null;
    out.push({ k: 'offset', label: `${t('inl.sum.offset', { c: ie.atCode })}${tag}`, value: `${signed(ie.offsetLsb, 3)} LSB`, sub: withVolt(`${signed(ie.offsetPctFs, 3)} % FS`, ov), title, data: withV({ ...data, value: String(ie.offsetLsb), pct: String(ie.offsetPctFs), code: String(ie.atCode) }, ov) });
    out.push({ k: 'gain', label: `${t('inl.sum.gain')}${tag}`, value: `${signed(ie.gainLsb, 3)} LSB`, sub: `${signed(ie.gainPctFs, 3)} % FS`, title, data: { ...data, value: String(ie.gainLsb), pct: String(ie.gainPctFs) } });
  }
  // K27d (BL704): said in the figure's own sub-line, so the rail, the headline and the report all say it.
  const unmet = src.unmet ? `${t('inl.sum.unmet')} · ` : '';
  for (const [k, e, dnl] of [['dnl', line?.maxDnl ?? null, true], ['inl', line?.maxInl ?? null, false]] as const) {
    out.push(e
      ? ((f) => ({ k, label: t(dnl ? 'inl.sum.maxDnl' : 'inl.sum.maxInl'), value: extremeText(e, interval), sub: unmet + withVolt(dnl ? t('inl.sum.atStep', { a: e.prevCode, b: e.code }) : t('inl.sum.atCode', { c: e.code }), f), title: barTitle(t, e.k, e.u, interval), data: withV({ value: String(e.value), code: String(e.code), prev: String(e.prevCode), ...(src.unmet && { unmet: '1' }) }, f) }))(line ? voltForm(e.value, line.lsb) : null)
      : { k, label: t(dnl ? 'inl.sum.maxDnl' : 'inl.sum.maxInl'), value: '–' });
  }
  if (line) out.push({ k: 'rms', label: t('inl.res.rms'), value: `${line.rmsDnl.toFixed(4)} LSB`, data: { value: String(line.rmsDnl) } });
  // L13b: effective and noise-free resolution from one reading's σ over the measured span (lib/inl/arch.ts).
  const res = src.arch?.resolution;
  if (res && Number.isFinite(res.bits)) {
    out.push({
      k: 'resolution', label: t('inl.arch.res'), value: t('inl.arch.resValue', { b: res.bits.toFixed(1) }), sub: t('inl.arch.resSub', { nf: res.noiseFreeBits.toFixed(1) }),
      title: t('inl.arch.resTitle', { span: voltText(res.spanV, 4), s: voltText(res.sigmaV, 3) }), data: { value: String(res.bits), 'noise-free': String(res.noiseFreeBits) },
    });
  }
  // L8c (F26): the typed limits, each code's whole 95 % interval inside them.
  const chk = checkLimits(table, limits);
  if (chk) {
    // K15 (BL273): each limit in its unit and form.
    const what = limitsText(t, limits);
    const shown = chk.failCodes.slice(0, 6).join(', ') + (chk.failCodes.length > 6 ? ', …' : '');
    out.push({
      k: 'limits', label: t('inl.lim.tile2', { what }), value: chk.failCodes.length ? t('inl.lim.fail', { n: chk.failCodes.length }) : t('inl.lim.pass'),
      sub: chk.failCodes.length ? t('inl.lim.failAt', { codes: shown, i: chk.inlFails, d: chk.dnlFails }) : t('inl.lim.allIn', { n: chk.checked }),
      // K27a (BL701): a limit in % FS with no ideal line is of the measured span.
      title: t(limits.check === 'value' ? 'inl.lim.titleValue' : 'inl.lim.title') + (what.includes('%') && table.fullScaleFrom === 'measured' ? `. ${t('inl.unit.pctSpan')}` : ''),
      // V1c: the chart of the first failing code (INL when its INL fails, else the DNL of the step into it).
      data: { state: chk.failCodes.length ? 'fail' : 'pass', fails: chk.failCodes.join(','), 'inl-fails': String(chk.inlFails), 'dnl-fails': String(chk.dnlFails), checked: String(chk.checked), chart: chk.inl.find((q, i) => q === 'fail' || chk.dnl[i] === 'fail') === 'fail' ? 'inl' : 'dnl' },
    });
  }
  const mono = table.monotonic === 'non-monotonic' ? t('inl.sum.nonMono', { codes: table.nonMonotonicAt.join(', ') }) : t(table.monotonic === 'monotonic' ? 'inl.sum.mono' : 'inl.sum.monoInv');
  out.push({ k: 'mono', label: t('inl.sum.monotonic'), value: mono, data: { state: table.monotonic, ...(table.nonMonotonicAt.length ? { at: String(table.nonMonotonicAt[0]) } : {}) } });
  if (src.runsUsed !== null) out.push({ k: 'runs', label: t('inl.res.runsUsed'), value: t('inl.res.ofAll', { n: src.runsUsed, all: src.runsAll ?? src.runsUsed }) });
  out.push({ k: 'readings', label: t('inl.res.readings'), value: countText(src.readings), data: { value: String(src.readings) } });
  out.push({ k: 'levels', label: t('inl.sum.levels'), value: String(table.levels.length), data: { value: String(table.levels.length) } });
  if (src.cm !== undefined) out.push({ k: 'cm', label: t('inl.sum.cm'), value: voltText(src.cm), data: { value: String(src.cm) } });
  // L7b: the picked code's level, INL and the DNL of the step into it.
  const li = pick === null ? -1 : table.levels.findIndex((q) => q.code === pick);
  if (li >= 0 && line) {
    const si = table.steps.findIndex((q) => q.code === pick);
    const dnl = si >= 0 ? ` · DNL ${signed(line.dnl[si], 3)}` : '';
    out.push({ k: 'pick', label: t('inl.sum.pick', { c: pick! }), value: `${voltText(table.levels[li].value)} · INL ${signed(line.inl[li], 3)}${dnl} LSB`, data: { code: String(pick) } });
  }
  return out;
}
