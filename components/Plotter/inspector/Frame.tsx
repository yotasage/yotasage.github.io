/**
 * The studio tools' Inspector frame (D63, INL step W4a): the collapsed rail with its vertical label, or the open panel
 * with a head (colour dot, "kind · name", the hide button) above a scrolling body. Words, test ids and the two chevrons
 * come from the tool, so the frame knows nothing of the plotter's words or icons; its classes are all in
 * PlotterInspector.module.css. The plotter's Inspector.tsx renders through it; the INL analyser's Inspector does too.
 */

import type { ReactNode } from 'react';
import s from '../../../styles/PlotterInspector.module.css';

/** Test ids of the frame's parts; each is left out of the DOM when not given. */
export type InspectorFrameTestIds = {
  /** The open panel's `<aside>`. */
  frame?: string;
  /** The head's colour dot. */
  dot?: string;
  /** The head's "kind · name". */
  title?: string;
  /** The head's hide button. */
  hide?: string;
};

/** What the open head shows: "kind · name" (the kind alone when `name` is empty) after a dot of `colour` (none when null). */
export type InspectorHead = { kind: string; name: string; colour: string | null };

export type InspectorFrameProps = {
  collapsed: boolean;
  /** The head's hide button, and the rail's chevron and label: the plotter collapses or opens the panel. */
  onToggle: () => void;
  /** The panel's name ("Inspector"): both asides' aria-label, the rail's chevron title and name, the rail's label. */
  label: string;
  /** The hide button's title and name ("Hide the Inspector"). */
  hideLabel: string;
  /** The open head's kind ("Trace", "2 items", "Figure"), name and dot; may be left out while collapsed. */
  head?: InspectorHead | null;
  /** The rail's chevron (the plotter: a left chevron, 15 px). */
  openIcon: ReactNode;
  /** The head's hide chevron (the plotter: a right chevron, 14 px). */
  hideIcon: ReactNode;
  testIds?: InspectorFrameTestIds;
  /** `data-target` on the open aside (what the Inspector shows). */
  target?: string;
  /** The body, inside the scrolling `.body` (not drawn while collapsed). */
  children?: ReactNode;
};

export function InspectorFrame(p: InspectorFrameProps) {
  if (p.collapsed) {
    return (
      <aside className={s.studioDrawerCollapsed} aria-label={p.label}>
        <button type="button" className={s.iconBtn} title={p.label} aria-label={p.label} onClick={p.onToggle}>
          {p.openIcon}
        </button>
        <button type="button" className={s.verticalRailLabel} onClick={p.onToggle}>
          {p.label}
        </button>
      </aside>
    );
  }
  const h = p.head;
  const ids = p.testIds ?? {};
  return (
    <aside className={s.inspector} aria-label={p.label} data-testid={ids.frame} data-target={p.target}>
      <div className={s.head}>
        {h?.colour && <span className={s.dot} style={{ background: h.colour }} aria-hidden="true" data-testid={ids.dot} />}
        <span className={s.title} data-testid={ids.title} title={h?.name ? `${h.kind} · ${h.name}` : h?.kind}>
          {h?.name ? (
            <>
              <span className={s.titleKind}>{h.kind} · </span>
              {h.name}
            </>
          ) : (
            h?.kind
          )}
        </span>
        <button type="button" className={s.iconBtn} title={p.hideLabel} aria-label={p.hideLabel} data-testid={ids.hide} onClick={p.onToggle}>
          {p.hideIcon}
        </button>
      </div>
      <div className={s.body}>{p.children}</div>
    </aside>
  );
}
