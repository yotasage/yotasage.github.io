/**
 * The parts of the FFT tool that the first view does not draw (P2, as the plotter's P5), loaded on first use with
 * `next/dynamic`: the Compare dock tab, the Theory tab's view and content (U1c-3b, U7), the Coherent setup panel, the Window
 * figures, the headline strip's Customize… panel and tile menu (U4d-1), the Markers tab's table (U8b), the Export dialog (E1d-1). While a chunk arrives for more than 150 ms (the site's waits rule), a
 * small "Loading…" shows in its place.
 *
 * With "module": "node16", TypeScript takes the site's files for CommonJS and wants a file extension in `import()`
 * (which Turbopack does not resolve), hence the `@ts-expect-error` on each (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
 * Next.js wants each `dynamic` call's options as an object literal, so they are written out every time.
 */

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';
import type CompareDockComponent from './CompareDock';
import type TheoryViewComponent from './TheoryView';
import type CoherentSetupComponent from './CoherentSetup';
import type WindowFiguresComponent from './WindowFigures';
import type StripPopoverComponent from './StripPopover';
import type HeadlineStripComponent from './HeadlineStrip';
import type * as FftPhoneModule from './FftPhone';
import type LostNoticeComponent from './LostNotice';
import type MarkersTableComponent from './MarkersTable';
import type * as NotesModule from './notes/NotesLayer';
import type StartScreenComponent from './start/StartScreen';
import type ReadErrorCardComponent from './start/ReadErrorCard';
import type KeySheetComponent from './KeySheet';
import type FftNoteMoreComponent from './FftNoteMore';
import type CursorReadoutComponent from './CursorReadout';
import type * as FftCommandsModule from './fftCommands';
import type AutoChipsComponent from './AutoChips';
import type ExportDialogComponent from './export/ExportDialog';
import { fftWaits } from '../../lib/fft/waits';
import strip from '../../styles/FftStrip.module.css';

/** Shown in a part's place while its chunk arrives; nothing for the first 150 ms. */
export function FftLazyLoading({ float = false }: { float?: boolean }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 150);
    return () => window.clearTimeout(id);
  }, []);
  if (!shown) return null;
  return (
    <div className={float ? styles.lazyFloat : styles.lazyInline} role="status" data-testid="fft-lazy-loading">
      <span className={styles.lazySpin} aria-hidden="true" />
      {t('fft.lazy.loading')}
    </div>
  );
}

export const CompareDock = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./CompareDock') as Promise<{ default: typeof CompareDockComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

// U7 (D40): the Theory tab's view with its content (TheoryPanel), in one chunk.
export const TheoryView = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./TheoryView') as Promise<{ default: typeof TheoryViewComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

export const CoherentSetup = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./CoherentSetup') as Promise<{ default: typeof CoherentSetupComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

export const WindowFigures = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./WindowFigures') as Promise<{ default: typeof WindowFiguresComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

// U4d-1 (D38): the headline strip's Customize… panel and a tile's menu, loaded the first time either opens.
export const StripPopover = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./StripPopover') as Promise<{ default: typeof StripPopoverComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

/**
 * U4d-1 (D38): the headline strip with what its tiles show (lib/fft/stripView.ts), fetched when the page starts
 * (`preloadHeadlineStrip`) and drawn with the first result, as the plot's scene; until it is there an empty band of
 * the strip's height holds its place, so the plot does not move when it comes.
 */
export const HeadlineStrip = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./HeadlineStrip') as Promise<{ default: typeof HeadlineStripComponent }>,
  { ssr: false, loading: () => <div className={`${strip.strip} ${strip.hold}`} aria-hidden="true" /> },
);
/** U4d-2a: the strip's slot (no box of its own); a collapsed strip's place while the chunk arrives is the thin bar's. */
export function StripSlot({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
  return (
    <div className={strip.slot} data-collapsed={collapsed ? '' : undefined}>
      {children}
    </div>
  );
}
/**
 * U7 (D40; notes-U5c §3's candidate): the phone's top bar, bottom bar and sheet heads, loaded only below 768 px (the
 * first load gained the site's PillTabs for the Analyzer · Theory tabs). Nothing shows while they arrive: the bars'
 * rows keep their height in the shell's grid.
 */
export const PhoneTopBar = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./FftPhone').then((m: typeof FftPhoneModule) => m.PhoneTopBar),
  { ssr: false },
);
export const PhoneNav = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./FftPhone').then((m: typeof FftPhoneModule) => m.PhoneNav),
  { ssr: false },
);
export const SheetHead = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./FftPhone').then((m: typeof FftPhoneModule) => m.SheetHead),
  { ssr: false },
);

/** P1b (U7: out of the first load): the notice when the worker stopped with files only it held. */
export const LostNotice = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./LostNotice') as Promise<{ default: typeof LostNoticeComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

export function preloadHeadlineStrip(): void {
  // @ts-expect-error TS2835, see above.
  void import('./HeadlineStrip');
}

/**
 * X1b-1a: the start screen (ux.md §6) over the stage, on a first visit and from the title bar's Start button; fetched
 * at mount when the page has no session to restore (`preloadStartScreen`), so a first visit shows it at once.
 */
export const StartScreen = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./start/StartScreen') as Promise<{ default: typeof StartScreenComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

export function preloadStartScreen(): void {
  // @ts-expect-error TS2835, see above.
  void import('./start/StartScreen').catch(() => {});
}

/** X1c: the read error card over the stage, fetched when a read first fails (a short fetch, so no loading line). */
export const ReadErrorCard = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./start/ReadErrorCard') as Promise<{ default: typeof ReadErrorCardComponent }>,
  { ssr: false, loading: () => null },
);

/**
 * R1a (B-JS): the cursors' numbers on the status line and in the dock's Cursors tab (./CursorReadout.tsx) with their
 * words, a chunk of its own: fetched at mount (`preloadCursorReadout`) and drawn with the first result; nothing while
 * it loads (no cursor can be placed before a result, and its own "Reading the cursors…" wait is unchanged).
 */
export const CursorReadout = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./CursorReadout') as Promise<{ default: typeof CursorReadoutComponent }>,
  { ssr: false, loading: () => null },
);

export function preloadCursorReadout(): void {
  // @ts-expect-error TS2835, see above.
  void import('./CursorReadout');
}

/** R1a: the status note's opened part (how it is checked, what is not done yet) with its words, at the first press. */
export const NoteMore = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./FftNoteMore') as Promise<{ default: typeof FftNoteMoreComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

/** X2b-2: the shortcut sheet (`?` and the toolbar's button), a chunk of its own. */
export const KeySheet = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./KeySheet') as Promise<{ default: typeof KeySheetComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

/** X2d-1: the automatic choices' chips at the plot's lower right, with autoChoices.ts and their words (nothing while it loads). */
export const AutoChips = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./AutoChips') as Promise<{ default: typeof AutoChipsComponent }>,
  { ssr: false, loading: () => null },
);

/**
 * E1d-1: the Export dialog (./export/ExportDialog.tsx) with the plotter's writers, pdf-lib, fflate, the setup fields
 * and the words, loaded at its first opening (the toolbar's Export, Ctrl+E, the palette); "Loading…" after 150 ms.
 */
export const ExportDialog = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./export/ExportDialog') as Promise<{ default: typeof ExportDialogComponent }>,
  { ssr: false, loading: () => <FftLazyLoading float /> },
);

/** X2b-2: the palette's builder (./fftCommands.ts) once loaded, else null; fetched when the page is idle. */
let commands: typeof FftCommandsModule | null = null;
export const fftCommands = () => commands;
export const preloadFftCommands = (): (() => void) =>
  // @ts-expect-error TS2835, see above.
  whenIdle(() => void (import('./fftCommands') as Promise<typeof FftCommandsModule>).then((m) => (commands = m), () => {}));

/** U8b: the dock's Markers tab's table, loaded the first time the tab is shown (B-JS room for drag zoom). */
export const MarkersTable = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./MarkersTable') as Promise<{ default: typeof MarkersTableComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

/** Fetches the Markers table's chunk when the page is idle (at the latest after 3 s); returns the cancel. */
export function preloadMarkersTable(): () => void {
  // @ts-expect-error TS2835, see above.
  return whenIdle(() => void import('./MarkersTable').catch(() => {}));
}

/** Runs `start` when the page is idle (at the latest after 3 s); returns the cancel. */
export function whenIdle(start: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(start, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(start, 1000);
  return () => window.clearTimeout(id);
}

export type NotesPart = typeof NotesModule;
let notesLoad: Promise<NotesPart> | null = null;

/**
 * U8d-2a (D43): the notes part (./notes/NotesLayer: the notes' grip and the inline editor), given to `got` at once
 * when `now` (a Text or Arrow press, a document with notes; its wait "Loading the notes", lib/fft/waits.ts kind `notes`),
 * else when the page is idle. `?fftSlowParts=<ms>` (at most 10 s, for the harness, as the INL's `?inlSlowParts`) delays
 * it and keeps the idle load off. Returns the cancel of an idle load.
 */
export function notesPart(now: boolean, got: (m: NotesPart) => void): () => void {
  const slow = Math.min(1e4, Number(new URLSearchParams(window.location.search).get('fftSlowParts')) || 0);
  const go = () => {
    // @ts-expect-error TS2835, see above.
    const p = (notesLoad ??= new Promise((r) => window.setTimeout(r, slow)).then(() => import('./notes/NotesLayer') as Promise<NotesPart>));
    const wait = now ? fftWaits.begin({ kind: 'notes' }) : null;
    p.then(got, () => (notesLoad = null)).finally(() => wait?.end());
  };
  if (now) go();
  return now || slow ? () => {} : whenIdle(go);
}
