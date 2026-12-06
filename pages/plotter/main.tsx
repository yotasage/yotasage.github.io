import '../../lib/ui/i18nRegister/plotter';
import { useState } from 'react';
import PageHead from '../../components/PageHead';
import PlotterTool, { PlotterWorkspaceId } from '../../components/Plotter/PlotterTool';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/PlotterTokens.module.css';

// The plotter draws its own slim title bar (components/Plotter/PlotterTitleBar.tsx, U1b) in place of the site's
// ToolHeader, inside the studio shell that fills the window; the site footer follows below in the page.
export default function PlotterMainPage() {
  useDesignSystemPage('#047857', '#34d399');
  const { t } = useI18n();
  const [workspace, setWorkspace] = useState<PlotterWorkspaceId>('workbench');

  return (
    <div data-ds="v2" className={tokens.plotterRoot} style={{ minHeight: '100vh', background: 'var(--pl-bg)' }}>
      <PageHead
        title={t('plotter.pageTitle')}
        description={t('plotter.metaDescription')}
        path="/plotter/main"
        ogImage="/og/fft.png"
        ogAlt="Plotter and Waveform Viewer for CSV, TSV, SPICE .raw, and VCD with Matplotlib export"
      />
      <PlotterTool workspace={workspace} onWorkspaceChange={setWorkspace} />
    </div>
  );
}
