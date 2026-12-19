import React, { useEffect, useMemo, useRef, useState } from 'react';

import { type EvalResult, evaluateNotebook } from '../../lib/calc/eval';
import {
  DEFAULT_NOTEBOOK_TEXT,
  loadNotebookMode,
  saveNotebookMode,
  type NotebookEditorMode,
} from '../../lib/calc/storage';
import { formatBaseSIAscii, formatValueTsvText, sanitizeTsvCell, TSV_DIGITS } from '../../lib/calc/tsv';
import { type CalcValue, formatValueCopyText } from '../../lib/calc/value';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Calculator.module.css';
import PillTabs, { type PillTabItem } from '../UI/PillTabs';

export interface NotebookViewProps {
  text: string;
  onChange: (next: string) => void;
  sharedVars: Readonly<Record<string, CalcValue>>;
  onClear: () => void;
}

const SAMPLE_PHASOR = `# Complex Impedance & RF Power
R_s = 50 Ohm
X_L = j * 2 * pi * 10 MHz * 470 nH
Z_load = R_s + X_L
Z_par = Z_load || 100 Ohm

# dBm to Watts and Back
P_tx = 30 dBm in W
P_rx = 50 mW in dBm`;

const SAMPLE_CALCULUS = `# Symbolic Derivatives & Integrals
diff(x^3 + 2*sin(x), x)
d/dx(exp(-2*x) * cos(3*x))
int(3*x^2 + 1/x, x)

# Definite Integrals (FTC + Gauss-Kronrod)
int(sin(x), x, 0, pi)
int(exp(-x^2), x, 0, 1)`;

/** A line's copy: every digit of a value, whatever the display format; a symbolic result as shown. */
const copyTextOf = (r: EvalResult): string => (r.kind === 'value' ? formatValueCopyText(r.value) : r.text);

export default function NotebookView({
  text,
  onChange,
  sharedVars,
  onClear,
}: NotebookViewProps) {
  const { t } = useI18n();
  const [copiedLine, setCopiedLine] = useState<number | null>(null);
  const [copiedSheet, setCopiedSheet] = useState(false);
  const lineRefs = useRef<Array<HTMLInputElement | null>>([]);
  // Read after mount so the server render and the first client render agree.
  const [mode, setMode] = useState<NotebookEditorMode>('lines');
  useEffect(() => {
    setMode(loadNotebookMode());
  }, []);
  const changeMode = (next: NotebookEditorMode) => {
    setMode(next);
    saveNotebookMode(next);
  };
  const modeTabs = useMemo<PillTabItem<NotebookEditorMode>[]>(
    () => [
      { id: 'lines', label: t('calc.notebook.modeLines') },
      { id: 'text', label: t('calc.notebook.modeText') },
    ],
    [t],
  );

  const rawLines = useMemo(() => text.split(/\r?\n/), [text]);
  const evaluation = useMemo(() => evaluateNotebook(text, sharedVars), [text, sharedVars]);

  const focusLine = (idx: number, cursorPos: number) => {
    window.requestAnimationFrame(() => {
      const el = lineRefs.current[idx];
      if (!el) return;
      el.focus();
      const clamped = Math.max(0, Math.min(cursorPos, el.value.length));
      el.setSelectionRange(clamped, clamped);
    });
  };

  const handleLineChange = (idx: number, value: string) => {
    const next = [...rawLines];
    next[idx] = value;
    onChange(next.join('\n'));
  };

  const handleLineKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const raw = rawLines[idx] ?? '';
    const selStart = el.selectionStart ?? raw.length;
    const selEnd = el.selectionEnd ?? raw.length;

    if (e.key === 'Enter') {
      e.preventDefault();
      const before = raw.slice(0, selStart);
      const after = raw.slice(selEnd);
      const next = [...rawLines];
      next.splice(idx, 1, before, after);
      onChange(next.join('\n'));
      focusLine(idx + 1, 0);
    } else if (e.key === 'Backspace' && selStart === 0 && selEnd === 0 && idx > 0) {
      e.preventDefault();
      const prevLen = rawLines[idx - 1].length;
      const next = [...rawLines];
      next.splice(idx - 1, 2, `${rawLines[idx - 1]}${raw}`);
      onChange(next.join('\n'));
      focusLine(idx - 1, prevLen);
    } else if (e.key === 'Delete' && selStart === raw.length && selEnd === raw.length && idx < rawLines.length - 1) {
      e.preventDefault();
      const next = [...rawLines];
      next.splice(idx, 2, `${raw}${rawLines[idx + 1]}`);
      onChange(next.join('\n'));
      focusLine(idx, selStart);
    } else if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      focusLine(idx - 1, Math.min(selStart, rawLines[idx - 1].length));
    } else if (e.key === 'ArrowDown' && idx < rawLines.length - 1) {
      e.preventDefault();
      focusLine(idx + 1, Math.min(selStart, rawLines[idx + 1].length));
    }
  };

  const handleLinePaste = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!/\r?\n/.test(pasted)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const raw = rawLines[idx] ?? '';
    const selStart = el.selectionStart ?? raw.length;
    const selEnd = el.selectionEnd ?? raw.length;
    const parts = pasted.split(/\r?\n/);
    const before = raw.slice(0, selStart);
    const after = raw.slice(selEnd);
    parts[0] = `${before}${parts[0]}`;
    const lastCursor = parts[parts.length - 1].length;
    parts[parts.length - 1] = `${parts[parts.length - 1]}${after}`;
    const next = [...rawLines];
    next.splice(idx, 1, ...parts);
    onChange(next.join('\n'));
    focusLine(idx + parts.length - 1, lastCursor);
  };

  const handleAddLine = () => {
    const next = [...rawLines, ''];
    onChange(next.join('\n'));
    focusLine(next.length - 1, 0);
  };

  const handleCopyLine = async (lineNumber: number, valueText: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(valueText);
        setCopiedLine(lineNumber);
        window.setTimeout(() => setCopiedLine((cur) => (cur === lineNumber ? null : cur)), 1300);
      } catch {
        // ignore clipboard failure
      }
    }
  };

  const handleCopyTsv = async () => {
    const rows = evaluation.lines
      .filter((line) => line.kind !== 'empty')
      .map((line) => {
        const res =
          line.result
            ? line.result.kind === 'value'
              ? sanitizeTsvCell(formatValueTsvText(line.result.value, TSV_DIGITS))
              : sanitizeTsvCell(line.result.text, true)
            : line.kind === 'error'
              ? sanitizeTsvCell(`ERROR: ${line.error ?? ''}`, true)
              : '';
        const base = line.result?.kind === 'value' ? formatBaseSIAscii(line.result.value, TSV_DIGITS) : '';
        return `${line.lineNumber}\t${sanitizeTsvCell(line.raw)}\t${res}\t${base}`;
      });
    const payload = ['Line\tExpression\tResult\tBase SI', ...rows].join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(payload);
        setCopiedSheet(true);
        window.setTimeout(() => setCopiedSheet(false), 1600);
      } catch {
        // ignore
      }
    }
  };

  return (
    <section className={styles.card} aria-labelledby="calc-notebook-heading">
      <div className={styles.cardHeader}>
        <div>
          <h2 id="calc-notebook-heading" className={styles.cardTitle}>
            {t('calc.notebook.title')}
          </h2>
          <p className={styles.cardSubtitle}>{t('calc.notebook.subtitle')}</p>
        </div>

        <div className={styles.btnRow}>
          <PillTabs<NotebookEditorMode>
            items={modeTabs}
            value={mode}
            onChange={changeMode}
            ariaLabel={t('calc.notebook.modeAria')}
            size="sm"
          />
          <span className={styles.chipsLabel}>{t('calc.notebook.samples')}</span>
          <button
            type="button"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            onClick={() => onChange(DEFAULT_NOTEBOOK_TEXT)}
          >
            {t('calc.notebook.sampleRc')}
          </button>
          <button
            type="button"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            onClick={() => onChange(SAMPLE_PHASOR)}
          >
            {t('calc.notebook.samplePhasor')}
          </button>
          <button
            type="button"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            onClick={() => onChange(SAMPLE_CALCULUS)}
          >
            {t('calc.notebook.sampleCalc')}
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSmall}`}
            onClick={() => { void handleCopyTsv(); }}
          >
            {copiedSheet ? t('calc.vars.copiedExcel') : t('calc.notebook.copyTsv')}
          </button>
          <button
            type="button"
            className={`${styles.btnDanger} ${styles.btnSmall}`}
            onClick={onClear}
          >
            {t('calc.notebook.clear')}
          </button>
        </div>
      </div>

      {mode === 'text' ? (
        <div className={styles.notebookSplit}>
          <textarea
            className={styles.notebookTextarea}
            value={text}
            onChange={(e) => onChange(e.target.value)}
            aria-label={t('calc.notebook.aria')}
            rows={Math.max(12, evaluation.lines.length + 2)}
            spellCheck={false}
            autoComplete="off"
          />

          <div className={styles.notebookGutter} aria-live="polite">
            {evaluation.lines.map((line) => (
              <div key={line.lineNumber} className={styles.notebookRow}>
                <span className={styles.notebookLineNum}>{line.lineNumber}</span>
                {line.kind === 'comment' && (
                  <span className={styles.notebookComment}>#</span>
                )}
                {(line.kind === 'value' || line.kind === 'symbolic') && line.result && (
                  <button
                    type="button"
                    className={`${styles.notebookValBtn} ${styles.notebookRowVal}`}
                    title={t('calc.notebook.clickToCopy')}
                    onClick={() => { void handleCopyLine(line.lineNumber, copyTextOf(line.result!)); }}
                  >
                    {copiedLine === line.lineNumber ? t('calc.result.copied') : `= ${line.result.text}`}
                  </button>
                )}
                {line.kind === 'error' && (
                  <span className={`${styles.notebookErr} ${styles.notebookRowErr}`} title={line.error}>
                    {line.error}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.notebookSheet} role="region" aria-label={t('calc.notebook.aria')}>
          {evaluation.lines.map((line, idx) => {
            const hasResult =
              ((line.kind === 'value' || line.kind === 'symbolic') && Boolean(line.result)) ||
              line.kind === 'error';
            return (
              <div
                key={line.lineNumber}
                className={`${styles.notebookLine} ${hasResult ? styles.notebookLineWithResult : ''}`}
              >
                <div className={styles.notebookInputCell}>
                  <span className={styles.notebookLineNum} aria-hidden="true">
                    {line.lineNumber}
                  </span>
                  <input
                    ref={(el) => {
                      lineRefs.current[idx] = el;
                    }}
                    type="text"
                    className={`${styles.notebookLineInput} ${line.kind === 'comment' ? styles.notebookInputComment : ''}`}
                    value={rawLines[idx] ?? ''}
                    onChange={(e) => handleLineChange(idx, e.target.value)}
                    onKeyDown={(e) => handleLineKeyDown(idx, e)}
                    onPaste={(e) => handleLinePaste(idx, e)}
                    aria-label={t('calc.notebook.lineAria', { line: line.lineNumber })}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>

                <div
                  className={`${styles.notebookResultCell} ${hasResult ? '' : styles.notebookResultEmpty}`}
                  aria-live="polite"
                >
                  {line.kind === 'comment' && (
                    <span className={styles.notebookComment} aria-hidden="true">#</span>
                  )}
                  {(line.kind === 'value' || line.kind === 'symbolic') && line.result && (
                    <button
                      type="button"
                      className={styles.notebookValBtn}
                      title={t('calc.notebook.clickToCopy')}
                      onClick={() => { void handleCopyLine(line.lineNumber, copyTextOf(line.result!)); }}
                    >
                      {copiedLine === line.lineNumber ? t('calc.result.copied') : `= ${line.result.text}`}
                    </button>
                  )}
                  {line.kind === 'error' && (
                    <span className={styles.notebookErr} role="status">
                      {line.error}
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          <div className={styles.notebookFooter}>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
              onClick={handleAddLine}
            >
              + {t('calc.notebook.addLine')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
