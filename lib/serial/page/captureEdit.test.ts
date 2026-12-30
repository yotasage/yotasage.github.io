// U2b (R19, D396, D401): the editor's edits of a logger's captures and the preview of each capture on its own.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { CaptureSpec, RegexCaptureSpec } from '../../logging/capture';
import type { LoggerSpec } from '../../logging/logger';
import { captureAt, colsOf, withCaptures, withPattern, withUnit } from '../../logging/page/captureEdit';
import { cleanSpec } from '../../logging/page/loggers';
import { previewCaptures, previewLogger, type PreviewLine } from './loggerPreview';

const TEMP: RegexCaptureSpec = { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` };
const OK: RegexCaptureSpec = { kind: 'regex', pattern: String.raw`^OK, dc, code (?<code>\d+)` };
const status = (t: string, code = 0) => `Internal, 25000000 samples/s, dc, code ${code}, clock locked, T1 ${t} C`;

test('withPattern: plain columns follow the groups; units and mappings that still apply are kept', () => {
  assert.deepEqual(withPattern(TEMP, 'T1 (?<t>[\\d.]+) C'), { kind: 'regex', pattern: 'T1 (?<t>[\\d.]+) C' });
  const withC = withUnit(TEMP, 'temp', '°C');
  assert.deepEqual(withC.columns, [{ name: 'temp', unit: '°C' }]);
  const more = withPattern(withC, String.raw`T1 (?<temp>[\d.]+) C, (?<hz>[\d.]+) Hz`);
  assert.deepEqual(more.columns, [{ name: 'temp', unit: '°C' }, { name: 'hz' }]);
  assert.deepEqual(withPattern(withC, 'T1 (?<t>[\\d.]+) C').columns, undefined);
  // a column mapped to a numbered group (as a link may hold it) stays while the group is there
  const num: RegexCaptureSpec = { kind: 'regex', pattern: 'T1 ([\\d.]+) C', columns: [{ name: 'temp', group: 1, unit: 'C' }] };
  assert.deepEqual(withPattern(num, 'T1 ([\\d.]+) (C)').columns, num.columns);
  assert.equal(withPattern(num, 'T1 C').columns, undefined);
  // while the pattern does not parse yet, the columns are kept as they were
  assert.deepEqual(withPattern(withC, 'T1 (?<temp').columns, withC.columns);
  assert.deepEqual(withUnit(withC, 'temp', ''), TEMP);
});

test('withCaptures: the CSV columns are the fixed ones, then every capture\'s, a shared name once', () => {
  const spec: LoggerSpec = { name: 't', format: 'csv', captures: [TEMP], columns: ['time', 'deviceTime', 'temp'] };
  const two = withCaptures(spec, [TEMP, OK]);
  assert.deepEqual(two.columns, ['time', 'deviceTime', 'temp', 'code']);
  const shared = withCaptures(spec, [TEMP, { kind: 'regex', pattern: 'temp=(?<temp>[\\d.]+)' }, OK]);
  assert.deepEqual(shared.columns, ['time', 'deviceTime', 'temp', 'code']);
  assert.deepEqual(withCaptures({ name: 'n', format: 'text' }, [TEMP]).columns, ['time', 'temp']);
  assert.equal(withCaptures(spec, [{ kind: 'regex', pattern: '' }]).captures, undefined);
  const none = withCaptures(spec, []);
  assert.equal(none.captures, undefined);
  assert.equal(none.columns, undefined);
  // the old single capture goes; a values capture without names leaves the columns to the engine
  const old = { name: 'o', format: 'csv', capture: TEMP } as LoggerSpec;
  assert.equal('capture' in withCaptures(old, [TEMP]), false);
  assert.equal(withCaptures({ name: 'v', format: 'csv' }, [{ kind: 'values' }]).columns, undefined);
  assert.deepEqual(colsOf({ kind: 'regex', pattern: '' }), []);
  assert.deepEqual(colsOf({ kind: 'regex', pattern: 'abc' }), [{ name: 'match', unit: '' }]);
  assert.equal(captureAt('capture'), 0);
  assert.equal(captureAt('capture.2'), 2);
  assert.equal(captureAt('rule.0'), -1);
});

test('previewCaptures: each capture its own lines, marked with its own groups; a values capture\'s learned names', () => {
  const lines: PreviewLine[] = [];
  for (let i = 0; i < 20; i++) lines.push({ text: status((25 + i / 100).toFixed(2), i < 10 ? 0 : 5), time: 1000 + i * 1000, flags: 0 });
  lines.splice(10, 0, { text: '> dc 5', time: 10500, flags: 0 }, { text: 'OK, dc, code 5', time: 10600, flags: 0 });
  const spec = cleanSpec(withCaptures({ name: 'two', format: 'csv' }, [TEMP, OK]));
  const caps = previewCaptures(spec, lines);
  assert.deepEqual(caps.map((c) => c.matched), [20, 1]);
  assert.equal(caps[0].marked.length, 3);
  assert.ok(caps[0].marked.every((m) => m.groups.every((g) => g.name === 'temp')));
  assert.deepEqual(caps[1].marked.map((m) => [m.text, m.groups.map((g) => g.name)]), [['OK, dc, code 5', ['code']]]);
  // the whole preview: the rows in line order, the OK line's temp empty, and held with Keep the last value
  const off = previewLogger(spec, lines, { rows: 30 });
  assert.deepEqual(off.columns, ['time', 'temp', 'code']);
  assert.equal(off.caps.length, 2);
  assert.deepEqual(off.rows[10].slice(1), ['', '5']);
  assert.deepEqual(off.rows[11].slice(1), ['25.10', '']);
  const on = previewLogger({ ...spec, keepLast: true }, lines, { rows: 30 });
  assert.deepEqual(on.rows[10].slice(1), ['25.09', '5']);
  assert.deepEqual(on.rows[11].slice(1), ['25.10', '5']);
  const vals: CaptureSpec = { kind: 'values' };
  const v = previewCaptures({ name: 'v', format: 'csv', captures: [vals] }, [{ text: 'temp=21.4,hum=40', time: 0, flags: 0 }]);
  assert.deepEqual(v[0].learned, ['temp', 'hum']);
});
