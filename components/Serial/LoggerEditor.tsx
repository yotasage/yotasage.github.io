// The Inspector's Logger (S5c2, design.md "One home per control", ux.md "Logger editor"): name and file, the rule's
// include and exclude steps, the format and its time, Values and row (V4: the values it picks, "New capture…", what
// one row holds and when it is written, LoggerRow.tsx), start and stop, rotation, where it saves (this browser, or a
// folder: LogsFolder.tsx), its colour, and the live preview over the port's last 200 lines: the trial's verdict (a
// runaway regex named, D156), how many lines matched and each value's range, the file's header and newest rows as the
// engine writes them (D605) and a CSV sample. A new logger starts with one click (D150).
import { useEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { DEVICE_IDS } from './SerialToolbar';
import { fileName, type RotateSpec } from '../../lib/serial/logger/rotate';
import { LOCAL_ZONE, type LogFormat, type TimeKind } from '../../lib/serial/logger/format';
import type { StartSpec, StopSpec } from '../../lib/serial/logger/gate';
import type { LoggerSpec } from '../../lib/serial/logger/logger';
import type { RuleStep } from '../../lib/serial/logger/rule';
import type { LoggerEntry } from '../../lib/serial/page/loggers';
import { defaultChoice, portChoices } from '../../lib/serial/page/portChoices';
import PortSelect from './PortSelect';
import type { TFunc } from '../../lib/ui/i18n';
import { simPortName } from '../../lib/serial/simPorts';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import '../../lib/ui/i18nRegister/serialLoggerEd';
import ins from '../../styles/PlotterInspector.module.css';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import { countText, portLabel, stateText } from './LoggersPanel';
import { DestSection } from './LogsFolder';
import { CapturesSection, Field, MarkedRow, Section, ValuesSection, whereText } from './LoggerCaptures';
import { capturesOf } from '../../lib/serial/logger/capture';
import { parseTemplate } from '../../lib/serial/logger/template';
import { valuesOf, type ListCapture } from '../../lib/serial/page/captureList';
import { colsOf } from '../../lib/serial/page/captureEdit';
import { checkLoggerValues } from '../../lib/serial/page/loggerValues';
import { rowValues, unknownNames } from '../../lib/serial/page/loggerRow';
import { RowSection } from './LoggerRow';
import type { Loggers, PreviewState } from './useLoggers';

/**
 * V4: the names a logger's row can write (its values in the engine's order, or an inline logger's capture columns)
 * and what V1b's check says of its values, headers, columns and template (null when the template's own notes say it).
 */
function rowOf(e: LoggerEntry, list: readonly ListCapture[]): { names: string[]; problem: string | null } {
  const inline = e.values ? [] : [...new Set(capturesOf(e.spec).flatMap((c) => colsOf(c).map((x) => x.name)))];
  const names = rowValues(e.values, list, inline);
  const tpl = e.spec.format === 'text' ? e.spec.template : undefined;
  if (tpl !== undefined && (!parseTemplate(tpl).parts || unknownNames(tpl, names).length > 0)) return { names, problem: null };
  const c = checkLoggerValues({ ...e, spec: { ...e.spec, template: tpl } }, { ...e.spec, template: tpl }, new Set(valuesOf(list).map((v) => v.name)));
  return { names, problem: c.problem ? c.problem.detail : null };
}

const num = (v: string): number | undefined => {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
};

function PreviewView({ t, p, spec, colour }: { t: TFunc; p: PreviewState; spec: LoggerSpec; colour: string }) {
  const format = spec.format;
  if (p.kind === 'idle') return null;
  if (p.kind === 'trying') return <p className={ins.hint} role="status" data-testid="serial-le-trying">{t('serialLoggers.ed.trying')}</p>;
  if (p.kind === 'nolines') return <p className={ins.hint} data-testid="serial-le-nolines">{t('serialLoggers.ed.noLines')}</p>;
  if (p.kind === 'runaway') {
    return (
      <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-runaway">
        {t('serialLoggers.ed.runaway', { where: whereText(t, p.where, spec), s: (p.ms / 1000).toFixed(1), line: p.line + 1 })}
        <code className={lg.code}>{p.text.length > 80 ? `${p.text.slice(0, 80)}…` : p.text}</code>
      </p>
    );
  }
  if (p.kind === 'error') {
    return (
      <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-error">
        {t('serialLoggers.ed.bad', { where: whereText(t, p.where, spec), message: p.message })}
      </p>
    );
  }
  const r = p.result;
  return (
    <div className={lg.preview} data-testid="serial-le-preview">
      <p className={lg.matches} data-testid="serial-le-preview-count">
        {t('serialLoggers.ed.matches', { n: r.records, of: r.given })}
        {r.ranges.map((x) => `; ${x.name}: ${x.min} … ${x.max}`).join('')}
        {r.unmatched > 0 ? ` · ${t('serialLoggers.unmatched', { n: r.unmatched })}` : ''}
      </p>
      {p.untried && <p className={ins.hint}>{t('serialLoggers.ed.untried')}</p>}
      {r.marked.length > 0 && (
        <>
          <span className={ins.label}>{t('serialLoggers.ed.lastLines')}</span>
          <div className={lg.marked} style={{ '--lg-c': colour } as CSSProperties} title={t('serialLoggers.ed.lastLinesTitle')} data-testid="serial-le-marked">
            {r.marked.map((m, i) => <MarkedRow key={i} m={m} />)}
          </div>
        </>
      )}
      {format !== 'raw' && r.head.length > 0 && (
        <>
          <span className={ins.label}>{t('serialLoggers.ed.fileRows', { file: r.file })}</span>
          <pre className={lg.rows} data-testid="serial-le-head" data-skipped={r.skipped}>{r.head.join('\n')}</pre>
          {r.skipped > 0 && <p className={ins.hint} data-testid="serial-le-skipped">{t('serialLoggers.ed.skipped', { n: r.skipped })}</p>}
        </>
      )}
      {r.columns.length > 0 && (
        <>
          <span className={ins.label}>{t('serialLoggers.ed.csvSample')}</span>
          <div className={lg.tableWrap}>
            <table className={lg.table} data-testid="serial-le-csv">
              <thead>
                <tr>{r.columns.map((c) => <th key={c}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {r.rows.map((row, i) => (
                  <tr key={i}>{row.map((c, k) => <td key={k}>{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function LoggerEditor({ t, lo, open, pin, pinned, captures, openCapture }: { t: TFunc; lo: Loggers; open: boolean; pin?: (column: string) => ReactNode; /** BL667: whether a value has (or, on a new logger, will have) a tile of the logger's port. */ pinned?: (value: string) => boolean; captures: readonly ListCapture[]; openCapture?: (id: string | null) => void }) {
  useSyncExternalStore(lo.live.subscribe, lo.live.get, () => 0);
  const draft = lo.draft;
  // S6c1 (D289): Escape closes the editor from anywhere on the page, as × does, once nothing else took the key (the
  // find bar, a selection, a field's own list, typing in the terminal) and no dialog, menu or phone sheet is open
  const editing = !!draft;
  const close = lo.closeEditor;
  // U2b (R14, R15, D395): the Port field's ports; a logger made with no port shown takes the first (D397)
  const de = draft?.entry;
  const choices = de ? portChoices(lo.sources, lo.profiles, DEVICE_IDS, simPortName, de.port ? { key: de.port, name: de.portName } : undefined) : [];
  const first = de && de.port === '' ? defaultChoice(choices) : null;
  useEffect(() => {
    if (first) lo.setDraft((x) => (x.port === '' ? { ...x, port: first.key, portName: first.name } : x));
  }, [first?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!editing) return undefined;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || ev.isComposing) return;
      for (const el of document.querySelectorAll('[data-sheet], dialog[open], [role=dialog], [role=alertdialog], [role=menu], [aria-modal=true]')) {
        if (el.getClientRects().length > 0) return;
      }
      ev.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, close]);
  if (!draft) return null;
  if (!open) return null;
  const e: LoggerEntry = draft.entry;
  const spec = e.spec;
  const set = (fn: (s: LoggerSpec) => LoggerSpec) => lo.setDraft((x) => ({ ...x, spec: fn(x.spec) }));
  const steps = spec.rule?.steps ?? [];
  const setSteps = (next: RuleStep[]) => set((x) => ({ ...x, rule: { ...x.rule, steps: next } }));
  const changed = draft.isNew || JSON.stringify(e) !== draft.base;
  const info = lo.live.infos.get(e.id);
  const port = lo.sourceFor(e);
  const st = draft.isNew ? null : stateText(t, lo.list.find((x) => x.id === e.id) ?? e, info, port, lo.blocked[e.id]);
  const start: StartSpec = spec.start ?? { kind: 'now' };
  const stop: StopSpec = spec.stop ?? { kind: 'manual' };
  const rot: RotateSpec = spec.rotate ?? {};
  const rotKind = rot.midnight ? 'midnight' : rot.size ? 'size' : rot.every ? 'every' : 'none';
  const name = spec.name.trim() || 'log';
  // S6c1 (D290): the kind word only when the name does not say it already ("New logger", not "New logger · logger")
  const headName = draft.isNew ? t('serialLoggers.ed.new') : spec.name;
  const kindWord = t('serialLoggers.ed.kind');
  const headSays = headName.toLocaleLowerCase().includes(kindWord.toLocaleLowerCase());
  const pending = (draft.add ?? []).filter((c) => !captures.some((x) => x.id === c.id));
  const row = spec.format === 'raw' ? null : rowOf(e, pending.length > 0 ? [...captures, ...pending] : captures);
  const valuesMode = !!e.values || capturesOf(spec).length === 0;
  return (
    <aside className={ins.inspector} data-testid="serial-logger-editor" aria-label={t('serialLoggers.ed.title')}>
      <div className={ins.head}>
        <span className={lg.dot} style={{ background: e.colour }} aria-hidden="true" />
        <span className={ins.title}>
          {headName}
          {!headSays && <span className={ins.titleKind}> · {kindWord}</span>}
        </span>
        <button type="button" className={s.railBtn} onClick={lo.closeEditor} aria-label={t('serialLoggers.ed.close')} title={t('serialLoggers.ed.close')} data-testid="serial-le-close">
          ×
        </button>
      </div>
      <div className={ins.body}>
        <div className={lg.actions}>
          {draft.isNew ? (
            <>
              <button type="button" className={lg.act} data-primary="" disabled={!lo.canSave} onClick={() => lo.saveDraft(true)} data-testid="serial-le-start">
                {t('serialLoggers.start')}
              </button>
              <button type="button" className={lg.act} disabled={!lo.canSave} onClick={() => lo.saveDraft(false)} data-testid="serial-le-save">
                {t('serialLoggers.ed.saveStopped')}
              </button>
              <button type="button" className={lg.act} onClick={lo.closeEditor} data-testid="serial-le-cancel">
                {t('serialLoggers.ed.cancel')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className={lg.act} data-primary="" disabled={!changed || !lo.canSave} onClick={() => lo.saveDraft(false)} title={e.on ? t('serialLoggers.ed.applyRunning') : undefined} data-testid="serial-le-apply">
                {t('serialLoggers.ed.apply')}
              </button>
              <button type="button" className={lg.act} disabled={!changed} onClick={() => lo.edit(e.id)} data-testid="serial-le-revert">
                {t('serialLoggers.ed.revert')}
              </button>
              {st && <span className={lg.edState} data-state={st.kind}>{st.text}</span>}
            </>
          )}
        </div>
        {e.port.startsWith('file:') && (
          <p className={ins.hint} role="note" data-testid="serial-le-filenote">{t('serialLoggers.ed.fileNote')}</p>
        )}
        {!draft.isNew && info && (
          <p className={lg.counters} data-testid="serial-le-counters">
            {countText(t, info.records, info.bytes)} · {info.files === 1 ? t('serialLoggers.files1') : t('serialLoggers.files', { n: info.files })}
          </p>
        )}

        <Section title={t('serialLoggers.ed.secName')}>
          <Field label={t('serialLoggers.ed.name')}>
            <input type="text" value={spec.name} maxLength={60} onChange={(ev) => set((x) => ({ ...x, name: ev.target.value }))} data-testid="serial-le-name" />
          </Field>
          <p className={ins.hint} data-testid="serial-le-filename">{t('serialLoggers.ed.fileName', { file: fileName(name, Date.now(), LOCAL_ZONE, spec.format) })}</p>
          <PortField t={t} lo={lo} e={e} choices={choices} ask={draft.ask} isNew={draft.isNew} />
          <Field label={t('serialLoggers.ed.colour')}>
            <ColorSwatchPicker value={e.colour} ariaLabel={t('serialLoggers.colour', { name: spec.name })} onChange={(hex) => (draft.isNew ? lo.setDraft((x) => ({ ...x, colour: hex.toLowerCase() })) : lo.setColour(e.id, hex))} testId="serial-le-colour" />
          </Field>
        </Section>

        <Section title={t('serialLoggers.ed.secRule')} testId="serial-le-rule">
          {steps.length === 0 && <p className={ins.hint}>{t('serialLoggers.ed.everyLine')}</p>}
          {steps.map((st2, i) => (
            <div key={i} className={lg.step} data-testid="serial-le-step">
              <select value={st2.kind} aria-label={t('serialLoggers.ed.stepKind')} onChange={(ev) => setSteps(steps.map((x, k) => (k === i ? { ...x, kind: ev.target.value as RuleStep['kind'] } : x)))}>
                <option value="include">{t('serialLoggers.ed.include')}</option>
                <option value="exclude">{t('serialLoggers.ed.exclude')}</option>
              </select>
              <input type="text" value={st2.text} spellCheck={false} aria-label={t('serialLoggers.ed.stepText')} onChange={(ev) => setSteps(steps.map((x, k) => (k === i ? { ...x, text: ev.target.value } : x)))} data-testid="serial-le-step-text" />
              <button type="button" className={`${lg.tog} ${st2.regex ? lg.on : ''}`} aria-pressed={!!st2.regex} title={t('serialLoggers.ed.regex')} onClick={() => setSteps(steps.map((x, k) => (k === i ? { ...x, regex: !x.regex } : x)))} data-testid="serial-le-step-regex">.*</button>
              <button type="button" className={`${lg.tog} ${st2.caseSensitive !== false ? lg.on : ''}`} aria-pressed={st2.caseSensitive !== false} title={t('serialLoggers.ed.case')} onClick={() => setSteps(steps.map((x, k) => (k === i ? { ...x, caseSensitive: x.caseSensitive === false ? undefined : false } : x)))}>Aa</button>
              <button type="button" className={lg.x} aria-label={t('serialLoggers.ed.stepRemove')} title={t('serialLoggers.ed.stepRemove')} onClick={() => setSteps(steps.filter((_, k) => k !== i))}>×</button>
            </div>
          ))}
          <div className={lg.row2}>
            <button type="button" className={lg.link} onClick={() => setSteps([...steps, { kind: 'include', text: '' }])} data-testid="serial-le-add-include">{t('serialLoggers.ed.addInclude')}</button>
            <button type="button" className={lg.link} onClick={() => setSteps([...steps, { kind: 'exclude', text: '' }])} data-testid="serial-le-add-exclude">{t('serialLoggers.ed.addExclude')}</button>
          </div>
        </Section>

        <Section title={t('serialLoggers.ed.secFormat')} testId="serial-le-format-sec">
          <Field label={t('serialLoggers.ed.format')}>
            <select value={spec.format} onChange={(ev) => set((x) => ({ ...x, format: ev.target.value as LogFormat }))} data-testid="serial-le-format">
              {(['csv', 'text', 'json', 'raw'] as const).map((f) => <option key={f} value={f}>{t(`serialLoggers.fmt.${f}`)}</option>)}
            </select>
          </Field>
          {spec.format !== 'raw' && (
            <Field label={t('serialLoggers.ed.time')}>
              <select value={spec.time ?? 'iso'} onChange={(ev) => set((x) => ({ ...x, time: ev.target.value as TimeKind }))} data-testid="serial-le-time">
                {(['iso', 'utc', 'since', 'unix', 'none'] as const).map((k) => <option key={k} value={k}>{t(`serialLoggers.time.${k}`)}</option>)}
              </select>
            </Field>
          )}
          {spec.format === 'raw' && <p className={ins.hint}>{t('serialLoggers.ed.rawNote')}</p>}
        </Section>

        {row && (
          <Section title={t(valuesMode ? 'serialLoggers.ed.secValues' : 'serialLoggers.ed.secCapture')} testId="serial-le-capture">
            {/* V2a (D562): a logger picks values of the list; one from before with its own captures keeps them (D551) */}
            {valuesMode
              ? <ValuesSection t={t} e={e} captures={captures} add={draft.add} setEntry={lo.setDraft} pin={pin} rename={(from, to) => void lo.renameValue(from, to)} openCapture={openCapture} newCapture={openCapture ? () => {
                lo.awaitCapture();
                openCapture(null);
              } : undefined} waiting={!!draft.waitFor} />
              : <CapturesSection t={t} spec={spec} set={set} preview={lo.preview} colour={e.colour} />}
            {/* BL667 (D730): a pinned tile is a tile of the port and the value: it does not follow this logger's steps */}
            {valuesMode && pinned && steps.some((x) => x.text !== '') && (e.values ?? []).some(pinned) && <p className={ins.hint} role="note" data-testid="serial-le-pin-every">{t('serialLoggers.ed.pinEvery')}</p>}
            {/* V4 (R29, R32): what one row holds and when it is written */}
            <RowSection t={t} e={e} names={row.names} setEntry={lo.setDraft} problem={row.problem} />
          </Section>
        )}

        <Section title={t('serialLoggers.ed.secStart')} testId="serial-le-gate">
          <Field label={t('serialLoggers.ed.start')}>
            <select value={start.kind === 'manual' || start.kind === 'at' ? 'now' : start.kind} onChange={(ev) => set((x) => ({ ...x, start: gateOf(ev.target.value, true, x.start) as StartSpec }))} data-testid="serial-le-start-kind">
              {(['now', 'pattern', 'lines', 'after'] as const).map((k) => <option key={k} value={k}>{t(`serialLoggers.start.${k}`)}</option>)}
            </select>
          </Field>
          <GateValue t={t} g={start} onChange={(g) => set((x) => ({ ...x, start: g as StartSpec }))} />
          <Field label={t('serialLoggers.ed.stop')}>
            <select value={stop.kind === 'at' ? 'manual' : stop.kind} onChange={(ev) => set((x) => ({ ...x, stop: gateOf(ev.target.value, false, x.stop) as StopSpec }))} data-testid="serial-le-stop-kind">
              {(['manual', 'pattern', 'lines', 'after'] as const).map((k) => <option key={k} value={k}>{t(`serialLoggers.stop.${k}`)}</option>)}
            </select>
          </Field>
          <GateValue t={t} g={stop} onChange={(g) => set((x) => ({ ...x, stop: g as StopSpec }))} />
        </Section>

        <Section title={t('serialLoggers.ed.secRotate')} testId="serial-le-rotate">
          <Field label={t('serialLoggers.ed.rotate')}>
            <select value={rotKind} onChange={(ev) => set((x) => ({ ...x, rotate: rotateOf(ev.target.value) }))} data-testid="serial-le-rotate-kind">
              {(['none', 'size', 'every', 'midnight'] as const).map((k) => <option key={k} value={k}>{t(`serialLoggers.rotate.${k}`)}</option>)}
            </select>
          </Field>
          {rotKind === 'size' && (
            <Field label={t('serialLoggers.ed.sizeMb')}>
              <input type="text" inputMode="decimal" value={rot.size ? String(Math.round((rot.size / 1_048_576) * 100) / 100) : ''} onChange={(ev) => set((x) => ({ ...x, rotate: { size: Math.max(1024, Math.round((num(ev.target.value) ?? 1) * 1_048_576)) } }))} data-testid="serial-le-size" />
            </Field>
          )}
          {rotKind === 'every' && (
            <Field label={t('serialLoggers.ed.everyMin')}>
              <input type="text" inputMode="decimal" value={rot.every ? String(rot.every / 60) : ''} onChange={(ev) => set((x) => ({ ...x, rotate: { every: Math.max(1, (num(ev.target.value) ?? 60) * 60) } }))} data-testid="serial-le-rotate-every" />
            </Field>
          )}
        </Section>

        <Section title={t('serialLoggers.ed.secDest')} testId="serial-le-dest">
          <DestSection t={t} lo={lo} e={e} isNew={draft.isNew} />
        </Section>

        <Section title={t('serialLoggers.ed.secPreview')} testId="serial-le-preview-sec">
          <PreviewView t={t} p={lo.preview} spec={spec} colour={e.colour} />
        </Section>
      </div>
    </aside>
  );
}

function gateOf(kind: string, isStart: boolean, prev: StartSpec | StopSpec | undefined): StartSpec | StopSpec | undefined {
  if (kind === 'now') return undefined;
  if (kind === 'manual') return isStart ? { kind: 'manual' } : undefined;
  if (prev && prev.kind === kind) return prev;
  if (kind === 'pattern') return { kind: 'pattern', pattern: { text: '' } };
  if (kind === 'lines') return { kind: 'lines', count: 100 };
  return { kind: 'after', seconds: 60 };
}

function rotateOf(kind: string): RotateSpec | undefined {
  if (kind === 'size') return { size: 10 * 1_048_576 };
  if (kind === 'every') return { every: 3600 };
  if (kind === 'midnight') return { midnight: true };
  return undefined;
}

function GateValue({ t, g, onChange }: { t: TFunc; g: StartSpec | StopSpec; onChange: (g: StartSpec | StopSpec) => void }) {
  if (g.kind === 'pattern') {
    return (
      <div className={lg.step}>
        <input type="text" value={g.pattern.text} spellCheck={false} aria-label={t('serialLoggers.ed.gatePattern')} placeholder={t('serialLoggers.ed.gatePattern')} onChange={(ev) => onChange({ ...g, pattern: { ...g.pattern, text: ev.target.value } })} data-testid="serial-le-gate-pattern" />
        <button type="button" className={`${lg.tog} ${g.pattern.regex ? lg.on : ''}`} aria-pressed={!!g.pattern.regex} title={t('serialLoggers.ed.regex')} onClick={() => onChange({ ...g, pattern: { ...g.pattern, regex: !g.pattern.regex } })}>.*</button>
      </div>
    );
  }
  if (g.kind === 'lines') {
    return (
      <Field label={t('serialLoggers.ed.lines')}>
        <input type="text" inputMode="numeric" value={g.count} onChange={(ev) => onChange({ ...g, count: Math.max(0, Math.floor(num(ev.target.value) ?? 0)) })} data-testid="serial-le-gate-lines" />
      </Field>
    );
  }
  if (g.kind === 'after') {
    return (
      <Field label={t('serialLoggers.ed.seconds')}>
        <input type="text" inputMode="decimal" value={g.seconds} onChange={(ev) => onChange({ ...g, seconds: num(ev.target.value) ?? 0 })} data-testid="serial-le-gate-seconds" />
      </Field>
    );
  }
  return null;
}

/**
 * U2b (R14, R15, D395, D398, D399): the logger's port. A new logger is made for the port chosen here (open or not: it
 * waits for it); for a saved one the choice is applied with Apply as one undo entry that moves it, and while it runs
 * the editor says first that its file closes and a new one starts on the new port.
 */
function PortField({ t, lo, e, choices, ask, isNew }: { t: TFunc; lo: Loggers; e: LoggerEntry; choices: ReturnType<typeof portChoices>; ask?: 'new' | 'record'; isNew: boolean }) {
  const saved = isNew ? undefined : lo.list.find((x) => x.id === e.id);
  const open = !!lo.sourceFor(e);
  const label = e.port ? portLabel(t, e) : '';
  const moving = !!saved && saved.port !== e.port;
  const runs = moving && saved.on && !!lo.sourceFor(saved) && lo.live.infos.get(e.id)?.state !== 'stopped';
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
