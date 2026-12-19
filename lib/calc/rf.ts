// RF helpers for the Smart Calculator engine: reflection coefficient, VSWR, return loss and mismatch loss
// (`gamma`, `vswr`, `rl`, `ml`, `vswr2gamma`). Framework-free; zero external dependencies; no node:* imports.

import { cabs } from '../complex';
import { DIM_RESISTANCE, DIM_ZERO, dimEqual, dimIsZero } from './units';
import { CalcError, type CalcValue, makeScalar } from './value';

/** |Γ| this close to 1 counts as total reflection (VSWR and mismatch loss are infinite there). */
const UNIT_EPS = 1e-12;

const nz = (x: number): number => (x === 0 ? 0 : x);

/** True for a plain number: no dimension and no level, angle or data tag. */
const isPlain = (v: CalcValue): boolean =>
  dimIsZero(v.dim) && !v.logKind && !v.dataKind && !v.angleKind && !v.tempKind;

/** An impedance in ohms: a value in Ω (real or complex), or a plain number read as ohms. */
function ohms(v: CalcValue, what: string): { re: number; im: number } {
  if (isPlain(v)) return { re: v.re, im: v.im };
  if (dimEqual(v.dim, DIM_RESISTANCE) && !v.logKind && !v.tempKind) return { re: v.re, im: v.im };
  throw new CalcError(`gamma() needs ${what} as an impedance in Ω (or a plain number of ohms)`);
}

/** |Γ| of a reflection coefficient: a plain real or complex number (or a percentage). */
function gammaMagnitude(g: CalcValue, op: string): number {
  if (!isPlain(g)) throw new CalcError(`${op} needs a reflection coefficient Γ, a plain number such as 0.2 or gamma(75 Ohm)`);
  return cabs(g.re, g.im);
}

/** Reflection coefficient Γ = (Z − Z0)/(Z + Z0); Z0 defaults to 50 Ω. A plain number is read as ohms. */
export function vGamma(z: CalcValue, z0?: CalcValue): CalcValue {
  const a = ohms(z, 'Z');
  const b = z0 ? ohms(z0, 'Z0') : { re: 50, im: 0 };
  const nRe = a.re - b.re, nIm = a.im - b.im;
  const dRe = a.re + b.re, dIm = a.im + b.im;
  const den = dRe * dRe + dIm * dIm;
  if (den === 0) throw new CalcError('gamma() is undefined when Z = −Z0');
  const re = (nRe * dRe + nIm * dIm) / den;
  const im = (nIm * dRe - nRe * dIm) / den;
  // Drop rounding noise in a part that is tiny next to the other (a real load gives a real Γ).
  const m = Math.max(Math.abs(re), Math.abs(im));
  return {
    re: nz(Math.abs(re) <= 1e-15 * m ? 0 : re),
    im: nz(Math.abs(im) <= 1e-15 * m ? 0 : im),
    dim: DIM_ZERO,
  };
}

/** VSWR = (1 + |Γ|)/(1 − |Γ|), for |Γ| < 1. */
export function vVswr(g: CalcValue): CalcValue {
  const m = gammaMagnitude(g, 'vswr()');
  if (m > 1 + UNIT_EPS) throw new CalcError(`vswr() needs |Γ| ≤ 1 (got |Γ| = ${m}); a passive load reflects at most all of the wave`);
  if (m >= 1 - UNIT_EPS) throw new CalcError('vswr() is infinite for |Γ| = 1 (total reflection: an open, a short or a pure reactance)');
  return makeScalar((1 + m) / (1 - m));
}

/** |Γ| = (S − 1)/(S + 1) of a VSWR S ≥ 1. */
export function vVswrToGamma(s: CalcValue): CalcValue {
  if (!isPlain(s)) throw new CalcError('vswr2gamma() needs a VSWR, a plain number of at least 1');
  if (cabs(s.re, s.im) > 0 && Math.abs(s.im) > 1e-14 * Math.abs(s.re)) throw new CalcError('vswr2gamma() needs a real VSWR');
  if (!(s.re >= 1)) throw new CalcError(`vswr2gamma() needs a VSWR of at least 1 (got ${s.re})`);
  if (!Number.isFinite(s.re)) return makeScalar(1);
  return makeScalar((s.re - 1) / (s.re + 1));
}

/** Return loss RL = −20·log10|Γ| in dB. */
export function vReturnLoss(g: CalcValue): CalcValue {
  const m = gammaMagnitude(g, 'rl()');
  if (m === 0) throw new CalcError('rl() is infinite for Γ = 0 (a perfect match)');
  return { re: nz(-20 * Math.log10(m)), im: 0, dim: DIM_ZERO, logKind: 'dB' };
}

/** Mismatch loss ML = −10·log10(1 − |Γ|²) in dB, for |Γ| < 1. */
export function vMismatchLoss(g: CalcValue): CalcValue {
  const m = gammaMagnitude(g, 'ml()');
  if (m >= 1 - UNIT_EPS) throw new CalcError(`ml() needs |Γ| < 1 (got |Γ| = ${m}); no power reaches the load at |Γ| = 1`);
  // log1p keeps full precision for a small |Γ| (ml(0.001) = 4.3e−6 dB).
  return { re: nz((-10 / Math.LN10) * Math.log1p(-m * m)), im: 0, dim: DIM_ZERO, logKind: 'dB' };
}
