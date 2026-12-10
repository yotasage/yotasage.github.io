import test from 'node:test';
import assert from 'node:assert/strict';

import { parseLayout, serializeLayout } from '../../plotter/shellLayout';
import { DEFAULT_EXTRAS, parseExtras, withExtras } from './layoutExtras';

// U1a (D346, D350): the tab and the folds ride in `serial.layout` beside the plotter's fields.

test('a layout kept before U1a, a bad value or none reads as Monitor with nothing folded', () => {
  for (const raw of [null, undefined, '', 'not json', '[]', '{"left":300,"leftOpen":true}', '{"view":"plot","folded":[1]}', '{"view":3,"folded":{"ports":"yes"}}']) {
    assert.deepEqual(parseExtras(raw), DEFAULT_EXTRAS, String(raw));
  }
});

test('the tab and the folds are kept and read back with the plotter fields unchanged', () => {
  const base = serializeLayout(parseLayout('{"left":300,"right":340,"leftOpen":false}'));
  const raw = withExtras(base, { view: 'logs', folded: { ports: true, loggers: false } });
  assert.deepEqual(parseExtras(raw), { view: 'logs', folded: { ports: true, loggers: false } });
  assert.equal(serializeLayout(parseLayout(raw)), base);
  const g = withExtras(raw, { view: 'guide', folded: { ports: false, loggers: true } });
  assert.deepEqual(parseExtras(g), { view: 'guide', folded: { ports: false, loggers: true } });
  assert.equal(serializeLayout(parseLayout(g)), base);
});
