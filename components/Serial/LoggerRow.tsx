// V4 (R29, R32, D504, D505; feedback-2.md "What a logger writes"; D600–D609): the "row" half of the logger editor's
// Values and row. CSV and JSON: the columns as chips in order, each with its header (a value's own, D547; a field's
// fixed one), added with "+", removed with ×, moved with ◂ ▸ or Alt+← Alt+→ on a focused chip. Text: the whole line
// or a template typed with names put in at the caret with "+", names it does not know flagged. Then "When a row is
// written" in words (loggerRow.ts `whenOf`/`withWhen`) and "Only when a value changes". Every change is the editor's
// draft, applied with Apply as one undo entry. Loaded with LoggerEditor.tsx only.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { LoggerSpec } from '../../lib/serial/logger/logger';
import { parseTemplate } from '../../lib/serial/logger/template';
import { headerProblem } from '../../lib/serial/page/captureMigrate';
import {
  columnChoices, columnHeader, FIELD_HEADER, insertAtCaret, moveColumn, rowColumns, seedTemplate, sharedHeaders, templateChoices,
  unknownNames, whenChoices, whenKind, whenOf, withColumns, withHeader, withTemplate, withWhen, WHEN_TIMED, type WhenKind,
} from '../../lib/serial/page/loggerRow';
import type { LoggerEntry } from '../../lib/serial/page/loggers';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import pp from '../../styles/SerialPorts.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import { Field } from './LoggerCaptures';

const TEMPLATE_WORD: Readonly<Record<string, string>> = { time: 'time', port: 'source', line: 'line', deviceTime: 'deviceTime' };

/** A field's or value's name in words (a value is its own name). */
export function columnWord(t: TFunc, name: string): string {
  return Object.hasOwn(FIELD_HEADER, name) ? t(`serialLoggers.row.field.${name}`) : name;
}

const num = (v: string): number | undefined => {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
};

type SetEntry = (fn: (e: LoggerEntry) => LoggerEntry) => void;

/**
 * The row of one logger (`names`: the values it can write, in the engine's order; `problem`: V1b's check of the
 * entry, shown under the row).
 */
export function RowSection({ t, e, names, setEntry, problem }: { t: TFunc; e: LoggerEntry; names: readonly string[]; setEntry: SetEntry; problem: string | null }) {
  const spec = e.spec;
  const set = (fn: (s: LoggerSpec) => LoggerSpec) => setEntry((x) => ({ ...x, spec: fn(x.spec) }));
  return (
    <div className={lg.rowSec} data-testid="serial-le-row">
      {spec.format === 'text' ? <TextRow t={t} spec={spec} names={names} set={set} /> : <Columns t={t} e={e} names={names} setEntry={setEntry} />}
      {problem && <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-row-problem">{problem}</p>}
      <WhenRow t={t} spec={spec} hasValues={names.length > 0} set={set} />
    </div>
  );
}

// --- CSV and JSON: the columns as chips ---------------------------------------------------------------------------------

function Columns({ t, e, names, setEntry }: { t: TFunc; e: LoggerEntry; names: readonly string[]; setEntry: SetEntry }) {
  const cols = rowColumns(e.spec, names);
  const chips = useRef<(HTMLLIElement | null)[]>([]);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  useEffect(() => {
    if (focusAt === null) return;
    chips.current[Math.min(focusAt, cols.length - 1)]?.focus();
    setFocusAt(null);
  }, [focusAt, cols.length]);
  const setCols = (next: readonly string[]) => setEntry((x) => ({ ...x, spec: withColumns(x.spec, next) }));
  const move = (i: number, by: number) => {
    setCols(moveColumn(cols, i, by));
    setFocusAt(Math.max(0, Math.min(cols.length - 1, i + by)));
  };
  const remove = (i: number) => {
    setCols(cols.filter((_, k) => k !== i));
    setFocusAt(Math.max(0, i - 1));
  };
  const onKey = (ev: KeyboardEvent<HTMLLIElement>, i: number) => {
    if (ev.target !== ev.currentTarget) return;
    const k = ev.key;
    if ((k === 'ArrowLeft' || k === 'ArrowRight') && ev.altKey) move(i, k === 'ArrowLeft' ? -1 : 1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') chips.current[i + (k === 'ArrowLeft' ? -1 : 1)]?.focus();
    else if ((k === 'Delete' || k === 'Backspace') && cols.length > 1) remove(i);
    else return;
    ev.preventDefault();
  };
  const choices = columnChoices(cols, names);
  const shared = sharedHeaders(e, cols);
  return (
    <>
      <span className={ins.label} id="serial-le-cols-label">{t('serialLoggers.row.columns')}</span>
      <ol className={lg.chips} aria-labelledby="serial-le-cols-label" data-testid="serial-le-row-cols">
        {cols.map((c, i) => {
          const header = columnHeader(e, c);
          const isValue = !Object.hasOwn(FIELD_HEADER, c);
          const word = columnWord(t, c);
          return (
            <li
              key={c}
              ref={(el) => {
                chips.current[i] = el;
              }}
              className={lg.chip}
              tabIndex={0}
              aria-label={t('serialLoggers.row.chip', { n: i + 1, name: word, header })}
              title={t('serialLoggers.row.chipKeys')}
              onKeyDown={(ev) => onKey(ev, i)}
              data-testid="serial-le-col"
              data-column={c}
              data-header={header}
            >
              <span className={lg.chipName}>{word}</span>
              {isValue && e.values
                ? <HeaderInput t={t} name={c} header={header} onHeader={(h) => setEntry((x) => withHeader(x, c, h))} />
                : header !== word && <code className={lg.chipHead}>{header}</code>}
              <button type="button" className={lg.chipBtn} disabled={i === 0} tabIndex={-1} aria-label={t('serialLoggers.row.left', { name: word })} title={t('serialLoggers.row.left', { name: word })} onClick={() => move(i, -1)} data-testid="serial-le-col-left">◂</button>
              <button type="button" className={lg.chipBtn} disabled={i === cols.length - 1} tabIndex={-1} aria-label={t('serialLoggers.row.right', { name: word })} title={t('serialLoggers.row.right', { name: word })} onClick={() => move(i, 1)} data-testid="serial-le-col-right">▸</button>
              <button type="button" className={lg.chipBtn} disabled={cols.length <= 1} tabIndex={-1} aria-label={t('serialLoggers.row.remove', { name: word })} title={t('serialLoggers.row.remove', { name: word })} onClick={() => remove(i)} data-testid="serial-le-col-remove">×</button>
            </li>
          );
        })}
      </ol>
      {choices.length > 0 && (
        <select className={lg.plusSel} value="" aria-label={t('serialLoggers.row.add')} onChange={(ev) => ev.target.value && setCols([...cols, ev.target.value])} data-testid="serial-le-col-add">
          <option value="">{t('serialLoggers.row.add')}</option>
          {choices.map((c) => <option key={c} value={c}>{columnWord(t, c)}</option>)}
        </select>
      )}
      {shared.length > 0 && <p className={ins.hint} role="note" data-testid="serial-le-col-shared">{t('serialLoggers.row.shared', { list: shared.join(', ') })}</p>}
    </>
  );
}

/** A value's header, kept in the draft only while it is one (D547's rules); a bad one is named and not kept. */
function HeaderInput({ t, name, header, onHeader }: { t: TFunc; name: string; header: string; onHeader: (h: string) => void }) {
  const [text, setText] = useState(header);
  // a header typed with a space at its end is kept as typed while it trims to the header the draft holds
  useEffect(() => setText((x) => (x.trim() === header ? x : header)), [header]);
  const bad = text.trim() !== header && headerProblem(text.trim());
  return (
    <input
      type="text"
      className={lg.chipHead}
      value={text}
      size={Math.max(4, Math.min(16, text.length + 1))}
      maxLength={64}
      spellCheck={false}
      aria-label={t('serialLoggers.row.header', { name })}
      aria-invalid={bad || undefined}
      title={bad ? t('serialLoggers.row.badHeader', { h: text.trim() }) : t('serialLoggers.row.header', { name })}
      onChange={(ev) => {
        setText(ev.target.value);
        const h = ev.target.value.trim();
        if (!headerProblem(h)) onHeader(h);
      }}
      onBlur={() => setText(header)}
      data-testid="serial-le-col-header"
      data-bad={bad ? '' : undefined}
    />
  );
}

// --- text: the whole line or a template -------------------------------------------------------------------------------

function TextRow({ t, spec, names, set }: { t: TFunc; spec: LoggerSpec; names: readonly string[]; set: (fn: (s: LoggerSpec) => LoggerSpec) => void }) {
  const tpl = spec.template;
  const [kept, setKept] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const [caretTo, setCaretTo] = useState<number | null>(null);
  useEffect(() => {
    if (caretTo === null || !field.current) return;
    field.current.focus();
    field.current.setSelectionRange(caretTo, caretTo);
    setCaretTo(null);
  }, [caretTo]);
  const kind = (k: string) => {
    if (k === 'template') set((x) => withTemplate(x, x.template ?? kept ?? seedTemplate(names)));
    else {
      if (tpl !== undefined) setKept(tpl);
      set((x) => withTemplate(x, undefined));
    }
  };
  const insert = (name: string) => {
    // the field keeps its selection while the "+" menu has the focus
    const src = tpl ?? '';
    const f = field.current;
    const r = insertAtCaret(src, f?.selectionStart ?? src.length, f?.selectionEnd ?? src.length, name);
    set((x) => withTemplate(x, r.text));
    setCaretTo(r.caret);
  };
  const parsed = tpl !== undefined ? parseTemplate(tpl) : null;
  const unknown = tpl !== undefined ? unknownNames(tpl, names) : [];
  return (
    <>
      <Field label={t('serialLoggers.row.textKind')}>
        <select value={tpl === undefined ? 'line' : 'template'} onChange={(ev) => kind(ev.target.value)} data-testid="serial-le-text-kind">
          <option value="line">{t('serialLoggers.row.text.line')}</option>
          <option value="template">{t('serialLoggers.row.text.template')}</option>
        </select>
      </Field>
      {tpl !== undefined && (
        <>
          <div className={lg.step}>
            <input
              ref={field}
              type="text"
              value={tpl}
              maxLength={512}
              spellCheck={false}
              aria-label={t('serialLoggers.row.template')}
              aria-invalid={!!parsed?.error || unknown.length > 0 || undefined}
              onChange={(ev) => set((x) => withTemplate(x, ev.target.value))}
              data-testid="serial-le-template"
            />
            <select className={lg.plusSel} value="" aria-label={t('serialLoggers.row.insert')} title={t('serialLoggers.row.insert')} onChange={(ev) => ev.target.value && insert(ev.target.value)} data-testid="serial-le-template-add">
              <option value="">+</option>
              {templateChoices(names).map((n) => <option key={n} value={n}>{Object.hasOwn(TEMPLATE_WORD, n) ? t(`serialLoggers.row.field.${TEMPLATE_WORD[n]}`) : n}</option>)}
            </select>
          </div>
          <p className={ins.hint}>{t('serialLoggers.row.templateHint')}</p>
          {parsed?.error && <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-template-bad">{parsed.error}</p>}
          {unknown.length > 0 && <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-template-unknown" data-names={unknown.join(',')}>{t('serialLoggers.row.unknown', { list: unknown.map((n) => `{${n}}`).join(', ') })}</p>}
        </>
      )}
    </>
  );
}

// --- when a row is written -------------------------------------------------------------------------------------------

function WhenRow({ t, spec, hasValues, set }: { t: TFunc; spec: LoggerSpec; hasValues: boolean; set: (fn: (s: LoggerSpec) => LoggerSpec) => void }) {
  const w = whenOf(spec, hasValues);
  const timed = WHEN_TIMED.includes(w.kind);
  const word = (k: WhenKind) => t(`serialLoggers.row.when.${!hasValues && (k === 'any' || k === 'latest') ? `${k}Line` : k}`);
  return (
    <>
      <Field label={t('serialLoggers.row.when')}>
        <select value={w.kind} onChange={(ev) => set((x) => withWhen(x, { kind: whenKind(ev.target.value), every: w.every }))} data-testid="serial-le-when">
          {whenChoices(w.kind, hasValues).map((k) => <option key={k} value={k}>{word(k)}</option>)}
        </select>
      </Field>
      {timed && <Seconds t={t} every={w.every ?? 0} onEvery={(n) => set((x) => withWhen(x, { kind: w.kind, every: n }))} />}
      <label className={lg.check}>
        <input type="checkbox" checked={!!spec.throttle?.onChange} onChange={(ev) => set((x) => ({ ...x, throttle: { ...x.throttle, onChange: ev.target.checked || undefined } }))} data-testid="serial-le-onchange" />
        {t('serialLoggers.ed.onChange')}
      </label>
    </>
  );
}

function Seconds({ t, every, onEvery }: { t: TFunc; every: number; onEvery: (n: number) => void }) {
  const [text, setText] = useState(String(every));
  useEffect(() => setText((x) => (num(x) === every ? x : String(every))), [every]);
  return (
    <Field label={t('serialLoggers.row.seconds')}>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(ev) => {
          setText(ev.target.value);
          const n = num(ev.target.value);
          if (n !== undefined) onEvery(n);
        }}
        onBlur={() => setText(String(every))}
        data-testid="serial-le-every"
      />
    </Field>
  );
}
