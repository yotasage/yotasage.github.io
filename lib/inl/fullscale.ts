// The ideal line assumed from the data (step L13c of docs/inl-dnl/milestones.md, decision D25): when the visitor has
// not typed the DAC's bits and full scale, the tool guesses them from the levels and says how. Bits from the code
// count, the ideal LSB from the steps that change bit 0 only (even → odd code: no carry, so the bit weights of the
// higher bits do not enter), the full scale 2^bits × that LSB snapped to a common value, and the end code nearest 0 V
// anchored at 0 V. A pair's differential takes its line from the two sides' and the level relation (D22). Every value
// typed by the visitor is used in place of its guess, and the rest is derived from it.
import type { IdealSpec } from './linearityTypes';

export type IdealField = 'bits' | 'fullScaleV' | 'zeroV' | 'divisor';
/** The ideal line's values typed by the visitor; each left out is assumed from the data. */
export type IdealTyped = Partial<Pick<IdealSpec, IdealField>>;
/**
 * BL299, BL400 (K5): what a session or the kept settings may hold of the ideal line beyond the page's draft of L13c,
 * every field optional so files written before K5 read as before. `none`: leave the ideal line out (% FS from the
 * measured span; the core's `assume: false`); `n`: N's own typed values in a pair (the core's `nTyped`, or a log's
 * own `LogSettings.typed`), each null where N uses the shared value. The page's fields for them come in step K10.
 */
export interface IdealDraftMore {
  none?: boolean;
  n?: { bits: number | null; fullScaleV: number | null; zeroV: number | null; divisor: IdealSpec['divisor'] | null } | null;
}

/** Where each value of the ideal line in use comes from. */
export type IdealFrom = Record<IdealField, 'typed' | 'assumed'>;

/** Why the full scale was assumed: a key and its numbers (the page turns them into words). */
export type FullScaleReason =
  | {
    key: 'levels';
    /** Code count (the highest code + 1 when the codes start at 0 or above) and how the bits follow from it. */
    codes: number;
    bitsFrom: 'power' | 'next' | 'typed';
    /** LSB per code (V, positive): the median of the bit-0 steps, or the best-fit line's when fewer than two. */
    lsbFrom: 'bit0' | 'best' | 'typed';
    bit0Steps: number;
    lsbV: number;
    /** Full scale before snapping, and how it was made a round value (percent moved by the snap). */
    rawV: number;
    fsFrom: 'snapped' | 'rounded' | 'typed';
    snapPct: number;
    /** The divisor of the ideal LSB (BL299): typed, 2ⁿ (IEEE 1241, the default), or 2ⁿ − 1 when only that full scale
     *  is within 0.5 % of a common value (or of the typed one). */
    divisorFrom: 'typed' | 'codes' | 'span';
    /** The end code within 1 % FS of 0 V anchored at 0 V; else (BL299) for levels on both sides of 0 V the mid-scale code
     *  (2ⁿ⁻¹, offset binary; code 0 for codes below 0) within 1 % FS of 0 V anchored there; else the lowest code at its
     *  measured level (offset error 0). */
    anchor: 'zero' | 'mid' | 'first' | 'typed';
    anchorCode: number;
    anchorV: number;
  }
  | {
    key: 'pair';
    /** D22: N's code = constant − P's code (mirror) or P's code + constant (follow), in each side's own codes. */
    relation: 'mirror' | 'follow';
    constant: number;
    pFullScaleV: number;
    nFullScaleV: number;
    pZeroV: number;
    nZeroV: number;
  };

export interface FullScaleGuess {
  bits: number;
  fullScaleV: number;
  zeroV: number;
  divisor: IdealSpec['divisor'];
  /** The output's direction against the code, from the data. */
  sign: 1 | -1;
  reason: FullScaleReason;
}

/** The ideal line used: its values, where each comes from, and the guess when anything was assumed. */
export interface ResolvedIdeal {
  spec: IdealSpec;
  from: IdealFrom;
  guess: FullScaleGuess | null;
  /** The guess with nothing typed (the fields' automatic values); null for a line typed whole. */
  auto: FullScaleGuess | null;
}

/** Common full-scale values (× 10^k); a full scale within 0.5 % of one of them is snapped to it. */
export const COMMON_FULL_SCALES: readonly number[] = [1, 1.024, 1.2, 1.25, 1.5, 1.8, 2, 2.048, 2.4, 2.5, 3, 3.3, 3.6, 4, 4.096, 4.5, 5, 6, 6.25, 6.4, 8, 8.192];
const SNAP = 0.005;
const SPAN_SNAP = 0.0025;
const ZERO_WITHIN = 0.01;

/** `raw` (> 0) snapped to the nearest common value within 0.5 %, else rounded to 3 significant digits. */
export function snapFullScale(raw: number): { value: number; snapped: boolean; pct: number } {
  if (!(raw > 0) || !Number.isFinite(raw)) return { value: raw, snapped: false, pct: 0 };
  const k = Math.floor(Math.log10(raw));
  let best = NaN;
  let bestRel = Infinity;
  for (let e = k - 1; e <= k + 1; e++) {
    const scale = 10 ** e;
    for (const b of COMMON_FULL_SCALES) {
      // Rounded to 12 digits so 1.25 × 10 is 12.5, not 12.500000000000002.
      const v = Number((b * scale).toPrecision(12));
      const rel = Math.abs(v - raw) / raw;
      if (rel < bestRel) {
        bestRel = rel;
        best = v;
      }
    }
  }
  if (bestRel <= SNAP) return { value: best, snapped: true, pct: (100 * (best - raw)) / raw };
  const value = Number(raw.toPrecision(3));
  return { value, snapped: false, pct: (100 * (value - raw)) / raw };
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

const denOf = (bits: number, divisor: IdealSpec['divisor']) => (divisor === 'codes' ? 2 ** bits : 2 ** bits - 1);

/**
 * The ideal line guessed from a table of levels (code → value), with every typed value used in its place: bits from
 * the code count, the LSB from the bit-0 steps (each step's ΔV over its code span, between codes `codeStep` apart
 * whose lower code is an even multiple of it), the full scale snapped, the end nearest 0 V anchored there. Null with
 * fewer than two levels or no rise.
 */
export function guessFullScale(levelsIn: ReadonlyArray<{ code: number; value: number }>, codeStep = 1, typed: IdealTyped = {}): FullScaleGuess | null {
  const lv = levelsIn.filter((l) => Number.isFinite(l.value) && Number.isFinite(l.code)).sort((a, b) => a.code - b.code);
  const L = lv.length;
  if (L < 2) return null;
  const first = lv[0];
  const last = lv[L - 1];
  const cSpan = last.code - first.code;
  if (!(cSpan > 0) || last.value === first.value) return null;
  const sign: 1 | -1 = last.value > first.value ? 1 : -1;
  const step = Math.max(1, Math.abs(Math.round(codeStep)));

  const codes = first.code >= 0 ? last.code + 1 : cSpan + 1;
  const log2 = Math.log2(codes);
  const power = Math.abs(log2 - Math.round(log2)) < 1e-9;
  const bits = typed.bits ?? Math.max(1, power ? Math.round(log2) : Math.ceil(log2));
  const bitsFrom = typed.bits !== undefined ? 'typed' : power ? 'power' : 'next';
  // Bit-0 steps: lower code an even multiple of the code step, the next level exactly one step up.
  const bit0: number[] = [];
  for (let i = 1; i < L; i++) {
    const a = lv[i - 1];
    const b = lv[i];
    if (b.code - a.code !== step || a.code % step !== 0 || ((a.code / step) % 2 + 2) % 2 !== 0) continue;
    bit0.push((sign * (b.value - a.value)) / step);
  }
  let lsbFrom: 'bit0' | 'best' | 'typed';
  let lsbV: number;
  if (bit0.length >= 2) {
    lsbFrom = 'bit0';
    lsbV = median(bit0);
  } else {
    lsbFrom = 'best';
    let mc = 0;
    let mv = 0;
    for (const l of lv) {
      mc += l.code;
      mv += l.value;
    }
    mc /= L;
    mv /= L;
    let sxx = 0;
    let sxy = 0;
    for (const l of lv) {
      sxx += (l.code - mc) ** 2;
      sxy += (l.code - mc) * (l.value - mv);
    }
    lsbV = Math.abs(sxy / sxx);
  }
  if (!(lsbV > 0)) {
    lsbFrom = 'best';
    lsbV = Math.abs(last.value - first.value) / cSpan;
  }

  // BL299: 2ⁿ − 1 as the divisor when 2ⁿ × LSB is not within 0.5 % of a round value (or the typed full scale) and
  // (2ⁿ − 1) × LSB is within 0.25 % (a DAC whose top code is the full scale); at 9 bits and more the two are within
  // 0.5 % of each other and 2ⁿ stays unless typed.
  const typedFs = typed.fullScaleV !== undefined && typed.fullScaleV !== 0 ? Math.abs(typed.fullScaleV) : null;
  const fits = (raw: number, within: number) => {
    if (typedFs !== null) return Math.abs(raw - typedFs) <= within * typedFs;
    const sn = snapFullScale(raw);
    return sn.snapped && Math.abs(sn.pct) <= 100 * within;
  };
  let divisor: IdealSpec['divisor'] = 'codes';
  let divisorFrom: 'typed' | 'codes' | 'span' = 'codes';
  if (typed.divisor !== undefined) {
    divisor = typed.divisor;
    divisorFrom = 'typed';
  } else if (!fits(lsbV * denOf(bits, 'codes'), SNAP) && fits(lsbV * denOf(bits, 'codes-1'), SPAN_SNAP)) {
    divisor = 'codes-1';
    divisorFrom = 'span';
  }
  const den = denOf(bits, divisor);
  const rawV = lsbV * den;
  let fullScaleV: number;
  let fsFrom: 'snapped' | 'rounded' | 'typed';
  let snapPct = 0;
  if (typedFs !== null) {
    fullScaleV = typedFs;
    fsFrom = 'typed';
    lsbFrom = 'typed';
  } else {
    const sn = snapFullScale(rawV);
    fullScaleV = sn.value;
    fsFrom = sn.snapped ? 'snapped' : 'rounded';
    snapPct = sn.pct;
  }
  const q0 = (sign * fullScaleV) / den;

  // Anchor: the end within 1 % FS of 0 V (the nearer when both are); else, with levels on both sides of 0 V, the
  // mid-scale code within 1 % FS of 0 V (BL299: offset-binary and two's-complement DACs); else the lowest code at its
  // measured level.
  let anchor: 'zero' | 'mid' | 'first' | 'typed' = 'first';
  let at = first;
  const near = [first, last].filter((l) => Math.abs(l.value) <= ZERO_WITHIN * fullScaleV).sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  if (near.length) {
    anchor = 'zero';
    at = near[0];
  } else if (first.value < 0 !== last.value < 0) {
    const midCode = first.code >= 0 ? 2 ** (bits - 1) : 0;
    const mid = lv.find((l) => l.code === midCode);
    if (mid && Math.abs(mid.value) <= ZERO_WITHIN * fullScaleV) {
      anchor = 'mid';
      at = mid;
    }
  }
  let zeroV = anchor === 'zero' || anchor === 'mid' ? -q0 * at.code : at.value - q0 * at.code;
  if (typed.zeroV !== undefined) {
    zeroV = typed.zeroV;
    anchor = 'typed';
  }
  return {
    bits, fullScaleV, zeroV, divisor, sign,
    reason: { key: 'levels', codes, bitsFrom, lsbFrom, bit0Steps: bit0.length, lsbV, rawV, fsFrom, snapPct, divisorFrom, anchor, anchorCode: at.code, anchorV: at.value },
  };
}

const fromOf = (typed: IdealTyped): IdealFrom => ({
  bits: typed.bits !== undefined ? 'typed' : 'assumed',
  fullScaleV: typed.fullScaleV !== undefined ? 'typed' : 'assumed',
  zeroV: typed.zeroV !== undefined ? 'typed' : 'assumed',
  divisor: typed.divisor !== undefined ? 'typed' : 'assumed',
});

/** The ideal line of a table of levels: the guess with the typed values in place; null when nothing can be guessed. */
export function resolveIdeal(levels: ReadonlyArray<{ code: number; value: number }>, codeStep: number, typed: IdealTyped = {}): ResolvedIdeal | null {
  const g = guessFullScale(levels, codeStep, typed);
  if (!g) return null;
  const auto = Object.keys(typed).length ? guessFullScale(levels, codeStep) : g;
  return { spec: { bits: g.bits, fullScaleV: g.fullScaleV, divisor: g.divisor, zeroV: g.zeroV, sign: g.sign }, from: fromOf(typed), guess: g, auto };
}

/** A typed ideal line given whole (the settings' `ideal`): every value typed. */
export function typedIdeal(spec: IdealSpec): ResolvedIdeal {
  return { spec, from: { bits: 'typed', fullScaleV: 'typed', zeroV: 'typed', divisor: 'typed' }, guess: null, auto: null };
}

/** Whether any value of the line in use is assumed. */
export const isAssumed = (r: ResolvedIdeal | null | undefined): boolean => !!r && Object.values(r.from).some((f) => f === 'assumed');

/**
 * The differential's ideal line (D22, D25) from the sides' lines and the level relation, N's code = K + s·P's code
 * (s = −1 mirror, +1 follow), in each side's own codes: P − N = zP − zN − qN·K + (qP − s·qN)·c. Its bits and divisor
 * are P's; a typed differential full scale or zero is used in place. When the slope cancels (follow with the sides
 * running the same way) the differential's own levels are guessed instead.
 */
export function resolveDiffIdeal(
  p: ResolvedIdeal, n: ResolvedIdeal, relation: { kind: 'mirror' | 'follow'; constant: number }, diffLevels: ReadonlyArray<{ code: number; value: number }>,
  codeStep: number, typed: Pick<IdealTyped, 'fullScaleV' | 'zeroV'> = {},
): ResolvedIdeal | null {
  const q = (r: ResolvedIdeal) => ((r.spec.sign ?? 1) * Math.abs(r.spec.fullScaleV)) / denOf(r.spec.bits, r.spec.divisor);
  const qP = q(p);
  const qN = q(n);
  const s = relation.kind === 'mirror' ? -1 : 1;
  const slope = qP - s * qN;
  const bits = p.spec.bits;
  const divisor = p.spec.divisor;
  const sideTyped = (f: IdealField) => p.from[f] === 'typed' && n.from[f] === 'typed';
  const from: IdealFrom = {
    bits: p.from.bits, divisor: p.from.divisor,
    fullScaleV: typed.fullScaleV !== undefined || (sideTyped('fullScaleV') && sideTyped('bits')) ? 'typed' : 'assumed',
    zeroV: typed.zeroV !== undefined || (sideTyped('zeroV') && sideTyped('fullScaleV')) ? 'typed' : 'assumed',
  };
  const auto = () => (Object.keys(typed).length ? resolveDiffIdeal(p, n, relation, diffLevels, codeStep)?.guess ?? null : null);
  if (!(Math.abs(slope) >= 0.5 * Math.abs(qP)) || !Number.isFinite(slope)) {
    const g = guessFullScale(diffLevels, codeStep, { bits, divisor, ...typed });
    if (!g) return null;
    return { spec: { bits, fullScaleV: g.fullScaleV, divisor, zeroV: g.zeroV, sign: g.sign }, from, guess: g, auto: auto() ?? g };
  }
  const sign: 1 | -1 = slope > 0 ? 1 : -1;
  const fullScaleV = typed.fullScaleV !== undefined && typed.fullScaleV !== 0 ? Math.abs(typed.fullScaleV) : Math.abs(slope) * denOf(bits, divisor);
  const zeroV = typed.zeroV ?? p.spec.zeroV - n.spec.zeroV - qN * relation.constant;
  const guess: FullScaleGuess = {
    bits, fullScaleV, zeroV, divisor, sign,
    reason: { key: 'pair', relation: relation.kind, constant: relation.constant, pFullScaleV: p.spec.fullScaleV, nFullScaleV: n.spec.fullScaleV, pZeroV: p.spec.zeroV, nZeroV: n.spec.zeroV },
  };
  return { spec: { bits, fullScaleV, divisor, zeroV, sign }, from, guess, auto: auto() ?? guess };
}

/**
 * BL245: a side's ideal line carried onto the other side's codes through the level relation, its own code = K + s·the
 * other's code (D22): L(c) = zero + q·(K + s·c), so the zero becomes zero + q·K and the slope s·q. Bits, divisor, full
 * scale and where each value comes from stay the side's own.
 */
export function idealOnCodes(r: ResolvedIdeal, s: 1 | -1, K: number): ResolvedIdeal {
  const sign = r.spec.sign ?? 1;
  const q = (sign * Math.abs(r.spec.fullScaleV)) / denOf(r.spec.bits, r.spec.divisor);
  return { ...r, spec: { ...r.spec, zeroV: r.spec.zeroV + q * K, sign: (s * sign) as 1 | -1 } };
}
