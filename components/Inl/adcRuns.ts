/**
 * L11b: the ADC tests on the page (lib/inl/adc through the core's `adc` request). Each analysed log (not one another
 * log uses as reference, code or auxiliary log) is asked about with its selection and the typed mode and input of
 * `InlEditState.adc`; the core detects the mode from the log's own column (D26: a linked code log is sent only when
 * the stepped test is chosen, so a DAC log with a code log stays a DAC staircase) and keeps one result per log. A log
 * whose mode (typed, else detected) is an ADC test is left out of the DAC analysis and its pair candidates.
 */
import type { AdcPayload, AdcRequestSettings } from '../../lib/inl/adc/analyse';
import type { AdcInput, InlMode } from '../../lib/inl/adc/types';
import type { AdcMore } from '../../lib/inl/adc/more';
import type { Selection } from '../../lib/inl/types';
import type { InlClient } from '../../lib/inl/worker/client';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { linkedLogs } from './links';
import type { InlEditState } from './useInlSession';

/** The typed test of a log (null: automatic). */
export interface AdcEdit {
  mode: InlMode | null;
  input: AdcInput | null;
  /** K21: the test's other typed settings (lib/inl/adc/more.ts); absent when none is typed. */
  more?: AdcMore;
}

export const NO_ADC_EDIT: AdcEdit = { mode: null, input: null };
export const INL_MODES: readonly InlMode[] = ['dac-staircase', 'adc-histogram', 'adc-stepped'];

/** One log's ADC request and what came back. */
export interface AdcLogState {
  payload: AdcPayload | null;
  /** The core's message, or `need-code` (stepped chosen without a code log). */
  error: string | null;
  /** The mode used: typed, else detected (null while nothing is known). */
  mode: InlMode | null;
  typed: boolean;
}

export interface AdcState {
  logs: Record<string, AdcLogState>;
  /** The logs whose mode is an ADC test, in the logs' order. */
  ids: string[];
}

export const NO_ADC: AdcState = { logs: {}, ids: [] };

export const adcEditOf = (edit: InlEditState, log: string): AdcEdit => edit.adc?.[log] ?? NO_ADC_EDIT;
export const isAdcMode = (m: InlMode | null | undefined): boolean => m === 'adc-histogram' || m === 'adc-stepped';

/** The log's selection as the DAC analysis gets it (settingsFor), for the ADC test. */
export function selectionOf(edit: InlEditState, log: string): Partial<Selection> {
  const s: Partial<Selection> = {};
  const sel = edit.selections[log];
  if (sel?.fromMs != null) s.fromMs = sel.fromMs;
  if (sel?.toMs != null) s.toMs = sel.toMs;
  if (sel?.exclusions.length) s.exclusions = sel.exclusions.map(([a, b]): [number, number] => [a, b]);
  if (edit.flagsIn) s.flagMask = 0;
  return s;
}

/** The `adc` request of a log, or null when the stepped test is chosen without a code log. */
export function adcRequestOf(edit: InlEditState, log: string): AdcRequestSettings | null {
  const a = adcEditOf(edit, log);
  const codeLog = edit.links?.[log]?.codeLog ?? null;
  const req: AdcRequestSettings = { mode: a.mode === 'adc-histogram' ? 'histogram' : a.mode === 'adc-stepped' ? 'stepped' : 'auto', input: a.input ?? 'auto', selection: selectionOf(edit, log), ...a.more };
  if (a.mode === 'adc-stepped') {
    if (!codeLog && !a.more?.columns) return null;
    req.codes = codeLog ? { log: codeLog, clock: null } : null;
  } else req.codes = null;
  return req;
}

/** Asks the core about every analysed log in turn; a failed request is that log's error, the others go on. */
export async function runAdc(c: InlClient, edit: InlEditState, list: readonly LogInfo[], before: AdcState): Promise<AdcState> {
  const ids = new Set(list.map((l) => l.id));
  const used = linkedLogs(edit.links, ids);
  const out: AdcState = { logs: {}, ids: [] };
  for (const l of list) {
    if (used.has(l.id)) continue;
    const a = adcEditOf(edit, l.id);
    const req = adcRequestOf(edit, l.id);
    let st: AdcLogState;
    if (!req) st = { payload: null, error: 'need-code', mode: a.mode, typed: true };
    else {
      try {
        const payload = await c.adc(l.id, req).result;
        st = { payload, error: null, mode: a.mode ?? payload.detected.mode, typed: a.mode !== null };
      } catch (e) {
        const kept = before.logs[l.id]?.payload ?? null;
        st = { payload: null, error: e instanceof Error ? e.message : String(e), mode: a.mode ?? kept?.detected.mode ?? null, typed: a.mode !== null };
      }
    }
    out.logs[l.id] = st;
    if (isAdcMode(st.mode)) out.ids.push(l.id);
  }
  return out;
}

export const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
