import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { LoggerInfo } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { LIT_MS, onLightTick } from './lightTimer';

/**
 * U1a (R21, D350, D351): the left column's section header as a fold button: the caret, the section's title, and while
 * folded what goes on inside it (`summary`: lights and a count), so a folded section still shows activity. The
 * section's other header buttons (Connect, New logger) stay beside it. `aria-expanded` says the state; the section's
 * body is left out while folded.
 */
export function FoldHead({ title, folded, onFold, testId, controls, summary }: {
  title: string;
  folded: boolean;
  onFold: (fold: boolean) => void;
  testId: string;
  controls: string;
  summary?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={s.foldBtn}
      aria-expanded={!folded}
      aria-controls={folded ? undefined : controls}
      onClick={() => onFold(!folded)}
      data-testid={testId}
    >
      <span className={s.foldCaret} aria-hidden="true">›</span>
      <span className={s.foldTitle}>{title}</span>
      {folded && summary ? <span className={s.foldSummary}>{summary}</span> : null}
    </button>
  );
}

/** The folded Ports header's lights: RX and TX of all ports together, written by PortsPanel's light tick. */
export function PortsLights({ t, open }: { t: TFunc; open: number }) {
  return (
    <>
      <span className={pp.light} data-light="rx" title={t('serial.fold.rxAll')} data-testid="serial-ports-rx-all" />
      <span className={pp.light} data-light="tx" data-kind="tx" title={t('serial.fold.txAll')} data-testid="serial-ports-tx-all" />
      <span className={s.foldCount} data-testid="serial-ports-open-count">{t('serial.fold.open', { n: open })}</span>
    </>
  );
}

/**
 * The folded Loggers header's writing light and running count (D351): lit while any logger wrote lines in the last
 * LIT_MS, read from the loggers' live counters on the lights' timer (lightTimer.ts) without a render.
 */
export function LoggersLight({ t, infos, running }: { t: TFunc; infos: ReadonlyMap<string, LoggerInfo>; running: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const infosRef = useRef(infos);
  infosRef.current = infos;
  useEffect(() => {
    let last = -1;
    let until = 0;
    return onLightTick(() => {
      let n = 0;
      for (const i of infosRef.current.values()) n += i.lines + i.bytes;
      const at = performance.now();
      if (last >= 0 && n !== last) until = at + LIT_MS;
      last = n;
      ref.current?.toggleAttribute('data-on', at < until);
    });
  }, []);
  return (
    <>
      <span ref={ref} className={pp.light} data-light="write" title={t('serial.fold.writing')} data-testid="serial-loggers-light" />
      <span className={s.foldCount} data-testid="serial-loggers-running">{t('serial.fold.running', { n: running })}</span>
    </>
  );
}
