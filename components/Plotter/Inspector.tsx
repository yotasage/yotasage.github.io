/**
 * The plotter's one Inspector in the right region (U2a, design.md §6): a header naming the selection with its colour
 * dot ("Trace · V(out)", "2 items", "Figure"), then the selection's sections (inspector/InspectorBody.tsx, loaded on
 * first use). Replaces the left panel's Inspector tab and the right panel's Properties and Figure tabs (F22). The rail
 * and the head are the shared `InspectorFrame` (inspector/Frame.tsx, D63), given the plotter's words, test ids and icons.
 */

import { IconChevronLeft as ChevronLeft, IconChevronRight as ChevronRight } from './PlotterIcons';
import { InspectorBody } from './lazy';
import { InspectorFrame, type InspectorFrameTestIds, type InspectorHead } from './inspector/Frame';
import { itemColours, resolveTarget, spanHex, type InspectorProps, type InspectorTarget } from './inspector/types';
import { sharedValue } from '../../lib/plotter/inspectorState';
import { resolvePlotTheme } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';

type T = (key: string) => string;

/** The header's kind, name and colour dot for a target. */
function heading(p: InspectorProps, target: InspectorTarget, t: T): InspectorHead {
  switch (target.kind) {
    case 'trace':
      return { kind: t('plotter.inspector.kind.trace'), name: target.trace.config.label, colour: target.trace.config.color };
    case 'cursor':
      return { kind: t('plotter.inspector.kind.cursor'), name: target.cursor.label, colour: target.cursor.color };
    case 'marker':
      return { kind: t('plotter.inspector.kind.marker'), name: target.marker.label ?? '', colour: target.marker.color || '#059669' };
    case 'annotation': {
      const a = target.annotation;
      const theme = resolvePlotTheme(p.figure.theme, p.isSiteDark);
      const box = a.kind === 'textbox';
      return {
        kind: t(box ? 'plotter.inspector.kind.textbox' : 'plotter.inspector.kind.arrow'),
        name: (a.text ?? '').split('\n')[0],
        colour: a.color || (box ? theme.fg : theme.cursorA),
      };
    }
    case 'span':
      return { kind: t('plotter.inspector.kind.span'), name: target.span.label ?? '', colour: spanHex(target.span) };
    case 'multi':
      return {
        kind: t('plotter.inspector.items').replace('{n}', String(target.items.length)),
        name: '',
        colour: sharedValue(itemColours(p, target.items).map((c) => c.toLowerCase())) ?? null,
      };
    case 'figure':
      return { kind: t('plotter.inspector.figure'), name: '', colour: null };
  }
}

const TEST_IDS: InspectorFrameTestIds = { frame: 'plotter-right-inspector', dot: 'plotter-inspector-dot', title: 'plotter-inspector-title' };

export default function Inspector(props: InspectorProps) {
  const { t } = useI18n();
  const target = props.collapsed ? null : resolveTarget(props);
  const h = target && heading(props, target, t);
  return (
    <InspectorFrame
      collapsed={props.collapsed}
      onToggle={props.onToggleCollapse}
      label={t('plotter.studio.rightDrawer')}
      hideLabel={t('plotter.inspector.hide')}
      head={h}
      openIcon={<ChevronLeft size={15} />}
      hideIcon={<ChevronRight size={14} />}
      testIds={TEST_IDS}
      target={target?.kind}
    >
      {target && <InspectorBody {...props} target={target} />}
    </InspectorFrame>
  );
}

/**
 * Opens the colour list of the selection in the Inspector (the floating bar's swatch, U2b), once the Inspector and its
 * body are there: tries every 40 ms for up to 2 s.
 */
/** Enter on a canvas item (U6a): the focus moves to the Inspector's first field once it shows the selection. */
export function focusInspector(tries = 50): void {
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(
      '[data-testid=plotter-right-inspector] [data-testid^=plotter-inspector-section-] :is(input, select, textarea, button:not([data-testid^=plotter-inspector-toggle-]), [role=combobox])'
    );
    if (el) el.focus();
    else if (tries > 1) focusInspector(tries - 1);
  }, 40);
}

export function openInspectorColor(tries = 50): void {
  window.setTimeout(() => {
    const btn = document.querySelector<HTMLButtonElement>(
      '[data-testid=plotter-right-inspector] [data-testid=plotter-inspector-color], [data-testid=plotter-right-inspector] [data-testid=plotter-cursor-color-input]'
    );
    if (btn) {
      btn.focus();
      if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
    } else if (tries > 1) openInspectorColor(tries - 1);
  }, 40);
}
