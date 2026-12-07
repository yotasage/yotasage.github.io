import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { FftHandoffBuild } from '../../lib/waveforms/handoffBase';
import {
  checkSendChoice,
  DEFAULT_SEND_CHOICE,
  loadSendChoice,
  saveSendChoice,
  sendSummaryParams,
  type CheckedSend,
  type SendChoice,
  type SendContext,
  type SendPlan,
  type SendRange,
} from '../../lib/plotter/sendFft';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { PlotHostLink } from './usePlotHost';
import type * as FftSenderModule from './fftSender';
type SendLink = FftSenderModule.SendLink;

// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
/** The words of the dialog, toasts and errors (`plotter.send.*`, lib/ui/i18nRegister/plotterSend.ts), asked for after the
 *  first render (P5c); the toolbar's are in plotterToolbar.ts, on the page. */
// @ts-expect-error TS2835, see above.
const loadWords = () => import('../../lib/ui/i18nRegister/plotterSend') as Promise<unknown>;
/** The sender, its store and relay worker (fftSender.ts), loaded on the first send (P5c). */
// @ts-expect-error TS2835, see above.
const loadSender = () => import('./fftSender') as Promise<typeof FftSenderModule>;

interface SendDeps {
  plotHost: PlotHostLink;
  figure: FigureConfig;
  cursors: CursorState;
  resolvedTraces: PageTrace[];
  activeTrace: PageTrace | null;
  xUnit: string;
  pushToast: (text: string, warn?: boolean) => void;
  setParseError: (msg: string | null) => void;
}

type Span = [number | null, number | null];

/**
 * O1e, the Advanced dialog's other choices: one trace, several (`ids` in order, the first the time base) or a
 * differential pair (`ids` = [P, N]); `replace`: the FFT tool replaces its last received dataset (kept for the
 * session by the dialog).
 */
export interface SendMulti {
  mode: 'one' | 'several' | 'pair';
  ids: string[];
  replace: boolean;
}
const NONE: readonly string[] = [];
const session = () => (typeof window === 'undefined' ? null : (() => { try { return window.sessionStorage; } catch { return null; } })());
const TIP: Record<SendRange, 'plotter.send.tipView' | 'plotter.send.tipAll' | 'plotter.send.tipAb' | 'plotter.send.tipTyped'> = {
  view: 'plotter.send.tipView',
  all: 'plotter.send.tipAll',
  ab: 'plotter.send.tipAb',
  typed: 'plotter.send.tipTyped',
};

/**
 * The core's plan of a send (`sendPlan`: samples, rate, ends, bytes), asked once the inputs have rested 120 ms (two
 * binary searches in the core, cached by the key); `ready` once the plan of the current inputs is in.
 */
function useSendPlan(plotHost: PlotHostLink, trace: PageTrace | null, span: Span, reduceTo: number | null, rate: number | null, on: boolean, others: readonly string[] = NONE) {
  const [plan, setPlan] = useState<{ key: string; v: SendPlan | null } | null>(null);
  const traceId = on ? trace?.config.id ?? null : null;
  const datasetId = trace?.config.datasetId ?? '';
  const [lo, hi] = span;
  const ot = others.join('');
  const key = traceId ? `${traceId}|${lo}|${hi}|${reduceTo}|${rate}|${trace?.length ?? 0}|${ot}` : '';
  useEffect(() => {
    if (!traceId) return;
    let job: { cancel: () => void } | null = null;
    let live = true;
    const timer = window.setTimeout(() => {
      const send = ot ? { reduceTo, rate, others: ot.split('') } : reduceTo !== null || rate !== null ? { reduceTo, rate } : undefined;
      const j = plotHost.analyse({ kind: 'sendPlan', traceId, range: lo === null && hi === null ? null : [lo, hi], params: send ? { send } : undefined }, datasetId);
      job = j;
      j.result.then((v) => live && setPlan({ key, v: v as SendPlan | null }), () => live && setPlan({ key, v: null }));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [plotHost, traceId, datasetId, lo, hi, reduceTo, rate, ot, key]);
  return { plan: plan?.key === key ? plan.v : null, ready: plan?.key === key };
}

/**
 * Send to FFT (O1 items 5–8). **Quick** (`quick`) sends at once: the active trace (or the one right-clicked), the range
 * last chosen (the session's; the X range in view by default), every sample at the average rate. **Advanced**
 * (`openAdvanced`) opens the dialog (SendFftDialog.tsx) on the session's choices, checked by `checkSendChoice` with the
 * core's `sendPlan` as a live summary; its Send keeps the choices for the session. The send goes to an FFT tab
 * already open or opens one (`FftSender`, lib/waveforms/fftChannel.ts); the plotter stays open.
 */
export function useSendFft({ plotHost, figure, cursors, resolvedTraces, activeTrace, xUnit, pushToast, setParseError }: SendDeps) {
  const { t } = useI18n();
  // The send's other words arrive right after the first render; they show only in the dialog, menus and toasts.
  useEffect(() => {
    void loadWords().catch(() => undefined);
  }, []);
  const fmt = formatEng;
  const candidates = useMemo(() => resolvedTraces.filter((tr) => tr.kind === 'analog' && tr.config.visible), [resolvedTraces]);
  const defaultTrace = activeTrace && candidates.includes(activeTrace) ? activeTrace : candidates[0] ?? null;
  const xl = figure.xLim;
  const v0 = xl ? Math.min(xl[0], xl[1]) : null;
  const v1 = xl ? Math.max(xl[0], xl[1]) : null;
  const abOn = cursors.enabled && Number.isFinite(cursors.a) && Number.isFinite(cursors.b) && cursors.a !== cursors.b;
  const ca = abOn ? Math.min(cursors.a, cursors.b) : null;
  const cb = abOn ? Math.max(cursors.a, cursors.b) : null;
  const ctx: SendContext = useMemo(
    () => ({ view: v0 !== null && v1 !== null ? [v0, v1] : null, cursors: ca !== null && cb !== null ? [ca, cb] : null, xUnit }),
    [v0, v1, ca, cb, xUnit]
  );

  // The session's choices (the Advanced dialog's last Send; Quick uses its range).
  const [choice, setChoice] = useState<SendChoice>(DEFAULT_SEND_CHOICE);
  useEffect(() => setChoice(loadSendChoice(session())), []);
  const quickSend = useMemo(() => checkSendChoice(choice, ctx, true), [choice, ctx]);
  const quickPlan = useSendPlan(plotHost, defaultTrace, quickSend.span, null, null, true);

  // The Advanced dialog's draft while it is open.
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SendChoice>(DEFAULT_SEND_CHOICE);
  const [draftTraceId, setDraftTraceId] = useState<string | null>(null);
  const [multi, setMulti] = useState<SendMulti>({ mode: 'one', ids: [], replace: false });
  // O1e: several traces or a pair: the first (P) is the time base, the others go as columns (only visible analog ones).
  const multiIds = useMemo(() => (multi.mode === 'one' ? NONE : multi.ids.filter((id) => candidates.some((tr) => tr.config.id === id))), [multi, candidates]);
  const draftTrace = candidates.find((tr) => tr.config.id === (multiIds[0] ?? draftTraceId)) ?? defaultTrace;
  const others = multiIds.length > 1 ? multiIds.slice(1) : NONE;
  const checked = useMemo(() => checkSendChoice(draft, ctx), [draft, ctx]);
  const draftPlan = useSendPlan(plotHost, draftTrace, checked.span, checked.reduceTo, checked.resampleRate, open, others);
  // The draft's every-sample plan: the average rate the rate field offers and the count a reduction starts from.
  const basePlan = useSendPlan(plotHost, draftTrace, checked.span, null, null, open, others);

  const name = defaultTrace?.config.label ?? '';
  const quickParams = sendSummaryParams(name, quickPlan.plan, xUnit, fmt);
  const quickLabel = defaultTrace ? t('plotter.send.quick', { trace: name }) : t('plotter.send.quickNone');
  const quickTitle = defaultTrace ? t(TIP[quickSend.range], quickParams) : t('plotter.send.noTrace');
  const advancedTitle = defaultTrace ? t('plotter.send.tipAdvanced') : t('plotter.send.noTrace');

  const senderRef = useRef<Promise<SendLink> | null>(null);
  useEffect(
    () => () => {
      void senderRef.current?.then((l) => l.close(), () => undefined);
      senderRef.current = null;
    },
    []
  );

  const send = useCallback(
    async (tr: PageTrace, c: CheckedSend, more: readonly string[] = NONE, pair = false, replace = false) => {
      // The relay worker clones the samples for the channel and IndexedDB, off this page's main thread (O1d-1).
      // Its code arrives on the first send (P5c), beside the core's copy; a failed load is asked for again next time.
      const linkP = (senderRef.current ??= loadSender().then((m) => m.makeSender()));
      linkP.catch(() => { if (senderRef.current === linkP) senderRef.current = null; });
      // Ask for an open FFT tab at once, beside the core's copy, so a new tab still opens inside the click's activation.
      const probe = linkP.then((l) => l.sender.probe());
      probe.catch(() => undefined);
      const id = tr.config.id;
      const rg = c.span;
      const opts = more.length ? { send: { reduceTo: c.reduceTo, rate: c.resampleRate, others: more.slice() } } : c.reduceTo !== null || c.resampleRate !== null ? { send: { reduceTo: c.reduceTo, rate: c.resampleRate } } : undefined;
      const [build, pl] = await Promise.all([
        plotHost.fftHandoff(id, rg, xUnit, c.reduceTo, c.resampleRate, more.slice(), pair).catch((err: unknown): FftHandoffBuild => ({ ok: false, count: 0, sampleRateHz: 1, error: err instanceof Error ? err.message : String(err) })),
        plotHost.analyse({ kind: 'sendPlan', traceId: id, range: rg[0] === null && rg[1] === null ? null : rg, params: opts }, tr.config.datasetId).result.catch(() => null) as Promise<SendPlan | null>,
      ]);
      let link: SendLink;
      try {
        link = await linkP;
      } catch (err) {
        setParseError(t('plotter.send.failed', { error: err instanceof Error ? err.message : String(err) }));
        return;
      }
      // The rest (the payload's info, the send, the toast) is in fftSender.ts, loaded with the sender (P5c).
      await (await loadSender()).deliver(link, { build, plan: pl, probe, trace: tr.config.label, range: c.range, span: rg, xUnit, t, fmt, pushToast, setParseError, replace });
    },
    [plotHost, xUnit, setParseError, pushToast, t, fmt]
  );

  const pick = useCallback((traceId?: string | null) => (traceId ? candidates.find((tr) => tr.config.id === traceId) : undefined) ?? defaultTrace, [candidates, defaultTrace]);

  /** Quick send (the key `Q`, the toolbar, menus, palette): no questions; false when there is nothing to send. */
  const quick = useCallback(
    (traceId?: string | null): boolean => {
      const tr = pick(traceId);
      if (!tr) return false;
      void send(tr, quickSend);
      return true;
    },
    [pick, send, quickSend]
  );

  /** Opens the Advanced dialog on the session's choices and the given (else the active) trace. */
  const openAdvanced = useCallback(
    (traceId?: string | null): boolean => {
      const tr = pick(traceId);
      if (!tr) return false;
      setDraftTraceId(tr.config.id);
      setDraft(choice);
      setOpen(true);
      return true;
    },
    [pick, choice]
  );

  /** The dialog's Send: keeps the choices for the session, then sends. */
  const confirm = useCallback(() => {
    if (!draftTrace || !checked.ok) return;
    setOpen(false);
    setChoice(draft);
    saveSendChoice(session(), draft);
    void send(draftTrace, checked, others, multi.mode === 'pair', multi.replace);
  }, [draftTrace, checked, draft, send, others, multi]);

  /** The Quick item's words for a trace (the context menu's trace under the pointer), else for the active one. */
  const quickLabelFor = useCallback(
    (traceId?: string | null) => {
      const tr = pick(traceId);
      return tr ? t('plotter.send.quick', { trace: tr.config.label }) : t('plotter.send.quickNone');
    },
    [pick, t]
  );

  return {
    canSend: !!defaultTrace,
    quickLabel,
    quickLabelFor,
    quickTitle,
    advancedTitle,
    quick,
    openAdvanced,
    /** The dialog. */
    open,
    close: useCallback(() => setOpen(false), []),
    confirm,
    candidates,
    trace: draftTrace,
    setTraceId: setDraftTraceId,
    multi,
    setMulti,
    multiOk: multi.mode === 'one' || (multiIds.length >= 2 && (multi.mode !== 'pair' || multiIds[0] !== multiIds[1])),
    draft,
    edit: useCallback((patch: Partial<SendChoice>) => setDraft((d) => ({ ...d, ...patch })), []),
    checked,
    plan: draftPlan.plan,
    planReady: draftPlan.ready,
    basePlan: basePlan.plan,
    hasView: ctx.view !== null,
    hasAb: ctx.cursors !== null,
    xUnit,
  };
}

export type SendFft = ReturnType<typeof useSendFft>;
