// V3a (R24–R27; D502, D503, D508; D580–D588): the capture builder, one component over one capture of the list
// (`settings.captures`), placed in Inspector › Capture (and, from V3b, in the title-bar view Captures: `layout="wide"`
// sets the sections side by side, `frame={false}` leaves out the Inspector's head). It edits a draft, as the logger
// editor does: Apply (or "Add to the list" for a new capture) puts it in the list as one undo entry, Revert brings back
// the list's; undo and redo move a draft without edits along with the list (D580).
//
// From the top: the sample line with the value marked and "◂ n of m ▸" through the shown port's last lines the capture
// finds (a paste field with no port), the steps as cards (CaptureSteps.tsx), or a hand-written regex, or label=value
// pairs; the values with their units and modifiers, what they give on the sample and what uses them
// (CaptureValue.tsx); "As a regular expression" with Explain and Edit, and the examples (CaptureRegex.tsx). While it is
// shown, the terminal marks the value in every drawn line it matches (D582). Loaded on first use (lazy.tsx).
// V3b (R31, D590–D593): wide, in the Captures view, it lists several of the port's lines with what each gives
// (CaptureLines.tsx), always shows the examples (Use on a capture of the list starts a new one from the example), and
// with no capture open shows a line on what a capture is and the examples.
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import {
  checkSteps, compilePattern, emptyCapture, exampleCapture, lineRunner, markerOf, problemStep, regexWithColumns,
  runSteps, suggestedCapture, toRegex, type LineValues,
} from '../../lib/logging/page/captureBuild';
import { applyCapture } from '../../lib/serial/page/captureApply';
import { captureValues, newCaptureId, valuesOf, type ListCapture } from '../../lib/logging/page/captureList';
import { usedBy } from '../../lib/serial/page/modelParts';
import type { CaptureExample } from '../../lib/logging/page/captureExamples';
import { nameProblem } from '../../lib/logging/steps';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { UndoHistory } from '../../lib/serial/page/undo';
import type { Settings, SettingsHub } from '../../lib/serial/settings';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialCapture';
import ins from '../../styles/PlotterInspector.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import c from '../../styles/SerialCapture.module.css';
import { CaptureLines, marked, shownLines, type Line } from './CaptureLines';
import { lineText } from '../Logging/captureText';
import { Examples, RegexField, RegexSection } from './CaptureRegex';
import { StepCards } from './CaptureSteps';
import { ValueFields, type UsedLinks } from './CaptureValue';
import InspectorFrame from './InspectorFrame';
import { loadModel } from './modelLoad';
import type { TerminalView } from './terminalView';
import type { CaptureDraft, CaptureEdit } from './useCaptureEdit';

type SpawnModule = typeof import('../../lib/serial/worker/spawn');

/** The port's lines the sample steps through (the logger editor's preview has as many, D155). */
const LINES = 200;
/** How often the lines are read again while the builder is shown. */
const POLL_MS = 1000;
/** The Guide's part the steps' `?` opens: "A capture's steps" in the chapter Captures, tiles and logs (V6a, D631). */
const GUIDE_ID = 'serial-guide-captures-steps';

function linesOf(m: SourceMirror | null): Line[] {
  if (!m) return [];
  const out: Line[] = [];
  for (let n = Math.max(m.first, m.end - LINES); n < m.end; n++) {
    if (!m.has(n)) continue;
    const text = m.text(n);
    if (text !== '') out.push({ n, text });
  }
  return out;
}

/** A capture as the builder edits it: a regex's columns written out. */
const norm = (x: ListCapture): ListCapture => (x.kind === 'regex' ? regexWithColumns(x) : x);
const draftOf = (n: number, cap: ListCapture, isNew: boolean, sample: CaptureDraft['sample']): CaptureDraft => {
  const capture = norm(cap);
  return { n, capture, isNew, base: JSON.stringify(capture), sample };
};

function Sec({ title, children, testId, closed = false }: { title: string; children: ReactNode; testId?: string; closed?: boolean }) {
  const [shut, setShut] = useState(closed);
  return (
    <section className={ins.section} data-testid={testId}>
      <button type="button" className={ins.sectionHead} aria-expanded={!shut} onClick={() => setShut(!shut)}>
        <span className={ins.chev} aria-hidden="true">›</span>
        {title}
      </button>
      {!shut && <div className={ins.sectionBody}>{children}</div>}
    </section>
  );
}

/** The sample with each value's span marked. */
function SampleLine({ text, values }: { text: string; values: LineValues | null }) {
  return <p className={`${c.sample} ${c.mono}`} data-testid="serial-cb-sample">{marked(text, values)}</p>;
}

type Trial = { key: string; kind: 'ok' | 'trying' | 'error' | 'runaway'; text?: string };

export interface CaptureBuilderProps {
  t: TFunc;
  ed: CaptureEdit;
  hub: SettingsHub;
  settings: Settings;
  history: UndoHistory;
  /** The shown port's lines, or null (no port shown: a paste field). */
  mirror: SourceMirror | null;
  viewRef: MutableRefObject<TerminalView | null>;
  /** The Inspector is open (not hidden). */
  open: boolean;
  /** 'side' (Inspector › Capture, default) or 'wide' (the Captures view, V3b). */
  layout?: 'side' | 'wide';
  /** Drawn in the Inspector's frame with its head and × (default), or bare inside a view of its own. */
  frame?: boolean;
  onTile?: (id: string) => void;
  onLogger?: (id: string) => void;
  /** Shows the Guide; the builder then brings its section into sight. */
  onGuide?: () => void;
}

export default function CaptureBuilder({ t, ed, hub, settings, history, mirror, viewRef, open, layout = 'side', frame = true, onTile, onLogger, onGuide }: CaptureBuilderProps) {
  const list = settings.captures.list;
  const d = ed.draft;
  const { setDraft } = ed;
  const [lines, setLines] = useState<Line[]>(() => linesOf(mirror));
  const [chosen, setChosen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const wide = layout === 'wide';
  /** An example's Use that starts a new capture (D591): made into the draft when the opening it asked for arrives. */
  const pending = useRef<CaptureExample | null>(null);
  const fromExample = (n: number, ex: CaptureExample): CaptureDraft => {
    const x = norm(exampleCapture(list, ex, emptyCapture(list).id));
    const r = lineRunner(x);
    const has = !!mirror && !!r && linesOf(mirror).some((l) => r.run(l.text).ok);
    return draftOf(n, x, true, has ? null : { text: ex.sample });
  };
  const startFrom = (ex: CaptureExample) => {
    pending.current = ex;
    ed.openCapture(null);
  };

  // an opening (D584) becomes the draft: a capture of the list, a new empty one, or one suggested from a value (D581)
  const ask = ed.ask;
  useEffect(() => {
    if (!ask || (d && d.n === ask.n)) return;
    setChosen(null);
    setErr(null);
    if (ask.pick) {
      const p = ask.pick;
      const s = suggestedCapture(list, p.text, p.start, p.end);
      const sample = { text: p.text, line: p.line, source: p.source };
      setDraft(() => draftOf(ask.n, s ? s.capture : emptyCapture(list), s ? s.isNew : true, sample));
      return;
    }
    const ex = pending.current;
    pending.current = null;
    if (!ask.id && ex) {
      setDraft(() => fromExample(ask.n, ex));
      return;
    }
    const found = ask.id ? list.find((x) => x.id === ask.id) : undefined;
    if (ask.id && !found) {
      ed.close();
      return;
    }
    setDraft(() => draftOf(ask.n, found ?? emptyCapture(list), !found, null));
  }, [ask, d, list, setDraft, ed]);

  // the list changed (Apply, undo, redo, another place): a draft without edits follows it (D580)
  useEffect(() => {
    setDraft((x) => {
      if (!x) return x;
      const now = JSON.stringify(x.capture);
      if (now !== x.base) return x;
      const inList = list.find((y) => y.id === x.capture.id);
      if (inList) {
        const cap = norm(inList);
        const b = JSON.stringify(cap);
        if (x.isNew && b !== now) {
          // another place took this id for another capture: the new one takes a free id
          const capture = { ...x.capture, id: newCaptureId(list) };
          return { ...x, capture, base: JSON.stringify(capture) };
        }
        return b === x.base && !x.isNew ? x : { ...x, capture: cap, base: b, isNew: false, prior: undefined };
      }
      if (x.isNew) return x;
      return x.prior ?? { ...x, isNew: true };
    });
  }, [list, setDraft]);

  // the shown port's last lines, read again every second while shown
  useEffect(() => {
    setLines(linesOf(mirror));
    if (!open || !mirror) return undefined;
    const id = window.setInterval(() => setLines(linesOf(mirror)), POLL_MS);
    return () => window.clearInterval(id);
  }, [mirror, open]);

  const cap = d?.capture ?? null;
  const capKey = cap ? JSON.stringify(cap) : '';
  const pattern = cap?.kind === 'regex' ? cap.pattern : '';
  const flags = cap?.kind === 'regex' && cap.caseSensitive === false ? 'i' : '';
  // a hand-written regex is tried in the trial worker first (D45, D156), so a runaway one never runs here
  const patErr = useMemo(() => {
    if (cap?.kind !== 'regex') return null;
    if (pattern === '') return t('serialCapture.b.regexEmpty');
    try {
      new RegExp(pattern, flags);
      return null;
    } catch (e) {
      return t('serialCapture.b.regexBad', { message: e instanceof Error ? e.message : String(e) });
    }
  }, [cap?.kind, pattern, flags, t]);
  useEffect(() => {
    if (cap?.kind !== 'regex' || patErr) {
      setTrial(null);
      return undefined;
    }
    const key = `${flags}/${pattern}`;
    let live = true;
    setTrial({ key, kind: 'trying' });
    const texts = linesOf(mirror).map((l) => l.text);
    if (d?.sample) texts.push(d.sample.text);
    const timer = window.setTimeout(async () => {
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      const sp = (await import('../../lib/serial/worker/spawn')) as SpawnModule;
      const r = await sp.trialRegex(pattern, flags, texts, { mode: 'first' });
      if (!live || r.kind === 'superseded') return;
      if (r.kind === 'timeout') setTrial({ key, kind: 'runaway', text: t('serialCapture.b.runaway', { ms: Math.round(r.ms) }) });
      else if (r.kind === 'error') setTrial({ key, kind: 'error', text: t('serialCapture.b.regexBad', { message: r.message }) });
      else setTrial({ key, kind: 'ok' });
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap?.kind, pattern, flags, patErr]);
  const ready = !!cap && (cap.kind !== 'regex' || (trial?.kind === 'ok' && trial.key === `${flags}/${pattern}`));

  const runner = useMemo(() => (cap && ready ? lineRunner(cap) : null), [capKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const matched = useMemo(() => (runner ? lines.filter((l) => runner.run(l.text).ok) : []), [runner, lines]);

  // the terminal marks the value in every drawn line it matches while the builder is shown (D582)
  useEffect(() => {
    const v = viewRef.current;
    if (!open || !v || !cap || !ready) return undefined;
    v.setMarker(markerOf(cap));
    return () => v.setMarker(null);
  }, [open, capKey, ready, viewRef]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d || !cap) {
    if (frame) return null;
    // the Captures view with no capture open (D591): what a capture is, and the examples
    return (
      <div className={c.builder} data-wide="" data-testid="serial-cb-intro">
        <p className={`${ins.hint} ${c.intro}`}>{t('serialCapture.v.intro')}</p>
        <p className={`${ins.hint} ${c.intro}`} role="note" data-testid="serial-cb-noport">{t('serialCapture.b.noPort')}</p>
        <Sec title={t('serialCapture.b.secExamples')} testId="serial-cb-examples-sec">
          <Examples t={t} onUse={startFrom} />
        </Sec>
      </div>
    );
  }

  // --- the sample ---
  const byLine = chosen !== null ? lines.find((l) => l.n === chosen) : undefined;
  const newest = matched.length > 0 ? matched[matched.length - 1] : lines.length > 0 ? lines[lines.length - 1] : undefined;
  const sample: { text: string; line?: number } | null = byLine ? { text: byLine.text, line: byLine.n }
    : d.sample && (d.sample.line === undefined || !mirror || lines.some((l) => l.n === d.sample?.line)) ? d.sample
    : newest && mirror ? { text: newest.text, line: newest.n } : d.sample;
  const values = runner && sample ? runner.run(sample.text) : null;
  const stepRun = cap.kind === 'steps' && sample ? runSteps(cap, sample.text) : null;
  const cur = sample?.line !== undefined ? matched.findIndex((l) => l.n === sample.line) : -1;
  const m = matched.length;
  const prev = cur < 0 ? m - 1 : cur - 1;
  const next = cur < 0 ? m - 1 : cur + 1;

  // --- the checks ---
  const names = captureValues(cap).map((v) => v.name);
  const others = new Set(valuesOf(list.filter((x) => x.id !== cap.id)).map((v) => v.name));
  const nameErr = (i: number): string | null => {
    const n = names[i];
    if (n === undefined) return null;
    if (n === '') return t('serialCapture.b.err.noName');
    const p = nameProblem(n);
    if (p) return t(p.key, p.params);
    if (others.has(n) || names.indexOf(n) !== i) return t('serialCapture.b.err.taken', { name: n });
    return null;
  };
  const stepProblem = cap.kind === 'steps' ? checkSteps(cap, compilePattern).problem ?? null : null;
  const stepAt = stepProblem ? problemStep(stepProblem) : -1;
  const isNameKey = (k: string) => k.endsWith('.name') || k.endsWith('.reserved');
  const general = stepProblem && stepAt < 0 && !isNameKey(stepProblem.key) ? t(stepProblem.key, stepProblem.params) : null;
  const regexProblem = cap.kind === 'regex' ? patErr ?? (trial && trial.kind !== 'ok' && trial.kind !== 'trying' ? trial.text ?? null : null) : null;
  const bad = names.some((_, i) => nameErr(i) !== null) || !!stepProblem || !!regexProblem || (cap.kind === 'regex' && !ready) || names.length === 0;
  const changed = d.isNew || capKey !== d.base;

  const set = (x: ListCapture) => {
    setErr(null);
    setDraft((y) => (y ? { ...y, capture: x } : y));
  };
  const valueName = names.join(', ');

  const apply = async (what: ListCapture, label?: string): Promise<boolean> => {
    const md = await loadModel();
    const now = hub.get();
    let c0 = what;
    if (d.isNew && now.captures.list.some((x) => x.id === c0.id)) c0 = { ...c0, id: newCaptureId(now.captures.list) };
    const r = applyCapture({ captures: now.captures.list, loggers: now.loggers.list, tiles: now.tiles.list }, c0);
    if (r.problem) {
      setErr(t(r.problem.key, r.problem.params));
      return false;
    }
    const name = captureValues(c0).map((v) => v.name).join(', ');
    md.commitParts(hub, history, { captures: { list: r.value.captures }, loggers: { list: r.value.loggers }, tiles: { ...now.tiles, list: r.value.tiles } },
      label ?? t('added' in r && r.added ? 'serialCapture.b.undo.add' : 'serialCapture.b.undo.change', { name }));
    const placed = norm(r.value.captures.find((x) => x.id === c0.id) ?? c0);
    setDraft((y) => (y ? { ...y, capture: placed, base: JSON.stringify(placed), isNew: false, prior: undefined } : y));
    setErr(null);
    return true;
  };
  const edit = async () => {
    if (cap.kind !== 'steps') return;
    const prior = d.isNew ? d : undefined;
    if (await apply(toRegex(cap), t('serialCapture.b.undo.edit', { name: cap.name }))) setDraft((y) => (y ? { ...y, prior } : y));
  };
  const use = (ex: CaptureExample) => {
    if (wide && !d.isNew) {
      startFrom(ex);
      return;
    }
    const x = norm(exampleCapture(list, ex, cap.id));
    const r = lineRunner(x);
    const has = !!mirror && !!r && lines.some((l) => r.run(l.text).ok);
    setChosen(null);
    setErr(null);
    setDraft((y) => (y ? { ...y, capture: x, sample: has ? null : { text: ex.sample } } : y));
  };
  const used = (name: string): UsedLinks => {
    const u = usedBy({ loggers: settings.loggers.list, tiles: settings.tiles.list }, name);
    return {
      tiles: u.tiles.map((id) => ({ id, label: settings.tiles.list.find((x) => x.id === id && x.kind === 'value')?.label ?? id })),
      loggers: u.loggers.map((id) => ({ id, label: settings.loggers.list.find((x) => x.id === id)?.spec.name ?? id })),
    };
  };
  const guide = onGuide ? () => {
    onGuide();
    let k = 0;
    const go = () => {
      const h = document.getElementById(GUIDE_ID);
      if (!h) {
        if (k++ < 60) requestAnimationFrame(go);
        return;
      }
      const v = h.closest<HTMLElement>('[role=tabpanel]');
      if (v) v.scrollTop += h.getBoundingClientRect().top - v.getBoundingClientRect().top - 12;
      h.focus({ preventScroll: true });
    };
    requestAnimationFrame(go);
  } : undefined;
  const showExamples = wide || d.isNew || (cap.kind === 'steps' && cap.steps.length === 0);
  // wide (BL626): several of the port's lines, each with what it gives; the sample line itself only when not among them
  const rows = wide && mirror ? shownLines(lines, matched) : [];
  const listed = sample?.line !== undefined && rows.some((l) => l.n === sample.line);

  const left = (
    <div className={c.cols}>
      <Sec title={t('serialCapture.b.sample')} testId="serial-cb-sample-sec">
        {mirror ? (
          <div className={c.stepper} data-testid="serial-cb-stepper">
            <button type="button" className={c.stepBtn} disabled={m === 0 || prev < 0} onClick={() => setChosen(matched[prev].n)} aria-label={t('serialCapture.b.prev')} title={t('serialCapture.b.prev')} data-testid="serial-cb-prev">◂</button>
            <span data-testid="serial-cb-pos">{cur >= 0 ? t('serialCapture.b.sampleOf', { n: cur + 1, m }) : t('serialCapture.b.sampleNone', { m })}</span>
            <button type="button" className={c.stepBtn} disabled={m === 0 || next >= m || next === cur} onClick={() => setChosen(matched[next].n)} aria-label={t('serialCapture.b.next')} title={t('serialCapture.b.next')} data-testid="serial-cb-next">▸</button>
            <span className={c.small}>{lines.length === 0 ? t('serialCapture.b.noLines') : t('serialCapture.b.matches', { n: m, m: lines.length })}</span>
          </div>
        ) : (
          <>
            <p className={ins.hint}>{t('serialCapture.b.pasteHint')}</p>
            <input type="text" value={d.sample?.text ?? ''} spellCheck={false} className={c.mono} aria-label={t('serialCapture.b.paste')} placeholder={t('serialCapture.b.paste')}
              onChange={(e) => setDraft((y) => (y ? { ...y, sample: { text: e.target.value } } : y))} data-testid="serial-cb-paste" />
          </>
        )}
        {rows.length > 0 && <CaptureLines t={t} rows={rows} runner={runner} selected={sample?.line} onPick={setChosen} />}
        {sample && sample.text !== '' && !listed && <SampleLine text={sample.text} values={values} />}
        {sample && d.sample && !mirror && <span className={c.small}>{t('serialCapture.b.ownSample')}</span>}
      </Sec>
      {cap.kind === 'steps' && (
        <Sec title={t('serialCapture.b.secSteps')} testId="serial-cb-steps-sec">
          <StepCards t={t} steps={cap.steps} setSteps={(steps) => set({ ...cap, steps })} run={stepRun} sample={sample?.text ?? null}
            problem={stepProblem && stepAt >= 0 ? { at: stepAt, text: t(stepProblem.key, stepProblem.params) } : null} onGuide={guide} />
          {general && <p className={c.err} role="alert" data-testid="serial-cb-steps-err">{general}</p>}
        </Sec>
      )}
      {/* BL666 (D731): the include and exclude steps an old watch had, each with its way out */}
      {cap.kind !== 'steps' && cap.lines && (
        <Sec title={t('serialCapture.b.secLines')} testId="serial-cb-lines-sec">
          <p className={ins.hint}>{t('serialCapture.b.linesNote')}</p>
          {cap.lines.map((s, i) => {
            const text = lineText(s, t);
            const left = cap.lines?.filter((_, k) => k !== i) ?? [];
            return (
              <div key={`${i}${text}`} className={lg.step} data-testid="serial-cb-line">
                <span className={c.lineRule}>{text}</span>
                <button type="button" className={lg.x} aria-label={t('serialCapture.b.lineRemove', { text })} title={t('serialCapture.b.lineRemove', { text })}
                  onClick={() => set({ ...cap, lines: left.length > 0 ? left : undefined })} data-testid="serial-cb-line-remove">×</button>
              </div>
            );
          })}
        </Sec>
      )}
      {cap.kind === 'regex' && (
        <Sec title={t('serialCapture.b.secRegexOwn')} testId="serial-cb-pattern-sec">
          <RegexField t={t} pattern={cap.pattern} problem={regexProblem} set={(p) => set(regexWithColumns({ ...cap, pattern: p }))} />
          {trial?.kind === 'trying' && <p className={ins.hint} role="status">{t('serialCapture.b.trying')}</p>}
        </Sec>
      )}
      {cap.kind === 'pairs' && (
        <Sec title={t('serialCapture.b.secPairs')} testId="serial-cb-pairs-sec">
          <p className={ins.hint}>{t('serialCapture.b.pairsNote')}</p>
        </Sec>
      )}
    </div>
  );
  const right = (
    <div className={c.cols}>
      <Sec title={t(names.length > 1 ? 'serialCapture.b.secValues' : 'serialCapture.b.secValue')} testId="serial-cb-value-sec">
        <ValueFields t={t} cap={cap} set={set} values={values} used={used} nameErr={nameErr} onTile={onTile} onLogger={onLogger} />
        {/* W5 (R40, D696): a capture is one of the tool's list, tied to no port, file or tile (D500) */}
        <p className={ins.hint} role="note" data-testid="serial-cb-noport">{t('serialCapture.b.noPort')}</p>
      </Sec>
      {cap.kind === 'steps' && <RegexSection t={t} source={stepProblem ? '' : compilePattern(cap)} onEdit={() => void edit()} />}
      {showExamples && (
        <Sec title={t('serialCapture.b.secExamples')} testId="serial-cb-examples-sec">
          <Examples t={t} onUse={use} />
        </Sec>
      )}
    </div>
  );
  const body = (
    <div className={c.builder} data-wide={wide ? '' : undefined} data-capture={cap.id} data-capture-kind={cap.kind} data-new={d.isNew ? '' : undefined} data-testid="serial-cb">
      <div className={lg.actions}>
        {d.isNew ? (
          <>
            <button type="button" className={lg.act} data-primary="" disabled={bad} onClick={() => void apply(cap)} data-testid="serial-cb-apply">{t('serialCapture.b.add')}</button>
            <button type="button" className={lg.act} onClick={ed.close} data-testid="serial-cb-cancel">{t('serialCapture.b.cancel')}</button>
          </>
        ) : (
          <>
            <button type="button" className={lg.act} data-primary="" disabled={!changed || bad} onClick={() => void apply(cap)} data-testid="serial-cb-apply">{t('serialCapture.b.apply')}</button>
            <button type="button" className={lg.act} disabled={!changed} onClick={() => set(JSON.parse(d.base) as ListCapture)} data-testid="serial-cb-revert">{t('serialCapture.b.revert')}</button>
          </>
        )}
      </div>
      {err && <p className={c.err} role="alert" style={{ padding: '0 var(--pl-space-3)' }} data-testid="serial-cb-err">{err}</p>}
      <div className={c.split}>
        {left}
        {right}
      </div>
    </div>
  );
  if (!frame) return body;
  return (
    <InspectorFrame open={open} onClose={ed.close} title={d.isNew ? t('serialCapture.b.new') : valueName || t('serialCapture.b.new')} kind={t('serialCapture.b.kind')} closeLabel={t('serialCapture.b.close')} testId="serial-capture-builder">
      {body}
    </InspectorFrame>
  );
}
