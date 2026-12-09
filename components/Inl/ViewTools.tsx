/**
 * V4b-1 (D36): the view's part of the stage's strip: the pointer tools Select, Pan and Zoom box (`inl-tool-v|h|z`, a
 * radio group), Fit, Back and Forward (`inl-fit`, `inl-view-back`, `inl-view-fwd`) acting on the chart shown
 * (plotViews.ts), V4b-2's Traces ▾ (TracesMenu.tsx), and `ViewHint`, the plain wheel's hint on the status line (`inl-view-hint`, 2 s).
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconArrowLeft, IconArrowRight, IconHand, IconMousePointer, IconResetView, IconSearch } from '../Plotter/PlotterIcons';
import { backActive, fitActive, forwardActive, HINT_MS, hintTime, setTool, subscribeViews, useViewStrip, type PlotTool } from './plotViews';
import TracesMenu from './TracesMenu';
import rs from '../../styles/InlResults.module.css';

const TOOLS: { tool: PlotTool; id: string; label: 'inl.view.select' | 'inl.view.pan' | 'inl.view.zoom'; icon: () => ReactNode }[] = [
  { tool: 'select', id: 'v', label: 'inl.view.select', icon: () => <IconMousePointer size={14} /> },
  { tool: 'pan', id: 'h', label: 'inl.view.pan', icon: () => <IconHand size={14} /> },
  { tool: 'zoom', id: 'z', label: 'inl.view.zoom', icon: () => <IconSearch size={14} /> },
];

export default function ViewTools() {
  const { t } = useI18n();
  const s = useViewStrip();
  return (
    <span className={rs.viewTools} data-testid="inl-view-tools" data-key={s.key ?? ''} data-tool={s.tool}>
      <span role="radiogroup" aria-label={t('inl.view.tools')} className={rs.viewGroup}>
        {TOOLS.map((o) => (
          <button
            key={o.tool}
            type="button"
            role="radio"
            aria-checked={s.tool === o.tool}
            className={rs.viewBtn}
            onClick={() => setTool(o.tool)}
            aria-label={t(o.label)}
            title={t(o.label)}
            data-testid={`inl-tool-${o.id}`}
          >
            {o.icon()}
          </button>
        ))}
      </span>
      <button type="button" className={rs.viewBtn} onClick={fitActive} disabled={!s.key} aria-label={t('inl.view.fit')} title={t('inl.view.fit')} data-testid="inl-fit">
        <IconResetView size={14} />
      </button>
      <button type="button" className={rs.viewBtn} onClick={backActive} disabled={!s.back} aria-label={t('inl.view.back')} title={t('inl.view.back')} data-testid="inl-view-back">
        <IconArrowLeft size={14} />
      </button>
      <button type="button" className={rs.viewBtn} onClick={forwardActive} disabled={!s.fwd} aria-label={t('inl.view.fwd')} title={t('inl.view.fwd')} data-testid="inl-view-fwd">
        <IconArrowRight size={14} />
      </button>
      <TracesMenu />
    </span>
  );
}

/** The plain wheel's hint, shown on the status line for `HINT_MS` after a plain wheel over a chart. */
export function ViewHint({ className }: { className?: string }) {
  const { t } = useI18n();
  const at = useSyncExternalStore(subscribeViews, hintTime, () => 0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!at) return undefined;
    setOn(true);
    const id = window.setTimeout(() => setOn(false), HINT_MS);
    return () => window.clearTimeout(id);
  }, [at]);
  if (!on) return null;
  return (
    <span className={className} role="status" data-testid="inl-view-hint">
      {t('inl.view.hint')}
    </span>
  );
}
