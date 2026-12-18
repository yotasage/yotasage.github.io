// G9a (docs/debug-log/retention.md, the owner's answer 4: "one text file with the events and the captures, and the
// trace as its own compressed file"): the download of a debug session's events file. One text file:
//
//   # Instrument control debug log, format 2, download
//   # <what the file is>
//   # contents: …            the contents block: the session, its files with their parts and time spans, what the
//   # contents: …            caps and the captures' budget dropped, and each capture with its reasons
//   # contents: end
//   # ----- begin events: <events file name>; bytes=<n> -----
//   <the events file, byte for byte>
//   # ----- end events: <events file name> -----
//   # ----- begin capture: <capture file name>; bytes=<n> -----
//   <the capture file, byte for byte>
//   # ----- end capture: <capture file name> -----
//   …                          (each capture, in the order they began)
//
// A section whose bytes do not end with a line end gets one before its end line, which then says `newline_added=yes`
// (a part or capture cut by a crash), so a reader takes back exactly `bytes` bytes. The trace is not in it: it is its
// own file, downloaded as `.gz` (`BenchDebug.blob(traceId, true)`). The file is a Blob of the parts' own Blobs (a part
// kept compressed unpacked by the browser's DecompressionStream into a Blob, BL558's streamed download), so nothing of
// it is held in the JS heap but the contents block and each capture's first and last 4 kB (its begin and end lines);
// a pause (a new task) between parts keeps the instruments' polls going. scripts/harness/bench/analysis/debugread.mjs
// reads it back.

import type { PartInfo } from '../../debuglog';
import { parseDetails } from '../../debuglog/trace2';
import { isoLocal, type TimeZone } from '../../serial/logger/format';
import { openPlain } from '../log/gzip';
import type { DirLike } from '../../serial/logger/files';
import type { CaptureEntry } from './debugcaptures';
import { PART_RE, type DebugFile } from './debugindex';

export const DOWNLOAD_HEAD = '# Instrument control debug log, format 2, download\n';
/** The section lines: `# ----- begin <kind>: <name>; bytes=<n> -----` and `# ----- end <kind>: <name>[; newline_added=yes] -----`. */
export const SECTION_RE = /^# ----- (begin|end) (events|capture): ([^;]+?)(?:; (bytes=\d+|newline_added=yes))? -----$/;

export interface DownloadInput {
  /** The session's folder in the browser's storage. */
  dir: DirLike;
  events: DebugFile;
  trace: DebugFile | null;
  /** Part names in order (the events', the trace's). */
  eventsParts: string[];
  traceParts: string[];
  /** This worker's sessions: the parts the caps removed, and the captures' budget (null for a session found on load:
   * the gaps in the parts' and captures' numbers say what went). */
  eventsDropped: readonly PartInfo[] | null;
  traceDropped: readonly PartInfo[] | null;
  capturesBudget: { dropped: number; limited: number; droppedBytes: number } | null;
  traceMode: string | null;
  zone: TimeZone;
  /** Unix ms now. */
  wall: number;
  /** Between two parts (default a new task). */
  pause?: () => Promise<void>;
}

const nextTask = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const DEC = new TextDecoder();
const EDGE = 4096;

/** The events file of a session with its captures as one text (see the head of this file). */
export async function eventsDownload(i: DownloadInput): Promise<Blob> {
  const pause = i.pause ?? nextTask;
  const t = (ms: number | null): string => (ms === null || !Number.isFinite(ms) ? '?' : isoLocal(ms, i.zone));
  const ev: Blob[] = [];
  for (const name of i.eventsParts) {
    ev.push(await openPlain(i.dir, name));
    await pause();
  }
  const caps: { e: CaptureEntry; b: Blob; begin: Record<string, string> | null; beginAt: string; end: Record<string, string> | null }[] = [];
  for (const e of i.events.caps.values()) {
    let b: Blob;
    try {
      b = await openPlain(i.dir, e.file);
    } catch {
      continue; // the budget dropped it meanwhile
    }
    const head = DEC.decode(await b.slice(0, EDGE).arrayBuffer());
    const tail = DEC.decode(await b.slice(Math.max(0, b.size - EDGE)).arrayBuffer());
    const bl = lineOf(head, 'capture-begin');
    const el = lineOf(tail, 'capture-end');
    caps.push({ e, b, begin: bl === null ? null : bl.d, beginAt: bl?.time ?? '?', end: el === null ? null : el.d });
    await pause();
  }

  const c: string[] = [];
  const f = i.events;
  c.push(`# One download of a debug session: this contents block, then the events file whole and each capture whole, each between a "# ----- begin" and a "# ----- end" line. The SCPI trace is a file of its own${i.trace === null ? ' (none in this session)' : `: ${i.trace.name}.gz`}.`);
  c.push(`contents: written=${t(i.wall)}; session=${f.session}; folder=${f.folder}; started=${t(f.started)}; ${f.state === 'ready' ? `stopped=${t(f.ended || null)}` : 'stopped=no (the worker ended without a stop: what reached the disk)'}`);
  c.push(...fileLines('events', f.name, f, i.eventsParts, i.eventsDropped, t));
  if (i.trace === null) c.push('contents: trace none (the SCPI trace was not ticked, or its mode wrote no rolling trace)');
  else c.push(...fileLines('trace', `${i.trace.name}.gz`, i.trace, i.traceParts, i.traceDropped, t, i.traceMode));
  // Captures: kept, and those the budget dropped (this worker's count, or the numbers missing).
  const nums = caps.map((x) => Number(/^capture-(\d+)/.exec(x.e.stem)?.[1] ?? NaN)).filter(Number.isFinite);
  const missing = gaps(nums);
  const stored = caps.reduce((n, x) => n + (x.e.stored ?? x.e.plain), 0);
  const b = i.capturesBudget;
  c.push(`contents: captures kept=${caps.length}; ${b !== null ? `dropped=${b.dropped}; dropped_bytes=${b.droppedBytes}; limited=${b.limited}` : `dropped=${missing.count}${missing.count > 0 ? ` (numbers ${missing.text})` : ''}; limited=? (the events' captures-limited lines)`}; stored_bytes=${stored}`);
  for (const x of caps) {
    const d: string[] = [`contents: capture ${x.e.stem}`, `file=${x.e.file}`, `from=${x.beginAt}`];
    const bd = x.begin ?? {};
    const ed = x.end ?? {};
    for (const k of ['span_s']) if (ed[k] !== undefined) d.push(`${k}=${ed[k]}`);
    for (const k of ['reason', 'source']) if (bd[k] !== undefined) d.push(`${k}=${bd[k]}`);
    if ((ed.severity ?? bd.severity) !== undefined) d.push(`severity=${ed.severity ?? bd.severity}`);
    if (ed.reasons !== undefined) d.push(`reasons=${ed.reasons}`);
    for (const k of ['exchanges', 'lost', 'stopped']) if (ed[k] !== undefined) d.push(`${k}=${ed[k]}`);
    if (x.end === null) d.push('cut=yes');
    d.push(`bytes=${x.b.size}`);
    c.push(d.join('; '));
  }
  c.push('contents: end');

  const parts: BlobPart[] = [DOWNLOAD_HEAD + c.map((l) => (l.startsWith('# ') ? l : `# ${l}`)).join('\n') + '\n'];
  await section(parts, 'events', f.name, ev);
  for (const x of caps) await section(parts, 'capture', x.e.file, [x.b]);
  return new Blob(parts, { type: 'text/plain' });
}

/** A section: its begin line, its Blobs, a line end if they lack one, its end line. */
async function section(out: BlobPart[], kind: 'events' | 'capture', name: string, blobs: Blob[]): Promise<void> {
  const bytes = blobs.reduce((n, b) => n + b.size, 0);
  out.push(`# ----- begin ${kind}: ${name}; bytes=${bytes} -----\n`, ...blobs);
  let last = 0x0a;
  for (let k = blobs.length - 1; k >= 0; k--) {
    if (blobs[k].size === 0) continue;
    last = new Uint8Array(await blobs[k].slice(blobs[k].size - 1).arrayBuffer())[0];
    break;
  }
  out.push(last === 0x0a ? `# ----- end ${kind}: ${name} -----\n` : `\n# ----- end ${kind}: ${name}; newline_added=yes -----\n`);
}

/** The first line of `kind` in a capture's head or tail, with its time and details. */
function lineOf(text: string, kind: string): { time: string; d: Record<string, string> } | null {
  const at = text.indexOf(`\tcapture\t${kind}\t`);
  if (at < 0) return null;
  const from = text.lastIndexOf('\n', at) + 1;
  const end = text.indexOf('\n', at);
  if (end < 0) return null; // cut inside the line
  const f = text.slice(from, end).split('\t');
  return f.length >= 4 ? { time: f[0], d: parseDetails(f[3]) } : null;
}

/** Whole numbers missing between the first and the last of `ns` (sorted or not), as "2–8, 11". */
function gaps(ns: number[]): { count: number; text: string } {
  const s = [...new Set(ns)].sort((a, b) => a - b);
  const runs: string[] = [];
  let count = 0;
  for (let k = 1; k < s.length; k++) {
    if (s[k] - s[k - 1] <= 1) continue;
    const a = s[k - 1] + 1;
    const z = s[k] - 1;
    count += z - a + 1;
    runs.push(a === z ? String(a) : `${a}–${z}`);
  }
  return { count, text: runs.join(', ') };
}

/** A file's contents lines: its parts (numbers, how many kept compressed, the span of their lines), then what its
 * cap removed (this worker's: each run of parts with its span and bytes; a found one: the numbers missing). */
function fileLines(which: 'events' | 'trace', name: string, f: DebugFile, names: string[], dropped: readonly PartInfo[] | null, t: (ms: number | null) => string, mode: string | null = null): string[] {
  const infos = new Map<string, PartInfo>();
  for (const p of f.sink !== null ? f.sink.parts() : f.infos) infos.set(p.name, p);
  const ns = names.map((n) => Number(PART_RE.exec(n)?.[3] ?? NaN)).filter(Number.isFinite);
  let packed = 0;
  let first: number | null = null;
  let last: number | null = null;
  for (const n of names) {
    const p = infos.get(n);
    if ((p !== undefined && p.stored !== null) || f.gz.has(n)) packed++;
    if (p !== undefined && p.first !== null && first === null) first = p.first;
    if (p !== undefined && p.last !== null) last = p.last;
  }
  const out = [`contents: ${which} file=${name}${which === 'trace' ? ' (a file of its own)' : ''}${mode !== null ? `; mode=${mode}` : ''}; parts=${names.length} (numbers ${runsText(ns)}); kept_compressed=${packed}; lines=${f.lines}; from=${t(first)}; to=${t(last)}`];
  if (dropped !== null) {
    if (dropped.length === 0) out.push(`contents: ${which} dropped=none`);
    for (const run of runsOf(dropped)) {
      const bytes = run.reduce((s, p) => s + p.bytes, 0);
      out.push(`contents: ${which} dropped parts=${runsText(run.map((p) => p.n))}; from=${t(run[0].first)}; to=${t(run[run.length - 1].last)}; bytes=${bytes}; why=cap`);
    }
  } else {
    const g = gaps(ns);
    out.push(g.count === 0 ? `contents: ${which} dropped=none (no part number missing)` : `contents: ${which} dropped parts=${g.text}; why=cap (the events' dropped lines give their spans)`);
  }
  return out;
}

/** Parts in runs of consecutive numbers. */
function runsOf(ps: readonly PartInfo[]): PartInfo[][] {
  const out: PartInfo[][] = [];
  for (const p of [...ps].sort((a, b) => a.n - b.n)) {
    const r = out[out.length - 1];
    if (r !== undefined && p.n === r[r.length - 1].n + 1) r.push(p);
    else out.push([p]);
  }
  return out;
}

function runsText(ns: number[]): string {
  const s = [...new Set(ns)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let k = 0; k < s.length; ) {
    let z = k;
    while (z + 1 < s.length && s[z + 1] === s[z] + 1) z++;
    out.push(z === k ? String(s[k]) : `${s[k]}–${s[z]}`);
    k = z + 1;
  }
  return out.join(', ');
}

/** A download read back (tests; the analysis scripts have their own reader): the contents block's lines (without
 * `# `), the events file's text and each capture's text by file name, exactly as the sections hold them. */
export function readDownload(text: string): { contents: string[]; events: string | null; eventsName: string | null; captures: Map<string, string> } {
  const contents: string[] = [];
  const captures = new Map<string, string>();
  let events: string | null = null;
  let eventsName: string | null = null;
  let at = text.startsWith(DOWNLOAD_HEAD) ? DOWNLOAD_HEAD.length : 0;
  while (at < text.length) {
    const end = text.indexOf('\n', at);
    const line = text.slice(at, end < 0 ? text.length : end);
    at = end < 0 ? text.length : end + 1;
    const m = SECTION_RE.exec(line);
    if (m === null) {
      if (line.startsWith('# contents: ')) contents.push(line.slice(2));
      continue;
    }
    if (m[1] !== 'begin') continue;
    const bytes = Number(/^bytes=(\d+)$/.exec(m[4] ?? '')?.[1] ?? NaN);
    // Bytes, not characters: cut by the UTF-8 length.
    const rest = new TextEncoder().encode(text.slice(at));
    const body = new TextDecoder().decode(rest.subarray(0, bytes));
    at += body.length;
    const close = text.indexOf('\n', at + (text.startsWith('\n# ----- end ', at) ? 1 : 0));
    at = close < 0 ? text.length : close + 1;
    if (m[2] === 'events') {
      events = body;
      eventsName = m[3];
    } else captures.set(m[3], body);
  }
  return { contents, events, eventsName, captures };
}
