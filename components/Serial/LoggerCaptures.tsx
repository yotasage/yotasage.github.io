// The logger editor's Captures (U2b, R19; ux.md "Logger editor"): one row per capture (a regex whose named groups are
// columns, or a values capture reading `label=value` pairs), added, removed and moved; each row with its columns'
// units and its own preview (how many of the port's last lines it matched and the last of them with its groups
// marked, D396); then the logger's columns as the engine makes them (a name two captures share is one column, D363)
// with their pins to the values strip, and "Keep the last value" (D362, off by default). Also the editor's shared
// pieces: Section, Field, MarkedRow and the words for where a regex failed. Loaded with LoggerEditor.tsx only.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { capturesError, capturesOf, type CaptureSpec } from '../../lib/serial/logger/capture';
import { captureAt, colsOf, withCaptures, withPattern, withUnit } from '../../lib/serial/page/captureEdit';
import type { LoggerSpec } from '../../lib/serial/logger/logger';
import { MAX_CAPTURES } from '../../lib/serial/page/loggerCheck';
import type { MarkedLine } from '../../lib/serial/page/loggerPreview';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import pp from '../../styles/SerialPorts.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import type { PreviewState } from './useLoggers';
import { valuesOf, type ListCapture } from '../../lib/serial/page/captureList';
import type { LoggerEntry } from '../../lib/serial/page/loggers';
import { captureText } from './captureText';

export function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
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

export function Field({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <label className={ins.field} data-testid={testId}>
      <span className={ins.label}>{label}</span>
      <span className={ins.ctrl}>{children}</span>
    </label>
  );
}

/** S6c1 (D282): one of the last lines, the capture's match tinted in the logger's colour and each group more strongly. */
export function MarkedRow({ m }: { m: MarkedLine }) {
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


/** Where a regex failed in words; with several captures, which row (U2b, D400: "capture 2"; the trial ran on the
 * cleaned spec, which leaves out a regex capture with no pattern yet). */
export function whereText(t: TFunc, where: string, spec: LoggerSpec): string {
  const k = captureAt(where);
  const caps = capturesOf(spec);
  if (k >= 0 && caps.length > 1) {
    let n = 0;
    const row = caps.findIndex((c) => !(c.kind === 'regex' && c.pattern === '') && n++ === k);
    return t('serialLoggers.where.captureN', { n: row + 1 });
  }
  return t(`serialLoggers.where.${where.split('.')[0]}`);
}

const namesText = (names: readonly string[] | undefined): string => (names ?? []).join(', ');
const namesOf = (text: string): string[] | undefined => {
  const out = text.split(/[,;\s]+/).map((x) => x.trim()).filter((x) => x !== '');
  return out.length > 0 ? out : undefined;
};

const EMPTY: CaptureSpec = { kind: 'regex', pattern: '' };

// --- the section -------------------------------------------------------------------------------------------------------

export function CapturesSection({ t, spec, set, preview, colour, pin, adding, offset = 0 }: {
  t: TFunc;
  spec: LoggerSpec;
  set: (fn: (s: LoggerSpec) => LoggerSpec) => void;
  preview: PreviewState;
  colour: string;
  pin?: (column: string) => ReactNode;
  /** V2a (D562): the rows add captures to the list (their values are picked when the logger is saved). */
  adding?: boolean;
  /** V2a: the preview's captures before the rows' (those of the values already picked). */
  offset?: number;
}) {
  // D404: with no capture one empty pattern row is shown (typing in it makes the first capture), as before U2b
  const none = capturesOf(spec).length === 0;
  const caps: readonly CaptureSpec[] = none ? [EMPTY] : capturesOf(spec);
  const setCaps = (fn: (c: readonly CaptureSpec[]) => CaptureSpec[]) => set((x) => {
    const had = capturesOf(x);
    return withCaptures(x, fn(had.length > 0 ? had : [EMPTY]));
  });
  const setCap = (k: number, fn: (c: CaptureSpec) => CaptureSpec) => setCaps((c) => c.map((x, i) => (i === k ? fn(x) : x)));
  const move = (k: number, by: number) =>
    setCaps((c) => {
      const out = [...c];
      const [one] = out.splice(k, 1);
      out.splice(k + by, 0, one);
      return out;
    });
  // the preview ran on the cleaned spec, which leaves out a regex capture with no pattern yet: its index of each row
  const at: number[] = [];
  let n = 0;
  for (const c of caps) at.push(c.kind === 'regex' && c.pattern === '' ? -1 : n++);
  const ran = preview.kind === 'ok' ? preview.result.caps.slice(offset) : [];
  const given = preview.kind === 'ok' ? preview.result.given : 0;
  const badAt = preview.kind === 'runaway' || preview.kind === 'error' ? captureAt(preview.where) : -1;
  const bad = badAt >= 0 ? at.indexOf(badAt) : -1;
  // the logger's columns as the engine makes them, with the captures that give each (D363)
  const live = caps.filter((c) => c.kind !== 'regex' || c.pattern !== '');
  const each = caps.map(colsOf);
  const merged: { name: string; unit: string; from: number[] }[] = [];
  each.forEach((cols, k) => {
    for (const c of cols) {
      const m = merged.find((x) => x.name === c.name);
      if (m) {
        m.from.push(k + 1);
        if (!m.unit) m.unit = c.unit;
      } else merged.push({ name: c.name, unit: c.unit, from: [k + 1] });
    }
  });
  const listError = live.length > 1 ? capturesError(live) : null;
  return (
    <>
      {none && !adding && <p className={ins.hint}>{t('serialLoggers.ed.noCapture')}</p>}
      {caps.map((c, k) => {
        const p = at[k] >= 0 ? ran[at[k]] : undefined;
        const cols = each[k];
        return (
          <div key={k} className={lg.cap} data-testid="serial-le-cap" data-index={k} data-bad={bad === k ? '' : undefined}>
            <div className={lg.capHead}>
              <span className={lg.capNo} aria-hidden="true">{k + 1}</span>
              <select value={c.kind} aria-label={t('serialLoggers.ed.capKind', { n: k + 1 })} onChange={(ev) => setCap(k, () => (ev.target.value === 'values' ? { kind: 'values' } : { kind: 'regex', pattern: '' }))} data-testid="serial-le-cap-kind">
                <option value="regex">{t('serialLoggers.ed.capRegex')}</option>
                <option value="values">{t('serialLoggers.ed.capValues')}</option>
              </select>
              <button type="button" className={lg.tog} disabled={k === 0} aria-label={t('serialLoggers.ed.capUp', { n: k + 1 })} title={t('serialLoggers.ed.capUp', { n: k + 1 })} onClick={() => move(k, -1)} data-testid="serial-le-cap-up">↑</button>
              <button type="button" className={lg.tog} disabled={k === caps.length - 1} aria-label={t('serialLoggers.ed.capDown', { n: k + 1 })} title={t('serialLoggers.ed.capDown', { n: k + 1 })} onClick={() => move(k, 1)} data-testid="serial-le-cap-down">↓</button>
              <button type="button" className={lg.x} aria-label={t('serialLoggers.ed.capRemove', { n: k + 1 })} title={t('serialLoggers.ed.capRemove', { n: k + 1 })} onClick={() => setCaps((x) => x.filter((_, i) => i !== k))} data-testid="serial-le-cap-remove">×</button>
            </div>
            {c.kind === 'regex' ? (
              <div className={lg.step}>
                <input type="text" value={c.pattern} spellCheck={false} aria-label={t('serialLoggers.ed.capPattern', { n: k + 1 })} placeholder={t('serialLoggers.ed.patternPh')} onChange={(ev) => setCap(k, (x) => (x.kind === 'regex' ? withPattern(x, ev.target.value) : x))} data-testid="serial-le-pattern" data-index={k} />
                <button type="button" className={`${lg.tog} ${c.caseSensitive !== false ? lg.on : ''}`} aria-pressed={c.caseSensitive !== false} title={t('serialLoggers.ed.case')} onClick={() => setCap(k, (x) => {
                  if (x.kind !== 'regex') return x;
                  const { caseSensitive: _s, ...y } = x;
                  return x.caseSensitive === false ? y : { ...y, caseSensitive: false };
                })} data-testid="serial-le-cap-case">Aa</button>
              </div>
            ) : (
              <>
                <Field label={t('serialLoggers.ed.capNames')}>
                  <input type="text" defaultValue={namesText(c.names)} key={namesText(c.names)} spellCheck={false} placeholder={t('serialLoggers.ed.capNamesPh')} onBlur={(ev) => setCap(k, () => ({ kind: 'values', ...(namesOf(ev.target.value) ? { names: namesOf(ev.target.value) } : {}) }))} data-testid="serial-le-names" data-index={k} />
                </Field>
                {p?.learned && (
                  <p className={ins.hint}>
                    {t('serialLoggers.ed.capLearned', { names: p.learned.join(', ') })}{' '}
                    <button type="button" className={lg.link} onClick={() => setCap(k, () => ({ kind: 'values', names: p.learned as string[] }))} data-testid="serial-le-names-use">{t('serialLoggers.ed.capLearnedUse')}</button>
                  </p>
                )}
              </>
            )}
            {c.kind === 'regex' && c.pattern && cols.length === 1 && cols[0].name === 'match' && <p className={ins.hint}>{t('serialLoggers.ed.noGroups')}</p>}
            {c.kind === 'regex' && cols.map((col) => (
              <Field key={col.name} label={t('serialLoggers.ed.column', { name: col.name })}>
                <input type="text" value={col.unit} maxLength={16} placeholder={t('serialLoggers.ed.unit')} onChange={(ev) => setCap(k, (x) => (x.kind === 'regex' ? withUnit(x, col.name, ev.target.value.trim()) : x))} data-testid="serial-le-unit" data-column={col.name} />
              </Field>
            ))}
            {p && (
              <>
                <p className={lg.capCount} data-testid="serial-le-cap-count" data-n={p.matched}>{t(p.matched === 1 ? 'serialLoggers.ed.capMatches1' : 'serialLoggers.ed.capMatches', { n: p.matched, of: given })}</p>
                {p.marked.length > 0 && (
                  <div className={lg.marked} style={{ '--lg-c': colour } as CSSProperties} data-testid="serial-le-cap-marked">
                    {p.marked.map((m, i) => <MarkedRow key={i} m={m} />)}
                  </div>
                )}
              </>
            )}
            {bad === k && <p className={`${ins.hint} ${pp.bad}`} data-testid="serial-le-cap-bad">{t('serialLoggers.ed.capBad')}</p>}
          </div>
        );
      })}
      <div className={lg.row2}>
        <button type="button" className={lg.link} disabled={caps.length >= MAX_CAPTURES} onClick={() => setCaps((c) => [...c, { kind: 'regex', pattern: '' }])} data-testid="serial-le-cap-add">
          {t('serialLoggers.ed.capAdd')}
        </button>
      </div>
      {merged.length > 0 && (
        <>
          <span className={ins.label}>{t('serialLoggers.ed.columns')}</span>
          <ul className={lg.cols} data-testid="serial-le-columns">
            {merged.map((m) => (
              <li key={m.name} className={lg.col} data-column={m.name} data-from={m.from.join(',')}>
                <span className={lg.colName}>{m.unit ? `${m.name} (${m.unit})` : m.name}</span>
                {caps.length > 1 && <span className={lg.colFrom}>{t(m.from.length > 1 ? 'serialLoggers.ed.colShared' : 'serialLoggers.ed.colFrom', { list: m.from.join(', ') })}</span>}
                {pin?.(m.name) /* S5c3: the column's pin to the values strip */}
              </li>
            ))}
          </ul>
        </>
      )}
      {listError && <p className={`${ins.hint} ${pp.bad}`} role="alert" data-testid="serial-le-caps-error">{listError}</p>}
      {(!none || adding) && (
        <>
          <label className={lg.check}>
            <input type="checkbox" checked={spec.keepLast === true} onChange={(ev) => set((x) => {
              const { keepLast: _k, ...y } = x;
              return ev.target.checked ? { ...y, keepLast: true } : y;
            })} data-testid="serial-le-keep" />
            {t('serialLoggers.ed.keepLast')}
          </label>
          <p className={ins.hint}>{t('serialLoggers.ed.keepLastHint')}</p>
        </>
      )}
    </>
  );
}

/**
 * V2a (D562): a logger's Values: the list's values it picks, each with its capture in a few words, a pin that makes a
 * tile of the logger's port and the value, and Rename (renameValue: the list, every logger and tile, one undo entry);
 * below, today's capture rows as the way to add a regex or label=value capture to the list (V3's builder replaces
 * them). With nothing picked the whole line is logged. "Keep the last value" stays the logger's.
 */
export function ValuesSection({ t, e, captures, add, set, setEntry, colour, pin, rename, preview, openCapture }: {
  t: TFunc;
  /** V2b (D571): a value's capture names itself as a link that opens it (Inspector › Capture). */
  openCapture?: (id: string | null) => void;
  preview: PreviewState;
  e: LoggerEntry;
  captures: readonly ListCapture[];
  /** Captures made for this draft, joined when it is saved. */
  add?: readonly ListCapture[];
  set: (fn: (s: LoggerSpec) => LoggerSpec) => void;
  setEntry: (fn: (e: LoggerEntry) => LoggerEntry) => void;
  colour: string;
  pin?: (value: string) => ReactNode;
  rename: (from: string, to: string) => void;
}) {
  const picks = e.values ?? [];
  const pending = (add ?? []).filter((c) => !captures.some((x) => x.id === c.id));
  const all = [...captures, ...pending];
  const values = valuesOf(all);
  const toggle = (name: string, on: boolean) => setEntry((x) => {
    const vs = x.values ?? [];
    const cols = x.spec.columns;
    const spec = cols ? { ...x.spec, columns: on ? (cols.includes(name) ? cols : [...cols, name]) : cols.filter((c) => c !== name) } : x.spec;
    return { ...x, values: on ? (vs.includes(name) ? vs : [...vs, name]) : vs.filter((v) => v !== name), spec };
  });
  return (
    <>
      {values.length === 0 ? <p className={ins.hint}>{t('serialLoggers.ed.noValues')}</p> : (
        <ul className={lg.cols} data-testid="serial-le-values">
          {values.map((v) => {
            const c = all.find((x) => x.id === v.captureId) as ListCapture;
            const on = picks.includes(v.name);
            return (
              <li key={v.name} className={lg.col} data-value={v.name} data-on={on ? '' : undefined}>
                <label className={lg.check}>
                  <input type="checkbox" checked={on} onChange={(ev) => toggle(v.name, ev.target.checked)} data-testid="serial-le-value" data-value={v.name} />
                  <span className={lg.colName}>{v.unit ? `${v.name} (${v.unit})` : v.name}</span>
                </label>
                {openCapture && !pending.includes(c)
                  ? <button type="button" className={`${lg.link} ${lg.colFrom}`} onClick={() => openCapture(c.id)} data-testid="serial-le-capture" data-capture={c.id}>{captureText(c, t)}</button>
                  : <span className={lg.colFrom}>{captureText(c, t)}</span>}
                {on && pin?.(v.name)}
                {!pending.includes(c) && <Rename t={t} name={v.name} onRename={(to) => rename(v.name, to)} />}
              </li>
            );
          })}
        </ul>
      )}
      {picks.length === 0 && <p className={ins.hint} data-testid="serial-le-everyline">{t('serialLoggers.ed.noPicks')}</p>}
      <span className={ins.label}>{t('serialLoggers.ed.addCapture')}</span>
      <p className={ins.hint}>{t('serialLoggers.ed.addCaptureHint')}</p>
      <CapturesSection t={t} spec={e.spec} set={set} preview={preview} colour={colour} adding offset={new Set(values.filter((v) => picks.includes(v.name)).map((v) => v.captureId)).size} />
    </>
  );
}

function Rename({ t, name, onRename }: { t: TFunc; name: string; onRename: (to: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return <button type="button" className={lg.link} onClick={() => setEditing(true)} title={t('serialLoggers.ed.renameTitle', { name })} data-testid="serial-le-rename">{t('serialLoggers.ed.rename')}</button>;
  }
  const done = (to: string) => {
    setEditing(false);
    if (to.trim() && to.trim() !== name) onRename(to.trim());
  };
  return (
    <input
      type="text"
      defaultValue={name}
      maxLength={32}
      autoFocus
      spellCheck={false}
      aria-label={t('serialLoggers.ed.renameTitle', { name })}
      onBlur={(ev) => done(ev.target.value)}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') done(ev.currentTarget.value);
        else if (ev.key === 'Escape') {
          ev.preventDefault();
          setEditing(false);
        }
      }}
      data-testid="serial-le-rename-input"
    />
  );
}
