import '../../lib/ui/i18nRegister/bench';
import React from 'react';
import BenchTool from '../../components/Bench/BenchTool';
import PageHead from '../../components/PageHead';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/BenchFrame.module.css';

// Instrument control (internal name `bench`, B1a): the instruments' console (D7), read-only (D8). Everything is in
// components/Bench, the page's own top bar too (frame/AppBar.tsx; the site's ToolHeader is not used here); the worker
// is made there after mount. Its Open Graph image (D54) is written by the browser harness
// (`check.mjs --og`): the simulated bench in the bench view.
export default function InstrumentControlPage() {
  useDesignSystemPage('#0f766e', '#2dd4bf');
  const { t } = useI18n();
  return (
    <div className={styles.page} data-ds="v2">
      <PageHead
        title={t('bench.pageTitle')}
        description={t('bench.metaDescription')}
        path="/instruments/main"
        ogImage="/og/instruments.png"
        ogAlt="Instrument control: two multimeters and two power supplies read and logged in the browser"
      />
      <style jsx global>{`
        html,
        body {
          margin: 0;
          background: var(--ds-bg);
        }
        /* A phone: the views' bar is fixed at the window's bottom, so the site's footer ends above it. */
        @media (max-width: 759px) {
          body {
            padding-bottom: calc(56px + env(safe-area-inset-bottom));
          }
        }
      `}</style>
      <BenchTool />
    </div>
  );
}
