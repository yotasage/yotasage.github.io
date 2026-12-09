/**
 * V1b (notes-V0 §1 "Tab strip"): the parts of the stage's one-row tab strip beside the primary tabs. **More ▾**
 * (`inl-chart-more`) lists the extra charts the source offers as radio items (`inl-chart-tab-<k>`, the ids the tabs
 * had); the wrapper `inl-chart-more-wrap` names them in `data-kinds` so the harness can tell what is offered without
 * opening it. **Show ▾** (`inl-chart-show`) holds the chart's check boxes (their own ids) in a small dialog; V6a: on
 * the Sweep tab it holds the band colours (`inl-ov-colour`, `SweepShow`), so the Sweep's own row keeps one line.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem } from '../Plotter/ToolbarMenu';
import { getBandColour, setBandColour, subscribeBandColour, type BandColour } from './overviewLanes';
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
  return (
    <ShowMenu count={1}>
      <label className={rs.chartField}>
        <span>{t('inl.ov.colour')}</span>
        <select value={c} onChange={(e) => setBandColour(e.target.value as BandColour)} data-testid="inl-ov-colour">
          <option value="code">{t('inl.ov.byCode')}</option>
          <option value="run">{t('inl.ov.byRun')}</option>
        </select>
      </label>
    </ShowMenu>
  );
}
