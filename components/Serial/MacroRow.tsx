// The macro row under the send bar (S5b, ux.md "Macros", D103, D130–D132): a button per macro of the port shown (its
// F-key, its name; a repeating one shows its count and stops on a second click), `+` and a right-click open the macro's
// editor beside the row (MacroEditor.tsx, loaded on first use: name, text with escapes, line end, F-key, repeat, send on
// connect). Macros are kept per port.
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { RepeatInfo } from '../../lib/serial/worker/protocol';
import { blankMacro, freeKey, MAX_MACROS, macroBytes, type Macro } from '../../lib/serial/page/macros';
import css from '../../styles/SerialSend.module.css';
import { MacroEditor } from './lazy';
import type { Reading } from './useReading';

/** Repeats run in the worker (S4c's `repeat`, D110); the control shows only with them (D131). */
export const REPEATS = true;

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
    if (!c || !active || !open || rd.entry?.kind === 'file') return;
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
  }, [active, clientRef, open, rd.entry, rd.sendEnd, rd.settings.send.echo, rid, say, t]);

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
  // S6c2 (D303): nothing is sent from a saved log's read-only tab; its macros and `+` say so.
  const noSend = rd.entry?.kind === 'file' ? t('serialFiles.noSend') : null;

  return (
    <div className={css.macros} role="toolbar" aria-label={t('serialSend.macro.row')} data-testid="serial-macros">
      {macros.map((m) => {
        const r = reps[rid(m)];
        return (
          <button
            key={m.id}
            type="button"
            className={`${css.macro} ${r ? css.macroOn : ''}`}
            disabled={!open || !!noSend}
            aria-pressed={REPEATS && m.repeat ? !!r : undefined}
            title={noSend ?? `${m.text}${m.key ? ` (F${m.key})` : ''}${REPEATS && m.repeat ? ` · ${t('serialSend.macro.repeatHint', { ms: m.repeat.every })}` : ''} · ${t('serialSend.macro.editHint')}`}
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
        <button ref={addRef} type="button" className={css.macroAdd} onClick={add} disabled={macros.length >= MAX_MACROS || !!noSend} title={noSend ?? t('serialSend.macro.add')} aria-label={t('serialSend.macro.add')} data-testid="serial-macro-add">
          +
        </button>
        {editing && <MacroEditor key={editing.id} rd={rd} m={editing} anchor={addRef} onClose={() => setEdit(null)} />}
      </div>
    </div>
  );
}
