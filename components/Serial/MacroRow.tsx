// The macro row under the send bar (S5b, ux.md "Macros", D103, D130–D132): a button per macro of the port shown (its
// F-key, its name; a repeating one shows its count and stops on a second click), `+` and a right-click open the macro's
// editor beside the row (name, text with escapes, line end, F-key, repeat, send on connect). Macros are kept per port.
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import type { RepeatInfo } from '../../lib/serial/worker/protocol';
import { encodeSend } from '../../lib/serial/page/escapes';
import {
  assignKey, blankMacro, freeKey, KEY_NOTES, MAX_MACROS, MAX_MACRO_NAME, MAX_MACRO_TEXT, MAX_REPEAT_MS, MIN_REPEAT_MS, macroBytes, type Macro,
} from '../../lib/serial/page/macros';
import css from '../../styles/SerialSend.module.css';
import Popover from './Popover';
import type { Reading } from './useReading';

/** Repeats run in the worker (S4c's `repeat`, D110); the control shows only with them (D131). */
export const REPEATS = true;
const ENDS = ['profile', 'none', 'cr', 'lf', 'crlf'] as const;

export default function MacroRow({ rd, open }: { rd: Reading; open: boolean }) {
  const { t, macros, active, clientRef, say } = rd;
  const edit = rd.macroEdit, setEdit = rd.setMacroEdit;
  const [reps, setReps] = useState<Record<string, RepeatInfo>>({});
  const addRef = useRef<HTMLButtonElement | null>(null);
  const rid = useCallback((m: Macro) => `${active}:${m.id}`, [active]);

  useEffect(() => {
    const c = clientRef.current;
    if (!c || !REPEATS) return;
    const read = () => setReps(Object.fromEntries([...c.repeats.values()].map((r) => [r.id, r])));
    read();
    return c.on('repeats', read);
  }, [clientRef, rd.mirror]);

  const sendMacro = useCallback((m: Macro) => {
    const c = clientRef.current;
    if (!c || !active || !open) return;
    const e = macroBytes(m, rd.sendEnd);
    if (e.error) {
      say(t('serialSend.macro.bad', { name: m.name || m.text }), 'error');
      return;
    }
    const echo = rd.settings.send.echo;
    if (REPEATS && m.repeat) {
      const id = rid(m);
      if (c.repeats.has(id)) {
        c.stopRepeat(id);
        return;
      }
      c.repeat(id, active, e.bytes, { every: m.repeat.every, count: m.repeat.count, echo }).catch((err: unknown) => say(String(err), 'error'));
      return;
    }
    c.send(active, e.bytes, echo).catch((err: unknown) => say(t('serialSend.sendFailed', { message: err instanceof Error ? err.message : String(err) }), 'error'));
  }, [active, clientRef, open, rd.sendEnd, rd.settings.send.echo, rid, say, t]);

  useEffect(() => {
    rd.macroSend.current = sendMacro;
  }, [rd.macroSend, sendMacro]);

  if (!rd.macroKey) return null;
  const add = () => {
    if (macros.length >= MAX_MACROS) return;
    const m = { ...blankMacro(macros), key: freeKey(macros) };
    rd.setMacros([...macros, m], t('serialSend.undo.macroAdd'));
    setEdit(m.id);
  };
  const context = (e: ReactMouseEvent, m: Macro) => {
    e.preventDefault();
    setEdit(m.id);
  };
  const editing = macros.find((m) => m.id === edit) ?? null;

  return (
    <div className={css.macros} role="toolbar" aria-label={t('serialSend.macro.row')} data-testid="serial-macros">
      {macros.map((m) => {
        const r = reps[rid(m)];
        return (
          <button
            key={m.id}
            type="button"
            className={`${css.macro} ${r ? css.macroOn : ''}`}
            disabled={!open}
            aria-pressed={REPEATS && m.repeat ? !!r : undefined}
            title={`${m.text}${m.key ? ` (F${m.key})` : ''}${REPEATS && m.repeat ? ` · ${t('serialSend.macro.repeatHint', { ms: m.repeat.every })}` : ''} · ${t('serialSend.macro.editHint')}`}
            onClick={() => sendMacro(m)}
            onContextMenu={(e) => context(e, m)}
            data-testid="serial-macro"
            data-id={m.id}
          >
            {m.key > 0 && <span className={css.fkey}>F{m.key}</span>}
            <span>{m.name || m.text || t('serialSend.macro.unnamed')}</span>
            {REPEATS && m.repeat && <span className={css.count} data-testid="serial-macro-count">{r ? `⟳ ${r.sent}` : '⟳'}</span>}
            {m.onConnect && <span className={css.dot} title={t('serialSend.macro.onConnectShort')} aria-hidden="true" />}
          </button>
        );
      })}
      <div className={css.anchor}>
        <button ref={addRef} type="button" className={css.macroAdd} onClick={add} disabled={macros.length >= MAX_MACROS} title={t('serialSend.macro.add')} aria-label={t('serialSend.macro.add')} data-testid="serial-macro-add">
          +
        </button>
        {editing && <MacroEditor key={editing.id} rd={rd} m={editing} anchor={addRef} onClose={() => setEdit(null)} />}
      </div>
    </div>
  );
}

function MacroEditor({ rd, m, anchor, onClose }: { rd: Reading; m: Macro; anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { t, macros } = rd;
  const put = (patch: Partial<Macro>, label: string) => rd.setMacros(macros.map((x) => (x.id === m.id ? { ...x, ...patch } : x)), label);
  const name = m.name || m.text || t('serialSend.macro.unnamed');
  const bad = m.escapes ? encodeSend(m.text, true, 'none').error : undefined;
  const owner = (k: number) => macros.find((x) => x.key === k && x.id !== m.id);
  const isPort = rd.entry?.kind === 'port';
  return (
    <Popover open label={t('serialSend.macro.editor', { name })} anchor={anchor} onClose={onClose} up align="end" wide testId="serial-macro-editor">
      <div className={css.popHead}>
        <strong>{t('serialSend.macro.title')}</strong>
        <button type="button" className={css.x} data-close onClick={onClose} aria-label={t('serialSend.close')}>×</button>
      </div>
      <label className={css.row2}>
        <span>{t('serialSend.macro.name')}</span>
        <input className={css.input} value={m.name} maxLength={MAX_MACRO_NAME} onChange={(e) => put({ name: e.target.value }, t('serialSend.undo.macroName', { name: e.target.value }))} onBlur={() => rd.history.seal()} data-testid="serial-macro-name" />
      </label>
      <label className={css.row2}>
        <span>{t('serialSend.macro.text')}</span>
        <input className={`${css.input} ${css.mono}`} value={m.text} maxLength={MAX_MACRO_TEXT} aria-invalid={!!bad} spellCheck={false} onChange={(e) => put({ text: e.target.value }, t('serialSend.undo.macroText', { name }))} onBlur={() => rd.history.seal()} data-testid="serial-macro-text" />
      </label>
      {bad && <p className={css.err}>{t(`serialSend.esc.${bad.code}`, { esc: m.text.slice(bad.at, bad.end), col: bad.at + 1 })}</p>}
      <div className={css.row3}>
        <label className={css.check}>
          <input type="checkbox" checked={m.escapes} onChange={(e) => put({ escapes: e.target.checked }, t('serialSend.undo.macroEscapes', { name }))} />
          {t('serialSend.macro.escapes')}
        </label>
        <label className={css.inline}>
          <span>{t('serialSend.end.label')}</span>
          <select className={css.sel} value={m.lineEnd} onChange={(e) => put({ lineEnd: e.target.value as Macro['lineEnd'] }, t('serialSend.undo.macroEnd', { name }))} data-testid="serial-macro-end">
            {ENDS.map((e) => <option key={e} value={e}>{e === 'profile' ? t('serialSend.end.profile', { end: t(`serialSend.end.${rd.sendEnd}`) }) : t(`serialSend.end.${e}`)}</option>)}
          </select>
        </label>
        <label className={css.inline}>
          <span>{t('serialSend.macro.key')}</span>
          <select
            className={css.sel}
            value={m.key}
            onChange={(e) => {
              const r = assignKey(macros, m.id, Number(e.target.value));
              rd.setMacros(r.list, r.took ? t('serialSend.undo.macroKeyTook', { key: `F${e.target.value}`, name, from: r.took.name || r.took.text }) : t('serialSend.undo.macroKey', { name }));
            }}
            data-testid="serial-macro-key"
          >
            <option value={0}>{t('serialSend.macro.noKey')}</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((k) => {
              const o = owner(k);
              return <option key={k} value={k}>{`F${k}${o ? ` · ${o.name || o.text}` : ''}`}</option>;
            })}
          </select>
        </label>
      </div>
      {m.key > 0 && KEY_NOTES[m.key] && <p className={css.note}>{t(`serialSend.macro.keyNote.${KEY_NOTES[m.key]}`, { key: `F${m.key}` })}</p>}
      {REPEATS && (
        <div className={css.row3}>
          <label className={css.check}>
            <input type="checkbox" checked={!!m.repeat} onChange={(e) => put({ repeat: e.target.checked ? { every: 1000, count: 0 } : null }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-repeat" />
            {t('serialSend.macro.repeat')}
          </label>
          {m.repeat && (
            <>
              <label className={css.inline}>
                <input className={`${css.input} ${css.num}`} type="number" min={MIN_REPEAT_MS} max={MAX_REPEAT_MS} step={10} value={m.repeat.every}
                  onChange={(e) => put({ repeat: { ...m.repeat!, every: Math.min(MAX_REPEAT_MS, Math.max(MIN_REPEAT_MS, Math.round(Number(e.target.value) || MIN_REPEAT_MS))) } }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-every" />
                <span>{t('serialSend.macro.ms')}</span>
              </label>
              <label className={css.inline}>
                <input className={`${css.input} ${css.num}`} type="number" min={0} step={1} value={m.repeat.count}
                  onChange={(e) => put({ repeat: { ...m.repeat!, count: Math.max(0, Math.round(Number(e.target.value) || 0)) } }, t('serialSend.undo.macroRepeat', { name }))} data-testid="serial-macro-times" />
                <span>{t('serialSend.macro.times')}</span>
              </label>
            </>
          )}
        </div>
      )}
      <label className={css.check}>
        <input type="checkbox" checked={m.onConnect} onChange={(e) => put({ onConnect: e.target.checked }, t('serialSend.undo.macroConnect', { name }))} data-testid="serial-macro-connect" />
        {t('serialSend.macro.onConnect')}
      </label>
      <p className={css.note}>{isPort ? t('serialSend.macro.onConnectNote') : t('serialSend.macro.onConnectDevice')}</p>
      <div className={css.popFoot}>
        <button type="button" className={css.danger} onClick={() => {
          rd.setMacros(macros.filter((x) => x.id !== m.id), t('serialSend.undo.macroRemove', { name }));
          onClose();
        }} data-testid="serial-macro-remove">
          {t('serialSend.macro.remove')}
        </button>
        <button type="button" className={css.primary} onClick={onClose}>{t('serialSend.done')}</button>
      </div>
    </Popover>
  );
}
