// K24c (tests and the harness): two DACs measured at the same time, four logs A, B (the first DAC's P and N) and C, D
// (the second's), with other codes' errors, step sizes and dwell, each pair with a clock of its own.
import { synthPair, synthPart, type SynthLog, type SynthLogSpec } from './synth';
import type { Part } from './types';

/** The runs' dwells differ a little, so a short stretch fits its pair at one offset only; `even` makes them equal. */
export function twoDacs(dwell = 60, even = false): { logs: SynthLog[]; parts: Part[] } {
  const dac = (name: string, n: string, seed: number, lsbV: number, startMs: number, len: number) => {
    const p: SynthLogSpec = {
      name, seed, startMs, intervalMs: 1000, noise: { whiteV: 2e-5, ppm: 0, flickerV: 0 }, settleTauS: 0.2, transitional: 0,
      dac: { codes: 16, zeroV: 0, lsbV, randomLsb: 0.1, seed: seed + 1 },
      steps: ([1, -1, 1, -1] as const).map((dir, k) => ({ kind: 'run' as const, dir, dwell: len + (even ? 0 : [0, 4, -2, 3][k]) })),
    };
    const r = synthPair({ p, n: { name: n, seed: seed + 5, dac: { codes: 16, zeroV: 0, lsbV, randomLsb: 0.1, seed: seed + 6 }, runShifts: [] }, cmV: 16 * lsbV, corr: 0 });
    return [r.p, r.n];
  };
  const logs = [...dac('A', 'B', 3, 0.05, Date.UTC(2026, 11, 1, 8), dwell), ...dac('C', 'D', 41, 0.08, Date.UTC(2026, 11, 1, 8, 1), dwell + 6)];
  return { logs, parts: logs.map((l) => synthPart(l.truth)) };
}
