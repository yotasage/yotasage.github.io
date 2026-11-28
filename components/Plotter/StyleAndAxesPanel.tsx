import { useMemo, useState } from 'react';
import { IconCheck as Check, IconCopy as Copy, IconPlus as Plus, IconX as X } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { generateMatplotlibCode } from '../../lib/plotter/exporters';
import { FigureConfig, LegendPosition, ResolvedTrace } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface StyleAndAxesPanelProps {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
}

export default function StyleAndAxesPanel({
  traces,
  figure,
  onUpdateFigure,
}: StyleAndAxesPanelProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [refVal, setRefVal] = useState('0');
  const [refLabel, setRefLabel] = useState('');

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
      {/* Labels, Legend & Aspect */}
      <div className={styles.controlRow}>
        <div className={styles.field} style={{ flex: '2 1 200px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.figTitle')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.title}
            onChange={(e) => onUpdateFigure({ title: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 140px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.xLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.xLabel}
            onChange={(e) => onUpdateFigure({ xLabel: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 140px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.yLeftLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.yLeftLabel}
            onChange={(e) => onUpdateFigure({ yLeftLabel: e.target.value })}
          />
        </div>
        <div className={styles.field} style={{ flex: '1 1 140px' }}>
          <label className={styles.fieldLabel}>{t('plotter.style.yRightLabel')}</label>
          <input
            type="text"
            className={styles.input}
            value={figure.yRightLabel}
            onChange={(e) => onUpdateFigure({ yRightLabel: e.target.value })}
          />
        </div>
      </div>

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

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.77rem' }}>
          <input
            type="checkbox"
            checked={figure.showMinorGrid}
            onChange={(e) => onUpdateFigure({ showMinorGrid: e.target.checked })}
          />
          {t('plotter.action.minorGrid')}
        </label>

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
