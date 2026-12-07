/**
 * Inspector › Figure (U2b, design.md §5–6): with nothing selected, the figure's Appearance (titles, legend, aspect,
 * font, ticks, presets), Axes (limits, labels and ticks shown, tick format, remap, per-lane Y), Mode (only the
 * settings of the mode shown, FigureMode.tsx) and Advanced (spans, reference lines, bookmarks), every field label left
 * and control right. Replaces the Style panel (`StyleAndAxesPanel`), which was also mounted in the dock (F16).
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { IconResetView as ResetViewIcon, IconSave as SaveIcon, IconX as X } from '../PlotterIcons';
import PlSelect from '../PlSelect';
import SiNumberInput from '../SiNumberInput';
import { ClockLimitInput } from '../ClockTimeInput';
import { useI18n } from '../../../lib/ui/i18n';
import { hasSubplotYLimits } from '../../../lib/plotter/history';
import { LEGEND_POSITION_OPTIONS, legendPositionPatch, legendPositionShown } from '../../../lib/plotter/legend';
import { PLOT_THEMES, parseEngNumber, type FigureConfig, type PlotThemeChoice, type PlotThemeId, type TickFormatMode } from '../../../lib/plotter/types';
import {
  deleteCustomStylePreset,
  loadCustomStylePresets,
  saveCustomStylePreset,
  type CustomStylePreset,
} from '../../../lib/plotter/workspace';
import styles from '../../../styles/Plotter.module.css';
import ins from '../../../styles/PlotterInspector.module.css';
import { Field, Row } from './Field';
import { FigureAdvanced, FigureMode } from './FigureMode';
import type { InspectorProps } from './types';
import type { Parts } from './InspectorBody';

const ASPECTS: readonly (readonly [string, string])[] = [
  ['1.333', '4:3 (IEEE paper)'],
  ['1.6', '16:10 (Standard)'],
  ['1.778', '16:9 (Widescreen)'],
  ['2.2', '21:9 (Scope)'],
  ['1', '1:1 (Square)'],
];

type Lim = [number | null, number | null];

export default function FigureParts({ p, render }: { p: InspectorProps; render: (parts: Parts) => ReactNode }) {
  const { t } = useI18n();
  const { figure, onUpdateFigure: up, xUnit } = p;
  const [presets, setPresets] = useState<CustomStylePreset[]>([]);
  const [presetName, setPresetName] = useState('');
  useEffect(() => setPresets(loadCustomStylePresets()), []);

  const lanes = useMemo(() => {
    if (figure.subplotMode !== 'stacked') return [];
    const set = new Set<number>();
    for (const tr of p.traces) if (tr.kind === 'analog' && tr.config.visible) set.add(tr.config.subplot);
    return [...set].sort((a, b) => a - b);
  }, [figure.subplotMode, p.traces]);

  const savePreset = () => {
    const name = presetName.trim();
    if (!name) return;
    setPresets(saveCustomStylePreset(name, figure));
    setPresetName('');
  };
  const homeLim = (key: 'homeXLim' | 'homeYLeftLim', idx: 0 | 1, v: number | null) => {
    const cur: Lim = figure[key] ? [...(figure[key] as Lim)] : [null, null];
    cur[idx] = v;
    const next = cur[0] === null && cur[1] === null ? null : cur;
    up(key === 'homeXLim' ? { homeXLim: next, xLim: null } : { homeYLeftLim: next, yLeftLim: null });
  };
  const remap = (key: 'xDisplayRange' | 'yDisplayRange', idx: 0 | 1, raw: string) => {
    const v = parseEngNumber(raw);
    if (v === null && !raw.trim()) { up({ [key]: null }); return; }
    const cur = figure[key] ?? [0, 1];
    up({ [key]: [idx === 0 ? v ?? 0 : cur[0], idx === 1 ? v ?? 1 : cur[1]] as [number, number] });
  };
  const lanePatch = (i: number, patch: NonNullable<FigureConfig['subplotConfigs']>[number]) =>
    up({ subplotConfigs: { ...(figure.subplotConfigs ?? {}), [i]: { ...(figure.subplotConfigs?.[i] ?? {}), ...patch } } });
  const hasLimits = Boolean(figure.xLim || figure.yLeftLim || figure.yRightLim || figure.homeXLim || figure.homeYLeftLim || hasSubplotYLimits(figure.subplotConfigs));

  const text = (label: string, testId: string, value: string, set: (v: string) => void) => (
    <Field label={label}>
      <input type="text" className={styles.input} data-testid={testId} value={value} onChange={(e) => set(e.target.value)} />
    </Field>
  );
  const check = (label: string, testId: string, on: boolean, set: (v: boolean) => void) => (
    <Field label={label}>
      <input type="checkbox" data-testid={testId} checked={on} onChange={(e) => set(e.target.checked)} />
    </Field>
  );
  const fmtOptions = [
    ['si', t('plotter.style.fmtSi')],
    ['si-ascii', t('plotter.style.fmtSiAscii')],
    ['plain', t('plotter.style.fmtPlain')],
    ['sci', t('plotter.style.fmtSci')],
  ] as const satisfies readonly (readonly [TickFormatMode, string])[];
  const fontSize = figure.fontSize ?? 11.5;
  // A ratio from a workspace or an example that is not one of the named ones is listed as it is.
  // The named ratios are rounded (16/9 is listed as 1.778), so the nearest one within 0.002 is shown.
  const named = ASPECTS.find(([v]) => Math.abs(Number(v) - figure.aspectRatio) < 0.002);
  const aspect = named ? named[0] : String(figure.aspectRatio);
  const aspects = named ? ASPECTS : [...ASPECTS, [aspect, `${Number(figure.aspectRatio.toFixed(3))}:1`] as const];

  const appearance = (
    <div className={ins.figurePart}>
      {text(t('plotter.style.figTitle'), 'plotter-figure-title', figure.title, (v) => up({ title: v }))}
      {text(t('plotter.style.xLabel'), 'plotter-figure-xlabel', figure.xLabel, (v) => up({ xLabel: v }))}
      {text(t('plotter.style.yLeftLabel'), 'plotter-figure-ylabel', figure.yLeftLabel, (v) => up({ yLeftLabel: v }))}
      {text(t('plotter.style.yRightLabel'), 'plotter-figure-y2label', figure.yRightLabel, (v) => up({ yRightLabel: v }))}
      <Field label={t('plotter.style.legend')}>
        <PlSelect
          testId="plotter-legend-position"
          ariaLabel={t('plotter.style.legend')}
          value={legendPositionShown(figure)}
          onChange={(v) => up(legendPositionPatch(v))}
          options={LEGEND_POSITION_OPTIONS.map((o) => [o.value, t(o.labelKey)] as const)}
        />
      </Field>
      <Field label={t('plotter.tb.theme')}>
        <PlSelect
          testId="plotter-theme-select"
          ariaLabel={t('plotter.tb.theme')}
          value={figure.theme}
          onChange={(v) => up({ theme: v as PlotThemeChoice })}
          options={[['auto', t('plotter.theme.auto')] as const, ...(Object.keys(PLOT_THEMES) as PlotThemeId[]).map((id) => [id, PLOT_THEMES[id].name] as const)]}
        />
      </Field>
      <Field label={t('plotter.style.aspect')}>
        <PlSelect testId="plotter-figure-aspect" ariaLabel={t('plotter.style.aspect')} value={aspect} onChange={(v) => up({ aspectRatio: Number(v) })} options={aspects} />
      </Field>
      <Field label={t('plotter.style.fontSize')} unit={`${fontSize.toFixed(1)} pt`}>
        <input type="range" min={9} max={16} step={0.5} data-testid="plotter-figure-fontsize" value={fontSize} onChange={(e) => up({ fontSize: Number(e.target.value) })} />
      </Field>
      <Field label={t('plotter.style.tickDir')}>
        <PlSelect
          testId="plotter-figure-tickdir"
          ariaLabel={t('plotter.style.tickDir')}
          value={figure.tickDirection ?? 'out'}
          onChange={(v) => up({ tickDirection: v })}
          options={[['out', t('plotter.style.tickOut')], ['in', t('plotter.style.tickIn')]] as const}
        />
      </Field>
      {check(t('plotter.style.despine'), 'plotter-figure-despine', Boolean(figure.despine), (v) => up({ despine: v }))}
      {check(t('plotter.action.minorGrid'), 'plotter-figure-minorgrid', figure.showMinorGrid, (v) => up({ showMinorGrid: v }))}
      <Field label={t('plotter.style.customPresets')}>
        <input
          type="text"
          className={styles.input}
          data-testid="plotter-figure-preset-name"
          placeholder={t('plotter.style.presetNamePlaceholder')}
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') savePreset(); }}
        />
        <button type="button" className={styles.toolBtn} title={t('plotter.style.savePreset')} aria-label={t('plotter.style.savePreset')} onClick={savePreset}>
          <SaveIcon size={12} />
        </button>
      </Field>
      {presets.length > 0 && (
        <div className={styles.refLineList}>
          {presets.map((pr) => (
            <span key={pr.id} className={styles.refLinePill}>
              <button type="button" className={styles.presetApplyLink} onClick={() => up({ ...pr.style })}>{pr.name}</button>
              <button type="button" className={styles.iconBtn} aria-label={`${t('plotter.inspector.delete')} ${pr.name}`} onClick={() => setPresets(deleteCustomStylePreset(pr.id))}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );

  const lim = (label: string, testId: string, value: number | null, unit: string | undefined, set: (v: number | null) => void) => (
    <Field label={label}>
      <SiNumberInput placeholder="Auto" allowEmpty value={value} unit={unit} testId={testId} ariaLabel={label} onCommit={set} />
    </Field>
  );
  const remapField = (label: string, key: 'xDisplayRange' | 'yDisplayRange') => (
    <Field label={label} group>
      <input type="text" className={`${styles.input} ${styles.inputMono}`} aria-label={`${label} ${t('plotter.style.remapFrom')}`} placeholder="Auto" value={figure[key] ? String(figure[key]![0]) : ''} onChange={(e) => remap(key, 0, e.target.value)} />
      <input type="text" className={`${styles.input} ${styles.inputMono}`} aria-label={`${label} ${t('plotter.style.remapTo')}`} placeholder="Auto" value={figure[key] ? String(figure[key]![1]) : ''} onChange={(e) => remap(key, 1, e.target.value)} />
    </Field>
  );
  const unitY = p.traces.find((tr) => tr.config.visible && tr.config.yAxis === 'left')?.config.unit ?? '';

  const clock = p.clock?.shown ? p.clock : null;
  // O4b: with Clock time the X limits are typed and shown as clock time (a bare time of day: on the first day in view).
  const clockLim = clock && clock.axis === 'clock' && clock.origin !== null && !figure.xDisplayRange && figure.xScale !== 'log' ? { origin: clock.origin, near: figure.xLim?.[0] ?? figure.homeXLim?.[0] ?? 0 } : null;
  const clockLimField = (label: string, testId: string, idx: 0 | 1, c: { origin: number; near: number }) => (
    <Field label={label}>
      <ClockLimitInput value={figure.homeXLim?.[idx] ?? null} origin={c.origin} near={c.near} testId={testId} ariaLabel={label} onCommit={(v) => homeLim('homeXLim', idx, v)} />
    </Field>
  );
  const axes = (
    <div className={ins.figurePart}>
      {clock && (
        <>
          <Field label={t('plotter.clock.axis')}>
            <PlSelect
              testId="plotter-figure-xclock"
              ariaLabel={t('plotter.clock.axis')}
              value={clock.axis}
              onChange={(v) => clock.setAxis(v)}
              options={[['clock', t('plotter.clock.clock')], ['seconds', t('plotter.clock.seconds')]] as const}
            />
          </Field>
          {clock.dated > 1 && check(t('plotter.clock.align'), 'plotter-figure-xalign', clock.aligned, (v) => clock.setAlign(v))}
          {clock.axis === 'clock' && check(t('plotter.clock.dayMarks'), 'plotter-figure-daymarks', clock.dayMarks, (v) => clock.setDayMarks(v))}
        </>
      )}
      {clockLim
        ? clockLimField(t('plotter.style.xMin'), 'plotter-figure-xmin', 0, clockLim)
        : lim(t('plotter.style.xMin'), 'plotter-figure-xmin', figure.homeXLim?.[0] ?? null, xUnit, (v) => homeLim('homeXLim', 0, v))}
      {clockLim
        ? clockLimField(t('plotter.style.xMax'), 'plotter-figure-xmax', 1, clockLim)
        : lim(t('plotter.style.xMax'), 'plotter-figure-xmax', figure.homeXLim?.[1] ?? null, xUnit, (v) => homeLim('homeXLim', 1, v))}
      {lim(t('plotter.style.yMin'), 'plotter-figure-ymin', figure.homeYLeftLim?.[0] ?? null, unitY, (v) => homeLim('homeYLeftLim', 0, v))}
      {lim(t('plotter.style.yMax'), 'plotter-figure-ymax', figure.homeYLeftLim?.[1] ?? null, unitY, (v) => homeLim('homeYLeftLim', 1, v))}
      <Row>
        <button type="button" className={styles.toolBtn} data-testid="plotter-figure-reset-limits" onClick={p.onResetZoom}>
          <ResetViewIcon size={12} /> {t('plotter.style.resetLimits')}
        </button>
        {hasLimits && (
          <button type="button" className={styles.toolBtn} data-testid="plotter-figure-clear-limits" onClick={p.onClearHomeLimits}>
            {t('plotter.style.clearLimits')}
          </button>
        )}
      </Row>
      {check(t('plotter.style.showXLabel'), 'plotter-figure-show-xlabel', figure.showXLabel !== false, (v) => up({ showXLabel: v }))}
      {check(t('plotter.style.showYLabel'), 'plotter-figure-show-ylabel', figure.showYLabel !== false, (v) => up({ showYLabel: v }))}
      {check(t('plotter.style.showXTicks'), 'plotter-figure-show-xticks', figure.showXTicks !== false, (v) => up({ showXTicks: v }))}
      {check(t('plotter.style.showYTicks'), 'plotter-figure-show-yticks', figure.showYTicks !== false, (v) => up({ showYTicks: v }))}
      <Field label={t('plotter.style.xTickFormat')}>
        <PlSelect testId="plotter-figure-xfmt" ariaLabel={t('plotter.style.xTickFormat')} value={figure.xTickFormat ?? 'si'} onChange={(v) => up({ xTickFormat: v })} options={fmtOptions} />
      </Field>
      <Field label={t('plotter.style.yTickFormat')}>
        <PlSelect testId="plotter-figure-yfmt" ariaLabel={t('plotter.style.yTickFormat')} value={figure.yTickFormat ?? 'si'} onChange={(v) => up({ yTickFormat: v })} options={fmtOptions} />
      </Field>
      {remapField(t('plotter.style.xRemap'), 'xDisplayRange')}
      {remapField(t('plotter.style.yRemap'), 'yDisplayRange')}
      {lanes.length > 1 && lanes.map((i) => {
        const cfg = figure.subplotConfigs?.[i] ?? {};
        const name = t('plotter.inspector.laneN').replace('{n}', String(i + 1));
        return (
          <div key={i} className={ins.figurePart} data-testid="plotter-figure-lane">
            <Field label={`${name} · ${t('plotter.inspector.label')}`}>
              <input type="text" className={styles.input} value={cfg.yLeftLabel ?? ''} onChange={(e) => lanePatch(i, { yLeftLabel: e.target.value })} />
            </Field>
            <Field label={`${name} · ${t('plotter.style.yMin')}`}>
              <SiNumberInput placeholder="Auto" allowEmpty value={cfg.yLeftLim?.[0] ?? null} onCommit={(v) => lanePatch(i, { yLeftLim: v === null ? null : [v, cfg.yLeftLim?.[1] ?? v + 1] })} />
            </Field>
            <Field label={`${name} · ${t('plotter.style.yMax')}`}>
              <SiNumberInput placeholder="Auto" allowEmpty value={cfg.yLeftLim?.[1] ?? null} onCommit={(v) => lanePatch(i, { yLeftLim: v === null ? null : [cfg.yLeftLim?.[0] ?? v - 1, v] })} />
            </Field>
            <Field label={`${name} · ${t('plotter.inspector.fig.logY')}`}>
              <input type="checkbox" checked={(cfg.yLeftScale ?? figure.yLeftScale) === 'log'} onChange={(e) => lanePatch(i, { yLeftScale: e.target.checked ? 'log' : 'linear' })} />
            </Field>
          </div>
        );
      })}
    </div>
  );

  return <>{render({ appearance, axes, mode: <FigureMode p={p} />, advanced: <FigureAdvanced p={p} /> })}</>;
}
