import styles from '../../styles/Plotter.module.css';
import { ExamplesGallery, PlotterGuide } from './lazy';
import PlotterShell from './PlotterShell';
import PlotterTitleBar from './PlotterTitleBar';
import type { PlotterWorkspaceId } from './PlotterTitleBar';
import { usePlotterController } from './usePlotterController';

export type { PlotterWorkspaceId } from './PlotterTitleBar';

interface PlotterToolProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
}

/**
 * The plotter's page body: the controller holds the state and handlers (usePlotterController, U1a), the studio shell
 * places the regions (PlotterShell, U1b), and the Examples and Guide workspaces sit under the same title bar.
 */
export default function PlotterTool({ workspace, onWorkspaceChange }: PlotterToolProps) {
  const c = usePlotterController(onWorkspaceChange);
  const { t } = c;
  const titleBar = (
    <PlotterTitleBar
      workspace={workspace}
      onWorkspaceChange={onWorkspaceChange}
      workspaceName={workspace === 'workbench' ? c.sess.figure.title.trim() : ''}
      onStart={() => {
        onWorkspaceChange('workbench');
        c.data.start.open();
      }}
    />
  );

  if (workspace === 'workbench') return <PlotterShell c={c} titleBar={titleBar} />;

  return (
    <>
      {titleBar}
      <main id="main-content" className={styles.pageMain}>
        {workspace === 'examples' ? (
          <ExamplesGallery title={t('plotter.examples.title')} subtitle={t('plotter.examples.subtitle')} items={c.edits.exampleItems} defaultActionLabel={t('plotter.ws.workbench')} onSelect={c.data.loadPresetById} />
        ) : (
          <PlotterGuide />
        )}
      </main>
    </>
  );
}
