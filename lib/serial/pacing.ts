// Send pacing (D24): a delay after each character and after each line end, honoured by a port's write queue. The
// schedule is a pure function of the bytes; `waitUntil` meets its times to about 0.1 ms in a worker or a page.

/** Delays in milliseconds: after every byte (`charDelay`) and, added to it, after every line end (`lineDelay`). */
export interface Pacing {
  charDelay: number;
  lineDelay: number;
}

export const NO_PACING: Pacing = Object.freeze({ charDelay: 0, lineDelay: 0 });

/** The longest delay a profile may set (10 s). */
export const MAX_DELAY = 10_000;

export const isPaced = (p: Pacing): boolean => p.charDelay > 0 || p.lineDelay > 0;

/**
 * A write cut into pieces sent at times after the first: piece `k` is `bytes[ends[k-1] .. ends[k])` (from 0 for
 * the first), sent `at[k]` ms after the first, and the next write may start `after` ms after the first piece.
 */
export interface PaceSchedule {
  ends: Uint32Array;
  at: Float64Array;
  after: number;
}

/**
 * Cuts `bytes` by `p`. A line end is LF, or CR not followed by LF in the same write (so CR, LF and CRLF each end one
 * line). With only a line delay a piece is a whole line; with a character delay every byte is a piece. Unpaced, the
 * write is one piece.
 */
export function paceSchedule(bytes: Uint8Array, p: Pacing): PaceSchedule {
  const n = bytes.length;
  const charDelay = p.charDelay > 0 ? p.charDelay : 0;
  const lineDelay = p.lineDelay > 0 ? p.lineDelay : 0;
  if (n === 0) return { ends: new Uint32Array(0), at: new Float64Array(0), after: 0 };
  if (charDelay === 0 && lineDelay === 0) return { ends: Uint32Array.of(n), at: Float64Array.of(0), after: 0 };
  let pieces = 0;
  if (charDelay > 0) pieces = n;
  else {
    for (let i = 0; i < n; i++) if (isLineEnd(bytes, i, n)) pieces++;
    if (!isLineEnd(bytes, n - 1, n)) pieces++;
  }
  const ends = new Uint32Array(pieces);
  const at = new Float64Array(pieces);
  let k = 0;
  let t = 0;
  for (let i = 0; i < n; i++) {
    const end = isLineEnd(bytes, i, n);
    if (charDelay === 0 && !end && i < n - 1) continue;
    at[k] = t;
    ends[k++] = i + 1;
    t += charDelay + (end ? lineDelay : 0);
  }
  return { ends, at, after: t };
}

function isLineEnd(b: Uint8Array, i: number, n: number): boolean {
  const c = b[i];
  return c === 10 || (c === 13 && (i + 1 >= n || b[i + 1] !== 10));
}

/** A checked pacing: finite delays from 0 to MAX_DELAY (anything else becomes 0). */
export function checkPacing(x: unknown): Pacing {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const d = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, MAX_DELAY) : 0);
  return { charDelay: d(o.charDelay), lineDelay: d(o.lineDelay) };
}

// --- timing --------------------------------------------------------------------------------------------------------

/** How long before a deadline the timer hands over to message-task polling (timers wake up to ~1 ms late). */
const POLL_MS = 2;
/** The longest timer slice, so `alive` is looked at every 50 ms in a long wait. */
const ALIVE_MS = 50;

let channel: MessageChannel | null = null;
const waiters: (() => void)[] = [];
type Reffable = { ref?: () => void; unref?: () => void };

/** Resolves in a new task (a message on a private channel: no 4 ms clamp, unlike nested timers). */
export function nextTask(): Promise<void> {
  if (channel === null) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => {
      const w = waiters.shift();
      // Node keeps a process alive while a port listens: only while someone waits (a page or worker has no ref).
      if (waiters.length === 0) (channel!.port1 as unknown as Reffable).unref?.();
      if (w) w();
    };
  }
  const c = channel;
  return new Promise((resolve) => {
    if (waiters.length === 0) (c.port1 as unknown as Reffable).ref?.();
    waiters.push(resolve);
    c.port2.postMessage(0);
  });
}

/**
 * Resolves at `deadline` (on the `now` clock, ms) to about 0.1 ms: a timer set from a message task (so nesting never
 * clamps it to 4 ms) wakes it 2 ms early, then message tasks poll the clock. Polling yields to every other task, so
 * reads go on meanwhile. `alive` (looked at least every 50 ms) stops the wait early when it turns false.
 */
export async function waitUntil(deadline: number, now: () => number = () => performance.now(), alive: () => boolean = () => true): Promise<void> {
  for (;;) {
    if (!alive()) return;
    const left = deadline - now();
    if (left <= 0) return;
    await nextTask();
    if (left > POLL_MS + 0.5) {
      const ms = Math.min(deadline - now() - POLL_MS, ALIVE_MS);
      if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
    }
  }
}
