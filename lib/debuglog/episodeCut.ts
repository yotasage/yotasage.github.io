// G8b (BL586, docs/debug-log/retention.md "The owner's answers on the open points"): a long episode (episode.ts) that
// was open when the log ended without a stop (a crash, the tab or the PC closed) has no `episode-end` line. The log's
// hourly `summary-hour` line carries the open episode (`episode`, `episode_since`, `episode_faults` counted to the
// last `episode-minute` lines written, `episode_captures`, `episode_samples`); the next load reads the events from
// the last such line to the end (lib/bench/worker/debugindex.ts `readFound`), follows the episode's lines after it
// (minute lines add their hits, an `episode-begin` opens one, its `episode-end` or the log's `stop` closes it, each
// `capture-begin` but Mark now's is one of its captures) and, when one is still open, closes it with an
// `episode-end` line marked `cut=yes; still_going=unknown`, at the last line's time (the last time the log saw
// anything). Framework-free; nothing here runs on import.

import { detailsText, type DetailValue } from './format';
import { parseDetails } from './trace2';

/** The checkpoint line's fields as written (source `debuglog`, kind `summary-hour`). */
export const CHECKPOINT_MARK = '\tdebuglog\tsummary-hour\t';

export interface CutEpisode {
  episode: number;
  /** Its first hit, as the lines give it (local ISO text). */
  since: string;
  /** `trigger source` → hits, in the order they came. */
  faults: Map<string, number>;
  captures: number;
  samples: number;
}

export interface EpisodeScan {
  /** The episode still open at the text's end, or null. */
  open: CutEpisode | null;
  /** The last line's time (null: no line). */
  last: string | null;
  /** A `summary-hour` line was in the text (its start is one when the reader found it). */
  checkpoint: boolean;
  /** The log's `stop` line was in it. */
  stopped: boolean;
}

const TIME_RE = /^\d{4}-\d\d-\d\dT/;
const FAULT_RE = /^(\S+) (.*) x(\d+)$/;

function readFaults(text: string | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (text === undefined || text === '') return out;
  for (const piece of text.split(', ')) {
    const m = FAULT_RE.exec(piece);
    if (m !== null) out.set(`${m[1]} ${m[2]}`, Number(m[3]));
  }
  return out;
}

const int = (v: string | undefined): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** The episode open at the end of `text` (events lines from a `summary-hour` line, or from the file's start). */
export function scanEpisodes(text: string): EpisodeScan {
  let open: CutEpisode | null = null;
  let last: string | null = null;
  let checkpoint = false;
  let stopped = false;
  let at = 0;
  const n = text.length;
  while (at < n) {
    let nl = text.indexOf('\n', at);
    if (nl < 0) nl = n;
    const line = text.slice(at, nl);
    at = nl + 1;
    if (line === '' || line.charCodeAt(0) === 35 /* # */) continue;
    const f = line.split('\t');
    if (f.length < 3 || !TIME_RE.test(f[0])) continue;
    last = f[0];
    const source = f[1];
    const kind = f[2];
    if (source === 'debuglog') {
      if (kind === 'summary-hour') {
        checkpoint = true;
        const d = parseDetails(f[3] ?? '');
        open = d.episode === undefined ? null : {
          episode: int(d.episode), since: d.episode_since ?? '', faults: readFaults(d.episode_faults), captures: int(d.episode_captures), samples: int(d.episode_samples),
        };
      } else if (kind === 'stop') {
        stopped = true;
        open = null;
      }
      continue;
    }
    if (source !== 'capture' || (!kind.startsWith('episode-') && kind !== 'capture-begin')) continue;
    const d = parseDetails(f[3] ?? '');
    if (kind === 'episode-begin') {
      open = { episode: int(d.episode), since: d.since ?? '', faults: readFaults(d.faults), captures: int(d.captures), samples: 0 };
    } else if (open === null) {
      continue;
    } else if (kind === 'episode-end') {
      if (int(d.episode) === open.episode) open = null;
    } else if (kind === 'episode-minute') {
      if (int(d.episode) !== open.episode) continue;
      const key = `${d.trigger ?? ''} ${d.source ?? ''}`;
      open.faults.set(key, (open.faults.get(key) ?? 0) + int(d.n));
    } else if (kind === 'episode-change') {
      const key = `${d.trigger ?? ''} ${d.source ?? ''}`;
      if (!open.faults.has(key)) open.faults.set(key, 0);
    } else if (kind === 'capture-begin' && d.reason !== 'mark') {
      // While a long episode is open every hit is folded: each capture begun is one of its own (a change, a sample,
      // a part's recovery), but Mark now.
      open.captures++;
      if (d.reason === 'episode-sample') open.samples++;
    }
  }
  return { open, last, checkpoint, stopped };
}

/** The lines that close a cut episode: a comment saying why, and its `episode-end` at `last` (the last line's time).
 * `found` is when the load wrote them (Unix ms). */
export function cutText(ep: CutEpisode, last: string, found: number): string {
  let triggers = 0;
  const faults: string[] = [];
  for (const [k, v] of ep.faults) {
    triggers += v;
    faults.push(`${k} x${v}`);
  }
  const length = (Date.parse(last) - Date.parse(ep.since)) / 1000;
  const d: Record<string, DetailValue> = {
    episode: ep.episode, since: ep.since, last, length_s: Number.isFinite(length) ? Math.round(length * 10) / 10 : null, triggers, faults: faults.join(', '),
    captures: ep.captures, samples: ep.samples, cut: true, still_going: 'unknown',
  };
  return `# episode cut: the log ended without a stop while episode ${ep.episode} was going; this end was written when the session was found on load (${new Date(found).toISOString()}), at the last time the log saw anything\n`
    + `${last}\tcapture\tepisode-end\t${detailsText(d)}\n`;
}
