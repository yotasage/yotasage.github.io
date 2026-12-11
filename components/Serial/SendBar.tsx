// The send bar (S5b, ux.md "Send bar", D100–D102, D125, D126): a field read with escapes (a bad one marked in place
// and nothing sent), Enter with the line end, Ctrl+Enter without, Up/Down through the port's history and Ctrl+R to
// search it, the line end (Auto follows what the device sends), Escapes and Echo, "Type in terminal" (keys go to the
// device; Ctrl+] or the button leaves, as Escape belongs to the device) and the port's pacing. DTR, RTS and Break
// live in the port Inspector's Signals section only (D123).
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { encodeSend, type EscapeError } from '../../lib/serial/page/escapes';
import { historyFor, HISTORY_KEY, HistoryWalk, readHistories, writeHistories, type Histories } from '../../lib/serial/page/history';
import { keyBytes } from '../../lib/serial/page/keys';
import type { SendEnd } from '../../lib/serial/page/readingSettings';
import css from '../../styles/SerialSend.module.css';
import type { Reading } from './useReading';

const ENDS: readonly SendEnd[] = ['auto', 'none', 'cr', 'lf', 'crlf'];

function loadHistories(): Histories {
  try {
    return readHistories(localStorage.getItem(HISTORY_KEY));
  } catch {
    return new Map();
  }
}

function saveHistories(all: Histories): void {
  try {
    localStorage.setItem(HISTORY_KEY, writeHistories(all));
  } catch {
    // private mode or full: the history is only not kept
  }
}

export default function SendBar({ rd, open }: { rd: Reading; open: boolean }) {
  const { t, settings, hub, active, clientRef, say, viewRef } = rd;
  const s = settings.send;
  const [text, setText] = useState('');
  const [bad, setBad] = useState<EscapeError | null>(null);
  const [search, setSearch] = useState<{ query: string; index: number; draft: string } | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const back = useRef<HTMLDivElement | null>(null);
  const walk = useRef<HistoryWalk | null>(null);
  const all = useRef<Histories | null>(null);
  const key = rd.macroKey ?? '';

  const hist = useCallback(() => {
    if (!all.current) all.current = loadHistories();
    return historyFor(all.current, key || 'none');
  }, [key]);

  useEffect(() => {
    rd.sendFocus.current = () => field.current?.focus();
  }, [rd.sendFocus]);

  // A bad escape is marked as it is typed (D100): the field's backdrop underlines it.
  useEffect(() => {
    if (search || !s.escapes || !text.includes('\\')) {
      setBad(null);
      return;
    }
    const e = encodeSend(text, true, 'none');
    setBad(e.error ?? null);
  }, [text, s.escapes, search]);

  const send = useCallback((noEnd: boolean) => {
    const c = clientRef.current;
    if (!c || !active || !open) return;
    const e = encodeSend(text, s.escapes, noEnd ? 'none' : rd.sendEnd);
    if (e.error) {
      setBad(e.error);
      field.current?.setSelectionRange(e.error.at, e.error.end);
      say(t(`serialSend.esc.${e.error.code}`, { esc: text.slice(e.error.at, e.error.end), col: e.error.at + 1 }), 'error');
      return;
    }
    c.send(active, e.bytes, s.echo).catch((err: unknown) => say(t('serialSend.sendFailed', { message: err instanceof Error ? err.message : String(err) }), 'error'));
    if (text && hist().add(text) && all.current) saveHistories(all.current);
    walk.current = null;
    setText('');
    viewRef.current?.follow();
  }, [active, clientRef, hist, open, rd.sendEnd, s.echo, s.escapes, say, t, text, viewRef]);

  const searchFrom = useCallback((query: string, before: number, draft: string) => {
    const h = hist();
    const i = query ? h.search(query, before) : -1;
    setSearch({ query, index: i, draft });
  }, [hist]);

  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (search) {
      if (mod && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (search.index > 0) searchFrom(search.query, search.index, search.draft);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setText(search.draft);
        setSearch(null);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'ArrowRight') {
        e.preventDefault();
        setText(search.index >= 0 ? hist().entries[search.index] : search.draft);
        setSearch(null);
      }
      return;
    }
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      searchFrom('', hist().length, text);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      send(mod);
      return;
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !mod) {
      e.preventDefault();
      if (!walk.current) walk.current = new HistoryWalk(hist(), text);
      const v = e.key === 'ArrowUp' ? walk.current.up() : walk.current.down();
      if (v !== null) {
        setText(v);
        requestAnimationFrame(() => field.current?.setSelectionRange(v.length, v.length));
      }
      return;
    }
    if (e.key === 'Escape' && text === '') {
      document.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true });
    }
  };

  // "Type in terminal" (D126): the terminal's keys go to the device as typed; otherwise a printable key there types
  // into this field.
  const setTyping = rd.setTyping;
  const typingRef = useRef({ typing: rd.typing, end: rd.sendEnd, bs: s.backspace, active, open });
  typingRef.current = { typing: rd.typing && rd.entry?.kind !== 'file', end: rd.sendEnd, bs: s.backspace, active, open };
  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    v.keyHook = (e) => {
      const st = typingRef.current;
      if (st.typing) {
        if (e.ctrlKey && (e.key === ']' || e.code === 'BracketRight')) {
          e.preventDefault();
          setTyping(false);
          say(t('serialSend.typeOff'));
          return true;
        }
        const b = keyBytes(e, { enter: st.end === 'none' ? 'cr' : st.end, backspace: st.bs });
        if (!b) return false;
        e.preventDefault();
        if (st.active && st.open) void clientRef.current?.send(st.active, b, false).catch(() => undefined);
        return true;
      }
      if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // the key's character follows the focus into the field
        field.current?.focus();
        return true;
      }
      return false;
    };
    const onPaste = (e: ClipboardEvent) => {
      const st = typingRef.current;
      const sc = document.querySelector('[data-testid=serial-scroller]');
      if (!st.typing || !sc || !sc.contains(document.activeElement) || !st.active || !st.open) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      e.preventDefault();
      void clientRef.current?.send(st.active, new TextEncoder().encode(text), false).catch(() => undefined);
    };
    document.addEventListener('paste', onPaste);
    return () => {
      if (v.keyHook) v.keyHook = null;
      document.removeEventListener('paste', onPaste);
    };
  }, [clientRef, setTyping, say, t, viewRef]);

  const toggleTyping = () => {
    const on = !rd.typing;
    rd.setTyping(on);
    if (on) {
      document.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true });
      say(t('serialSend.typeOn'));
    }
  };

  const pacing = (rd.entry as { pacing?: { char: number; line: number } } | null)?.pacing;
  const endLabel = (e: SendEnd) => (e === 'auto' ? t('serialSend.end.auto', { end: t(`serialSend.end.${rd.autoEnd}`) }) : t(`serialSend.end.${e}`));
  const backdrop = useMemo(() => (bad ? [text.slice(0, bad.at), text.slice(bad.at, bad.end), text.slice(bad.end)] : null), [bad, text]);
  const match = search && search.index >= 0 ? hist().entries[search.index] : null;
  // S6c2 (D303): a saved log's tab is read-only: the field, the line end, the toggles, Send and "Type in terminal" are
  // off with the reason in their titles and the field's placeholder.
  const readOnly = rd.entry?.kind === 'file';
  const noSend = readOnly ? t('serialFiles.noSend') : undefined;
  const disabled = !active || !open || readOnly;

  return (
    <div className={css.send} data-testid="serial-send">
      {search && (
        <div className={css.histSearch} role="status" data-testid="serial-hist-search">
          <span className={css.histLabel}>{t('serialSend.hist.search')}</span>
          {match !== null ? <span className={css.histMatch}>{match}</span> : <span className={css.dim}>{search.query ? t('serialSend.hist.none') : t('serialSend.hist.type')}</span>}
          <span className={css.dim}>{t('serialSend.hist.keys')}</span>
        </div>
      )}
      {bad && (
        <div className={css.escErr} role="alert" data-testid="serial-esc-error">
          {t(`serialSend.esc.${bad.code}`, { esc: text.slice(bad.at, bad.end), col: bad.at + 1 })}
        </div>
      )}
      <div className={css.sendRow}>
        <span className={css.prompt} aria-hidden="true">{rd.typing ? '⌨' : '>'}</span>
        <div className={css.fieldWrap}>
          {backdrop && (
            <div ref={back} className={css.backdrop} aria-hidden="true">
              {backdrop[0]}
              <mark className={css.badMark}>{backdrop[1]}</mark>
              {backdrop[2]}
            </div>
          )}
          <input
            ref={field}
            className={css.field}
            value={search ? search.query : text}
            onChange={(e) => {
              if (search) searchFrom(e.target.value, hist().length, search.draft);
              else {
                walk.current = null;
                setText(e.target.value);
              }
            }}
            onScroll={(e) => {
              if (back.current) back.current.scrollLeft = e.currentTarget.scrollLeft;
            }}
            onKeyDown={onKey}
            onBlur={() => rd.history.seal()}
            placeholder={readOnly ? t('serialFiles.noSendShort') : rd.typing ? t('serialSend.placeholderTyping') : t('serialSend.placeholder')}
            title={noSend}
            aria-label={t('serialSend.field')}
            aria-invalid={!!bad}
            spellCheck={false}
            autoComplete="off"
            disabled={!active || readOnly}
            data-testid="serial-send-field"
          />
        </div>
        <label className={css.selWrap} title={noSend ?? t('serialSend.end.title')}>
          <span className={css.srOnly}>{t('serialSend.end.label')}</span>
          <select
            className={css.sel}
            disabled={readOnly}
            value={s.lineEnd}
            onChange={(e) => hub.set('send', { lineEnd: e.target.value as SendEnd }, t('serialSend.undo.end', { end: endLabel(e.target.value as SendEnd) }))}
            data-testid="serial-send-end"
          >
            {ENDS.map((e) => <option key={e} value={e}>{endLabel(e)}</option>)}
          </select>
        </label>
        <button type="button" className={`${css.tog} ${s.escapes ? css.on : ''}`} aria-pressed={s.escapes} disabled={readOnly} title={noSend ?? t('serialSend.escapesTitle')}
          onClick={() => hub.set('send', { escapes: !s.escapes }, t('serialSend.undo.escapes', { on: t(s.escapes ? 'serial.off' : 'serial.on') }))} data-testid="serial-send-escapes">
          {'\\n'}
        </button>
        <button type="button" className={`${css.tog} ${s.echo ? css.on : ''}`} aria-pressed={s.echo} disabled={readOnly} title={noSend ?? t('serialSend.echoTitle')}
          onClick={() => hub.set('send', { echo: !s.echo }, t('serialSend.undo.echo', { on: t(s.echo ? 'serial.off' : 'serial.on') }))} data-testid="serial-send-echo">
          {t('serialSend.echo')}
        </button>
        <button type="button" className={css.primary} disabled={disabled} onClick={() => send(false)} title={noSend ?? t('serialSend.sendTitle')} data-testid="serial-send-btn">
          {t('serialSend.send')}
        </button>
        <span className={css.sep} aria-hidden="true" />
        <button type="button" className={`${css.tog} ${rd.typing && !readOnly ? css.onStrong : ''}`} aria-pressed={rd.typing && !readOnly} disabled={!active || readOnly} title={noSend ?? t('serialSend.typeTitle')} onClick={toggleTyping} data-testid="serial-type">
          {t('serialSend.type')}
        </button>
        {pacing && (pacing.char > 0 || pacing.line > 0) && (
          <span className={css.chip} title={t('serialSend.pacingTitle')} data-testid="serial-send-pacing">
            {t('serialSend.pacing', { c: pacing.char, l: pacing.line })}
          </span>
        )}
      </div>
    </div>
  );
}
