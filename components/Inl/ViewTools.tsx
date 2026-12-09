/**
 * V4b-1 (D36): the view's part of the stage's strip: the pointer tools Select, Pan and Zoom box (`inl-tool-v|h|z`, a
 * radio group), Fit, Back and Forward (`inl-fit`, `inl-view-back`, `inl-view-fwd`) acting on the chart shown
 * (plotViews.ts), V4b-2's Traces ▾ (TracesMenu.tsx), and `ViewHint`, the plain wheel's hint on the status line (`inl-view-hint`, 2 s).
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconArrowLeft, IconArrowRight, IconArrowUpRight, IconHand, IconMousePointer, IconPin, IconResetView, IconSearch, IconType } from './InlIcons';
import { backActive, fitActive, forwardActive, HINT_MS, hintKind, hintTime, noteTool, setTool, subscribeViews, useViewStrip, type PlotTool } from './plotViews';
import ToolbarMenu, { MenuItem } from '../Plotter/ToolbarMenu';
import { useNoteCaps } from './plotNotes';
import TracesMenu from './TracesMenu';
import rs from '../../styles/InlResults.module.css';

type ToolLabel = 'inl.view.select' | 'inl.view.pan' | 'inl.view.zoom' | 'inl.view.text' | 'inl.view.arrow' | 'inl.view.marker';
const TOOLS: { tool: PlotTool; id: string; label: ToolLabel; icon: () => ReactNode }[] = [
  { tool: 'select', id: 'v', label: 'inl.view.select', icon: () => <IconMousePointer size={14} /> },
  { tool: 'pan', id: 'h', label: 'inl.view.pan', icon: () => <IconHand size={14} /> },
  { tool: 'zoom', id: 'z', label: 'inl.view.zoom', icon: () => <IconSearch size={14} /> },
];
// V5b: the note tools (useChartNotes.tsx), in one menu so the strip keeps its one row at 1280 px; off on a chart
// without notes, the marker also on one without codes. T, A and M choose them from the keyboard.
const NOTE_TOOLS: typeof TOOLS = [
  { tool: 'text', id: 't', label: 'inl.view.text', icon: () => <IconType size={14} /> },
  { tool: 'arrow', id: 'a', label: 'inl.view.arrow', icon: () => <IconArrowUpRight size={14} /> },
  { tool: 'marker', id: 'm', label: 'inl.view.marker', icon: () => <IconPin size={14} /> },
];
const KEY_OF: Record<string, string> = { t: 'T', a: 'A', m: 'M' };

export default function ViewTools() {
  const { t } = useI18n();
  const s = useViewStrip();
  const caps = useNoteCaps(s.key);
  const off = (tool: PlotTool): string | null =>
    tool === 'select' || tool === 'pan' || tool === 'zoom' ? null : !caps ? t('inl.view.noNotes') : tool === 'marker' && !caps.markers ? t('inl.view.noMarker') : null;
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
      <span className={rs.stripItem} data-testid="inl-tool-notes-wrap" data-tool={noteTool(s.tool) ? s.tool : ''}>
        <ToolbarMenu label={t('inl.view.notes')} icon={(NOTE_TOOLS.find((o) => o.tool === s.tool) ?? NOTE_TOOLS[0]).icon()} testId="inl-tool-notes" active={noteTool(s.tool)} className={noteTool(s.tool) ? rs.menuOn : undefined}>
          {NOTE_TOOLS.map((o) => {
            const why = off(o.tool);
            return (
              <MenuItem key={o.tool} role="menuitemradio" checked={s.tool === o.tool} onSelect={() => setTool(o.tool)} testId={`inl-tool-${o.id}`} icon={o.icon()} keys={KEY_OF[o.id]} disabled={!!why} title={why ?? t(o.label)}>
                {t(o.label)}
              </MenuItem>
            );
          })}
        </ToolbarMenu>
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
    <span className={className} role="status" data-testid="inl-view-hint" data-kind={hintKind()}>
      {t(hintKind() === 'drag' ? 'inl.view.hintDrag' : 'inl.view.hint')}
    </span>
  );
}
