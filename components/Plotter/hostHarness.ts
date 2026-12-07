/**
 * The harness's hook on the page (P3c1, split from usePlotHost.ts in F1): `window.__plotter`, set once the data host
 * is open and removed when the page closes (scripts/harness/plotter/ui-lib.mjs).
 */

import type { DataHost } from '../../lib/plotter/worker/host';
import { PROTOCOL_VERSION, type AnalysisKey } from '../../lib/plotter/worker/protocol';
import type { PlotHostLink } from './usePlotHost';

declare global {
  interface Window {
    /** The harness's hook (P3c1): the host's kind and `whenIdle` (scripts/harness/plotter/ui-lib.mjs `frames`). */
    /** The harness's delay of the autosave restore in ms (ui-onehome.mjs, the reload race F53); unset on the site. */
    __plotterRestoreDelay?: number;
    __plotter?: {
      kind: 'worker' | 'local';
      whenIdle: () => Promise<void>;
      frameTimes: () => number[];
      lowerCap: (bytes: number | undefined) => void;
      /** The core's hover answer at a canvas point (ui-readouts.mjs compares the axis badges with it, U4b). */
      hover: (px: number, py: number) => Promise<unknown>;
      /** The last view animation's ticks, length and whether a gesture ended it (U4b). */
      anim: () => { started: number; ticks: number; ms: number; cancelled: boolean; skipped: string };
      /** The shown frame's X limits, each lane's left Y limits (ui-touch.mjs, U5b), plot boxes in canvas px (X3a) and an eye lane's own X limits (F1). */
      domains: () => { x: [number, number]; y: Array<[number, number] | null>; yRight: Array<[number, number] | null>; boxes: Array<[number, number, number, number]>; xs: Array<[number, number] | null> } | null;
      /** O2d: the document revision last posted and the shown frame's (ui-eye.mjs); O2e: its eye complete. */
      revs: () => { posted: number; shown: number; eyeComplete: boolean };
      /** O2e: the data core's longest drain (ms) since the last call. */
      coreLongest: () => number;
      /** O3b: a slow machine for the waits' checks (every core job step and read pause takes `ms` more). */
      slow: (ms: number) => void;
      /** N4b: a formula's values over a dataset's times, kept nowhere (ui-align.mjs). */
      formula: (expression: string, datasetId: string, ids: string[]) => Promise<unknown>;
      /** N2b: an analysis job's answer (ui-sweep.mjs reads the envelope and the run table the page shows). */
      analyse: (key: Omit<AnalysisKey, 'dataRev'>, datasetId: string) => Promise<unknown>;
    };
  }
}

/** Sets `window.__plotter` for `link` on `host`. */
export function exposeHarness(link: PlotHostLink, host: DataHost): void {
  window.__plotter = {
    kind: host.kind,
    whenIdle: () => link.whenIdle(),
    frameTimes: () => link.frameMs.splice(0),
    lowerCap: (b) => { link.testCap = b; },
    hover: (px, py) => link.hover.ask('click', { px, py, snapMode: 'free', selectedTraceId: null, want: { samples: true, snap: false, hit: false } }, false),
    anim: () => ({ ...link.animStats }),
    domains: () => link.shownDomains(),
    revs: () => ({ posted: link.docRevPosted, shown: link.docRevShown, eyeComplete: link.eyeShownComplete }),
    coreLongest: () => link.eyePrep.takeLongest(),
    slow: (ms) => link.host?.post({ v: PROTOCOL_VERSION, type: 'slow', ms }),
    analyse: (key, datasetId) => link.analyse(key, datasetId).result,
    formula: async (expression, datasetId, datasetIds) => (await link.job({ type: 'formula', expression, datasetId, datasetIds }, 'result')).value,
  };
}
