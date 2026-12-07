/**
 * The parts of the plotter that the first paint does not need (P5, D12), loaded on first use with `next/dynamic`:
 * the guide (KaTeX), the examples gallery, the analysis panel under the plot (its chunk follows the first frame), the Export, Shortcuts, CSV mapping and data table dialogs, the command
 * palette and the Style panel, the left panel's Data tab, the Inspector's body (U2a: the sections of a trace, a
 * cursor, marker, annotation or span, several items or the Figure), and the canvas's selection bar,
 * axis popover, context menu and measurement chips and the load panel (these show nothing while their small chunk arrives; the load
 * panel's is asked for when the first file starts to be read). While a chunk arrives, a small "Loading…" shows in its place (inline for views and
 * panels, centred over the page for dialogs). Dialogs are mounted from their first opening on (`useOpenedOnce`) and
 * then stay mounted, so they keep their state between openings as before.
 *
 * With "module": "node16", TypeScript takes the site's files for CommonJS and wants a file extension in `import()`
 * (which Turbopack does not resolve), hence the `@ts-expect-error` on each (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
 * Next.js wants each `dynamic` call's options as an object literal, so they are written out every time.
 */

import dynamic from 'next/dynamic';
import { useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import load from '../../styles/PlotterLoad.module.css';
import type ExamplesGalleryComponent from '../UI/ExamplesGallery';
import type StartScreenComponent from './StartScreen';
import type ItemTextEditorComponent from './ItemTextEditor';
import type AnalysisPanelComponent from './AnalysisPanel';
import type AxisPopoverComponent from './AxisPopover';
import type CanvasContextMenuComponent from './CanvasContextMenu';
import type DataSidebarPanelComponent from './DataSidebarPanel';
import type FloatingSelectionBarComponent from './FloatingSelectionBar';
import type PhoneTopBarComponent from './PhoneTopBar';
import type MeasureChipsComponent from './MeasureChips';
import type ClockChipComponent from './ClockChip';
import type LayoutChipComponent from './LayoutChip';
import type EyeUiStageComponent from './EyeUiStage';
import type EyeLanesStageComponent from './EyeLanesStage';
import type EyeLanesDockComponent from './EyeLanesDock';
import type HistStatsTableComponent from './HistStatsTable';
import type SpecStageComponent from './SpecStage';
import type SpecDockComponent from './SpecDock';
import type SpecControlsComponent from './SpecControls';
import type { FileLoader } from './fileLoad';
import type InspectorBodyComponent from './inspector/InspectorBody';
import type LoadPanelComponent from './LoadPanel';
import type DatasetInfoModalComponent from './DatasetInfoModal';
import type SendFftDialogComponent from './SendFftDialog';
import type AlignDialogComponent from './AlignDialog';
import type AlignNoteComponent from './AlignNote';
import type CsvImportModalComponent from './CsvImportModal';
import type DataTableDrawerComponent from './DataTableDrawer';
import type ExportModalComponent from './ExportModal';
import type PlotterGuideComponent from './PlotterGuide';
import type ShortcutsModalComponent from './ShortcutsModal';

function Loading({ float }: { float: boolean }) {
  const { t } = useI18n();
  return (
    <div className={float ? load.lazyFloat : load.lazyInline} role="status" data-testid="plotter-lazy-loading">
      <span className={load.lazySpin} aria-hidden="true" />
      {t('plotter.lazy.loading')}
    </div>
  );
}

export const PlotterGuide = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./PlotterGuide') as Promise<{ default: typeof PlotterGuideComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
);

export const ExamplesGallery = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('../UI/ExamplesGallery') as Promise<{ default: typeof ExamplesGalleryComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
) as typeof ExamplesGalleryComponent;

/** Fetches the start screen's chunk while the data core starts and the autosave is read (X1, B-START). */
export function preloadStartScreen(): void {
  // @ts-expect-error TS2835, see above.
  void import('./StartScreen').catch(() => undefined);
}

/** The inline editor's chunk (X3b), fetched at the first press or focus on the plot so a double click finds it. */
let itemEditorAsked = false;
export function preloadItemTextEditor(): void {
  if (itemEditorAsked) return;
  itemEditorAsked = true;
  // @ts-expect-error TS2835, see above.
  void import('./ItemTextEditor').catch(() => { itemEditorAsked = false; });
}

export const ItemTextEditor = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./ItemTextEditor') as Promise<{ default: typeof ItemTextEditorComponent }>,
  { ssr: false },
) as typeof ItemTextEditorComponent;

export const StartScreen = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./StartScreen') as Promise<{ default: typeof StartScreenComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
) as typeof StartScreenComponent;

export const AnalysisPanel = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./AnalysisPanel') as Promise<{ default: typeof AnalysisPanelComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
);

export const DataSidebarPanel = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./DataSidebarPanel') as Promise<{ default: typeof DataSidebarPanelComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
);

export const InspectorBody = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./inspector/InspectorBody') as Promise<{ default: typeof InspectorBodyComponent }>,
  { ssr: false, loading: () => <Loading float={false} /> },
);

/** The phone's top bar (U5a): only below 768 px. */
export const PhoneTopBar = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./PhoneTopBar') as Promise<{ default: typeof PhoneTopBarComponent }>,
  { ssr: false, loading: () => null },
);

export const FloatingSelectionBar = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./FloatingSelectionBar') as Promise<{ default: typeof FloatingSelectionBarComponent }>,
  { ssr: false, loading: () => null },
);

/** The measurement chips on the plot (U4b): their chunk shares the data core's job hook with the analysis panel. */
export const MeasureChips = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./MeasureChips') as Promise<{ default: typeof MeasureChipsComponent }>,
  { ssr: false, loading: () => null },
);

/** O4a: the clock-time chip, its menu and note; mounted only while a dataset has a clock time. */
export const ClockChip = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./ClockChip') as Promise<{ default: typeof ClockChipComponent }>,
  { ssr: false, loading: () => null },
);

/** O4b: the lane layout chip and its menu; mounted only while a time plot has digital channels or lanes. */
export const LayoutChip = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./LayoutChip') as Promise<{ default: typeof LayoutChipComponent }>,
  { ssr: false, loading: () => null },
);

/** O2c: the eye's measured unit interval on the plot (Eye mode only): its chunk carries the eye's words. */
export const EyeUiStage = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./EyeUiStage') as Promise<{ default: typeof EyeUiStageComponent }>,
  { ssr: false, loading: () => null },
);

/** N5: the eye's lanes after the first on the plot (their measured UI, busy notes and chips). */
export const EyeLanesStage = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./EyeLanesStage') as Promise<{ default: typeof EyeLanesStageComponent }>,
  { ssr: false, loading: () => null },
);

/** N5: the dock's boxes of the eye's lanes after the first. */
export const EyeLanesDock = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./EyeLanesDock') as Promise<{ default: typeof EyeLanesDockComponent }>,
  { ssr: false, loading: () => null },
);

/** N5: the dock's per-trace statistics in Histogram mode. */
export const HistStatsTable = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./HistStatsTable') as Promise<{ default: typeof HistStatsTableComponent }>,
  { ssr: false, loading: () => null },
);

/** N7b: Spectrogram mode on the plot and the harmonic marks on the FFT inset; its chunk carries their words. */
export const SpecStage = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./SpecStage') as Promise<{ default: typeof SpecStageComponent }>,
  { ssr: false, loading: () => null },
);

/** N7b: the dock's spectrogram settings and harmonic table (Spectrogram mode, or the FFT inset on). */
export const SpecDock = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./SpecDock') as Promise<{ default: typeof SpecDockComponent }>,
  { ssr: false, loading: () => null },
);

/** N7b: the spectrogram's settings in the Inspector's Figure › Mode. */
export const SpecControls = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./SpecControls') as Promise<{ default: typeof SpecControlsComponent }>,
  { ssr: false, loading: () => null },
);

export const AxisPopover = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./AxisPopover') as Promise<{ default: typeof AxisPopoverComponent }>,
  { ssr: false, loading: () => null },
);

export const CanvasContextMenu = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./CanvasContextMenu') as Promise<{ default: typeof CanvasContextMenuComponent }>,
  { ssr: false, loading: () => null },
);

const LoadPanelChunk = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./LoadPanel') as Promise<{ default: typeof LoadPanelComponent }>,
  { ssr: false, loading: () => null },
);

/** The load panel over the plot (LoadPanel.tsx), mounted from the first time it has something to show. */
export function LoadPanel({ loader, colors }: { loader: FileLoader; colors: string[] }) {
  const s = useSyncExternalStore(loader.subscribe, loader.get, loader.get);
  const used = useOpenedOnce(!!(s.loading || s.failure || s.note));
  return used ? <LoadPanelChunk loader={loader} colors={colors} /> : null;
}

export const ExportModal = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./ExportModal') as Promise<{ default: typeof ExportModalComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

export const ShortcutsModal = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./ShortcutsModal') as Promise<{ default: typeof ShortcutsModalComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

export const DataTableDrawer = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./DataTableDrawer') as Promise<{ default: typeof DataTableDrawerComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

export const CsvImportModal = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./CsvImportModal') as Promise<{ default: typeof CsvImportModalComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

export const DatasetInfoModal = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./DatasetInfoModal') as Promise<{ default: typeof DatasetInfoModalComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

export const SendFftDialog = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./SendFftDialog') as Promise<{ default: typeof SendFftDialogComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

/** N4b: Align to… (ux.md §8), mounted from its first opening on. */
export const AlignDialog = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./AlignDialog') as Promise<{ default: typeof AlignDialogComponent }>,
  { ssr: false, loading: () => <Loading float /> },
);

/** N4b: the note over the plot while an own-X formula result (xcorr, H(f)) is shown, with the way back. */
export const AlignNote = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./AlignNote') as Promise<{ default: typeof AlignNoteComponent }>,
  { ssr: false },
);

/** True from the first render with `open` on: a dialog is mounted (and its chunk loaded) only once it is opened. */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}
