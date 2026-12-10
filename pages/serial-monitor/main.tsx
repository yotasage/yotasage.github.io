import '../../lib/ui/i18nRegister/serial';
import PageHead from '../../components/PageHead';
import SerialTool from '../../components/Serial/SerialTool';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/PlotterTokens.module.css';
import serialTokens from '../../styles/SerialTokens.module.css';

// The serial monitor (S5a1): the studio shell of the plotter's design language (D13) with its own slim title bar
// (home link, theme, language) in place of the site's ToolHeader, filling the window above the site footer, with its
// own Open Graph card (public/og/serial-monitor.png, S5d2).
export default function SerialMonitorPage() {
  useDesignSystemPage('#4f46e5', '#818cf8');
  const { t } = useI18n();
  return (
    <div data-ds="v2" className={`${tokens.plotterRoot} ${serialTokens.serialRoot}`} style={{ minHeight: '100vh', background: 'var(--pl-bg)' }}>
      <PageHead
        title={t('serial.pageTitle')}
        description={t('serial.metaDescription')}
        path="/serial-monitor/main"
        ogImage="/og/serial-monitor.png"
        ogAlt="Serial monitor: a Web Serial terminal and logger in the browser"
      />
      <style jsx global>{`
        html,
        body {
          margin: 0;
          background: var(--ds-bg);
        }
      `}</style>
      <SerialTool />
    </div>
  );
}
