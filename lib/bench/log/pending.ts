// BL524 (D72): the events kept between two runs (EventLog's kept lines, at most PENDING_MAX) are also in
// `pending-events.txt` in the session folder, so a tab that dies before the next run does not lose them: recovery on
// the next load turns a left one into an events file of its own (`recoverPending`, before `tidy`, which would remove
// a file no manifest lists).
//
// Cost: each kept line is appended at once through a sync access handle (one write of one line, as a data row), and
// the file is flushed at most once per the store's `flushMs`, from a timer, as the journal does. Nothing is rewritten
// per line: when the oldest kept lines go (more than PENDING_MAX), the file grows until it holds twice PENDING_MAX
// lines and is then rewritten once with the kept ones (`rewrite`), so a rewrite of 20 000 lines comes at most once
// per 20 000 events. Recovery keeps the last PENDING_MAX whole lines and counts the rest as not kept.
//
// When the kept lines reach an events file (`EventLog.start`) the file is cut to nothing at once (`clear`: the same
// handle, no wait), so a line is never in both; the store's shutdown closes the handle and removes the file when it
// is empty. The handle is made on the first line (a page that is only looked at leaves no file); lines written
// before it is ready wait in memory. A failure (no sync handles, a full disk) is one entry in the store's `errors`,
// and the lines stay kept in memory as before.

import type { Clock } from '../clock';
import { errName, removeIfThere, syncHandle, type DirLike, type SyncHandle } from '../../serial/logger/files';
import { sessionDirs } from '../../serial/logger/recover';

export const PENDING_FILE = 'pending-events.txt';
/** The first line of a rewritten file: how many earlier lines were not kept. */
const DROPPED = '# dropped=';
const ENC = new TextEncoder();
const message = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

export class PendingEvents {
  /** Lines in the file (comments not counted). */
  lines = 0;
  private h: SyncHandle | null = null;
  private opening = false;
  private failed = false;
  private wait: Uint8Array[] = [];
  private size = 0;
  private dirty = false;
  private cancel: (() => void) | null = null;
  private closed = false;

  constructor(
    private readonly dir: DirLike,
    private readonly clock: Clock,
    private readonly flushMs: number,
    private readonly errors: string[],
  ) {}

  /** Appends one kept line (ends in LF). */
  append(text: string): void {
    this.lines++;
    this.put(ENC.encode(text));
  }

  /** Rewrites the file with `lines` (the kept ones), `dropped` earlier lines not kept. */
  rewrite(lines: readonly string[], from: number, dropped: number): void {
    this.clear();
    this.put(ENC.encode(`${DROPPED}${dropped}\n`));
    for (let at = from; at < lines.length; at += 500) this.put(ENC.encode(lines.slice(at, Math.min(at + 500, lines.length)).join('')));
    this.lines = lines.length - from;
  }

  /** The kept lines reached an events file: the file is cut to nothing. */
  clear(): void {
    this.lines = 0;
    this.wait = [];
    if (this.size === 0) return;
    this.size = 0;
    if (this.h === null) return;
    try {
      this.h.truncate(0);
    } catch (e) {
      this.fail(e);
    }
    this.mark();
  }

  private put(data: Uint8Array): void {
    if (this.failed || this.closed) return;
    if (this.h === null) {
      this.wait.push(data);
      this.size += data.length;
      if (!this.opening) void this.open();
      return;
    }
    try {
      const n = this.h.write(data, { at: this.size });
      if (n !== data.length) throw new Error(`wrote ${n} of ${data.length} bytes`);
    } catch (e) {
      this.fail(e);
      return;
    }
    this.size += data.length;
    this.mark();
  }

  private async open(): Promise<void> {
    this.opening = true;
    try {
      const h = await syncHandle(this.dir, PENDING_FILE);
      if (this.closed) {
        h.close();
        return;
      }
      this.h = h;
      h.truncate(0);
      const wait = this.wait;
      this.wait = [];
      this.size = 0;
      for (const d of wait) this.put(d);
    } catch (e) {
      this.fail(e);
    } finally {
      this.opening = false;
    }
  }

  private mark(): void {
    this.dirty = true;
    if (this.cancel !== null || this.closed) return;
    this.cancel = this.clock.timer(this.flushMs, () => {
      this.cancel = null;
      this.flush();
    });
  }

  private flush(): void {
    if (!this.dirty || this.h === null) return;
    this.dirty = false;
    try {
      this.h.flush();
    } catch (e) {
      this.fail(e);
    }
  }

  private fail(e: unknown): void {
    if (!this.failed) this.errors.push(`${PENDING_FILE}: ${message(e)}`);
    this.failed = true;
    this.wait = [];
  }

  /** At the store's shutdown: flushes and closes the handle; an empty file is removed. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.cancel?.();
    this.cancel = null;
    const h = this.h;
    this.h = null;
    if (h === null) return;
    const empty = h.getSize() === 0;
    try {
      h.flush();
    } catch {
      // closing anyway
    }
    h.close();
    if (empty) await removeIfThere(this.dir, PENDING_FILE).catch(() => undefined);
  }
}

/** What a dead session's file held: its whole lines (the last `max`) and how many earlier ones were not kept. */
export function parsePending(text: string, max: number): { lines: string[]; dropped: number } {
  const end = text.lastIndexOf('\n');
  let dropped = 0;
  const lines: string[] = [];
  if (end < 0) return { lines, dropped };
  for (const l of text.slice(0, end).split('\n')) {
    if (l.startsWith(DROPPED)) dropped += Number(l.slice(DROPPED.length)) || 0;
    else if (l !== '' && l[0] !== '#') lines.push(`${l}\n`);
  }
  if (lines.length > max) dropped += lines.splice(0, lines.length - max).length;
  return { lines, dropped };
}

/** Recovery (BL524): each `pending-events.txt` left by a session that is not alive is handed to `adopt` (which
 * writes it as an events file) and then removed. Returns the number of files made. Call before `tidy`. */
export async function recoverPending(
  root: DirLike, alive: (session: string) => boolean, adopt: (text: string, session: string) => boolean,
): Promise<number> {
  let n = 0;
  for (const dir of await sessionDirs(root)) {
    if (alive(dir.name)) continue;
    let text: string;
    try {
      text = await (await (await dir.getFileHandle(PENDING_FILE)).getFile()).text();
    } catch (e) {
      if (errName(e) === 'NotFoundError') continue;
      throw e;
    }
    if (adopt(text, dir.name)) n++;
    await removeIfThere(dir, PENDING_FILE);
  }
  return n;
}
