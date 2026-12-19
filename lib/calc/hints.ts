// Companion hints for the Smart Calculator engine: the related values shown under a result (Polar form, linear
// power or voltage of a level, Period and Angular frequency of a frequency, degrees ↔ radians, torque in other units,
// temperatures on the other scales, conductance ↔ resistance, and a power's sine in 50 Ω).
// Framework-free; zero external dependencies; no node:* imports.

import { cabs } from '../complex';
import {
  DIM_CONDUCTANCE, DIM_ENERGY, DIM_FREQ, DIM_POWER, DIM_RESISTANCE, DIM_TEMP, DIM_TIME, DIM_VOLTAGE,
  dimEqual,
} from './units';
import {
  type CalcValue, type FormatOptions, formatOf,
  formatPolar, formatPolarLatex, formatValueLatex, formatValueText, isComplex, makeScalar, vConvert, vDiv,
} from './value';

/** A hint's stable key: the page shows `calc.hint.<key>` in the visitor's language (`label` stays the English words). */
export type HintKey =
  | 'polar' | 'linearPower' | 'vrms50' | 'vpp50' | 'level50' | 'linearVoltage' | 'power50'
  | 'degrees' | 'radians' | 'frequency' | 'period' | 'angularFreq' | 'powerLevel' | 'voltageLevel'
  | 'newtonMetres' | 'inchPounds' | 'footPounds' | 'celsius' | 'fahrenheit' | 'kelvin'
  | 'admittance' | 'conductance' | 'impedance' | 'resistance';

/** Every hint key with its English label, in the order the hints can appear. */
export const HINT_LABELS: Readonly<Record<HintKey, string>> = {
  polar: 'Polar',
  linearPower: 'Linear power',
  vrms50: 'V rms in 50 Ω',
  vpp50: 'V pp in 50 Ω',
  level50: 'Level in 50 Ω',
  linearVoltage: 'Linear voltage',
  power50: 'Power in 50 Ω',
  degrees: 'Degrees',
  radians: 'Radians',
  frequency: 'Frequency (f)',
  period: 'Period (T)',
  angularFreq: 'Angular freq (ω)',
  powerLevel: 'Power level',
  voltageLevel: 'Voltage level',
  newtonMetres: 'Newton metres',
  inchPounds: 'Inch-pounds',
  footPounds: 'Foot-pounds',
  celsius: 'Celsius',
  fahrenheit: 'Fahrenheit',
  kelvin: 'Kelvin',
  admittance: 'Admittance (Y)',
  conductance: 'Conductance (G)',
  impedance: 'Impedance (Z)',
  resistance: 'Resistance (R)',
};

export interface CompanionHint {
  key: HintKey;
  /** The English label (harness checks, anything outside the page). */
  label: string;
  text: string;
  latex: string;
  value: CalcValue;
}

/** The reference impedance of the 50 Ω hints. */
const R50 = 50;

export function getCompanionHints(val: CalcValue, opts: FormatOptions = {}): CompanionHint[] {
  const hints: CompanionHint[] = [];
  const f = { format: formatOf(opts) };
  const push = (key: HintKey, v: CalcValue) =>
    hints.push({ key, label: HINT_LABELS[key], text: formatValueText(v, f), latex: formatValueLatex(v, f), value: v });

  /** A sine of power `watts` in 50 Ω: its rms and peak-to-peak voltage and its level in dBµV. */
  const push50 = (watts: number) => {
    if (!(watts > 0) || !Number.isFinite(watts)) return;
    const vrms = Math.sqrt(watts * R50);
    push('vrms50', makeScalar(vrms, DIM_VOLTAGE));
    push('vpp50', makeScalar(2 * Math.SQRT2 * vrms, DIM_VOLTAGE));
    push('level50', vConvert(makeScalar(vrms, DIM_VOLTAGE), 'dBuV'));
  };

  const complex = isComplex(val);
  if (complex) hints.push({ key: 'polar', label: HINT_LABELS.polar, text: formatPolar(val, f), latex: formatPolarLatex(val, f), value: val });

  if (val.logKind === 'dBm' || val.logKind === 'dBW') {
    const lin = vConvert(val, 'W');
    push('linearPower', { ...lin, unitForced: false, unitHint: undefined });
    push50(lin.re);
    return hints;
  }
  if (val.logKind === 'dBV' || val.logKind === 'dBuV') {
    const lin = vConvert(val, 'V');
    push('linearVoltage', { ...lin, unitForced: false, unitHint: undefined });
    // An RF level in dBV or dBµV is an rms voltage: the power it gives into 50 Ω.
    if (lin.re > 0) push('power50', vConvert(makeScalar((lin.re * lin.re) / R50, DIM_POWER), 'dBm'));
    return hints;
  }
  if (val.angleKind === 'rad') push('degrees', vConvert(val, 'deg'));
  else if (val.angleKind === 'deg') push('radians', vConvert(val, 'rad'));

  if (!complex && val.re > 0 && !val.dataKind) {
    if (dimEqual(val.dim, DIM_FREQ)) {
      if (val.angularFreq) {
        push('frequency', makeScalar(val.re / (2 * Math.PI), DIM_FREQ));
        push('period', makeScalar((2 * Math.PI) / val.re, DIM_TIME));
      } else {
        push('period', makeScalar(1 / val.re, DIM_TIME));
        push('angularFreq', makeScalar(2 * Math.PI * val.re, DIM_FREQ, { angularFreq: true }));
      }
    } else if (dimEqual(val.dim, DIM_TIME)) {
      push('frequency', makeScalar(1 / val.re, DIM_FREQ));
    } else if (dimEqual(val.dim, DIM_POWER)) {
      push('powerLevel', vConvert(val, 'dBm'));
      push50(val.re);
    } else if (dimEqual(val.dim, DIM_VOLTAGE)) {
      push('voltageLevel', vConvert(val, 'dBV'));
    }
  }
  if (val.torque && dimEqual(val.dim, DIM_ENERGY) && !complex) {
    const shown = val.unitForced ? val.unitHint?.symbol : undefined;
    if (shown !== undefined && !shown.endsWith('N·m') && shown !== 'm·N') push('newtonMetres', vConvert(val, 'N·m'));
    if (shown !== 'in·lbf' && shown !== 'lbf·in') push('inchPounds', vConvert(val, 'in·lbf'));
    if (shown !== 'ft·lbf' && shown !== 'lbf·ft') push('footPounds', vConvert(val, 'ft·lbf'));
  }
  if (dimEqual(val.dim, DIM_TEMP) && !complex) {
    if (val.tempKind !== 'C') push('celsius', vConvert(val, 'degC'));
    if (val.tempKind !== 'F') push('fahrenheit', vConvert(val, 'degF'));
    if (val.tempKind) push('kelvin', vConvert(val, 'K'));
  }
  if (cabs(val.re, val.im) > 0) {
    if (dimEqual(val.dim, DIM_RESISTANCE)) push(complex ? 'admittance' : 'conductance', vDiv(makeScalar(1), val));
    else if (dimEqual(val.dim, DIM_CONDUCTANCE)) push(complex ? 'impedance' : 'resistance', vDiv(makeScalar(1), val));
  }
  return hints;
}
