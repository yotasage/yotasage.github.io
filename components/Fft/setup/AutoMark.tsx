// X2d-2 (R7, ux.md §1 "No forced modes", docs/fft/notes-X2d-2.md): the Auto mark under a Setup field the tool sets on
// its own (the window, the estimator, fs, N), right-aligned on the line the D18 chips use. "Auto" while the choice is
// automatic, "Own" while the visitor holds the field; a press opens the plot chips' menu (./AutoChips.tsx, the
// plotter's ClockChip look from styles/PlotterClock.module.css imported unchanged) with the choice's head, its reason
// and the chips' actions in the chips' words: Keep … (the pick as the visitor's own, one undo entry) and Back to Auto
// (only while Back to Auto would change something), each one undo entry. Keys as the chips' menu: the focus on the
// first item when it opens, ↑ ↓ Home End round, Escape closes with the focus back on the mark, Tab closes. Lazy (declared in
// ./WindowSection.tsx `AutoMark`, nothing while it loads): this file, lib/fft/autoChoices.ts, autoText.ts and the
// words are off the first load, which holds the sections.
import '../../../lib/ui/i18nRegister/fftAuto';
import { memo, useEffect, useRef, useState } from 'react';
import { autoAction, keepAction } from '../../../lib/fft/autoChoices';
import { AUTO_FIELDS, autoText, markState, menuItems, menuKey, type MarkId } from '../../../lib/fft/autoText';
import { selectActiveDataset, selectDoc } from '../../../lib/fft/state/store';
import type { AnalysisResult } from '../../../lib/fft/types';
import { useI18n } from '../../../lib/ui/i18n';
import { useFft, useStore } from '../fftStore';
import pc from '../../../styles/PlotterClock.module.css';
import a from '../../../styles/FftAuto.module.css';

function AutoMark({ id, result }: { id: MarkId; result: AnalysisResult | null }) {
  const { t } = useI18n();
  const store = useStore();
  const doc = useFft(selectDoc);
  const meta = useFft(selectActiveDataset);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);

  const m = markState(doc, meta, result, id);
  const shown = open && !!m;

  useEffect(() => {
    if (!shown) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    menuItems(menu.current)[0]?.focus();
    return () => document.removeEventListener('pointerdown', onDown);
  }, [shown]);

  if (!m) return null;

  const name = t(`fft.auto.name.${id}`);
  const w = m.would;
  const value = w ? autoText(w.value, t) : '';
  const reason = !w ? '' : m.choice || w.value.key === 'fft.auto.v.windowWait' ? autoText(w.reason, t) : t('fft.auto.wouldPick', { value, reason: autoText(w.reason, t) });
  const head = m.choice ? t('fft.auto.head', { name, value }) : t('fft.auto.headOwn', { name });
  const keep = m.choice ? keepAction(m.choice) : null;
  const back = m.back ? autoAction({ id, fields: AUTO_FIELDS[id] }) : null;
  const reasonId = `fft-auto-mark-reason-${id}`;
  // While the window waits for its analysis there is nothing to keep: the head and the reason only, as a dialog.
  const popup = keep || back ? 'menu' : 'dialog';
  // The mark stays (its words change): the focus goes back to it before the menu goes, so it never falls to the page.
  const close = (focusBack: boolean) => {
    if (focusBack) btn.current?.focus();
    setOpen(false);
  };
  const act = (action: NonNullable<typeof keep>) => {
    btn.current?.focus();
    setOpen(false);
    store.dispatch(action);
  };

  return (
    <div ref={wrap} className={a.markLine} onKeyDown={shown ? (e) => menuKey(e, menu.current, close) : undefined}>
      <span className={a.markWrap}>
        <button
          ref={btn}
          type="button"
          className={a.mark}
          data-testid={`fft-auto-mark-${id}`}
          data-state={m.choice ? 'auto' : 'own'}
          aria-haspopup={popup}
          aria-expanded={shown}
          aria-label={head}
          title={reason ? `${head}. ${reason}` : head}
          onClick={() => setOpen((v) => !v)}
        >
          {t(m.choice ? 'fft.auto.mark' : 'fft.auto.markOwn')}
          <span className={a.caret} aria-hidden="true">
            ▾
          </span>
        </button>
        {shown && (
          <div ref={menu} className={`${pc.menu} ${a.menu} ${a.markMenu}`} role={popup} aria-label={head} aria-describedby={reason ? reasonId : undefined} data-testid="fft-auto-mark-menu" data-id={id}>
            <div className={pc.menuHead}>{head}</div>
            {reason && (
              <div id={reasonId} className={a.reason} data-testid="fft-auto-reason">
                {reason}
              </div>
            )}
            {keep && (
              <button type="button" role="menuitem" className={pc.menuItem} data-testid="fft-auto-keep" onClick={() => act(keep)}>
                {t('fft.auto.keepPick', { value })}
              </button>
            )}
            {back && (
              <button type="button" role="menuitem" className={pc.menuItem} data-testid="fft-auto-back" onClick={() => act(back)}>
                {t(`fft.auto.back.${id}`)}
              </button>
            )}
          </div>
        )}
      </span>
    </div>
  );
}

export default memo(AutoMark);
