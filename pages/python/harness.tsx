import dynamic from 'next/dynamic';

import PageHead from '../../components/PageHead';
import PythonMoved from '../../components/Python/PythonMoved';
import { useI18n } from '../../lib/ui/i18n';

// The engine harness is built only for the playground's own origin (NEXT_PUBLIC_PYTHON_STANDALONE=1); on this site the
// route is the hand-over page, which registers no service worker, loads no Python and unregisters /python/ workers
// (docs/python/move.md PM5). scripts/python-standalone.mjs leaves harness.html out of the deployed site unless it is
// run with --with-harness, as the engine checks (scripts/harness/python/check.mjs) do.
// As in main.tsx, the variable is read here, so this site's export has none of the harness.
const EngineHarness =
  process.env.NEXT_PUBLIC_PYTHON_STANDALONE === '1'
    ? // @ts-expect-error TypeScript wants a .js extension here, which Turbopack does not resolve (CLAUDE.md)
      dynamic(() => import('../../components/Python/EngineHarness'))
    : null;

export default function PythonHarnessPage() {
  const { t } = useI18n();
  if (!EngineHarness) {
    return (
      <>
        <PageHead
          title={t('python.moved.pageTitle')}
          description={t('python.moved.metaDescription')}
          path="/python/harness"
          noIndex
        />
        <PythonMoved />
      </>
    );
  }
  return <EngineHarness />;
}
