/**
 * K18b (BL489): test support only, never imported by the page: a settling chart's input from a made-up profile (an
 * exponential start of a visit, a small end, NaN past offset 26 where too few visits are that long), for the unit tests
 * and the harness' check-py and check-tex cases.
 */
import { LIGHT_THEME } from '../chart/theme';
import type { AlignedResponse, SettlingProfile } from '../types';
import type { SettlingFigureInput } from './pyspec/settling';

function response(J: number, f: (j: number) => number, spread: (j: number) => number, last: number): AlignedResponse {
  const n = J + 1;
  const median = new Float64Array(n);
  const p10 = new Float64Array(n);
  const p90 = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const ok = j <= last;
    median[j] = ok ? f(j) : NaN;
    p10[j] = ok ? f(j) - spread(j) : NaN;
    p90[j] = ok ? f(j) + spread(j) * 1.3 : NaN;
  }
  return { median, p10, p90, outside: new Float64Array(n), zMedian: new Float64Array(n), visits: 120 };
}

/** The made-up profile: J = 40, τ = 2.2 readings. */
export function settlingProfileCase(): SettlingProfile {
  const J = 40;
  return {
    J,
    lead: response(J, (j) => 0.85 * Math.exp(-j / 2.2), (j) => 0.02 + 0.06 * Math.exp(-j / 3), 26),
    trail: response(J, (j) => -0.04 * Math.exp(-j / 1.2), () => 0.025, 26),
    leadRule: 5,
    trailRule: 1,
    tauReadings: 2.2,
    amplitude: 0.85,
    settleReadings: 5,
    settleS: 2.75,
    tolLsb: 0.1,
    leadTrim: 6,
    trailTrim: 2,
  };
}

/** K27c (BL591): the profile of one step: its own noisy readings (the band is the median), no fitted τ. */
export function stepProfileCase(): SettlingProfile {
  const p = settlingProfileCase();
  const own = (r: AlignedResponse, seed: number): AlignedResponse => {
    const median = Float64Array.from(r.median, (v, j) => v + 0.02 * Math.sin(seed * (j + 1) * 12.9898));
    return { ...r, median, p10: median, p90: median, visits: 1 };
  };
  return { ...p, lead: own(p.lead, 1), trail: own(p.trail, 2), tauReadings: null, leadTrim: 5, trailTrim: 1 };
}

/** The settling chart's input over the made-up profile; `shown` its offsets field, `usedTrail` apart from the lead's. */
export function settlingCase(o: { shown?: number; width?: number; height?: number; usedLead?: number; usedTrail?: number; step?: boolean } = {}): SettlingFigureInput {
  return {
    width: o.width ?? 560,
    height: o.height ?? 220,
    profile: o.step ? stepProfileCase() : settlingProfileCase(),
    usedLead: o.usedLead ?? 6,
    usedTrail: o.usedTrail ?? 3,
    theme: LIGHT_THEME,
    words: { x: 'Readings from the edge', y: 'Left of the step (%)', lead: 'start of a visit', trail: 'end of a visit' },
    trims: { suggested: 'suggested trim', used: 'trim used' },
    ...(o.shown ? { shown: o.shown } : {}),
  };
}
