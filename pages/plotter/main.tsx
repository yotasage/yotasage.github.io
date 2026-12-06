import '../../lib/ui/i18nRegister/plotter';
import { useState } from 'react';
import PageHead from '../../components/PageHead';
import ToolHeader, { WorkspaceTab } from '../../components/UI/ToolHeader';
import PlotterTool, { PlotterWorkspaceId } from '../../components/Plotter/PlotterTool';
import { useI18n } from '../../lib/ui/i18n';
import { useWideView } from '../../lib/ui/layout';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/PlotterTokens.module.css';

export default function PlotterMainPage() {
  useDesignSystemPage('#059669', '#34d399');
  const { t } = useI18n();
  const { wide } = useWideView();
  const [workspace, setWorkspace] = useState<PlotterWorkspaceId>('workbench');

  const workspaces: readonly WorkspaceTab<PlotterWorkspaceId>[] = [
    { id: 'workbench', label: t('plotter.ws.workbench') },
    { id: 'examples', label: t('plotter.ws.examples') },
    { id: 'guide', label: t('plotter.ws.guide') },
  ];

  return (
    <div data-ds="v2" className={tokens.plotterRoot} style={{ minHeight: '100vh', background: 'var(--ds-bg)' }}>
      <PageHead
        title={t('plotter.pageTitle')}
        description={t('plotter.metaDescription')}
        path="/plotter/main"
        ogImage="/og/fft.png"
        ogAlt="Plotter and Waveform Viewer for CSV, TSV, SPICE .raw, and VCD with Matplotlib export"
      />

      <ToolHeader<PlotterWorkspaceId>
        title={t('plotter.headerTitle')}
        workspaces={workspaces}
        activeWorkspace={workspace}
        onWorkspaceChange={setWorkspace}
        allowWideView
      />

      <PlotterTool
        workspace={workspace}
        onWorkspaceChange={setWorkspace}
        wideView={wide}
      />
    </div>
  );
}
