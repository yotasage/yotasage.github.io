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
  type CalcValue, type FormatOptions,
  formatPolar, formatPolarLatex, formatValueLatex, formatValueText, isComplex, makeScalar, vConvert, vDiv,
} from './value';

export interface CompanionHint {
  label: string;
  text: string;
  latex: string;
  value: CalcValue;
}

/** The reference impedance of the 50 Ω hints. */
const R50 = 50;

export function getCompanionHints(val: CalcValue, opts: FormatOptions = {}): CompanionHint[] {
  const hints: CompanionHint[] = [];
  const d = opts.digits ?? 6;
  const push = (label: string, v: CalcValue) =>
    hints.push({ label, text: formatValueText(v, { digits: d }), latex: formatValueLatex(v, { digits: d }), value: v });

  /** A sine of power `watts` in 50 Ω: its rms and peak-to-peak voltage and its level in dBµV. */
  const push50 = (watts: number) => {
    if (!(watts > 0) || !Number.isFinite(watts)) return;
    const vrms = Math.sqrt(watts * R50);
    push('V rms in 50 Ω', makeScalar(vrms, DIM_VOLTAGE));
    push('V pp in 50 Ω', makeScalar(2 * Math.SQRT2 * vrms, DIM_VOLTAGE));
    push('Level in 50 Ω', vConvert(makeScalar(vrms, DIM_VOLTAGE), 'dBuV'));
  };

  const complex = isComplex(val);
  if (complex) hints.push({ label: 'Polar', text: formatPolar(val, { digits: d }), latex: formatPolarLatex(val, { digits: d }), value: val });

  if (val.logKind === 'dBm' || val.logKind === 'dBW') {
    const lin = vConvert(val, 'W');
    push('Linear power', { ...lin, unitForced: false, unitHint: undefined });
    push50(lin.re);
    return hints;
  }
  if (val.logKind === 'dBV' || val.logKind === 'dBuV') {
    const lin = vConvert(val, 'V');
    push('Linear voltage', { ...lin, unitForced: false, unitHint: undefined });
    // An RF level in dBV or dBµV is an rms voltage: the power it gives into 50 Ω.
    if (lin.re > 0) push('Power in 50 Ω', vConvert(makeScalar((lin.re * lin.re) / R50, DIM_POWER), 'dBm'));
    return hints;
  }
  if (val.angleKind === 'rad') push('Degrees', vConvert(val, 'deg'));
  else if (val.angleKind === 'deg') push('Radians', vConvert(val, 'rad'));

  if (!complex && val.re > 0 && !val.dataKind) {
    if (dimEqual(val.dim, DIM_FREQ)) {
      if (val.angularFreq) {
        push('Frequency (f)', makeScalar(val.re / (2 * Math.PI), DIM_FREQ));
        push('Period (T)', makeScalar((2 * Math.PI) / val.re, DIM_TIME));
      } else {
        push('Period (T)', makeScalar(1 / val.re, DIM_TIME));
        push('Angular freq (ω)', makeScalar(2 * Math.PI * val.re, DIM_FREQ, { angularFreq: true }));
      }
    } else if (dimEqual(val.dim, DIM_TIME)) {
      push('Frequency (f)', makeScalar(1 / val.re, DIM_FREQ));
    } else if (dimEqual(val.dim, DIM_POWER)) {
      push('Power level', vConvert(val, 'dBm'));
      push50(val.re);
    } else if (dimEqual(val.dim, DIM_VOLTAGE)) {
      push('Voltage level', vConvert(val, 'dBV'));
    }
  }
  if (val.torque && dimEqual(val.dim, DIM_ENERGY) && !complex) {
    const shown = val.unitForced ? val.unitHint?.symbol : undefined;
    if (shown !== undefined && !shown.endsWith('N·m') && shown !== 'm·N') push('Newton metres', vConvert(val, 'N·m'));
    if (shown !== 'in·lbf' && shown !== 'lbf·in') push('Inch-pounds', vConvert(val, 'in·lbf'));
    if (shown !== 'ft·lbf' && shown !== 'lbf·ft') push('Foot-pounds', vConvert(val, 'ft·lbf'));
  }
  if (dimEqual(val.dim, DIM_TEMP) && !complex) {
    if (val.tempKind !== 'C') push('Celsius', vConvert(val, 'degC'));
    if (val.tempKind !== 'F') push('Fahrenheit', vConvert(val, 'degF'));
    if (val.tempKind) push('Kelvin', vConvert(val, 'K'));
  }
  if (cabs(val.re, val.im) > 0) {
    if (dimEqual(val.dim, DIM_RESISTANCE)) push(complex ? 'Admittance (Y)' : 'Conductance (G)', vDiv(makeScalar(1), val));
    else if (dimEqual(val.dim, DIM_CONDUCTANCE)) push(complex ? 'Impedance (Z)' : 'Resistance (R)', vDiv(makeScalar(1), val));
  }
  return hints;
}
