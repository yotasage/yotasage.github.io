import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { FftSender, type HandoffInfo } from '../../lib/waveforms/fftChannel';
import { putHandoff } from '../../lib/waveforms/handoffStore';
import { spawnRelay } from '../../lib/waveforms/relaySpawn';
import type { FftHandoffBuild } from '../../lib/waveforms/handoff';
import {
  checkSendChoice,
  countText,
  DEFAULT_SEND_CHOICE,
  loadSendChoice,
  rateText,
  saveSendChoice,
  secondsPerUnit,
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
const session = () => (typeof window === 'undefined' ? null : (() => { try { return window.sessionStorage; } catch { return null; } })());
const SHORT: Record<SendRange, 'plotter.send.viewShort' | 'plotter.send.allShort' | 'plotter.send.abShort' | 'plotter.send.typedShort'> = {
  view: 'plotter.send.viewShort',
  all: 'plotter.send.allShort',
  ab: 'plotter.send.abShort',
  typed: 'plotter.send.typedShort',
};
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
function useSendPlan(plotHost: PlotHostLink, trace: PageTrace | null, span: Span, reduceTo: number | null, rate: number | null, on: boolean) {
  const [plan, setPlan] = useState<{ key: string; v: SendPlan | null } | null>(null);
  const traceId = on ? trace?.config.id ?? null : null;
  const datasetId = trace?.config.datasetId ?? '';
  const [lo, hi] = span;
  const key = traceId ? `${traceId}|${lo}|${hi}|${reduceTo}|${rate}|${trace?.length ?? 0}` : '';
  useEffect(() => {
    if (!traceId) return;
    let job: { cancel: () => void } | null = null;
    let live = true;
    const timer = window.setTimeout(() => {
      const send = reduceTo !== null || rate !== null ? { reduceTo, rate } : undefined;
      const j = plotHost.analyse({ kind: 'sendPlan', traceId, range: lo === null && hi === null ? null : [lo, hi], params: send ? { send } : undefined }, datasetId);
      job = j;
      j.result.then((v) => live && setPlan({ key, v: v as SendPlan | null }), () => live && setPlan({ key, v: null }));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [plotHost, traceId, datasetId, lo, hi, reduceTo, rate, key]);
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
  const draftTrace = candidates.find((tr) => tr.config.id === draftTraceId) ?? defaultTrace;
  const checked = useMemo(() => checkSendChoice(draft, ctx), [draft, ctx]);
  const draftPlan = useSendPlan(plotHost, draftTrace, checked.span, checked.reduceTo, checked.resampleRate, open);
  // The draft's every-sample plan: the average rate the rate field offers and the count a reduction starts from.
  const basePlan = useSendPlan(plotHost, draftTrace, checked.span, null, null, open);

  const name = defaultTrace?.config.label ?? '';
  const quickParams = sendSummaryParams(name, quickPlan.plan, xUnit, fmt);
  const quickLabel = defaultTrace ? t('plotter.send.quick', { trace: name }) : t('plotter.send.quickNone');
  const quickTitle = defaultTrace ? t(TIP[quickSend.range], quickParams) : t('plotter.send.noTrace');
  const advancedTitle = defaultTrace ? t('plotter.send.tipAdvanced') : t('plotter.send.noTrace');

  const senderRef = useRef<FftSender | null>(null);
  const relayRef = useRef<ReturnType<typeof spawnRelay>>(null);
  useEffect(
    () => () => {
      senderRef.current?.close();
      relayRef.current?.close();
    },
    []
  );

  const send = useCallback(
    async (tr: PageTrace, c: CheckedSend) => {
      // The relay worker clones the samples for the channel and IndexedDB, off this page's main thread (O1d-1).
      if (!senderRef.current) {
        relayRef.current = spawnRelay();
        senderRef.current = new FftSender({ open: (url, target) => window.open(url, target), store: putHandoff, carrier: relayRef.current });
      }
      const sender = senderRef.current;
      // Ask for an open FFT tab at once, beside the core's copy, so a new tab still opens inside the click's activation.
      const probe = sender.probe();
      const id = tr.config.id;
      const rg = c.span;
      const opts = c.reduceTo !== null || c.resampleRate !== null ? { send: { reduceTo: c.reduceTo, rate: c.resampleRate } } : undefined;
      const [build, pl] = await Promise.all([
        plotHost.fftHandoff(id, rg, xUnit, c.reduceTo, c.resampleRate).catch((err: unknown): FftHandoffBuild => ({ ok: false, count: 0, sampleRateHz: 1, error: err instanceof Error ? err.message : String(err) })),
        plotHost.analyse({ kind: 'sendPlan', traceId: id, range: rg[0] === null && rg[1] === null ? null : rg, params: opts }, tr.config.datasetId).result.catch(() => null) as Promise<SendPlan | null>,
      ]);
      if (!build.ok || !build.payload) {
        setParseError(t('plotter.send.failed', { error: build.error ?? '' }));
        return;
      }
      const info: HandoffInfo = {
        trace: tr.config.label,
        range: c.range,
        from: pl?.from ?? rg[0] ?? 0,
        to: pl?.to ?? rg[1] ?? 0,
        xUnit,
        inRange: pl?.inRange ?? build.count,
      };
      const outcome = await sender.send({ ...build.payload, info }, probe);
      if (outcome === 'blocked') {
        pushToast(t('plotter.send.blocked'), true);
        return;
      }
      const p = {
        trace: tr.config.label,
        range: t(SHORT[c.range]),
        // Every sample (O1d-1) unless the payload says it was reduced.
        samples: build.payload.reduction.kind === 'none' ? t('plotter.send.every', { n: countText(build.count) }) : countText(build.count),
        // The payload's rate is in Hz on a time axis (buildFftHandoff converts), else per X unit.
        rate: rateText(build.sampleRateHz * (secondsPerUnit(xUnit) ?? 1), xUnit, fmt),
      };
      pushToast(t(outcome === 'tab' ? 'plotter.send.sentTab' : 'plotter.send.sentNew', p));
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
    void send(draftTrace, checked);
  }, [draftTrace, checked, draft, send]);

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
