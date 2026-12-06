import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { resolvePlotTheme } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import { StartScreen, preloadStartScreen } from './lazy';
import shell from '../../styles/PlotterShell.module.css';
import {
  PlotterDockRegion,
  PlotterLeftRegion,
  PlotterOverlays,
  PlotterRightRegion,
  PlotterStageRegion,
  PlotterToolbarRegion,
} from './PlotterRegions';
import type { PlotterController } from './usePlotterController';
import { useShellLayout } from './useShellLayout';
import { IconDockDown } from './PlotterIcons';
import PlotterStatusLine from './PlotterStatusLine';
import { PhoneNav, SheetHead, usePhoneSheets } from './PhoneSheet';
import type { AnalysisTab } from './useAnalysisResults';
import type { SplitterProps } from './useShellLayout';

function Splitter({ label, props }: { label: string; props: SplitterProps }) {
  return <div {...props} className={shell.splitter} aria-label={label} title={label} data-testid={`plotter-splitter-${props['data-pane']}`} />;
}

/**
 * The studio shell (U1b, design.md §3): title bar, toolbar row, Data & Layers | canvas | Inspector with splitters,
 * the dock below (closed, it takes no row: its tabs are on the status line, U3b) and the status line, filling the
 * window (100dvh) above the site footer. Breakpoints: from 1280 px every region sits beside the canvas; 1024–1279 the Inspector overlays the canvas when opened; 768–1023 both side
 * panels do; below 768 the phone layout (U5a, design.md §9): the plot first under a compact top bar, Data & Layers, the
 * Inspector and the dock as bottom sheets (PhoneSheet.tsx) opened from a bottom bar. Fullscreen hides the title bar, the side
 * panels and the dock; Esc returns (PlotCanvasStage's keys). Each region is a component of PlotterRegions.tsx.
 */
export default function PlotterShell({ c, titleBar }: { c: PlotterController; titleBar: ReactNode }) {
  const { ui, t } = c;
  const L = useShellLayout(ui);
  const fullscreen = ui.isFullscreen;
  const phone = L.mode === 'phone';
  ui.phoneRef.current = phone;
  const { locale } = useI18n();
  const { data, sess } = c;
  // The start screen (X1) covers the canvas region; a file being read or refused shows its panel over the plot instead.
  const load = useSyncExternalStore(data.loader.subscribe, data.loader.get, data.loader.get);
  const start = data.start.shown && !load.loading && !load.failure;
  // When the start screen goes away under the focus (an example or a recent file opened), the focus goes to the plot
  // instead of being lost on the page (U6 rules).
  useEffect(() => preloadStartScreen(), []);
  const wasStart = useRef(start);
  useEffect(() => {
    if (wasStart.current && !start && (document.activeElement === document.body || !document.activeElement)) {
      document.querySelector<HTMLElement>('[data-testid=plotter-canvas]')?.focus({ preventScroll: true });
    }
    wasStart.current = start;
  }, [start]);
  const sheets = usePhoneSheets({ phone, leftOpen: !ui.leftCollapsed, rightOpen: !ui.rightCollapsed, dockOpen: L.dockOpen, setOpen: L.setOpen });

  // The closed dock takes no row (U3b): its tabs are on the status line, and one opens the dock on that tab.
  const openDock = (tab?: AnalysisTab) => {
    if (tab) ui.setDockTab(tab);
    L.setDockOpen(true);
  };
  // A decoded frame clicked on the plot (N10): the dock on Packets, the table selects and scrolls to its row.
  const openPacket = (hit: { decoderId: string; t: number; tol: number }) => {
    ui.setPacketFocus({ ...hit });
    openDock('packets');
  };
  // A measurement chip on the plot (U4b): the dock on Measurements, that tile scrolled into view with a short ring
  // (the panel's chunk may still be on its way: looked for every 50 ms for up to 2 s).
  const openMeasure = (meas: string) => {
    openDock('measurements');
    let tries = 0;
    const find = () => {
      const el = document.querySelector<HTMLElement>(`#plotter-dock [data-meas="${meas}"]`);
      if (el) {
        el.scrollIntoView({ block: 'nearest' });
        el.setAttribute('data-flash', '');
        window.setTimeout(() => el.removeAttribute('data-flash'), 1200);
      } else if (++tries < 40) window.setTimeout(find, 50);
    };
    window.setTimeout(find, 0);
  };

  return (
    <div
      ref={L.shellRef}
      className={shell.shell}
      style={L.style}
      data-testid="plotter-shell"
      data-mode={L.mode}
      data-fullscreen={fullscreen ? '' : undefined}
      data-left-open={ui.leftCollapsed ? undefined : ''}
      data-right-open={ui.rightCollapsed ? undefined : ''}
      data-dock-open={L.dockOpen ? '' : undefined}
      data-sheet={sheets.open ?? undefined}
      data-sheet-size={sheets.open ? sheets.size : undefined}
    >
      {!fullscreen && titleBar}
      <div className={shell.toolbarRow} data-testid="plotter-toolbar-row" role="region" aria-label={t('plotter.a11y.toolbar')}>
        <PlotterToolbarRegion c={c} phone={phone} />
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body}>
        <div className={shell.mainRow} data-testid="plotter-stage-row">
          <div id="plotter-left-pane" className={shell.left} role="region" aria-label={t('plotter.sheet.dataTitle')}>
            {phone && <SheetHead id="left" title={t('plotter.sheet.dataTitle')} sheets={sheets} t={t} />}
            <PlotterLeftRegion c={c} phone={phone} />
          </div>
          <Splitter label={t('plotter.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage} data-start={start ? '' : undefined}>
            <PlotterStageRegion c={c} onOpenMeasure={openMeasure} onPacketHit={openPacket} phone={phone} />
            {start && (
              <StartScreen
                t={t}
                locale={locale}
                recent={data.recent}
                examples={c.edits.exampleItems}
                palette={resolvePlotTheme(sess.figure.theme, c.isSiteDark).palette}
                session={sess.datasets.length > 0 ? sess.figure.title.trim() || sess.datasets[0].name : null}
                asked={data.start.asked}
                onContinue={() => {
                  data.start.close();
                  window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid=plotter-canvas]')?.focus(), 0);
                }}
                onFiles={(files) => void data.handleUploadFiles(files)}
                onPaste={(text) => void data.handlePasteData(text)}
                onRecent={(id) => void data.openRecent(id)}
                onExample={data.loadPresetById}
                toast={ui.pushToast}
              />
            )}
          </div>
          <Splitter label={t('plotter.shell.splitRight')} props={L.splitter('right')} />
          <div id="plotter-right-pane" className={shell.right} role="region" aria-label={t('plotter.sheet.inspector')}>
            {phone && <SheetHead id="right" title={t('plotter.sheet.inspector')} sheets={sheets} t={t} />}
            <PlotterRightRegion c={c} />
          </div>
        </div>
        <Splitter label={t('plotter.shell.splitDock')} props={L.splitter('dock')} />
        <div id="plotter-dock" className={shell.dock} data-testid="plotter-dock" role="region" aria-label={t('plotter.sheet.analysis')}>
          {phone && L.dockOpen && <SheetHead id="dock" title={t('plotter.sheet.analysis')} sheets={sheets} t={t} />}
          <PlotterDockRegion c={c} />
          {L.dockOpen && !phone && (
            <button
              type="button"
              className={shell.dockToggle}
              data-testid="plotter-dock-toggle"
              aria-expanded
              aria-controls="plotter-dock"
              aria-label={t('plotter.shell.dockClose')}
              title={t('plotter.shell.dockClose')}
              onClick={() => L.setDockOpen(false)}
            >
              <IconDockDown />
            </button>
          )}
        </div>
      </main>
      <div className={shell.status} data-testid="plotter-status-line" role="region" aria-label={t('plotter.a11y.status')}>
        <PlotterStatusLine c={c} dockOpen={L.dockOpen} onOpenDock={openDock} phone={phone} />
      </div>
      {phone && !fullscreen && <PhoneNav sheets={sheets} t={t} offer={ui.selectedItems.length > 0} />}
      <PlotterOverlays c={c} />
    </div>
  );
}
