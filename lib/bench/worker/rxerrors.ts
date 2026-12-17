// BL556: receive errors on an instrument's Web Serial port (BreakError, FramingError, ParityError,
// BufferOverrunError, UnknownError). `SerialLink` absorbs them (a new reader; the link goes on and the instrument is
// read on), so without this they left no trace. Each is now a diagnostic entry of kind `rxError` (a warning: bytes
// were lost or garbled), an events line of kind `rx-error`, and a `links` line in the debug log while it is on.
//
// A noisy cable or a hub that drops bytes can give hundreds a second (`SerialLink` takes a new reader at once), so
// the lines are folded: per source, port and error name, the first error is written at once, and errors in the
// `RX_FOLD_MS` (10 s) after a written line are only counted; when that time is over, one line with their count
// (`folded=yes; count=<n>`) is written and the next 10 s fold again, so a steady stream gives one line per name per
// 10 s, and a burst two (its first error, then the rest). The diagnostics' count of the kind counts every error
// (`DiagNote.count`), not the lines. An error while the port is not bound to an instrument (opening, identifying)
// has no instrument to note it on: it gets the events line only, with source `session`.

import type { Clock } from '../clock';
import type { EventLog } from '../log/events';
import { SESSION } from '../log/events';
import type { RxError } from './ports';
import type { DiagNote } from './diagnostics';

/** Errors of one name on one port are written at most once per this many ms (the rest counted into the next line). */
export const RX_FOLD_MS = 10_000;

export interface RxHost {
  readonly clock: Clock;
  events(): EventLog | null;
  /** A diagnostic entry for the instrument `key`. */
  note(key: string, n: DiagNote): void;
  /** A debug log line (the core's `BenchDebug.rxError`); absent in tests that do not need it. */
  debug?(t: number, source: string, details: RxDetails): void;
}

export interface RxDetails {
  error: string;
  count: number;
  folded: boolean;
  port: string;
  message: string;
}

interface Fold {
  source: string;
  port: string;
  name: string;
  /** Errors counted since the last line. */
  n: number;
  message: string;
  cancel: () => void;
}

/** The receive errors of every port, folded (see the file's head). */
export class RxErrors {
  private readonly folds = new Map<string, Fold>();
  /** Every error taken, and lines written (tests, debug report). */
  taken = 0;
  written = 0;

  constructor(private readonly host: RxHost) {}

  /** One error on the port `port`; `key` is the bound instrument's, or null when the port holds none. */
  add(key: string | null, port: string, e: RxError): void {
    this.taken++;
    const source = key ?? SESSION;
    const id = `${source}\t${port}\t${e.name}`;
    const f = this.folds.get(id);
    if (f !== undefined) {
      f.n++;
      f.message = e.message;
      return;
    }
    this.write(e.t, source, port, e.name, 1, false, e.message);
    this.open(id, source, port, e.name);
  }

  /** Writes what is counted and not yet written (the worker's shutdown, before the events file closes). */
  flush(): void {
    for (const [id, f] of this.folds) {
      f.cancel();
      this.folds.delete(id);
      if (f.n > 0) this.write(this.host.clock.now(), f.source, f.port, f.name, f.n, true, f.message);
    }
  }

  private open(id: string, source: string, port: string, name: string): void {
    const f: Fold = { source, port, name, n: 0, message: '', cancel: () => {} };
    f.cancel = this.host.clock.timer(RX_FOLD_MS, () => {
      if (this.folds.get(id) !== f) return;
      this.folds.delete(id);
      if (f.n === 0) return;
      this.write(this.host.clock.now(), source, port, name, f.n, true, f.message);
      this.open(id, source, port, name);
    });
    this.folds.set(id, f);
  }

  private write(t: number, source: string, port: string, name: string, count: number, folded: boolean, message: string): void {
    this.written++;
    const events = this.host.events();
    if (events !== null) events.line(t, source, 'rx-error', `error=${name}; count=${count}${folded ? '; folded=yes' : ''}; port=${port}; message=${message}`);
    if (source !== SESSION) {
      const what = folded ? `${count} more receive errors (${name}) on its port in the last ${RX_FOLD_MS / 1000} s` : `A receive error (${name}) on its port`;
      this.host.note(source, { t, kind: 'rxError', count, message: `${what}: bytes may have been lost or garbled. The link went on.`, raw: message });
    }
    if (this.host.debug) this.host.debug(t, source, { error: name, count, folded, port, message });
  }
}
