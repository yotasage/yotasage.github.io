// V4 (D605): the logger editor's preview, whose header and newest rows are the engine's own file for the draft (CSV with
// moved chips, JSON, a template with a modifier, the weather station's two values from different lines at most every 5 s
// with the latest values). The file is written from the serial monitor's line store, as in its worker, while the preview
// has the plainest source of lines there is (step L9b), so that the two agree is worth a test here.
import test from 'node:test';
import assert from 'node:assert/strict';

import { LoggerSet, type LoggerSpec } from '../../logging/logger';
import { MemorySink } from '../../logging/sink';
import { compileSteps } from '../../logging/stepsCompile';
import type { ListCapture } from '../../logging/page/captureList';
import { plannedSpec } from '../../logging/page/capturePlan';
import { previewLogger, type PreviewLine } from '../../logging/page/loggerPreview';
import { withWhen } from '../../logging/page/loggerRow';
import type { LoggerEntry } from '../../logging/page/loggers';
import { CLEAR, LineStore, NOTE, SENT } from '../store';

const LIST: ListCapture[] = [
  { id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' },
  { id: 'c2', kind: 'pairs', values: [{ name: 'hum', unit: '%' }, { name: 'press', unit: 'hPa' }] },
  { id: 'c3', kind: 'regex', pattern: String.raw`code (?<code>\d+)` },
];

const entry = (spec: Partial<LoggerSpec>, values?: string[], headers?: Record<string, string>): LoggerEntry => ({
  id: 'l1', port: 'device:lab-board', portName: 'Lab board', on: true, colour: '#3366cc', dest: 'browser',
  spec: { name: 'log', format: 'csv', ...spec }, ...(values ? { values } : {}), ...(headers ? { headers } : {}),
});

const T0 = 1_765_440_000_000;

/** The file the engine writes for `spec` over `lines`, set up as the preview sets it up (its clock, start now). */
function engineFile(spec: LoggerSpec, lines: readonly PreviewLine[]): string {
  const sink = new MemorySink();
  const t0 = lines[0].time;
  const set = new LoggerSet({ sink, clock: () => ({ stamp: t0, wall: t0 }), batchLimit: 1e9, shareLimit: 1e9 });
  set.add({ ...spec, save: true });
  const store = new LineStore({ lines: lines.length + 16 });
  for (const l of lines) store.appendText(l.text, l.time, l.flags);
  set.lines(store, store.first, store.end);
  set.stopAll();
  return sink.text(sink.files[0]);
}

const at = (text: string, ms: number): PreviewLine => ({ text, time: T0 + ms, flags: 0 });
const LAB = Array.from({ length: 30 }, (_, i) => at(i % 3 === 2 ? `OK, dc, code ${i}` : `T1 ${(25 + i / 8).toFixed(2)} C`, i * 1000));
const WEATHER = Array.from({ length: 40 }, (_, i) => at(i % 2 === 0 ? `temp=${(20 + i / 10).toFixed(1)}` : `hum=${40 + i}`, i * 1000));

function previewHead(spec: LoggerSpec, lines = LAB): string[] {
  return previewLogger(spec, lines, { rows: 8 }).head;
}

/** What the preview must show of an engine file: its lines before the first row, then its newest `rows` rows. */
function expected(file: string, records: number, rows = 8): { head: string[]; skipped: number } {
  const all = file.split('\n').map((l) => l.replace(/\r$/, ''));
  if (all.at(-1) === '') all.pop();
  const pre = all.length - records;
  return { head: [...all.slice(0, pre), ...all.slice(Math.max(pre, all.length - rows))], skipped: Math.max(0, records - rows) };
}

test('preview: the header and newest rows are the engine’s file, for CSV, JSON and a template', () => {
  const list: ListCapture[] = [
    { ...(LIST[0] as Extract<ListCapture, { kind: 'steps' }>), mods: [{ kind: 'scale', factor: 1000 }, { kind: 'decimals', places: 0 }] },
    LIST[2],
  ];
  const cases: [string, LoggerEntry][] = [
    ['CSV, chips time and temp', entry({ columns: ['time', 'temp'] }, ['temp'])],
    ['CSV, chips moved, a header of its own', entry({ columns: ['code', 'temp', 'time'] }, ['temp', 'code'], { temp: 'T1' })],
    ['JSON lines', entry({ format: 'json', columns: ['time', 'temp', 'source'] }, ['temp'])],
    ['text, a template', entry({ format: 'text', template: '{time}  T1 = {temp} °C' }, ['temp'])],
    ['text, the whole line', entry({ format: 'text' }, ['temp'])],
  ];
  for (const [what, e] of cases) {
    const spec = plannedSpec(e, list, compileSteps).spec;
    const p = previewLogger(spec, LAB, { rows: 8 });
    const want = expected(engineFile(spec, LAB), p.records);
    assert.ok(!p.error, `${what}: ${p.error}`);
    assert.deepEqual({ head: p.head, skipped: p.skipped }, want, what);
    assert.ok(p.records > 8, `${what}: rows to leave out`);
  }
  // what they hold: the CSV header follows the chips and the header; the template's rows; the modifier (× 1000) ran
  const moved = previewHead(plannedSpec(cases[1][1], list, compileSteps).spec);
  assert.ok(moved.includes('code,T1 [°C],time'), moved.join(' | '));
  const tpl = previewHead(plannedSpec(cases[3][1], list, compileSteps).spec);
  const last = /^(\S+)  T1 = (\d+) °C$/.exec(tpl.at(-1) ?? '');
  assert.ok(last && Number(last[2]) >= 25000 && Number(last[2]) % 125 === 0, `a template row with the value × 1000: ${tpl.at(-1)}`);
});

test('preview: the weather station’s two values from different lines, at most every 5 s with the latest values', () => {
  const list: ListCapture[] = [
    { id: 'c1', kind: 'steps', steps: [{ kind: 'after', text: 'temp=' }, { kind: 'read', as: 'number' }], name: 'temp' },
    { id: 'c2', kind: 'steps', steps: [{ kind: 'after', text: 'hum=' }, { kind: 'read', as: 'number' }], name: 'hum' },
  ];
  const e = entry(withWhen({ name: 'w', format: 'csv', time: 'since', columns: ['time', 'temp', 'hum'] }, { kind: 'latest', every: 5 }), ['temp', 'hum']);
  const spec = plannedSpec(e, list, compileSteps).spec;
  const p = previewLogger(spec, WEATHER, { rows: 8 });
  assert.ok(!p.error, p.error ?? '');
  const rows = p.head.filter((l) => /^\d/.test(l)).map((l) => l.split(','));
  assert.ok(rows.length >= 6, p.head.join(' | '));
  const times = rows.map((r) => Number(r[0]));
  assert.ok(times.slice(1).every((t, k) => Math.abs(t - times[k] - 5) < 0.06), `5 s apart: ${times.join(', ')}`);
  assert.ok(rows.slice(1).every((r) => r[1] !== '' && r[2] !== ''), `both values in every row but the first: ${rows.map((r) => r.join(',')).join(' | ')}`);
  assert.deepEqual(p.head, expected(engineFile(spec, WEATHER), p.records).head);
});

test('preview: sent lines, notes, a cleared screen, empty lines and other alphabets give the file the line store gives', () => {
  const lines: PreviewLine[] = [];
  for (let i = 0; i < 5000; i++) {
    const flags = i % 11 === 3 ? SENT : i % 23 === 5 ? NOTE : i % 97 === 8 ? CLEAR : 0;
    const text = flags === CLEAR || i % 13 === 7 ? '' : i % 7 === 2 ? `Größe 温度 😀\t"${i}"; =1` : `temp=${i / 8},hum=${i % 100}`;
    lines.push({ text, time: T0 + i * 10.37 + (i % 5 === 0 ? 40 : 0), flags });
  }
  const pairs = { kind: 'values', names: ['temp', 'hum'] } as const;
  const specs: LoggerSpec[] = [
    { name: 'a', format: 'csv', captures: [pairs], columns: ['time', 'temp', 'hum', 'line'], keepLast: true },
    { name: 'b', format: 'text', sent: true },
    { name: 'c', format: 'json', time: 'since', rule: { steps: [{ kind: 'exclude', text: 'hum=5' }] }, throttle: { every: 0.2 } },
    { name: 'd', format: 'text', captures: [pairs], template: '{time} {temp} {line}', stop: { kind: 'after', seconds: 1.5 } },
  ];
  for (const spec of specs) for (const n of [1, 200, 5000]) {
    const some = lines.slice(-n);
    const p = previewLogger(spec, some, { rows: 5000 });
    assert.ok(!p.error, p.error ?? '');
    assert.deepEqual(p.head, expected(engineFile(spec, some), p.records, 5000).head, `${spec.name}, ${n} lines`);
    assert.ok(n === 1 || p.records > 5, `${spec.name}, ${n} lines: ${p.records} rows`);
  }
});
