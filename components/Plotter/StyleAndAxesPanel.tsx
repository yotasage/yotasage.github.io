import { useMemo, useState } from 'react';
import {
  IconCheck as Check,
  IconCopy as Copy,
  IconMaximize as Maximize2,
  IconPlus as Plus,
  IconX as X,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { generateMatplotlibCode } from '../../lib/plotter/exporters';
import {
  FigureConfig,
  LegendPosition,
  ResolvedTrace,
  TickFormatMode,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface StyleAndAxesPanelProps {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
}

const ENG_SUFFIX: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  m: 1e-3,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
};

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const direct = Number(trimmed);
  if (Number.isFinite(direct)) return direct;
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([fpnuµmkKMGT])$/.exec(trimmed);
  if (match) {
    const base = Number(match[1]);
    const mult = ENG_SUFFIX[match[2]];
    if (Number.isFinite(base) && mult) return base * mult;
  }
  return null;
}

export default function StyleAndAxesPanel({
  traces,
  figure,
  onUpdateFigure,
  onResetZoom,
  onClearHomeLimits,
}: StyleAndAxesPanelProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [refVal, setRefVal] = useState('0');
  const [refLabel, setRefLabel] = useState('');

  // String drafts for numeric inputs so typing partial numbers like "0." or "20e-6" stays smooth
  const [xMinDraft, setXMinDraft] = useState<string | null>(null);
  const [xMaxDraft, setXMaxDraft] = useState<string | null>(null);
  const [yMinDraft, setYMinDraft] = useState<string | null>(null);
  const [yMaxDraft, setYMaxDraft] = useState<string | null>(null);
  const [xDispMinDraft, setXDispMinDraft] = useState<string | null>(null);
  const [xDispMaxDraft, setXDispMaxDraft] = useState<string | null>(null);
  const [yDispMinDraft, setYDispMinDraft] = useState<string | null>(null);
  const [yDispMaxDraft, setYDispMaxDraft] = useState<string | null>(null);

  const pythonCode = useMemo(() => generateMatplotlibCode(traces, figure), [traces, figure]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(pythonCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in some contexts
    }
  };

  const addRefLine = (orientation: 'h' | 'v') => {
    const num = Number.parseFloat(refVal);
    if (!Number.isFinite(num)) return;
    onUpdateFigure({
      refLines: [
        ...figure.refLines,
        {
          id: `ref_${Date.now()}`,
          orientation,
          value: num,
          label: refLabel.trim() || `${orientation === 'h' ? 'y' : 'x'} = ${num}`,
          color: orientation === 'h' ? '#64748b' : '#059669',
          subplot: 0,
          yAxis: 'left',
        },
      ],
    });
    setRefLabel('');
  };

  const removeRefLine = (id: string) => {
    onUpdateFigure({ refLines: figure.refLines.filter((r) => r.id !== id) });
  };

  const updateHomeX = (which: 0 | 1, raw: string) => {
    const num = parseOptionalNumber(raw);
    const cur: [number | null, number | null] = [
      figure.homeXLim?.[0] ?? null,
      figure.homeXLim?.[1] ?? null,
    ];
    cur[which] = num;
    const isEmpty = cur[0] == null && cur[1] == null;
    onUpdateFigure({ homeXLim: isEmpty ? null : cur, xLim: null });
  };

  const updateHomeY = (which: 0 | 1, raw: string) => {
    const num = parseOptionalNumber(raw);
    const cur: [number | null, number | null] = [
      figure.homeYLeftLim?.[0] ?? null,
      figure.homeYLeftLim?.[1] ?? null,
    ];
    cur[which] = num;
    const isEmpty = cur[0] == null && cur[1] == null;
    onUpdateFigure({ homeYLeftLim: isEmpty ? null : cur, yLeftLim: null });
  };

  const updateDisplayRange = (axis: 'x' | 'y', which: 0 | 1, raw: string) => {
    const current = axis === 'x' ? figure.xDisplayRange : figure.yDisplayRange;
    const otherIdx = which === 0 ? 1 : 0;
    const parsed = parseOptionalNumber(raw);
    const otherDraft =
      axis === 'x'
        ? otherIdx === 0
          ? xDispMinDraft
          : xDispMaxDraft
        : otherIdx === 0
          ? yDispMinDraft
          : yDispMaxDraft;
    const otherVal =
      otherDraft != null ? parseOptionalNumber(otherDraft) : current ? current[otherIdx] : null;
    if (parsed != null && otherVal != null && (which === 0 ? otherVal > parsed : parsed > otherVal)) {
      const next: [number, number] = which === 0 ? [parsed, otherVal] : [otherVal, parsed];
      onUpdateFigure(axis === 'x' ? { xDisplayRange: next } : { yDisplayRange: next });
    } else if (parsed == null && otherVal == null) {
      onUpdateFigure(axis === 'x' ? { xDisplayRange: null } : { yDisplayRange: null });
    }
  };

  const xMinValue = xMinDraft ?? (figure.homeXLim?.[0] != null ? String(figure.homeXLim[0]) : '');
  const xMaxValue = xMaxDraft ?? (figure.homeXLim?.[1] != null ? String(figure.homeXLim[1]) : '');
  const yMinValue = yMinDraft ?? (figure.homeYLeftLim?.[0] != null ? String(figure.homeYLeftLim[0]) : '');
  const yMaxValue = yMaxDraft ?? (figure.homeYLeftLim?.[1] != null ? String(figure.homeYLeftLim[1]) : '');

  const xDispMinVal = xDispMinDraft ?? (figure.xDisplayRange ? String(figure.xDisplayRange[0]) : '');
  const xDispMaxVal = xDispMaxDraft ?? (figure.xDisplayRange ? String(figure.xDisplayRange[1]) : '');
  const yDispMinVal = yDispMinDraft ?? (figure.yDisplayRange ? String(figure.yDisplayRange[0]) : '');
  const yDispMaxVal = yDispMaxDraft ?? (figure.yDisplayRange ? String(figure.yDisplayRange[1]) : '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
      {/* Home Axis Limits (xmin, xmax, ymin, ymax) + Reset */}
      <div className={styles.axesGroupBox}>
        <div className={styles.cardHeader} style={{ marginBottom: 0 }}>
          <span className={styles.cardTitle}>
            {t('plotter.style.xLimits')} &amp; {t('plotter.style.yLimits')}
          </span>
          <div className={styles.toolbarGroup}>
            <button
              type="button"
              data-testid="btn-reset-to-limits"
              className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
              onClick={onResetZoom}
            >
              <Maximize2 size={12} />
              {t('plotter.style.resetLimits')}
            </button>
            <button
              type="button"
              data-testid="btn-clear-limits"
              className={styles.toolBtn}
              onClick={() => {
                setXMinDraft(null);
                setXMaxDraft(null);
                setYMinDraft(null);
                setYMaxDraft(null);
                onClearHomeLimits();
              }}
            >
              {t('plotter.style.clearLimits')}
            </button>
          </div>
        </div>

        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ width: '118px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xMin')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-xmin"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="auto"
              value={xMinValue}
              onChange={(e) => {
                setXMinDraft(e.target.value);
                updateHomeX(0, e.target.value);
              }}
              onBlur={() => setXMinDraft(null)}
            />
          </div>
          <div className={styles.field} style={{ width: '118px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xMax')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-xmax"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="auto"
              value={xMaxValue}
              onChange={(e) => {
                setXMaxDraft(e.target.value);
                updateHomeX(1, e.target.value);
              }}
              onBlur={() => setXMaxDraft(null)}
            />
          </div>
          <div className={styles.field} style={{ width: '118px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yMin')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-ymin"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="auto"
              value={yMinValue}
              onChange={(e) => {
                setYMinDraft(e.target.value);
                updateHomeY(0, e.target.value);
              }}
              onBlur={() => setYMinDraft(null)}
            />
          </div>
          <div className={styles.field} style={{ width: '118px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yMax')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-ymax"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="auto"
              value={yMaxValue}
              onChange={(e) => {
                setYMaxDraft(e.target.value);
                updateHomeY(1, e.target.value);
              }}
              onBlur={() => setYMaxDraft(null)}
            />
          </div>
        </div>
      </div>

      {/* Labels, Grid & Visibility Toggles */}
      <div className={styles.axesGroupBox}>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ flex: '2 1 190px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.figTitle')}</label>
            <input
              type="text"
              className={styles.input}
              value={figure.title}
              onChange={(e) => onUpdateFigure({ title: e.target.value })}
            />
          </div>
          <div className={styles.field} style={{ flex: '1 1 135px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xLabel')}</label>
            <input
              type="text"
              className={styles.input}
              value={figure.xLabel}
              onChange={(e) => onUpdateFigure({ xLabel: e.target.value })}
            />
          </div>
          <div className={styles.field} style={{ flex: '1 1 135px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yLeftLabel')}</label>
            <input
              type="text"
              className={styles.input}
              value={figure.yLeftLabel}
              onChange={(e) => onUpdateFigure({ yLeftLabel: e.target.value })}
            />
          </div>
          <div className={styles.field} style={{ flex: '1 1 135px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yRightLabel')}</label>
            <input
              type="text"
              className={styles.input}
              value={figure.yRightLabel}
              onChange={(e) => onUpdateFigure({ yRightLabel: e.target.value })}
            />
          </div>
        </div>

        <div className={styles.checkRow}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-major-grid"
              checked={figure.showGrid}
              onChange={(e) => onUpdateFigure({ showGrid: e.target.checked })}
            />
            {t('plotter.action.grid')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-minor-grid"
              checked={figure.showMinorGrid}
              onChange={(e) => onUpdateFigure({ showMinorGrid: e.target.checked })}
            />
            {t('plotter.action.minorGrid')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-show-xlabel"
              checked={figure.showXLabel !== false}
              onChange={(e) => onUpdateFigure({ showXLabel: e.target.checked })}
            />
            {t('plotter.style.showXLabel')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-show-xticks"
              checked={figure.showXTicks !== false}
              onChange={(e) => onUpdateFigure({ showXTicks: e.target.checked })}
            />
            {t('plotter.style.showXTicks')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-show-ylabel"
              checked={figure.showYLabel !== false}
              onChange={(e) => onUpdateFigure({ showYLabel: e.target.checked })}
            />
            {t('plotter.style.showYLabel')}
          </label>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="chk-show-yticks"
              checked={figure.showYTicks !== false}
              onChange={(e) => onUpdateFigure({ showYTicks: e.target.checked })}
            />
            {t('plotter.style.showYTicks')}
          </label>
        </div>

        {/* Per-Axis Tick Formatting & Scale Remapping */}
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ width: '142px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xTickFormat')}</label>
            <select
              data-testid="select-xtick-format"
              className={styles.select}
              value={figure.xTickFormat ?? 'si'}
              onChange={(e) =>
                onUpdateFigure({ xTickFormat: e.target.value as TickFormatMode })
              }
            >
              <option value="si">{t('plotter.style.fmtSi')}</option>
              <option value="si-ascii">{t('plotter.style.fmtSiAscii')}</option>
              <option value="plain">{t('plotter.style.fmtPlain')}</option>
              <option value="sci">{t('plotter.style.fmtSci')}</option>
            </select>
          </div>
          <div className={styles.field} style={{ width: '84px' }}>
            <label className={styles.fieldLabel}>
              {t('plotter.style.xRemap')} ({t('plotter.style.remapFrom')})
            </label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-xremap-min"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="0"
              value={xDispMinVal}
              onChange={(e) => {
                setXDispMinDraft(e.target.value);
                updateDisplayRange('x', 0, e.target.value);
              }}
              onBlur={() => {
                if (figure.xDisplayRange) setXDispMinDraft(null);
              }}
            />
          </div>
          <div className={styles.field} style={{ width: '84px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.remapTo')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-xremap-max"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="10"
              value={xDispMaxVal}
              onChange={(e) => {
                setXDispMaxDraft(e.target.value);
                updateDisplayRange('x', 1, e.target.value);
              }}
              onBlur={() => {
                if (figure.xDisplayRange) setXDispMaxDraft(null);
              }}
            />
          </div>

          <div className={styles.field} style={{ width: '142px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.yTickFormat')}</label>
            <select
              data-testid="select-ytick-format"
              className={styles.select}
              value={figure.yTickFormat ?? 'si'}
              onChange={(e) =>
                onUpdateFigure({ yTickFormat: e.target.value as TickFormatMode })
              }
            >
              <option value="si">{t('plotter.style.fmtSi')}</option>
              <option value="si-ascii">{t('plotter.style.fmtSiAscii')}</option>
              <option value="plain">{t('plotter.style.fmtPlain')}</option>
              <option value="sci">{t('plotter.style.fmtSci')}</option>
            </select>
          </div>
          <div className={styles.field} style={{ width: '84px' }}>
            <label className={styles.fieldLabel}>
              {t('plotter.style.yRemap')} ({t('plotter.style.remapFrom')})
            </label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-yremap-min"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="0"
              value={yDispMinVal}
              onChange={(e) => {
                setYDispMinDraft(e.target.value);
                updateDisplayRange('y', 0, e.target.value);
              }}
              onBlur={() => {
                if (figure.yDisplayRange) setYDispMinDraft(null);
              }}
            />
          </div>
          <div className={styles.field} style={{ width: '84px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.remapTo')}</label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="input-yremap-max"
              className={`${styles.input} ${styles.inputMono}`}
              placeholder="10"
              value={yDispMaxVal}
              onChange={(e) => {
                setYDispMaxDraft(e.target.value);
                updateDisplayRange('y', 1, e.target.value);
              }}
              onBlur={() => {
                if (figure.yDisplayRange) setYDispMaxDraft(null);
              }}
            />
          </div>
          {(figure.xDisplayRange || figure.yDisplayRange) && (
            <button
              type="button"
              className={styles.toolBtn}
              onClick={() => {
                setXDispMinDraft(null);
                setXDispMaxDraft(null);
                setYDispMinDraft(null);
                setYDispMaxDraft(null);
                onUpdateFigure({ xDisplayRange: null, yDisplayRange: null });
              }}
            >
              <X size={12} />
              Clear remap
            </button>
          )}
        </div>
      </div>

      {/* Legend, Aspect & Mode-specific Controls */}
      <div className={styles.controlRow}>
        <div className={styles.field} style={{ minWidth: '140px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.legend')}</label>
          <select
            className={styles.select}
            value={figure.showLegend ? figure.legendPos : 'none'}
            onChange={(e) => {
              const v = e.target.value as LegendPosition;
              onUpdateFigure({ showLegend: v !== 'none', legendPos: v });
            }}
          >
            <option value="upper-right">Upper right</option>
            <option value="upper-left">Upper left</option>
            <option value="lower-right">Lower right</option>
            <option value="lower-left">Lower left</option>
            <option value="outside-top">Outside top</option>
            <option value="none">Hidden</option>
          </select>
        </div>

        <div className={styles.field} style={{ minWidth: '125px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.aspect')}</label>
          <select
            className={styles.select}
            value={String(figure.aspectRatio)}
            onChange={(e) => onUpdateFigure({ aspectRatio: Number(e.target.value) })}
          >
            <option value={String(16 / 9)}>16:9 Wide</option>
            <option value={String(16 / 10)}>16:10 Paper</option>
            <option value={String(4 / 3)}>4:3 Classic</option>
            <option value="1">1:1 Square</option>
          </select>
        </div>

        {/* Mode-specific parameters */}
        {figure.mode === 'eye' && (
          <>
            <div className={styles.field} style={{ width: '130px' }}>
              <label className={styles.fieldLabel}>{t('plotter.style.eyeUi')}</label>
              <input
                type="number"
                step="any"
                className={`${styles.input} ${styles.inputMono}`}
                value={figure.eye.uiPeriod}
                onChange={(e) =>
                  onUpdateFigure({
                    eye: { ...figure.eye, uiPeriod: Math.max(1e-15, Number(e.target.value) || 1e-10) },
                  })
                }
              />
            </div>
            <div className={styles.field} style={{ width: '120px' }}>
              <label className={styles.fieldLabel}>{t('plotter.style.eyeOffset')}</label>
              <input
                type="number"
                step="any"
                className={`${styles.input} ${styles.inputMono}`}
                value={figure.eye.triggerOffset}
                onChange={(e) =>
                  onUpdateFigure({
                    eye: { ...figure.eye, triggerOffset: Number(e.target.value) || 0 },
                  })
                }
              />
            </div>
            <div className={styles.field} style={{ width: '80px' }}>
              <label className={styles.fieldLabel}>{t('plotter.style.eyeSpan')}</label>
              <select
                className={styles.select}
                value={figure.eye.uiSpan}
                onChange={(e) =>
                  onUpdateFigure({ eye: { ...figure.eye, uiSpan: Number(e.target.value) } })
                }
              >
                <option value={1}>1 UI</option>
                <option value={2}>2 UI</option>
                <option value={3}>3 UI</option>
              </select>
            </div>
          </>
        )}

        {figure.mode === 'histogram' && (
          <>
            <div className={styles.field} style={{ width: '90px' }}>
              <label className={styles.fieldLabel}>{t('plotter.style.histBins')}</label>
              <input
                type="number"
                min={4}
                max={120}
                className={`${styles.input} ${styles.inputMono}`}
                value={figure.histogram.bins}
                onChange={(e) =>
                  onUpdateFigure({
                    histogram: { ...figure.histogram, bins: Math.max(4, Number(e.target.value) || 24) },
                  })
                }
              />
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.77rem' }}>
              <input
                type="checkbox"
                checked={figure.histogram.density}
                onChange={(e) =>
                  onUpdateFigure({ histogram: { ...figure.histogram, density: e.target.checked } })
                }
              />
              {t('plotter.style.histDensity')}
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.77rem' }}>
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
          </>
        )}

        {figure.mode === 'xy' && traces.length >= 2 && (
          <div className={styles.field} style={{ minWidth: '160px' }}>
            <label className={styles.fieldLabel}>{t('plotter.style.xySource')}</label>
            <select
              className={styles.select}
              value={figure.xyXTraceId ?? traces[0].config.id}
              onChange={(e) => onUpdateFigure({ xyXTraceId: e.target.value })}
            >
              {traces.map((tr) => (
                <option key={tr.config.id} value={tr.config.id}>
                  {tr.config.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Reference Lines (axhline / axvline) */}
      <div>
        <div className={styles.fieldLabel} style={{ marginBottom: '0.35rem' }}>
          {t('plotter.style.refLines')}
        </div>
        <div className={styles.controlRow} style={{ marginBottom: 0 }}>
          <input
            type="number"
            step="any"
            className={`${styles.input} ${styles.inputMono}`}
            style={{ width: '110px' }}
            value={refVal}
            onChange={(e) => setRefVal(e.target.value)}
            placeholder="Value"
          />
          <input
            type="text"
            className={styles.input}
            style={{ width: '160px' }}
            value={refLabel}
            onChange={(e) => setRefLabel(e.target.value)}
            placeholder="Label (optional)"
          />
          <button type="button" className={styles.toolBtn} onClick={() => addRefLine('h')}>
            <Plus size={12} />
            {t('plotter.style.addHLine')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => addRefLine('v')}>
            <Plus size={12} />
            {t('plotter.style.addVLine')}
          </button>
        </div>

        {figure.refLines.length > 0 && (
          <div className={styles.refLineList}>
            {figure.refLines.map((rl) => (
              <span key={rl.id} className={styles.refLinePill}>
                <span>
                  {rl.orientation === 'h' ? 'axhline' : 'axvline'}({rl.value}) · {rl.label}
                </span>
                <button
                  type="button"
                  className={styles.iconBtn}
                  style={{ width: 18, height: 18 }}
                  onClick={() => removeRefLine(rl.id)}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Reproducible Matplotlib Python Code */}
      <div>
        <div className={styles.cardHeader} style={{ marginBottom: '0.35rem' }}>
          <span className={styles.cardTitle}>{t('plotter.style.pythonCode')}</span>
          <button type="button" className={styles.toolBtn} onClick={handleCopyCode}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? t('plotter.style.copied') : t('plotter.style.copyCode')}
          </button>
        </div>
        <pre className={styles.codeBlock}>{pythonCode}</pre>
      </div>
    </div>
  );
}
