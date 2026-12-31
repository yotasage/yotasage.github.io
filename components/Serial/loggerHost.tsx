// The serial monitor's side of the shared loggers' parts (components/Logging/, step L5b of docs/log-hub/engine-steps.md):
// the host they take (what `useLoggers` gives, with a port's name as shown and the raw format), the list's header with its
// fold and its light, and the toolbar's Record, which only the serial monitor has. In the page's first load; what only the
// editor needs is in SerialLoggerEditor.tsx.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import { activeLoggers } from '../../lib/serial/page/values';
import { shownPort } from '../../lib/serial/simPorts';
import type { LoggerInfo } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/Loggers.module.css';
import pp from '../../styles/SerialPorts.module.css';
import type { LoggerEditorHost } from '../Logging/host';
import { FolderAsk } from '../Logging/LogsFolder';
import { LIT_MS, onLightTick } from './lightTimer';
import Popover from './Popover';
import { FoldHead } from './SectionFold';
import type { LoggerLive, Loggers } from './useLoggers';

/** The port a logger names (W2, D661: a simulated one by its port name, SCOMn). */
export const portLabel = (e: Pick<LoggerEntry, 'port' | 'portName'>): string => shownPort(e.port, e.portName);

/** The serial monitor alone can log a port's bytes as they came (D55). */
const CAPABILITIES = { raw: true } as const;

export type SerialLoggerHost = Loggers & LoggerEditorHost;

/** One object as long as the loggers stay the same: the live counters pass it by (they come through `live`). */
export const useLoggerHost = (lo: Loggers): SerialLoggerHost => useMemo(() => ({ ...lo, sourceLabel: portLabel, capabilities: CAPABILITIES }), [lo]);

/**
 * The folded Loggers header's writing light and running count (D351): lit while any logger wrote lines in the last
 * LIT_MS, read from the loggers' live counters on the lights' timer (lightTimer.ts) without a render.
 */
function LoggersLight({ t, infos, running }: { t: TFunc; infos: ReadonlyMap<string, LoggerInfo>; running: number }) {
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

/** The Loggers header (D350, D351) for the shared list (components/Logging/LoggersPanel.tsx): the count is read here, so a tick
 * of the counters draws it again only when the number of running loggers changed. */
export function LoggersHead({ t, live, folded, onFold }: { t: TFunc; live: LoggerLive; folded: boolean; onFold: (fold: boolean) => void }) {
  const running = useSyncExternalStore(live.subscribe, () => activeLoggers([...live.infos.values()]), () => 0);
  return (
    <FoldHead
      title={t('serialLoggers.title')}
      folded={folded}
      onFold={onFold}
      testId="serial-loggers-fold"
      controls="serial-loggers-body"
      summary={<LoggersLight t={t} infos={live.infos} running={running} />}
    />
  );
}

const HISTORY_KEY = 'serial.recordShown';

const IconRecord = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="4.5" fill="currentColor" />
  </svg>
);

function readShown(): boolean {
  try {
    return localStorage.getItem(HISTORY_KEY) === '1';
  } catch {
    return false;
  }
}

/** The toolbar's Record (D28, D151): one click records every line of the port shown; ▾ holds "include the lines already shown". */
export function RecordTools({ t, lo, active, shown }: { t: TFunc; lo: Loggers; active: string | null; shown: () => number }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [withShown, setWithShown] = useState(readShown);
  const ref = useRef<HTMLButtonElement | null>(null);
  const keep = (v: boolean) => {
    setWithShown(v);
    try {
      localStorage.setItem(HISTORY_KEY, v ? '1' : '0');
    } catch {
      // private mode: only not kept
    }
  };
  const go = (h: boolean) => {
    setOpen(false);
    lo.record(h);
  };
  // S6c1 (D286): a saved log's tab is read-only and no logger runs over a finished file, so Record says why it is off
  const file = lo.isFile(active);
  // U2b (R14, D398): with no port shown Record opens its logger in the editor, which asks which port
  const off = file;
  return (
    <div className={tb.group}>
      <button type="button" className={`${tb.btn} ${lg.record}`} disabled={off} title={file ? t('serialLoggers.recordFile') : withShown ? t('serialLoggers.recordShownTitle') : t('serialLoggers.recordTitle')} onClick={() => go(withShown)} data-testid="serial-record">
        <IconRecord />
        {t('serialLoggers.record')}
      </button>
      <button ref={ref} type="button" className={tb.btn} disabled={off || !active} aria-haspopup="dialog" aria-expanded={open && !off && !!active} aria-label={t('serialLoggers.recordOptions')} title={file ? t('serialLoggers.recordFile') : t('serialLoggers.recordOptions')} onClick={() => {
          setCount(shown());
          setOpen(!open);
        }} data-testid="serial-record-menu">
        ▾
      </button>
      <Popover open={open && !off && !!active} label={t('serialLoggers.recordOptions')} anchor={ref} onClose={() => setOpen(false)} testId="serial-record-pop">
        <div className={lg.recordPop}>
          <label className={lg.check}>
            <input type="checkbox" checked={withShown} onChange={(e) => keep(e.target.checked)} data-testid="serial-record-shown" />
            {count === 1 ? t('serialLoggers.includeShown1') : t('serialLoggers.includeShown', { n: count.toLocaleString() })}
          </label>
          <p className={lg.hint}>{t('serialLoggers.recordHint')}</p>
          <button type="button" className={lg.act} data-primary="" onClick={() => go(withShown)} data-testid="serial-record-go">
            {t('serialLoggers.recordNow')}
          </button>
        </div>
      </Popover>
      <FolderAsk t={t} lo={lo} />
    </div>
  );
}
