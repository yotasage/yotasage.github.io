// The names a column's header must not have (D547). The kept form with the picked values is tested in modelAlone.test.ts and,
// with every refusal, in lib/serial/page/captureModel.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import { headerProblem } from './loggerValues';

test('headers: the engine’s own columns, the template’s fields, braces, control characters and long ones are refused', () => {
  for (const h of ['', 'time', 'deviceTime', 'source', 'line', 'port', 'a{b', 'a}', 'a\u0003', 'x'.repeat(65)]) assert.ok(headerProblem(h), JSON.stringify(h));
  for (const h of ['T1', 'Time', 'ports', 'supply (V)', '°C', 'x'.repeat(64)]) assert.ok(!headerProblem(h), h);
});
