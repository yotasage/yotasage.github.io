// The Export tab's panel, loaded when it is first needed (BL727): the panel with the figure, TikZ, CSV, Touchstone and
// project writers is about 20 kB of gzip that a first view of the chart does not use. It loads when its tab is shown,
// or when a project file has been opened: a project carries the panel's settings and the chart's view, which the panel
// sets as soon as it is there. Once loaded it stays mounted. A wait of over 150 ms says so; a load that failed says
// so too and can be tried again.

import React, { memo, useEffect, useState } from 'react';

import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Smith.module.css';
import type { ExportPanelProps } from './ExportPanel';

type Panel = React.ComponentType<ExportPanelProps>;

const WAIT_MS = 150;

function ExportTab({ shown, ...props }: ExportPanelProps & { shown: boolean }) {
  const { t } = useI18n();
  const [Loaded, setLoaded] = useState<Panel | null>(null);
  const [state, setState] = useState<'' | 'slow' | 'failed'>('');
  const [tries, setTries] = useState(0);
  const wanted = shown || !!props.opened;
  useEffect(() => {
    if (!wanted || Loaded) return undefined;
    let gone = false;
    setState('');
    const slow = window.setTimeout(() => setState('slow'), WAIT_MS);
    // @ts-expect-error TS2835: Turbopack resolves the path without an extension (CLAUDE.md, tsconfig bullet).
    (import('./ExportPanel') as Promise<{ default: Panel }>).then(
      (m) => { if (!gone) setLoaded(() => m.default); },
      () => { if (!gone) setState('failed'); },
    ).finally(() => window.clearTimeout(slow));
    return () => { gone = true; window.clearTimeout(slow); };
  }, [wanted, Loaded, tries]);

  if (Loaded) return <Loaded {...props} />;
  return (
    <section id="export" aria-label={t('sm.ex.title')} data-export-wait={state}>
      <p className={styles.panelNote} role="status">{state === 'slow' ? t('sm.ex.wait') : state === 'failed' ? t('sm.ex.waitFail') : ''}</p>
      {state === 'failed' && <button type="button" className={styles.button} onClick={() => setTries((n) => n + 1)}>{t('sm.ex.waitRetry')}</button>}
    </section>
  );
}

export default memo(ExportTab);
