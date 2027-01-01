// Several logs selected in the Logs view (W3, R43, D670–D679): how many, their size in all, the ones being written that
// Delete, Download and Save leave out, and the actions on all of them at once (Delete asks once, naming the count;
// Download and Save to folder go one log after another, each a wait on the status line as for one log). In the details'
// place at desktop width; under the browser as a bar on a phone (< 768 px), where the details are another pane. Part of
// the Logs view's lazy part, with its words (serialLogView.ts).
import { useEffect, useRef, useState } from 'react';
import { type PickPlan } from '../../lib/serial/page/logPick';
import { rowActions } from '../../lib/logging/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import lg from '../../styles/Loggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import { formatBytes } from '../../lib/logging/page/bytes';
import type { Loggers } from './useLoggers';

export interface LogSelectionProps {
  t: TFunc;
  lo: Loggers;
  plan: PickPlan;
  /** Logs deleted so far of a Delete under way, or null. */
  busy: { done: number; of: number } | null;
  bar: boolean;
  onDelete: () => void;
  onClear: () => void;
}

export default function LogSelection({ t, lo, plan, busy, bar, onDelete, onClear }: LogSelectionProps) {
  const L = lo.logs;
  const n = plan.rows.length;
  const w = plan.writing.length;
  const [doing, setDoing] = useState(false);
  const run = useRef(false);
  // a Delete under way shows its count only past 150 ms (every wait is shown; short ones show nothing)
  const [late, setLate] = useState(false);
  const on = busy !== null;
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const id = setTimeout(() => setLate(true), 150);
    return () => clearTimeout(id);
  }, [on]);

  const each = async (act: 'download' | 'save') => {
    if (run.current) return;
    run.current = true;
    setDoing(true);
    try {
      for (const r of plan.rows) {
        const a = rowActions(r, L.canPick);
        if (act === 'download' && a.download) await L.download(r);
        // the first save asks for the folder (or its permission) inside this click; a refusal stops the rest
        else if (act === 'save' && a.save && !(await L.save(r))) break;
      }
    } finally {
      run.current = false;
      setDoing(false);
    }
  };
  const canDownload = plan.rows.some((r) => rowActions(r, L.canPick).download);
  const canSave = plan.rows.some((r) => rowActions(r, L.canPick).save);
  const go = plan.go.length;

  return (
    <section className={bar ? v.selBar : v.selPanel} aria-labelledby="serial-logsel-count" data-testid="serial-logsel" data-n={n}>
      <h2 id="serial-logsel-count" className={v.selCount} aria-live="polite" data-testid="serial-logsel-count">
        {n === 1 ? t('serialLogView.sel.count1') : t('serialLogView.sel.count', { n })}
        <span className={v.selSize} data-testid="serial-logsel-size">{t('serialLogView.sel.size', { size: formatBytes(plan.bytes) })}</span>
      </h2>
      {w > 0 && (
        <p className={v.selNote} data-testid="serial-logsel-writing">
          {w === 1 ? t('serialLogView.sel.writing1') : t('serialLogView.sel.writing', { n: w })}
        </p>
      )}
      {late && busy && (
        <p className={v.selNote} role="status" data-testid="serial-logsel-busy">
          {t('serialLogView.sel.deleting', { n: busy.done, of: busy.of })}
        </p>
      )}
      <div className={v.acts}>
        <button type="button" className={lg.act} disabled={go === 0 || on} onClick={onDelete} title={go === 0 ? t('serialLogView.sel.deleteNone') : t('serialLogView.sel.deleteTitle')} data-testid="serial-logsel-delete">
          {go === 1 ? t('serialLogView.sel.delete1') : t('serialLogView.sel.delete', { n: go })}
        </button>
        <button type="button" className={lg.act} disabled={!canDownload || doing || on} onClick={() => void each('download')} title={t('serialLogView.sel.downloadTitle')} data-testid="serial-logsel-download">
          {t('serialLogView.download')}
        </button>
        {L.canPick && (
          <button type="button" className={lg.act} disabled={!canSave || doing || on} onClick={() => void each('save')} title={t('serialLogView.sel.saveTitle')} data-testid="serial-logsel-save">
            {t('serialLogView.save')}
          </button>
        )}
        <button type="button" className={lg.act} disabled={on} onClick={onClear} title={t('serialLogView.sel.clearTitle')} data-testid="serial-logsel-clear">
          {t('serialLogView.sel.clear')}
        </button>
      </div>
      {!bar && <p className={v.selHint}>{t('serialLogView.sel.hint')}</p>}
    </section>
  );
}
