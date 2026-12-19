/**
 * L13c (D25): the ideal line assumed from the data in words: the Inspector's note under the ideal fields, the fields'
 * hints and the tiles' tooltips. The reason is the engine's key with its numbers (lib/inl/fullscale.ts).
 */
import type { FullScaleGuess, ResolvedIdeal } from '../../lib/inl/fullscale';
import type { LinearityTable } from '../../lib/inl/linearityTypes';
import type { TFunc } from '../../lib/ui/i18n';
import { signed, voltText } from './format';

/** lib/inl/fullscale.ts's `isAssumed`, here so the page's first load carries none of fullscale.ts (B-JS, V6d). */
const isAssumed = (r: ResolvedIdeal | null | undefined): boolean => !!r && Object.values(r.from).some((f) => f === 'assumed');

/** A full scale as typed or snapped ("6.25 V", "12.5 V"). */
export const fsText = (v: number): string => `${Number(Math.abs(v).toPrecision(6))} V`;

/** Why the line was assumed, in one or two sentences. */
export function reasonText(t: TFunc, g: FullScaleGuess): string {
  const r = g.reason;
  if (r.key === 'pair') {
    return t(r.relation === 'mirror' ? 'inl.fs.pair.mirror' : 'inl.fs.pair.follow', { p: fsText(r.pFullScaleV), n: fsText(r.nFullScaleV), k: r.constant });
  }
  const m = g.divisor === 'codes' ? 2 ** g.bits : 2 ** g.bits - 1;
  const parts = [
    t(`inl.fs.bits.${r.bitsFrom}`, { codes: r.codes, bits: g.bits }),
    r.lsbFrom === 'typed' ? '' : t(`inl.fs.lsb.${r.lsbFrom}`, { n: r.bit0Steps, lsb: voltText(r.lsbV, 5) }),
    r.fsFrom === 'typed' ? t('inl.fs.fs.typed', { fs: fsText(g.fullScaleV) }) : t(`inl.fs.fs.${r.fsFrom}`, { m, raw: voltText(r.rawV, 5), fs: fsText(g.fullScaleV), pct: signed(r.snapPct, 2, true) }),
    // K10 (BL299): the divisor 2ⁿ − 1 guessed from a round full scale, and a bipolar DAC anchored at its mid-scale code.
    r.divisorFrom === 'span' ? t('inl.fs.div.span') : '',
    t(`inl.fs.anchor.${r.anchor}`, { c: r.anchorCode, v: voltText(r.anchorV, 4) }),
  ];
  return parts.filter(Boolean).join(' ');
}

/** The note under the ideal fields: what is assumed and why (empty when nothing is). */
export function assumedNote(t: TFunc, used: ResolvedIdeal | null | undefined, diff = false): string {
  if (!used || !isAssumed(used) || !used.guess) return '';
  const g = used.guess;
  const vars = { bits: g.bits, fs: fsText(g.fullScaleV), zero: voltText(g.zeroV, 7), why: reasonText(t, g) };
  return t(diff ? 'inl.fs.diffHead' : 'inl.fs.head', vars);
}

/** Whether a table's ideal line uses an assumed value (the tiles, the Codes table and the exports say so). */
export const tableAssumed = (table: LinearityTable | null | undefined): boolean =>
  !!table?.idealFrom && Object.values(table.idealFrom).includes('assumed');
