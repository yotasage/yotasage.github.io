/**
 * V1b (notes-V0 §1 "Tab strip"): the parts of the stage's one-row tab strip beside the primary tabs. **More ▾**
 * (`inl-chart-more`) lists the extra charts the source offers as radio items (`inl-chart-tab-<k>`, the ids the tabs
 * had); the wrapper `inl-chart-more-wrap` names them in `data-kinds` so the harness can tell what is offered without
 * opening it. **Show ▾** (`inl-chart-show`) holds the chart's check boxes (their own ids) in a small dialog; V6a: on
 * the Sweep tab it holds the band colours (`inl-ov-colour`, `SweepShow`), so the Sweep's own row keeps one line.
 * K8 (BL417): `ChartNote`, the note in the strip's free width (an ellipsis), is a button that opens its whole text in a
 * popover under it (the browser's popover: top layer, Escape and a press elsewhere close it), so a touch screen reads
 * it too; on a phone the button is its "i" only.
 */
import { useRef, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem } from '../Plotter/ToolbarMenu';
import { getBandColour, getFitValues, setBandColour, setFitValues, subscribeBandColour, subscribeFitValues, type BandColour } from './overviewLanes';
import { IconInfo } from './InlIcons';
import LazyPick from './LazyPick';
import rs from '../../styles/InlResults.module.css';

export interface ExtraChart {
  k: string;
  label: string;
}

export function MoreMenu({ items, kind, onChoose }: { items: readonly ExtraChart[]; kind: string; onChoose(k: string): void }) {
  const { t } = useI18n();
  if (!items.length) return null;
  const on = items.some((e) => e.k === kind);
  return (
    <span className={rs.stripItem} data-testid="inl-chart-more-wrap" data-kinds={items.map((e) => e.k).join(' ')}>
      <ToolbarMenu label={t('inl.res.moreTitle')} text={t('inl.res.more')} testId="inl-chart-more" active={on} className={on ? rs.menuOn : undefined}>
        {items.map((e) => (
          <MenuItem key={e.k} role="menuitemradio" checked={e.k === kind} onSelect={() => onChoose(e.k)} testId={`inl-chart-tab-${e.k}`}>
            {e.label}
          </MenuItem>
        ))}
      </ToolbarMenu>
    </span>
  );
}

export function ShowMenu({ children, count }: { children: ReactNode; count: number }) {
  const { t } = useI18n();
  if (!count) return null;
  return (
    <span className={rs.stripItem} data-testid="inl-chart-show-wrap">
      <ToolbarMenu label={t('inl.res.showTitle')} text={t('inl.res.show')} testId="inl-chart-show" kind="dialog">
        <div className={rs.showPop}>{children}</div>
      </ToolbarMenu>
    </span>
  );
}

/** V6a: the Sweep tab's Show ▾: what its bands are coloured by. */
export function SweepShow() {
  const { t } = useI18n();
  const c = useSyncExternalStore(subscribeBandColour, getBandColour, getBandColour);
  const fit = useSyncExternalStore(subscribeFitValues, getFitValues, getFitValues);
  return (
    <ShowMenu count={2}>
      <label className={rs.chartField}>
        <span>{t('inl.ov.colour')}</span>
        <span className={rs.showPick}>
          <LazyPick<BandColour> id="inl-ov-colour" label={t('inl.ov.colour')} value={c} options={[['code', t('inl.ov.byCode')], ['run', t('inl.ov.byRun')]]} onChange={setBandColour} />
        </span>
      </label>
      {/* K16 (BL254): while zoomed, the lanes' value axes span the readings shown; off: the whole log's range. */}
      <label className={rs.chartField} title={t('inl.ov.fitTitle')}>
        <input type="checkbox" checked={fit} onChange={(e) => setFitValues(e.target.checked)} data-testid="inl-ov-fit-values" />
        {t('inl.ov.fit')}
      </label>
    </ShowMenu>
  );
}

/** K8 (BL417): the strip's note; its text (`id`, the strip's description) cut with an ellipsis, the whole in a popover. */
export function ChartNote({ id, testId, text }: { id: string; testId: string; text: string }) {
  const pop = useRef<HTMLDivElement>(null);
  // Shown here rather than by the button's own popover action, so it is placed and kept on screen before it paints.
  const toggle = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const el = pop.current;
    if (!el) return;
    if (el.matches(':popover-open')) {
      el.hidePopover();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    el.style.top = `${Math.round(r.bottom + 4)}px`;
    el.style.left = `${Math.round(Math.max(8, r.left))}px`;
    el.showPopover();
    const w = el.getBoundingClientRect().width;
    if (r.left + w > innerWidth - 8) el.style.left = `${Math.round(Math.max(8, innerWidth - 8 - w))}px`;
  };
  return (
    <>
      <button type="button" className={rs.chartNote} popoverTarget={`${id}-full`} onClick={toggle} title={text} data-testid={testId}>
        <IconInfo className={rs.chartNoteIcon} size={14} />
        <span id={id} className={rs.chartNoteText} title={text}>{text}</span>
      </button>
      <div ref={pop} id={`${id}-full`} popover="auto" className={rs.chartNotePop} data-testid={`${testId}-full`}>
        {text}
      </div>
    </>
  );
}
