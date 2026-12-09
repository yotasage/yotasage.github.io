/**
 * H1 (notes-H0.md §1 ¹): the volt forms the DAC rows' sub-lines gain in H2a, so a tile in V points at its row: max
 * |INL|, max |DNL| and the offset in LSB times the chosen line's LSB, written after the sub-line's words with " · "
 * ("at code 37 · 1.230 mV") and kept as the row's `data-v`. view.ts finds the part again by its unit.
 */
import { voltText } from '../../../components/Inl/format';

export interface VoltForm {
  text: string;
  v: number;
}

/** A value in LSB as volts on a line whose LSB is `lsbV` volts (null when either is not finite). */
export function voltForm(lsb: number, lsbV: number): VoltForm | null {
  const v = lsb * lsbV;
  return Number.isFinite(v) ? { text: voltText(v, 4), v } : null;
}

/** The sub-line with the volt form as its last part. */
export const withVolt = (sub: string | undefined, f: VoltForm | null): string | undefined => (f ? (sub ? `${sub} · ${f.text}` : f.text) : sub);
