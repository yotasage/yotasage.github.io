// Instrument control, step K3: the page's side of the console (D64) and of nicknames (D65). Framework-free.
// The worker gives its reasons in English (every worker message does); the page shows them in the visitor's
// language through `whyOf`, which turns each reason the worker or the gate can give into a word key and its values.
// A reason it does not know is shown as the worker wrote it (`bench.con.why.other`), so nothing is ever hidden.
// The page checks a line before it posts it (`pageRefusal`): a line the gate refuses whatever the instrument
// (";", a line break, a line that is not a query, MEAS/READ/DATA/HCOP/LOG) never reaches the worker. Whether a query
// is on the instrument's own read-only list is the worker's to say, as only it holds the driver.

import { consoleRefusal, type Policy } from '../scpi/policy';

/** Every query passes the list check here: the list is the driver's, in the worker. */
class AnyQuery extends Set<string> {
  override has(): boolean {
    return true;
  }
}
const PAGE_POLICY: Policy = { allow: new Set<string>(), console: new AnyQuery() };

/** Why the console's line is refused before it is posted, in the gate's English, or null when it may go. */
export function pageRefusal(line: string): string | null {
  return consoleRefusal(line, PAGE_POLICY);
}

/** A reason as a word key (under `bench.`) and its values. */
export interface Why {
  key: string;
  vars?: Record<string, string>;
}

const RULES: readonly [RegExp, string, readonly string[]][] = [
  [/^One query per line/, 'con.why.semicolon', []],
  [/^The command holds a (line break or a )?character/, 'con.why.bytes', []],
  [/^The command is empty\.$/, 'con.why.empty', []],
  [/^"(.+)" is not a query\./, 'con.why.notQuery', ['line']],
  [/^([A-Z]+) queries are not sent/, 'con.why.never', ['what']],
  [/^"(.+)" is not on the list of read-only queries/, 'con.why.notListed', ['line']],
  [/ is not connected: connect it first\.$/, 'con.why.notConnected', []],
  [/ is paused for its front panel/, 'con.why.paused', []],
  [/^No instrument /, 'con.why.gone', []],
  [/^A name cannot hold/, 'nick.why.bad', []],
  [/^A name has at most (\d+) characters \(this one has (\d+)\)\.$/, 'nick.why.long', ['max', 'n']],
  [/ is not streaming: nothing was sent\.$/, 'stream.why.notStreaming', []],
  [/ is busy: try again in a moment\.$/, 'stream.why.busy', []],
  [/ still streams after "DATA:STREAM 0"/, 'stream.why.still', []],
  [/ stopped streaming but was not identified \((.+)\)\.$/, 'stream.why.unknown', ['why']],
  [/ is not known to be an HMC8012 meter, so nothing was sent/, 'stream.why.notMeter', []],
  // X9 (D81): the lock on the real instruments (scpi/policy.ts NOT_TRIED).
  [/^Not tried on the real instruments yet/, 'untried', []],
  // M6a: the clocks (worker/clocks.ts, drivers/clock.ts) and the combined file (worker/combine.ts, log/combine.ts).
  [/^Its own log runs: /, 'clock.why.ownLog', []],
  [/^(It did not say whether its own log runs|It answered ".*" when asked whether its own log runs)/, 'clock.why.ownLogUnknown', []],
  [/^A supply is set only when it is ticked/, 'clock.why.supply', []],
  [/^It is not connected\.$/, 'clock.why.notConnected', []],
  [/^No such instrument\.$/, 'con.why.gone', []],
  [/^This version reads the clock of an HMC8012 or HMC8042 only\.$/, 'clock.why.model', []],
  [/^Its clock could not be read, so it was not set: (.+)$/, 'clock.why.unread', ['why']],
  [/^Set, but not measured after: (.+)$/, 'clock.why.notAfter', ['why']],
  [/^The clocks are being set/, 'clock.why.busy', []],
  [/^A combined file is being made/, 'comb.why.busy', []],
  [/^(.+) is still being written: stop its log first\.$/, 'comb.why.writing', ['name']],
  [/^(.+) and (.+) of (.+) overlap in time: combine them one at a time\.$/, 'comb.why.overlap', ['a', 'b', 'inst']],
  [/^(.+) does not say (the meter's ADC rate|the supply's poll interval)/, 'comb.why.period', ['name']],
  [/^(.+) is of another kind of instrument than the files of /, 'comb.why.kind', ['name']],
  [/^(\S+) (is not a data file of Instrument control|has no column line|has columns a combined file does not know|has a column line a combined file does not know|does not say its)/, 'comb.why.notData', ['name']],
  [/^No such file\.$/, 'comb.why.gone', []],
  // M6b: the files on a meter (worker/stick.ts, drivers/hmc8012files.ts) and what waits for them (tools.ts, BL537).
  [/^A supply’s files are not read by this version/, 'stick.why.supply', []],
  [/^This version reads the files of an HMC8012 only\.$/, 'stick.why.model', []],
  [/^The tool is logging this meter: stop its log first/, 'stick.why.logging', []],
  [/^Its files are being listed or read already/, 'stick.why.already', []],
  [/^Its files are being listed or read: the console waits/, 'stick.why.console', []],
  [/^Its files are being listed or read: wait for that, or cancel it\.$/, 'stick.why.clock', []],
  [/^The files of (\S+) are being listed or read: /, 'stick.why.busyCmd', ['inst']],
  [/^The meter did not list "(.*)" in its USB stick/, 'stick.why.notListedExt', ['name']],
  [/^The meter did not list "(.*)" in its internal memory/, 'stick.why.notListedInt', ['name']],
  [/^The storage is not open yet\.$/, 'stick.why.storage', []],
  [/^The meter’s own log is running: stop it at the meter first/, 'stick.why.ownLog', []],
  [/^The meter did not say whether its own log runs/, 'stick.why.ownLogUnknown', []],
  [/^"(.*)" is not a name this version asks the meter for\.$/, 'stick.why.name', ['name']],
  [/^No file of it is being read\.$/, 'stick.why.noRead', []],
  [/^The meter was still sending after (\d+) s: the file was not kept\.$/, 'stick.why.stillSending', ['s']],
  // BL542: the rest of the worker's sentences (lib/bench/worker/*.ts); whyrules.test.ts fails on one not here.
  [/^It is gone\.$/, 'con.why.gone', []],
  [/ is not connected\.$/, 'con.why.notConnected', []],
  [/^The storage is not open\.$/, 'stick.why.storage', []],
  [/^(.+) is still being written\.$/, 'comb.why.writing', ['name']],
  [/^The worker has ended\.$/, 'why.ended', []],
  [/^The worker has shut down\.$/, 'why.shutDown', []],
  [/^The worker has not started\.$/, 'why.notStarted', []],
  [/^The storage could not be opened\.$/, 'why.storageFailed', []],
  [/^The page speaks protocol (\S+), the worker (\S+): reload the page\.$/, 'why.protocol', ['page', 'worker']],
  [/^Web Serial is not available here/, 'why.noSerial', []],
  [/^Its USB port is stuck: /, 'why.stuck', []],
  [/^The simulated instruments are switched off\.$/, 'why.simOff', []],
  [/^(.+) did not answer on a free port/, 'why.noAnswer', ['inst']],
  [/^No port .+\.$/, 'why.noPort', []],
  [/^The port is busy or has gone\.$/, 'why.portBusy', []],
  [/^(.+) has no driver: it cannot be logged\.$/, 'why.noDriver', ['inst']],
  [/^(.+) is connected: disconnect it first\.$/, 'why.connected', ['inst']],
  [/^(.+) is not hidden\.$/, 'why.notHidden', ['inst']],
  [/^(.+) is still being written: stop the debug log first\.$/, 'why.debugWriting', ['name']],
  [/^No diagnostics for (.+): it has not connected in this visit\.$/, 'why.noDiag', ['inst']],
  [/^(.+) is not logging: a stop time is set for a log that runs\.$/, 'stop.why.notLogging', ['inst']],
  [/^Nothing is logging: a stop time is set with Start/, 'stop.why.nothing', []],
  [/^Pick at least one data file\.$/, 'comb.why.none', []],
  [/^At most (\d+) files go into one combined file\.$/, 'comb.why.max', ['max']],
  [/^A file is picked twice\.$/, 'comb.why.twice', []],
  // The folder copy (worker/folder.ts): its refusals, and its state's own texts, which a save can reject with.
  [/^The browser storage is not available, so there is nothing to copy\.$/, 'folder.why.storage', []],
  [/^No folder is set: pick one first\.$/, 'folder.why.none', []],
  [/^(.+) is being copied: it is joined in the folder when its log stops\.$/, 'folder.why.copying', ['name']],
  [/^(.+) is being copied to the folder: delete it once the copy is done\.$/, 'folder.why.delete', ['name']],
  [/^(.+) could not be joined in the folder\.$/, 'folder.why.join', ['name']],
  [/^(.+?) could not be saved to the folder: (.+)$/, 'folder.why.save', ['name', 'why']],
  [/^The folder "(.+)" can no longer be written/, 'folder.refused', ['name']],
  [/^Copying to the folder "(.+)" failed: (.+?\.) The files are kept in the browser/, 'folder.failed', ['name', 'why']],
];

/** The reason `text` (the worker's or the gate's English) in the page's words: a key under `bench.` and values. */
export function whyOf(text: string): Why {
  for (const [re, key, names] of RULES) {
    const m = re.exec(text);
    if (m === null) continue;
    if (names.length === 0) return { key: `bench.${key}` };
    const vars: Record<string, string> = {};
    names.forEach((n, i) => (vars[n] = m[i + 1]));
    return { key: `bench.${key}`, vars };
  }
  return { key: 'bench.con.why.other', vars: { why: text } };
}

/** The console's memory for the visit (D64): the last 50 lines sent per instrument (Up/Down recall) and the last
 * answers shown, so turning a card or opening the details again keeps them. */
export const HISTORY_MAX = 50;
export const SHOWN_MAX = 20;

export interface Answer {
  id: number;
  sent: string;
  text: string;
  t: number;
  ms: number | null;
  timeout: boolean;
  errors: readonly string[];
}

export class ConsoleMemory {
  private readonly lines = new Map<string, string[]>();
  private readonly answers = new Map<string, Answer[]>();
  private next = 1;

  history(key: string): readonly string[] {
    return this.lines.get(key) ?? [];
  }

  /** Keeps a line sent (the same line twice in a row once), the newest last, at most `HISTORY_MAX`. */
  remember(key: string, line: string): void {
    const list = this.lines.get(key) ?? [];
    if (list[list.length - 1] !== line) list.push(line);
    if (list.length > HISTORY_MAX) list.splice(0, list.length - HISTORY_MAX);
    this.lines.set(key, list);
  }

  shown(key: string): readonly Answer[] {
    return this.answers.get(key) ?? [];
  }

  add(key: string, a: Omit<Answer, 'id'>): readonly Answer[] {
    const list = [...(this.answers.get(key) ?? []), { ...a, id: this.next++ }].slice(-SHOWN_MAX);
    this.answers.set(key, list);
    return list;
  }

  clear(key: string): void {
    this.answers.delete(key);
  }
}

/** Up/Down through `history` from `at` (`history.length`: the field being typed, not in the history). Returns the
 * new position, or `at` when there is nowhere to go. */
export function recall(history: readonly string[], at: number, dir: -1 | 1): number {
  const n = at + dir;
  return n < 0 || n > history.length ? at : n;
}
