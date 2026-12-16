// U4c-1 (P18, D37): the one setting that fixes what a check found, for the Checks list's button. A fix is offered only
// where that setting clears the check by the check's own rule (lib/fft/metrics/report.ts; nothing it measures or its
// thresholds change); every other check says in words what to look at instead (`fft.look.<id>`). The record length
// with whole cycles (the coherence home's "Snap to integer cycles" and the fix of C1 and C10) is worked out here too,
// so the button and the home give the same N.
import type { AnalysisResult, CheckResult, Setup, SignalDef } from './types';
import { FFT_N } from '../dsp/limits';
import { nearestCoherent } from './dsp/coherent';

/** What a fix changes; its words are `fft.fix.<id>`. */
export type FixId = 'coherent' | 'window-auto' | 'harmonics' | 'offset' | 'two-tone' | 'zoom' | 'band-clear' | 'band-widen';

export interface CheckFix {
  id: FixId;
  /** The setup fields it sets (a whole `conventions` object when it changes one convention). */
  setup?: Partial<Setup>;
  /** The signal fields it sets. */
  signal?: Partial<SignalDef>;
}

/** What a fix is worked out from: the analysis, the setup and signal in use, and the rows of the analysed dataset. */
export interface FixContext {
  result: AnalysisResult;
  setup: Setup;
  signal: SignalDef;
  rows: number;
}

/** The rate the analysis ran at: the resampling's target when the record was resampled, else fs. */
export function analysisFs(result: AnalysisResult): number {
  return result.resample?.applied ? result.resample.targetFs : result.setup.fs;
}

/** The samples N may take from Start on (the resampled record's when it was resampled), within the transform's limit. */
function longestN(ctx: FixContext): number {
  const r = ctx.result;
  const rows = r.resample?.applied ? Math.min(ctx.rows, r.resample.resampledSamples) : ctx.rows;
  return Math.max(FFT_N.min, Math.min(FFT_N.max, rows - Math.max(0, Math.floor(ctx.setup.start))));
}

/**
 * The tone's frequency in cycles per sample and the largest error in cycles a new record may leave and still be
 * coherent by D7's rule (lib/dsp/estimate.ts): the rectangular window's leakage (πδ)²/3 under 1 % of the noise, or the
 * offset within 3σ, σ² = 3·ENBW/(π²·SNR·N); the SNR is taken back from the analysis's σ. Half of that, so a new
 * estimate of f0 still passes; at most 1e-3 (the Coherent setup's own tolerance).
 */
function toneAndTol(r: AnalysisResult): { ratio: number; tol: number } | null {
  const n1 = r.conditions.transformN;
  const ratio = r.tone.cycles / n1;
  if (!(ratio > 0) || !(ratio < 0.5) || !Number.isFinite(ratio)) return null;
  const sigma = r.conditions.tone.sigmaDeltaBins;
  const enbw = r.conditions.enbwBins > 0 ? r.conditions.enbwBins : 1;
  const snr = sigma > 0 && Number.isFinite(sigma) ? (3 * enbw) / (Math.PI * Math.PI * sigma * sigma * n1) : 1e30;
  const byLeak = Math.sqrt(0.03 / snr) / Math.PI;
  const byOffset = 3 * Math.sqrt(3 / (Math.PI * Math.PI * snr * n1));
  return { ratio, tol: Math.max(1e-12, Math.min(1e-3, 0.5 * Math.max(byLeak, byOffset))) };
}

/**
 * The record length nearest N that holds whole cycles of the found tone within D7's tolerance (coprime when it can),
 * from N/2 up to the samples there are; null when there is none or N already is one.
 */
export function coherentN(ctx: FixContext): number | null {
  const tt = toneAndTol(ctx.result);
  if (!tt) return null;
  const n = Math.floor(ctx.setup.n);
  const maxN = longestN(ctx);
  const minN = Math.max(FFT_N.min, Math.ceil(n / 2));
  if (minN > maxN) return null;
  const s = nearestCoherent({ n: Math.min(n, maxN) }, { fs: 1, f0: tt.ratio, maxN, minN, tol: tt.tol });
  return s && s.n !== n ? s.n : null;
}

/**
 * "Snap to integer cycles": coherentN, else N for the nearest whole number of cycles at the current length (the
 * record may then still leak when f0/fs is not a ratio of small numbers). Null when there is no tone to snap to.
 */
export function snapN(ctx: FixContext): number | null {
  const exact = coherentN(ctx);
  if (exact !== null) return exact;
  const tt = toneAndTol(ctx.result);
  if (!tt) return null;
  const cycles = Math.max(1, Math.round(tt.ratio * ctx.setup.n));
  return Math.max(FFT_N.min, Math.min(longestN(ctx), Math.round(cycles / tt.ratio)));
}

/** The fix of C1 and C10 when the window is Auto: a coherent N (DFT and CZT; a Welch segment is not the record). */
function coherentFix(ctx: FixContext): CheckFix | null {
  if (ctx.setup.estimator === 'welch') return null;
  const n = coherentN(ctx);
  return n === null ? null : { id: 'coherent', setup: { n } };
}

/** The one setting that clears `check`, or null when no single setting does (the check then says what to look at). */
export function checkFix(check: CheckResult, ctx: FixContext): CheckFix | null {
  const { result: r, setup, signal } = ctx;
  switch (check.id) {
    case 'C1':
      return coherentFix(ctx);
    case 'C10':
      // A typed window: Auto picks one whose leakage stays under the noise (D8); Auto already: a coherent record.
      return r.conditions.windowReason.id === 'fixed' ? { id: 'window-auto', setup: { window: 'auto' } } : coherentFix(ctx);
    case 'C5': {
      // Count the harmonics up to the one before the first that overlaps (H2 at least); lower ones never overlap a
      // higher one, so none is left out after. U7h-2 (D45): on two tones the list holds the products m·f₁ + n·f₂ by order
      // (|m| + |n|), each left out when it falls on a tone or an earlier product: the same rule clears them all.
      let first = Infinity;
      for (const h of r.harmonics) if (h.leftOut === 'overlap' && h.order < first) first = h.order;
      const k = first - 1;
      if (!Number.isFinite(k) || k < 2 || k >= setup.conventions.harmonicsCount) return null;
      return { id: 'harmonics', setup: { conventions: { ...setup.conventions, harmonicsCount: k } } };
    }
    case 'C6': {
      // The DC taken off by Offset (the samples are gain·x + offset), to six significant figures.
      const mean = r.stats.mean;
      if (!Number.isFinite(mean) || mean === 0) return null;
      const offset = Number((signal.offset - mean).toPrecision(6));
      return offset === signal.offset ? null : { id: 'offset', signal: { offset } };
    }
    case 'C8':
      // Two tones measured as two (not a weak tone, which no setting makes stronger).
      return check.params.reason === 'multitone' && Number(check.params.marginDb) >= 10 && !setup.twoToneMode
        ? { id: 'two-tone', setup: { twoToneMode: true } }
        : null;
    case 'C13': {
      // The zoom's upper end down to fs/2 when only it reaches past (a range wholly past fs/2 needs both ends typed).
      if (setup.estimator !== 'czt') return null;
      const nyq = analysisFs(r) / 2;
      const f1 = setup.cztF1;
      if (setup.cztF2 === null || !(setup.cztF2 > nyq) || (f1 !== null && !(f1 < nyq))) return null;
      return { id: 'zoom', setup: { cztF2: nyq } };
    }
    default:
      return null;
  }
}

/**
 * Every fix of `check`: checkFix's one, or for C16 (U7e: the band leaves out the strongest tone) two, each one setting
 * that clears it by its rule: no band, or the band widened to the tone (the engine's `wideLo`, `wideHi`).
 */
export function checkFixes(check: CheckResult, ctx: FixContext): CheckFix[] {
  if (check.id === 'C16') {
    const w: [number, number] = [Number(check.params.wideLo), Number(check.params.wideHi)];
    return [{ id: 'band-clear', setup: { band: null } }, ...(w[1] > w[0] ? [{ id: 'band-widen' as const, setup: { band: w } }] : [])];
  }
  const f = checkFix(check, ctx);
  return f ? [f] : [];
}
