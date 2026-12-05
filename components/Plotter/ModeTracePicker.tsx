import { useId } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { pickModeTrace } from '../../lib/plotter/layout';
import type { FigureConfig } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface ModeTracePickerProps {
  traces: PageTrace[];
  figure: FigureConfig;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
}

/**
 * The trace Histogram or Eye mode uses (F15): shows it and lets the visitor choose another. One trace for now;
 * several come with N5. Renders nothing in other modes.
 */
export default function ModeTracePicker({ traces, figure, onUpdateFigure }: ModeTracePickerProps) {
  const { t } = useI18n();
  const id = useId();
  if (figure.mode !== 'histogram' && figure.mode !== 'eye') return null;
  const visible = traces.filter((tr) => tr.config.visible);
  const used = pickModeTrace(traces, figure);
  const isEye = figure.mode === 'eye';
  return (
    <div className={styles.field} style={{ minWidth: '150px', maxWidth: '240px' }}>
      <label className={styles.fieldLabel} htmlFor={id}>
        {t(isEye ? 'plotter.mode.eyeTrace' : 'plotter.mode.histTrace')}
      </label>
      <select
        id={id}
        className={styles.select}
        data-testid="plotter-mode-trace"
        value={used?.config.id ?? ''}
        disabled={visible.length === 0}
        title={t('plotter.mode.traceHint')}
        onChange={(e) =>
          onUpdateFigure(
            isEye
              ? { eye: { ...figure.eye, traceId: e.target.value } }
              : { histogram: { ...figure.histogram, traceId: e.target.value } }
          )
        }
      >
        {visible.length === 0 && <option value="">{t('plotter.mode.noTrace')}</option>}
        {visible.map((tr) => (
          <option key={tr.config.id} value={tr.config.id}>
            {tr.config.label}
          </option>
        ))}
      </select>
    </div>
  );
}
