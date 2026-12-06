/**
 * The plotter's one Inspector in the right region (U2a, design.md §6): a header naming the selection with its colour
 * dot ("Trace · V(out)", "2 items", "Figure"), then the selection's sections (inspector/InspectorBody.tsx, loaded on
 * first use). Replaces the left panel's Inspector tab and the right panel's Properties and Figure tabs (F22).
 */

import { IconChevronLeft as ChevronLeft, IconChevronRight as ChevronRight } from './PlotterIcons';
import { InspectorBody } from './lazy';
import { itemColours, resolveTarget, spanHex, type InspectorProps, type InspectorTarget } from './inspector/types';
import { sharedValue } from '../../lib/plotter/inspectorState';
import { resolvePlotTheme } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import ins from '../../styles/PlotterInspector.module.css';

type T = (key: string) => string;

/** The header's kind, name and colour dot for a target. */
function heading(p: InspectorProps, target: InspectorTarget, t: T): { kind: string; name: string; colour: string | null } {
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

export default function Inspector(props: InspectorProps) {
  const { t } = useI18n();
  if (props.collapsed) {
    return (
      <aside className={studio.studioDrawerCollapsed} aria-label={t('plotter.studio.rightDrawer')}>
        <button type="button" className={styles.iconBtn} title={t('plotter.studio.rightDrawer')} aria-label={t('plotter.studio.rightDrawer')} onClick={props.onToggleCollapse}>
          <ChevronLeft size={15} />
        </button>
        <button type="button" className={styles.verticalRailLabel} onClick={props.onToggleCollapse}>
          {t('plotter.studio.rightDrawer')}
        </button>
      </aside>
    );
  }
  const target = resolveTarget(props);
  const h = heading(props, target, t);
  return (
    <aside className={ins.inspector} aria-label={t('plotter.studio.rightDrawer')} data-testid="plotter-right-inspector" data-target={target.kind}>
      <div className={ins.head}>
        {h.colour && <span className={ins.dot} style={{ background: h.colour }} aria-hidden="true" data-testid="plotter-inspector-dot" />}
        <span className={ins.title} data-testid="plotter-inspector-title" title={h.name ? `${h.kind} · ${h.name}` : h.kind}>
          {h.name ? (
            <>
              <span className={ins.titleKind}>{h.kind} · </span>
              {h.name}
            </>
          ) : (
            h.kind
          )}
        </span>
        <button type="button" className={styles.iconBtn} title={t('plotter.inspector.hide')} aria-label={t('plotter.inspector.hide')} onClick={props.onToggleCollapse}>
          <ChevronRight size={14} />
        </button>
      </div>
      <div className={ins.body}>
        <InspectorBody {...props} target={target} />
      </div>
    </aside>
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
