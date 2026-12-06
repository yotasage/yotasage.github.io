import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  IconCheck as Check,
  IconCopy as Copy,
  IconPlus as Plus,
  IconResetView as ResetViewIcon,
  IconSave as SaveIcon,
  IconX as X,
} from './PlotterIcons';
import ModeTracePicker from './ModeTracePicker';
import SiNumberInput from './SiNumberInput';
import StyleExtrasSection from './StyleExtrasSection';
import { useI18n } from '../../lib/ui/i18n';
import { hasSubplotYLimits } from '../../lib/plotter/history';
import { LEGEND_POSITION_OPTIONS, legendPositionPatch, legendPositionShown } from '../../lib/plotter/legend';
import {
  CursorState,
  FigureConfig,
  ShadedSpanItem,
  TickDirection,
  TickFormatMode,
  formatEng,
  parseEngNumber,
} from '../../lib/plotter/types';
import {
  CustomStylePreset,
  deleteCustomStylePreset,
  loadCustomStylePresets,
  saveCustomStylePreset,
} from '../../lib/plotter/workspace';
import styles from '../../styles/Plotter.module.css';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { exportText, useLatest } from './useHostExport';
import type { PlotHostLink } from './usePlotHost';

interface StyleAndAxesPanelProps {
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onSelectSpan?: (id: string) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  hideCode?: boolean;
  /** The data host, which writes the code preview (P3c3b); no preview without it. */
  plotHost?: PlotHostLink;
  /** The Inspector's sections (U2a): given, the panel hands its parts to it instead of stacking them. */
  sections?: (parts: FigureParts) => ReactNode;
}

/** The panel's parts by Inspector section (design.md §6). */
export interface FigureParts {
  appearance: ReactNode;
  axes: ReactNode;
  mode: ReactNode;
  advanced: ReactNode;
}

export default function StyleAndAxesPanel({
  traces,
  figure,
  cursors,
  xUnit,
  onUpdateFigure,
  onSelectSpan,
  onResetZoom,
  onClearHomeLimits,
  hideCode = false,
  plotHost,
  sections,
}: StyleAndAxesPanelProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  // Reference line inputs
  const [refVal, setRefVal] = useState('0');
  const [refLabel, setRefLabel] = useState('');

  // Shaded span inputs
  const [spanMinRaw, setSpanMinRaw] = useState('');
  const [spanMaxRaw, setSpanMaxRaw] = useState('');
  const [spanLabel, setSpanLabel] = useState('');

  // Custom style presets
  const [customPresets, setCustomPresets] = useState<CustomStylePreset[]>([]);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    setCustomPresets(loadCustomStylePresets());
  }, []);

  const analogTraces = useMemo(
    () => traces.filter((tr) => tr.kind === 'analog' && tr.config.visible),
    [traces]
  );

  const activeSubplotIndices = useMemo(() => {
    if (figure.subplotMode !== 'stacked') return [];
    const set = new Set<number>();
    for (const tr of analogTraces) set.add(tr.config.subplot);
    return Array.from(set).sort((a, b) => a - b);
  }, [figure.subplotMode, analogTraces]);

  // Written by the data core over its traces (P3c3b), the newest edit's once a run is done.
  const pythonCode =
    useLatest(
      hideCode || !plotHost ? null : () => exportText(plotHost, 'python', figure, cursors, { isSiteDark: false, transparentBg: false }).then((r) => r.text),
      [hideCode, plotHost, traces, figure, cursors]
    ) ?? '';

  const handleCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pythonCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleAddRefLine = (orientation: 'h' | 'v') => {
    const num = parseEngNumber(refVal);
    if (num === null) return;
    onUpdateFigure({
      refLines: [
        ...figure.refLines,
        {
          id: `ref_${Date.now()}`,
          orientation,
          value: num,
          label: refLabel.trim() || `${orientation === 'h' ? 'y' : 'x'} = ${formatEng(num)}`,
          color: '#64748b',
          subplot: 0,
          yAxis: 'left',
        },
      ],
    });
    setRefLabel('');
  };

  const handleAddSpan = (orientation: 'v' | 'h') => {
    const a = parseEngNumber(spanMinRaw);
    const b = parseEngNumber(spanMaxRaw);
    if (a === null || b === null || a === b) return;
    const item: ShadedSpanItem = {
      id: `sp_${Date.now()}`,
      orientation,
      min: Math.min(a, b),
      max: Math.max(a, b),
      label: spanLabel.trim() || `${formatEng(Math.min(a, b))}–${formatEng(Math.max(a, b))}`,
      color: '#2563eb',
      opacity: 0.16,
      followCursors: false,
      subplot: 0,
    };
    onUpdateFigure({ spans: [...figure.spans, item] });
    onSelectSpan?.(item.id);
    setSpanLabel('');
  };

  const handleSaveCustomPreset = () => {
    const cleaned = presetName.trim();
    if (!cleaned) return;
    const saved = saveCustomStylePreset(cleaned, figure);
    setCustomPresets(saved);
    setPresetName('');
  };

  const handleApplyCustomPreset = (preset: CustomStylePreset) => {
    onUpdateFigure({ ...preset.style });
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets(deleteCustomStylePreset(id));
  };

  const patchHomeX = (idx: 0 | 1, val: number | null) => {
    const cur: [number | null, number | null] = figure.homeXLim ? [...figure.homeXLim] : [null, null];
    cur[idx] = val;
    const nextHome = cur[0] === null && cur[1] === null ? null : cur;
    onUpdateFigure({ homeXLim: nextHome, xLim: null });
  };

  const patchHomeY = (idx: 0 | 1, val: number | null) => {
    const cur: [number | null, number | null] = figure.homeYLeftLim ? [...figure.homeYLeftLim] : [null, null];
    cur[idx] = val;
    const nextHome = cur[0] === null && cur[1] === null ? null : cur;
    onUpdateFigure({ homeYLeftLim: nextHome, yLeftLim: null });
  };

  const patchSubplotCfg = (
    subIdx: number,
    patch: { yLeftLabel?: string; yLeftLim?: [number, number] | null; yLeftScale?: 'linear' | 'log' }
  ) => {
    onUpdateFigure({
      subplotConfigs: {
        ...(figure.subplotConfigs ?? {}),
        [subIdx]: { ...(figure.subplotConfigs?.[subIdx] ?? {}), ...patch },
      },
    });
  };

  const patchXRemap = (idx: 0 | 1, raw: string) => {
    const parsed = parseEngNumber(raw);
    const cur = figure.xDisplayRange ?? [0, 1];
    const next: [number, number] = [idx === 0 ? parsed ?? 0 : cur[0], idx === 1 ? parsed ?? 1 : cur[1]];
    if (parsed === null && !raw.trim()) {
      onUpdateFigure({ xDisplayRange: null });
      return;
    }
    onUpdateFigure({ xDisplayRange: next });
  };

  const patchYRemap = (idx: 0 | 1, raw: string) => {
    const parsed = parseEngNumber(raw);
    const cur = figure.yDisplayRange ?? [0, 1];
    const next: [number, number] = [idx === 0 ? parsed ?? 0 : cur[0], idx === 1 ? parsed ?? 1 : cur[1]];
    if (parsed === null && !raw.trim()) {
      onUpdateFigure({ yDisplayRange: null });
      return;
    }
    onUpdateFigure({ yDisplayRange: next });
  };

  const hasLimits = Boolean(
    figure.xLim ||
      figure.yLeftLim ||
      figure.yRightLim ||
      figure.homeXLim ||
      figure.homeYLeftLim ||
      hasSubplotYLimits(figure.subplotConfigs)
  );

  const appearance = (
    <>
      {/* Titles & Labels */}
      <div className={styles.controlRow} style={{ marginBottom: 0 }}>
        <div className={styles.field} style={{ flex: '1 1 200px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.figTitle')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.title}
            onChange={(e) => onUpdateFigure({ title: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 150px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.xLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.xLabel}
            onChange={(e) => onUpdateFigure({ xLabel: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 150px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.yLeftLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.yLeftLabel}
            onChange={(e) => onUpdateFigure({ yLeftLabel: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 150px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.yRightLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.yRightLabel}
            onChange={(e) => onUpdateFigure({ yRightLabel: e.target.value })}
          />
        </div>
      </div>

      {/* Publication Styling: Legend, Aspect, Font Size, Tick Direction, Despine */}
      <div className={styles.controlRow} style={{ marginBottom: 0 }}>
        <div className={styles.field}>
          <label className={styles.fieldLabel}>{t('plotter.style.legend')}</label>
          <select
            className={styles.select}
            data-testid="plotter-legend-position"
            value={legendPositionShown(figure)}
            onChange={(e) => {
              const opt = LEGEND_POSITION_OPTIONS.find((o) => o.value === e.target.value);
              if (opt) onUpdateFigure(legendPositionPatch(opt.value));
            }}
          >
            {LEGEND_POSITION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel}>{t('plotter.style.aspect')}</label>
          <select
            className={styles.select}
            value={String(figure.aspectRatio)}
            onChange={(e) => onUpdateFigure({ aspectRatio: Number(e.target.value) })}
          >
            <option value="1.333">4:3 (IEEE paper)</option>
            <option value="1.6">16:10 (Standard)</option>
            <option value="1.778">16:9 (Widescreen)</option>
            <option value="2.2">21:9 (Scope)</option>
            <option value="1">1:1 (Square)</option>
          </select>
        </div>

        <div className={styles.field} style={{ width: '112px' }}>
          <label className={styles.fieldLabel}>
            {t('plotter.style.fontSize')} ({(figure.fontSize ?? 11.5).toFixed(1)}pt)
          </label>
          <input
            type="range"
            min={9}
            max={16}
            step={0.5}
            value={figure.fontSize ?? 11.5}
            onChange={(e) => onUpdateFigure({ fontSize: Number(e.target.value) })}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel}>{t('plotter.style.tickDir')}</label>
          <select
            className={styles.select}
            value={figure.tickDirection ?? 'out'}
            onChange={(e) => onUpdateFigure({ tickDirection: e.target.value as TickDirection })}
          >
            <option value="out">{t('plotter.style.tickOut')}</option>
            <option value="in">{t('plotter.style.tickIn')}</option>
          </select>
        </div>

        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            checked={Boolean(figure.despine)}
            onChange={(e) => onUpdateFigure({ despine: e.target.checked })}
          />
          {t('plotter.style.despine')}
        </label>

        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            checked={figure.showMinorGrid}
            onChange={(e) => onUpdateFigure({ showMinorGrid: e.target.checked })}
          />
          {t('plotter.action.minorGrid')}
        </label>
      </div>

      {/* Reusable Custom Style Presets */}
      <div className={styles.axesGroupBox}>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ flex: '1 1 200px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.customPresets')}</label>
            <input
              type="text"
              className={styles.input}
              placeholder={t('plotter.style.presetNamePlaceholder')}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveCustomPreset();
              }}
            />
          </div>
          <button type="button" className={styles.toolBtn} onClick={handleSaveCustomPreset}>
            <SaveIcon size={12} />
            {t('plotter.style.savePreset')}
          </button>
        </div>
        {customPresets.length > 0 && (
          <div className={styles.refLineList}>
            {customPresets.map((p) => (
              <span key={p.id} className={styles.refLinePill}>
                <button
                  type="button"
                  className={styles.presetApplyLink}
                  onClick={() => handleApplyCustomPreset(p)}
                >
                  {p.name}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ width: '16px', height: '16px' }}
                  aria-label={`Delete preset ${p.name}`}
                  onClick={() => handleDeleteCustomPreset(p.id)}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
  const axes = (
    <>
      {/* Home Limits, Axis Labels/Ticks Visibility, Tick Format & Scale Remap */}
      <div className={styles.axesGroupBox}>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xMin')}</label>
            <SiNumberInput
              placeholder="Auto"
              value={figure.homeXLim?.[0] ?? null}
              unit={xUnit}
              onCommit={(v) => patchHomeX(0, v)}
            />
          </div>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xMax')}</label>
            <SiNumberInput
              placeholder="Auto"
              value={figure.homeXLim?.[1] ?? null}
              unit={xUnit}
              onCommit={(v) => patchHomeX(1, v)}
            />
          </div>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yMin')}</label>
            <SiNumberInput
              placeholder="Auto"
              value={figure.homeYLeftLim?.[0] ?? null}
              onCommit={(v) => patchHomeY(0, v)}
            />
          </div>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yMax')}</label>
            <SiNumberInput
              placeholder="Auto"
              value={figure.homeYLeftLim?.[1] ?? null}
              onCommit={(v) => patchHomeY(1, v)}
            />
          </div>
          <div className={styles.toolbarGroup}>
            <button type="button" className={styles.toolBtn} onClick={onResetZoom}>
              <ResetViewIcon size={12} />
              {t('plotter.style.resetLimits')}
            </button>
            {hasLimits && (
              <button type="button" className={styles.toolBtn} onClick={onClearHomeLimits}>
                {t('plotter.style.clearLimits')}
              </button>
            )}
          </div>
        </div>

        <div className={styles.checkRow}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.showXLabel !== false}
              onChange={(e) => onUpdateFigure({ showXLabel: e.target.checked })}
            />
            {t('plotter.style.showXLabel')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.showYLabel !== false}
              onChange={(e) => onUpdateFigure({ showYLabel: e.target.checked })}
            />
            {t('plotter.style.showYLabel')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.showXTicks !== false}
              onChange={(e) => onUpdateFigure({ showXTicks: e.target.checked })}
            />
            {t('plotter.style.showXTicks')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.showYTicks !== false}
              onChange={(e) => onUpdateFigure({ showYTicks: e.target.checked })}
            />
            {t('plotter.style.showYTicks')}
          </label>
        </div>

        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>{t('plotter.style.xTickFormat')}</label>
            <select
              className={styles.select}
              value={figure.xTickFormat ?? 'si'}
              onChange={(e) => onUpdateFigure({ xTickFormat: e.target.value as TickFormatMode })}
            >
              <option value="si">{t('plotter.style.fmtSi')}</option>
              <option value="si-ascii">{t('plotter.style.fmtSiAscii')}</option>
              <option value="plain">{t('plotter.style.fmtPlain')}</option>
              <option value="sci">{t('plotter.style.fmtSci')}</option>
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>{t('plotter.style.yTickFormat')}</label>
            <select
              className={styles.select}
              value={figure.yTickFormat ?? 'si'}
              onChange={(e) => onUpdateFigure({ yTickFormat: e.target.value as TickFormatMode })}
            >
              <option value="si">{t('plotter.style.fmtSi')}</option>
              <option value="si-ascii">{t('plotter.style.fmtSiAscii')}</option>
              <option value="plain">{t('plotter.style.fmtPlain')}</option>
              <option value="sci">{t('plotter.style.fmtSci')}</option>
            </select>
          </div>

          <div className={styles.field} style={{ width: '92px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xRemap')} ({t('plotter.style.remapFrom')})</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Auto"
              value={figure.xDisplayRange ? String(figure.xDisplayRange[0]) : ''}
              onChange={(e) => patchXRemap(0, e.target.value)}
            />
          </div>
          <div className={styles.field} style={{ width: '92px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.remapTo')}</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Auto"
              value={figure.xDisplayRange ? String(figure.xDisplayRange[1]) : ''}
              onChange={(e) => patchXRemap(1, e.target.value)}
            />
          </div>

          <div className={styles.field} style={{ width: '92px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yRemap')} ({t('plotter.style.remapFrom')})</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Auto"
              value={figure.yDisplayRange ? String(figure.yDisplayRange[0]) : ''}
              onChange={(e) => patchYRemap(0, e.target.value)}
            />
          </div>
          <div className={styles.field} style={{ width: '92px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.remapTo')}</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Auto"
              value={figure.yDisplayRange ? String(figure.yDisplayRange[1]) : ''}
              onChange={(e) => patchYRemap(1, e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Per-Subplot Independent Y Limits & Labels when stacked */}
      {activeSubplotIndices.length > 1 && (
        <div className={styles.axesGroupBox}>
          <span className={styles.cardTitle}>{t('plotter.style.perSubplot')}</span>
          {activeSubplotIndices.map((subIdx) => {
            const cfg = figure.subplotConfigs?.[subIdx] ?? {};
            return (
              <div key={subIdx} className={styles.controlRow} style={{ marginBottom: 0 }}>
                <span className={styles.traceAxisTag}>S{subIdx + 1}</span>
                <div className={styles.field} style={{ flex: '1 1 150px' }}>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={`Subplot ${subIdx + 1} Y label`}
                    value={cfg.yLeftLabel ?? ''}
                    onChange={(e) => patchSubplotCfg(subIdx, { yLeftLabel: e.target.value })}
                  />
                </div>
                <div className={styles.field} style={{ width: '100px' }}>
                  <SiNumberInput
                    placeholder="Y min"
                    value={cfg.yLeftLim?.[0] ?? null}
                    onCommit={(v) => {
                      if (v === null) patchSubplotCfg(subIdx, { yLeftLim: null });
                      else {
                        const hi = cfg.yLeftLim?.[1] ?? v + 1;
                        patchSubplotCfg(subIdx, { yLeftLim: [v, hi] });
                      }
                    }}
                  />
                </div>
                <div className={styles.field} style={{ width: '100px' }}>
                  <SiNumberInput
                    placeholder="Y max"
                    value={cfg.yLeftLim?.[1] ?? null}
                    onCommit={(v) => {
                      if (v === null) patchSubplotCfg(subIdx, { yLeftLim: null });
                      else {
                        const lo = cfg.yLeftLim?.[0] ?? v - 1;
                        patchSubplotCfg(subIdx, { yLeftLim: [lo, v] });
                      }
                    }}
                  />
                </div>
                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    checked={(cfg.yLeftScale ?? figure.yLeftScale) === 'log'}
                    onChange={(e) =>
                      patchSubplotCfg(subIdx, { yLeftScale: e.target.checked ? 'log' : 'linear' })
                    }
                  />
                  Log Y
                </label>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
  const mode = (
    <>
      {/* Mode-specific controls: Eye / Histogram / X-Y */}
      {figure.mode === 'eye' && (
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <ModeTracePicker traces={traces} figure={figure} onUpdateFigure={onUpdateFigure} />
          <div className={styles.field} style={{ width: '130px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.eyeUi')}</label>
            <SiNumberInput
              value={figure.eye.uiPeriod}
              unit={xUnit}
              onCommit={(v) => {
                if (v !== null && v > 0) onUpdateFigure({ eye: { ...figure.eye, uiPeriod: v } });
              }}
            />
          </div>
          <div className={styles.field} style={{ width: '130px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.eyeOffset')}</label>
            <SiNumberInput
              value={figure.eye.triggerOffset}
              unit={xUnit}
              onCommit={(v) => {
                if (v !== null) onUpdateFigure({ eye: { ...figure.eye, triggerOffset: v } });
              }}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>{t('plotter.style.eyeSpan')}</label>
            <select
              className={styles.select}
              value={figure.eye.uiSpan}
              onChange={(e) =>
                onUpdateFigure({ eye: { ...figure.eye, uiSpan: Number(e.target.value) as 1 | 2 } })
              }
            >
              <option value={1}>1 UI</option>
              <option value={2}>2 UI</option>
            </select>
          </div>
        </div>
      )}

      {figure.mode === 'histogram' && (
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <ModeTracePicker traces={traces} figure={figure} onUpdateFigure={onUpdateFigure} />
          <div className={styles.field} style={{ width: '90px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.histBins')}</label>
            <input
              type="number"
              min={5}
              max={150}
              className={`${styles.input} ${styles.inputMono}`}
              value={figure.histogram.bins}
              onChange={(e) =>
                onUpdateFigure({
                  histogram: {
                    ...figure.histogram,
                    bins: Math.max(5, Math.min(150, Number(e.target.value) || 24)),
                  },
                })
              }
            />
          </div>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.histogram.density}
              onChange={(e) =>
                onUpdateFigure({ histogram: { ...figure.histogram, density: e.target.checked } })
              }
            />
            {t('plotter.style.histDensity')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={figure.histogram.showGaussianFit}
              onChange={(e) =>
                onUpdateFigure({
                  histogram: { ...figure.histogram, showGaussianFit: e.target.checked },
                })
              }
            />
            {t('plotter.style.histGaussian')}
          </label>
        </div>
      )}

      {figure.mode === 'xy' && analogTraces.length > 0 && (
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>{t('plotter.style.xySource')}</label>
            <select
              className={styles.select}
              value={figure.xyXTraceId ?? analogTraces[0].config.id}
              onChange={(e) => onUpdateFigure({ xyXTraceId: e.target.value })}
            >
              {analogTraces.map((tr) => (
                <option key={tr.config.id} value={tr.config.id}>
                  {tr.config.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <StyleExtrasSection part="mode" figure={figure} traces={traces} onUpdateFigure={onUpdateFigure} />
    </>
  );
  const advanced = (
    <>
      {/* Shaded Regions (axvspan / axhspan) */}
      <div className={styles.axesGroupBox}>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.spans')}</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Min (e.g. 2u)"
              value={spanMinRaw}
              onChange={(e) => setSpanMinRaw(e.target.value)}
            />
          </div>
          <div className={styles.field} style={{ width: '105px' }}>
            <label className={styles.fieldLabel}>Max</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="Max (e.g. 5u)"
              value={spanMaxRaw}
              onChange={(e) => setSpanMaxRaw(e.target.value)}
            />
          </div>
          <div className={styles.field} style={{ width: '140px' }}>
            <label className={styles.fieldLabel}>Label</label>
            <input
              type="text"
              className={styles.input}
              placeholder="e.g. Ringing"
              value={spanLabel}
              onChange={(e) => setSpanLabel(e.target.value)}
            />
          </div>
          <button type="button" className={styles.toolBtn} onClick={() => handleAddSpan('v')}>
            <Plus size={12} />
            {t('plotter.style.addVSpan')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => handleAddSpan('h')}>
            <Plus size={12} />
            {t('plotter.style.addHSpan')}
          </button>
        </div>
        {figure.spans.length > 0 && (
          <div className={styles.refLineList}>
            {figure.spans.map((sp) => (
              <span key={sp.id} className={styles.refLinePill}>
                <button
                  type="button"
                  className={styles.presetApplyLink}
                  onClick={() => onSelectSpan?.(sp.id)}
                >
                  {sp.followCursors
                    ? `A↔B (${sp.label || 'auto'})`
                    : `${sp.orientation === 'v' ? 'axvspan' : 'axhspan'} [${formatEng(sp.min)}, ${formatEng(sp.max)}]${sp.label ? ` (${sp.label})` : ''}`}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ width: '16px', height: '16px' }}
                  aria-label="Remove shaded region"
                  onClick={() =>
                    onUpdateFigure({ spans: figure.spans.filter((s) => s.id !== sp.id) })
                  }
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Reference Lines (axhline / axvline) */}
      <div className={styles.axesGroupBox}>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ width: '125px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.refLines')}</label>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="e.g. 3.3 or 10k"
              value={refVal}
              onChange={(e) => setRefVal(e.target.value)}
            />
          </div>
          <div className={styles.field} style={{ width: '150px' }}>
            <label className={styles.fieldLabel}>Label</label>
            <input
              type="text"
              className={styles.input}
              placeholder="e.g. -3 dB or f0"
              value={refLabel}
              onChange={(e) => setRefLabel(e.target.value)}
            />
          </div>
          <button type="button" className={styles.toolBtn} onClick={() => handleAddRefLine('h')}>
            <Plus size={12} />
            {t('plotter.style.addHLine')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => handleAddRefLine('v')}>
            <Plus size={12} />
            {t('plotter.style.addVLine')}
          </button>
        </div>

        {figure.refLines.length > 0 && (
          <div className={styles.refLineList}>
            {figure.refLines.map((rl) => (
              <span key={rl.id} className={styles.refLinePill}>
                {rl.orientation === 'h' ? 'y' : 'x'}={formatEng(rl.value)} ({rl.label})
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ width: '16px', height: '16px' }}
                  aria-label="Remove reference line"
                  onClick={() =>
                    onUpdateFigure({ refLines: figure.refLines.filter((r) => r.id !== rl.id) })
                  }
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <StyleExtrasSection part="advanced" figure={figure} traces={traces} onUpdateFigure={onUpdateFigure} />
    </>
  );

  // The Inspector (U2a) places the parts in its own sections; the dock shows them one after the other.
  if (sections) return <>{sections({ appearance, axes, mode, advanced })}</>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {appearance}
      {axes}
      {mode}
      {advanced}

      {/* Reproducible Matplotlib Python Code (the dock only) */}
      {!hideCode && (
        <div data-testid="plotter-style-python-code">
          <div className={styles.cardHeader} style={{ marginBottom: '0.25rem' }}>
            <h4 className={styles.cardTitle}>{t('plotter.style.pythonCode')}</h4>
            <button type="button" className={styles.toolBtn} onClick={handleCopyPython}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? t('plotter.style.copied') : t('plotter.style.copyCode')}
            </button>
          </div>
          <pre className={styles.codeBlock}>{pythonCode}</pre>
        </div>
      )}
    </div>
  );
}
