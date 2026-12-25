import React, { useEffect, useState } from 'react';

import { validateVariableName } from '../../lib/calc/parse';
import type { StoredVariable } from '../../lib/calc/storage';
import { formatVariablesTsv, TSV_DIGITS } from '../../lib/calc/tsv';
import type { CalcValue } from '../../lib/calc/value';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Calculator.module.css';

export interface EvaluatedVariableInfo {
  value?: CalcValue;
  numericPart: string;
  unitPart: string;
  displayText: string;
  baseSI: string;
  error?: string;
}

export interface VariablesPanelProps {
  variables: readonly StoredVariable[];
  evaluated: Readonly<Record<string, EvaluatedVariableInfo>>;
  onAdd: (name: string, expr: string) => void;
  onUpdateExpr: (name: string, expr: string) => void;
  onDelete: (name: string) => void;
  onClear: () => void;
  onInsertName: (name: string) => void;
}

async function copyTsv(tsv: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(tsv);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = tsv;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
  return false;
}

export default function VariablesPanel({
  variables,
  evaluated,
  onAdd,
  onUpdateExpr,
  onDelete,
  onClear,
  onInsertName,
}: VariablesPanelProps) {
  const { t } = useI18n();
  const [newName, setNewName] = useState('');
  const [newExpr, setNewExpr] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [copiedExcel, setCopiedExcel] = useState(false);

  useEffect(() => {
    if (!copiedExcel) return;
    const timer = window.setTimeout(() => setCopiedExcel(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedExcel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanExpr = newExpr.trim();
    const nameErr = validateVariableName(cleanName);
    if (nameErr === 'invalid') {
      setAddError(t('calc.vars.errInvalidName'));
      return;
    }
    if (nameErr === 'reserved') {
      setAddError(t('calc.vars.errReservedName', { name: cleanName }));
      return;
    }
    if (!cleanExpr) {
      setAddError(t('calc.vars.errEmptyExpr'));
      return;
    }
    setAddError(null);
    onAdd(cleanName, cleanExpr);
    setNewName('');
    setNewExpr('');
  };

  const handleCopyExcel = async () => {
    const tsv = formatVariablesTsv(
      variables.map((v) => {
        const info = evaluated[v.name];
        return {
          name: v.name,
          expr: v.expr,
          value: info?.value,
          displayText: info?.displayText,
          baseSI: info?.baseSI,
          error: info?.error,
        };
      }),
      {
        name: t('calc.vars.colName'),
        expr: t('calc.vars.colExpr'),
        value: t('calc.vars.colValue'),
        unit: t('calc.vars.colUnit'),
        baseSI: t('calc.vars.colBaseSi'),
      },
      TSV_DIGITS,
    );

    const ok = await copyTsv(tsv);
    if (ok) setCopiedExcel(true);
  };

  return (
    <section className={styles.card} aria-labelledby="calc-vars-heading">
      <div className={styles.cardHeader}>
        <h2 id="calc-vars-heading" className={styles.cardTitle}>
          {t('calc.vars.title')}
        </h2>
        <div className={styles.btnRow}>
          {variables.length > 0 && (
            <>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSmall}`}
                onClick={() => { void handleCopyExcel(); }}
              >
                {copiedExcel ? t('calc.vars.copiedExcel') : t('calc.vars.copyExcel')}
              </button>
              <button
                type="button"
                className={`${styles.btnDanger} ${styles.btnSmall}`}
                onClick={onClear}
              >
                {t('calc.vars.clear')}
              </button>
            </>
          )}
        </div>
      </div>

      {variables.length === 0 ? (
        <p className={styles.emptyPrompt}>{t('calc.vars.empty')}</p>
      ) : (
        <div className={styles.varTableWrap}>
          <table className={styles.varTable}>
            <thead>
              <tr>
                <th>{t('calc.vars.colName')}</th>
                <th>{t('calc.vars.colExpr')}</th>
                <th>{t('calc.vars.colValue')}</th>
                <th>{t('calc.vars.colUnit')}</th>
                <th>{t('calc.vars.colBaseSi')}</th>
                <th aria-label={t('calc.vars.delete')} />
              </tr>
            </thead>
            <tbody>
              {variables.map((v) => {
                const info = evaluated[v.name];
                return (
                  <tr key={v.name}>
                    <td>
                      <button
                        type="button"
                        className={styles.varNameBtn}
                        title={t('calc.vars.insert')}
                        onClick={() => onInsertName(v.name)}
                      >
                        {v.name}
                      </button>
                    </td>
                    <td>
                      <input
                        type="text"
                        className={styles.varInlineInput}
                        value={v.expr}
                        aria-label={`${v.name} ${t('calc.vars.colExpr')}`}
                        onChange={(e) => onUpdateExpr(v.name, e.target.value)}
                      />
                    </td>
                    {info?.error ? (
                      <td colSpan={3} className={styles.varErrCell}>
                        {info.error}
                      </td>
                    ) : (
                      <>
                        <td className={styles.varValCell}>{info?.numericPart ?? '—'}</td>
                        <td className={styles.varValCell}>{info?.unitPart || '—'}</td>
                        <td>
                          <code>{info?.baseSI ?? '—'}</code>
                        </td>
                      </>
                    )}
                    <td>
                      <button
                        type="button"
                        className={`${styles.btnGhost} ${styles.btnSmall}`}
                        aria-label={`${t('calc.vars.delete')} ${v.name}`}
                        title={t('calc.vars.delete')}
                        onClick={() => onDelete(v.name)}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <form className={styles.varAddForm} onSubmit={handleSubmit}>
        <input
          type="text"
          className={styles.varInput}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t('calc.vars.namePlaceholder')}
          aria-label={t('calc.vars.colName')}
          autoComplete="off"
          spellCheck={false}
        />
        <input
          type="text"
          className={styles.varInput}
          value={newExpr}
          onChange={(e) => setNewExpr(e.target.value)}
          placeholder={t('calc.vars.exprPlaceholder')}
          aria-label={t('calc.vars.colExpr')}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className={`${styles.btnPrimary} ${styles.btnSmall}`}>
          {t('calc.vars.add')}
        </button>
      </form>
      {addError && <p className={styles.errorText}>{addError}</p>}
    </section>
  );
}
