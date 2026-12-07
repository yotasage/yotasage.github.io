import { useEffect, useRef } from 'react';
import { fitTargets, fitYBlock, type FitYRange, type FitYScope, type YBounds } from '../../lib/plotter/fitY';
import type * as FitYLimits from '../../lib/plotter/fitYLimits';
import { viewOfFigure, type FigureView } from '../../lib/plotter/figureView';
import type { PlotLayout } from '../../lib/plotter/layout';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { FigureConfig } from '../../lib/plotter/types';
import type { PlotActions } from './usePlotKeys';
import type { PlotHostLink } from './usePlotHost';

// The limits and the view change (fitYLimits.ts) load with the first fit, beside the data core's answer (P5c). With
// "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
let limitsP: Promise<typeof FitYLimits> | null = null;
/** The words (Fit Y menu, key names, notice; lib/ui/i18nRegister/plotterFit.ts), asked for after the first render. */
// @ts-expect-error TS2835, see above.
const loadWords = () => import('../../lib/ui/i18nRegister/plotterFit') as Promise<unknown>;
const loadLimits = () =>
  // @ts-expect-error TS2835, see above.
  (limitsP ??= (import('../../lib/plotter/fitYLimits') as Promise<typeof FitYLimits>).catch((err: unknown) => {
    limitsP = null;
    throw err;
  }));

interface FitYInput {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  layoutRef: { current: PlotLayout<PageTrace> | null };
  onSetView: (view: Partial<FigureView>) => void;
  /** A short status line note (no samples to fit). */
  onNotice?: (key: string) => void;
}

/**
 * Fit Y (O1a): the four key-table actions `view.fitYSel`, `view.fitYAll`, `view.fitYSelFull`, `view.fitYAllFull`. The
 * lanes and axes come from the layout on screen, the bounds of each trace from the data core (`yFit` / `yFitLog`,
 * the X range in view or the whole record), padded as the automatic Y pads them and set as one animated view jump.
 * An action returns false when it cannot run (fitYBlock), so its key is left to the browser.
 */
export function useFitY(input: FitYInput): Pick<PlotActions, 'view.fitYSel' | 'view.fitYAll' | 'view.fitYSelFull' | 'view.fitYAllFull'> {
  const ref = useRef(input);
  ref.current = input;
  const seq = useRef(0);
  useEffect(() => {
    void loadWords().catch(() => undefined);
  }, []);

  const run = (scope: FitYScope, range: FitYRange) => (): boolean | void => {
    const { plotHost, traces, activeTrace, figure, layoutRef, onSetView, onNotice } = ref.current;
    const layout = layoutRef.current;
    if (fitYBlock(scope, figure.mode, traces, activeTrace) || !layout) return false;
    const targets = fitTargets(layout.subplots, scope === 'selected' ? (activeTrace?.config.id ?? null) : null);
    if (!targets.length) return false;
    const xr: [number, number] | null = range === 'view' ? [layout.xDomain.min, layout.xDomain.max] : null;
    const lanes = layout.subplots.filter((s) => s.kind !== 'fft').length;
    const mine = ++seq.current;
    void (async () => {
      const libP = loadLimits();
      const bounds = await Promise.all(
        targets.map((tg) =>
          Promise.all(
            tg.traces.map((tr) =>
              (plotHost.analyse({ kind: tg.log ? 'yFitLog' : 'yFit', traceId: tr.id, range: xr }, tr.datasetId).result as Promise<YBounds | null>).catch(() => null)
            )
          )
        )
      );
      const { autoPad, fitLimits, fitViewPatch, unionBounds } = await libP;
      // A newer fit asked meanwhile wins.
      if (mine !== seq.current) return;
      const fits = [];
      for (let i = 0; i < targets.length; i++) {
        const tg = targets[i];
        const lim = fitLimits(unionBounds(bounds[i]), tg.log, autoPad(ref.current.figure.mode, tg.right));
        if (lim) fits.push({ lane: tg.lane, right: tg.right, lim });
      }
      if (!fits.length) {
        onNotice?.('plotter.fitY.nothing');
        return;
      }
      onSetView(fitViewPatch(viewOfFigure(ref.current.figure), lanes, fits));
    })();
  };

  return {
    'view.fitYSel': run('selected', 'view'),
    'view.fitYAll': run('all', 'view'),
    'view.fitYSelFull': run('selected', 'all'),
    'view.fitYAllFull': run('all', 'all'),
  };
}
