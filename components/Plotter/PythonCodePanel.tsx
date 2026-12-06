import { useState } from 'react';
import { IconCheck as Check, IconCopy as Copy } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import styles from '../../styles/Plotter.module.css';
import { exportText, useLatest } from './useHostExport';
import type { PlotHostLink } from './usePlotHost';

/**
 * The dock's Code tab (U2b, F16): the Matplotlib code of the figure, written by the data core over its traces (P3c3b),
 * the newest edit's once a run is done. The figure's fields that shared this tab are in the Inspector.
 */
export default function PythonCodePanel({ plotHost, traces, figure, cursors }: { plotHost: PlotHostLink; traces: PageTrace[]; figure: FigureConfig; cursors: CursorState }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const code =
    useLatest(() => exportText(plotHost, 'python', figure, cursors, { isSiteDark: false, transparentBg: false }).then((r) => r.text), [plotHost, traces, figure, cursors]) ?? '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };
  return (
    <div data-testid="plotter-style-python-code">
      <div className={styles.cardHeader} style={{ marginBottom: '0.25rem' }}>
        <h4 className={styles.cardTitle}>{t('plotter.style.pythonCode')}</h4>
        <button type="button" className={styles.toolBtn} onClick={copy}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? t('plotter.style.copied') : t('plotter.style.copyCode')}
        </button>
      </div>
      <pre className={styles.codeBlock}>{code}</pre>
    </div>
  );
}
