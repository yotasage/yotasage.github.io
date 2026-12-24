import dynamic from 'next/dynamic';

import PageHead from '../../components/PageHead';
import PythonMoved from '../../components/Python/PythonMoved';
import { useI18n } from '../../lib/ui/i18n';

// The playground in the standalone build for python.yotasage.com (NEXT_PUBLIC_PYTHON_STANDALONE=1); on this site the
// old address says that it has moved and forwards there (docs/python/move.md M5).
//
// The variable is read here and not through lib/ui/standalone.ts, so that the build sees a constant ("0" from
// scripts/build-export.mjs and nextjs.yml, "1" in the playground's workflow) and leaves the playground's code out of
// this site's export altogether (docs/python/move.md PM6). Where nobody sets it (`npm run dev`, `npm run build`) the
// page is the same, and the playground is a chunk that nothing loads. Not require(): the server gets a promise from it.
const PlaygroundPage =
  process.env.NEXT_PUBLIC_PYTHON_STANDALONE === '1'
    ? // @ts-expect-error TypeScript wants a .js extension here, which Turbopack does not resolve (CLAUDE.md)
      dynamic(() => import('../../components/Python/PlaygroundPage'))
    : null;

export default function PythonPage() {
  const { t } = useI18n();
  if (PlaygroundPage) return <PlaygroundPage />;
  return (
    <>
      <PageHead
        title={t('python.moved.pageTitle')}
        description={t('python.moved.metaDescription')}
        path="/python/main"
        ogImage="/og/python.png"
        ogAlt={t('python.ogAlt')}
        noIndex
      />
      <PythonMoved />
    </>
  );
}
