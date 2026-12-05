/**
 * The core's dataset descriptions on the page (P3c3a): counts, precision and, once a dataset's pyramids are built, its
 * channels' bounds, from the core's `meta` replies. Readers of counts use these instead of the page's arrays.
 */
import { useSyncExternalStore } from 'react';

import type { DatasetMeta } from '../../lib/plotter/worker/protocol';
import type { PlotHostLink } from './usePlotHost';
import type { PageTrace } from '../../lib/plotter/traceResolve';

const NONE: ReadonlyMap<string, DatasetMeta> = new Map();

/** The core's descriptions by dataset id; the component renders again when one changes. */
export function useHostMetas(link: PlotHostLink): ReadonlyMap<string, DatasetMeta> {
  return useSyncExternalStore(
    (fn) => link.onMeta(fn),
    () => link.metas,
    () => NONE
  );
}

/** The trace's sample count (its axis and channel lengths, the smaller), or null while the core has not described it. */
export function traceCount(metas: ReadonlyMap<string, DatasetMeta>, tr: PageTrace): number | null {
  const meta = metas.get(tr.config.datasetId);
  const ch = meta?.channels.find((c) => c.id === tr.config.channelId);
  return meta && ch ? Math.min(meta.time.n, ch.length) : null;
}
