import { useEffect, useRef } from 'react';
import type { DeviceId } from '../../lib/serial/devices';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import { IconPlug } from './icons';
import { DEVICE_IDS } from './SerialToolbar';

interface StartProps {
  t: TFunc;
  hasSerial: boolean;
  /** Shown over open ports (the terminal's ×, W6 D700): the way back to the terminal, also on Escape. */
  onClose?: () => void;
  onConnect: () => void;
  onExample: (d: DeviceId) => void;
  /** S6c2 (D299): a saved log from disk into a read-only tab (ux.md "The first minute" step 1). */
  onOpenLog?: (file: Blob, name: string, modified?: number) => unknown;
}

/**
 * The start screen (ux.md "The first minute", plotter ux.md §6): what the tool does in two lines, "Connect a port"
 * (or, without Web Serial, one calm sentence on why and which browsers have it), the seven examples as cards, and the
 * privacy line, with "Open a saved log" under Connect. It covers the terminal's region; opening anything closes it.
 * W6 (R42, D702): reached over open ports by the terminal's ×, it starts with "Back to the terminal" (focused) and a
 * line that the ports and loggers run on.
 */
export default function StartScreen({ t, hasSerial, onClose, onConnect, onExample, onOpenLog }: StartProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const logInput = useRef<HTMLInputElement | null>(null);
  // the latest onClose, so a new function from a render (every batch of a running port) never moves the focus again
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closable = !!onClose;
  useEffect(() => {
    if (!closable) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current?.();
    };
    ref.current?.querySelector<HTMLElement>('[data-testid=serial-start-close]')?.focus({ preventScroll: true });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closable]);
  return (
    <div ref={ref} className={s.start} data-testid="serial-start">
      <div className={s.startInner}>
        {onClose && (
          <div className={s.startBack}>
            <button type="button" className={s.secondary} onClick={onClose} data-testid="serial-start-close">
              {t('serial.start.close')}
            </button>
            <span className={s.hint}>{t('serial.start.closeHint')}</span>
          </div>
        )}
        <h2 className={s.startTitle}>{t('serial.title')}</h2>
        <p className={s.startLead}>{t('serial.start.lead')}</p>
        <p className={s.startLead}>{t('serial.start.lead2')}</p>
        <div className={s.startConnect}>
          {hasSerial ? (
            <>
              <button type="button" className={s.primary} onClick={onConnect} data-testid="serial-start-connect">
                <IconPlug />
                {t('serial.start.connect')}
              </button>
              <span className={s.hint}>{t('serial.start.connectHint')}</span>
            </>
          ) : (
            <p className={s.note} role="note" data-testid="serial-no-serial">{t('serialPhone.noSerial')}</p>
          )}
        </div>
        {onOpenLog && (
          <div className={s.startOpen}>
            <button type="button" className={s.secondary} onClick={() => logInput.current?.click()} title={t('serialFiles.openTitle')} data-testid="serial-start-open-log">
              {t('serialFiles.open')}
            </button>
            <span className={s.hint}>{t('serialFiles.startHint')}</span>
            <input
              ref={logInput}
              type="file"
              accept=".txt,.log,.csv,.tsv,.jsonl,text/plain,text/csv"
              hidden
              tabIndex={-1}
              aria-hidden="true"
              data-testid="serial-start-log-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onOpenLog(f, f.name, f.lastModified);
              }}
            />
          </div>
        )}
        <h3 className={s.startHead}>{t('serial.start.examples')}</h3>
        <ul className={s.cards} data-testid="serial-start-examples">
          {DEVICE_IDS.map((d) => (
            <li key={d}>
              <button type="button" className={s.card} onClick={() => onExample(d)} data-device={d}>
                <span className={s.cardHead}>
                  <span className={s.cardName}>{t(`serial.dev.${d}`)}</span>
                  <span className={s.tag}>{t('serial.start.simulated')}</span>
                </span>
                <span className={s.cardBlurb}>{t(`serial.dev.${d}.blurb`)}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className={s.private}>{t('serial.start.private')}</p>
      </div>
    </div>
  );
}
