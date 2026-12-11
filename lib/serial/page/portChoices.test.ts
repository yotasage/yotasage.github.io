// U2b (R14, R15, D395, D397): the logger editor's Port field lists the open ports, the kept profiles and the examples,
// each by D130's key once, a kept profile's key being the key its port has when it opens.
import test from 'node:test';
import assert from 'node:assert/strict';

import { defaultChoice, portChoices, profileKey } from './portChoices';
import { portKey } from './readingSettings';

const PICO = { usbVendorId: 0x2e8a, usbProductId: 0x000f };
const name = (id: string) => `Example ${id}`;

test('open ports, then kept profiles not open, then examples not open; saved logs left out', () => {
  const sources = [
    { kind: 'device', name: 'lab', device: 'lab-board' },
    { kind: 'file', name: 'A0.CSV', file: 'A0.CSV' },
    { kind: 'port', name: 'My Pico', usb: { vendorId: 0x2e8a, productId: 0x000f } },
  ];
  const profiles = [{ ids: PICO, name: 'My Pico' }, { ids: { usbVendorId: 0x0403, usbProductId: 0x6001 }, name: '' }];
  const c = portChoices(sources, profiles, ['lab-board', 'weather-station'], name);
  assert.deepEqual(c.map((x) => [x.group, x.key, x.name]), [
    ['open', 'device:lab-board', 'Example lab-board'],
    ['open', 'usb:2e8a-000f', 'My Pico'],
    ['kept', 'usb:0403-6001', 'FTDI FT232R'],
    ['example', 'device:weather-station', 'Example weather-station'],
  ]);
  assert.equal(defaultChoice(c)?.key, 'device:lab-board');
});

test('a profile\'s key is the key of its port when it opens', () => {
  assert.equal(profileKey(PICO), portKey({ kind: 'port', usb: { vendorId: 0x2e8a, productId: 0x000f } }));
  assert.equal(profileKey({ bluetoothServiceClassId: 'abc' }), portKey({ kind: 'port' }));
});

test('the logger\'s own port when it is none of them comes first; the default with nothing open', () => {
  const c = portChoices([], [{ ids: PICO, name: '' }], ['lab-board'], name, { key: 'file:A0.CSV', name: 'A0.CSV' });
  assert.deepEqual(c.map((x) => x.group), ['other', 'kept', 'example']);
  assert.equal(defaultChoice(c)?.key, 'usb:2e8a-000f');
  assert.equal(defaultChoice(portChoices([], [], ['lab-board'], name))?.key, 'device:lab-board');
  assert.equal(defaultChoice([]), null);
});
