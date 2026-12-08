import '../../lib/ui/i18nRegister/inl';
import PageHead from '../../components/PageHead';
import InlTool from '../../components/Inl/InlTool';
import Theory from '../../components/Inl/Theory';
import { THEORY_REFS } from '../../components/Inl/theoryTopics';
import type { BibEntry } from '../../lib/bibtex';
import { loadReferences } from '../../lib/references';
import { useI18n } from '../../lib/ui/i18n';
import { useDesignSystemPage } from '../../lib/ui/theme';
import tokens from '../../styles/PlotterTokens.module.css';

// The INL & DNL analyser (docs/inl-dnl/plan.md) in the plotter's studio look (D14): PlotterTokens.module.css is used
// as it is, its root class on the analyser's root, the accent the home card's (D1). The shell draws its own slim
// title bar with the home link (components/Inl/InlTitleBar.tsx); the theory (L14a, folded) and the site footer follow
// below in the page. Only the entries the theory cites are handed to the page; an unknown key stops the build.
export async function getStaticProps() {
  const keys: readonly string[] = THEORY_REFS;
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
      <InlTool />
      <Theory references={references} />
      <style jsx global>{`
        html,
        body {
          margin: 0;
        }
      `}</style>
    </div>
  );
}
