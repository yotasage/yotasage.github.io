import '../../lib/ui/i18nRegister/python';
import PageHead from '../../components/PageHead';
import PythonMoved from '../../components/Python/PythonMoved';
import PythonPlayground from '../../components/Python/PythonPlayground';
import { useI18n } from '../../lib/ui/i18n';
import { PYTHON_STANDALONE } from '../../lib/ui/standalone';

// The playground in the standalone build for python.yotasage.com (NEXT_PUBLIC_PYTHON_STANDALONE=1); on this site the
// old address says that it has moved and forwards there (docs/python/move.md M5).
export default function PythonPlaygroundPage() {
  const { t } = useI18n();

  if (!PYTHON_STANDALONE) {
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

  return (
    <>
      <PageHead
        title={t('python.pageTitle')}
        description={t('python.metaDescription')}
        path="/python/main"
        ogImage="/og/python.png"
        ogAlt={t('python.ogAlt')}
      />
      <PythonPlayground />
    </>
  );
}
