/**
 * V4b-1 (D36): the view tools: the pointer tools Select, Pan and Zoom box (`inl-tool-v|h|z`, a radio group), Fit, Back
 * and Forward (`inl-fit`, `inl-view-back`, `inl-view-fwd`) acting on the chart shown (plotViews.ts), the Traces button
 * (TracesButton.tsx, W5b: it opens the left panel's Traces tab), and `ViewHint`, the plain wheel's hint on the status line (`inl-view-hint`, 2 s).
 * W1 (D57): rendered once, in the toolbar row (InlTool.tsx; on a phone its second line), the same place for every
 * chart, and drawn as the plotter's toolbar (owner, 2026-12-10): its groups and order (View: Fit · Back · Forward |
 * Tools: Select · Pan · Zoom box · Notes ▾), then Traces and the chart's export (`children`) in a group of their own;
 * the plotter's classes (PlotterToolbar.module.css `group`, `btn`, `on`, `menuBtn`) and its 16 px icons (InlIcons.tsx,
 * the same glyphs). `Group` and `Btn` are the markup of PlotStageToolbar.tsx's, copied: that module would bring the
 * plotter's keys, scales and palette into the first load. `inl-view-tools` itself is `display: contents`.
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconArrowLeft, IconArrowRight, IconArrowUpRight, IconHand, IconMousePointer, IconPin, IconResetView, IconSearch, IconType } from './InlIcons';
import { backActive, fitActive, forwardActive, HINT_MS, hintKind, hintTime, noteTool, setTool, subscribeViews, useViewStrip, type PlotTool } from './plotViews';
import ToolbarMenu, { MenuItem } from '../Plotter/ToolbarMenu';
import { useNoteCaps } from './plotNotes';
import TracesButton from './TracesButton';
import rs from '../../styles/InlResults.module.css';
import tb from '../../styles/PlotterToolbar.module.css';

type ToolLabel = 'inl.view.select' | 'inl.view.pan' | 'inl.view.zoom' | 'inl.view.text' | 'inl.view.arrow' | 'inl.view.marker';
const TOOLS: { tool: PlotTool; id: string; label: ToolLabel; icon: () => ReactNode }[] = [
  { tool: 'select', id: 'v', label: 'inl.view.select', icon: () => <IconMousePointer /> },
  { tool: 'pan', id: 'h', label: 'inl.view.pan', icon: () => <IconHand /> },
  { tool: 'zoom', id: 'z', label: 'inl.view.zoom', icon: () => <IconSearch /> },
];
// V5b: the note tools (useChartNotes.tsx), in one menu; off on a chart without notes, the marker also on one without
// codes. T, A and M choose them from the keyboard.
const NOTE_TOOLS: typeof TOOLS = [
  { tool: 'text', id: 't', label: 'inl.view.text', icon: () => <IconType /> },
  { tool: 'arrow', id: 'a', label: 'inl.view.arrow', icon: () => <IconArrowUpRight /> },
  { tool: 'marker', id: 'm', label: 'inl.view.marker', icon: () => <IconPin /> },
];
const KEY_OF: Record<string, string> = { t: 'T', a: 'A', m: 'M' };

/** PlotStageToolbar.tsx's `Group`: a hairline and 12 px before it, 1 px between its controls. */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={tb.group} role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** PlotStageToolbar.tsx's `Btn`: the name (with its key in INL's words) as tooltip and accessible name. */
function Btn({ label, testId, disabled, onClick, children }: { label: string; testId: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={tb.btn} title={label} aria-label={label} data-testid={testId} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export default function ViewTools({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const s = useViewStrip();
  const caps = useNoteCaps(s.key);
  const off = (tool: PlotTool): string | null =>
    tool === 'select' || tool === 'pan' || tool === 'zoom' ? null : !caps ? t('inl.view.noNotes') : tool === 'marker' && !caps.markers ? t('inl.view.noMarker') : null;
  return (
    <div className={rs.viewTools} data-testid="inl-view-tools" data-key={s.key ?? ''} data-tool={s.tool}>
      <Group label={t('inl.view.viewGroup')}>
        <Btn label={t('inl.view.fit')} testId="inl-fit" disabled={!s.key} onClick={fitActive}>
          <IconResetView />
        </Btn>
        <Btn label={t('inl.view.back')} testId="inl-view-back" disabled={!s.back} onClick={backActive}>
          <IconArrowLeft />
        </Btn>
        <Btn label={t('inl.view.fwd')} testId="inl-view-fwd" disabled={!s.fwd} onClick={forwardActive}>
          <IconArrowRight />
        </Btn>
      </Group>
      <Group label={t('inl.view.toolsGroup')}>
        <span role="radiogroup" aria-label={t('inl.view.tools')} className={rs.viewRadios}>
          {TOOLS.map((o) => (
            <button
              key={o.tool}
              type="button"
              role="radio"
              aria-checked={s.tool === o.tool}
              className={`${tb.btn} ${s.tool === o.tool ? tb.on : ''}`}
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
          <ToolbarMenu label={t('inl.view.notes')} icon={(NOTE_TOOLS.find((o) => o.tool === s.tool) ?? NOTE_TOOLS[0]).icon()} testId="inl-tool-notes" active={noteTool(s.tool)}>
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
      </Group>
      <Group label={t('inl.view.chartGroup')}>
        <TracesButton />
        {children}
      </Group>
    </div>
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
