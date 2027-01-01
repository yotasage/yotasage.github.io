// The capture builder's lines and what its capture gives on them (BL854, D143–D146). The capture runs in a worker
// (lib/logging/worker/lineTrial*.ts) and never here, as one line can hold a regex, also one made of
// steps, for seconds or for good. The lines are read once a second while the builder is shown, tried, and drawn together
// with their answers, one draw a second. A typed regex counts once it got through the lines of that moment ("trying" until
// then); steps and pairs are drawn with the answers they had until the new ones come, a few ms later.
import { useEffect, useRef, useState } from 'react';
import type { ListCapture } from '../../lib/logging/page/captureList';
import type { LineAnswer } from '../../lib/logging/worker/lineTrial';
import { LineTrial, type LineMarks } from '../../lib/logging/worker/lineTrialClient';
import { spawnLineWorker } from '../../lib/logging/worker/spawnTrial';
import type { CaptureDraft } from './useCaptureEdit';
import type { CaptureLine } from './host';

/** How often the lines are read again while the builder is shown. */
const POLL_MS = 1000;
/** A typed regex is tried this long after the last key. */
const TYPED_MS = 150;
const NONE: ReadonlyMap<string, LineAnswer> = new Map();

interface View {
  lines: CaptureLine[];
  /** What each line's text gives, and the opening of the builder it was made for. */
  by: ReadonlyMap<string, LineAnswer>;
  of: number;
}

/** What the trial said of the capture with this `key`. `untried`: no worker could be made, so it ran here (D141, D147). */
type Verdict = { key: string; kind: 'trying' | 'ok'; untried?: boolean } | { key: string; kind: 'stuck'; line: string; ms: number };

export interface LineTrialView {
  lines: readonly CaptureLine[];
  by: ReadonlyMap<string, LineAnswer>;
  /** The capture got through its lines (a typed regex), or has not run away on one (steps, pairs). */
  ready: boolean;
  /** The lines are being tried and the visitor waits for it. */
  trying: boolean;
  /** No answer has come yet since the capture was opened (some tens of ms at most, while the worker starts). */
  pending: boolean;
  untried: boolean;
  /** The line it ran away on. */
  stuck: { line: string; ms: number } | null;
  /** The marks for lines the tool shows itself, while `ready`. */
  marks: LineMarks | null;
}

/** What finds the capture's values: a change of it is tried anew, a change of names, units and modifiers alone is not. */
const keyOf = (c: ListCapture): string =>
  JSON.stringify(c.kind === 'steps' ? c.steps : c.kind === 'regex' ? [c.pattern, c.caseSensitive, c.lines] : c);

/** `draft`: the open capture, `valid` when it can run; `read`: the tool's newest lines, `live` false when it has none. */
export function useLineTrial(draft: CaptureDraft | null, valid: boolean, read: () => CaptureLine[], live: boolean, open: boolean): LineTrialView {
  const [lt, setLt] = useState<LineTrial<CaptureLine> | null>(null);
  const [view, setView] = useState<View>(() => ({ lines: read(), by: NONE, of: -1 }));
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [slow, setSlow] = useState(false);
  const cap = draft && valid ? draft.capture : null;
  const of = draft?.n ?? -1;
  const capKey = cap ? JSON.stringify(cap) : '';
  const key = cap ? keyOf(cap) : '';
  const typed = cap?.kind === 'regex';
  const sample = draft?.sample?.text;
  const now = useRef({ of, sample, key });
  now.current = { of, sample, key };

  useEffect(() => {
    const x = new LineTrial<CaptureLine>(typeof Worker === 'function' ? spawnLineWorker : null);
    x.onlines = (by, lines) => {
      setView({ lines: lines as CaptureLine[], by, of: now.current.of });
      setVerdict((v) => (v?.kind === 'ok' && v.key === x.key && !v.untried === !x.broken ? v : { key: x.key, kind: 'ok', untried: !!x.broken }));
    };
    x.onstuck = (line, ms) => setVerdict({ key: x.key, kind: 'stuck', line, ms });
    x.onslow = setSlow;
    setLt(x);
    return () => x.dispose();
  }, []);

  // the capture as it is now, and its lines at once
  useEffect(() => {
    if (!lt) return undefined;
    if (!cap) {
      lt.set(null, '');
      setVerdict(null);
      return undefined;
    }
    const go = () => {
      lt.set(cap, key, typed);
      if (lt.ready) lt.tryLines(read(), now.current.sample);
    };
    if (!typed || lt.key === key) {
      go();
      return undefined;
    }
    setVerdict({ key, kind: 'trying' });
    const timer = window.setTimeout(go, TYPED_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lt, capKey, key, typed, of, sample]);

  // the last lines, read again every second while shown
  useEffect(() => {
    const again = () => {
      // (`lt.key`: while a regex waits for the next key, the lines alone)
      if (open && lt?.ready && lt.key === now.current.key) lt.tryLines(read(), now.current.sample);
      else setView((v) => ({ ...v, lines: read() }));
    };
    again();
    if (!open) lt?.rest(); // hidden: no worker stays for it
    if (!open || !live) return undefined;
    const id = window.setInterval(again, POLL_MS);
    return () => window.clearInterval(id);
  }, [read, live, open, lt]);

  const mine = verdict?.key === key ? verdict : null;
  const stuck = cap && mine?.kind === 'stuck' ? mine : null;
  const ready = !!cap && !stuck && (!typed || mine?.kind === 'ok');
  return {
    lines: view.lines,
    by: ready && view.of === of ? view.by : NONE,
    ready,
    trying: !!cap && !stuck && (slow || (typed && mine?.kind === 'trying')),
    pending: ready && view.of !== of,
    untried: typed && mine?.kind === 'ok' && !!mine.untried,
    stuck,
    marks: ready ? lt : null,
  };
}
