import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { HistoryWalk, historyFor, MAX_HISTORY_PORTS, readHistories, SendHistory, writeHistories } from './history';
import {
  assignKey, blankMacro, checkMacro, checkMacros, connectCommands, fKey, freeKey, keyConflicts, keyMap, macroBytes, macroFromPreset,
  MAX_MACROS, MIN_REPEAT_MS, readMacroSets, RepeatSchedule, writeMacroSets, type Macro,
} from './macros';

test('history: dedupe, limit, search', () => {
  const h = new SendHistory([], 5);
  for (const t of ['help', 'status', 'help', '', 'sine 2000']) h.add(t);
  assert.deepEqual(h.entries, ['status', 'help', 'sine 2000']);
  h.add('sine 2000');
  assert.deepEqual(h.entries, ['status', 'help', 'sine 2000']);
  for (const t of ['a', 'b', 'c', 'd']) h.add(t);
  assert.deepEqual(h.entries, ['sine 2000', 'a', 'b', 'c', 'd']);
  assert.equal(h.add('x'.repeat(5000)), false);
  assert.equal(h.search('SINE'), 0);
  assert.equal(h.search('SINE', 5, true), -1);
  assert.equal(h.search('a'), 1);
  assert.equal(h.search('zz'), -1);
  const g = new SendHistory(['get temp', 'set rate 5', 'get all', 'ping']);
  assert.deepEqual(g.withPrefix('get'), ['get all', 'get temp']);
  // Ctrl+R steps back
  assert.equal(g.search('e'), 2);
  assert.equal(g.search('e', 2), 1);
});

test('history: a walk keeps the draft, prefix walks skip', () => {
  const h = new SendHistory(['get temp', 'set rate 5', 'get all', 'ping']);
  const w = new HistoryWalk(h, 'dra');
  assert.equal(w.down(), null);
  assert.equal(w.up(), 'ping');
  assert.equal(w.up(), 'get all');
  assert.equal(w.up(), 'set rate 5');
  assert.equal(w.up(), 'get temp');
  assert.equal(w.up(), null);
  assert.equal(w.down(), 'set rate 5');
  assert.equal(w.down(), 'get all');
  assert.equal(w.down(), 'ping');
  assert.equal(w.down(), 'dra');
  assert.equal(w.down(), null);
  const p = new HistoryWalk(h, 'get', true);
  assert.equal(p.up(), 'get all');
  assert.equal(p.up(), 'get temp');
  assert.equal(p.up(), null);
  assert.equal(p.down(), 'get all');
  assert.equal(p.down(), 'get');
  // an entry equal to the draft is skipped
  const e = new HistoryWalk(h, 'ping');
  assert.equal(e.up(), 'get all');
});

test('history: kept form', () => {
  const all = readHistories(null);
  historyFor(all, 'usb:2e8a:0009').add('help');
  historyFor(all, 'device:command-console').add('ping');
  historyFor(all, 'usb:2e8a:0009').add('status');
  const back = readHistories(writeHistories(all));
  assert.deepEqual([...back.keys()], ['device:command-console', 'usb:2e8a:0009']);
  assert.deepEqual(back.get('usb:2e8a:0009')!.entries, ['help', 'status']);
  for (let i = 0; i < MAX_HISTORY_PORTS + 5; i++) historyFor(all, `p${i}`).add('x');
  assert.equal(all.size, MAX_HISTORY_PORTS);
  assert.ok(!all.has('device:command-console'));
  assert.equal(readHistories('{').size, 0);
  assert.equal(readHistories('{"ports":7}').size, 0);
  const bad = readHistories(JSON.stringify({ v: 1, ports: [['', ['a']], ['k', 'x'], ['ok', ['a', 3, null, 'b']]] }));
  assert.deepEqual([...bad.keys()], ['ok']);
  assert.deepEqual(bad.get('ok')!.entries, ['a', 'b']);
});

const m = (over: Partial<Macro>, list: Macro[] = []): Macro => ({ ...blankMacro(list), name: 'x', text: 'ping', ...over });

test('macros: checked form', () => {
  assert.equal(checkMacro(null), null);
  assert.equal(checkMacro({ id: 'bad id', text: 'x' }), null);
  assert.equal(checkMacro({ id: 'm1' }), null);
  const c = checkMacro({ id: 'm1', name: 'n', text: 't', key: 13, lineEnd: 'weird', repeat: { every: 1, count: -4 }, onConnect: 'yes', extra: 1 });
  assert.deepEqual(c, { id: 'm1', name: 'n', text: 't', escapes: true, lineEnd: 'profile', key: 0, repeat: { every: MIN_REPEAT_MS, count: 0 }, onConnect: false });
  const list = checkMacros([{ id: 'a', text: '1', key: 2 }, { id: 'a', text: '2' }, { id: 'b', text: '3', key: 2 }, 'junk']);
  assert.deepEqual(list.map((x) => [x.id, x.key]), [['a', 2], ['b', 0]]);
  assert.equal(checkMacros(Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, text: 'x' }))).length, MAX_MACROS);
  const sets = readMacroSets(null);
  sets.set('usb:2e8a:0009', list);
  assert.deepEqual(readMacroSets(writeMacroSets(sets)), sets);
  assert.equal(readMacroSets('nope').size, 0);
});

test('macros: F-keys', () => {
  assert.equal(fKey({ key: 'F1' }), 1);
  assert.equal(fKey({ key: 'F12' }), 12);
  assert.equal(fKey({ key: 'F13' }), 0);
  assert.equal(fKey({ key: 'F5', ctrlKey: true }), 0);
  const a = m({ id: 'a', key: 1 }), b = m({ id: 'b', key: 2 }), c = m({ id: 'c' });
  const r = assignKey([a, b, c], 'c', 1);
  assert.equal(r.took?.id, 'a');
  assert.deepEqual(r.list.map((x) => x.key), [0, 2, 1]);
  assert.equal(keyMap(r.list).get(1)?.id, 'c');
  assert.equal(assignKey(r.list, 'c', 0).list[2].key, 0);
  assert.equal(assignKey(r.list, 'c', 99).list[2].key, 0);
  assert.deepEqual(keyConflicts([a, m({ id: 'd', key: 1 }), b]), [{ key: 1, ids: ['a', 'd'] }]);
  assert.equal(freeKey([a, b]), 3);
  assert.equal(freeKey(Array.from({ length: 12 }, (_, i) => m({ id: `k${i}`, key: i + 1 }))), 0);
  // S6c1 (D284): the first macro made with + gets F2, never F1 (the browser's help)
  assert.equal(freeKey([]), 2);
  assert.equal(freeKey([c]), 2);
  assert.equal(freeKey(Array.from({ length: 11 }, (_, i) => m({ id: `k${i}`, key: i + 2 }))), 0);
});

test('macros: bytes, presets and commands on connect', () => {
  const dec = new TextDecoder();
  assert.equal(dec.decode(macroBytes(m({ text: 'get all' }), 'crlf').bytes), 'get all\r\n');
  assert.equal(dec.decode(macroBytes(m({ text: 'x\\t', lineEnd: 'none' }), 'crlf').bytes), 'x\t');
  assert.equal(macroBytes(m({ text: 'x\\q' }), 'lf').error?.code, 'unknown');
  const console = DEVICES.find((d) => d.id === 'command-console')!;
  const list: Macro[] = [];
  for (const p of console.macros) list.push(macroFromPreset(p, list));
  assert.ok(list.length >= 2);
  assert.ok(list.some((x) => x.repeat?.every === 1000));
  assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  const cc = connectCommands(
    [m({ id: 'a', text: 'hello', onConnect: true }), m({ id: 'b', text: 'nope' }), m({ id: 'c', text: '\\q', onConnect: true }), m({ id: 'd', text: '\\xFF', onConnect: true })],
    'lf',
  );
  // D112: raw bytes ride as they are (0xFF), no longer left out.
  assert.deepEqual({ ...cc, commands: cc.commands.map((b) => [...b]) }, { commands: [[...new TextEncoder().encode('hello\n')], [0xff, 0x0a]], bad: ['c'], over: [] });
});

test('macros: a repeat keeps its rhythm and never bursts', () => {
  const s = new RepeatSchedule({ every: 100, count: 3 }, 0);
  assert.equal(s.take(0), true);
  assert.equal(s.take(50), false);
  assert.equal(s.next, 100);
  assert.equal(s.take(130), true); // late: the next stays on the grid
  assert.equal(s.next, 200);
  assert.equal(s.take(470), true); // 2 missed: skipped, not sent
  assert.equal(s.skipped, 2);
  assert.equal(s.done, true);
  assert.deepEqual(s.label, { sent: 3, of: 3 });
  const u = new RepeatSchedule({ every: 1000, count: 0 }, 5);
  let sends = 0;
  for (let t = 5; t <= 60_012; t += 7) if (u.take(t)) sends++;
  assert.equal(sends, 61);
  assert.equal(u.skipped, 0);
  assert.equal(u.done, false);
});
