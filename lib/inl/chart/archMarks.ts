// The marks the INL and DNL charts draw from the architecture results (L13b): major carries and segment steps on the
// DNL chart, the polynomial fits over the INL. Split from arch.ts (V6d, B-JS) so the first view carries none of the Bits
// and Averaging charts' code, which load with the More ▾ charts.
import type { CarryResult, PolyResult } from '../arch';

const finite = (v: number) => Number.isFinite(v);

export interface CarryMark {
  code: number;
  prevCode: number;
  dnl: number;
  /** The weights' prediction for the group (LSB; NaN without weights). */
  predicted: number;
  kind: 'carry' | 'segment';
  index: number;
  /** Labelled on the chart (the worst step of the groups with the largest |DNL|). */
  label: boolean;
}

/** Every measured major-carry and segment step; the worst of the `labelled` groups with the largest |DNL| labelled. */
export function carryMarks(car: CarryResult | null | undefined, labelled = 3): CarryMark[] {
  if (!car) return [];
  const out: CarryMark[] = [];
  const worst = car.groups.filter((g) => g.worst && finite(g.worst.dnl)).sort((a, b) => Math.abs(b.worst!.dnl) - Math.abs(a.worst!.dnl)).slice(0, labelled);
  for (const g of car.groups) {
    for (const s of g.steps) {
      if (!finite(s.dnl)) continue;
      out.push({ code: s.code, prevCode: s.prevCode, dnl: s.dnl, predicted: g.predictedLsb, kind: g.kind, index: g.index, label: worst.includes(g) && g.worst!.code === s.code });
    }
  }
  return out.sort((a, b) => a.code - b.code);
}

export interface PolyOverlay {
  /** K7p (BL287): the trace id when not `poly:<degree>` (`wpoly`, the weighted fit of the chosen order). */
  id?: string;
  degree: number;
  coef: number[];
  centre: number;
  half: number;
  label: string;
}

/** The polynomial fits of the chosen degrees with their labels. */
export function polyOverlays(poly: PolyResult | null | undefined, degrees: readonly number[], label: (degree: number, explained: number) => string): PolyOverlay[] {
  return (poly?.fits ?? []).filter((f) => degrees.includes(f.degree) && f.coef.every(finite)).map((f) => ({ degree: f.degree, coef: f.coef, centre: f.centre, half: f.half, label: label(f.degree, f.explained) }));
}

/** A fit's INL (LSB) at a code. */
export function polyAt(p: Pick<PolyOverlay, 'coef' | 'centre' | 'half'>, code: number): number {
  const x = (code - p.centre) / (p.half || 1);
  let y = 0;
  for (let j = p.coef.length - 1; j >= 0; j--) y = y * x + p.coef[j];
  return y;
}
