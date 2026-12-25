// The derivation dialog's place on the page (BL727): what opens a derivation, and the dialog itself with the maker of
// its steps (Derivation.tsx, derive.ts), about 5 kB of gzip loaded with the first derivation opened and kept. The one
// asked for last opens when it has come; a wait of over 150 ms says so, and so does a load that failed (the next press
// tries again).

import React, { memo, useCallback, useEffect, useState } from 'react';

import { useI18n } from '../../lib/ui/i18n';
import type { Circuit } from '../../lib/smith/network';
import styles from '../../styles/Smith.module.css';
import type { DerivationProps } from './Derivation';
import type { Subject } from './mathRows';

export interface DerivationRequest {
  id: string;
  /** The panel's subject; undefined: the theory's place for this equation (theorySubject). */
  subject: Subject | undefined;
  gr: number;
  gi: number;
  from: HTMLElement | null;
}

let opener: ((r: DerivationRequest) => void) | null = null;

/** Opens the derivation of a registry entry; `from` gets the focus back when it closes. */
export function openDerivation(id: string, from: HTMLElement | null, subject?: Subject, gr = NaN, gi = NaN): void {
  opener?.({ id, subject, gr, gi, from });
}

type Dialog = React.ComponentType<DerivationProps>;

const WAIT_MS = 150;

function DerivationHost({ circuit, digits }: { circuit: Circuit; digits: number }) {
  const { t } = useI18n();
  const [req, setReq] = useState<(DerivationRequest & { n: number }) | null>(null);
  const [Loaded, setLoaded] = useState<Dialog | null>(null);
  const [state, setState] = useState<'' | 'slow' | 'failed'>('');
  useEffect(() => {
    opener = (r) => setReq((was) => ({ ...r, n: (was?.n ?? 0) + 1 }));
    return () => { opener = null; };
  }, []);
  const onClosed = useCallback(() => setReq(null), []);
  useEffect(() => {
    if (!req || Loaded) return undefined;
    let gone = false;
    setState('');
    const slow = window.setTimeout(() => setState('slow'), WAIT_MS);
    // @ts-expect-error TS2835: Turbopack resolves the path without an extension (CLAUDE.md, tsconfig bullet).
    (import('./Derivation') as Promise<{ default: Dialog }>).then(
      (m) => { if (!gone) { setLoaded(() => m.default); setState(''); } },
      () => { if (!gone) setState('failed'); },
    ).finally(() => window.clearTimeout(slow));
    return () => { gone = true; window.clearTimeout(slow); };
  }, [req, Loaded]);

  if (Loaded) return <Loaded circuit={circuit} digits={digits} req={req} opening={req?.n ?? 0} onClosed={onClosed} />;
  if (!state) return null;
  return (
    <div className={styles.fileNote} role={state === 'failed' ? 'alert' : 'status'} data-derive-wait={state}>
      <span>{t(state === 'failed' ? 'sm.derive.waitFail' : 'sm.derive.wait')}</span>
      {state === 'failed' && <button type="button" className={styles.iconButton} aria-label={t('sm.main.closeMessage')} onClick={() => { setState(''); setReq(null); }}>×</button>}
    </div>
  );
}

export default memo(DerivationHost);
