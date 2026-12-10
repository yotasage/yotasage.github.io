// U4a (R20, D440–D442): a source's Pause in the worker core. The port (or simulated device) stays open and is read as
// before, so the device notices nothing: no flow control holds it, no reopen resets it. While paused every chunk is
// dropped and counted. At Resume the rest of the line the pause cut is left out too (a line the device began while
// paused is not shown), unless the line had ended: on a line end byte, or by the splitter's idle close (D15) when no
// byte came for `idleMs`. Every line the port sends after that is taken whole. Line ends are single bytes (CR, LF)
// in every encoding the splitter reads (utf-8, latin1, ascii).

const CR = 13;
const LF = 10;
/** The longest cut line left out after Resume; past it the bytes are taken (a stream without line ends). */
export const SKIP_MAX = 4096;

const TAKE = 0;
/** Leave out bytes up to and with the first CR or LF. */
const TO_END = 1;
/** Leave out one byte if it is the other half of a CR LF or LF CR pair. */
const PAIR = 2;

export class PauseGate {
  /** When reading was paused (D8 clock); 0 while reading. */
  since = 0;
  /** Bytes left out by the pause, and after it by the cut line (the counters' `dropped`). */
  dropped = 0;
  /** True while chunks must pass `take` (paused, or leaving out the cut line after Resume). */
  busy = false;
  private last = -1;
  private lastAt = 0;
  private mode = TAKE;
  private pair = -1;
  private skipped = 0;
  private idleMs = 0;

  /** Pauses at `t`; false when already paused. */
  pause(t: number): boolean {
    if (this.since) return false;
    this.since = t;
    this.dropped = 0;
    this.last = -1;
    this.lastAt = 0;
    this.mode = TAKE;
    this.busy = true;
    return true;
  }

  /**
   * Resumes at `t`; `idleMs` is the splitter's idle close (D15; 0 = never). Returns the ms paused, or -1 when it was
   * not paused. The next chunks pass `take` until the cut line has ended.
   */
  resume(t: number, idleMs: number): number {
    if (!this.since) return -1;
    const ms = t - this.since;
    this.since = 0;
    this.idleMs = idleMs;
    const b = this.last;
    if (b < 0) this.mode = TAKE;
    else if (b === CR || b === LF) {
      this.mode = PAIR;
      this.pair = b === CR ? LF : CR;
    } else {
      this.mode = TO_END;
      this.skipped = 0;
    }
    this.busy = this.mode !== TAKE;
    return ms;
  }

  /** The part of `bytes` (received at `t`) to take: null or empty when all of it is left out. */
  take(bytes: Uint8Array, t: number): Uint8Array | null {
    const n = bytes.length;
    if (this.since) {
      this.dropped += n;
      if (n) {
        this.last = bytes[n - 1];
        this.lastAt = t;
      }
      return null;
    }
    // The cut line closed by itself (no byte for the idle time): everything from here is new.
    if (this.idleMs > 0 && t - this.lastAt >= this.idleMs) return this.done(bytes);
    let i = 0;
    if (this.mode === TO_END) {
      while (i < n && bytes[i] !== CR && bytes[i] !== LF) i++;
      if (i === n) {
        if (this.skipped + n > SKIP_MAX) return this.done(bytes);
        this.skipped += n;
        this.dropped += n;
        this.lastAt = t;
        return null;
      }
      this.pair = bytes[i] === CR ? LF : CR;
      this.mode = PAIR;
      i++;
    }
    if (i < n) {
      if (bytes[i] === this.pair) i++;
      this.mode = TAKE;
      this.busy = false;
    }
    this.dropped += i;
    this.lastAt = t;
    return i === 0 ? bytes : bytes.subarray(i);
  }

  private done(bytes: Uint8Array): Uint8Array {
    this.mode = TAKE;
    this.busy = false;
    return bytes;
  }
}
