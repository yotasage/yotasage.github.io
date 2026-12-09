/**
 * L9a: the export entry on each chart tab: the chart shown, as PNG, SVG or PDF in the publication look (the work is
 * exportRun.ts `saveFigure`, loaded on first use; the PDF's wait shows in the page's wait list). P6c-2: the items are
 * the part `exportMenu`'s `FigureItems` (ExportItems.tsx, loaded on the first opening, as Export ▾'s), with "Figure for
 * publication…" (`<testId>-pub`); the outcome stays here, on the button.
 *
 * P6c-2 (D54): the opening of the part `figExport` (lazyPart.tsx), the dialog "Figure for publication…"
 * (FigureExport.tsx with lib/inl/export/pubFigure.ts, the plotter's ExportSetupFields and the words of
 * lib/ui/i18n/inlFig.ts), is all the first load holds of it, here: `openFigExport(slot)` (the items above, Export ▾'s
 * figures) and `FigExportHost` (InlTool.tsx), which asks for the part while the dialog is open (the wait on the status
 * line, as the key map's) and shows it once there. The dialog's focus goes back where it was on opening (useDialogFocus).
 */
import { useReducer, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu from '../Plotter/ToolbarMenu';
import { IconDownload } from './InlIcons';
import { MenuPart } from './ExportMenu';
import { part, usePart } from './lazyPart';
import type { FigureSlot } from './figureRegistry';
import type { FigState } from './ExportItems';
import type * as FigureExportModule from './FigureExport';
import rs from '../../styles/InlResults.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
export const FIG_EXPORT = part('figExport', () => import('./FigureExport') as Promise<typeof FigureExportModule>);

let open: FigureSlot | null = null;
let poke: (() => void) | null = null;

/** Opens the dialog for the figure in `slot`. */
export function openFigExport(slot: FigureSlot | null): void {
  open = slot;
  poke?.();
}

/** The dialog while open (one host, in InlTool.tsx). */
export function FigExportHost() {
  poke = useReducer((n: number) => n + 1, 0)[1];
  const { mod } = usePart(FIG_EXPORT, open !== null);
  return open && mod ? <mod.default slot={open} onClose={() => openFigExport(null)} /> : null;
}

/** `testId` names the button (`inl-chart-export` by default; the ADC box's is `inl-adc-export`), its items `<testId>-png` …. */
export default function FigureButton({ slot, testId = 'inl-chart-export' }: { slot: FigureSlot; testId?: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<FigState | null>(null);
  return (
    <span className={rs.chartField} data-testid={`${testId}-wrap`} data-state={state?.kind ?? ''} title={state?.text ?? t('inl.exp.figureTitle')}>
      <ToolbarMenu label={t('inl.exp.figure')} icon={<IconDownload />} testId={testId}>
        <MenuPart render={(m, late) => <m.FigureItems slot={slot} testId={testId} setState={setState} late={late} />} />
      </ToolbarMenu>
    </span>
  );
}
