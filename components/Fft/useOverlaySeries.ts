// FFT U1c-3a (D22, P1b): the Compare overlays' reduced series for the plot. Each other shown dataset's spectrum is drawn
// from its analysis panel's reduced series in the plot's unit, scale, X axis and width (the worker's for the ones it
// holds, asked for after a change); the plot keeps its last picture until all of them are here.
import { useEffect, useMemo, useState } from 'react';
import type { AnalysisResult, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import { seriesFor, seriesNow } from '../../lib/fft/worker/client';
import { seriesView } from '../../lib/fft/worker/core';
import type { SeriesData } from '../../lib/fft/worker/protocol';
import type { CompareOverlays } from './useFftAnalysis';

const NONE: { results: AnalysisResult[]; reduced: (SeriesData | null)[]; waiting: boolean } = Object.freeze({ results: [], reduced: [], waiting: false }) as never;

/** The overlays' results and reduced series (null: drawn from every bin), and whether one is still asked for. */
export function useOverlaySeries(overlays: CompareOverlays | undefined, unit: YAxisUnit, scale: SpectrumScale, log: boolean, columns: number) {
  const key = `${unit}|${scale}|${log}|${columns}`;
  const [got, setGot] = useState<ReadonlyMap<AnalysisResult, { k: string; s: SeriesData }>>(new Map());
  const out = useMemo(() => {
    if (!overlays || overlays.results.length === 0) return NONE;
    let waiting = false;
    const reduced = overlays.results.map((r, i) => {
      const s = seriesNow(overlays.panels[i], r, unit, scale, log, columns) ?? (got.get(r)?.k === key ? got.get(r)!.s : null);
      if (!s && seriesView(r, log) !== null) waiting = true;
      return s;
    });
    return { results: overlays.results, reduced, waiting };
    // key carries unit, scale, log and columns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlays, key, got]);
  useEffect(() => {
    if (!out.waiting || !overlays) return;
    let live = true;
    overlays.results.forEach((r, i) => {
      if (out.reduced[i]) return;
      void seriesFor(overlays.panels[i], r, unit, scale, log, columns).then((s) => {
        if (live && s) setGot((m) => new Map([...m].filter(([x]) => overlays.results.includes(x))).set(r, { k: key, s }));
      });
    });
    return () => {
      live = false;
    };
    // key carries unit, scale, log and columns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, overlays, key]);
  return out;
}
