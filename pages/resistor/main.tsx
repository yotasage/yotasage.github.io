import '../../lib/ui/i18nRegister/resistor';
import React from 'react';

import PageHead from '../../components/PageHead';
import ResistorTool from '../../components/Resistor/ResistorTool';
import { BibEntry } from '../../lib/bibtex';
import { loadReferences } from '../../lib/references';
import { useI18n } from '../../lib/ui/i18n';

// The sources the page cites, read from references.bib when the site is built.
export async function getStaticProps() {
  return { props: { references: loadReferences() } };
}

// The tool sets the `html, body` background itself, since it follows the theme chosen on the page.
export default function Resistor({ references }: { references: BibEntry[] }) {
  const { t } = useI18n();
  return (
    <>
      <PageHead
        title={t('resistor.pageTitle')}
        description={t('res.metaDesc')}
        path="/resistor/main"
        ogImage="/og/resistor.png"
        ogAlt={t('res.ogAlt')}
      />
      <ResistorTool references={references} />
    </>
  );
}
