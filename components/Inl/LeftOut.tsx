/**
 * K30: the logs without results because their reference cannot serve them (`AnalysePayload.leftOut`), and what to do: on
 * the Results rail for all of them, under Linked logs for the log selected, and in the pairs that have such a log (the
 * Logs panel's box, the Inspector's Pair section). Loaded with those parts (InspectorParts.ts, LogCards.tsx), never with
 * the page: the words are in inlLater3.ts.
 */
import '../../lib/ui/i18nRegister/inlLater3';
import type { LeftOutLog, LogInfo } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { clockText, countText } from './format';
import { logName, pairsOf } from './logLook';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

const nameIn = (x: InlSession, id: string): string => {
  const l = x.logs?.logs.find((q) => q.id === id);
  return l ? logName(x.edit, l) : id;
};

/** Why one log has no results, and what the visitor can do. */
export function leftOutText(x: InlSession, t: TFunc, q: LeftOutLog): string {
  const timed = (x.logs?.logs.find((l) => l.id === q.log)?.startMs ?? null) !== null;
  const at = (ms: number) => clockText(ms, timed, true);
  const why = t(`inl.out.${q.why}`, {
    name: nameIn(x, q.log), ref: nameIn(x, q.ref), n: countText(q.uncovered), a: at(q.firstMs), b: at(q.lastMs), g: Number((q.maxGapMs / 1000).toPrecision(3)),
  });
  return [why, q.unfitted ? t('inl.out.unfitted') : '', t('inl.out.do')].filter(Boolean).join(' ');
}

/** An accepted pair without a result because P, N or both were left out: its logs, and the words; null for any other. */
export function leftOutPair(x: InlSession, t: TFunc, id: string): { p: LogInfo; n: LogInfo; text: string } | null {
  const pair = pairsOf(x).find((q) => q.id === id && !q.candidate);
  const [p, n] = (pair?.key.split('|') ?? []).map((k) => x.logs?.logs.find((l) => l.id === k));
  const out = x.result?.leftOut?.filter((q) => q.log === p?.id || q.log === n?.id) ?? [];
  if (!p || !n || !out.length) return null;
  return { p, n, text: t(out.length > 1 ? 'inl.out.pairBoth' : 'inl.out.pair', { p: logName(x.edit, p), n: logName(x.edit, n), name: nameIn(x, out[0].log) }) };
}

/** On the Results rail: every log left out, then the pairs that have none because of it. */
export default function LeftOut({ x }: { x: InlSession }) {
  const { t } = useI18n();
  return (
    <>
      {x.result?.leftOut?.map((q) => <p key={q.log} className={s.failed} role="status" data-testid="inl-left-out" data-log={nameIn(x, q.log)} data-why={q.why}>{leftOutText(x, t, q)}</p>)}
      {pairsOf(x).map((q) => {
        const o = leftOutPair(x, t, q.id);
        return o && <p key={q.id} className={s.muted} data-testid="inl-left-out-pair">{o.text}</p>;
      })}
    </>
  );
}
