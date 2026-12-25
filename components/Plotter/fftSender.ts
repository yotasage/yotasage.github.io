/**
 * Send to FFT's sender (O1b, O1d-1): the tab protocol (lib/waveforms/fftChannel.ts), the IndexedDB store and the relay
 * worker, and what a send delivers (the payload's info and the toast), loaded by useSendFft.ts with `await import` on the
 * first send, so they stay out of the first load (P5c).
 */
import { countText, rateText, secondsPerUnit, type SendPlan, type SendRange } from '../../lib/plotter/sendFft';
import type { TFunc } from '../../lib/ui/i18n';
import { FftSender, type HandoffInfo } from '../../lib/waveforms/fftChannel';
import type { FftHandoffBuild } from '../../lib/waveforms/handoffBase';
import { putHandoff } from '../../lib/waveforms/handoffStore';
import { spawnRelay } from '../../lib/waveforms/relaySpawn';
import { waits } from '../../lib/plotter/waits';

export interface SendLink {
  sender: FftSender;
  close(): void;
}

/** The sender with its relay worker; `close` ends both. */
export function makeSender(): SendLink {
  const relay = spawnRelay();
  const sender = new FftSender({ open: (url, target) => window.open(url, target), store: putHandoff, carrier: relay });
  return {
    sender,
    close() {
      sender.close();
      relay?.close();
    },
  };
}

/** What a send delivers once the data core has built it (useSendFft.ts asks for both at the click). */
export interface Delivery {
  build: FftHandoffBuild;
  plan: SendPlan | null;
  probe: Promise<string | null>;
  trace: string;
  range: SendRange;
  span: [number | null, number | null];
  xUnit: string;
  t: TFunc;
  fmt: (v: number, unit: string) => string;
  pushToast: (text: string, warn?: boolean) => void;
  setParseError: (msg: string | null) => void;
  /** O1e: the FFT tool replaces the dataset it received last (else it adds one). */
  replace?: boolean;
}

const SHORT: Record<SendRange, 'plotter.send.viewShort' | 'plotter.send.allShort' | 'plotter.send.abShort' | 'plotter.send.typedShort'> = {
  view: 'plotter.send.viewShort',
  all: 'plotter.send.allShort',
  ab: 'plotter.send.abShort',
  typed: 'plotter.send.typedShort',
};

/** Sends the built payload with what it is (trace, range, samples) to the FFT tab the probe found, else a new one, and says so. */
export async function deliver(link: SendLink, d: Delivery): Promise<void> {
  const { build, plan: pl, span: rg, xUnit, t } = d;
  if (!build.ok || !build.payload) {
    // BL766: the reason in the visitor's language; a failure without a code (an error of the core) as it says it.
    const key = `plotter.send.why.${build.why?.code}`;
    const said = build.why ? t(key as Parameters<TFunc>[0], build.why.params) : key;
    d.setParseError(t('plotter.send.failed', { error: said === key ? (build.error ?? '') : said }));
    return;
  }
  // O1e: several traces are named as the payload names them ("CH1, CH2" or "CH1 − CH2").
  const trace = build.payload.more?.length ? build.payload.sourceLabel : d.trace;
  const info: HandoffInfo = {
    trace,
    range: d.range,
    from: pl?.from ?? rg[0] ?? 0,
    to: pl?.to ?? rg[1] ?? 0,
    xUnit,
    inRange: pl?.inRange ?? build.count,
  };
  // O3c: "Sending C3 to the open FFT tab…" until that tab acks, else "Opening the FFT tool with C3…" until the new tab
  // has taken the send (or TAKEN_MS; the toast comes as the tab opens, as before).
  const tab = await d.probe.catch(() => null);
  const w = waits.begin({ kind: tab ? 'sendFftTab' : 'sendFftOpen', trace });
  let outcome: Awaited<ReturnType<typeof link.sender.send>>;
  try {
    outcome = await link.sender.send({ ...build.payload, info, replace: !!d.replace }, d.probe);
  } catch (err) {
    w.end();
    throw err;
  }
  if (outcome === 'opened') void link.sender.taken().finally(() => w.end());
  else w.end();
  if (outcome === 'blocked') {
    d.pushToast(t('plotter.send.blocked'), true);
    return;
  }
  const p = {
    trace,
    range: t(SHORT[d.range]),
    // Every sample (O1d-1) unless the payload says it was reduced.
    samples: build.payload.reduction.kind === 'none' ? t('plotter.send.every', { n: countText(build.count) }) : countText(build.count),
    // The payload's rate is in Hz on a time axis (buildFftHandoff converts), else per X unit.
    rate: rateText(build.sampleRateHz * (secondsPerUnit(xUnit) ?? 1), xUnit, d.fmt),
  };
  d.pushToast(t(outcome === 'tab' ? 'plotter.send.sentTab' : 'plotter.send.sentNew', p));
}
