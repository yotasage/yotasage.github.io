// Instrument control's capture files (G7b, docs/debug-log/plan.md "Keeping faults on long runs"; the engine is
// lib/debuglog/capture.ts): the capture engine's sink mapped to the session's debug folder in OPFS. Each capture is a
// small file of its own next to the session's parts, `<session>_capture-<nnnn>-<reason>.txt` (the number counts the
// captures of the session in the order they opened, so the names sort by time and say why), written slice by slice
// through a sync access handle, closed when the capture ends, then compressed as the other closed debug parts are
// (compress.ts, the debug files' policy) to `<name>.txt.gz`, its stored size handed back to the engine's budget
// (`CaptureEngine.stored`). A capture the budget drops is removed (plain and `.gz`). Captures of an earlier worker's
// session are found with its files (`foundCaptures`) and deleted with the session's folder.

import type { CaptureFile, CaptureInfo, CaptureSink, PartDir, PartFile } from '../../debuglog';
import { GZ, gzipPlainSize, settlePair } from '../log/gzip';
import type { DirLike } from '../../serial/logger/files';

/** A capture file's name: `<session>_capture-<nnnn>-<trigger>.txt`, maybe `.gz` (G8b: a part's recovery
 * `…-episode-close-<source>`, the source in lower case letters, digits and hyphens). */
export const CAPTURE_RE = /^(.+)_(capture-\d+-[a-z0-9-]+)\.txt(\.gz)?$/;

const ENC = new TextEncoder();

/** One capture on disk: its plain bytes, and its stored bytes once compressed (null until then). */
export interface CaptureEntry {
  /** The engine's stem (`capture-0007-link-timeout`). */
  stem: string;
  /** The plain file's name in the folder (`<session>_<stem>.txt`). */
  file: string;
  plain: number;
  stored: number | null;
  /** Ended (closed): it can be compressed. */
  done: boolean;
}

/** The sum of captures' sizes: plain, and stored (a capture not compressed counts plain). */
export function captureSizes(list: Iterable<CaptureEntry>): { n: number; plain: number; stored: number } {
  let n = 0;
  let plain = 0;
  let stored = 0;
  for (const c of list) {
    n++;
    plain += c.plain;
    stored += c.stored ?? c.plain;
  }
  return { n, plain, stored };
}

/** The capture engine's sink on the session's folder (the same `PartDir` as its parts: the folder is made at the
 * first file, so nothing is stored before something is written). */
export class OpfsCaptures implements CaptureSink {
  /** By stem, in the order they began. */
  readonly entries = new Map<string, CaptureEntry>();

  constructor(
    private readonly dir: PartDir,
    private readonly session: string,
    private readonly changed: () => void,
  ) {}

  fileOf(stem: string): string {
    return `${this.session}_${stem}.txt`;
  }

  async begin(stem: string, _info: Readonly<CaptureInfo>): Promise<CaptureFile> {
    const file = this.fileOf(stem);
    const h: PartFile = await this.dir.create(file);
    const e: CaptureEntry = { stem, file, plain: 0, stored: null, done: false };
    this.entries.set(stem, e);
    return {
      write: (text) => {
        const bytes = ENC.encode(text);
        const r = h.write(bytes);
        e.plain += bytes.length;
        return r;
      },
      end: async () => {
        await h.flush();
        await h.close();
        e.done = true;
        this.changed();
        return e.plain;
      },
    };
  }

  async remove(stem: string): Promise<void> {
    this.entries.delete(stem);
    await this.dir.remove(this.fileOf(stem));
    this.changed();
  }

  /** Ended captures not compressed yet. */
  pending(): CaptureEntry[] {
    const out: CaptureEntry[] = [];
    for (const e of this.entries.values()) if (e.done && e.stored === null) out.push(e);
    return out;
  }
}

/** The capture files of an earlier worker's session folder (a crash, a reload), by stem, each with its
 * plain size and its stored size when it is kept compressed. A capture cut by a crash reads as far as it got. */
export async function foundCaptures(dir: DirLike): Promise<Map<string, CaptureEntry>> {
  const names = new Map<string, string>();
  for await (const h of dir.values()) {
    const m = h.kind === 'file' ? CAPTURE_RE.exec(h.name) : null;
    if (m === null) continue;
    const plain = m[3] === undefined ? h.name : h.name.slice(0, -GZ.length);
    names.set(plain, m[2]);
  }
  const out = new Map<string, CaptureEntry>();
  for (const [file, stem] of [...names].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const state = await settlePair(dir, file);
    if (state === 'none') continue;
    const b = await (await dir.getFileHandle(state === 'gz' ? file + GZ : file)).getFile();
    const plain = state === 'gz' ? await gzipPlainSize(b) : b.size;
    out.set(stem, { stem, file, plain, stored: state === 'gz' ? b.size : null, done: true });
  }
  return out;
}
