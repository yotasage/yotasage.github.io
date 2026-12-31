// A second tool in small, for area `parts` of `npm run ui` (../serial/ui-logging-parts.mjs, steps L5a and L5b of
// docs/log-hub/engine-steps.md): the loggers' shared parts of components/Logging/ with the smallest host they take, one by
// one here, then the list with the editor in tool.tsx (`__parts.tool()` shows it in their place, `__parts.tool(true)` with
// the capture builder, L10). No ports, no tiles, no raw log, nothing of the serial monitor. It is type-checked with the
// rest of the repo, so a member the parts begin to need, or something they take from a tool, shows here first.
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CapturesSection, MarkedRow, Section, ValuesSection, whereText } from '../../../components/Logging/LoggerCaptures';
import { DestSection } from '../../../components/Logging/DestSection';
import type { LoggersHost, PreviewState } from '../../../components/Logging/host';
import { FolderAsk, folderWanted, NoteText, ReconnectBar, RemoveQuestion } from '../../../components/Logging/LogsFolder';
import { RowSection } from '../../../components/Logging/LoggerRow';
import type { LoggerSpec } from '../../../lib/logging/logger';
import type { ListCapture } from '../../../lib/logging/page/captureList';
import { previewLogger } from '../../../lib/logging/page/loggerPreview';
import type { LoggerEntry } from '../../../lib/logging/page/loggers';
import { rowValues } from '../../../lib/logging/page/loggerRow';
import { en as loggers } from '../../../lib/ui/i18n/serialLoggers';
import { en as editor } from '../../../lib/ui/i18n/serialLoggerEd';
import { en as logs } from '../../../lib/ui/i18n/serialLogs';
import { registerI18n, translate } from '../../../lib/ui/i18nCore';
import { SmallTool } from './tool';

for (const words of [loggers, editor, logs]) registerI18n(words, {});
const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

const LINES = ['temp=21.5 hum=40', 'boot', 'temp=21.7 hum=41'].map((text, i) => ({ text, time: 1_767_000_000_000 + i * 1000, flags: 0 }));
const CAPTURES: ListCapture[] = [{ id: 'c1', kind: 'pairs', values: [{ name: 'temp', unit: '°C' }, { name: 'hum', label: 'hum' }] }];
const picks: LoggerEntry = { id: 'l1', port: 'source-1', portName: 'Bench PC', spec: { name: 'room', format: 'csv' }, on: true, colour: '#4f46e5', dest: 'browser', values: ['temp'] };
const own: LoggerEntry = { id: 'l2', port: 'source-1', portName: 'Bench PC', spec: { name: 'own', format: 'text', captures: [{ kind: 'regex', pattern: 'temp=(?<temp>[\\d.]+)' }] }, on: false, colour: '#0f766e', dest: 'folder' };

type Hosted = Pick<LoggersHost, 'logs' | 'asking'>;
const state = { e: picks, own, host: { logs: { canPick: true, folder: { kind: 'none' }, note: null }, asking: null } as { logs: Partial<Hosted['logs']>; asking: Hosted['asking'] } };
const calls: unknown[][] = [];
const note = (...c: unknown[]) => void calls.push(c);

function Tool() {
  const [, draw] = useState(0);
  const set = (fn: () => void) => {
    fn();
    flushSync(() => draw((n) => n + 1)); // drawn when the call is done, so a check can look at once
  };
  const { e } = state;
  const setEntry = (fn: (x: LoggerEntry) => LoggerEntry) => set(() => void (state.e = fn(state.e)));
  const setOwn = (fn: (s: LoggerSpec) => LoggerSpec) => set(() => void (state.own = { ...state.own, spec: fn(state.own.spec) }));
  const setLogs = (x: Partial<Hosted['logs']>) => set(() => void (state.host = { ...state.host, logs: { ...state.host.logs, ...x } }));
  const lo: LoggersHost = {
    list: [e, state.own],
    asking: state.host.asking,
    logs: {
      ...(state.host.logs as Pick<LoggersHost['logs'], 'canPick' | 'folder' | 'note'>),
      choose: async () => {
        note('choose');
        const ok = (window as unknown as { __pick?: boolean }).__pick;
        setLogs(ok ? { folder: { kind: 'ready', name: 'Measurements' }, note: null } : { note: { why: 'cancel', message: '' } });
        return ok;
      },
      reconnect: async () => {
        note('reconnect');
        setLogs({ folder: { kind: 'ready', name: 'Measurements' } });
      },
      clearNote: () => setLogs({ note: null }),
    },
    setDraft: setEntry,
    setDest: (id, dest) => {
      note('setDest', id, dest);
      setEntry((x) => ({ ...x, dest }));
    },
    cancelRemove: () => set(() => void (state.host = { ...state.host, asking: null })),
    remove: (id, force) => {
      note('remove', id, !!force);
      set(() => void (state.host = { ...state.host, asking: null }));
    },
  };
  const preview: PreviewState = { kind: 'ok', result: previewLogger(state.own.spec, LINES), untried: false };
  Object.assign(window, { __parts: { state, calls, tool: (builder = false) => flushSync(() => root.render(<SmallTool key={`${builder}`} t={t} captures={CAPTURES} lines={LINES.map((x) => x.text)} builder={builder} />)), logs: setLogs, ask: (lines: number) => set(() => void (state.host = { ...state.host, asking: { id: e.id, name: e.spec.name, lines } })), format: (format: LoggerSpec['format']) => setEntry((x) => ({ ...x, spec: { ...x.spec, format } })) } });
  return (
    <>
      <FolderAsk t={t} lo={lo} />
      {folderWanted(lo) && <ReconnectBar t={t} lo={lo} />}
      <NoteText t={t} note={null} onClose={() => undefined} />
      <Section title="Values and row" testId="values">
        <ValuesSection t={t} e={e} captures={CAPTURES} setEntry={setEntry} rename={(from, to) => note('rename', from, to)} />
        <RowSection t={t} e={e} names={rowValues(e.values, CAPTURES)} setEntry={setEntry} problem={null} />
      </Section>
      <Section title="Captures" testId="captures">
        <CapturesSection t={t} spec={state.own.spec} set={setOwn} preview={preview} colour={own.colour} />
        <MarkedRow m={{ text: 'temp=21.5', taken: true, match: [0, 9], groups: [{ name: 'temp', start: 5, end: 9 }] }} />
        <p data-testid="where">{whereText(t, 'capture', state.own.spec)}</p>
      </Section>
      <Section title="Saves to" testId="dest">
        <DestSection t={t} lo={lo} e={e} isNew={false} />
      </Section>
      <RemoveQuestion t={t} lo={lo} />
    </>
  );
}

const root = createRoot(document.getElementById('root') as HTMLElement);
root.render(<Tool />);
