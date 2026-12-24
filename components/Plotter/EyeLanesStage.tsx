/**
 * N5: the plot's eye lanes after the first (the first lane is EyeUiStage.tsx's). Per lane: its unit interval measured on
 * its own trace when the lane is added or its trace's UI was never set (O2c's `eyeAutoUi` on the lane's settings,
 * modeTraces.ts `laneEye`), all lanes' results written in one amend (no undo entry of their own: they belong to the
 * edit that added the trace); while a lane's UI is measured a busy note at the top of that lane says so with its share
 * done and time left; along the lane's bottom its UI chip (its value and where it came from; a click opens the lane's
 * box in the dock, `data-meas="eyeUi-<id>"`).
 */
import { useEffect, useState } from 'react';
import type { EdgeResult } from '../../lib/plotter/edges';
import { eyeRunOf } from '../../lib/plotter/eyeHold';
import { eyeAutoUi } from '../../lib/plotter/eyeUi';
import { laneEye, laneFigure, pickModeTraces, withLaneEye } from '../../lib/plotter/modeTraces';
import { formatEng, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import css from '../../styles/PlotterEye.module.css';
import multi from '../../styles/PlotterMulti.module.css';
import JobBusy from './JobBusy';
import { useEyeUi } from './useEyeUi';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEye';
import '../../lib/ui/i18nRegister/plotterMulti';

/** A lane's plot area on the stage (CSS px). */
export interface LaneBox {
  left: number;
  top: number;
  bottom: number;
  width: number;
  traceId: string | null;
}

export interface EyeLanesStageProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  boxes: LaneBox[];
  onAmendFigure: (patch: Partial<FigureConfig>) => void;
  onOpen: (meas: string) => void;
}

/** BL769: the edges are kept per trace and, of a family, per run: those of the run measured before are not the new one's. */
const laneKey = (tr: PageTrace): string => `${tr.config.id}|${eyeRunOf(tr) ?? ''}`;

function Lane({ plotHost, traces, figure, xUnit, box, trace, onEdges, onOpen }: {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  box: LaneBox | null;
  trace: PageTrace;
  onEdges: (key: string, edges: EdgeResult | null | undefined) => void;
  onOpen: (meas: string) => void;
}) {
  const { t } = useI18n();
  const id = trace.config.id;
  const lf = laneFigure(figure, id);
  const { edges, progress, busy } = useEyeUi(plotHost, traces, lf);
  const key = laneKey(trace);
  useEffect(() => onEdges(key, edges), [key, edges, onEdges]);
  if (!box) return null;
  const eye = lf.eye;
  const name = trace.config.label;
  return (
    <>
      {busy && (
        <div className={`${css.stageBusy} ${multi.laneBusy}`} style={{ left: box.left + box.width / 2, top: box.top + 8 }} data-testid={`plotter-eye-lane-stage-busy-wrap-${id}`}>
          <JobBusy what={t('plotter.eye.measuring', { trace: name })} progress={progress} testId={`plotter-eye-lane-stage-busy-${id}`} />
        </div>
      )}
      <div className={css.stageChips} style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }} data-testid={`plotter-eye-lane-chips-${id}`} data-trace={id}>
        <button type="button" className={studio.measChip} data-testid={`plotter-eye-lane-chip-ui-${id}`} data-meas={`eyeUi-${id}`} data-from={eye.uiFrom ?? ''} data-ui={eye.uiPeriod} title={t('plotter.eye.chipTip')} onClick={() => onOpen(`eyeUi-${id}`)}>
          <span className={studio.measChipLabel}>{`${t('plotter.eye.chipUi')} ${name}`}</span>
          <span className={studio.measChipValue}>{formatEng(eye.uiPeriod, xUnit)}</span>
        </button>
      </div>
    </>
  );
}

export default function EyeLanesStage({ plotHost, traces, figure, xUnit, boxes, onAmendFigure, onOpen }: EyeLanesStageProps) {
  const lanes = pickModeTraces(traces, figure).slice(1);
  const [edges, setEdges] = useState<ReadonlyMap<string, EdgeResult | null | undefined>>(new Map());
  const [onEdges] = useState(() => (id: string, e: EdgeResult | null | undefined) =>
    setEdges((prev) => (prev.get(id) === e && prev.has(id) ? prev : new Map(prev).set(id, e)))
  );

  // Every lane measured in the same render is written in one amend (two would each start from the same eye).
  useEffect(() => {
    let eye = figure.eye;
    for (const tr of lanes) {
      const id = tr.config.id;
      if (tr.kind !== 'analog') continue;
      const next = eyeAutoUi(laneEye(eye, id), edges.get(laneKey(tr)), id, eyeRunOf(tr));
      if (next) eye = withLaneEye(eye, id, next);
    }
    if (eye !== figure.eye) onAmendFigure({ eye });
  }, [figure.eye, lanes, edges, onAmendFigure]);

  return (
    <>
      {lanes.map((tr) => (
        <Lane key={tr.config.id} plotHost={plotHost} traces={traces} figure={figure} xUnit={xUnit} box={boxes.find((b) => b.traceId === tr.config.id) ?? null} trace={tr} onEdges={onEdges} onOpen={onOpen} />
      ))}
    </>
  );
}
