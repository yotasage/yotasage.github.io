// Reads Instrument control's debug log for the analysis scripts, in either format, told apart by each file's header:
//   format 1 (R4, before G6b): one file, the events and the SCPI trace as `send`, `reply` and `timeout` lines;
//   format 2 (G6b): a session is two files, the events (`InstrumentControl_debug_<date>_<time>.txt`, header
//     `format 2, events`) and the trace (`…_trace.txt`, `format 2, trace`: one line per exchange, `reply`/`timeout`
//     with `ms`/`waited_ms` (the send was at the line's time minus it), `send` for a write, `same n=…; max_ms=…` for
//     repeats of the instrument's last reply); one file with both is `format 2` alone. G7's capture files (header
//     `debug capture, format 2` or `format 2, capture`) hold every exchange of a window, unfolded, between a
//     `capture-begin` and a `capture-end` line.
// G9a's download of an events file (header `format 2, download`: a contents block, then the events file and each
// capture between `# ----- begin <events|capture>: <name>; bytes=n -----` and `# ----- end … -----` lines,
// lib/bench/worker/debugdownload.ts) is read as the events file and its captures: `session` lists each section as a
// file of its own (`section`), and `lines` gives a section's lines only. The trace downloaded beside it as
// `<name>_trace.txt.gz` is found by that exact name as for an events file.
// Format 2's trace lines are read by the rules of `expand` in lib/debuglog/trace2.ts (ported here so the scripts run
// without a build; check.mjs compares the two on a synthetic session). A `.gz` file is read through gunzip.
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { basename } from 'node:path';

/** The lines of a file (plain or `.gz`), without line ends; for a file of `session` that is a section of a download
 * (`{ path, section }`), only that section's lines. */
export function lines(file) {
  const path = typeof file === 'string' ? file : file.path;
  let input = createReadStream(path);
  if (path.endsWith('.gz')) input = input.pipe(createGunzip());
  const rl = createInterface({ input, crlfDelay: Infinity });
  if (typeof file === 'string' || file.section === undefined) return rl;
  return sectionLines(rl, file.section);
}

/** A download's section line: begin or end, events or capture, its name. */
export const SECTION_RE = /^# ----- (begin|end) (events|capture): ([^;]+?)(?:; (bytes=\d+|newline_added=yes))? -----$/;

/** The lines between a section's begin and end lines (`section`: `events`, or a capture's file name). */
async function* sectionLines(rl, section) {
  let inside = false;
  for await (const l of rl) {
    const m = l.startsWith('# ----- ') ? SECTION_RE.exec(l) : null;
    if (m !== null && (m[2] === 'events' ? 'events' : m[3]) === section) {
      if (m[1] === 'end') {
        rl.close();
        return;
      }
      inside = true;
      continue;
    }
    if (inside) yield l;
  }
}

/** A file's name for the scripts' output (a download's section: `<path> [<section>]`). */
export const label = (f) => (f.section === undefined ? f.path : `${f.path} [${f.section}]`);

/** The sections of a download, from its contents block: the events and each capture by file name. */
async function downloadSections(path) {
  const out = [{ path, kind: 'events', section: 'events' }];
  for await (const l of lines(path)) {
    if (l === '# contents: end' || l.startsWith('# ----- ')) break;
    const m = /^# contents: capture [^;]+; file=([^;]+);/.exec(l);
    if (m !== null) out.push({ path, kind: 'capture', section: m[1] });
  }
  return out;
}

async function firstLine(path) {
  for await (const l of lines(path)) return l;
  return '';
}

/** What a file is, from its first line (or, for a part without the header, its name):
 * 'format1' | 'events' | 'trace' | 'one' (format 2, both in one file) | 'capture' | 'download' (G9a) | null. */
export function kindOf(head, path) {
  const m = /debug log, format (\d+)(?:, (\w+))?\s*$/.exec(head); // `download` too (G9a)
  if (m) return m[1] === '1' ? 'format1' : (m[2] ?? 'one');
  if (/debug capture, format 2/.test(head)) return 'capture';
  const name = basename(path);
  if (/_trace(-\d+)?\.txt(\.gz)?$/.test(name)) return 'trace';
  if (/^capture-/.test(name)) return 'capture';
  return null;
}

/** The files of a session: the paths given, each with its kind; for an events file given without its trace, the
 * trace by its exact name beside it (`<stem>_trace.txt`, or `.txt.gz`) when it exists. */
export async function session(paths) {
  const files = [];
  for (const path of paths) {
    const kind = kindOf(await firstLine(path), path);
    if (kind === null) throw new Error(`${path}: not a debug log (no "debug log, format n" header, not a _trace or capture- name)`);
    if (kind === 'download') files.push(...(await downloadSections(path)));
    else files.push({ path, kind });
  }
  const ev = files.find((f) => f.kind === 'events');
  if (ev !== undefined && !files.some((f) => f.kind === 'trace')) {
    const stem = ev.path.replace(/(_part-\d+)?\.txt(\.gz)?$/, '');
    for (const p of [`${stem}_trace.txt`, `${stem}_trace.txt.gz`]) {
      if (existsSync(p)) {
        files.push({ path: p, kind: kindOf(await firstLine(p), p) ?? 'trace' });
        break;
      }
    }
  }
  return files;
}

/** A line split into its four fields, or null for a comment, an empty line or one without them. */
export function split4(line) {
  if (line === '' || line.charCodeAt(0) === 35) return null;
  const a = line.indexOf('\t');
  const b = line.indexOf('\t', a + 1);
  const c = line.indexOf('\t', b + 1);
  if (a < 0 || b < 0 || c < 0) return null;
  return [line.slice(0, a), line.slice(a + 1, b), line.slice(b + 1, c), line.slice(c + 1)];
}

/** The `key=value; …` pairs of a details text, with format.ts's quoting undone (trace2.ts's `parseDetails`). */
export function parseDetails(s) {
  const out = {};
  let i = 0;
  const n = s.length;
  while (i < n) {
    const eq = s.indexOf('=', i);
    if (eq < 0) break;
    const k = s.slice(i, eq);
    let j = eq + 1;
    let v = '';
    if (s.charCodeAt(j) === 34) {
      j++;
      while (j < n) {
        const c = s.charCodeAt(j);
        if (c === 92 && j + 1 < n) {
          v += s[j + 1];
          j += 2;
        } else if (c === 34) {
          j++;
          break;
        } else {
          v += s[j];
          j++;
        }
      }
      const semi = s.indexOf('; ', j);
      i = semi < 0 ? n : semi + 2;
    } else {
      const semi = s.indexOf('; ', j);
      const end = semi < 0 ? n : semi;
      v = s.slice(j, end);
      i = semi < 0 ? n : semi + 2;
    }
    out[k] = v;
  }
  return out;
}

const num = (v) => (v === undefined || v === '?' ? NaN : Number(v));

export const TRACE_KINDS = new Set(['reply', 'timeout', 'send', 'same']);

/** Format 2's trace lines, one at a time, as exchanges (expand's rules, per key in the file's order):
 *   { kind: 'reply', t, tSend, key, cmd, text, ms, above }   a send and its reply (tSend = t − ms)
 *   { kind: 'timeout', t, tSend, key, cmd, ms, above }       a send and no reply (ms = waited_ms)
 *   { kind: 'send', t, key, cmd }                            a send no reply followed (a write, or held long: see above)
 *   { kind: 'same', t, from, key, cmd, text, n, maxMs }      n more replies like the key's last reply line, after `from`
 *                                                            (the key's line before), the last at t; none slower than maxMs.
 *                                                            With cmd= in the line: like the key's last reply line of that
 *                                                            command (a status question), after that command's line before
 * `above` (send=above): the send was written as a `send` line before, so it is no write. A `same` line with no reply
 * line of its key before it (a part that starts mid-fold) gives null and counts in `unplaced`. */
export class TraceReader {
  base = new Map();
  prevT = new Map();
  byCmd = new Map();
  unplaced = 0;

  /** `p`: the four fields (split4); `t`: the line's time in ms. */
  read(p, t) {
    const key = p[1];
    const kind = p[2];
    if (!TRACE_KINDS.has(kind)) return null;
    const d = parseDetails(p[3]);
    if (kind === 'same' && d.cmd !== undefined) {
      const r = this.byCmd.get(key)?.get(d.cmd);
      if (r === undefined) {
        this.unplaced++;
        return null;
      }
      const from = r.t;
      r.t = t;
      return { kind, t, from, key, cmd: d.cmd, text: r.text, n: num(d.n), maxMs: num(d.max_ms) };
    }
    const before = this.prevT.get(key);
    this.prevT.set(key, t);
    if (kind === 'reply') {
      const ms = num(d.ms);
      const r = { kind, t, tSend: t - ms, key, cmd: d.cmd ?? '', text: d.text ?? '', ms, above: d.send === 'above' };
      this.base.set(key, r);
      if (!this.byCmd.has(key)) this.byCmd.set(key, new Map());
      this.byCmd.get(key).set(r.cmd, { text: r.text, t });
      return r;
    }
    if (kind === 'timeout') {
      this.base.set(key, null);
      this.byCmd.delete(key);
      const ms = num(d.waited_ms);
      return { kind, t, tSend: t - ms, key, cmd: d.cmd ?? '', ms, above: d.send === 'above' };
    }
    if (kind === 'send') {
      this.base.set(key, null);
      this.byCmd.delete(key);
      return { kind, t, key, cmd: d.cmd ?? '' };
    }
    const r = this.base.get(key);
    if (r === undefined || r === null || before === undefined) {
      this.unplaced++;
      return null;
    }
    return { kind, t, from: before, key, cmd: r.cmd, text: r.text, n: num(d.n), maxMs: num(d.max_ms) };
  }
}

/** A `same` record as expand gives it back: its n exchanges spread evenly after `from`, each send maxMs before its
 * reply, the reply's own ms not kept (NaN). For checks; the scripts count a fold without spreading it. */
export function spread(r) {
  const out = [];
  for (let i = 1; i <= r.n; i++) {
    const tr = r.from + ((r.t - r.from) * i) / r.n;
    out.push({ t: tr - r.maxMs, key: r.key, kind: 'send', cmd: r.cmd, text: '', ms: NaN, folded: true });
    out.push({ t: tr, key: r.key, kind: 'reply', cmd: r.cmd, text: r.text, ms: NaN, folded: true, maxMs: r.maxMs });
  }
  return out;
}

/** A record as expand's tuples (send before its reply or timeout unless `above`). For checks. */
export function tuplesOf(r) {
  if (r.kind === 'same') return spread(r);
  if (r.kind === 'send') return [{ t: r.t, key: r.key, kind: 'send', cmd: r.cmd, text: '', ms: NaN }];
  const out = [];
  if (!r.above) out.push({ t: r.tSend, key: r.key, kind: 'send', cmd: r.cmd, text: '', ms: NaN });
  out.push({ t: r.t, key: r.key, kind: r.kind, cmd: r.cmd, text: r.kind === 'reply' ? r.text : '', ms: r.ms });
  return out;
}
