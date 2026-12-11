import '../../lib/ui/i18nRegister/inl';
import PageHead from '../../components/PageHead';
import InlTool from '../../components/Inl/InlTool';
import { THEORY_REFS } from '../../components/Inl/theoryTopics';
import type { BibEntry } from '../../lib/bibtex';
import { loadReferences } from '../../lib/references';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/PlotterTokens.module.css';

// The INL & DNL analyser (docs/inl-dnl/plan.md) in the plotter's studio look (D14): PlotterTokens.module.css is used
// as it is, its root class on the analyser's root, the accent the home card's (D1). The shell draws its own slim
// title bar with the home link (components/Inl/InlTitleBar.tsx); the site footer follows below. The theory (L14a) is a
// panel over the Results rail (V1d, D33), loaded on its first opening; only the entries it cites are handed to the
// page, and an unknown key stops the build.
export async function getStaticProps() {
  // E5b: the Export tab's Look cites the palettes' and the colour check's sources.
  const keys: readonly string[] = [...THEORY_REFS, 'OkabeItoCUD', 'TolColourSchemes', 'Machado2009', 'Sharma2005'];
  return { props: { references: loadReferences().filter((e) => keys.includes(e.key)) } };
}

export default function InlDnlMainPage({ references }: { references: BibEntry[] }) {
  useDesignSystemPage('#a21caf', '#e879f9');
  const { t } = useI18n();
  return (
    <div data-ds="v2" className={tokens.plotterRoot} style={{ minHeight: '100vh', background: 'var(--pl-bg)' }}>
      <PageHead
        title={t('inl.pageTitle')}
        description={t('inl.metaDescription')}
        path="/inl-dnl/main"
        ogImage="/og/inl-dnl.png"
        ogAlt="INL and DNL analyser: linearity of a DAC from a multimeter's staircase logs, in the browser"
      />
      <InlTool references={references} />
      <style jsx global>{`
        html,
        body {
          margin: 0;
        }
      `}</style>
    </div>
  );
}
