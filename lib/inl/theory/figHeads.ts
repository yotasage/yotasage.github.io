/**
 * T4 (phase 9, D72): what a theory figure's placeholder needs to take the figure's final size before the figure's lazy
 * chunk is there (components/Inl/theoryFig/LazyFig.tsx): the numbers its caption, panel titles and slider words show
 * (each rounded to its decimals), its panels' title keys, and for a slider its range, first position and readouts.
 * Written from the figures' own data and checked against it by figHeads.test.ts, which prints the whole table to paste
 * here when a figure's data or words change (`FIG_HEADS_PRINT=1`).
 */
import type { FigValue } from './frame';

export interface FigHead {
  values: Readonly<Record<string, FigValue>>;
  /** Each panel's title key, when the figure's panels have titles. */
  titles?: readonly string[];
  /** A slider: its range and first position, and its readouts' word keys in order (`good` for the class of a state). */
  slider?: { min: number; max: number; step: number; value: number; out: readonly (readonly [string] | readonly [string, 'good'])[] };
}

export const FIG_HEADS: Readonly<Record<string, FigHead>> = {
  anatomy: { values: { step: { v: 1.35, d: 2 }, dnl: { v: 0.35, d: 2, plus: true }, inl: { v: 0.55, d: 2, plus: true } } },
  lines: { values: { endMax: { v: 0.55, d: 2, few: true }, bestMax: { v: 0.31, d: 2, few: true } }, titles: ['titleA', 'titleB'] },
  sum: { values: { delta: { v: 0, d: 2, plus: true }, maxDnl: { v: 0.35, d: 2 }, maxDnlAt: { v: 4, d: 0 }, maxInl: { v: 0.55, d: 2 }, maxInlAt: { v: 4, d: 0 }, rmsDnl: { v: 0.22, d: 2 } }, slider: { min: -1.6, max: 1, step: 0.05, value: 0, out: [['readout'], ['mono', 'good']] } },
  offsetGain: { values: { offsetLsb: { v: 0.6, d: 2, few: true, plus: true }, span: { v: 8, d: 1, few: true, plus: true } } },
  nonMono: { values: { step: { v: -0.4, d: 2, plus: true }, at: { v: 5, d: 0 }, dnl: { v: -1.4, d: 2, plus: true }, lsbB: { v: -1, d: 2, few: true }, maxDnlB: { v: 0.15, d: 2 } }, titles: ['titleA', 'titleB'] },
  visits: { values: { settling: { v: 3, d: 0 }, visits: { v: 3, d: 0 }, readings: { v: 27, d: 0 }, pooled: { v: 2.359, d: 3 }, halfWidth: { v: 0.08, d: 3 } }, titles: ['titleA', 'titleB'] },
  runTerm: { values: { codes: { v: 5, d: 0 }, runs: { v: 3, d: 0 }, narrowCovers: { v: 0, d: 0 }, wideCovers: { v: 5, d: 0 } } },
  topBit: { values: { top: { v: 0.85, d: 2, plus: true }, at: { v: 32, d: 0 }, slope: { v: 1.26, d: 2, plus: true }, others: { v: 0.01, d: 2 } }, titles: ['titleA', 'titleB'] },
  weights: { values: { w0: { v: 1.08, d: 2 }, w1: { v: 1.94, d: 2 }, w2: { v: 4.1, d: 2 }, v7: { v: 7.12, d: 2 } } },
  carry: { values: { topBit: { v: -0.45, d: 2, plus: true }, dnl8: { v: -0.3, d: 2, plus: true }, dnl4: { v: -0.04, d: 2, plus: true } } },
  allan: { values: { n: { v: 4096, d: 0 }, sigma: { v: 30, d: 0 }, minAdev: { v: 6.3, d: 1 }, minM: { v: 45, d: 0 }, ratioMax: { v: 16.2, d: 1 }, ratioMaxM: { v: 1024, d: 0 } }, titles: ['titleA', 'titleB'] },
  ramp: { values: { missing: { v: 11, d: 0 }, wide: { v: 24, d: 0 }, n: { v: 10000, d: 0 }, maxDnl: { v: 0.44, d: 2 }, maxDnlAt: { v: 24, d: 0 }, trueMaxDnl: { v: 0.5, d: 2 }, maxErr: { v: 0.13, d: 2 }, beta99: { v: 0.15, d: 2 } }, titles: ['titleA', 'titleB'], slider: { min: 0, max: 6, step: 1, value: 2, out: [['readout']] } },
  sine: { values: { n: { v: 100000, d: 0 }, amp: { v: 33.5, d: 1 }, centre: { v: 31.8, d: 1 }, over: { v: 2.7, d: 1 }, mid: { v: 946, d: 0 } }, titles: ['titleA', 'titleB'] },
  stepped: { values: { sigma: { v: 0.25, d: 2 }, step: { v: 0.05, d: 2 }, perStep: { v: 40, d: 0 }, k: { v: 8, d: 0 }, tk: { v: 7.85, d: 2 }, tTrue: { v: 7.84, d: 2 } } },
  dacAdc: { values: { k: { v: 5, d: 0 }, v: { v: 4.94, d: 2 }, t3: { v: 2.6, d: 2 } }, titles: ['titleA', 'titleB'] },
  blocks: { values: { n: { v: 240, d: 0 }, blocks: { v: 15, d: 0 }, b: { v: 16, d: 0 }, ratioW: { v: 1, d: 1 }, ratioS: { v: 1.6, d: 1 } } },
  normalise: { values: { offset: { v: 0.3, d: 1 }, gain: { v: 4, d: 0 }, maxA: { v: 0.27, d: 2 }, maxB: { v: 0.01, d: 2 } }, titles: ['titleA', 'titleB'] },
  drift: { values: { bits: { v: 4, d: 0 }, runs: { v: 4, d: 0 }, hours: { v: 2.9, d: 1 }, visits: { v: 64, d: 0 }, dO: { v: 2, d: 0 }, dG: { v: 1, d: 0 }, outer: { v: 4, d: 0 }, gTop: { v: 89, d: 0 }, tRef: { v: 1.47, d: 2 }, before: { v: 52.5, d: 1 }, after: { v: 13.6, d: 1 } }, titles: ['titleA', 'titleB'] },
  resolution: { values: { sigma: { v: 30, d: 0 }, span: { v: 6.25, d: 2 }, bits: { v: 17.7, d: 1 }, factor: { v: 6.6, d: 1 }, nfBits: { v: 14.9, d: 1 } } },
  bit0: { values: { bits: { v: 6, d: 0 }, fs: { v: 6.25, d: 2 }, n0: { v: 32, d: 0 }, q0: { v: 97.8, d: 1 }, raw: { v: 6.26, d: 2 }, pct: { v: 0.2, d: 1 } } },
  lsbDef: { values: { bits: { v: 2, d: 0 }, n: { v: 4, d: 0 }, qA: { v: 0.25, d: 2 }, qB: { v: 0.333, d: 3 } }, titles: ['titleA', 'titleB'] },
};
