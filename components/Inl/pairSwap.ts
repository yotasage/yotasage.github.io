// K13a: the pairs' changes (the log cards' and the Inspector's), out of LogsPanel.tsx so the page's first load does not
// carry them and the clock's inverse. K24c (BL251): several pairs, each change of one leaving the others as they are.
import { invertClock } from '../../lib/inl/clockInvert';
import { withPair } from '../../lib/inl/pairId';
import type { LogInfo } from '../../lib/inl/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import { logName } from './logLook';
import { pairKeyOf, type InlSession } from './useInlSession';

const isPair = (p: LogInfo, n: LogInfo) => (q: { p: string; n: string }) => q.p === p.id && q.n === n.id;

/** P and N as a pair, beside the others (one undo entry); a pair of a log removed since goes. */
export function makePair(x: InlSession, t: TFunc, p: LogInfo, n: LogInfo): void {
  const e = x.edit;
  x.commit(t('inl.undo.pair', { p: logName(e, p), n: logName(e, n) }), { ...e, pairs: withPair((x.view ?? e).pairs, p.id, n.id), dismissed: e.dismissed.filter((k) => k !== pairKeyOf(p.id, n.id)) });
}

/** The pair undone; it is not suggested again. */
export function unpair(x: InlSession, t: TFunc, p: LogInfo, n: LogInfo): void {
  const e = x.edit;
  x.commit(t('inl.undo.unpair', { p: logName(e, p), n: logName(e, n) }), { ...e, pairs: e.pairs.filter((q) => !isPair(p, n)(q)), dismissed: [...e.dismissed, pairKeyOf(p.id, n.id)] });
}

/** Swaps P and N of the accepted pair (one undo entry). A typed clock stays with its log (BL242): N's clock onto P's
 *  becomes, inverted, the new N's onto the new P's. */
export function swapPair(x: InlSession, t: TFunc, p: LogInfo, n: LogInfo): void {
  const e = x.edit;
  const clocks = { ...e.clocks };
  const typed = clocks[pairKeyOf(p.id, n.id)];
  delete clocks[pairKeyOf(p.id, n.id)];
  if (typed) clocks[pairKeyOf(n.id, p.id)] = invertClock(typed, n.startMs ?? 0);
  x.commit(t('inl.undo.swap', { p: logName(e, n), n: logName(e, p) }), { ...e, pairs: e.pairs.map((q) => (isPair(p, n)(q) ? { ...q, p: n.id, n: p.id } : q)), clocks });
}
