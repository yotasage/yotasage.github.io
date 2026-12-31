// V6a (R28; feedback-2.md "The Guide and figures", D630–D633): what the Guide's figures F2, F3 and F5 show, worked out
// by the real engine on the figure's own lines when the Guide draws them, so a figure cannot drift from the tool:
// F2 runs the lab board's steps one by one (runSteps, what each leaves), F3 runs two loggers of the same value over
// three lines (previewLogger, the files' lines as the worker writes them) and the tile's latest value, F5 reads the
// steps' compiled regex piece by piece (explainRegex). Loaded with the Guide's part only (it pulls in the logger
// engine and the regex parser). Framework-free; the words are the page's (the Guide's and serialCapture.ts's keys).

import { fixedZone } from '../../logging/format';
import type { LoggerSpec } from '../../logging/logger';
import type { Step, StepCapture } from '../../logging/steps';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { runSteps } from '../../logging/stepsRun';
import { explainRegex, type ExplainPiece } from '../../logging/page/explain';
import { previewLogger } from '../../logging/page/loggerPreview';

/** The lab board's status line (lib/serial/devices/labBoard.ts prints it every second). */
export const LAB_LINE = 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 31.25 C';

/** The lab board's capture as the simulated device opens with it (devices/index.ts; guideFigures.test.ts checks). */
export const LAB_CAPTURE: StepCapture = {
  steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }],
  name: 'temp',
  unit: '°C',
};

/** F2's steps: a which-lines step in front of the lab board's own two, so the figure shows each kind of step. */
export const F2_STEPS: readonly Step[] = [{ kind: 'contains', text: 'T1' }, ...LAB_CAPTURE.steps];

export interface StepRow {
  step: Step;
  ok: boolean;
  /** What the step left of the line: the part kept (narrowing and reading steps) or the text it found (which lines). */
  start: number;
  end: number;
}

export interface F2 {
  line: string;
  rows: StepRow[];
  /** The value the steps give, and its span on the line. */
  value: string | null;
  start: number;
  end: number;
}

/** F2: the steps done on the lab board's line one by one. */
export function figureSteps(line = LAB_LINE, steps: readonly Step[] = F2_STEPS): F2 {
  const run = runSteps(steps, line);
  return {
    line,
    rows: run.steps.map((tr, i) => ({ step: steps[i], ok: tr.ok, start: tr.start, end: tr.end })),
    value: run.value,
    start: run.start,
    end: run.end,
  };
}

export interface F5 {
  regex: string;
  pieces: ExplainPiece[];
}

/** F5: the lab board's steps as the regex the worker runs, read piece by piece. */
export function figureRegex(c: StepCapture = LAB_CAPTURE): F5 {
  const regex = compilePattern(c);
  return { regex, pieces: explainRegex(regex) };
}

/** F3's lines: three of the lab board's, a second apart (10:02:03.512 on 2026-12-11 at UTC+1, as in Oslo). */
const F3_T0 = Date.UTC(2026, 11, 11, 9, 2, 3, 512);
const F3_TEMPS = ['31.25', '31.27', '31.30'];
export const F3_LINES = F3_TEMPS.map((v, i) => ({ text: LAB_LINE.replace('T1 31.25 C', `T1 ${v} C`), time: F3_T0 + i * 1000, flags: 0 }));
/** The text logger's template in F3. */
export const F3_TEMPLATE = '{time}  T1 = {temp} °C';

export interface FileLines {
  name: string;
  format: 'csv' | 'text';
  lines: string[];
}

export interface F3 {
  /** The tile: its value's latest text on the port, with the unit. */
  tile: { label: string; value: string; unit: string };
  csv: FileLines;
  text: FileLines;
}

/** F4's device: temp and hum on lines of their own, half a second apart (D632: run by the engine too, not drawn). */
const F4_T0 = Date.UTC(2026, 11, 11, 9, 0, 0, 0);
const F4_PRINTS = ['temp 21.4', 'hum 48.0', 'temp 21.5', 'hum 48.2', 'temp 21.5', 'hum 48.3', 'temp 21.6', 'hum 48.1', 'temp 21.7', 'hum 48.4'];
export const F4_LINES = F4_PRINTS.map((text, i) => ({ text, time: F4_T0 + i * 500, flags: 0 }));
/** F4's "at most every N seconds". */
export const F4_EVERY = 2;

export interface F4 {
  /** The device's lines with their times in seconds since the first (`0.5`). */
  lines: { time: string; text: string }[];
  every: number;
  file: FileLines;
}

/** Seconds since the first line, as the file's `since` times. */
const since = (ms: number): string => ((ms - F4_T0) / 1000).toFixed(1);

/** F4: two values from different lines, a row at most every F4_EVERY seconds with the latest values. */
export function figureLatest(): F4 {
  const value = (name: string): StepCapture => ({ steps: [{ kind: 'after', text: `${name} ` }, { kind: 'read', as: 'number' }], name });
  const spec: LoggerSpec = {
    name: 'climate',
    format: 'csv',
    captures: [compileSteps(value('temp')), compileSteps(value('hum'))],
    throttle: { every: F4_EVERY },
    keepLast: true,
    time: 'since',
    clockLine: false,
  };
  const p = previewLogger(spec, F4_LINES, { zone: fixedZone(60), rows: F4_LINES.length });
  if (p.error) throw new Error(p.error);
  return { lines: F4_LINES.map((l) => ({ time: since(l.time), text: l.text })), every: F4_EVERY, file: { name: spec.name, format: 'csv', lines: p.head } };
}

/** F3: one value (temp) used by a tile and two loggers, a CSV file and a text file with a template. */
export function figureUses(): F3 {
  const cap = compileSteps(LAB_CAPTURE);
  const zone = fixedZone(60);
  const file = (spec: LoggerSpec): string[] => {
    const p = previewLogger(spec, F3_LINES, { zone, rows: F3_LINES.length });
    if (p.error) throw new Error(p.error);
    return p.head;
  };
  const csv: LoggerSpec = { name: 'temperature', format: 'csv', captures: [cap], clockLine: false };
  const text: LoggerSpec = { name: 'T1 readings', format: 'text', captures: [cap], template: F3_TEMPLATE, clockLine: false };
  const last = runSteps(LAB_CAPTURE, F3_LINES[F3_LINES.length - 1].text);
  return {
    tile: { label: 'T1', value: last.value ?? '', unit: LAB_CAPTURE.unit ?? '' },
    csv: { name: csv.name, format: 'csv', lines: file(csv) },
    text: { name: text.name, format: 'text', lines: file(text) },
  };
}
