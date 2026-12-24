/**
 * BL766: why a send to the FFT tool could not be prepared, as a code with its values beside the English sentence, so that
 * the page that asked can say it in the visitor's language (the plotter: `plotter.send.why.*`, lib/ui/i18n/plotterSend.ts,
 * whose English is these sentences word for word, which sendWhy.test.ts checks).
 */
export const HANDOFF_WHY = {
  tooManyTraces: 'A send takes at most {max} traces.',
  noSamples: 'The range holds no samples.',
  fewSamples: 'The range holds {n} samples; the FFT needs at least {min}.',
  fewIn: '{trace} has fewer than 2 samples in the range.',
  noOverlap: 'The traces do not overlap in X.',
  fewShared: 'The traces share {n} samples of X; the FFT needs at least {min}.',
  noExtent: 'The range has no extent in X.',
  tooLong: 'The range holds {n} samples, more than the FFT Analyzer takes ({max}); reduce them first.',
  tooLongEach: 'The range holds {n} samples in each of {traces} traces, more than the FFT Analyzer takes ({max}); reduce them first.',
  noFinite: 'The range holds no finite samples.',
  noFiniteIn: '{trace} holds no finite samples in the range.',
  noRate: 'The range gives no finite sample rate.',
  families: 'The traces are families of different runs.',
} as const;

export type HandoffWhy = keyof typeof HANDOFF_WHY;

export interface HandoffFault {
  code: HandoffWhy;
  params: Record<string, string>;
}

export const handoffFault = (code: HandoffWhy, params: Record<string, string | number> = {}): HandoffFault => ({
  code,
  params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
});

/** The fault's English sentence. */
export const handoffFaultText = (f: HandoffFault): string => HANDOFF_WHY[f.code].replace(/\{(\w+)\}/g, (all, k: string) => f.params[k] ?? all);

/** A send that failed: the sentence and the code. */
export const handoffFailed = (f: HandoffFault) => ({ ok: false, count: 0, sampleRateHz: 1, error: handoffFaultText(f), why: { code: f.code, params: f.params } });
