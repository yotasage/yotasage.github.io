// The generic probes made from the browser's own objects, for a page and for a worker. Making them reads the globals
// (feature-detected; a missing one becomes an `unavailable` line when the probe starts) and does nothing else: no
// listener and no timer until the recorder starts a probe for a ticked category.
//
// Page: lag (with the page's visibility), page, computer (CPU pressure, battery, heap), environment (with the screen),
// errors, idle (given the detector the visitor allowed). Worker: lag, clocks, other tabs, errors. A tool can pick
// others: every probe class is exported.

import type { DetailValue } from '../format';
import type { DebugProbe } from '../host';
import { ClocksProbe } from './clocks';
import { ComputerProbe, type BatteryLike, type HeapLike, type PressureObserverCtor } from './computer';
import { EnvironmentProbe, type NavigatorLike } from './environment';
import { ErrorsProbe } from './errors';
import { IdleProbe, type IdleDetectorLike } from './idle';
import { LagProbe } from './lag';
import { OtherTabsProbe, type LocksLike } from './otherTabs';
import { PageProbe } from './page';
import type { ListenerTarget } from './types';

export { ClocksProbe, ComputerProbe, EnvironmentProbe, ErrorsProbe, IdleProbe, LagProbe, OtherTabsProbe, PageProbe };

interface Globals {
  document?: Document;
  window?: Window;
  navigator?: NavigatorLike & { getBattery?: () => Promise<BatteryLike>; locks?: LocksLike };
  performance?: { memory?: HeapLike };
  PressureObserver?: PressureObserverCtor;
  screen?: { width: number; height: number; availWidth?: number; availHeight?: number; colorDepth?: number };
  devicePixelRatio?: number;
  addEventListener?: unknown;
}

function timeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export interface PageProbesOptions {
  source?: string;
  /** An IdleDetector the visitor allowed at a click, or null. */
  idle?: IdleDetectorLike | null;
  /** Added to the environment line: the page's commit, the tool's settings. */
  extra?: Readonly<Record<string, DetailValue>>;
}

export function pageProbes(opts: PageProbesOptions = {}): DebugProbe[] {
  const g = globalThis as unknown as Globals;
  const source = opts.source ?? 'page';
  const doc = g.document ?? null;
  const win = g.window ?? null;
  const nav = g.navigator ?? null;
  const perf = g.performance;
  return [
    new LagProbe({ source, hidden: doc === null ? undefined : () => doc.visibilityState === 'hidden' }),
    new PageProbe({ source, doc, win }),
    new ComputerProbe({
      source,
      pressure: typeof g.PressureObserver === 'function' ? g.PressureObserver : null,
      getBattery: nav !== null && typeof nav.getBattery === 'function' ? () => nav.getBattery!() : null,
      memory: perf !== undefined && perf.memory !== undefined ? () => perf.memory : null,
    }),
    new EnvironmentProbe({ source, navigator: nav, timeZone: timeZone(), screen: g.screen ?? null, pixelRatio: g.devicePixelRatio, extra: opts.extra }),
    new ErrorsProbe({ source, target: win }),
    new IdleProbe({ source, detector: opts.idle ?? null }),
  ];
}

export function workerProbes(opts: { source?: string } = {}): DebugProbe[] {
  const g = globalThis as unknown as Globals;
  const source = opts.source ?? 'worker';
  const self = typeof g.addEventListener === 'function' ? (globalThis as unknown as ListenerTarget) : null;
  return [
    new LagProbe({ source }),
    new ClocksProbe({ source }),
    new OtherTabsProbe({ source, locks: g.navigator?.locks ?? null }),
    new ErrorsProbe({ source, target: self }),
  ];
}
