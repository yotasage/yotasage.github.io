import type { ReactNode } from 'react';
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
import type { AnalysisTab } from './useAnalysisResults';
import type { SplitterProps } from './useShellLayout';

function Splitter({ label, props }: { label: string; props: SplitterProps }) {
  return <div {...props} className={shell.splitter} aria-label={label} title={label} data-testid={`plotter-splitter-${props['data-pane']}`} />;
}

/**
 * The studio shell (U1b, design.md §3): title bar, toolbar row, Data & Layers | canvas | Inspector with splitters,
 * the dock below (closed, it takes no row: its tabs are on the status line, U3b) and the status line, filling the
 * window (100dvh) above the site footer. Breakpoints: from 1280 px every region sits beside the canvas; 1024–1279 the Inspector overlays the canvas when opened; 768–1023 both side
 * panels do; below 768 the regions stack as before (the phone layout is U5). Fullscreen hides the title bar, the side
 * panels and the dock; Esc returns (PlotCanvasStage's keys). Each region is a component of PlotterRegions.tsx.
 */
export default function PlotterShell({ c, titleBar }: { c: PlotterController; titleBar: ReactNode }) {
  const { ui, t } = c;
  const L = useShellLayout(ui);
  const fullscreen = ui.isFullscreen;

  // The closed dock takes no row (U3b): its tabs are on the status line, and one opens the dock on that tab.
  const openDock = (tab?: AnalysisTab) => {
    if (tab) ui.setDockTab(tab);
    L.setDockOpen(true);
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
    >
      {!fullscreen && titleBar}
      <div className={shell.toolbarRow} data-testid="plotter-toolbar-row">
        <PlotterToolbarRegion c={c} />
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body}>
        <div className={shell.mainRow} data-testid="plotter-stage-row">
          <div id="plotter-left-pane" className={shell.left}>
            <PlotterLeftRegion c={c} />
          </div>
          <Splitter label={t('plotter.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage}>
            <PlotterStageRegion c={c} onOpenMeasure={openMeasure} />
          </div>
          <Splitter label={t('plotter.shell.splitRight')} props={L.splitter('right')} />
          <div id="plotter-right-pane" className={shell.right}>
            <PlotterRightRegion c={c} />
          </div>
        </div>
        <Splitter label={t('plotter.shell.splitDock')} props={L.splitter('dock')} />
        <div id="plotter-dock" className={shell.dock} data-testid="plotter-dock">
          <PlotterDockRegion c={c} />
          {L.dockOpen && (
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
      <div className={shell.status} data-testid="plotter-status-line">
        <PlotterStatusLine c={c} dockOpen={L.dockOpen} onOpenDock={openDock} />
      </div>
      <PlotterOverlays c={c} />
    </div>
  );
}
