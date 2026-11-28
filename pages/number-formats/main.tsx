import '../../lib/ui/i18nRegister/numformat';
import Link from 'next/link';
import React from 'react';

import FixedPointInspector, {
  type FixedInspectorRequest,
} from '../../components/NumFormat/FixedPointInspector';
import FloatInspector, {
  type FloatInspectorRequest,
} from '../../components/NumFormat/FloatInspector';
import NumFormatGuide from '../../components/NumFormat/NumFormatGuide';
import PageHead from '../../components/PageHead';
import ExamplesGallery from '../../components/UI/ExamplesGallery';
import TeachingCallout from '../../components/UI/TeachingCallout';
import ToolHeader, { WorkspaceTab } from '../../components/UI/ToolHeader';
import { NUMFORMAT_EXAMPLES } from '../../lib/numformat/examples';
import { type TranslationKey, useI18n } from '../../lib/ui/i18n';
import { useExperienceMode } from '../../lib/ui/mode';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/NumberFormats.module.css';

type WorkspaceId = 'float' | 'fixed' | 'examples' | 'guide';

export default function NumberFormatsPage() {
  useDesignSystemPage('#6d28d9', '#a78bfa');
  const { t } = useI18n();
  const { mode, setMode } = useExperienceMode();

  const [workspace, setWorkspace] = React.useState<WorkspaceId>('float');
  const [floatReq, setFloatReq] = React.useState<FloatInspectorRequest | null>(null);
  const [fixedReq, setFixedReq] = React.useState<FixedInspectorRequest | null>(null);
  const seqRef = React.useRef(0);

  // Support optional ?tab=fixed deep link
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'fixed' || tab === 'float' || tab === 'examples' || tab === 'guide') {
      setWorkspace(tab);
    }
  }, []);

  const workspaces: readonly WorkspaceTab<WorkspaceId>[] = [
    { id: 'float', label: t('nf.tab.float') },
    { id: 'fixed', label: t('nf.tab.fixed') },
    { id: 'examples', label: t('ex.tab') },
    { id: 'guide', label: t('nf.tab.guide') },
  ];

  const exampleItems = React.useMemo(
    () =>
      NUMFORMAT_EXAMPLES.map((ex) => ({
        id: ex.id,
        tag: t(ex.tagKey as TranslationKey),
        code: ex.code,
        title: t(ex.titleKey as TranslationKey),
        description: t(ex.descKey as TranslationKey),
      })),
    [t],
  );

  const handleSelectExample = React.useCallback((id: string) => {
    const preset = NUMFORMAT_EXAMPLES.find((ex) => ex.id === id);
    if (!preset) return;
    const seq = ++seqRef.current;
    if (preset.kind === 'float' && preset.floatConfig) {
      setFloatReq({ ...preset.floatConfig, seq });
      setWorkspace('float');
    } else if (preset.kind === 'fixed' && preset.fixedConfig) {
      setFixedReq({ ...preset.fixedConfig, seq });
      setWorkspace('fixed');
    }
  }, []);

  return (
    <div className={styles.page} data-ds="v2">
      <PageHead
        title={t('nf.pageTitle')}
        description={t('nf.metaDescription')}
        path="/number-formats/main"
        ogImage="/og/home.png"
        ogAlt="yotasage.github.io browser engineering and document tools overview"
      />

      <ToolHeader<WorkspaceId>
        title={t('nf.title')}
        workspaces={workspaces}
        activeWorkspace={workspace}
        onWorkspaceChange={setWorkspace}
        showExperienceMode
        allowWideView
      />

      <main className={styles.main}>
        {(workspace === 'float' || workspace === 'fixed') && (
          <>
            <div className={styles.leadRow}>
              <p className={styles.lead}>{t('nf.lead')}</p>
              <Link href="/base-converter/main" className={styles.siblingLink}>
                {t('nf.siblingBase')} →
              </Link>
            </div>

            {mode === 'quick' && (
              <div className={styles.quickBanner}>
                <div className={styles.quickBannerText}>
                  <span className={styles.quickBadge}>{t('nf.quick.badge')}</span>
                  <span>{t('nf.quick.bannerText')}</span>
                </div>
                <div className={styles.quickActions}>
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={() => setMode('standard')}
                  >
                    {t('nf.quick.switchStandard')}
                  </button>
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={() => setMode('teaching')}
                  >
                    {t('nf.quick.switchTeaching')}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'float'}
          aria-label={t('nf.tab.float')}
        >
          <FloatInspector quickMode={mode === 'quick'} exampleRequest={floatReq} />

          {mode === 'teaching' && (
            <div className={styles.teachingGrid}>
              <TeachingCallout
                title={t('nf.teaching.floatTitle')}
                onTheoryClick={() => setWorkspace('guide')}
              >
                {t('nf.teaching.floatBody')}
              </TeachingCallout>
              <TeachingCallout
                title={t('nf.teaching.fixedTitle')}
                onTheoryClick={() => setWorkspace('fixed')}
              >
                {t('nf.teaching.fixedBody')}
              </TeachingCallout>
            </div>
          )}
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'fixed'}
          aria-label={t('nf.tab.fixed')}
        >
          <FixedPointInspector quickMode={mode === 'quick'} exampleRequest={fixedReq} />

          {mode === 'teaching' && (
            <div className={styles.teachingGrid}>
              <TeachingCallout
                title={t('nf.teaching.fixedTitle')}
                onTheoryClick={() => setWorkspace('guide')}
              >
                {t('nf.teaching.fixedBody')}
              </TeachingCallout>
              <TeachingCallout
                title={t('nf.teaching.floatTitle')}
                onTheoryClick={() => setWorkspace('float')}
              >
                {t('nf.teaching.floatBody')}
              </TeachingCallout>
            </div>
          )}
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'examples'}
          aria-label={t('ex.tab')}
        >
          <ExamplesGallery
            title={t('nf.ex.title')}
            subtitle={t('nf.ex.lead')}
            items={exampleItems}
            defaultActionLabel={t('nf.ex.action')}
            onSelect={handleSelectExample}
          />
        </section>

        <section
          className={styles.workspacePanel}
          hidden={workspace !== 'guide'}
          aria-label={t('nf.tab.guide')}
        >
          <NumFormatGuide />
        </section>
      </main>
    </div>
  );
}
