// X2d-1 (R7, ux.md §1 "No forced modes", docs/fft/notes-X2d-1.md): the choices the tool made on its own as chips at the
// plot's lower right, after the plotter's ClockChip and LayoutChip (their look, styles/PlotterClock.module.css,
// imported unchanged). At most three, for the choices lib/fft/autoChoices.ts marks `chip` (the Auto window, Welch on a
// long record, an assumed fs), in its order; more fold into "+n". A chip names the pick; its click opens a small menu
// with the reason, Keep … (the pick as the visitor's own, one undo entry, the chip goes), Back to Auto (while the
// choice is the visitor's own) and Show in Setup (D35: a chip is a pointer, Setup stays the home). The row sits above
// the band chips (./PlotChips, lower left) when they would meet. Lazy (./lazy.tsx `AutoChips`): this file,
// autoChoices.ts and the words (lib/ui/i18nRegister/fftAuto) are a chunk of their own. Hidden on a phone until X2d-2.
import '../../lib/ui/i18nRegister/fftAuto';
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { autoAction, autoChoices, autoDoc, keepAction, type AutoChoice } from '../../lib/fft/autoChoices';
import { autoText, SETUP_HOME } from '../../lib/fft/autoText';
import { selectActiveDataset, selectDoc } from '../../lib/fft/state/store';
import type { AnalysisResult } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import { useFft, useStore } from './fftStore';
import { pageMarks, useSignal } from './pageMarks';
import { expandSetupSection } from './setup/Section';
import { flashWhen } from './flashRow';
import type { ChipBox } from './PlotChips';
import type { PlotHosts } from './plotStageTypes';
import pc from '../../styles/PlotterClock.module.css';
import a from '../../styles/FftAuto.module.css';

/** At most this many chips; a fourth and more fold into "+n". */
const MAX = 3;
/** The plot area's right edge as well as ChipBox's left, bottom and width. */
interface Props {
  result: AnalysisResult;
  box: ChipBox | null;
  hosts: PlotHosts | undefined;
}

const items = (menu: HTMLElement | null) => (menu ? [...menu.querySelectorAll<HTMLElement>('[role=menuitem]')] : []);

function AutoChips({ result, box, hosts }: Props) {
  const { t } = useI18n();
  const store = useStore();
  const doc = useFft(selectDoc);
  const meta = useFft(selectActiveDataset);
  // The band chips come and go with the cursors: re-measured when they do.
  const band = useSignal(pageMarks(store).band);
  const [open, setOpen] = useState<string | null>(null);
  const [lift, setLift] = useState(0);
  const wrap = useRef<HTMLDivElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);

  const all = autoChoices(doc, meta, result).filter((c) => c.chip);
  const chips = all.slice(0, MAX);
  const folded = all.slice(MAX);
  const ids = all.map((c) => c.id).join(' ');
  const shownOpen = open === 'more' ? (folded.length ? 'more' : null) : all.some((c) => c.id === open) ? open : null;

  // Out of the band chips' way: lifted by a chip's height when the two rows would meet.
  useLayoutEffect(() => {
    const r = row.current;
    const other = r?.closest('[data-testid=fft-plot]')?.querySelector<HTMLElement>('[data-testid=fft-chips]');
    let up = 0;
    if (r && other && other.getClientRects().length) {
      const o = other.getBoundingClientRect();
      const m = r.getBoundingClientRect();
      if (o.right + 8 > m.left && o.width > 0) up = o.height + 4;
    }
    if (up !== lift) setLift(up);
  });

  // Closes on a press outside; the focus goes into the menu when it opens.
  useEffect(() => {
    if (!shownOpen) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', onDown);
    items(menu.current)[0]?.focus();
    return () => document.removeEventListener('pointerdown', onDown);
  }, [shownOpen]);

  if (!box || !all.length) return null;

  const name = (c: AutoChoice) => t(`fft.auto.name.${c.id}`);
  const value = (c: AutoChoice) => autoText(c.value, t);
  const chipOf = (id: string) => wrap.current?.querySelector<HTMLElement>(`[data-testid=fft-auto-chip-${id}]`) ?? null;
  const close = (focusId: string | null) => {
    // The chip stays: the focus goes back to it before the menu goes, so it never falls to the page.
    if (focusId) chipOf(focusId)?.focus();
    setOpen(null);
  };
  const afterGone = () =>
    requestAnimationFrame(() => {
      const next = wrap.current?.querySelector<HTMLElement>('[data-testid^=fft-auto-chip-]') ?? document.querySelector<HTMLElement>('[data-testid=fft-canvas]');
      next?.focus();
    });

  const onKey = (e: ReactKeyboardEvent) => {
    if (!shownOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(shownOpen);
      return;
    }
    const list = items(menu.current);
    if (!list.length || !menu.current?.contains(document.activeElement)) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (i + 1) % list.length : e.key === 'ArrowUp' ? (i - 1 + list.length) % list.length : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (to >= 0) {
      e.preventDefault();
      e.stopPropagation();
      list[to].focus();
    } else if (e.key === 'Tab') setOpen(null);
  };

  const current = shownOpen && shownOpen !== 'more' ? all.find((c) => c.id === shownOpen) ?? null : null;
  const menuOf = (c: AutoChoice) => {
    const keep = keepAction(c);
    const back = autoDoc(doc, c.fields) !== doc ? autoAction(c) : null;
    const home = SETUP_HOME[c.id];
    const reasonId = `fft-auto-reason-${c.id}`;
    return (
      <div ref={menu} className={`${pc.menu} ${a.menu}`} role="menu" aria-label={t('fft.auto.head', { name: name(c), value: value(c) })} aria-describedby={reasonId} data-testid="fft-auto-menu" data-id={c.id}>
        <div className={pc.menuHead}>{t('fft.auto.head', { name: name(c), value: value(c) })}</div>
        <div id={reasonId} className={a.reason} data-testid="fft-auto-reason">{autoText(c.reason, t)}</div>
        {keep && (
          <button type="button" role="menuitem" className={pc.menuItem} data-testid="fft-auto-keep" onClick={() => {
            store.dispatch(keep);
            setOpen(null);
            afterGone();
          }}>
            {t('fft.auto.keepPick', { value: value(c) })}
          </button>
        )}
        {back && (
          <button type="button" role="menuitem" className={pc.menuItem} data-testid="fft-auto-back" onClick={() => {
            store.dispatch(back);
            close(c.id);
          }}>
            {t(`fft.auto.back.${c.id}`)}
          </button>
        )}
        {home && (
          <button type="button" role="menuitem" className={pc.menuItem} data-testid="fft-auto-show" onClick={() => {
            setOpen(null);
            hosts?.showSetup?.();
            expandSetupSection(home.section);
            const find = () => document.querySelector<HTMLElement>(home.field);
            void flashWhen(() => find()?.closest<HTMLElement>('[data-setup-row]') ?? null).then(() => find()?.focus());
          }}>
            {t('fft.auto.showSetup')}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      ref={wrap}
      className={`${pc.wrap} ${a.place}`}
      style={{ '--auto-x': `${box.left + box.width - 6}px`, '--auto-y': `${box.bottom - 4 - lift}px`, '--auto-w': `${Math.max(180, box.width - 12)}px` } as CSSProperties}
      role="group"
      aria-label={t('fft.auto.chips')}
      data-testid="fft-auto"
      data-ids={ids}
      data-lift={lift}
      data-band={band ? '1' : '0'}
      onKeyDown={onKey}
    >
      {current && menuOf(current)}
      {shownOpen === 'more' && (
        <div ref={menu} className={`${pc.menu} ${a.menu}`} role="menu" aria-label={t('fft.auto.moreTip', { count: folded.length })} data-testid="fft-auto-menu" data-id="more">
          {folded.map((c) => (
            <button key={c.id} type="button" role="menuitem" className={pc.menuItem} onClick={() => setOpen(c.id)}>
              <span className={a.name}>{name(c)}</span> {value(c)}
            </button>
          ))}
        </div>
      )}
      <div ref={row} className={a.row}>
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={pc.chip}
            data-testid={`fft-auto-chip-${c.id}`}
            data-value={value(c)}
            aria-haspopup="menu"
            aria-expanded={shownOpen === c.id}
            title={t('fft.auto.chipTip', { name: name(c), value: value(c), reason: autoText(c.reason, t) })}
            onClick={() => setOpen((v) => (v === c.id ? null : c.id))}
          >
            <span className={a.name}>{name(c)}</span>
            {value(c)}
          </button>
        ))}
        {folded.length > 0 && (
          <button
            type="button"
            className={pc.chip}
            data-testid="fft-auto-more"
            aria-haspopup="menu"
            aria-expanded={shownOpen === 'more'}
            title={t('fft.auto.moreTip', { count: folded.length })}
            aria-label={t('fft.auto.moreTip', { count: folded.length })}
            onClick={() => setOpen((v) => (v === 'more' ? null : 'more'))}
          >
            {t('fft.auto.more', { count: folded.length })}
          </button>
        )}
      </div>
    </div>
  );
}

export default memo(AutoChips);
