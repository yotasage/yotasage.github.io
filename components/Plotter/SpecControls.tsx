/**
 * N7b: Spectrogram mode's settings, in the Inspector's Figure › Mode (`idPrefix` `plotter-spec`) and in the dock's
 * Measurements tab (`plotter-spec-dock`, SpecDock.tsx): the trace, window, segment length, overlap, levels (dB of the
 * unit, dBFS with its full scale, PSD), the frequency axis (linear or logarithmic: the figure's left Y scale), colour
 * map, colour range (automatic: the 5th to 99.9th percentile; or two levels) and what a pixel column of several
 * segments shows (largest or mean). Each change is one undo entry. Under them, what the drawn spectrogram is made of
 * (cells, bin width, hop) from the presented frame's summary, and a note when the hop was raised for a long view. The
 * wrapper carries the summary as data attributes for the harness.
 */
import { useSyncExternalStore } from 'react';
import { pickModeTrace } from '../../lib/plotter/layoutMap';
import type { SpectrogramSummary } from '../../lib/plotter/render/snapshot';
import { SPEC_MAX_SEGMENT, SPEC_MIN_SEGMENT, SPEC_WINDOWS, SPECTROGRAM_CONFIG_DEFAULTS, SPECTROGRAM_PALETTES } from '../../lib/plotter/specConfig';
import { specFreqLog, yLeftScalePatch } from '../../lib/plotter/specScale';
import { specUnitLabel } from '../../lib/plotter/specLookup';
import type { HistoryLabel } from '../../lib/plotter/history';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { formatEng, type FigureConfig, type SpectrogramConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/PlotterSpec.module.css';
import { Field } from './inspector/Field';
import PlSelect from './PlSelect';
import SiNumberInput from './SiNumberInput';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterSpec';

const OVERLAPS = [0, 0.25, 0.5, 0.75, 0.875, 0.9, 0.95] as const;
const PALETTE_NAMES: Record<string, string> = { viridis: 'Viridis', magma: 'Magma', inferno: 'Inferno' };

export interface SpecControlsProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  idPrefix: string;
}

/** The presented frame's spectrogram summary (null outside Spectrogram mode or before one is drawn). */
export function useSpecSummary(plotHost: PlotHostLink): { summary: SpectrogramSummary | null; pending: boolean } {
  const layout = useSyncExternalStore(plotHost.onPresent, () => plotHost.shownLayout, () => null);
  return { summary: layout?.isSpectrogram ? (layout.spectrogram ?? null) : null, pending: !!layout?.specPending };
}

export default function SpecControls({ plotHost, traces, figure, onUpdateFigure: up, idPrefix: id }: SpecControlsProps) {
  const { t } = useI18n();
  const tt = t as (key: string, params?: Record<string, string | number>) => string;
  const cfg: SpectrogramConfig = { ...SPECTROGRAM_CONFIG_DEFAULTS, ...figure.spectrogram };
  const set = (patch: Partial<SpectrogramConfig>) => up({ spectrogram: { ...cfg, ...patch } });
  const { summary, pending } = useSpecSummary(plotHost);
  const visible = traces.filter((tr) => tr.config.visible && tr.kind === 'analog');
  const used = pickModeTrace(traces, figure);
  const unit = used?.config.unit ?? '';
  const levelUnit = specUnitLabel(cfg.scale, unit);
  const log = specFreqLog(figure);
  const asked = Math.max(1, Math.round(cfg.segment * (1 - cfg.overlap)));
  const raised = summary && summary.hopUsed > asked ? summary.hopUsed : null;
  const range = cfg.range;
  return (
    <div
      className={css.controls}
      data-testid={`${id}-controls`}
      data-pending={pending ? 'true' : 'false'}
      data-unit={levelUnit}
      {...(summary
        ? { 'data-lo': summary.lo, 'data-hi': summary.hi, 'data-fmin': summary.fMin, 'data-fmax': summary.fMax, 'data-tstart': summary.tStart, 'data-tend': summary.tEnd, 'data-cols': summary.cols, 'data-rows': summary.rows, 'data-df': summary.df, 'data-hop': summary.hopUsed, 'data-scale': summary.scale, 'data-palette': summary.palette, 'data-reduce': summary.reduce, 'data-window': summary.window, 'data-segment': summary.segment, 'data-ylog': summary.yLog ? 'true' : 'false' }
        : {})}
    >
      <Field label={t('plotter.spec.trace')}>
        <PlSelect
          testId={`${id}-trace`}
          ariaLabel={t('plotter.spec.trace')}
          value={used?.config.id ?? ''}
          disabled={visible.length === 0}
          placeholder={t('plotter.mode.noTrace')}
          onChange={(v) => set({ traceId: v })}
          options={visible.map((tr) => [tr.config.id, tr.config.label] as const)}
        />
      </Field>
      <Field label={t('plotter.spec.window')}>
        <PlSelect testId={`${id}-window`} ariaLabel={t('plotter.spec.window')} value={cfg.window} onChange={(v) => set({ window: v })} options={SPEC_WINDOWS.map((w) => [w, tt(`plotter.spec.win.${w}`)] as const)} />
      </Field>
      <Field label={t('plotter.spec.segment')}>
        <SiNumberInput
          value={cfg.segment}
          testId={`${id}-segment`}
          title={t('plotter.spec.segmentTip')}
          min={SPEC_MIN_SEGMENT}
          max={SPEC_MAX_SEGMENT}
          step={1}
          onCommit={(v) => {
            if (v === null || !Number.isFinite(v)) return;
            const n = Math.max(SPEC_MIN_SEGMENT, Math.min(SPEC_MAX_SEGMENT, Math.round(v)));
            if (n !== cfg.segment) set({ segment: n });
          }}
        />
      </Field>
      <Field label={t('plotter.spec.overlap')}>
        <PlSelect testId={`${id}-overlap`} ariaLabel={t('plotter.spec.overlap')} value={cfg.overlap} onChange={(v) => set({ overlap: v })} options={(OVERLAPS.includes(cfg.overlap as (typeof OVERLAPS)[number]) ? OVERLAPS : [...OVERLAPS, cfg.overlap].sort((a, b) => a - b)).map((o) => [o, `${+(o * 100).toFixed(1)} %`] as const)} />
      </Field>
      <Field label={t('plotter.spec.scale')}>
        <PlSelect testId={`${id}-scale`} ariaLabel={t('plotter.spec.scale')} value={cfg.scale} onChange={(v) => set({ scale: v, range: null })} options={(['dB', 'dBFS', 'psd'] as const).map((s) => [s, tt(`plotter.spec.scale.${s}`)] as const)} />
      </Field>
      {cfg.scale === 'dBFS' && (
        <Field label={t('plotter.spec.fullScale')}>
          <SiNumberInput value={cfg.fullScale} unit={unit} allowEmpty testId={`${id}-fullscale`} onCommit={(v) => set({ fullScale: v !== null && v > 0 ? v : null })} />
        </Field>
      )}
      <Field label={t('plotter.spec.freqAxis')}>
        <PlSelect
          testId={`${id}-freq`}
          ariaLabel={t('plotter.spec.freqAxis')}
          value={log ? 'log' : 'linear'}
          onChange={(v) => up(yLeftScalePatch(figure, v))}
          options={[['linear', t('plotter.spec.linear')], ['log', t('plotter.spec.log')]] as const}
        />
      </Field>
      <Field label={t('plotter.spec.palette')}>
        <PlSelect testId={`${id}-palette`} ariaLabel={t('plotter.spec.palette')} value={cfg.palette} onChange={(v) => set({ palette: v })} options={SPECTROGRAM_PALETTES.map((p) => [p, PALETTE_NAMES[p] ?? t('plotter.spec.palette.gray')] as const)} />
      </Field>
      <Field label={t('plotter.spec.range')}>
        <span className={css.inline}>
          <input
            type="checkbox"
            data-testid={`${id}-range-auto`}
            checked={range === null}
            onChange={(e) => set({ range: e.target.checked ? null : [round1(summary?.lo ?? -100), round1(summary?.hi ?? 0)] })}
          />
          <span>{t('plotter.spec.rangeAuto')}</span>
        </span>
      </Field>
      {range && (
        <>
          <Field label={t('plotter.spec.rangeHi')} unit={levelUnit}>
            <SiNumberInput value={range[1]} testId={`${id}-range-hi`} onCommit={(v) => { if (v !== null && v > range[0]) set({ range: [range[0], v] }); }} />
          </Field>
          <Field label={t('plotter.spec.rangeLo')} unit={levelUnit}>
            <SiNumberInput value={range[0]} testId={`${id}-range-lo`} onCommit={(v) => { if (v !== null && v < range[1]) set({ range: [v, range[1]] }); }} />
          </Field>
        </>
      )}
      <Field label={t('plotter.spec.reduce')}>
        <PlSelect testId={`${id}-reduce`} ariaLabel={t('plotter.spec.reduce')} value={cfg.reduce} onChange={(v) => set({ reduce: v })} options={[['max', t('plotter.spec.reduce.max')], ['mean', t('plotter.spec.reduce.mean')]] as const} />
      </Field>
      {summary && (
        <p className={css.note} data-testid={`${id}-info`}>
          {t('plotter.spec.info', { cols: summary.cols, rows: summary.rows, df: formatEng(summary.df, 'Hz'), hop: summary.hopUsed })}
          {raised !== null && <> {t('plotter.spec.hopRaised', { asked, hop: raised, per: summary.perColumn })}</>}
        </p>
      )}
    </div>
  );
}

const round1 = (v: number) => Math.round(v * 10) / 10;
