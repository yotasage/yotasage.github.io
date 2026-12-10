/**
 * E5a (D80, D81, D94): the Export tab's frame, in the main chunk, built as TheoryTab.tsx: rendered only while the tab
 * shows, a view over the analyser's place (`inl-export-view`, `id=inl-ws-panel-export`, `role=tabpanel` labelled by
 * the Export tab) holding the page's `main` while it shows, its title for screen readers (focused when the tab opens
 * by Ctrl+E, `#export` or a session), and the tab's content, the part `exportTab` (export/ExportView.tsx: toolbar,
 * Figures, preview), fetched at idle after the first result, `PartLoading` until it is there.
 *
 * `useExportHold` is the tab's doc (lib/inl/exportTab/doc.ts) and its undo history, held by InlTool so they live across
 * tab switches; the part makes the first doc. Only types are imported here (B-JS).
 */
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ExportDoc } from '../../lib/inl/exportTab/doc';
import type { History } from '../../lib/inl/exportTab/history';
import { useI18n } from '../../lib/ui/i18n';
import s from '../../styles/InlShell.module.css';
import type { AdcShown } from './adcView';
import type ExportViewComponent from './export/ExportView';
import { part, PartLoading, usePart } from './lazyPart';
import type { ResultSource } from './resultSources';
import { takeShownAsk } from './FigureButton';
import { exportRun } from './FileSession';
import { getViews } from './plotViews';
import type { TheoryTabState } from './useTheoryTab';
import type { InlSession } from './useInlSession';

export interface ExportState {
  doc: ExportDoc;
  history: History<ExportDoc>;
}

export interface ExportHold {
  st: ExportState | null;
  set: Dispatch<SetStateAction<ExportState | null>>;
}

/** The tab's doc and history, kept by InlTool (null until the tab first opens). */
export function useExportHold(): ExportHold {
  const [st, set] = useState<ExportState | null>(null);
  return { st, set };
}

/** What the Analyser shows, for "Add the chart shown in the Analyser". */
export interface AnalyserShown {
  source: string | null;
  sweep: boolean;
  adc: boolean;
  /** E6: the code picked (a one-code chart's code). */
  pick: number | null;
}

/** E6: what the part reads of the Analyser, handed in so it imports no first-load module of its own (B-JS: a
 *  module shared by the first load and the part splits the first load's chunks). */
export const ANALYSER_LINK = { takeShownAsk, getViews, exportRun };
export type AnalyserLink = typeof ANALYSER_LINK;

export interface ExportTabProps {
  hold: ExportHold;
  x: InlSession;
  sources: readonly ResultSource[];
  adcAll: readonly AdcShown[];
  shown: AnalyserShown;
}

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const EXPORT_TAB = part('exportTab', () => import('./export/ExportView') as Promise<{ default: typeof ExportViewComponent }>);

export default function ExportTab({ tab, ...p }: ExportTabProps & { tab: TheoryTabState }) {
  const { t } = useI18n();
  const on = tab.ws === 'export';
  const ev = usePart(EXPORT_TAB, on);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const { seq, focus } = tab.ex;
  useEffect(() => {
    if (on && focus) titleRef.current?.focus({ preventScroll: true });
  }, [on, seq, focus]);
  if (!on) return null;
  return (
    <div className={s.xtView} id="inl-ws-panel-export" role="tabpanel" aria-labelledby="inl-ws-tab-export" data-testid="inl-export-view">
      <main className={s.xtMain} aria-labelledby="inl-export-title">
        <h2 id="inl-export-title" ref={titleRef} tabIndex={-1} className={s.srOnly}>
          {t('inl.ws.export')}
        </h2>
        {ev.mod ? <ev.mod.default {...p} link={ANALYSER_LINK} /> : <PartLoading name="exportTab" failed={ev.failed} />}
      </main>
    </div>
  );
}
