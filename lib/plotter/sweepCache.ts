/**
 * N2b: the envelopes the data worker's `sweepEnvelope` job made over a whole stepped trace, kept beside the data (per
 * channel array, by the runs chosen and the draw-time transform) so the scene draws the band of a trace whose envelope
 * is on in every frame and export without computing it again. The page asks for the job (with its busy note); the
 * scene only reads what is here and draws nothing until it is.
 */

import type { Envelope } from './sweep';
import type { ResolvedTrace } from './types';
import { traceValues, traceXf } from './traceData';

const ENVELOPES = new WeakMap<object, Map<string, Envelope>>();
/** Envelopes kept per channel (different run choices or transforms). */
const PER_CHANNEL = 8;

function keyOf(tr: ResolvedTrace, runs: readonly number[] | null): string {
  const t = traceXf(tr);
  return `${runs ? runs.join(',') : '*'}|${t.xOffset}|${t.gain}|${t.offset}|${tr.sweep?.runs.length ?? 0}`;
}

/** Keeps the envelope of `runs` (null: every run) of `tr` over its whole X range. */
export function rememberEnvelope(tr: ResolvedTrace, runs: readonly number[] | null, env: Envelope): void {
  const values = traceValues(tr);
  let m = ENVELOPES.get(values);
  if (!m) ENVELOPES.set(values, (m = new Map()));
  const k = keyOf(tr, runs);
  m.delete(k);
  m.set(k, env);
  if (m.size > PER_CHANNEL) m.delete(m.keys().next().value as string);
}

/** The kept envelope of `runs` (null: every run) of `tr`, or null. */
export function envelopeOf(tr: ResolvedTrace, runs: readonly number[] | null): Envelope | null {
  return ENVELOPES.get(traceValues(tr))?.get(keyOf(tr, runs)) ?? null;
}
