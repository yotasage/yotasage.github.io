// The site's other tabs (category `otherTabs`): at start and each minute `navigator.locks.query()`, the names of the
// Web Locks held and waited for in this origin (the serial monitor's logging, another Instrument control tab), names
// only, a name held more than once as `name*2`. Only `query` is called: the probe never takes or waits for a lock.

import type { DebugProbe, DebugRecorder } from '../host';
import { errorText, unavailable } from '../host';

export interface LockInfoLike {
  name?: string;
}
export interface LocksLike {
  query(): Promise<{ held?: readonly LockInfoLike[]; pending?: readonly LockInfoLike[] }>;
}

export interface OtherTabsOptions {
  source: string;
  locks: LocksLike | null | undefined;
  everyMs?: number;
}

/** Names joined by `,`, repeated ones as `name*n`, in first-seen order. */
export function lockNames(list: readonly LockInfoLike[] | undefined): string {
  if (list === undefined) return '';
  const counts = new Map<string, number>();
  for (const l of list) {
    const n = typeof l.name === 'string' ? l.name : '?';
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  let out = '';
  for (const [n, c] of counts) out += `${out === '' ? '' : ','}${n}${c > 1 ? `*${c}` : ''}`;
  return out;
}

export class OtherTabsProbe implements DebugProbe {
  readonly category = 'otherTabs' as const;
  readonly name = 'otherTabs';
  private readonly opts: OtherTabsOptions;
  private rec: DebugRecorder | null = null;
  private gen = 0;
  private cancel: (() => void) | null = null;

  constructor(opts: OtherTabsOptions) {
    this.opts = opts;
  }

  start(rec: DebugRecorder): void {
    this.gen++;
    const locks = this.opts.locks;
    if (locks === null || locks === undefined || typeof locks.query !== 'function') {
      unavailable(rec, 'otherTabs', this.opts.source, this.name, 'navigator.locks');
      return;
    }
    this.rec = rec;
    this.query(locks);
  }

  stop(): void {
    this.gen++;
    this.cancel?.();
    this.cancel = null;
    this.rec = null;
  }

  private query(locks: LocksLike): void {
    const rec = this.rec!;
    const gen = this.gen;
    const src = this.opts.source;
    let p: Promise<{ held?: readonly LockInfoLike[]; pending?: readonly LockInfoLike[] }>;
    try {
      p = locks.query();
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(
      (s) => {
        if (gen === this.gen) rec.line(rec.clock.now(), src, 'otherTabs', 'locks', { held: lockNames(s.held), pending: lockNames(s.pending) });
      },
      (e: unknown) => {
        if (gen === this.gen) rec.line(rec.clock.now(), src, 'otherTabs', 'locks-failed', { error: errorText(e) });
      },
    );
    this.cancel = rec.clock.timer(this.opts.everyMs ?? 60_000, () => {
      this.cancel = null;
      if (this.rec !== null) this.query(locks);
    });
  }
}
