import test from 'node:test';
import assert from 'node:assert/strict';

import { checkProfile, connectBytes, defaultProfile, MAX_PROFILES, profileFor, readProfiles, sameAsKey, toReopen, upsertProfile, writeProfiles } from './profiles';

const PICO = { usbVendorId: 0x2e8a, usbProductId: 0x0009 };
const FTDI = { usbVendorId: 0x0403, usbProductId: 0x6001 };

test('profiles: defaults, round trip and the checked form', () => {
  const p = { ...defaultProfile(PICO, 5), name: ' Bench Pico ', connectCommands: ['status'], lineEnd: 'crlf' as const, openCount: 1 };
  const list = upsertProfile([], p, 10);
  assert.equal(list[0].name, 'Bench Pico');
  assert.equal(list[0].id, 'usb:2e8a:0009');
  const back = readProfiles(writeProfiles(list));
  assert.deepEqual(back, list);
  assert.deepEqual([...connectBytes(back[0])[0]], [...new TextEncoder().encode('status\r\n')]);
  // a damaged or hand-edited value
  assert.deepEqual(readProfiles('{'), []);
  assert.deepEqual(readProfiles('{"ports": 3}'), []);
  const bad = checkProfile({
    ids: { usbVendorId: 0x2e8a, usbProductId: 70000 }, name: 7, settings: { baudRate: -5, dataBits: 9, stopBits: 2, parity: 'odd' }, dtr: 0,
    pacing: { charDelay: 'x', lineDelay: 20 }, lineEnd: 'lfcr', connectCommands: ['a', 3, 'x'.repeat(5000)], connectDelay: Infinity, openCount: 99, updated: -1,
  });
  assert.ok(bad);
  assert.deepEqual(bad.ids, { usbVendorId: 0x2e8a });
  assert.deepEqual(bad.settings, { baudRate: 115200, dataBits: 8, stopBits: 2, parity: 'odd', flowControl: 'none' });
  assert.equal(bad.name, '');
  assert.equal(bad.dtr, true);
  assert.deepEqual(bad.pacing, { charDelay: 0, lineDelay: 20 });
  assert.equal(bad.lineEnd, 'lf');
  assert.deepEqual(bad.connectCommands.map((c) => c.length), [1, 1024]);
  assert.equal(bad.connectDelay, 0);
  assert.equal(bad.openCount, 16);
  assert.equal(checkProfile({ ids: {} }), null);
  assert.equal(checkProfile(null), null);
  assert.equal(checkProfile({ ids: { bluetoothServiceClassId: '0x1101' } })?.id, 'bt:0x1101');
});

test('profiles: one per device, newest kept, capped; reopen entries', () => {
  const a = { ...defaultProfile(PICO, 1), name: 'old' };
  const b = { ...defaultProfile(PICO, 2), name: 'new' };
  assert.deepEqual(readProfiles(JSON.stringify({ v: 1, ports: [b, a] })).map((p) => p.name), ['new']);
  let list = [] as ReturnType<typeof readProfiles>;
  for (let i = 0; i < MAX_PROFILES + 5; i++) list = upsertProfile(list, defaultProfile({ usbVendorId: 1, usbProductId: i }), i);
  assert.equal(list.length, MAX_PROFILES);
  assert.equal(list[0].ids.usbProductId, MAX_PROFILES + 4);
  assert.equal(profileFor(list, FTDI).name, '');
  const two = { ...defaultProfile(PICO), openCount: 2 };
  const off = { ...defaultProfile(FTDI), openCount: 1, reopen: false };
  assert.equal(toReopen([two, off]).length, 2);
  assert.equal(sameAsKey(two), sameAsKey({ ...two, name: 'x' }));
  assert.notEqual(sameAsKey(two), sameAsKey({ ...two, settings: { ...two.settings, baudRate: 9600 } }));
});
