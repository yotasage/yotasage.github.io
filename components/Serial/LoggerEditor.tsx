// The Inspector's Logger (S5c2, design.md "One home per control", ux.md "Logger editor"): name and file, the rule's
// include and exclude steps, the captures (a regex whose named groups are the CSV columns, with units), the format and
// its time, throttling, start and stop, rotation, where it saves (this browser, or a folder: LogsFolder.tsx), its colour,
// and the live preview over the port's last 200 lines: the trial's verdict (a runaway regex named, D156), how many lines
// matched and each value's range, the file's first rows and a CSV sample. A new logger starts with one click (D150).
import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { regexGroups, type ColumnSpec, type RegexCaptureSpec } from '../../lib/serial/logger/capture';
import { fileName, type RotateSpec } from '../../lib/serial/logger/rotate';
import { LOCAL_ZONE, type LogFormat, type TimeKind } from '../../lib/serial/logger/format';
import type { StartSpec, StopSpec } from '../../lib/serial/logger/gate';
import type { LoggerSpec } from '../../lib/serial/logger/logger';
import type { RuleStep } from '../../lib/serial/logger/rule';
import type { MarkedLine } from '../../lib/serial/page/loggerPreview';
import type { LoggerEntry } from '../../lib/serial/page/loggers';
import type { TFunc } from '../../lib/ui/i18n';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import '../../lib/ui/i18nRegister/serialLoggerEd';
import ins from '../../styles/PlotterInspector.module.css';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import { IconPanel } from './icons';
import { countText, portLabel, stateText } from './LoggersPanel';
import { DestSection } from './LogsFolder';
import type { Loggers, PreviewState } from './useLoggers';

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  const [closed, setClosed] = useState(false);
  return (
    <section className={ins.section} data-testid={testId}>
      <button type="button" className={ins.sectionHead} aria-expanded={!closed} onClick={() => setClosed(!closed)}>
        <span className={ins.chev} aria-hidden="true">›</span>
        {title}
      </button>
      {!closed && <div className={ins.sectionBody}>{children}</div>}
    </section>
  );
}

function Field({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <label className={ins.field} data-testid={testId}>
      <span className={ins.label}>{label}</span>
      <span className={ins.ctrl}>{children}</span>
    </label>
  );
}

const num = (v: string): number | undefined => {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** The named groups of a capture pattern (its CSV columns). */
function groupNames(pattern: string): string[] {
  try {
    return regexGroups(pattern).filter((g): g is string => !!g);
  } catch {
    return [];
  }
}

/** The first capture with a new pattern, its columns' units kept by name, and the CSV columns following the groups.
 * U2a adapter: the editor edits `captures[0]` and keeps any later captures as they are (their rows are U2b's). */
function withPattern(spec: LoggerSpec, pattern: string, units: Record<string, string>): LoggerSpec {
  const first = spec.captures?.[0];
  const rest = spec.captures?.slice(1) ?? [];
  if (pattern === '' && rest.length === 0) {
    const { captures: _c, columns: _k, ...other } = spec;
    return other;
  }
  const names = groupNames(pattern);
  const caps = [...rest];
  if (pattern !== '') {
    const cap: RegexCaptureSpec = { kind: 'regex', pattern, ...(first?.kind === 'regex' && first.caseSensitive === false ? { caseSensitive: false } : {}) };
    if (names.some((n) => units[n])) cap.columns = names.map((n): ColumnSpec => (units[n] ? { name: n, unit: units[n] } : { name: n }));
    caps.unshift(cap);
  }
  for (const c of rest) for (const n of c.kind === 'regex' ? c.columns?.map((x) => x.name) ?? groupNames(c.pattern) : c.names ?? []) if (!names.includes(n)) names.push(n);
  const extra = (spec.columns ?? []).filter((c) => c === 'deviceTime' || c === 'source' || c === 'line');
  return { ...spec, captures: caps, columns: names.length > 0 ? ['time', ...extra, ...names] : undefined };
}

function unitsOf(spec: LoggerSpec): Record<string, string> {
  const out: Record<string, string> = {};
  const first = spec.captures?.[0];
  if (first?.kind === 'regex') for (const c of first.columns ?? []) if (c.unit) out[c.name] = c.unit;
  return out;
}

/** S6c1 (D282): one of the last lines, the capture's match tinted in the logger's colour and each group more strongly. */
function MarkedRow({ m }: { m: MarkedLine }) {
  const parts: ReactNode[] = [];
  if (!m.match) parts.push(m.text);
  else {
    const [ms, me] = m.match;
    const inner: ReactNode[] = [];
    let at = ms;
    for (const g of [...m.groups].sort((a, b) => a.start - b.start)) {
      if (g.start < at || g.start >= me) continue; // a nested or look-around group: the outer one is marked
      const end = Math.min(g.end, me);
      if (g.start > at) inner.push(m.text.slice(at, g.start));
      inner.push(<mark key={g.start} className={lg.group} title={g.name} data-group={g.name}>{m.text.slice(g.start, end)}</mark>);
      at = end;
    }
    if (at < me) inner.push(m.text.slice(at, me));
    parts.push(m.text.slice(0, ms), <mark key="m" className={lg.match} data-testid="serial-le-match">{inner}</mark>, m.text.slice(me));
  }
  return <div className={lg.mline} data-taken={m.taken ? '' : undefined}>{parts}</div>;
}

function PreviewView({ t, p, format, colour }: { t: TFunc; p: PreviewState; format: LogFormat; colour: string }) {
  if (p.kind === 'idle') return null;
  if (p.kind === 'trying') return <p className={ins.hint} role="status" data-testid="serial-le-trying">{t('serialLoggers.ed.trying')}</p>;
  if (p.kind === 'nolines') return <p className={ins.hint} data-testid="serial-le-nolines">{t('serialLoggers.ed.noLines')}</p>;
  if (p.kind === 'runaway') {
    return (
      <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-runaway">
        {t('serialLoggers.ed.runaway', { where: t(`serialLoggers.where.${p.where.split('.')[0]}`), s: (p.ms / 1000).toFixed(1), line: p.line + 1 })}
        <code className={lg.code}>{p.text.length > 80 ? `${p.text.slice(0, 80)}…` : p.text}</code>
      </p>
    );
  }
  if (p.kind === 'error') {
    return (
      <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-error">
        {t('serialLoggers.ed.bad', { where: t(`serialLoggers.where.${p.where.split('.')[0]}`), message: p.message })}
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
          <pre className={lg.rows} data-testid="serial-le-head">{r.head.join('\n')}</pre>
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

export default function LoggerEditor({ t, lo, open, onOpen, pin }: { t: TFunc; lo: Loggers; open: boolean; onOpen: (open: boolean) => void; pin?: (column: string) => ReactNode }) {
  useSyncExternalStore(lo.live.subscribe, lo.live.get, () => 0);
  const draft = lo.draft;
  // S6c1 (D289): Escape closes the editor from anywhere on the page, as × does, once nothing else took the key (the
  // find bar, a selection, a field's own list, typing in the terminal) and no dialog, menu or phone sheet is open
  const editing = !!draft;
  const close = lo.closeEditor;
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
  if (!open) {
    return (
      <div className={`${s.rail} ${pp.railRight}`}>
        <button type="button" className={s.railBtn} onClick={() => onOpen(true)} aria-label={t('serial.port.showInspector')} title={t('serial.port.showInspector')} aria-controls="serial-right-pane" aria-expanded={false} data-testid="serial-insp-show">
          <IconPanel />
        </button>
      </div>
    );
  }
  const e: LoggerEntry = draft.entry;
  const spec = e.spec;
  const set = (fn: (s: LoggerSpec) => LoggerSpec) => lo.setDraft((x) => ({ ...x, spec: fn(x.spec) }));
  const capPattern = spec.captures?.[0]?.kind === 'regex' ? spec.captures[0].pattern : '';
  const names = groupNames(capPattern);
  const units = unitsOf(spec);
  const steps = spec.rule?.steps ?? [];
  const setSteps = (next: RuleStep[]) => set((x) => ({ ...x, rule: { ...x.rule, steps: next } }));
  const changed = draft.isNew || JSON.stringify(e) !== draft.base;
  const info = lo.live.infos.get(e.id);
  const port = lo.sourceFor(e);
  const st = draft.isNew ? null : stateText(t, lo.list.find((x) => x.id === e.id) ?? e, info, port);
  const start: StartSpec = spec.start ?? { kind: 'now' };
  const stop: StopSpec = spec.stop ?? { kind: 'manual' };
  const rot: RotateSpec = spec.rotate ?? {};
  const rotKind = rot.midnight ? 'midnight' : rot.size ? 'size' : rot.every ? 'every' : 'none';
  const name = spec.name.trim() || 'log';
  // S6c1 (D290): the kind word only when the name does not say it already ("New logger", not "New logger · logger")
  const headName = draft.isNew ? t('serialLoggers.ed.new') : spec.name;
  const kindWord = t('serialLoggers.ed.kind');
  const headSays = headName.toLocaleLowerCase().includes(kindWord.toLocaleLowerCase());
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
          <Field label={t('serialLoggers.ed.port')}>
            <span className={ins.readout} data-testid="serial-le-port">{portLabel(t, e)}</span>
          </Field>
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

        {spec.format !== 'raw' && (
          <Section title={t('serialLoggers.ed.secCapture')} testId="serial-le-capture">
            <Field label={t('serialLoggers.ed.pattern')}>
              <input type="text" value={capPattern} spellCheck={false} placeholder={t('serialLoggers.ed.patternPh')} onChange={(ev) => set((x) => withPattern(x, ev.target.value, unitsOf(x)))} data-testid="serial-le-pattern" />
            </Field>
            {names.length === 0 ? (
              <p className={ins.hint}>{t(capPattern ? 'serialLoggers.ed.noGroups' : 'serialLoggers.ed.noCapture')}</p>
            ) : (
              names.map((n) => (
                <Field key={n} label={t('serialLoggers.ed.column', { name: n })}>
                  <input type="text" value={units[n] ?? ''} maxLength={16} placeholder={t('serialLoggers.ed.unit')} onChange={(ev) => set((x) => withPattern(x, capPattern, { ...unitsOf(x), [n]: ev.target.value.trim() }))} data-testid="serial-le-unit" />
                  {pin?.(n) /* S5c3: the column's pin to the values strip */}
                </Field>
              ))
            )}
          </Section>
        )}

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
          <Field label={t('serialLoggers.ed.every')}>
            <input type="text" inputMode="decimal" value={spec.throttle?.every ?? ''} placeholder={t('serialLoggers.ed.everyPh')} onChange={(ev) => set((x) => ({ ...x, throttle: { ...x.throttle, every: num(ev.target.value) } }))} data-testid="serial-le-every" />
          </Field>
          <label className={lg.check}>
            <input type="checkbox" checked={!!spec.throttle?.onChange} onChange={(ev) => set((x) => ({ ...x, throttle: { ...x.throttle, onChange: ev.target.checked || undefined } }))} />
            {t('serialLoggers.ed.onChange')}
          </label>
        </Section>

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
          <PreviewView t={t} p={lo.preview} format={spec.format} colour={e.colour} />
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
