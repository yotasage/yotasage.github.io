/**
 * The Inspector's body (U2a, design.md §6), loaded on first use (lazy.tsx): the target's sections in their fixed order
 * (Appearance, Data / Transform, Axes, Mode, Advanced), each collapsible with its state kept in the browser
 * (`ys.plotter.inspector.v1`), and in Quick mode (D34) only Appearance and Axes. No selection shows the Figure: the
 * figure's fields (FigureParts.tsx) in the same sections.
 */

import { useCallback, useState, type ReactNode } from 'react';
import {
  INSPECTOR_STATE_KEY,
  parseInspectorState,
  serializeInspectorState,
  shownSections,
  type InspectorSectionId,
} from '../../../lib/plotter/inspectorState';
import { useI18n } from '../../../lib/ui/i18n';
import { useExperienceMode } from '../../../lib/ui/mode';
import ins from '../../../styles/PlotterInspector.module.css';
import { Hint, Section } from './Field';
import FigureParts from './FigureParts';
import { annotationParts, cursorParts, markerParts } from './ItemParts';
import { multiParts, spanParts } from './SpanParts';
import { traceParts } from './TraceParts';
import type { InspectorProps, InspectorTarget } from './types';

export type Parts = Partial<Record<InspectorSectionId, ReactNode>>;

function readCollapsed(): InspectorSectionId[] {
  try {
    return parseInspectorState(window.localStorage.getItem(INSPECTOR_STATE_KEY));
  } catch {
    return [];
  }
}

export default function InspectorBody(props: InspectorProps & { target: InspectorTarget }) {
  const { target } = props;
  const { t } = useI18n();
  const { mode } = useExperienceMode();
  const quick = mode === 'quick';
  const [collapsed, setCollapsed] = useState<InspectorSectionId[]>(readCollapsed);
  const toggle = useCallback((id: InspectorSectionId) => {
    setCollapsed((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(INSPECTOR_STATE_KEY, serializeInspectorState(next));
      } catch {
        // Storage full or blocked: the state lasts for this visit.
      }
      return next;
    });
  }, []);

  const render = (parts: Parts) => {
    const present = (Object.keys(parts) as InspectorSectionId[]).filter((id) => parts[id] != null && parts[id] !== false);
    const ids = shownSections(present, quick);
    return (
      <>
        {ids.map((id) => (
          <Section key={id} id={id} open={!collapsed.includes(id)} onToggle={() => toggle(id)}>
            {parts[id]}
          </Section>
        ))}
        {quick && present.length > ids.length && (
          <div className={ins.sectionBody}>
            <Hint>{t('plotter.inspector.quickHint')}</Hint>
          </div>
        )}
      </>
    );
  };

  switch (target.kind) {
    case 'trace':
      return render(traceParts(props, target.trace, t));
    case 'cursor':
      return render(cursorParts(props, target.cursor, t));
    case 'marker':
      return render(markerParts(props, target.marker, t));
    case 'annotation':
      return render(annotationParts(props, target.annotation, t));
    case 'span':
      return render(spanParts(props, target.span, t));
    case 'multi':
      return render(multiParts(props, target.items, t));
    case 'figure':
      return <FigureParts p={props} render={render} />;
  }
}
