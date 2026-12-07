import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { HandoffInfo } from '../../lib/waveforms/fftChannel';
import type { FftHandoffBuild } from '../../lib/waveforms/handoffBase';
import {
  countText,
  loadSendRange,
  needsSendChoice,
  rateText,
  saveSendRange,
  secondsPerUnit,
  sendSummaryParams,
  type SendPlan,
  type SendRange,
} from '../../lib/plotter/sendFft';
import { formatEng, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { PlotHostLink } from './usePlotHost';
import type * as FftSenderModule from './fftSender';
type SendLink = FftSenderModule.SendLink;

// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
/** The words (`plotter.send.*`, lib/ui/i18nRegister/plotterSend.ts), asked for after the first render (P5c). */
// @ts-expect-error TS2835, see above.
const loadWords = () => import('../../lib/ui/i18nRegister/plotterSend') as Promise<unknown>;
/** The sender, its store and relay worker (fftSender.ts), loaded on the first send (P5c). */
// @ts-expect-error TS2835, see above.
const loadSender = () => import('./fftSender') as Promise<typeof FftSenderModule>;

interface SendDeps {
  plotHost: PlotHostLink;
  figure: FigureConfig;
  resolvedTraces: PageTrace[];
  activeTrace: PageTrace | null;
  xUnit: string;
  pushToast: (text: string, warn?: boolean) => void;
  setParseError: (msg: string | null) => void;
}

type Range2 = [number | null, number | null];
const session = () => (typeof window === 'undefined' ? null : (() => { try { return window.sessionStorage; } catch { return null; } })());

/**
 * Send to FFT (O1 items 5 and 6): which trace (the active one, or the popover's pick), which X range (in view or the
 * whole trace, the popover's last pick kept for the session) and what reaches the FFT tool (the core's `sendPlan`:
 * samples and rate, as `fftHandoffSteps` makes them: every sample, O1d-1), in the menu item, its tooltip and the toast; the send itself
 * goes to an FFT tab already open or opens one (`FftSender`, lib/waveforms/fftChannel.ts). The plotter stays open.
 */
export function useSendFft({ plotHost, figure, resolvedTraces, activeTrace, xUnit, pushToast, setParseError }: SendDeps) {
  const { t } = useI18n();
  // The words arrive right after the first render; the File menu shows them only once it is opened.
  useEffect(() => {
    void loadWords().catch(() => undefined);
  }, []);
  const candidates = useMemo(() => resolvedTraces.filter((tr) => tr.kind === 'analog' && tr.config.visible), [resolvedTraces]);
  const zoomed = !!figure.xLim;
  const view: Range2 = figure.xLim ? [Math.min(figure.xLim[0], figure.xLim[1]), Math.max(figure.xLim[0], figure.xLim[1])] : [null, null];
  const [lo, hi] = view;
  const defaultTrace = activeTrace && candidates.includes(activeTrace) ? activeTrace : candidates[0] ?? null;
  const [savedRange, setSavedRange] = useState<SendRange>('view');
  useEffect(() => setSavedRange(loadSendRange(session())), []);
  const choose = needsSendChoice(candidates.length, zoomed);

  // The popover's pick while it is open; else the default trace and the session's range.
  const [open, setOpen] = useState(false);
  const [pickTrace, setPickTrace] = useState<string | null>(null);
  const [pickRange, setPickRange] = useState<SendRange>('view');
  const trace = open ? candidates.find((tr) => tr.config.id === pickTrace) ?? defaultTrace : defaultTrace;
  const range: SendRange = !zoomed ? 'all' : open ? pickRange : savedRange;
  const traceId = trace?.config.id ?? null;
  const datasetId = trace?.config.datasetId ?? '';
  const rangeArg = useCallback((r: SendRange): Range2 => (r === 'view' && lo !== null ? [lo, hi] : [null, null]), [lo, hi]);

  // The plan of the current choice, asked once the view has rested 120 ms (two binary searches in the core, cached).
  const [plan, setPlan] = useState<{ key: string; v: SendPlan | null } | null>(null);
  const planKey = traceId ? `${traceId}|${range === 'view' ? `${lo}|${hi}` : 'all'}|${trace?.length ?? 0}` : '';
  useEffect(() => {
    if (!traceId) return;
    let job: { cancel: () => void } | null = null;
    let live = true;
    const timer = window.setTimeout(() => {
      const j = plotHost.analyse({ kind: 'sendPlan', traceId, range: range === 'view' && lo !== null ? [lo, hi] : null }, datasetId);
      job = j;
      j.result.then((v) => live && setPlan({ key: planKey, v: v as SendPlan | null }), () => live && setPlan({ key: planKey, v: null }));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [plotHost, traceId, datasetId, range, lo, hi, planKey]);
  const shown = plan?.key === planKey ? plan.v : null;

  const fmt = formatEng;
  const name = trace?.config.label ?? '';
  const params = sendSummaryParams(name, shown, xUnit, fmt);
  const tip = (r: SendRange) => t(r === 'view' ? 'plotter.send.tipView' : 'plotter.send.tipAll', params);
  const label = !trace ? t('plotter.action.sendFft') : choose ? t('plotter.send.itemChoose') : t('plotter.send.item', { trace: name });
  const title = !trace ? t('plotter.send.noTrace') : choose ? `${tip(range)} ${t('plotter.send.tipChoose')}` : tip(range);

  const senderRef = useRef<Promise<SendLink> | null>(null);
  useEffect(
    () => () => {
      void senderRef.current?.then((l) => l.close(), () => undefined);
      senderRef.current = null;
    },
    []
  );

  const send = useCallback(
    async (id: string, r: SendRange) => {
      const tr = candidates.find((c) => c.config.id === id);
      if (!tr) return;
      // The relay worker clones the samples for the channel and IndexedDB, off this page's main thread (O1d-1).
      // Its code arrives on the first send (P5c), beside the core's copy; a failed load is asked for again next time.
      const linkP = (senderRef.current ??= loadSender().then((m) => m.makeSender()));
      linkP.catch(() => { if (senderRef.current === linkP) senderRef.current = null; });
      // Ask for an open FFT tab at once, beside the core's copy, so a new tab still opens inside the click's activation.
      const probe = linkP.then((l) => l.sender.probe());
      probe.catch(() => undefined);
      const rg = rangeArg(r);
      const [build, pl] = await Promise.all([
        plotHost.fftHandoff(id, rg, xUnit).catch((err: unknown): FftHandoffBuild => ({ ok: false, count: 0, sampleRateHz: 1, error: err instanceof Error ? err.message : String(err) })),
        plotHost.analyse({ kind: 'sendPlan', traceId: id, range: rg[0] === null ? null : rg }, tr.config.datasetId).result.catch(() => null) as Promise<SendPlan | null>,
      ]);
      if (!build.ok || !build.payload) {
        setParseError(t('plotter.send.failed', { error: build.error ?? '' }));
        return;
      }
      const rr: SendRange = rg[0] === null ? 'all' : 'view';
      const info: HandoffInfo = {
        trace: tr.config.label,
        range: rr,
        from: pl?.from ?? rg[0] ?? 0,
        to: pl?.to ?? rg[1] ?? 0,
        xUnit,
        inRange: pl?.inRange ?? build.count,
      };
      let sender: SendLink['sender'];
      try {
        sender = (await linkP).sender;
      } catch (err) {
        setParseError(t('plotter.send.failed', { error: err instanceof Error ? err.message : String(err) }));
        return;
      }
      const outcome = await sender.send({ ...build.payload, info }, probe);
      if (outcome === 'blocked') {
        pushToast(t('plotter.send.blocked'), true);
        return;
      }
      const p = {
        trace: tr.config.label,
        range: t(rr === 'view' ? 'plotter.send.viewShort' : 'plotter.send.allShort'),
        // Every sample (O1d-1) unless the payload says it was reduced.
        samples: build.payload.reduction.kind === 'none' ? t('plotter.send.every', { n: countText(build.count) }) : countText(build.count),
        // The payload's rate is in Hz on a time axis (buildFftHandoff converts), else per X unit.
        rate: rateText(build.sampleRateHz * (secondsPerUnit(xUnit) ?? 1), xUnit, fmt),
      };
      pushToast(t(outcome === 'tab' ? 'plotter.send.sentTab' : 'plotter.send.sentNew', p));
    },
    [candidates, rangeArg, plotHost, xUnit, setParseError, pushToast, t, fmt]
  );

  /** The menu item: sends at once when the choice is obvious, else opens the popover on the current choice. */
  const request = useCallback(() => {
    if (!defaultTrace) return;
    if (!choose) {
      void send(defaultTrace.config.id, 'all');
      return;
    }
    setPickTrace(defaultTrace.config.id);
    setPickRange(zoomed ? savedRange : 'all');
    setOpen(true);
  }, [defaultTrace, choose, send, zoomed, savedRange]);

  /** The popover's Send: keeps the range for the session. */
  const confirm = useCallback(() => {
    if (!trace) return;
    setOpen(false);
    if (zoomed) {
      setSavedRange(range);
      saveSendRange(session(), range);
    }
    void send(trace.config.id, range);
  }, [trace, zoomed, range, send]);

  return {
    canSend: !!trace,
    choose,
    label,
    title,
    open,
    close: () => setOpen(false),
    request,
    confirm,
    candidates,
    zoomed,
    trace,
    range,
    plan: shown,
    planReady: plan?.key === planKey,
    params,
    setPickTrace,
    setPickRange,
  };
}

export type SendFft = ReturnType<typeof useSendFft>;
