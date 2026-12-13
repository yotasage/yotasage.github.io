import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject } from 'react';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { ViewSettings } from '../../lib/serial/settings';
import type { TFunc } from '../../lib/ui/i18n';
import css from '../../styles/SerialTerminal.module.css';
import selCss from '../../styles/SerialSelect.module.css';
import type { CopyMode } from './copySelection';
import { IconClose, IconFreeze } from './icons';
import { TermMenu } from './lazy';
import { TerminalView } from './terminalView';
import type { SourceEntry, ValuePick } from './types';

interface TerminalProps {
  t: TFunc;
  sources: readonly SourceEntry[];
  active: string | null;
  states: Readonly<Record<string, string>>;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  mirror: SourceMirror | null;
  view: ViewSettings;
  /** S6d1 (D310): long lines wrap (the view setting, or its default by the width). */
  wrap: boolean;
  /** The session's start (D8 clock), the zero of "Since the start". */
  start: number;
  frozen: boolean;
  onFrozen: (on: boolean) => void;
  viewRef: MutableRefObject<TerminalView | null>;
  /** Copies the selection (S5c1: Ctrl+C and the menu's copies, copySelection.ts). */
  onCopy: (mode?: CopyMode) => void;
  /** S5c1, D142: "Log this value" on a value the selection picks (S5c2's logger editor receives it). */
  onLogValue?: (pick: ValuePick) => void;
  /** V3a (D581): "Capture this value" opens the capture builder with steps suggested for the picked value. */
  onCaptureValue?: (pick: ValuePick) => void;
  /** S5c3, D26: "Values in these lines" over the selected lines (the newest 200 the page holds). */
  onValuesIn?: (source: string, lines: string[]) => unknown;
  /** W6 (R42, D700): the head's × closes the terminal view to the start page; the ports and loggers run on. */
  onCloseView?: () => void;
}

/**
 * The terminal (S5a1): a head with a tab per port and, at its right end, the × that closes the terminal view to the start
 * page (W6, R42, D700–D701: shown while a source is open; ports and loggers run on), the view (terminalView.ts) with its "N new lines"
 * pill, the Frozen badge and the empty note. The view itself is outside React: React only hands it the source and the
 * settings; batches call `view.schedule()` (SerialTool.tsx).
 */
export default function Terminal({ t, sources, active, states, onActivate, onClose, mirror, view, wrap, start, frozen, onFrozen, viewRef, onCopy, onLogValue, onCaptureValue, onValuesIn, onCloseView }: TerminalProps) {
  const vp = useRef<HTMLDivElement | null>(null);
  const sc = useRef<HTMLDivElement | null>(null);
  const ly = useRef<HTMLDivElement | null>(null);
  const rw = useRef<HTMLDivElement | null>(null);
  const spc = useRef<HTMLDivElement | null>(null);
  const pill = useRef<HTMLButtonElement | null>(null);
  const empty = useRef<HTMLDivElement | null>(null);
  const meas = useRef<HTMLSpanElement | null>(null);
  const logBtn = useRef<HTMLDivElement | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; pick: boolean; times: boolean; sel: boolean } | null>(null);
  const logRef = useRef(onLogValue);
  logRef.current = onLogValue;
  const capRef = useRef(onCaptureValue);
  capRef.current = onCaptureValue;
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;
  const copyRef = useRef(onCopy);
  copyRef.current = onCopy;
  const onFrozenRef = useRef(onFrozen);
  onFrozenRef.current = onFrozen;

  useEffect(() => {
    const v = new TerminalView({
      viewport: vp.current!, scroller: sc.current!, layer: ly.current!, rows: rw.current!, spacer: spc.current!,
      pill: pill.current!, empty: empty.current!, measure: meas.current!, logBtn: logBtn.current!,
    });
    v.onFreezeKey = () => onFrozenRef.current(!frozenRef.current);
    v.onCopyKey = () => copyRef.current('shown');
    v.onContext = (x, y) => setMenu({ x, y, pick: v.picks && !!v.valuePick(), times: v.timesShown, sel: v.hasSelection });
    v.picks = true;
    viewRef.current = v;
    // The browser's own Copy (its menu) with the terminal focused copies the terminal's selection: at once when the page
    // holds every line of it, else as Ctrl+C does (copySelection.ts fetches the rest).
    const onDocCopy = (e: ClipboardEvent) => {
      if (!sc.current?.contains(document.activeElement)) return;
      const r = v.copy();
      if (!r || !e.clipboardData) return;
      e.preventDefault();
      if (r.missing > 0) copyRef.current('shown');
      else e.clipboardData.setData('text/plain', r.text);
    };
    document.addEventListener('copy', onDocCopy);
    return () => {
      document.removeEventListener('copy', onDocCopy);
      v.dispose();
      viewRef.current = null;
    };
  }, [viewRef]);
  useEffect(() => {
    viewRef.current?.setSource(mirror);
    if (mirror) onFrozenRef.current(viewRef.current?.frozen ?? false);
  }, [mirror, viewRef]);
  useEffect(() => viewRef.current?.setFont(view.fontSize), [view.fontSize, viewRef]);
  useEffect(() => viewRef.current?.setWrap(wrap), [wrap, viewRef]);
  useEffect(() => {
    viewRef.current?.setTime({ form: view.time, decimals: view.decimals, date: view.date, start });
  }, [view.time, view.decimals, view.date, start, viewRef]);
  useEffect(() => {
    viewRef.current?.setWords({
      cleared: t('serial.term.cleared'),
      gap: (ms) => (ms === ms && ms > 0 ? t('serial.term.gap', { s: (ms / 1000).toFixed(1) }) : t('serial.term.gapUnknown')),
      newLines: (n) => (n === 1 ? t('serial.term.newLine') : t('serial.term.newLines', { n: n.toLocaleString() })),
      hidden: (n) => (n === 1 ? t('serialSend.hidden1') : t('serialSend.hiddenN', { n: n.toLocaleString() })),
      showHidden: t('serialSelect.showHidden'),
    });
  }, [t, viewRef]);
  useEffect(() => {
    if (viewRef.current && viewRef.current.frozen !== frozen) viewRef.current.setFrozen(frozen);
  }, [frozen, viewRef]);

  /** "Log this value": the value the selection picks goes to the page (S5c2's logger editor). */
  const logValue = useCallback(() => {
    const v = viewRef.current, p = v?.valuePick();
    if (!v || !p) return;
    v.logged = p;
    logRef.current?.(p);
  }, [viewRef]);
  /** V3a (D581): "Capture this value": the picked value to the capture builder. */
  const captureValue = useCallback(() => {
    const p = viewRef.current?.valuePick();
    if (p) capRef.current?.(p);
  }, [viewRef]);
  /** S5c3: the selected lines' texts for "Values in these lines". */
  const valuesIn = useCallback(() => {
    const c = viewRef.current?.copySpec('none');
    if (!c || !onValuesIn) return;
    const lines: string[] = [];
    for (let n = c.range.eLine; n >= c.range.sLine && lines.length < 200; n--) if (c.m.has(n)) lines.unshift(c.m.text(n));
    onValuesIn(c.m.id, lines);
  }, [onValuesIn, viewRef]);
  const closeMenu = useCallback((focus: boolean) => {
    setMenu(null);
    if (focus) sc.current?.focus({ preventScroll: true });
  }, []);
  /** Shift+F10 or the menu key opens the menu by the value's button, else at the view's top left. */
  const menuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) return;
    const v = viewRef.current;
    if (!v) return;
    e.preventDefault();
    const b = logBtn.current && !logBtn.current.hidden ? logBtn.current.getBoundingClientRect() : sc.current!.getBoundingClientRect();
    setMenu({ x: b.left + 8, y: b.top + 8, pick: v.picks && !!v.valuePick(), times: v.timesShown, sel: v.hasSelection });
  };

  const name = sources.find((s) => s.id === active)?.name ?? '';
  return (
    <div className={css.term} data-testid="serial-terminal">
      {sources.length > 0 && (
        <div className={css.head} data-testid="serial-term-head">
        <div className={css.tabs} role="tablist" aria-label={t('serial.term.tabs')} data-testid="serial-tabs">
          {sources.map((s) => (
            <div key={s.id} style={{ display: 'flex' }}>
              <button
                type="button"
                role="tab"
                className={css.tab}
                aria-selected={s.id === active}
                tabIndex={s.id === active ? 0 : -1}
                onClick={() => onActivate(s.id)}
                data-testid="serial-tab"
                data-id={s.id}
              >
                <span className={css.dot} data-state={states[s.id] ?? 'closed'} aria-hidden="true" />
                <span className={css.tabName}>{s.name}</span>
              </button>
              <button type="button" className={css.tabClose} aria-label={t('serial.term.close', { name: s.name })} title={t('serial.term.close', { name: s.name })} onClick={() => onClose(s.id)}>
                <IconClose />
              </button>
            </div>
          ))}
        </div>
        {onCloseView && (
          <button type="button" className={css.viewClose} aria-label={t('serial.term.closeView')} title={t('serial.term.closeViewTitle')} onClick={onCloseView} data-testid="serial-term-close">
            <IconClose />
          </button>
        )}
        </div>
      )}
      <div ref={vp} className={css.viewport}>
        <div
          ref={sc}
          className={css.scroller}
          tabIndex={0}
          role="region"
          aria-label={t('serial.term.label', { name })}
          aria-haspopup="menu"
          data-testid="serial-scroller"
          onKeyDown={menuKey}
        >
          <div className={css.content}>
            <div ref={ly} className={css.layer} data-testid="serial-layer">
              <div ref={rw} className={css.rows} data-testid="serial-rows" />
              <span ref={meas} className={css.measure} aria-hidden="true" />
            </div>
            <div ref={spc} className={css.spacer} />
          </div>
        </div>
        <div ref={empty} className={css.empty} hidden>{t('serial.term.empty')}</div>
        {/* V3a (D581): the selection's actions, placed together by the view (pickButton.ts) */}
        <div ref={logBtn} className={selCss.pickBar} hidden data-testid="serial-pick-bar">
          <button
            type="button"
            className={selCss.logBtn}
            title={t('serialSelect.logValueTitle')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={logValue}
            data-testid="serial-log-value"
          >
            {t('serialSelect.logValue')}
          </button>
          {onCaptureValue && (
            <button
              type="button"
              className={selCss.logBtn}
              data-second=""
              title={t('serialSelect.captureValueTitle')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={captureValue}
              data-testid="serial-capture-value"
            >
              {t('serialSelect.captureValue')}
            </button>
          )}
        </div>
        <button ref={pill} type="button" className={css.pill} hidden title={t('serial.term.newLinesTitle')} onClick={() => viewRef.current?.follow()} data-testid="serial-pill" />
        <button type="button" className={css.frozen} hidden={!frozen} title={t('serial.term.frozenTitle')} onClick={() => onFrozen(false)} data-testid="serial-frozen">
          <IconFreeze />
          {t('serial.term.frozen')}
        </button>
      </div>
      {menu && <TermMenu
        t={t}
        at={menu}
        hasSelection={menu?.sel ?? false}
        timesShown={menu?.times ?? false}
        canPick={menu?.pick ?? false}
        onCopy={(m) => onCopy(m)}
        onSelectAll={() => viewRef.current?.selectAll()}
        onLogValue={logValue}
        onCaptureValue={onCaptureValue ? captureValue : undefined}
        onValuesIn={onValuesIn ? valuesIn : undefined}
        onClose={closeMenu}
      />}
    </div>
  );
}
