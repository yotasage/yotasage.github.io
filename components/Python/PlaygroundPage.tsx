// The playground's page as python.yotasage.com serves it: head, words and workspace in one, so that
// pages/python/main.tsx can leave all of it out of the main site's build (docs/python/move.md PM6).
import '../../lib/ui/i18nRegister/python';
import { useI18n } from '../../lib/ui/i18n';
import PageHead from '../PageHead';
import PythonPlayground from './PythonPlayground';

export default function PlaygroundPage() {
  const { t } = useI18n();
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
