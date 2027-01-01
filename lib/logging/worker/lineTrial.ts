// The capture builder's lines, tried in a worker (BL854, D143): what both sides share. A capture of the visitor's (a
// regex, or steps, which compile to one) can take seconds or for ever on one line, and one exec cannot be cut, so the
// page never runs it: this runs in a throwaway worker (lineTrial.worker.ts) that the page ends when a line takes too long
// (lineTrialClient.ts), and the page gets what came out: the values, where they are and what each step leaves. The code
// is the builder's own (captureBuild.ts), so the results are those the page had. Framework-free; Node runs it in tests.

import { lineRunner, markerOf, runSteps, type LineValues, type StepRun } from '../page/captureBuild';
import type { ListCapture } from '../page/captureList';

/** What a capture gives on a line: its values with their places, and for steps what each leaves. */
export interface LineAnswer extends LineValues {
  steps: StepRun | null;
}

/** The value spans of a line a tool marks, [start, end, start, end…], or null when it gives none. */
export type Marks = readonly number[] | null;

export interface LineRequest {
  id: number;
  /** The capture, when it is another than the last request's (a new worker has none). */
  capture?: ListCapture;
  /** Lines to mark, then lines to read values from. */
  marks: readonly string[];
  lines: readonly string[];
  /** Say each line's number before it is run, so the page knows which one never ended. */
  named: boolean;
}

/** Worker → page: a number: line n of the request (marks first) starts. */
export type LineReply = number | { type: 'ready' } | { type: 'done'; id: number; marks: Marks[]; lines: LineAnswer[] };

const NOTHING: LineValues = { ok: false, values: [], spans: [] };

/** Runs one capture over lines; a line on which something throws gives nothing. */
export class LineRunning {
  private readonly find: ReturnType<typeof markerOf>;
  private readonly runner: ReturnType<typeof lineRunner>;

  constructor(private readonly capture: ListCapture) {
    this.find = markerOf(capture);
    this.runner = lineRunner(capture);
  }

  marks(text: string): Marks {
    try {
      return this.find ? this.find(text) : null;
    } catch {
      return null;
    }
  }

  values(text: string): LineAnswer {
    try {
      return { ...(this.runner ? this.runner.run(text) : NOTHING), steps: this.capture.kind === 'steps' ? runSteps(this.capture, text) : null };
    } catch {
      return { ...NOTHING, steps: null };
    }
  }
}

/** The worker's side: one request after another, keeping the capture between them. */
export function lineServer(post: (m: LineReply) => void): (r: LineRequest) => void {
  let run: LineRunning | null = null;
  return (r) => {
    if (r.capture) run = new LineRunning(r.capture);
    const marks: Marks[] = [];
    const lines: LineAnswer[] = [];
    let n = 0;
    for (const x of r.marks) {
      if (r.named) post(n++);
      marks.push(run ? run.marks(x) : null);
    }
    for (const x of r.lines) {
      if (r.named) post(n++);
      lines.push(run ? run.values(x) : { ...NOTHING, steps: null });
    }
    post({ type: 'done', id: r.id, marks, lines });
  };
}
