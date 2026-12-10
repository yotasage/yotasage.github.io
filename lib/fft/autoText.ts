// X2d-1 (docs/fft/notes-X2d-1.md): what the page writes of the automatic choices (./autoChoices.ts). `autoText` fills
// in a choice's words with its numbers formatted (hertz with an SI prefix, β as the window's own name writes it, dB to
// one decimal, counts grouped), `backChoices` lists the choices the visitor owns now, whose Back to Auto would change
// something (the palette's "… back to Auto" rows), and `SETUP_HOME` says where in Setup a chip's "Show in Setup" goes.
// Framework-free and off the first load: the chips (components/Fft/AutoChips.tsx) and the palette's chunk load it.
import { autoDoc, type AutoChoice, type AutoId, type AutoWords } from './autoChoices';
import { fmtDb, fmtNumber, fmtSi, fmtSig } from './format';
import type { FftDoc } from './state/doc';
import type { Setup } from './types';

type T = (key: string, params?: Record<string, string | number>) => string;

const HZ = new Set(['hz', 'from', 'to']);
const DB = new Set(['sidelobe', 'leakage', 'margin']);

/** A choice's parameters as the page writes them: hertz with a prefix, β as the window's name, dB at one decimal, counts grouped. */
export function autoParams(params: AutoWords['params']): Record<string, string> | undefined {
  if (!params) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== 'number') out[k] = v;
    else if (HZ.has(k)) out[k] = fmtSi(v, 'Hz', 6);
    else if (k === 'beta') out[k] = fmtSig(Number(v.toFixed(1)), 6);
    else if (DB.has(k)) out[k] = fmtDb(v, 1, '');
    else out[k] = fmtNumber(v);
  }
  return out;
}

/** A choice's words (its value or its reason) in the page's language with its numbers formatted. */
export const autoText = (w: AutoWords, t: T): string => t(w.key, autoParams(w.params));

/** The setup fields of each choice that has any (the signal has none), as autoChoices lists them. */
export const AUTO_FIELDS: Readonly<Record<Exclude<AutoId, 'signal'>, readonly (keyof Setup)[]>> = {
  window: ['window'],
  estimator: ['estimator', 'welchSegments'],
  fs: ['fs'],
  n: ['n'],
  start: ['start'],
  fullScale: ['fullScale'],
  bits: ['bits'],
  band: ['band'],
  twoTone: ['twoToneMode'],
  channels: ['interleaveChannels'],
  f0: ['f0Hint'],
  czt: ['cztF1', 'cztF2'],
};

/** The choices the visitor holds as their own now: Back to Auto would change their value or their ownership. */
export function backChoices(doc: FftDoc): Pick<AutoChoice, 'id' | 'fields'>[] {
  const out: Pick<AutoChoice, 'id' | 'fields'>[] = [];
  for (const [id, fields] of Object.entries(AUTO_FIELDS) as [Exclude<AutoId, 'signal'>, readonly (keyof Setup)[]][]) {
    if (autoDoc(doc, fields) !== doc) out.push({ id, fields });
  }
  return out;
}

/** Where a chip's choice lives in Setup: its section and its field (a selector). */
export const SETUP_HOME: Partial<Record<AutoId, { section: 'window' | 'estimator' | 'record'; field: string }>> = {
  window: { section: 'window', field: '[data-testid=fft-window]' },
  estimator: { section: 'estimator', field: '[data-testid=fft-est]' },
  fs: { section: 'record', field: '#fft-fs' },
};
