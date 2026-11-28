import '../../lib/ui/i18nRegister/stimulus';
// Stimulus Generator page (/stimulus/main)
import { useState } from 'react';
import PageHead from '../../components/PageHead';
import StimulusTool, { type StimulusWorkspaceId } from '../../components/Stimulus/StimulusTool';
import ToolHeader, { type WorkspaceTab } from '../../components/UI/ToolHeader';
import { useI18n } from '../../lib/ui/i18n';
import { useWideView } from '../../lib/ui/layout';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/Stimulus.module.css';

export default function StimulusPage() {
  useDesignSystemPage('#4f46e5', '#818cf8');
  const { t } = useI18n();
  const { wide } = useWideView();
  const [workspace, setWorkspace] = useState<StimulusWorkspaceId>('workbench');

  const workspaces: readonly WorkspaceTab<StimulusWorkspaceId>[] = [
    { id: 'workbench', label: t('stim.ws.workbench') },
    { id: 'examples', label: t('stim.ws.examples') },
    { id: 'theory', label: t('stim.ws.theory') },
  ];

  return (
    <div data-ds="v2" className={styles.page}>
      <PageHead
        title={t('stim.pageTitle')}
        description={t('stim.metaDescription')}
        path="/stimulus/main"
        ogImage="/og/fft.png"
        ogAlt="Stimulus Generator for coherent multi-tone, PRBS, and ramp waveforms exported to SPICE PWL, CSV, NumPy .npy, or WAV"
      />

      <ToolHeader<StimulusWorkspaceId>
        title={t('stim.title')}
        workspaces={workspaces}
        activeWorkspace={workspace}
        onWorkspaceChange={setWorkspace}
        allowWideView
        showExperienceMode
      />

      <StimulusTool
        workspace={workspace}
        onWorkspaceChange={setWorkspace}
        wideView={wide}
      />
    </div>
  );
}
