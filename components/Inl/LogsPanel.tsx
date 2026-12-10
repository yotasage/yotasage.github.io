/**
 * L6a: the Logs panel (design.md "Left panel", the plotter's Data & Layers), in the left panel's Data tab (W5a,
 * LeftPanel.tsx): its head (Logs, Open files), the line while nothing is open and the files that could not be read.
 * W5a (B-JS): the pair block and the log cards (with their menus, remove and the row's press, LogCards.tsx) are the part
 * `logs`, asked for as soon as files start opening (lazyPart.tsx; prefetched on idle too), its wait shown in its place.
 * Re-exports `logName`, `logColour`, `shownPair` (logLook.ts) and keeps `swapPair` for the Inspector's Pair section.
 */
import { useRef } from 'react';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { pairKeyOf, type InlSession } from './useInlSession';
import { part, PartLoading, usePart } from './lazyPart';
import type LogCardsComponent from './LogCards';
import type { LogCardsProps } from './LogCards';
import s from '../../styles/InlPanels.module.css';
import { logColour, logName, shownPair } from './logLook';

export { logColour, logName, shownPair };

/** Swaps P and N of the accepted pair (one undo entry; the typed clock belonged to the old order and is dropped). */
export function swapPair(x: InlSession, t: TFunc, p: LogInfo, n: LogInfo): void {
  const e = x.edit;
  const clocks = { ...e.clocks };
  delete clocks[pairKeyOf(p.id, n.id)];
  x.commit(t('inl.undo.swap', { p: logName(e, n), n: logName(e, p) }), { ...e, pairs: [{ p: n.id, n: p.id }], clocks });
}

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const LOGS = part('logs', () => import('./LogCards') as Promise<{ default: typeof LogCardsComponent }>);

/** V2b (D30): `onAccept` runs when the visitor defines the pair (the stage then shows its sweep once). */
export default function LogsPanel(p: Omit<LogCardsProps, 'openRef'> & { onOpen(): void }) {
  const { x, onOpen } = p;
  const { t } = useI18n();
  const openRef = useRef<HTMLButtonElement | null>(null);
  const cards = usePart(LOGS, x.phase !== 'empty' || !!x.logs?.parts.length);
  const Cards = cards.mod?.default;
  const logs = x.logs?.logs ?? [];
  const failed = x.logs?.failed ?? [];
  return (
    <aside className={s.panel} data-testid="inl-logs" aria-label={t('inl.logs.title')}>
      <div className={s.panelHead}>
        <h2 className={s.panelTitle}>{t('inl.logs.title')}</h2>
        <button ref={openRef} type="button" className={s.btn} onClick={onOpen} data-testid="inl-logs-open">{t('inl.open.files')}</button>
      </div>
      <div className={s.panelBody}>
        {logs.length === 0 && <p className={s.muted}>{t('inl.logs.empty')}</p>}
        {logs.length > 0 && (Cards ? <Cards {...p} openRef={openRef} /> : <PartLoading name="logs" failed={cards.failed} />)}
        {failed.length > 0 && (
          <div className={s.failed} role="alert" data-testid="inl-failed">
            {failed.map((f) => (
              <p key={f.name}>{t('inl.logs.failed', { name: f.name, why: f.message })}</p>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
