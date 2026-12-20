/**
 * E5a (D80, D81, D94): the Export tab's frame, in the main chunk, built as TheoryTab.tsx: rendered only while the tab
 * shows, a view over the analyser's place (`inl-export-view`, `id=inl-ws-panel-export`, `role=tabpanel` labelled by
 * the Export tab) holding the page's `main` while it shows, its title for screen readers (focused when the tab opens
 * by Ctrl+E, `#export` or a session), and the tab's content, the part `exportTab` (export/ExportView.tsx: toolbar,
 * Figures, preview), fetched at idle after the first result, `PartLoading` until it is there.
 *
 * `useExportHold` is the tab's doc (lib/inl/exportTab/doc.ts) and its undo history, held by InlTool so they live across
 * tab switches; the part makes the first doc. Only types are imported here (B-JS).
 * E5b (D82): a session's `export` waits in the hold (`pending`) until the tab reads it; `sessionExport()` is the
 * session's `export` field (the doc as it is, or the one still waiting) for Save session and the recent logs' entry.
 */
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { FigLink } from '../../lib/inl/export/figLink';
import type { ExportDoc } from '../../lib/inl/exportTab/doc';
import type { History } from '../../lib/inl/exportTab/history';
import { useI18n } from '../../lib/ui/i18n';
import s from '../../styles/InlShell.module.css';
import type { AdcShown } from './adcView';
import type ExportViewComponent from './export/ExportView';
import { part, PartLoading, usePart } from './lazyPart';
import type { ResultSource } from './resultSources';
import { takeShownAsk } from './FigureButton';
import { getViews } from './plotViews';
import type { TheoryTabState } from './useTheoryTab';
import type { InlSession } from './useInlSession';

export interface ExportState {
  doc: ExportDoc;
  history: History<ExportDoc>;
}

/** A session's `export` field, not read yet (the tab reads it with forms.ts `readExport` when it shows). K19b (BL494):
 *  or a link's figures (`&inlx=`, lib/inl/export/figLink.ts), put on the sources once they are open, or why the link's
 *  figures were refused. */
export interface PendingExport {
  raw: Readonly<Record<string, unknown>>;
  link?: FigLink;
  bad?: string;
}

export interface ExportHold {
  st: ExportState | null;
  set: Dispatch<SetStateAction<ExportState | null>>;
  pending: PendingExport | null;
  setPending: Dispatch<SetStateAction<PendingExport | null>>;
}

let latest: Pick<ExportHold, 'st' | 'pending'> = { st: null, pending: null };

/** The session's `export` (E5b, D82): the doc as it is (forms.ts' version 1: the doc's own fields), a waiting
 *  session's own, or undefined. */
export const sessionExport = (): Readonly<Record<string, unknown>> | undefined =>
  latest.pending && !latest.pending.link && latest.pending.bad === undefined ? latest.pending.raw : latest.st ? { v: 1, ...latest.st.doc } : undefined;

/** The tab's doc and history, kept by InlTool (null until the tab first opens); the latest of both for `sessionExport`. */
export function useExportHold(): ExportHold {
  const [st, set] = useState<ExportState | null>(null);
  const [pending, setPending] = useState<PendingExport | null>(null);
  latest = { st, pending };
  // K19b (BL494): a link's figures (`&inlx=`), read once when the page opens (the reader loaded only then).
  useEffect(() => {
    // Read now: the page replaces its hash once the tabs settle (useTheoryTab.ts).
    const text = /(?:^#|&)inlx=([^&]*)/.exec(location.hash)?.[1];
    if (text === undefined) return;
    // @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
    void (import('../../lib/inl/export/figLink') as Promise<typeof import('../../lib/inl/export/figLink')>).then(async (m) => {
      const r = await m.readFigLink(text);
      setPending(r.ok ? { raw: r.value.raw, link: r.value } : { raw: {}, bad: (r as { why: string }).why });
    }).catch(() => undefined);
  }, []);
  return { st, set, pending, setPending };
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
export const ANALYSER_LINK = { takeShownAsk, getViews };
export type AnalyserLink = typeof ANALYSER_LINK;

export interface ExportTabProps {
  hold: ExportHold;
  x: InlSession;
  sources: readonly ResultSource[];
  adcAll: readonly AdcShown[];
  shown: AnalyserShown;
  /** The page's references (the palettes' and the colour check's sources are cited on the Look tab). */
  references: readonly BibEntry[];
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
  // K19b (BL494): a link's figures open the tab once their files are open (as a session saved on it does).
  const linkWaits = !!p.hold.pending?.link;
  const ready = p.x.phase === 'ready';
  const { showExport } = tab;
  useEffect(() => {
    if (linkWaits && ready && !on) showExport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkWaits, ready]);
  if (!on) return null;
  return (
    <main className={s.xtView} aria-labelledby="inl-export-title" data-testid="inl-export-view">
      {/* K8 (BL410): the tab panel inside the main landmark, so its name is not content outside a landmark. */}
      <div className={s.xtMain} id="inl-ws-panel-export" role="tabpanel" aria-labelledby="inl-ws-tab-export">
        <h2 id="inl-export-title" ref={titleRef} tabIndex={-1} className={s.srOnly}>
          {t('inl.ws.export')}
        </h2>
        {ev.mod ? <ev.mod.default {...p} link={ANALYSER_LINK} /> : <PartLoading name="exportTab" failed={ev.failed} />}
      </div>
    </main>
  );
}
