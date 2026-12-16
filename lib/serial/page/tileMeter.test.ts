// W4 (R41, D680–D683): the values strip's meter view as state: the switch is one undo entry each way, kept in
// `serial.tiles` beside the fold so a reload keeps it, written only when on (so strips kept before W4, and damaged
// fields, read as off), ended with the last tile in the same entry, shown only with a tile and a port open, and never
// in a session file (a view, as the fold).
import test from 'node:test';
import assert from 'node:assert/strict';

import { SettingsHub, type TilesSettings } from '../settings';
import { CODECS, keptParts } from './model';
import { sessionOf, type SessionParts } from './sessionApply';
import type { PortTileSpec } from './tiles';
import { meterPatch, meterShown, tilesPatch } from './tileMeter';
import { readTiles, TILES_KEY, writeTiles } from './tilesCodec';
import { attachHub, UndoHistory } from './undo';
import { DEFAULT_SETTINGS } from '../settings';

const tile = (id: string, value: string): PortTileSpec =>
  ({ kind: 'value', id, port: 'device:lab-board', portName: '', value, label: '', unit: '°C', decimals: null, si: null, staleMs: null });

const store = () => {
  const m = new Map<string, string>();
  return { m, st: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } };
};

/** The page's way (useValues' commit): the patch through tilesPatch, one sealed entry. */
function rig(kept?: string) {
  const { m, st } = store();
  if (kept !== undefined) m.set(TILES_KEY, kept);
  const hub = new SettingsHub(st);
  hub.adopt(CODECS, keptParts(hub.read));
  const h = new UndoHistory();
  attachHub(h, hub);
  const commit = (patch: Partial<TilesSettings>, label: string) => {
    if (hub.set('tiles', tilesPatch(patch), label)) h.seal();
  };
  return { m, st, hub, h, commit };
}

test('meter view: the switch is one undo entry each way and is kept in serial.tiles', () => {
  const { m, st, hub, h, commit } = rig();
  commit({ list: [tile('t1', 'temp'), tile('t2', 'sample')] }, 'Tiles');
  assert.equal(hub.get().tiles.meter, undefined);
  commit(meterPatch(true), 'Showed the values as meters');
  assert.equal(hub.get().tiles.meter, true);
  assert.equal(JSON.parse(m.get(TILES_KEY) ?? '').meter, true);
  // a reload keeps it
  const again = new SettingsHub(st);
  again.adopt(CODECS, keptParts(again.read));
  assert.equal(again.get().tiles.meter, true);
  assert.equal(again.get().tiles.list.length, 2);
  // off: one more entry; the kept form has no field (as before W4)
  commit(meterPatch(false), 'Back to the values strip');
  assert.equal(hub.get().tiles.meter, undefined);
  assert.equal('meter' in JSON.parse(m.get(TILES_KEY) ?? ''), false);
  // undo flips it back on, a second undo off again (two entries, never joined), redo on
  assert.equal(h.undo(), 'Back to the values strip');
  assert.equal(hub.get().tiles.meter, true);
  assert.equal(h.undo(), 'Showed the values as meters');
  assert.equal(!!hub.get().tiles.meter, false);
  assert.equal(h.redo(), 'Showed the values as meters');
  assert.equal(hub.get().tiles.meter, true);
  // a switch that changes nothing is no entry
  const before = h.canUndo;
  commit(meterPatch(true), 'again');
  assert.equal(h.canUndo, before);
  assert.equal(h.undo(), 'Showed the values as meters');
});

test('meter view: independent of the fold, and ended with the last tile in the same entry', () => {
  const { hub, h, commit } = rig();
  commit({ list: [tile('t1', 'temp')], collapsed: true }, 'Tiles');
  commit(meterPatch(true), 'on');
  assert.deepEqual({ c: hub.get().tiles.collapsed, m: hub.get().tiles.meter }, { c: true, m: true });
  commit(meterPatch(false), 'off');
  assert.equal(hub.get().tiles.collapsed, true, 'the strip comes back folded as it was');
  commit(meterPatch(true), 'on');
  commit({ list: [] }, 'Removed the tile temp');
  assert.equal(hub.get().tiles.meter, undefined);
  // one undo brings the tile and the meter back together
  assert.equal(h.undo(), 'Removed the tile temp');
  assert.equal(hub.get().tiles.list.length, 1);
  assert.equal(hub.get().tiles.meter, true);
  // a change that keeps tiles keeps the meter
  assert.deepEqual(tilesPatch({ list: [tile('t1', 'temp')] }), { list: [tile('t1', 'temp')] });
});

test('meter view: shown only when on, with a tile and some port or log open', () => {
  const list = [tile('t1', 'temp')];
  assert.equal(meterShown({ list, collapsed: false, meter: true }, false), true);
  assert.equal(meterShown({ list, collapsed: true, meter: true }, false), true);
  assert.equal(meterShown({ list, collapsed: false }, false), false);
  assert.equal(meterShown({ list: [], collapsed: false, meter: true }, false), false);
  assert.equal(meterShown({ list, collapsed: false, meter: true }, true), false, 'no port open: the start page shows');
});

test('meter view: kept strips from before W4 and damaged fields read as off', () => {
  const t = tile('t1', 'temp');
  assert.equal(readTiles(JSON.stringify({ list: [t], collapsed: true })).meter, undefined);
  assert.equal(readTiles(JSON.stringify([t])).meter, undefined);
  for (const bad of ['yes', 1, null, false, {}]) assert.equal(readTiles(JSON.stringify({ list: [t], collapsed: false, meter: bad })).meter, undefined);
  assert.deepEqual(readTiles(writeTiles({ list: [t], collapsed: false, meter: true })), { list: [t], collapsed: false, meter: true });
  assert.deepEqual(readTiles(writeTiles({ list: [t], collapsed: true })), { list: [t], collapsed: true });
  // through the model part (a kept strip from before W4): off
  const { hub } = rig(JSON.stringify({ list: [t], collapsed: false }));
  assert.equal(hub.get().tiles.meter, undefined);
  assert.equal(rig(JSON.stringify({ list: [t], collapsed: false, meter: true })).hub.get().tiles.meter, true);
});

test('meter view: a session file carries the tiles, not the view', () => {
  const parts: SessionParts = { ...DEFAULT_SETTINGS, tiles: { list: [tile('t1', 'temp')], collapsed: false, meter: true } };
  const s = sessionOf(parts, []);
  assert.equal(s.tiles.length, 1);
  assert.equal(JSON.stringify(s).includes('"meter"'), false);
});
