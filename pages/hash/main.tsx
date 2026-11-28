import '../../lib/ui/i18nRegister/hash';
import React from 'react';

import CrcCalculator from '../../components/Hash/CrcCalculator';
import HashGuide from '../../components/Hash/HashGuide';
import HashWorkbench from '../../components/Hash/HashWorkbench';
import PageHead from '../../components/PageHead';
import ExamplesGallery from '../../components/UI/ExamplesGallery';
import TeachingCallout from '../../components/UI/TeachingCallout';
import ToolHeader, { WorkspaceTab } from '../../components/UI/ToolHeader';
import { CRC_EXAMPLES, type CrcExamplePreset } from '../../lib/hash/crcExamples';
import { HASH_EXAMPLES, type HashExamplePreset } from '../../lib/toolExamples/presets';
import { type TranslationKey, useI18n } from '../../lib/ui/i18n';
import { useExperienceMode } from '../../lib/ui/mode';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/Hash.module.css';

type WorkspaceId = 'workbench' | 'crc' | 'examples' | 'guide';

export default function HashGeneratorPage() {
  useDesignSystemPage('#0369a1', '#38bdf8');
  const { t } = useI18n();
  const { mode, setMode } = useExperienceMode();

  const [workspace, setWorkspace] = React.useState<WorkspaceId>('workbench');
  const [exampleRequest, setExampleRequest] = React.useState<{ preset: HashExamplePreset; seq: number } | null>(null);
  const [crcExampleRequest, setCrcExampleRequest] = React.useState<{ preset: CrcExamplePreset; seq: number } | null>(null);
  const seqRef = React.useRef(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'crc' || tab === 'workbench' || tab === 'examples' || tab === 'guide') {
      setWorkspace(tab);
    }
  }, []);

  const workspaces: readonly WorkspaceTab<WorkspaceId>[] = [
    { id: 'workbench', label: t('hash.workbench') },
    { id: 'crc', label: t('crc.tab') },
    { id: 'examples', label: t('ex.tab') },
    { id: 'guide', label: t('hash.guide') },
  ];

  const exampleItems = React.useMemo(
    () =>
      HASH_EXAMPLES.map((ex) => ({
        id: ex.id,
        tag: t(ex.tagKey as TranslationKey),
        code: ex.code,
        title: t(ex.titleKey as TranslationKey),
        description: t(ex.descKey as TranslationKey),
      })),
    [t],
  );

  const crcExampleItems = React.useMemo(
    () =>
      CRC_EXAMPLES.map((ex) => ({
        id: ex.id,
        tag: t(ex.tagKey as TranslationKey),
        code: ex.code,
        title: t(ex.titleKey as TranslationKey),
        description: t(ex.descKey as TranslationKey),
      })),
    [t],
  );

  const handleSelectExample = React.useCallback((id: string) => {
    const preset = HASH_EXAMPLES.find((ex) => ex.id === id);
    if (!preset) return;
    setExampleRequest({ preset, seq: ++seqRef.current });
    setWorkspace('workbench');
  }, []);

  const handleSelectCrcExample = React.useCallback((id: string) => {
    const preset = CRC_EXAMPLES.find((ex) => ex.id === id);
    if (!preset) return;
    setCrcExampleRequest({ preset, seq: ++seqRef.current });
    setWorkspace('crc');
  }, []);

  return (
    <div className={styles.page} data-ds="v2">
      <PageHead
        title={t('hash.pageTitle')}
        description="Generate MD5, SHA-1, SHA-2, SHA-3, BLAKE2, RIPEMD-160, Adler-32, and custom 1–64 bit CRCs (CRC-8/16/24/32/64, Modbus, CCITT, custom polynomials, and lookup tables) entirely in your browser."
        path="/hash/main"
        ogImage="/og/home.png"
        ogAlt="yotasage.github.io browser engineering and document tools overview"
      />

      <ToolHeader<WorkspaceId>
        title={t('hash.title')}
        workspaces={workspaces}
        activeWorkspace={workspace}
        onWorkspaceChange={setWorkspace}
        showExperienceMode
        allowWideView
      />

      <main className={styles.main}>
        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'workbench'}
          aria-label={t('hash.workbench')}
        >
          <p className={styles.lead}>{t('hash.lead')}</p>

          {mode === 'quick' && (
            <div className={styles.quickBanner}>
              <div className={styles.quickBannerText}>
                <span className={styles.quickBadge}>{t('hash.quick.badge')}</span>
                <span>{t('hash.quick.bannerText')}</span>
              </div>
              <div className={styles.quickActions}>
                <button type="button" className={styles.buttonSmall} onClick={() => setMode('standard')}>
                  {t('hash.quick.switchStandard')}
                </button>
                <button type="button" className={styles.buttonSmall} onClick={() => setMode('teaching')}>
                  {t('hash.quick.switchTeaching')}
                </button>
              </div>
            </div>
          )}

          <HashWorkbench
            quickMode={mode === 'quick'}
            exampleRequest={exampleRequest}
            onOpenCrc={() => setWorkspace('crc')}
          />

          {mode === 'teaching' && (
            <div className={styles.teachingGrid}>
              <TeachingCallout
                title={t('hash.teaching.avalancheTitle')}
                onTheoryClick={() => setWorkspace('guide')}
              >
                {t('hash.teaching.avalancheBody')}
              </TeachingCallout>
              <TeachingCallout
                title={t('hash.teaching.securityTitle')}
                onTheoryClick={() => setWorkspace('guide')}
              >
                {t('hash.teaching.securityBody')}
              </TeachingCallout>
            </div>
          )}
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'crc'}
          aria-label={t('crc.tab')}
        >
          <p className={styles.lead}>{t('crc.lead')}</p>
          <CrcCalculator quickMode={mode === 'quick'} exampleRequest={crcExampleRequest} />

          {mode === 'teaching' && (
            <div className={styles.teachingGrid}>
              <TeachingCallout
                title={t('crc.teaching.title')}
                onTheoryClick={() => setWorkspace('guide')}
              >
                {t('crc.teaching.body')}
              </TeachingCallout>
            </div>
          )}
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'examples'}
          aria-label={t('ex.tab')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <ExamplesGallery
              title={t('ex.hash.title')}
              subtitle={t('ex.hash.lead')}
              items={exampleItems}
              defaultActionLabel={t('ex.hash.action')}
              onSelect={handleSelectExample}
            />
            <ExamplesGallery
              title={t('crc.ex.sectionTitle')}
              subtitle={t('crc.ex.sectionLead')}
              items={crcExampleItems}
              defaultActionLabel={t('crc.ex.action')}
              onSelect={handleSelectCrcExample}
            />
          </div>
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'guide'}
          aria-label={t('hash.guide')}
        >
          <HashGuide />
        </section>
      </main>
    </div>
  );
}
