// U1c-1: the FFT page's notes, out of FftTool.tsx: what a send from the plotter brought (P24, on the status line now)
// and the notice when the worker stopped with files only it held (P1b).
import { useRef } from 'react';
import type { HandoffNote } from '../../lib/fft/data/handoff';
import { OPEN_ACCEPT } from '../../lib/fft/data/open';
import { fmtInt, fmtParams } from '../../lib/fft/format';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';
import shell from '../../styles/FftShell.module.css';

export type ReceivedNote = HandoffNote & { dropped: number };

type T = ReturnType<typeof useI18n>['t'];

/** What arrived from the plotter, its range and any dropped datasets, as one sentence. */
export function receivedText(t: T, r: ReceivedNote): string {
  let s = t('fft.received', { ...fmtParams(r.params), range: t(`fft.received.${r.range}` as const), what: t(`fft.received.${r.kind}`, r.params) });
  if (r.filled) s += ` (${t('fft.received.filled', { n: r.filled })})`;
  if (r.names.length > 0) s += ` ${t('fft.received.columns', { names: r.names.join(', ') })}`;
  if (r.pair) s += ` ${t('fft.received.pair', r.pair)}`;
  if (r.mapped) s += ` ${t(r.mapped.filtered ? 'fft.received.mappedFiltered' : 'fft.received.mapped', { n: r.mapped.n, first: r.mapped.first })}`;
  if (r.dropped > 0) s += ` ${t('fft.received.dropped', { n: fmtInt(r.dropped) })}`;
  return s;
}

/** The received note on the status line (`fft-received`), its whole text in the tooltip. */
export function ReceivedStatus({ note }: { note: ReceivedNote }) {
  const { t } = useI18n();
  const text = receivedText(t, note);
  return (
    <span className={shell.statusReceived} role="status" data-testid="fft-received" title={text}>
      {text}
    </span>
  );
}

/** The worker stopped: the files only it held are named, with a way to open them again (`fft-worker-lost`). */
export function LostNotice({ lost, onFiles, onDismiss }: { lost: { files: string[]; sent: number }; onFiles: (files: FileList) => void; onDismiss: () => void }) {
  const { t } = useI18n();
  const reopenRef = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.receivedBanner} role="alert" data-testid="fft-worker-lost">
      {lost.files.length > 0 &&
        (lost.files.length === 1 ? t('fft.wait.lost', { list: lost.files[0] }) : t('fft.wait.lostMany', { n: lost.files.length, list: lost.files.join(', ') }))}
      {lost.sent > 0 && ` ${t('fft.wait.lostSent')}`} {t('fft.wait.lostRest')}{' '}
      {lost.files.length > 0 && (
        <button type="button" className={styles.btn} data-testid="fft-open-again" onClick={() => reopenRef.current?.click()}>
          {t('fft.wait.openAgain')}
        </button>
      )}{' '}
      <button type="button" className={styles.btn} onClick={onDismiss}>
        {t('fft.wait.dismiss')}
      </button>
      <input
        ref={reopenRef}
        type="file"
        multiple
        hidden
        accept={OPEN_ACCEPT}
        onChange={(e) => {
          const files = e.currentTarget.files;
          if (files && files.length > 0) onFiles(files);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
