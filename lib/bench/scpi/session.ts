// One instrument, one queue (plan D4): a command at a time, the whole reply read before the next goes out. Replies
// are lines ending in LF, which may come in a later chunk than their text. An unknown query gets no reply from a
// Hameg instrument, only an error in its queue, so every command has a timeout; after one the session waits until
// the line is quiet, reads `SYST:ERR?` until it is empty, and only then goes on. If `SYST:ERR?` gets no answer
// either, the instrument is "not answering". A write that does not finish closes the transport.
//
// The polling path costs one small object per query: `submit` takes a sink instead of making a promise, the
// encoded bytes and the allow-list answer are cached per command text, and one watchdog timer serves every query.

import type { Clock } from '../clock';
import type { CloseInfo, Transport, TransportSink } from '../transport/transport';
import type { ActionName, Policy } from './policy';
import { actionRefusal, consoleRefusal, refusal } from './policy';

/** `frozen` comes after `closed`, when the transport's own close did not return (an HMC8042 whose USB interface
 * hangs, plan D36): the port stays taken until the instrument is power-cycled and the page reloaded, and this
 * transport must never be opened again. */
export type SessionStatus = 'ok' | 'recovering' | 'notAnswering' | 'closed' | 'frozen';
export type ScpiErrorCode = 'timeout' | 'refused' | 'closed' | 'lost' | 'cancelled' | 'notAnswering' | 'writeTimeout';

export class ScpiError extends Error {
  /** The instrument's error queue as read after a timeout (`-113,"Undefined header"`), oldest first. */
  errors: readonly string[] = [];
  constructor(
    readonly code: ScpiErrorCode,
    readonly command: string,
    message: string,
  ) {
    super(message);
    this.name = 'ScpiError';
  }
}

export interface Reply {
  text: string;
  /** When the reply's last chunk arrived, ms. */
  t: number;
  /** When the command was handed to the transport, ms. */
  tSent: number;
}

/** Where a submitted command's outcome goes. For a write, `reply` is called with an empty text once it is sent. */
export interface ReplySink {
  reply(text: string, t: number, tSent: number): void;
  fail(error: ScpiError): void;
}

export interface DrainResult {
  bytes: number;
  /** The first bytes seen (at most 256), as text. */
  text: string;
  /** False when bytes were still arriving at the time limit. */
  quiet: boolean;
}

/** M5: a reply read as raw bytes until the line is quiet (`readUntilQuiet`): the meter's `DATA:DATA?` is plain text
 * with no length and no final terminator of its own (hmc8012.md "Logging and files"). */
export interface ReadOptions {
  /** The reply is whole once nothing has arrived for this long after its first byte (3000 stick, 400 internal). */
  quietMs: number;
  /** No first byte within this long: a timeout, recovered as any other (the line drained, the error queue read). */
  firstMs: number;
  /** From the send: the read ends here even while bytes still arrive (`quiet` false); the caller must then drain. */
  maxMs: number;
  /** Each chunk as it arrives (a view the session does not keep), with its arrival stamp. */
  onBytes?(bytes: Uint8Array, t: number): void;
  priority?: boolean;
}

export interface ReadResult {
  bytes: number;
  /** False when bytes were still arriving at `maxMs`. */
  quiet: boolean;
  tSent: number;
  /** Arrival of the first and the last byte. */
  tFirst: number;
  tLast: number;
}

export interface CommandOptions {
  timeoutMs?: number;
  /** Ahead of everything queued without it (the console, stop and restore commands). */
  priority?: boolean;
}

export interface SessionOptions {
  clock: Clock;
  policy: Policy;
  /** Default 500. */
  timeoutMs?: number;
  /** After a timeout: the line counts as quiet after this long without a byte (default 50), and the wait ends at
   * `drainMaxMs` (default 500) at the latest. */
  drainQuietMs?: number;
  drainMaxMs?: number;
  /** Timeout of the `SYST:ERR?` sent after a timeout. Default 500. */
  errorTimeoutMs?: number;
  /** How long the transport's close may take before the link counts as frozen. Default 2000. */
  closeTimeoutMs?: number;
  /** Once, when the session is over and its transport closed (`frozen` false) or given up on (`frozen` true). */
  onEnded?(info: CloseInfo, frozen: boolean): void;
  onStatus?(status: SessionStatus, info: CloseInfo | null): void;
  /** Bytes that no query was waiting for. */
  onStray?(text: string): void;
  /** The error queue read after `command` timed out. */
  onErrors?(errors: readonly string[], command: string): void;
}

const QUERY = 0;
const WRITE = 1;
const DRAIN = 2;
const READ = 3;

interface Request {
  kind: number;
  command: string;
  bytes: Uint8Array | null;
  timeoutMs: number;
  sink: ReplySink | null;
  drained: ((result: DrainResult) => void) | null;
  internal: boolean;
  tSent: number;
  sendNo: number;
  maxMs: number;
  /** READ (M5): `timeoutMs` is the wait for the first byte; then whole after `quietMs` without one. */
  read?: { quietMs: number; onBytes: ((bytes: Uint8Array, t: number) => void) | undefined; done: (r: ReadResult) => void };
}

const NO_ERROR = /^[+-]?0+\s*,/;
const MAX_ERRORS = 32;
const MAX_PARTIAL = 4096;
const CACHE_LIMIT = 128;

/** An optional observer of a session (Instrument control's debug log, docs/debug-log/plan.md: the links and scpi
 * categories). Set only while someone listens; null (the default) costs one check on each path. `t` and `tSent` are on
 * the session's clock. */
export interface SessionTap {
  /** A line went out (a query, a write, a read's command, the `SYST:ERR?` of a recovery): its text and bytes. */
  sent(command: string, bytes: number, t: number): void;
  /** A reply line to `command`, sent at `tSent`, arrived at `t`. */
  reply(command: string, text: string, tSent: number, t: number): void;
  /** `command`, sent at `tSent`, got no reply in time (seen at `t`). */
  timeout(command: string, tSent: number, t: number): void;
  /** A chunk of `bytes` bytes arrived from the transport at `t`. */
  data(bytes: number, t: number): void;
}

export function encode(line: string): Uint8Array {
  const out = new Uint8Array(line.length + 1);
  for (let i = 0; i < line.length; i++) out[i] = line.charCodeAt(i);
  out[line.length] = 10;
  return out;
}

export class ScpiSession implements TransportSink {
  status: SessionStatus = 'ok';
  readonly counters = { sent: 0, replies: 0, timeouts: 0, refused: 0, strayBytes: 0 };
  /** The last bytes that arrived unasked (at most 256). */
  lastStray = '';
  /** Optional observer (`SessionTap`); null: nothing is told. */
  tap: SessionTap | null = null;

  private readonly clock: Clock;
  private policy: Policy;
  private readonly timeoutMs: number;
  private readonly quietMs: number;
  private readonly drainMaxMs: number;
  private readonly errorTimeoutMs: number;
  private readonly options: SessionOptions;
  private readonly high: Request[] = [];
  private readonly low: Request[] = [];
  private readonly cache = new Map<string, Uint8Array>();
  private current: Request | null = null;
  private recovering = false;
  private partial = '';
  private deadline = 0;
  private watchdogAt = Infinity;
  private cancelWatchdog: (() => void) | null = null;
  private sendsStarted = 0;
  private sendsDone = 0;
  private drainStart = 0;
  private drainLast = 0;
  private drainBytes = 0;
  private drainText = '';
  private closeInfo: CloseInfo | null = null;
  private ended = false;
  private endedTold = false;
  private closing: Promise<void> | null = null;
  private readonly closeTimeoutMs: number;

  constructor(
    private readonly transport: Transport,
    options: SessionOptions,
  ) {
    this.options = options;
    this.clock = options.clock;
    this.policy = options.policy;
    this.timeoutMs = options.timeoutMs ?? 500;
    this.quietMs = options.drainQuietMs ?? 50;
    this.drainMaxMs = options.drainMaxMs ?? 500;
    this.errorTimeoutMs = options.errorTimeoutMs ?? 500;
    this.closeTimeoutMs = options.closeTimeoutMs ?? 2000;
    transport.attach(this);
    if (!transport.open) {
      this.end({ lost: true, message: 'The link is closed.' });
      this.tellEnded(false);
    }
  }

  /** The driver's allow-list, set once the instrument is known. */
  setPolicy(policy: Policy): void {
    this.policy = policy;
    this.cache.clear();
  }

  /** Commands waiting, the one in flight not counted. */
  get queued(): number {
    return this.high.length + this.low.length;
  }

  /** False once the session is closed or its link lost. */
  get open(): boolean {
    return !this.ended;
  }

  /** The transport's close did not return: see `SessionStatus`. */
  get frozen(): boolean {
    return this.status === 'frozen';
  }

  get busy(): boolean {
    return this.current !== null || this.recovering;
  }

  // The driver's path: allow-list only.

  /** Queues a line every part of which is on the allow-list. `expectReply` false: done when it is sent. */
  submit(command: string, expectReply: boolean, timeoutMs: number, priority: boolean, sink: ReplySink): void {
    let bytes = this.cache.get(command);
    if (bytes === undefined) {
      const why = refusal(command, this.policy);
      if (why !== null) {
        this.counters.refused++;
        sink.fail(new ScpiError('refused', command, why));
        return;
      }
      bytes = encode(command);
      if (this.cache.size >= CACHE_LIMIT) this.cache.clear();
      this.cache.set(command, bytes);
    }
    this.enqueue(expectReply ? QUERY : WRITE, command, bytes, timeoutMs, priority, sink);
  }

  ask(command: string, options?: CommandOptions): Promise<Reply> {
    return new Promise<Reply>((resolve, reject) => {
      this.submit(command, true, options?.timeoutMs ?? this.timeoutMs, options?.priority === true, {
        reply: (text, t, tSent) => resolve({ text, t, tSent }),
        fail: reject,
      });
    });
  }

  query(command: string, options?: CommandOptions): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      this.submit(command, true, options?.timeoutMs ?? this.timeoutMs, options?.priority === true, { reply: resolve, fail: reject });
    });
  }

  /** A command with no reply. Resolves when it was handed to the link; a write that does not finish in
   * `timeoutMs` closes the transport. */
  write(command: string, options?: CommandOptions): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.submit(command, false, options?.timeoutMs ?? this.timeoutMs, options?.priority === true, { reply: () => resolve(), fail: reject });
    });
  }

  // The console's path (D35; the console itself comes in B1b): one query from the policy's read-only list per
  // line, ahead of the polls. Compounds are the drivers' business and go through `submit`.

  queryOnly(command: string, options?: { timeoutMs?: number }): Promise<Reply> {
    // The line is judged as typed: a line break is refused, not trimmed away.
    const why = consoleRefusal(command, this.policy);
    if (why !== null) {
      this.counters.refused++;
      return Promise.reject(new ScpiError('refused', command, why));
    }
    const line = command.trim();
    return new Promise<Reply>((resolve, reject) => {
      this.enqueue(QUERY, line, encode(line), options?.timeoutMs ?? this.timeoutMs, true, {
        reply: (text, t, tSent) => resolve({ text, t, tSent }),
        fail: reject,
      });
    });
  }

  // The action gate (K1, D80): a write or file query that is on no allow-list, sent only as one of the named
  // actions of policy.ts and only when the line matches one of that action's patterns exactly.

  /** Sends `line` as part of action `name`: a query (`expectReply`) resolves with its reply, a write with an empty
   * text once it is sent. A line the action does not send, or an action the session's policy does not allow, is
   * refused without sending anything. */
  action(name: ActionName, line: string, options?: CommandOptions & { expectReply?: boolean }): Promise<Reply> {
    const why = actionRefusal(name, line, this.policy, this.granted);
    if (why !== null) {
      this.counters.refused++;
      return Promise.reject(new ScpiError('refused', line, why));
    }
    return new Promise<Reply>((resolve, reject) => {
      this.enqueue(options?.expectReply === true ? QUERY : WRITE, line, encode(line), options?.timeoutMs ?? this.timeoutMs, options?.priority === true, {
        reply: (text, t, tSent) => resolve({ text, t, tSent }),
        fail: reject,
      });
    });
  }

  /** M4: opens an `ON_REQUEST` action (policy.ts) on this session for the command that asked for it; the function
   * returned closes it again (call it in a `finally`). Opened twice, it stays open until both are closed. */
  grant(name: ActionName): () => void {
    this.grants.set(name, (this.grants.get(name) ?? 0) + 1);
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      const n = (this.grants.get(name) ?? 1) - 1;
      if (n > 0) this.grants.set(name, n);
      else this.grants.delete(name);
    };
  }

  private readonly grants = new Map<ActionName, number>();
  private readonly granted = (name: ActionName): boolean => this.grants.has(name);
  /** READ: arrival of its first byte (-1 none yet). */
  private readFirst = -1;

  /** M5: sends an action's query whose reply is raw bytes with no terminator (`DATA:DATA?`), judged by the gate as
   * `action` does, and reads it until the line has been quiet for `quietMs` after its first byte: no LF cut, every
   * chunk handed to `onBytes` as it arrives. Nothing else is sent until it ends (rule 1: a line sent while a reply is
   * on its way cuts it short). No first byte within `firstMs`: rejected with `timeout` after the usual recovery. */
  readUntilQuiet(name: ActionName, line: string, o: ReadOptions): Promise<ReadResult> {
    const why = actionRefusal(name, line, this.policy, this.granted);
    if (why !== null) {
      this.counters.refused++;
      return Promise.reject(new ScpiError('refused', line, why));
    }
    return new Promise<ReadResult>((resolve, reject) => {
      if (this.ended) {
        reject(this.closedError(line));
        return;
      }
      const request: Request = {
        kind: READ, command: line, bytes: encode(line), timeoutMs: o.firstMs, sink: { reply: () => {}, fail: reject }, drained: null,
        internal: false, tSent: 0, sendNo: 0, maxMs: o.maxMs, read: { quietMs: o.quietMs, onBytes: o.onBytes, done: resolve },
      };
      (o.priority === true ? this.high : this.low).push(request);
      this.pump();
    });
  }

  /** Waits, in its turn, until nothing has arrived for `quietMs`, at most `maxMs`; what arrives is dropped. */
  drain(quietMs = this.quietMs, maxMs = this.drainMaxMs, priority = false): Promise<DrainResult> {
    return new Promise<DrainResult>((resolve, reject) => {
      if (this.ended) {
        reject(this.closedError('drain'));
        return;
      }
      const request: Request = {
        kind: DRAIN, command: 'drain', bytes: null, timeoutMs: quietMs, sink: { reply: () => {}, fail: reject },
        drained: resolve, internal: false, tSent: 0, sendNo: 0, maxMs,
      };
      (priority ? this.high : this.low).push(request);
      this.pump();
    });
  }

  /** Reads `SYST:ERR?` until the queue is empty; the entries, oldest first. */
  async readErrors(options?: CommandOptions): Promise<string[]> {
    const errors: string[] = [];
    for (let i = 0; i < MAX_ERRORS; i++) {
      const entry = await this.query('SYST:ERR?', options);
      if (NO_ERROR.test(entry)) break;
      errors.push(entry);
    }
    return errors;
  }

  /** Rejects everything queued (not the command in flight) with `cancelled`. */
  cancelQueued(message = 'Cancelled.'): void {
    this.failQueue('cancelled', message);
  }

  /** Rejects everything, in flight and queued, and closes the transport. Resolves when the transport is closed,
   * or after `closeTimeoutMs` with the session `frozen`. */
  close(message = 'The session was closed.'): Promise<void> {
    this.end({ lost: false, message });
    return this.shut(message);
  }

  // TransportSink

  data(bytes: Uint8Array, t: number): void {
    const n = bytes.length;
    if (this.tap !== null) this.tap.data(n, t);
    const cur = this.current;
    if (cur !== null && cur.kind === READ) {
      if (this.readFirst < 0) {
        this.readFirst = t;
        this.arm(t + cur.read!.quietMs, t);
      }
      this.drainBytes += n;
      this.drainLast = t;
      const on = cur.read!.onBytes;
      if (on !== undefined) on(bytes, t);
      return;
    }
    if (cur !== null && cur.kind === DRAIN) {
      if (this.drainText.length < 256) this.drainText += text(bytes, 0, Math.min(n, 256 - this.drainText.length));
      this.drainBytes += n;
      this.drainLast = t;
      return;
    }
    let from = 0;
    for (let i = 0; i < n; i++) {
      if (bytes[i] !== 10) continue;
      let end = i;
      if (end > from && bytes[end - 1] === 13) end--;
      const line = this.partial.length === 0 ? text(bytes, from, end) : this.takePartial() + text(bytes, from, end);
      from = i + 1;
      if (line.length > 0) this.line(line.charCodeAt(line.length - 1) === 13 ? line.slice(0, -1) : line, t);
    }
    if (from < n) {
      this.partial += text(bytes, from, n);
      const waiting = this.current;
      if (waiting === null || waiting.kind !== QUERY || this.partial.length > MAX_PARTIAL) this.stray(this.takePartial());
    }
  }

  closed(info: CloseInfo): void {
    this.end(info);
    if (this.closing === null) this.tellEnded(false);
  }

  // Inside

  private enqueue(kind: number, command: string, bytes: Uint8Array, timeoutMs: number, priority: boolean, sink: ReplySink): void {
    if (this.ended) {
      sink.fail(this.closedError(command));
      return;
    }
    const request: Request = { kind, command, bytes, timeoutMs, sink, drained: null, internal: false, tSent: 0, sendNo: 0, maxMs: 0 };
    (priority ? this.high : this.low).push(request);
    if (this.current === null) this.pump();
  }

  private pump(): void {
    if (this.current !== null || this.recovering || this.ended) return;
    const next = this.high.length > 0 ? this.high.shift() : this.low.shift();
    if (next !== undefined) this.start(next);
  }

  private start(request: Request): void {
    const now = this.clock.now();
    this.current = request;
    request.tSent = now;
    if (request.kind === DRAIN) {
      if (this.partial.length > 0) this.stray(this.takePartial());
      this.drainStart = now;
      this.drainLast = now;
      this.drainBytes = 0;
      this.drainText = '';
      this.arm(now + request.timeoutMs, now);
      return;
    }
    if (this.partial.length > 0) this.stray(this.takePartial());
    if (request.kind === READ) {
      this.readFirst = -1;
      this.drainBytes = 0;
      this.drainLast = now;
    }
    request.sendNo = ++this.sendsStarted;
    this.counters.sent++;
    if (this.tap !== null) this.tap.sent(request.command, request.bytes!.length, now);
    this.arm(now + request.timeoutMs, now);
    this.transport.send(request.bytes!).then(this.sendDone, this.sendFailed);
  }

  private readonly sendDone = (): void => {
    const done = ++this.sendsDone;
    const cur = this.current;
    if (cur !== null && cur.kind === WRITE && cur.sendNo === done) {
      this.current = null;
      const sink = cur.sink!;
      sink.reply('', this.clock.now(), cur.tSent);
      this.pump();
    }
  };

  private readonly sendFailed = (error: unknown): void => {
    this.sendsDone++;
    if (this.ended) return;
    const message = error instanceof Error ? error.message : String(error);
    this.end({ lost: true, message });
    void this.shut(message);
  };

  private arm(deadline: number, now: number): void {
    this.deadline = deadline;
    if (this.cancelWatchdog !== null) {
      if (this.watchdogAt <= deadline) return;
      this.cancelWatchdog();
    }
    this.watchdogAt = deadline;
    this.cancelWatchdog = this.clock.timer(deadline - now, this.watchdog);
  }

  private readonly watchdog = (): void => {
    this.cancelWatchdog = null;
    this.watchdogAt = Infinity;
    const cur = this.current;
    if (cur === null) return;
    const now = this.clock.now();
    if (cur.kind === DRAIN) {
      const quietAt = this.drainLast + cur.timeoutMs;
      const endAt = this.drainStart + cur.maxMs;
      if (now >= quietAt || now >= endAt) {
        this.current = null;
        cur.drained!({ bytes: this.drainBytes, text: this.drainText, quiet: now >= quietAt });
        this.pump();
      } else this.arm(Math.min(quietAt, endAt), now);
      return;
    }
    if (cur.kind === READ && this.readFirst >= 0) {
      const quietAt = this.drainLast + cur.read!.quietMs;
      const endAt = cur.tSent + cur.maxMs;
      if (now >= quietAt || now >= endAt) {
        this.current = null;
        cur.read!.done({ bytes: this.drainBytes, quiet: now >= quietAt, tSent: cur.tSent, tFirst: this.readFirst, tLast: this.drainLast });
        this.pump();
      } else this.arm(Math.min(quietAt, endAt), now);
      return;
    }
    if (now < this.deadline) {
      this.arm(this.deadline, now);
      return;
    }
    this.timedOut(cur);
  };

  private timedOut(request: Request): void {
    this.current = null;
    if (this.sendsDone < request.sendNo) {
      // The write itself hangs: nothing more can be sent on this link.
      const message = `The instrument did not take "${request.command}" within ${request.timeoutMs} ms. The link was closed.`;
      const error = new ScpiError('writeTimeout', request.command, message);
      request.sink!.fail(error);
      this.end({ lost: true, message });
      void this.shut(message);
      return;
    }
    this.counters.timeouts++;
    if (this.tap !== null) this.tap.timeout(request.command, request.tSent, this.clock.now());
    if (request.internal) {
      request.sink!.fail(new ScpiError('timeout', request.command, 'No reply.'));
      return;
    }
    if (this.status === 'notAnswering') {
      request.sink!.fail(new ScpiError('notAnswering', request.command, 'The instrument is not answering.'));
      this.pump();
      return;
    }
    void this.recover(request);
  }

  /** After a timeout: quiet line, then the error queue; the timed-out command is rejected with what was found. */
  private async recover(request: Request): Promise<void> {
    this.recovering = true;
    this.setStatus('recovering', null);
    const errors: string[] = [];
    let dead = false;
    try {
      await this.now<DrainResult>(DRAIN, 'drain', this.quietMs, this.drainMaxMs);
      for (let i = 0; i < MAX_ERRORS; i++) {
        const entry = await this.now<string>(QUERY, 'SYST:ERR?', this.errorTimeoutMs, 0);
        if (NO_ERROR.test(entry)) break;
        errors.push(entry);
      }
    } catch (error) {
      if (this.ended) {
        this.recovering = false;
        request.sink!.fail(this.closedError(request.command));
        return;
      }
      dead = error instanceof ScpiError && error.code === 'timeout';
    }
    this.recovering = false;
    if (this.ended) {
      request.sink!.fail(this.closedError(request.command));
      return;
    }
    const what = request.kind !== WRITE ? 'did not answer' : 'did not take';
    if (dead) {
      const error = new ScpiError('notAnswering', request.command, `The instrument ${what} "${request.command}" and does not answer SYST:ERR? either.`);
      error.errors = errors;
      this.setStatus('notAnswering', null);
      request.sink!.fail(error);
      this.failQueue('notAnswering', 'The instrument is not answering.');
      return;
    }
    const error = new ScpiError(
      'timeout',
      request.command,
      `The instrument ${what} "${request.command}" within ${request.timeoutMs} ms${errors.length > 0 ? ` (${errors.join('; ')})` : ''}.`,
    );
    error.errors = errors;
    this.setStatus('ok', null);
    if (errors.length > 0 && this.options.onErrors) this.options.onErrors(errors, request.command);
    request.sink!.fail(error);
    this.pump();
  }

  /** A step of the recovery, outside the queue. */
  private now<T>(kind: number, command: string, timeoutMs: number, maxMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.ended) {
        reject(this.closedError(command));
        return;
      }
      this.start({
        kind, command, bytes: kind === QUERY ? encode(command) : null, timeoutMs,
        sink: { reply: resolve as (text: string) => void, fail: reject },
        drained: resolve as (result: DrainResult) => void, internal: true, tSent: 0, sendNo: 0, maxMs,
      });
    });
  }

  private line(line: string, t: number): void {
    const cur = this.current;
    if (cur === null || cur.kind !== QUERY) {
      this.stray(line);
      return;
    }
    this.current = null;
    this.counters.replies++;
    if (this.tap !== null) this.tap.reply(cur.command, line, cur.tSent, t);
    if (this.status === 'notAnswering') this.setStatus('ok', null);
    cur.sink!.reply(line, t, cur.tSent);
    if (this.current === null) this.pump();
  }

  private takePartial(): string {
    const p = this.partial;
    this.partial = '';
    return p;
  }

  private stray(s: string): void {
    this.counters.strayBytes += s.length;
    this.lastStray = s.length > 256 ? s.slice(-256) : s;
    if (this.options.onStray) this.options.onStray(s);
  }

  private setStatus(status: SessionStatus, info: CloseInfo | null): void {
    if (this.status === status || (this.ended && status !== 'closed')) return;
    this.status = status;
    if (this.options.onStatus) this.options.onStatus(status, info);
  }

  private closedError(command: string): ScpiError {
    const info = this.closeInfo;
    return new ScpiError(info !== null && info.lost ? 'lost' : 'closed', command, info !== null ? info.message : 'The session is closed.');
  }

  private failQueue(code: ScpiErrorCode, message: string): void {
    const all = this.high.splice(0).concat(this.low.splice(0));
    for (const request of all) request.sink!.fail(new ScpiError(code, request.command, message));
  }

  /** Closes the transport, but does not wait for it for ever: a write in flight on a frozen device keeps
   * `port.close()` from returning. */
  private shut(message: string): Promise<void> {
    if (this.closing !== null) return this.closing;
    this.transport.attach(null);
    this.closing = new Promise<void>((resolve) => {
      let settled = false;
      const done = (frozen: boolean): void => {
        if (settled) return;
        settled = true;
        cancel();
        if (frozen) {
          this.status = 'frozen';
          if (this.options.onStatus) this.options.onStatus('frozen', this.closeInfo);
        }
        this.tellEnded(frozen);
        resolve();
      };
      const cancel = this.clock.timer(this.closeTimeoutMs, () => done(true));
      const ok = (): void => done(false);
      this.transport.close(message).then(ok, ok);
    });
    return this.closing;
  }

  private tellEnded(frozen: boolean): void {
    if (this.endedTold) return;
    this.endedTold = true;
    if (this.options.onEnded) this.options.onEnded(this.closeInfo ?? { lost: true, message: 'closed' }, frozen);
  }

  private end(info: CloseInfo): void {
    if (this.ended) return;
    this.ended = true;
    this.closeInfo = info;
    if (this.cancelWatchdog !== null) {
      this.cancelWatchdog();
      this.cancelWatchdog = null;
      this.watchdogAt = Infinity;
    }
    const cur = this.current;
    this.current = null;
    this.setStatus('closed', info);
    const code: ScpiErrorCode = info.lost ? 'lost' : 'closed';
    if (cur !== null) cur.sink!.fail(new ScpiError(code, cur.command, info.message));
    this.failQueue(code, info.message);
  }
}

function text(bytes: Uint8Array, from: number, to: number): string {
  const n = to - from;
  if (n <= 0) return '';
  if (n <= 2048) return String.fromCharCode.apply(null, bytes.subarray(from, to) as unknown as number[]);
  let s = '';
  for (let i = from; i < to; i += 2048) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(to, i + 2048)) as unknown as number[]);
  return s;
}
