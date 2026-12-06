import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import shell from '../../styles/PlotterShell.module.css';
import {
  PlotterDockRegion,
  PlotterLeftRegion,
  PlotterOverlays,
  PlotterRightRegion,
  PlotterStageRegion,
  PlotterStatusRegion,
  PlotterToolbarRegion,
} from './PlotterRegions';
import type { PlotterController } from './usePlotterController';
import { useShellLayout } from './useShellLayout';
import type { SplitterProps } from './useShellLayout';

function Splitter({ label, props }: { label: string; props: SplitterProps }) {
  return <div {...props} className={shell.splitter} aria-label={label} title={label} data-testid={`plotter-splitter-${props['data-pane']}`} />;
}

/**
 * The studio shell (U1b, design.md §3): title bar, toolbar row, Data & Layers | canvas | Inspector with splitters,
 * the dock below and the status line, filling the window (100dvh) above the site footer. Breakpoints: from 1280 px
 * every region sits beside the canvas; 1024–1279 the Inspector overlays the canvas when opened; 768–1023 both side
 * panels do; below 768 the regions stack as before (the phone layout is U5). Fullscreen hides the title bar, the side
 * panels and the dock; Esc returns (PlotCanvasStage's keys). Each region is a component of PlotterRegions.tsx.
 */
export default function PlotterShell({ c, titleBar }: { c: PlotterController; titleBar: ReactNode }) {
  const { ui, t } = c;
  const L = useShellLayout(ui);
  const fullscreen = ui.isFullscreen;

  // A tab of the closed dock opens it (the tab strip is the closed dock's face).
  const onDockClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!L.dockOpen && (e.target as Element).closest?.('[role=tab]')) L.setDockOpen(true);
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
            <PlotterStageRegion c={c} />
          </div>
          <Splitter label={t('plotter.shell.splitRight')} props={L.splitter('right')} />
          <div id="plotter-right-pane" className={shell.right}>
            <PlotterRightRegion c={c} />
          </div>
        </div>
        <Splitter label={t('plotter.shell.splitDock')} props={L.splitter('dock')} />
        <div id="plotter-dock" className={shell.dock} data-testid="plotter-dock" onClickCapture={onDockClick}>
          <PlotterDockRegion c={c} />
          <button
            type="button"
            className={shell.dockToggle}
            data-testid="plotter-dock-toggle"
            aria-expanded={L.dockOpen}
            aria-controls="plotter-dock"
            aria-label={L.dockOpen ? t('plotter.shell.dockClose') : t('plotter.shell.dockOpen')}
            title={L.dockOpen ? t('plotter.shell.dockClose') : t('plotter.shell.dockOpen')}
            onClick={() => L.setDockOpen(!L.dockOpen)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={L.dockOpen ? 'm4 6 4 4 4-4' : 'm4 10 4-4 4 4'} />
            </svg>
          </button>
        </div>
      </main>
      <div className={shell.status} data-testid="plotter-status-line">
        <PlotterStatusRegion c={c} />
      </div>
      <PlotterOverlays c={c} />
    </div>
  );
}
