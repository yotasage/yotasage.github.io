/**
 * L6a: the Logs panel (design.md "Left panel", the plotter's Data & Layers), in the left panel's Data tab (W5a,
 * LeftPanel.tsx): its head (Logs, Open files), the line while nothing is open and the files that could not be read.
 * W5a (B-JS): the pair block and the log cards (with their menus, remove and the row's press, LogCards.tsx) are the part
 * `logs`, asked for as soon as files start opening (lazyPart.tsx; prefetched on idle too), its wait shown in its place.
 * Re-exports `logName`, `logColour`, `shownPair` (logLook.ts) and keeps `swapPair` for the Inspector's Pair section.
 * W5c (D60, BL470): as the plotter's Data tab, Open files has Paste (the start area's `PasteForm`) and Example beside
 * it, and while nothing is open the recent logs (RecentLogs `place="data"`) are listed under them. After the last log's
 * remove the focus goes to Open files when it is on screen (a phone's closed sheet is left closed).
 */
import { useEffect, useRef, useState } from 'react';
import { invertClock } from '../../lib/inl/pairClocks';
import type { LogInfo, LogsPayload } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { pairKeyOf, type InlSession } from './useInlSession';
import { part, PartLoading, usePart } from './lazyPart';
import type LogCardsComponent from './LogCards';
import type { LogCardsProps } from './LogCards';
import { IconPaste, IconSparkles } from './InlIcons';
import { PasteForm } from './StartArea';
import RecentLogs from './RecentLogs';
import type { InlMemory } from './useInlMemory';
import s from '../../styles/InlPanels.module.css';
import { logColour, logName, shownPair } from './logLook';

export { logColour, logName, shownPair };

/** Swaps P and N of the accepted pair (one undo entry). A typed clock stays with its log (BL242): N's clock onto P's
 *  becomes, inverted, the new N's onto the new P's. */
export function swapPair(x: InlSession, t: TFunc, p: LogInfo, n: LogInfo): void {
  const e = x.edit;
  const clocks = { ...e.clocks };
  const typed = clocks[pairKeyOf(p.id, n.id)];
  delete clocks[pairKeyOf(p.id, n.id)];
  if (typed) clocks[pairKeyOf(n.id, p.id)] = invertClock(typed, n.startMs ?? 0);
  x.commit(t('inl.undo.swap', { p: logName(e, n), n: logName(e, p) }), { ...e, pairs: [{ p: n.id, n: p.id }], clocks });
}

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const LOGS = part('logs', () => import('./LogCards') as Promise<{ default: typeof LogCardsComponent }>);

/** V2b (D30): `onAccept` runs when the visitor defines the pair (the stage then shows its sweep once). */
export default function LogsPanel(p: Omit<LogCardsProps, 'openRef' | 'onLastGone'> & { onOpen(): void; mem: InlMemory | null }) {
  const { x, onOpen, mem } = p;
  const { t } = useI18n();
  const openRef = useRef<HTMLButtonElement | null>(null);
  const [pasting, setPasting] = useState(false);
  // W5c: set while the last log's remove regroups the logs; Open files takes the focus once they have changed.
  const lastGone = useRef<{ from: LogsPayload | null } | null>(null);
  useEffect(() => {
    const r = lastGone.current;
    if (!r || x.logs === r.from) return;
    lastGone.current = null;
    const b = openRef.current;
    if (b && b.getClientRects().length) b.focus({ preventScroll: false });
  }, [x.logs]);
  const cards = usePart(LOGS, x.phase !== 'empty' || !!x.logs?.parts.length);
  const Cards = cards.mod?.default;
  const logs = x.logs?.logs ?? [];
  const failed = x.logs?.failed ?? [];
  const opening = x.phase === 'opening';
  return (
    <aside className={s.panel} data-testid="inl-logs" aria-label={t('inl.logs.title')}>
      <div className={s.panelHead}>
        <h2 className={s.panelTitle}>{t('inl.logs.title')}</h2>
      </div>
      <div className={s.panelBody}>
        <div className={s.rowBtns} data-testid="inl-data-actions">
          <button ref={openRef} type="button" className={logs.length ? s.btn : `${s.btn} ${s.primary}`} onClick={onOpen} data-testid="inl-logs-open">{t('inl.open.files')}</button>
          <button type="button" className={s.btn} onClick={() => setPasting((v) => !v)} aria-expanded={pasting} disabled={opening} data-testid="inl-data-paste">
            <IconPaste /> {t('inl.open.paste')}
          </button>
          <button type="button" className={s.btn} onClick={x.openExample} disabled={opening} data-testid="inl-data-example">
            <IconSparkles /> {t('inl.open.example')}
          </button>
        </div>
        {pasting && (
          <PasteForm
            autoFocus
            testId="inl-data-paste-text"
            onPaste={(text) => {
              setPasting(false);
              x.openText(text);
            }}
          />
        )}
        {logs.length === 0 && <p className={s.muted}>{t('inl.logs.empty')}</p>}
        {logs.length === 0 && mem && <RecentLogs mem={mem} disabled={opening} place="data" />}
        {logs.length > 0 && (Cards ? <Cards {...p} openRef={openRef} onLastGone={(from) => (lastGone.current = { from })} /> : <PartLoading name="logs" failed={cards.failed} />)}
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
