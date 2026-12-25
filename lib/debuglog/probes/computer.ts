// The computer (category `computer`), each part where the browser has it: CPU pressure through Compute Pressure
// (`PressureObserver` on 'cpu', Chromium 125+; a line when the state changes: nominal, fair, serious, critical),
// the battery (`navigator.getBattery()`, a page only: charging and level at start and on every change), and the
// heap each minute (`performance.memory`, Chromium, a page only). An absent part gives one `unavailable` line.

import type { DebugProbe, DebugRecorder } from '../host';
import { errorText, unavailable } from '../host';
import { listen, type ListenerTarget } from './types';

export interface PressureRecordLike {
  source?: string;
  state: string;
}
export interface PressureObserverLike {
  observe(source: string, options?: Record<string, unknown>): Promise<void> | void;
  disconnect(): void;
}
export type PressureObserverCtor = new (callback: (records: readonly PressureRecordLike[]) => void) => PressureObserverLike;

export interface BatteryLike extends ListenerTarget {
  charging: boolean;
  level: number;
}

export interface HeapLike {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

export interface ComputerOptions {
  source: string;
  pressure?: PressureObserverCtor | null;
  getBattery?: (() => Promise<BatteryLike>) | null;
  memory?: (() => HeapLike | null | undefined) | null;
  minuteMs?: number;
}

const MB = 1024 * 1024;
const BATTERY_EVENTS = ['chargingchange', 'levelchange'] as const;

export class ComputerProbe implements DebugProbe {
  readonly category = 'computer' as const;
  readonly name = 'computer';
  private readonly opts: ComputerOptions;
  private rec: DebugRecorder | null = null;
  private gen = 0;
  private observer: PressureObserverLike | null = null;
  private offBattery: (() => void) | null = null;
  private cancel: (() => void) | null = null;
  private lastState = '';

  constructor(opts: ComputerOptions) {
    this.opts = opts;
  }

  start(rec: DebugRecorder): void {
    this.rec = rec;
    const gen = ++this.gen;
    const src = this.opts.source;
    this.startPressure(rec, gen);
    const getBattery = this.opts.getBattery;
    if (typeof getBattery !== 'function') unavailable(rec, 'computer', src, this.name, 'battery');
    else {
      let p: Promise<BatteryLike>;
      try {
        p = getBattery();
      } catch (e) {
        p = Promise.reject(e);
      }
      p.then(
        (b) => {
          if (gen !== this.gen) return;
          const line = (kind: string): void => rec.line(rec.clock.now(), src, 'computer', kind, { charging: b.charging, level_pct: Math.round(b.level * 100) });
          line('battery');
          this.offBattery = listen(b, BATTERY_EVENTS, () => line('battery'));
        },
        (e: unknown) => {
          if (gen === this.gen) rec.line(rec.clock.now(), src, 'computer', 'unavailable', { probe: this.name, what: 'battery', error: errorText(e) });
        },
      );
    }
    if (typeof this.opts.memory !== 'function' || this.heap() === null) unavailable(rec, 'computer', src, this.name, 'heap');
    else {
      this.heapLine(rec);
      this.arm();
    }
  }

  stop(): void {
    this.gen++;
    this.observer?.disconnect();
    this.observer = null;
    this.offBattery?.();
    this.offBattery = null;
    this.cancel?.();
    this.cancel = null;
    this.rec = null;
  }

  private startPressure(rec: DebugRecorder, gen: number): void {
    const Ctor = this.opts.pressure;
    const src = this.opts.source;
    if (typeof Ctor !== 'function') {
      unavailable(rec, 'computer', src, this.name, 'PressureObserver');
      return;
    }
    this.lastState = '';
    const failed = (e: unknown): void => {
      if (gen !== this.gen) return;
      rec.line(rec.clock.now(), src, 'computer', 'unavailable', { probe: this.name, what: 'PressureObserver', error: errorText(e) });
      this.observer?.disconnect();
      this.observer = null;
    };
    try {
      const obs = new Ctor((records) => {
        if (gen !== this.gen) return;
        for (const r of records) {
          if (r.state === this.lastState) continue;
          this.lastState = r.state;
          rec.line(rec.clock.now(), src, 'computer', 'cpu-pressure', { state: r.state });
        }
      });
      this.observer = obs;
      const p = obs.observe('cpu', { sampleInterval: 1000 });
      if (p !== undefined && typeof (p as Promise<void>).then === 'function') (p as Promise<void>).then(undefined, failed);
    } catch (e) {
      failed(e);
    }
  }

  private heap(): HeapLike | null {
    try {
      const m = this.opts.memory?.();
      return m !== null && m !== undefined && typeof m.usedJSHeapSize === 'number' ? m : null;
    } catch {
      return null;
    }
  }

  private heapLine(rec: DebugRecorder): void {
    const m = this.heap();
    if (m === null) return;
    const now = rec.clock.now();
    const used = m.usedJSHeapSize / MB;
    rec.line(now, this.opts.source, 'computer', 'heap', { used_mb: Math.round(used * 10) / 10, total_mb: Math.round((m.totalJSHeapSize / MB) * 10) / 10, limit_mb: Math.round(m.jsHeapSizeLimit / MB) });
    rec.track('computer', 'heap_used_mb', used, now);
  }

  private arm(): void {
    this.cancel = this.rec!.clock.timer(this.opts.minuteMs ?? 60_000, () => {
      const rec = this.rec;
      if (rec === null) return;
      this.heapLine(rec);
      this.arm();
    });
  }
}
