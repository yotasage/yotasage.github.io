import test from 'node:test';
import assert from 'node:assert/strict';

import { parseLayout, serializeLayout } from '../../plotter/shellLayout';
import { DEFAULT_EXTRAS, parseExtras, RIGHT_TABS, shownTab, withExtras } from './layoutExtras';

// U1a (D346, D350): the tab and the folds ride in `serial.layout` beside the plotter's fields.

test('a layout kept before U1a, a bad value or none reads as Monitor with nothing folded', () => {
  for (const raw of [null, undefined, '', 'not json', '[]', '{"left":300,"leftOpen":true}', '{"view":"plot","folded":[1]}', '{"view":3,"folded":{"ports":"yes"}}']) {
    assert.deepEqual(parseExtras(raw), DEFAULT_EXTRAS, String(raw));
  }
});

test('the tab and the folds are kept and read back with the plotter fields unchanged', () => {
  const base = serializeLayout(parseLayout('{"left":300,"right":340,"leftOpen":false}'));
  const raw = withExtras(base, { view: 'logs', folded: { ports: true, captures: false, loggers: false }, rightTab: 'port' });
  assert.deepEqual(parseExtras(raw), { view: 'logs', folded: { ports: true, captures: false, loggers: false }, rightTab: 'port' });
  assert.equal(serializeLayout(parseLayout(raw)), base);
  const g = withExtras(raw, { view: 'guide', folded: { ports: false, captures: true, loggers: true }, rightTab: 'colours' });
  assert.deepEqual(parseExtras(g), { view: 'guide', folded: { ports: false, captures: true, loggers: true }, rightTab: 'colours' });
  assert.equal(serializeLayout(parseLayout(g)), base);
  // V3b (R31): the Captures view is a kept tab too
  assert.equal(parseExtras(withExtras(g, { ...parseExtras(g), view: 'captures' })).view, 'captures');
});

// U1b (R16, D380–D383): the right sidebar's chosen tab is kept; the shown one falls back to the next with content.

test('the right tab is kept, and a bad or missing one reads as Port', () => {
  for (const tab of RIGHT_TABS) assert.equal(parseExtras(withExtras('{}', { ...DEFAULT_EXTRAS, rightTab: tab })).rightTab, tab);
  for (const raw of ['{"rightTab":"logs"}', '{"rightTab":1}', '{"view":"logs"}']) assert.equal(parseExtras(raw).rightTab, 'port', raw);
});

test('the shown tab is the chosen one with content, else the next after it, else the nearest before it', () => {
  assert.equal(shownTab('logger', ['port', 'logger', 'colours']), 'logger');
  assert.equal(shownTab('logger', ['port', 'colours']), 'colours');
  assert.equal(shownTab('logger', ['port', 'tile']), 'tile');
  assert.equal(shownTab('macro', ['port', 'logger']), 'logger');
  assert.equal(shownTab('colours', ['port']), 'port');
  assert.equal(shownTab('port', ['macro']), 'macro');
  assert.equal(shownTab('tile', []), null);
});
