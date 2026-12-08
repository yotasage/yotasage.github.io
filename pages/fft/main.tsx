import '../../lib/ui/i18nRegister/fft';
// FFT & Spectrum Analyzer page (/fft/main). U1c-1: the studio shell (components/Fft/FftShell.tsx) draws its own slim
// title bar in place of the site's ToolHeader, on the studio tokens (styles/StudioTokens.module.css); the site footer
// follows below in the page. The references are for the Theory panel (U1c-3b), cited through Bibliography.
import PageHead from '../../components/PageHead';
import FftTool from '../../components/Fft/FftTool';
import type { BibEntry } from '../../lib/bibtex';
import { loadReferences } from '../../lib/references';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/StudioTokens.module.css';

export async function getStaticProps() {
  return { props: { references: loadReferences() } };
}

export default function FftPage({ references }: { references: BibEntry[] }) {
  useDesignSystemPage('#0284c7', '#38bdf8');
  const { t } = useI18n();

  return (
    <div data-ds="v2" className={tokens.studioRoot} style={{ minHeight: '100vh', background: 'var(--pl-bg)' }}>
      <PageHead
        title={t('fft.pageTitle')}
        description={t('fft.metaDescription')}
        path="/fft/main"
        ogImage="/og/fft.png"
        ogAlt="FFT and Spectrum Analyzer with SNDR, ENOB, SFDR, THD, and Matplotlib-style spectrum plot"
      />

      <FftTool references={references} />
    </div>
  );
}
