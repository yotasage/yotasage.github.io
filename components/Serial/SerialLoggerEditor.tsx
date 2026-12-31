// The logger editor as the serial monitor shows it (step L5b of docs/log-hub/engine-steps.md): the shared one
// (components/Logging/LoggerEditor.tsx) with what a serial monitor adds: the Port field, the note about a saved log's tab,
// pins to its tiles, its capture builder, and the names it keeps for the hidden watches. Loaded with the editor only.
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { DEVICE_IDS } from './SerialToolbar';
import LoggerEditor from '../Logging/LoggerEditor';
import { Field } from '../Logging/LoggerCaptures';
import ins from '../../styles/PlotterInspector.module.css';
import type { ListCapture } from '../../lib/logging/page/captureList';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import { refuseName } from '../../lib/serial/page/modelRead';
import { defaultChoice, portChoices, type PortChoice } from '../../lib/serial/page/portChoices';
import { simPortName } from '../../lib/serial/simPorts';
import type { TFunc } from '../../lib/ui/i18n';
import { portLabel, type SerialLoggerHost } from './loggerHost';
import PortSelect from './PortSelect';

export default function SerialLoggerEditor({ t, lo, open, captures, pin, pinned, openCapture }: {
  t: TFunc;
  lo: SerialLoggerHost;
  open: boolean;
  captures: readonly ListCapture[];
  pin: (column: string) => ReactNode;
  pinned: (value: string) => boolean;
  openCapture: (id: string | null) => void;
}) {
  // U2b (R14, R15, D395): the Port field's ports; a logger made with no port shown takes the first (D397)
  const draft = lo.draft;
  const e = draft?.entry;
  const choices = e ? portChoices(lo.sources, lo.profiles, DEVICE_IDS, simPortName, e.port ? { key: e.port, name: e.portName } : undefined) : [];
  const first = e && e.port === '' ? defaultChoice(choices) : null;
  useEffect(() => {
    if (first) lo.setDraft((x) => (x.port === '' ? { ...x, port: first.key, portName: first.name } : x));
  }, [first?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <LoggerEditor
      t={t}
      lo={lo}
      open={open}
      captures={captures}
      sourcePicker={draft && <PortField t={t} lo={lo} e={draft.entry} choices={choices} ask={draft.ask} isNew={draft.isNew} />}
      note={e?.port.startsWith('file:') && <p className={ins.hint} role="note" data-testid="serial-le-filenote">{t('serialLoggers.ed.fileNote')}</p>}
      refuse={refuseName}
      pin={pin}
      pinned={pinned}
      openCapture={openCapture}
      newCapture={() => {
        lo.awaitCapture();
        openCapture(null);
      }}
    />
  );
}

/**
 * U2b (R14, R15, D395, D398, D399): the logger's port. A new logger is made for the port chosen here (open or not: it
 * waits for it); for a saved one the choice is applied with Apply as one undo entry that moves it, and while it runs
 * the editor says first that its file closes and a new one starts on the new port.
 */
function PortField({ t, lo, e, choices, ask, isNew }: { t: TFunc; lo: SerialLoggerHost; e: LoggerEntry; choices: readonly PortChoice[]; ask?: 'new' | 'record'; isNew: boolean }) {
  // the editor draws it again only when the draft changes, so it listens for its logger's state itself
  const state = useSyncExternalStore(lo.live.subscribe, () => lo.live.infos.get(e.id)?.state, () => undefined);
  const saved = isNew ? undefined : lo.list.find((x) => x.id === e.id);
  const open = !!lo.sourceFor(e);
  const label = e.port ? portLabel(e) : '';
  const moving = !!saved && saved.port !== e.port;
  const runs = moving && saved.on && !!lo.sourceFor(saved) && state !== 'stopped';
  return (
    <>
      <Field label={t('serialLoggers.ed.port')}>
        <PortSelect t={t} choices={choices} value={e.port} autoFocus={!!ask} onChange={(c) => lo.setDraft((x) => ({ ...x, port: c.key, portName: c.name }))} testId="serial-le-port" />
      </Field>
      {ask && <p className={ins.hint} role="note" data-testid="serial-le-ask">{t(ask === 'record' ? 'serialLoggers.ed.askRecord' : 'serialLoggers.ed.askNew')}</p>}
      {isNew && e.port && !open && <p className={ins.hint} data-testid="serial-le-waits">{t('serialLoggers.ed.waits', { port: label })}</p>}
      {moving && (
        <p className={ins.hint} role="note" data-testid="serial-le-move" data-running={runs ? '' : undefined}>
          {t(runs ? 'serialLoggers.ed.moveRunning' : 'serialLoggers.ed.move', { port: label })}
          {open ? '' : ` ${t('serialLoggers.ed.moveWaits', { port: label })}`}
        </p>
      )}
    </>
  );
}
