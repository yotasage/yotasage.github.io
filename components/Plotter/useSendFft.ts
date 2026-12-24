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
import { sendName, sendRunOf, sendRunsAgree } from '../../lib/plotter/sendRuns';
import { isFamily } from '../../lib/plotter/sweepView';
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

/** The plan's options in the job's key (nothing to say: none). */
function sendOptions(reduceTo: number | null, rate: number | null, others: readonly string[], run?: number) {
  if (!others.length && reduceTo === null && rate === null && run === undefined) return undefined;
  return { reduceTo, rate, ...(others.length ? { others: others.slice() } : {}), ...(run === undefined ? {} : { run }) };
}

/**
 * The core's plan of a send (`sendPlan`: samples, rate, ends, bytes), asked once the inputs have rested 120 ms (two
 * binary searches in the core, cached by the key); `ready` once the plan of the current inputs is in.
 */
function useSendPlan(plotHost: PlotHostLink, trace: PageTrace | null, span: Span, reduceTo: number | null, rate: number | null, on: boolean, others: readonly string[] = NONE, run?: number) {
  const [plan, setPlan] = useState<{ key: string; v: SendPlan | null } | null>(null);
  const traceId = on ? trace?.config.id ?? null : null;
  const datasetId = trace?.config.datasetId ?? '';
  const [lo, hi] = span;
  const ot = others.join('');
  const key = traceId ? `${traceId}|${lo}|${hi}|${reduceTo}|${rate}|${trace?.length ?? 0}|${ot}|${run ?? ''}` : '';
  useEffect(() => {
    if (!traceId) return;
    let job: { cancel: () => void } | null = null;
    let live = true;
    const timer = window.setTimeout(() => {
      const send = sendOptions(reduceTo, rate, ot ? ot.split('') : NONE, run);
      const j = plotHost.analyse({ kind: 'sendPlan', traceId, range: lo === null && hi === null ? null : [lo, hi], params: send ? { send } : undefined }, datasetId);
      job = j;
      j.result.then((v) => live && setPlan({ key, v: v as SendPlan | null }), () => live && setPlan({ key, v: null }));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [plotHost, traceId, datasetId, lo, hi, reduceTo, rate, ot, run, key]);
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
  // BL758: of a family one run is sent: the one chosen in the dialog for its file, else the first shown.
  const [runPicks, setRunPicks] = useState<Readonly<Record<string, number>>>({});
  const runOf = useCallback((...trs: readonly (PageTrace | null | undefined)[]): number | undefined => {
    const f = trs.find((tr) => tr && isFamily(tr.sweep));
    return f?.sweep ? sendRunOf(f.sweep, f.config.sweepView, runPicks[f.config.datasetId]) : undefined;
  }, [runPicks]);
  const nameOf = useCallback((tr: PageTrace) => sendName(tr.config.label, tr.sweep, runOf(tr) ?? 0), [runOf]);
  const quickPlan = useSendPlan(plotHost, defaultTrace, quickSend.span, null, null, true, NONE, runOf(defaultTrace));

  // The Advanced dialog's draft while it is open.
  const [open, setOpen] = useState(false);
  // O3c: the dialog's send while it is prepared, and whether the last one was cancelled.
  const [sending, setSending] = useState(false);
  const [sendCancelled, setSendCancelled] = useState(false);
  const [draft, setDraft] = useState<SendChoice>(DEFAULT_SEND_CHOICE);
  const [draftTraceId, setDraftTraceId] = useState<string | null>(null);
  const [multi, setMulti] = useState<SendMulti>({ mode: 'one', ids: [], replace: false });
  // O1e: several traces or a pair: the first (P) is the time base, the others go as columns (only visible analog ones).
  const multiIds = useMemo(() => (multi.mode === 'one' ? NONE : multi.ids.filter((id) => candidates.some((tr) => tr.config.id === id))), [multi, candidates]);
  const draftTrace = candidates.find((tr) => tr.config.id === (multiIds[0] ?? draftTraceId)) ?? defaultTrace;
  const others = multiIds.length > 1 ? multiIds.slice(1) : NONE;
  const sentTraces = [draftTrace, ...others.map((id) => candidates.find((tr) => tr.config.id === id))];
  const family = sentTraces.find((tr) => tr && isFamily(tr.sweep)) ?? null;
  const draftRun = runOf(family);
  const runsAgree = sendRunsAgree(sentTraces.map((tr) => tr?.sweep));
  const checked = useMemo(() => checkSendChoice(draft, ctx), [draft, ctx]);
  const draftPlan = useSendPlan(plotHost, draftTrace, checked.span, checked.reduceTo, checked.resampleRate, open, others, draftRun);
  // The draft's every-sample plan: the average rate the rate field offers and the count a reduction starts from.
  const basePlan = useSendPlan(plotHost, draftTrace, checked.span, null, null, open, others, draftRun);

  const name = defaultTrace ? nameOf(defaultTrace) : '';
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

  /** O3c: how a send ended: sent (or a failure said in the error line), or cancelled by the visitor while it was prepared. */
  const send = useCallback(
    async (tr: PageTrace, c: CheckedSend, more: readonly string[] = NONE, pair = false, replace = false, samples?: number, run?: number): Promise<'done' | 'cancelled'> => {
      // The relay worker clones the samples for the channel and IndexedDB, off this page's main thread (O1d-1).
      // Its code arrives on the first send (P5c), beside the core's copy; a failed load is asked for again next time.
      const linkP = (senderRef.current ??= loadSender().then((m) => m.makeSender()));
      linkP.catch(() => { if (senderRef.current === linkP) senderRef.current = null; });
      // Ask for an open FFT tab at once, beside the core's copy, so a new tab still opens inside the click's activation.
      const probe = linkP.then((l) => l.sender.probe());
      probe.catch(() => undefined);
      const id = tr.config.id;
      const rg = c.span;
      const o = sendOptions(c.reduceTo, c.resampleRate, more, run);
      const opts = o ? { send: o } : undefined;
      // O3c: the core's copy is the wait "Preparing C3 for the FFT tool (N samples)" (cancellable from the status line
      // and the Advanced dialog); a cancelled send stops there and says so.
      let cancelled = false;
      const [build, pl] = await Promise.all([
        plotHost.fftHandoff(id, rg, xUnit, c.reduceTo, c.resampleRate, more.slice(), pair, samples, run).catch((err: unknown): FftHandoffBuild => {
          if ((err as { code?: string }).code === 'cancelled') cancelled = true;
          return { ok: false, count: 0, sampleRateHz: 1, error: err instanceof Error ? err.message : String(err) };
        }),
        plotHost.analyse({ kind: 'sendPlan', traceId: id, range: rg[0] === null && rg[1] === null ? null : rg, params: opts }, tr.config.datasetId).result.catch(() => null) as Promise<SendPlan | null>,
      ]);
      if (cancelled) {
        pushToast(t('plotter.send.cancelled'));
        return 'cancelled';
      }
      let link: SendLink;
      try {
        link = await linkP;
      } catch (err) {
        setParseError(t('plotter.send.failed', { error: err instanceof Error ? err.message : String(err) }));
        return 'done';
      }
      // The rest (the payload's info, the send, the toast) is in fftSender.ts, loaded with the sender (P5c).
      await (await loadSender()).deliver(link, { build, plan: pl, probe, trace: sendName(tr.config.label, tr.sweep, run ?? 0), range: c.range, span: rg, xUnit, t, fmt, pushToast, setParseError, replace });
      return 'done';
    },
    [plotHost, xUnit, setParseError, pushToast, t, fmt]
  );

  const pick = useCallback((traceId?: string | null) => (traceId ? candidates.find((tr) => tr.config.id === traceId) : undefined) ?? defaultTrace, [candidates, defaultTrace]);

  /** Quick send (the key `Q`, the toolbar, menus, palette): no questions; false when there is nothing to send. */
  const quick = useCallback(
    (traceId?: string | null): boolean => {
      const tr = pick(traceId);
      if (!tr) return false;
      // The plan's count names the wait when it is the trace's own (the Quick item's plan).
      void send(tr, quickSend, NONE, false, false, tr === defaultTrace ? quickPlan.plan?.sent : undefined, runOf(tr));
      return true;
    },
    [pick, send, quickSend, defaultTrace, quickPlan.plan, runOf]
  );

  /** Opens the Advanced dialog on the session's choices and the given (else the active) trace. */
  const openAdvanced = useCallback(
    (traceId?: string | null): boolean => {
      const tr = pick(traceId);
      if (!tr) return false;
      setDraftTraceId(tr.config.id);
      setDraft(choice);
      setSendCancelled(false);
      setOpen(true);
      return true;
    },
    [pick, choice]
  );

  /**
   * The dialog's Send: keeps the choices for the session, then sends. O3c: the dialog stays open while the send is
   * prepared, with its busy note and Cancel (a short one shows nothing), and closes once it is sent; cancelled, it
   * stays open and says so.
   */
  const confirm = useCallback(() => {
    if (!draftTrace || !checked.ok || !runsAgree || sending) return;
    setChoice(draft);
    saveSendChoice(session(), draft);
    setSending(true);
    setSendCancelled(false);
    void send(draftTrace, checked, others, multi.mode === 'pair', multi.replace, draftPlan.plan?.sent, draftRun).then(
      (r) => {
        setSending(false);
        if (r === 'cancelled') setSendCancelled(true);
        else setOpen(false);
      },
      () => {
        setSending(false);
        setOpen(false);
      }
    );
  }, [draftTrace, checked, draft, send, others, multi, sending, draftPlan.plan, draftRun, runsAgree]);

  /** The Quick item's words for a trace (the context menu's trace under the pointer), else for the active one. */
  const quickLabelFor = useCallback(
    (traceId?: string | null) => {
      const tr = pick(traceId);
      return tr ? t('plotter.send.quick', { trace: nameOf(tr) }) : t('plotter.send.quickNone');
    },
    [pick, t, nameOf]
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
    /** O3c: the dialog's send is being prepared; the last one was cancelled. */
    sending,
    sendCancelled,
    close: useCallback(() => setOpen(false), []),
    confirm,
    candidates,
    trace: draftTrace,
    setTraceId: setDraftTraceId,
    /** BL758: the family among the traces sent (its runs are offered), the run sent, and whether every family has those runs. */
    family,
    run: draftRun,
    setRun: useCallback((datasetId: string, k: number) => setRunPicks((p) => ({ ...p, [datasetId]: k })), []),
    runsAgree,
    nameOf,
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
