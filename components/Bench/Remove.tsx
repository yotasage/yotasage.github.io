import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import { errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import { createPortal } from 'react-dom';
import bench from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import card from '../../styles/BenchCard.module.css';
import d from '../../styles/BenchDiag.module.css';
import rm from '../../styles/BenchRemove.module.css';
import tools from '../../styles/BenchTools.module.css';
import Confirm from './Confirm';
import Icon from './frame/icons';
import Popover from './frame/Popover';
import { instName, whyText } from './Nickname';

/** Step C6b: how the card's menu, the inspector and the rail's roster ask to remove (hide) an instrument. */
export interface RemoveApi {
  /** Opens Remove's dialog for `key`; `back` takes the focus again when it is cancelled. */
  ask(key: string, back: HTMLElement | null): void;
  /** The long run's time when a press would end a log of a long run, else null (BenchTool's guard). */
  guard: () => string | null;
}

export const RemoveContext = createContext<RemoveApi | null>(null);

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The browser can give up a port's permission (`SerialPort.forget()`, Chromium 103 on). */
function canForgetPorts(): boolean {
  const sp = (globalThis as unknown as { SerialPort?: { prototype?: { forget?: unknown } } }).SerialPort;
  return sp !== undefined && sp.prototype !== undefined && typeof sp.prototype.forget === 'function';
}

/** The page's selected view tab: where the focus goes when what had it left with the instrument. */
function focusTab(): void {
  const tab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (tab !== null) tab.focus({ preventScroll: true });
}

interface ButtonProps {
  inst: InstrumentView;
  className: string;
  /** What takes the focus back when the dialog is cancelled; by default this button. */
  back?: () => HTMLElement | null;
  /** Told when the dialog is asked for (a menu closes itself). */
  onAsk?: () => void;
  /** The label is "Remove…" (a menu's item), else "Remove". */
  fold?: boolean;
}

/**
 * Remove: for an instrument that logs in a long run it first asks the long-run question in its own place (as
 * Disconnect does), then Remove's dialog. `data-act="remove"`.
 */
export function RemoveButton({ inst, className, back, onAsk, fold }: ButtonProps) {
  const { t } = useI18n();
  const api = useContext(RemoveContext);
  const own = useRef<HTMLSpanElement | null>(null);
  if (api === null) return null;
  return (
    <span className={rm.btnWrap} ref={own}>
      <Confirm
        label={t('bench.rm.remove')}
        className={className}
        act="remove"
        fold={fold}
        title={t('bench.rm.menuNote')}
        guard={() => (inst.logging ? api.guard() : null)}
        question={(time) => t('bench.guard.ends', { time })}
        yes={t('bench.guard.yes')}
        no={t('bench.guard.no')}
        onYes={() => {
          const el = back !== undefined ? back() : own.current !== null ? own.current.querySelector('button') : null;
          api.ask(inst.key, el);
          if (onAsk) onAsk();
        }}
      >
        <Icon name="trash" size={14} />
      </Confirm>
    </span>
  );
}

/** The card's "more" menu (⋯ in its head, beside Details): Remove…, with what it means. `data-act="card-more"`. */
/** C7e: the card's place among the cards, for Move earlier and Move later in its menu. */
export interface CardPlace {
  place: number;
  count: number;
  onOrder: (key: string, delta: number) => void;
}

export function CardMore({ inst, extra, order }: { inst: InstrumentView; /** A Compact card's actions (C7b), above Remove. */ extra?: React.ReactNode; order?: CardPlace }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLSpanElement | null>(null);
  const name = instName(inst);
  return (
    <span className={rm.btnWrap} ref={own}>
      <Popover
        label={null}
        icon="more"
        kind="icon"
        buttonClass={`${bench.flip} ${card.flip} ${rm.more}`}
        act="card-more"
        aria={t('bench.rm.more', { name })}
        title={t('bench.rm.more', { name })}
        align="end"
        width={260}
        heading={inst.nickname !== '' ? inst.nickname : `${inst.model} ${inst.serial}`}
        open={open}
        onOpenChange={setOpen}
      >
        <div className={rm.menu}>
          {extra}
          {order !== undefined && order.count > 1 && (
            <div className={rm.menuMove} role="group" aria-label={`${t('bench.order.earlier')}, ${t('bench.order.later')}`}>
              {([-1, 1] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className={`${bench.btnQuiet} ${rm.menuItem}`}
                  data-act={delta < 0 ? 'card-earlier' : 'card-later'}
                  disabled={delta < 0 ? order.place <= 0 : order.place >= order.count - 1}
                  onClick={() => {
                    // The menu closes and the focus goes back to ⋯ on the card first, so it stays with the card when it moves.
                    setOpen(false);
                    const more = own.current !== null ? own.current.querySelector<HTMLElement>('[data-act="card-more"]') : null;
                    if (more !== null) more.focus({ preventScroll: true });
                    order.onOrder(inst.key, delta);
                  }}
                >
                  <span className={rm.menuArrow} data-dir={delta < 0 ? 'earlier' : 'later'} aria-hidden="true"><Icon name="chevron" size={13} /></span>
                  {t(delta < 0 ? 'bench.order.earlier' : 'bench.order.later')}
                  <span className={rm.menuKeys} aria-hidden="true">{delta < 0 ? 'Alt+←' : 'Alt+→'}</span>
                </button>
              ))}
            </div>
          )}
          <RemoveButton
            inst={inst}
            className={`${bench.btnQuiet} ${rm.menuItem}`}
            back={() => (own.current !== null ? own.current.querySelector<HTMLElement>('[data-act="card-more"]') : null)}
            onAsk={() => setOpen(false)}
          />
          <p className={rm.menuNote}>{t('bench.rm.menuNote')}</p>
        </div>
      </Popover>
    </span>
  );
}

interface RosterMenuProps {
  inst: InstrumentView;
  /** The roster's item it belongs to: placed beside it, and the focus goes back to it. */
  anchor: HTMLElement;
  onDetails: () => void;
  /** `back`: give the focus back to the item (Escape, a choice made), else it stays where the press went. */
  onClose: (back: boolean) => void;
}

/**
 * The rail roster's menu (C6b): opened by its ⋯ (open rail), a right-click or Shift+F10 / the menu key (also on the
 * 60 px folded rail). Fixed beside the rail and kept inside the window, in the page's root so the rail's layout
 * containment does not clip it. Details, Remove… with what it means; Escape or a press outside closes it.
 */
export function RosterMenu({ inst, anchor, onDetails, onClose }: RosterMenuProps) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useIsoLayoutEffect(() => {
    const p = panel.current;
    if (p === null) return undefined;
    const place = (): void => {
      const r = anchor.getBoundingClientRect();
      const rail = anchor.closest('nav');
      const edge = rail !== null ? rail.getBoundingClientRect().right : r.right;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      setAt({ left: Math.max(8, Math.min(edge + 6, window.innerWidth - w - 8)), top: Math.max(8, Math.min(r.top - 4, window.innerHeight - h - 8)) });
    };
    place();
    const first = p.querySelector<HTMLElement>('button:not([disabled])');
    if (first !== null) first.focus({ preventScroll: true });
    const outside = (e: PointerEvent): void => {
      if (e.target instanceof Node && !p.contains(e.target) && !(anchor.parentElement ?? anchor).contains(e.target)) onClose(false);
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor]);
  const host = anchor.closest<HTMLElement>('[data-bench-tab]') ?? document.body;
  return createPortal(
    <div
      ref={panel}
      className={frame.popPanel}
      role="group"
      aria-label={t('bench.rm.more', { name: instName(inst) })}
      data-testid="bench-roster-menu"
      data-key={inst.key}
      style={{ position: 'fixed', left: at !== null ? at.left : -9999, top: at !== null ? at.top : 0, width: 248, maxWidth: 'calc(100vw - 16px)', zIndex: 60 }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.stopPropagation();
        onClose(true);
      }}
    >
      <p className={frame.popHead}>{inst.nickname !== '' ? inst.nickname : `${inst.model} ${inst.serial}`}</p>
      <div className={rm.menu}>
        <button type="button" className={`${bench.btnQuiet} ${rm.menuItem}`} data-act="roster-details" onClick={() => { onDetails(); onClose(false); }}>
          <Icon name="panel" size={14} />{t('bench.rm.details')}
        </button>
        <RemoveButton inst={inst} className={`${bench.btnQuiet} ${rm.menuItem}`} back={() => anchor} onAsk={() => onClose(false)} />
        <p className={rm.menuNote}>{t('bench.rm.menuNote')}</p>
      </div>
    </div>,
    host,
  );
}

interface HostProps {
  client: BenchClient | null;
  instruments: readonly InstrumentView[];
  guard: () => string | null;
  children: React.ReactNode;
}

/** Provides `RemoveContext` and shows Remove's dialog (one at a time) for the page. */
export function RemoveHost({ client, instruments, guard, children }: HostProps) {
  const [asked, setAsked] = useState<{ key: string; back: HTMLElement | null } | null>(null);
  const ask = useCallback((key: string, back: HTMLElement | null) => setAsked({ key, back }), []);
  const api = useMemo<RemoveApi>(() => ({ ask, guard }), [ask, guard]);
  // Kept while the dialog is open: the instrument leaves the list before `hide` has answered.
  const last = useRef<InstrumentView | undefined>(undefined);
  const found = asked !== null ? instruments.find((i) => i.key === asked.key) : undefined;
  if (found !== undefined) last.current = found;
  const inst = found ?? (asked !== null && last.current !== undefined && last.current.key === asked.key ? last.current : undefined);
  return (
    <RemoveContext.Provider value={api}>
      {children}
      {client !== null && asked !== null && inst !== undefined && (
        <RemoveDialog key={asked.key} inst={inst} client={client} back={asked.back} onDone={() => setAsked(null)} />
      )}
    </RemoveContext.Provider>
  );
}

interface DialogProps {
  inst: InstrumentView;
  client: BenchClient;
  back: HTMLElement | null;
  onDone: () => void;
}

/**
 * Remove's dialog (a native modal `<dialog>`, the page's dialog look): what Remove does, the option to give up the
 * port's permission in the browser (a real instrument, where the browser can), Remove and Cancel. Cancel, Escape or
 * a press on the backdrop give the focus back to what opened it; after Remove the instrument is gone and the focus
 * goes to the view's tab. The wait while it disconnects is shown in the dialog.
 */
function RemoveDialog({ inst, client, back, onDone }: DialogProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement | null>(null);
  const cancel = useRef<HTMLButtonElement | null>(null);
  const [forget, setForget] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const removed = useRef(false);
  const [offer] = useState(() => !inst.simulated && canForgetPorts());
  const linked = inst.status !== 'absent' && inst.status !== 'disconnected';
  const name = instName(inst);

  useIsoLayoutEffect(() => {
    const dlg = ref.current;
    if (dlg !== null && !dlg.open) dlg.showModal();
    if (cancel.current !== null) cancel.current.focus();
    return () => {
      if (dlg !== null && dlg.open) dlg.close();
      if (!removed.current && back !== null && back.isConnected) back.focus({ preventScroll: true });
      else focusTab();
    };
  }, []);

  const go = (): void => {
    setWorking(true);
    setFailed(null);
    client.hide(inst.key, offer && forget).then(
      () => { removed.current = true; onDone(); },
      (e: unknown) => { setWorking(false); setFailed(whyText(errorText(e), t)); },
    );
  };

  return (
    <dialog
      ref={ref}
      className={`${d.dialog} ${d.small} ${rm.dialog}`}
      data-testid="bench-remove"
      data-key={inst.key}
      aria-labelledby="bench-remove-title"
      aria-describedby="bench-remove-what"
      aria-busy={working}
      onCancel={(e) => { e.preventDefault(); if (!working) onDone(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !working) onDone(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={d.surface}>
        <header className={d.head}>
          <span className={rm.headMark} aria-hidden="true"><Icon name="trash" size={16} /></span>
          <div className={d.headText}>
            <h2 id="bench-remove-title" className={d.title}>{t('bench.rm.title', { name: inst.nickname !== '' ? inst.nickname : inst.model })}</h2>
            <p className={d.sub}>{inst.nickname !== '' ? `${inst.model} · ` : ''}{inst.serial}{inst.simulated ? ` · ${t('bench.sim.badge')}` : ''}</p>
          </div>
        </header>
        <p id="bench-remove-what">
          {t('bench.rm.body')}{linked ? ` ${t('bench.rm.bodyLinked')}` : ''}{inst.simulated ? ` ${t('bench.rm.bodySim')}` : ''}
        </p>
        {offer && (
          <div className={rm.option}>
            <label className={tools.tick}>
              <input type="checkbox" data-act="remove-forget-port" checked={forget} disabled={working} aria-describedby="bench-remove-forget-note" onChange={(e) => setForget(e.target.checked)} />
              <span>{t('bench.rm.forget')}</span>
            </label>
            <p className={tools.note} id="bench-remove-forget-note">{t('bench.rm.forgetNote')}</p>
          </div>
        )}
        {working && (
          <p className={`${bench.busy} ${rm.wait}`} role="status" data-said="removing">
            <span className={bench.spinner} aria-hidden="true" />
            {t(linked ? 'bench.rm.workingLinked' : 'bench.rm.working', { name })}
          </p>
        )}
        {failed !== null && <p className={tools.refused} role="alert" data-said="failed">{t('bench.rm.failed', { why: failed })}</p>}
        <div className={`${tools.row} ${rm.buttons}`}>
          <button type="button" className={bench.btnDanger} data-act="remove-confirm" disabled={working} onClick={go}><Icon name="trash" size={14} />{t('bench.rm.confirm')}</button>
          <button type="button" className={bench.btn} data-act="remove-cancel" ref={cancel} disabled={working} onClick={onDone}>{t('bench.rm.cancel')}</button>
        </div>
      </div>
    </dialog>
  );
}
