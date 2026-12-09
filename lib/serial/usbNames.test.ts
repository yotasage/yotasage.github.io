import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from './devices/index';
import { portLabel, usbName } from './usbNames';

test('usbnames: chips and boards by their IDs', () => {
  assert.equal(usbName(0x0403, 0x6001), 'FTDI FT232R');
  assert.equal(usbName(0x10c4, 0xea60), 'Silicon Labs CP210x');
  assert.equal(usbName(0x1a86, 0x7523), 'WCH CH340');
  assert.equal(usbName(0x1a86, 0x55d4), 'WCH CH9102');
  assert.equal(usbName(0x067b, 0x2303), 'Prolific PL2303');
  assert.equal(usbName(0x2e8a, 0x0009), 'Raspberry Pi Pico 2 (RP2350)');
  assert.equal(usbName(0x2e8a, 0x000a), 'Raspberry Pi Pico (RP2040)');
  assert.equal(usbName(0x2341, 0x0043), 'Arduino Uno R3');
  assert.equal(usbName(0x303a, 0x1001), 'Espressif ESP32 USB Serial/JTAG (S3, C3, C6, H2)');
  assert.equal(usbName(0x0483, 0x5740), 'STM32 Virtual COM Port');
  assert.equal(usbName(0x16c0, 0x0483), 'Teensy');
  assert.equal(usbName(0x239a, 0x80f4), 'Adafruit device');
  assert.equal(usbName(0x0403, 0x9999), 'FTDI device');
  assert.equal(usbName(0xffff, 0x0001), null);
  assert.equal(usbName(undefined, undefined), null);
});

test('usbnames: shared vendor IDs and the simulated devices are never named from the table', () => {
  assert.equal(usbName(0x16c0, 0x05dc), null);
  assert.equal(usbName(0x1d50, 0x1234), null);
  for (const d of DEVICES) {
    assert.equal(usbName(d.usb.vendorId, d.usb.productId), null, d.id);
    const ids = { usbVendorId: d.usb.vendorId, usbProductId: d.usb.productId };
    assert.equal(portLabel(ids, '', d.name), d.name);
    assert.equal(portLabel(ids), `USB 1209:${d.usb.productId.toString(16).padStart(4, '0')}`);
  }
  assert.equal(portLabel({ usbVendorId: 0x2e8a, usbProductId: 9 }, '  Bench  '), 'Bench');
  assert.equal(portLabel({ bluetoothServiceClassId: '0x1101' }), 'Bluetooth serial port');
  assert.equal(portLabel({}), 'Serial port');
});
