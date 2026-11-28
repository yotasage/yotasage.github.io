import type { FixedOverflowMode, FixedRoundingMode, FloatFormatId } from './types';

export interface NumFormatExample {
  id: string;
  kind: 'float' | 'fixed';
  tagKey: string;
  code: string;
  titleKey: string;
  descKey: string;
  floatConfig?: {
    format: FloatFormatId;
    input: string;
    mode?: 'decimal' | 'hex';
  };
  fixedConfig?: {
    signed: boolean;
    totalBits: number;
    fracBits: number;
    input: string;
    rounding?: FixedRoundingMode;
    overflow?: FixedOverflowMode;
  };
}

export const NUMFORMAT_EXAMPLES: readonly NumFormatExample[] = [
  {
    id: 'nf-fp32-tenth',
    kind: 'float',
    tagKey: 'nf.ex.fp32Tenth.tag',
    code: '0.1 → 0x3DCCCCCD',
    titleKey: 'nf.ex.fp32Tenth.title',
    descKey: 'nf.ex.fp32Tenth.desc',
    floatConfig: { format: 'fp32', input: '0.1', mode: 'decimal' },
  },
  {
    id: 'nf-fp32-pi',
    kind: 'float',
    tagKey: 'nf.ex.fp32Pi.tag',
    code: '0x40490FDB ≈ π',
    titleKey: 'nf.ex.fp32Pi.title',
    descKey: 'nf.ex.fp32Pi.desc',
    floatConfig: { format: 'fp32', input: '40490FDB', mode: 'hex' },
  },
  {
    id: 'nf-fp16-subnormal',
    kind: 'float',
    tagKey: 'nf.ex.fp16Subnormal.tag',
    code: '0x0001 = 2⁻²⁴',
    titleKey: 'nf.ex.fp16Subnormal.title',
    descKey: 'nf.ex.fp16Subnormal.desc',
    floatConfig: { format: 'fp16', input: '0001', mode: 'hex' },
  },
  {
    id: 'nf-fp8-e4m3',
    kind: 'float',
    tagKey: 'nf.ex.fp8E4m3.tag',
    code: '0x7E = 448 (E4M3FN)',
    titleKey: 'nf.ex.fp8E4m3.title',
    descKey: 'nf.ex.fp8E4m3.desc',
    floatConfig: { format: 'fp8-e4m3', input: '448', mode: 'decimal' },
  },
  {
    id: 'nf-q15-audio',
    kind: 'fixed',
    tagKey: 'nf.ex.q15Audio.tag',
    code: 'Q0.15: 0.7071 → 0x5A82',
    titleKey: 'nf.ex.q15Audio.title',
    descKey: 'nf.ex.q15Audio.desc',
    fixedConfig: {
      signed: true,
      totalBits: 16,
      fracBits: 15,
      input: '0.70710678',
      rounding: 'nearest-even',
      overflow: 'saturate',
    },
  },
  {
    id: 'nf-q15-16-pid',
    kind: 'fixed',
    tagKey: 'nf.ex.q1516Pid.tag',
    code: 'Q15.16: -12.345 → 0xFFF3A7AE',
    titleKey: 'nf.ex.q1516Pid.title',
    descKey: 'nf.ex.q1516Pid.desc',
    fixedConfig: {
      signed: true,
      totalBits: 32,
      fracBits: 16,
      input: '-12.345',
      rounding: 'nearest-half-up',
      overflow: 'saturate',
    },
  },
];
