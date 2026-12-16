// FFT P1b (U1c-1; U7 out of ./FftNotes.tsx and loaded only when it shows, ./lazy.tsx): the notice when the worker
// stopped with files only it held.
import { useRef } from 'react';
import { OPEN_ACCEPT } from '../../lib/fft/data/accept';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';

/** The worker stopped: the files only it held are named, with a way to open them again (`fft-worker-lost`). */
export default function LostNotice({ lost, onFiles, onDismiss }: { lost: { files: string[]; sent: number }; onFiles: (files: FileList) => void; onDismiss: () => void }) {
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
