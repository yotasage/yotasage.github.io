import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { ExamplesGallery, PlotterGuide } from './lazy';
import { PlotterDockRegion, PlotterLeftRegion, PlotterOverlays, PlotterRightRegion, PlotterStageRegion } from './PlotterRegions';
import { usePlotterController } from './usePlotterController';
import { resolveStudioGridClass } from './usePlotterStudioHelpers';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterToolProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  wideView: boolean;
}

/**
 * The plotter's layout (U1a): the controller holds the state and handlers (usePlotterController), the regions wire
 * the panels to it (PlotterRegions.tsx), and this component only places them. The studio shell (U1b) replaces the grid.
 */
export default function PlotterTool({ workspace, onWorkspaceChange, wideView }: PlotterToolProps) {
  const c = usePlotterController(onWorkspaceChange);
  const { t, ui } = c;
  const mainClass = wideView ? styles.pageMainWide : styles.pageMain;

  if (workspace === 'examples') {
    return (
      <main id="main-content" className={mainClass}>
        <ExamplesGallery title={t('plotter.examples.title')} subtitle={t('plotter.examples.subtitle')} items={c.edits.exampleItems} defaultActionLabel={t('plotter.ws.workbench')} onSelect={c.data.loadPresetById} />
      </main>
    );
  }

  if (workspace === 'guide') {
    return (
      <main id="main-content" className={mainClass}>
        <PlotterGuide />
      </main>
    );
  }

  return (
    <main id="main-content" className={mainClass}>
      <div className={styles.workbench}>
        <div className={resolveStudioGridClass(studio, ui.leftCollapsed, ui.rightCollapsed)} data-testid="plotter-stage-row">
          <PlotterLeftRegion c={c} />
          <div className={studio.studioCenter} style={{ position: 'relative' }}>
            <PlotterStageRegion c={c} />
            <PlotterDockRegion c={c} />
          </div>
          <PlotterRightRegion c={c} />
        </div>
      </div>
      <PlotterOverlays c={c} />
    </main>
  );
}
