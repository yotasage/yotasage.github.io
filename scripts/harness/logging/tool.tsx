// The loggers' list and editor in a second tool in small (step L5b of docs/log-hub/engine-steps.md), shown by parts.tsx: one
// source that is always there, a captures list, and nothing else: no port field, no raw format, no pins, no view of the
// saved logs; with `builder` (L10) the capture builder beside them, on the source's own lines, with no tiles, Guide or
// terminal. Its hosts are what a tool has to write itself. The loggers are the engine's own, planned as a tool's
// worker plans them and writing to files in memory, so a check can read what a press led to.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import CaptureBuilder from '../../../components/Logging/CaptureBuilder';
import type { CaptureBuilderHost, EditorDraft, LoggerEditorHost, PreviewState } from '../../../components/Logging/host';
import LoggerEditor from '../../../components/Logging/LoggerEditor';
import { LoggersPanel } from '../../../components/Logging/LoggersPanel';
import { useCaptureEdit } from '../../../components/Logging/useCaptureEdit';
import { ArraySource } from '../../../lib/logging/arraySource';
import { LoggerSet, type Logger } from '../../../lib/logging/logger';
import '../../../lib/logging/mods';
import { applyInLists } from '../../../lib/logging/page/captureBuild';
import { previewLogger } from '../../../lib/logging/page/loggerPreview';
import { pickAwaited } from '../../../lib/logging/page/loggerRow';
import { newLoggerId, nextColour, placedSpec, planLoggers, uniqueName, type LoggerEntry, type Placed } from '../../../lib/logging/page/loggers';
import { planEntries, plannedSpec } from '../../../lib/logging/page/capturePlan';
import type { ListCapture } from '../../../lib/logging/page/captureList';
import { MemorySink } from '../../../lib/logging/sink';
import { compileSteps } from '../../../lib/logging/stepsCompile';
import type { LoggerInfo } from '../../../lib/logging/worker/protocol';
import type { TFunc } from '../../../lib/ui/i18n';

const FROM = { key: 'link:bench', name: 'Bench PC' };
const COLOURS = ['#0072b2', '#d55e00', '#009e73'];

const sink = new MemorySink();
const source = new ArraySource();
const engine = new LoggerSet({ sink });
const running = new Map<string, Logger>();
const placed = new Map<string, Placed>();
const infos = new Map<string, LoggerInfo>();
const files = new Map<string, { name: string }[]>();
const subs = new Set<() => void>();
let version = 0;
const live = {
  subscribe: (fn: () => void) => {
    subs.add(fn);
    return () => void subs.delete(fn);
  },
  get: () => version,
  infos,
  files,
};

/** The engine's loggers as the counters show them. */
function tell() {
  for (const [id, g] of running) infos.set(id, { key: 1, name: g.spec.name, state: g.state, pause: g.pause, lines: g.lines, records: g.records, unmatched: g.unmatched, bytes: g.bytes, files: g.files, file: g.file?.name ?? null, columns: g.columnNames });
  files.clear();
  for (const f of sink.files) files.set(f.logger, [...(files.get(f.logger) ?? []), f]);
  version++;
  flushSync(() => subs.forEach((fn) => fn()));
}

const NOTHING = () => undefined;

export function SmallTool({ t, captures: given, lines, builder = false }: { t: TFunc; captures: readonly ListCapture[]; lines: readonly string[]; builder?: boolean }) {
  const [captures, setCaptures] = useState(given);
  const ed = useCaptureEdit(NOTHING);
  const [list, setListState] = useState<LoggerEntry[]>([]);
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [asking, setAsking] = useState<LoggerEditorHost['asking']>(null);
  const setList = (next: LoggerEntry[], caps = captures) => {
    const plan = planEntries(caps, next, compileSteps);
    for (const op of planLoggers(plan.entries, placed, (key) => (key === FROM.key ? 'src' : null), new Set())) {
      const g = running.get(op.id), p = placed.get(op.id), e = plan.entries.find((x) => x.id === op.id);
      if (op.op === 'add' && e) {
        running.set(op.id, engine.add(op.spec));
        placed.set(op.id, { key: 1, source: op.source, spec: placedSpec(e, op.source), on: true, dest: op.dest, port: e.port });
      } else if (op.op === 'remove' && g) {
        engine.remove(g);
        for (const m of [running, placed, infos]) m.delete(op.id);
      } else if (g && p && (op.op === 'arm' || op.op === 'stop')) {
        if (op.op === 'arm') g.arm();
        else g.stopNow();
        p.on = op.op === 'arm';
      }
    }
    setListState(next);
    tell();
  };
  const patch = (id: string, x: Partial<LoggerEntry>) => setList(list.map((e) => (e.id === id ? { ...e, ...x } : e)));
  const preview: PreviewState = draft
    ? { kind: 'ok', result: previewLogger(plannedSpec(draft.entry, captures, compileSteps).spec, lines.map((text, i) => ({ text, time: 1_767_000_000_000 + i * 1000, flags: 0 }))), untried: false }
    : { kind: 'idle' };
  const open = (entry: LoggerEntry, isNew: boolean) => setDraft({ entry, isNew, base: isNew ? '' : JSON.stringify(entry) });
  const lo: LoggerEditorHost = {
    list,
    live,
    draft,
    preview,
    canSave: !!draft?.entry.spec.name.trim(),
    blocked: {},
    refusals: {},
    capabilities: { raw: false },
    logs: { canPick: false, folder: { kind: 'none' }, note: null, choose: async () => undefined, reconnect: async () => undefined, clearNote: () => undefined },
    asking,
    sourceFor: (e) => (e.port === FROM.key ? { state: 'open' } : null),
    sourceLabel: (e) => e.portName,
    newLogger: () => open({ id: newLoggerId(list), port: FROM.key, portName: FROM.name, spec: { name: uniqueName(list, 'log'), format: 'text' }, on: true, colour: nextColour(list, COLOURS), dest: 'browser', values: [] }, true),
    edit: (id) => open(list.find((e) => e.id === id) as LoggerEntry, false),
    closeEditor: () => setDraft(null),
    setDraft: (fn) => setDraft((d) => d && { ...d, entry: fn(d.entry) }),
    saveDraft: (start) => {
      if (!draft) return;
      const e = draft.isNew ? { ...draft.entry, on: start } : draft.entry;
      setList(draft.isNew ? [...list, e] : list.map((x) => (x.id === e.id ? e : x)));
      open(e, false);
    },
    start: (id) => patch(id, { on: true }),
    stop: (id) => patch(id, { on: false }),
    resume: (id) => running.get(id)?.resume(),
    setColour: (id, colour) => patch(id, { colour }),
    setDest: (id, dest) => patch(id, { dest }),
    renameValue: NOTHING,
    cancelRemove: () => setAsking(null),
    remove: (id, force) => {
      const n = infos.get(id)?.records ?? 0;
      if (!force && n > 0) {
        setAsking({ id, name: list.find((e) => e.id === id)?.spec.name ?? '', lines: n });
        return;
      }
      setAsking(null);
      setList(list.filter((e) => e.id !== id));
      if (draft?.entry.id === id) setDraft(null);
    },
  };
  /** The lines so far, the first ones and those that came; one function for good, as the source is always the same. */
  const newest = useRef(() => {
    const out = lines.map((text, n) => ({ n, text }));
    for (let n = 0; n < source.end; n++) out.push({ n: lines.length + n, text: source.text(n) });
    return out.slice(-200);
  });
  const caps: CaptureBuilderHost = {
    list: captures,
    lines: newest.current,
    apply: async (capture) => {
      const r = applyInLists({ captures: [...captures], loggers: list }, capture);
      if (!('added' in r)) return { problem: r.problem };
      setCaptures(r.value.captures);
      setList(r.value.loggers, r.value.captures);
      // the open logger as the list has it now (a value renamed), and what "New capture…" waited for
      setDraft((d) => {
        const e = d && r.value.loggers.find((x) => x.id === d.entry.id);
        return d && pickAwaited(e && JSON.stringify(d.entry) === d.base ? { ...d, entry: e, base: JSON.stringify(e) } : d, r.value.captures);
      });
      return { capture: r.value.captures.find((x) => x.id === capture.id) as ListCapture };
    },
    used: (value) => ({ loggers: list.filter((e) => e.values?.includes(value)).map((e) => ({ id: e.id, label: e.spec.name })) }),
  };
  const newCapture = () => {
    setDraft((d) => d && { ...d, waitFor: captures.map((x) => x.id) });
    ed.openCapture(null);
  };
  Object.assign(window, {
    __tool: {
      list,
      captures,
      /** Lines arrive from the source. */
      feed: (texts: readonly string[]) => {
        for (const x of texts) {
          source.add(x, performance.now(), 0);
          engine.lines(source, source.end - 1, source.end, 'src');
        }
        tell();
      },
      files: () => sink.files.map((f) => ({ logger: f.logger, name: f.name, closed: sink.closed.has(f), text: sink.text(f) })),
    },
  });
  // the list scrolls in the height its column gives it, so its place is a column of some height
  return (
    <div data-testid="tool" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
      <div style={{ display: 'flex', flex: '1 1 240px', flexDirection: 'column', height: 260, minWidth: 0 }}><LoggersPanel t={t} lo={lo} /></div>
      <div style={{ flex: '1 1 300px', minWidth: 0 }}><LoggerEditor t={t} lo={lo} open captures={captures} {...(builder ? { openCapture: ed.openCapture, newCapture } : {})} /></div>
      {builder && ed.ask && <div style={{ flex: '1 1 300px', minWidth: 0 }}><CaptureBuilder t={t} ed={ed} host={caps} open onLogger={lo.edit} /></div>}
    </div>
  );
}
