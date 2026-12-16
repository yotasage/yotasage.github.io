// Deterministic synthetic engineering presets so visitors can explore every feature
// immediately (coherent ADC, non-coherent leakage, variable-step SPICE, Delta-Sigma,
// two-tone IMD/IP3, and 4-channel time-interleaved ADC). X1b-1a: this file holds their ids and meta only (the first
// load); the generators are in ./presetGen.ts, loaded by the start screen, a restore or link naming an example, and the
// Datasets section's example buttons.

export type BuiltinPresetId =
  | 'adc-12bit'
  | 'non-coherent'
  | 'variable-step'
  | 'delta-sigma'
  | 'two-tone'
  | 'interleaved-4ch';

export interface BuiltinPresetMeta {
  id: BuiltinPresetId;
  label: string;
  badge: string;
  summary: string;
}

export const BUILTIN_PRESETS: readonly BuiltinPresetMeta[] = [
  { id: 'adc-12bit', label: '12-bit ADC (Diff)', badge: '12-bit · Diff', summary: 'Coherent 12-bit differential ADC (fs = 100 MS/s, N = 8192, M = 1753)' },
  { id: 'non-coherent', label: 'Non-coherent Audio', badge: 'Leakage', summary: 'Non-integer cycles (437.37) showing spectral leakage and windowing' },
  { id: 'variable-step', label: 'SPICE Var-Step', badge: 'Resample', summary: 'Variable-timestep SPICE transient demonstrating automatic resampling' },
  { id: 'delta-sigma', label: '2nd-order ΔΣ', badge: 'ΔΣ · OSR 64', summary: '1-bit 2nd-order Delta-Sigma modulator with OSR = 64 noise shaping' },
  { id: 'two-tone', label: 'Two-Tone IMD3', badge: 'IMD · OIP3', summary: 'Two-tone amplifier linearity test for IMD2, IMD3, and OIP3' },
  { id: 'interleaved-4ch', label: '4-ch Interleaved', badge: '4-ch ILV', summary: '4-channel time-interleaved ADC with offset, gain, and timing spurs' },
];
