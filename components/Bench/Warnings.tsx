import React, { useContext, useEffect, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { DiagKind, InstrumentView } from '../../lib/bench/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import { DiagOpenContext } from './diagOpen';

/** The kinds the worker counts as warnings (X2), in the order they are listed. */
const WARNINGS: readonly DiagKind[] = ['missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen', 'rxError'];
/** Kinds worth a line that are not warnings: HOLD as the meter reports it (none does yet, D60). */
const INFO: readonly DiagKind[] = ['hold'];

interface Props {
  inst: InstrumentView;
  client: BenchClient;
  t: TFunc;
  /** Where the focus goes once the warnings are acknowledged (the button itself is gone then). */
  onAcked?: () => void;
}

/** The warning mark's words: "3 new warnings since you last acknowledged. Show them." */
export function warnLabel(n: number, t: TFunc): string {
  return n === 1 ? t('bench.warn.markOne') : t('bench.warn.markMany', { n });
}

/**
 * The warnings of one instrument (W4), at the top of its card's back and of the Bench view's details: how many are
 * new since the visitor last acknowledged them (X2's `diag.unseen`, which the mark on the card and the front
 * shows), how many in all since it connected, "Acknowledge" (`ackDiagnostics` up to the newest entry, so the mark
 * goes until something new happens), and the counts per kind, asked of the worker whenever a new entry came. HOLD (as
 * the meter reports it, D60) is listed apart: it is not a warning. A missed answer near a start or stop of the
 * meter's own log is a missed answer like any other (D61).
 *
 * Step X5: "Show the history" (`data-act="diag-open"`) opens the diagnostics view on this instrument (every entry,
 * filters), through `DiagOpenContext`.
 */
export default function Warnings({ inst, client, t, onAcked }: Props) {
  const d = inst.diag;
  const open = useContext(DiagOpenContext);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const key = inst.key;
  const last = d !== undefined ? d.last : 0;
  useEffect(() => {
    let gone = false;
    client.diagnostics({ key, limit: 0 }).then((r) => {
      if (gone) return;
      const mine = r.instruments.find((i) => i.key === key);
      setCounts(mine !== undefined ? (mine.counts as Record<string, number>) : null);
    }, () => {});
    return () => { gone = true; };
  }, [client, key, last]);
  if (d === undefined) return null;

  const list = (kinds: readonly DiagKind[]): { kind: DiagKind; n: number }[] =>
    counts === null ? [] : kinds.map((kind) => ({ kind, n: counts[kind] ?? 0 })).filter((x) => x.n > 0);
  const warned = list(WARNINGS);
  const info = list(INFO);
  const ack = (): void => {
    void client.ackDiagnostics(d.last, key).then(() => { if (onAcked) onAcked(); }, () => {});
  };

  return (
    <section className={styles.warn} data-testid="bench-warnings" data-unseen={d.unseen} aria-label={t('bench.warn.title')}>
      <div className={styles.warnHead}>
        <h4 className={styles.warnTitle}>{t('bench.warn.title')}</h4>
        <p className={styles.warnNew} data-new={d.unseen > 0 ? '' : undefined}>
          {d.unseen > 0 ? <><span className={styles.troubleMark} aria-hidden="true" /> {d.unseen === 1 ? t('bench.warn.newOne') : t('bench.warn.newMany', { n: d.unseen })}</> : t(d.warnings > 0 ? 'bench.warn.none' : 'bench.warn.never')}
          {d.warnings > 0 && <span className={styles.dim}> · {t('bench.warn.total', { n: d.warnings })}</span>}
        </p>
        {d.unseen > 0 && (
          <button type="button" className={styles.btnSmall} data-act="ack" title={t('bench.warn.ackHelp')} onClick={ack}>{t('bench.warn.ack')}</button>
        )}
      </div>
      {(warned.length > 0 || info.length > 0) && (
        <ul className={styles.warnKinds}>
          {warned.map((x) => <li key={x.kind} data-kind={x.kind}>{t(`bench.warn.kind.${x.kind}`)} <b>{x.n}</b></li>)}
          {info.length > 0 && (
            <li data-info="">
              <span className={styles.dim}>{t('bench.warn.info')}:</span>{' '}
              {info.map((x, i) => (
                <span key={x.kind} data-kind={x.kind}>
                  {i > 0 && ' · '}{t(`bench.warn.kind.${x.kind}`)} <b>{x.n}</b>
                </span>
              ))}
            </li>
          )}
        </ul>
      )}
      {open !== null && (
        <div className={styles.warnFoot}>
          <button type="button" className={styles.btnSmall} data-act="diag-open" title={t('bench.diag.openOneHelp')} onClick={() => open.diagnostics(key)}>{t('bench.diag.openOne')}</button>
        </div>
      )}
    </section>
  );
}
