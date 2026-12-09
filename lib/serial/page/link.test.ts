import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { fromPreset } from '../logger/logger';
import { defaultProfile } from '../profiles';
import { SettingsHub } from '../settings';
import { ruleFromPreset, type ColorRule } from './colorRules';
import { decodeLink, emptyLink, encodeLink, linkProfileOf, linkSummary, linkValue, MAX_LINK, withLink, type LinkSetup } from './link';
import { blankMacro, macroFromPreset, type Macro } from './macros';
import { tileFromPreset, type TileSpec } from './tiles';
import { attachHub, COALESCE_MS, UndoHistory } from './undo';

const norm = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function labSetup(): LinkSetup {
  const lab = DEVICES.find((d) => d.id === 'lab-board')!;
  const s = emptyLink();
  s.example = lab.id;
  s.loggers = lab.loggers.map(fromPreset);
  const colours: ColorRule[] = [];
  for (const c of lab.colourRules) colours.push(ruleFromPreset(c, colours));
  s.colours = colours;
  const tiles: TileSpec[] = [];
  for (const t of lab.tiles) tiles.push(tileFromPreset(t, lab.id, tiles));
  s.tiles = tiles;
  const macros: Macro[] = [];
  for (const m of DEVICES.find((d) => d.id === 'command-console')!.macros) macros.push(macroFromPreset(m, macros));
  s.macros = macros;
  s.filters = [{ text: 'GSV', regex: false, caseSensitive: true, mode: 'hide', source: '' }];
  return s;
}

test('link: round trip, compressed and plain', async () => {
  const s = labSetup();
  const e = await encodeLink(s);
  assert.ok(e.value, String(e.error));
  assert.match(e.value, /^1[zj][A-Za-z0-9_-]+$/);
  const hash = withLink('#theory', e.value);
  assert.equal(hash, `#theory&cfg=${e.value}`);
  const d = await decodeLink(hash);
  assert.ok(d.setup, String(d.error));
  assert.deepEqual(d.problems, []);
  assert.deepEqual(norm(d.setup), norm(s));
  console.log(`link for the lab board example with macros: ${e.value.length} characters`);
  // without CompressionStream: the plain form
  const g = globalThis as Record<string, unknown>;
  const saved = g.CompressionStream;
  g.CompressionStream = undefined;
  try {
    const plain = await encodeLink(s);
    assert.ok(plain.value?.startsWith('1j'));
    assert.ok(plain.value!.length > e.value.length);
    assert.deepEqual(norm((await decodeLink(`#cfg=${plain.value}`)).setup), norm(s));
  } finally {
    g.CompressionStream = saved;
  }
  // a profile with its port, and one for any port
  const pico = { ...defaultProfile({ usbVendorId: 0x2e8a, usbProductId: 0x0009 }), name: 'Pico', lineEnd: 'crlf' as const, connectCommands: ['status'] };
  const withPort = { ...emptyLink(), profile: linkProfileOf(pico) };
  const back = await decodeLink(withLink('', (await encodeLink(withPort)).value!));
  assert.deepEqual(back.setup?.profile, withPort.profile);
  const anyPort = { ...emptyLink(), profile: { ...linkProfileOf(pico), ids: undefined } };
  delete anyPort.profile.ids;
  const back2 = await decodeLink(withLink('', (await encodeLink(anyPort)).value!));
  assert.deepEqual(back2.setup?.profile, anyPort.profile);
});

test('link: errors and checks', async () => {
  assert.equal((await decodeLink('')).error, 'none');
  assert.equal((await decodeLink('#theory')).error, 'none');
  assert.equal((await decodeLink('#cfg=')).error, 'none');
  assert.equal((await decodeLink('#cfg=1z!!!')).error, 'corrupt');
  assert.equal((await decodeLink('#cfg=1zAAAA')).error, 'corrupt');
  assert.equal((await decodeLink('#cfg=xyz')).error, 'corrupt');
  assert.equal((await decodeLink('#cfg=2zAAAA')).error, 'newer');
  assert.equal((await decodeLink(`#cfg=1j${'A'.repeat(MAX_LINK)}`)).error, 'too-long');
  const toB64 = (b: Uint8Array) => Buffer.from(b).toString('base64url');
  assert.equal((await decodeLink(`#cfg=1j${toB64(new TextEncoder().encode('[1]'))}`)).error, 'corrupt');
  assert.equal((await decodeLink(`#cfg=1j${toB64(new TextEncoder().encode('{"v":9}'))}`)).error, 'newer');
  // an inflate bomb: 1 MB of spaces compresses to a short link
  const bomb = new Uint8Array(1 << 20).fill(32);
  const z = new Uint8Array(await new Response(new Blob([bomb]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  assert.ok(toB64(z).length < MAX_LINK);
  assert.equal((await decodeLink(`#cfg=1z${toB64(z)}`)).error, 'too-large');
  // too long to share: random text does not compress
  let seed = 9;
  const noise = () => String.fromCharCode(33 + ((seed = (seed * 48271) % 2147483647) % 90));
  const big = { ...emptyLink(), macros: Array.from({ length: 10 }, (_, i) => ({ ...blankMacro([]), id: `m${i}`, name: 'n', text: Array.from({ length: 1000 }, noise).join('') })) };
  const tooLong = await encodeLink(big);
  assert.equal(tooLong.error, 'too-long');
  assert.ok('length' in tooLong && tooLong.length > MAX_LINK);
  // bad parts are named and left out; received data has no place in it
  const raw = { v: 1, e: 'toaster', l: [{ name: 'x', format: 'csv', capture: { kind: 'regex', pattern: '(' } }, { name: 'ok', format: 'text' }], m: [{ id: 'a', text: 'hi' }, 5], c: 'red', p: { ids: { usbVendorId: -1 } }, data: ['secret line'] };
  const d = await decodeLink(`#cfg=1j${toB64(new TextEncoder().encode(JSON.stringify(raw)))}`);
  assert.ok(d.setup);
  assert.deepEqual(d.problems.map((p) => `${p.part}:${p.code}`).sort(), ['colours:shape', 'loggers:regex', 'macros:shape', 'profiles:shape', 'sources:unknown']);
  assert.deepEqual(d.setup.loggers.map((l) => l.name), ['ok']);
  assert.equal(d.setup.macros.length, 1);
  assert.ok(!('data' in d.setup));
  assert.equal(linkValue('#a=1&cfg=xy&b'), 'xy');
  assert.equal(withLink('#a=1&cfg=xy&b', null), '#a=1&b');
  assert.equal(withLink('#cfg=xy', null), '');
});

test('link: the summary shown before anything runs', () => {
  const s = labSetup();
  s.macros[0] = { ...s.macros[0], onConnect: true };
  s.profile = { ...linkProfileOf(defaultProfile({ usbVendorId: 1 })), name: '', connectCommands: ['reset'] };
  const sum = linkSummary(s);
  assert.equal(sum.example, 'lab-board');
  assert.equal(sum.port, 'port');
  assert.deepEqual(sum.loggers, ['temperature']);
  assert.deepEqual(sum.autoStart, ['temperature']);
  assert.deepEqual(sum.onConnect, ['reset', s.macros[0].text]);
  assert.equal(sum.repeating, 1);
});

test('undo: entries, joining, limits', () => {
  let t = 0;
  const h = new UndoHistory(3, () => t);
  let state = 0;
  const set = (v: number, key: string | null = null) => {
    const before = state;
    state = v;
    h.push({ label: `to ${v}`, undo: () => (state = before), redo: () => (state = v) }, key);
  };
  let calls = 0;
  const off = h.subscribe(() => calls++);
  set(1);
  set(2, 'font');
  t += COALESCE_MS / 2;
  set(3, 'font');
  t += COALESCE_MS / 2;
  set(4, 'font');
  assert.equal(h.undoLabel, 'to 4');
  assert.equal(h.undo(), 'to 4');
  assert.equal(state, 1);
  assert.equal(h.redo(), 'to 4');
  assert.equal(state, 4);
  // after an undo and redo the entry no longer joins
  set(5, 'font');
  assert.equal(h.undo(), 'to 5');
  assert.equal(state, 4);
  // a new change drops the redo
  set(6);
  assert.equal(h.canRedo, false);
  t += COALESCE_MS * 2;
  set(7, 'font');
  set(8, 'font');
  h.seal();
  set(9, 'font');
  // the limit keeps the newest 3
  assert.equal(h.undo(), 'to 9');
  assert.equal(h.undo(), 'to 8');
  assert.equal(h.undo(), 'to 6');
  assert.equal(h.undo(), null);
  assert.equal(state, 4);
  // a push while undoing is not recorded
  h.clear();
  h.push({ label: 'nested', undo: () => h.push({ label: 'inner', undo() {}, redo() {} }), redo() {} });
  h.undo();
  assert.equal(h.canUndo, false);
  assert.equal(h.redoLabel, 'nested');
  off();
  const c = calls;
  set(10);
  assert.equal(calls, c);
});

test('undo: the settings hub plugs in', () => {
  const kept = new Map<string, string>();
  const hub = new SettingsHub({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) });
  let t = 0;
  const h = new UndoHistory(200, () => t);
  const detach = attachHub(h, hub);
  const font0 = hub.get().view.fontSize;
  hub.set('view', { fontSize: 14 }, 'Font size 14 px');
  hub.set('view', { fontSize: 15 }, 'Font size 15 px');
  hub.set('view', { time: 'relative' }, 'Time: relative');
  assert.equal(h.undo(), 'Time: relative');
  assert.equal(hub.get().view.time, 'absolute');
  assert.equal(h.undo(), 'Font size 15 px');
  assert.equal(hub.get().view.fontSize, font0);
  assert.equal(h.canUndo, false);
  h.redo();
  assert.equal(hub.get().view.fontSize, 15);
  assert.equal(JSON.parse(kept.get('serial.view')!).fontSize, 15);
  detach();
  t += 5000;
  hub.set('view', { fontSize: 16 }, 'x');
  assert.equal(h.undoLabel, 'Font size 15 px');
});
