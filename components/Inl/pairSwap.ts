// K13a: the pair's swap (the log cards' and the Inspector's), out of LogsPanel.tsx so the page's first load does not
// carry it and the clock's inverse.
import { invertClock } from '../../lib/inl/clockInvert';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import { logName } from './logLook';
import { pairKeyOf, type InlSession } from './useInlSession';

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
