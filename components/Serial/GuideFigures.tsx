import { useMemo, type ReactNode } from 'react';
import { stepText, type Step } from '../../lib/serial/logger/steps';
import { pieceText } from '../../lib/serial/page/explain';
import { figureLatest, figureRegex, figureSteps, figureUses, F3_TEMPLATE, LAB_CAPTURE, type FileLines } from '../../lib/serial/page/guideFigures';
import type { TFunc } from '../../lib/ui/i18n';
// the steps' and Explain's words are the builder's own (D630)
import '../../lib/ui/i18nRegister/serialCapture';
import g from '../../styles/SerialGuide.module.css';

/**
 * V6a (R28; D630–D633): the figures of the Guide's chapter "Captures, tiles and logs". F1 (the flow) and the device
 * lines of F4 are fixed words; F2, F3, F4's file and F5 are worked out by the engine on the figure's own lines when the
 * Guide draws them (lib/serial/page/guideFigures.ts), so they show what the tool does. Each figure is `role="img"`
 * with its content in words as the label, drawn with the studio's tokens only (Light, Dark, High Contrast), and wraps
 * to fit 390 px.
 */

type Words = (k: string, vars?: Record<string, string | number>) => string;

const isLineStep = (s: Step): boolean => s.kind === 'contains' || s.kind === 'startsWith' || s.kind === 'notContains';

/** A line with [start, end) marked. */
function Marked({ text, start, end }: { text: string; start: number; end: number }) {
  if (start < 0 || end <= start) return <>{text}</>;
  return (
    <>
      {text.slice(0, start)}
      <mark className={g.mk}>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

function Fig({ id, alt, caption, children, className }: { id: string; alt: string; caption: string; children: ReactNode; className: string }) {
  return (
    <figure className={g.fig}>
      <div className={className} role="img" aria-label={alt} data-testid={`serial-guide-fig-${id}`}>{children}</div>
      <figcaption className={g.caption}>{caption}</figcaption>
    </figure>
  );
}

/** F1: a port, a line, a capture, the value, and the tile and logger that use it (fixed words). */
export function FlowFigure({ w }: { w: Words }) {
  const stage = (kind: string, body: ReactNode, cls = '') => (
    <span className={`${g.stage} ${cls}`}>
      <span className={g.boxKind}>{w(`fig.${kind}`)}</span>
      {body}
    </span>
  );
  return (
    <Fig id="flow" alt={w('fig.flowAlt')} caption={w('fig.flowCaption')} className={g.flow}>
      {stage('port', <span className={g.boxName}>{w('fig.portName')}</span>)}
      {stage('line', <span className={g.mono}>… T1 <mark className={g.mk}>31.25</mark> C</span>)}
      {stage('capture', <><span className={g.boxName}>temp</span><span className={g.small}>{w('fig.captureText')}</span></>)}
      {stage('value', <><span className={g.boxName}>temp</span><span className={g.mono}>31.25 °C</span></>)}
      <span className={g.fork}>
        {stage('tile', <span className={g.tileVal}>31.25 <small>°C</small></span>, g.stageTile)}
        {stage('logger', <><span className={g.boxName}>temperature</span><span className={g.mono}>…,31.25</span><span className={g.small}>{w('fig.fileRow')}</span></>)}
      </span>
    </Fig>
  );
}

/** F2: the lab board's line with the value marked and its steps, each with what it leaves (run by the engine). */
export function StepsFigure({ t, w }: { t: TFunc; w: Words }) {
  const f = useMemo(() => figureSteps(), []);
  const rows = f.rows.map((r) => {
    const what = stepText(r.step, t);
    const left = !r.ok ? w('fig.nothing') : isLineStep(r.step) ? w('fig.keepsLine', { text: 'text' in r.step ? r.step.text : '' }) : f.line.slice(r.start, r.end);
    return { what, left, code: r.ok && !isLineStep(r.step), ok: r.ok };
  });
  const value = w('fig.valueIs', { name: LAB_CAPTURE.name, value: f.value ?? '—', unit: LAB_CAPTURE.unit ?? '' });
  const alt = `${w('fig.stepsAlt', { line: f.line })} ${rows.map((r, i) => `${i + 1}. ${r.what}: ${r.left}.`).join(' ')} ${value}.`;
  return (
    <Fig id="steps" alt={alt} caption={w('fig.stepsCaption')} className={g.steps}>
      <span className={g.sampleRow}>
        <span className={g.boxKind}>{w('fig.sample')}</span>
        <code className={g.lineCode} data-testid="serial-guide-f2-line"><Marked text={f.line} start={f.start} end={f.end} /></code>
      </span>
      <ol className={g.stepList}>
        {rows.map((r, i) => (
          <li key={i} className={g.stepRow} data-testid="serial-guide-f2-step" data-ok={r.ok ? '' : undefined}>
            <span className={g.stepN} aria-hidden="true">{i + 1}</span>
            <span className={g.stepWhat}>{r.what}</span>
            <span className={g.stepLeft}>
              <span className={g.arrowTxt} aria-hidden="true">→</span>
              {r.code ? <code className={g.kept} data-testid="serial-guide-f2-left">{r.left}</code> : <span className={g.small} data-testid="serial-guide-f2-left">{r.left}</span>}
            </span>
          </li>
        ))}
      </ol>
      <span className={g.valueRow} data-testid="serial-guide-f2-value">{value}</span>
    </Fig>
  );
}

function FileBox({ f, kind, extra, w }: { f: FileLines; kind: string; extra?: ReactNode; w: Words }) {
  return (
    <span className={g.fileBox}>
      <span className={g.boxKind}>{w(`fig.${kind}`)}</span>
      <span className={g.boxName}>{f.name}</span>
      {extra}
      <span className={g.fileLines} data-testid="serial-guide-file" data-format={f.format}>
        {f.lines.map((l, i) => <span key={i}>{l}</span>)}
      </span>
    </span>
  );
}

/** F3: one value used by a tile and two loggers, CSV and a text template, with the files' lines (run by the engine). */
export function UsesFigure({ w }: { w: Words }) {
  const f = useMemo(() => figureUses(), []);
  const alt = w('fig.usesAlt', { tile: `${f.tile.value} ${f.tile.unit}`, csv: f.csv.lines.join(' / '), template: F3_TEMPLATE, text: f.text.lines.join(' / ') });
  return (
    <Fig id="uses" alt={alt} caption={w('fig.usesCaption')} className={g.uses}>
      <span className={g.usesTop}>
        <span className={g.valueChip}>{w('fig.value')} <b>temp</b></span>
        <span className={`${g.stage} ${g.stageTile}`}>
          <span className={g.boxKind}>{w('fig.tile')}</span>
          <span className={g.boxName}>{f.tile.label}</span>
          <span className={g.tileVal} data-testid="serial-guide-f3-tile">{f.tile.value} <small>{f.tile.unit}</small></span>
        </span>
      </span>
      <span className={g.usesRow}>
        <FileBox f={f.csv} kind="loggerCsv" w={w} />
        <FileBox f={f.text} kind="loggerText" w={w} extra={<code className={g.code}>{F3_TEMPLATE}</code>} />
      </span>
    </Fig>
  );
}

/** F4: two values on lines of their own, and a row at most every N s with the latest of each (the file run by the engine). */
export function LatestFigure({ w }: { w: Words }) {
  const f = useMemo(() => figureLatest(), []);
  const alt = w('fig.latestAlt', { lines: f.lines.map((l) => `${l.time} ${l.text}`).join(', '), n: f.every, file: f.file.lines.join(' / ') });
  return (
    <Fig id="latest" alt={alt} caption={w('fig.latestCaption', { n: f.every })} className={g.usesRow}>
      <span className={g.fileBox}>
        <span className={g.boxKind}>{w('fig.device')}</span>
        <span className={g.fileLines}>
          {f.lines.map((l, i) => <span key={i}><span className={g.dim}>{l.time}</span>  {l.text}</span>)}
        </span>
      </span>
      <FileBox f={f.file} kind="loggerEvery" w={(k) => w(k, { n: f.every })} />
    </Fig>
  );
}

/** F5: the lab board's steps as the regex the page runs, read piece by piece by Explain (the engine's). */
export function RegexFigure({ t, w }: { t: TFunc; w: Words }) {
  const f = useMemo(() => figureRegex(), []);
  const pieces = f.pieces.map((p) => ({ p, text: pieceText(p, t) }));
  const alt = `${w('fig.regexAlt', { regex: f.regex })} ${pieces.map((x) => `${x.p.source}: ${x.text}.`).join(' ')}`;
  return (
    <Fig id="regex" alt={alt} caption={w('fig.regexCaption')} className={g.regexFig}>
      <code className={g.lineCode} data-testid="serial-guide-f5-regex">{f.regex}</code>
      <ol className={g.pieceList}>
        {pieces.map(({ p, text }, i) => (
          <li key={i} className={g.piece} style={{ paddingLeft: `${p.depth * 18}px` }} data-testid="serial-guide-f5-piece">
            <code className={g.kept}>{p.source}</code>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </Fig>
  );
}
