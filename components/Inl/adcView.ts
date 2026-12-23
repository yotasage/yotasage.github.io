/**
 * L11b: what the page shows of the ADC tests, first load part: the ADC log shown (the shared source choice when it names
 * an ADC log, else the first), its result on the Linearity section's line with bars 95 % (k = 1.96, the counts' normal
 * approximation) or u. Levels are in LSB for a histogram and in the input's unit for a stepped test (K22: of the column
 * the input was taken from). K22 (B-JS): the tiles, the reasons, notes and warnings in words are in adcTiles.ts, loaded
 * with the ADC charts (adcPart.tsx). The charts' words and figures are in adcFigure.ts (V6d).
 */
import type { AdcResult } from '../../lib/inl/adc/types';
import type { Limits } from '../../lib/inl/limits';
import type { AdcEdit, AdcLogState } from './adcRuns';
import { logColour, logName } from './logLook';
import { limitsOf } from './stageEdit';
import type { InlSession } from './useInlSession';

export interface AdcShown {
  id: string;
  name: string;
  colour: string;
  state: AdcLogState;
  result: AdcResult | null;
  /** The input column's unit (stepped) or `LSB`. */
  unit: string;
  line: 'terminal' | 'best-fit';
  /** The bar's factor: 1.96 for the 95 % interval, 1 for u. */
  k: number;
  /** K22 (BL443): the Inspector's INL and DNL limits, for the verdict. */
  limits?: Limits;
  /** K23: what was typed for this log's test, for the report and the exports. */
  edit?: AdcEdit;
}

export const adcLineOf = (x: InlSession): 'terminal' | 'best-fit' => (x.edit.stages.linearity.line === 'best' ? 'best-fit' : 'terminal');

/** Every log in an ADC mode, in the logs' order. */
export function adcShownAll(x: InlSession): AdcShown[] {
  const logs = x.logs?.logs ?? [];
  const out: AdcShown[] = [];
  const line = adcLineOf(x);
  const k = x.edit.stages.interval === '95' ? 1.96 : 1;
  const limits = limitsOf(x.edit.stages);
  for (const id of x.adc.ids) {
    const i = logs.findIndex((l) => l.id === id);
    const st = x.adc.logs[id];
    if (i < 0 || !st) continue;
    const log = logs[i];
    const result = st.payload?.result ?? null;
    const part = x.logs?.parts.find((p) => p.id === log.parts[0]);
    const unit = result?.transitions.unit === 'input' ? (st.payload?.columns?.inputUnit ?? part?.unit) || '' : 'LSB';
    out.push({ id, name: logName(x.edit, log), colour: logColour(x.edit, log, i), state: st, result, unit, line, k, limits, edit: x.edit.adc?.[id] });
  }
  return out;
}

export const adcShownOf = (all: readonly AdcShown[], chosen: string | null): AdcShown | null => all.find((a) => a.id === chosen) ?? all[0] ?? null;
