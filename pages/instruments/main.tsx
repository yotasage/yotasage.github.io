import '../../lib/ui/i18nRegister/bench';
import React from 'react';
import BenchTool from '../../components/Bench/BenchTool';
import PageHead from '../../components/PageHead';
import ToolHeader from '../../components/UI/ToolHeader';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/Bench.module.css';

// Instrument control (internal name `bench`, B1a): a page of instrument panels (D7), read-only (D8). Everything is in
// components/Bench; the worker is made there after mount. Its Open Graph image (D54) is written by the browser harness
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
      `}</style>
      <ToolHeader title={t('bench.title')} />
      <BenchTool />
    </div>
  );
}
