// A saved log as a read-only source (S5d3, D250–D253): the worker reads the file in slices of 1 MiB (never the whole
// file at once, so a 50 MB log does not hold the worker or the page), hands each line to the core with its own time
// (lib/serial/logfile.ts; NaN when the line has none) and reports the bytes read as `rxBytes`, which the page shows as
// the wait's progress. It sends nothing; once read it is closed (the tab stays, its lines in the store).

import { LogTimes } from '../logfile';
import type { Source, SourceHost } from './sources';
import type { SourceCounters, SourceSpec } from './protocol';

export const FILE_SLICE = 1 << 20;
const LF = 10;
const encoder = new TextEncoder();
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

export class FileSource implements Source {
  private rx = 0;
  private lines = 0;
  private stopped = false;
  private done = false;

  constructor(private readonly spec: Extract<SourceSpec, { kind: 'file' }>, private readonly host: SourceHost) {}

  async start(): Promise<void> {
    this.host.state({ kind: 'opening' });
    void this.read().then(
      () => {
        this.done = true;
        if (!this.stopped) this.host.state({ kind: 'closed' });
      },
      (e: unknown) => {
        const err = e instanceof Error ? e : new Error(String(e));
        this.host.state({ kind: 'failed', name: err.name, message: err.message });
      },
    );
  }

  private async read(): Promise<void> {
    const { file, name } = this.spec;
    const times = new LogTimes(name, this.spec.modified ?? 0);
    const dec = new TextDecoder('utf-8');
    let rest = '';
    const line = (raw: string) => {
      const text = raw.charCodeAt(raw.length - 1) === 13 ? raw.slice(0, -1) : raw;
      const { t, cut } = times.read(text);
      this.host.chunk(encoder.encode(`${cut ? text.slice(cut) : text}\n`), t);
      this.lines++;
    };
    for (let at = 0; at < file.size && !this.stopped; at += FILE_SLICE) {
      const bytes = new Uint8Array(await file.slice(at, Math.min(file.size, at + FILE_SLICE)).arrayBuffer());
      if (this.stopped) return;
      // whole lines of this slice; a line cut by the slice's end waits for the next
      const last = bytes.lastIndexOf(LF);
      const text = rest + dec.decode(bytes, { stream: true });
      const parts = text.split('\n');
      rest = parts.pop() ?? '';
      for (const p of parts) line(p);
      this.rx = at + bytes.length;
      if (last < 0 && rest.length > 1 << 24) {
        line(rest);
        rest = '';
      }
      await pause();
    }
    if (this.stopped) return;
    rest += dec.decode();
    if (rest !== '') line(rest);
  }

  async send(): Promise<void> {
    throw Object.assign(new Error('A saved log is read-only.'), { name: 'NotSupportedError' });
  }

  async signals(): Promise<void> {}

  async choose(): Promise<void> {}

  async rescan(): Promise<void> {}

  async sendBreak(): Promise<void> {}

  clearQueue(): void {}

  async close(): Promise<void> {
    this.stopped = true;
    if (!this.done) this.host.state({ kind: 'closed' });
  }

  count(c: SourceCounters): void {
    c.rxBytes = this.rx;
    c.rxChunks = this.lines;
  }
}
