// Friendly names for serial ports by USB vendor and product (architecture §4): the browser gives no COM name and no
// serial number, so a port is shown by what its IDs say (from the public USB ID lists and the vendors' own tables) and
// by the name the visitor gives it. Shared vendor IDs (pid.codes 0x1209, OpenMoko 0x1D50, Van Ooijen 0x16C0) name
// only the products listed here, so an unknown device under them is never named after someone else's. The simulated
// devices use 0x1209 too: they are named from their own definitions (`portLabel`'s `simulated`), never from here.

import { hex4, type PortIds } from './portRules';

/** Vendors: their name, or null for a shared ID that says nothing on its own. */
const VENDORS: ReadonlyMap<number, string | null> = new Map([
  [0x0403, 'FTDI'],
  [0x10c4, 'Silicon Labs'],
  [0x1a86, 'WCH'],
  [0x067b, 'Prolific'],
  [0x2e8a, 'Raspberry Pi'],
  [0x2341, 'Arduino'],
  [0x2a03, 'Arduino'],
  [0x303a, 'Espressif'],
  [0x0483, 'STMicroelectronics'],
  [0x239a, 'Adafruit'],
  [0x1b4f, 'SparkFun'],
  [0x2886, 'Seeed Studio'],
  [0x1366, 'SEGGER J-Link'],
  [0x0d28, 'Arm DAPLink'],
  [0x1915, 'Nordic Semiconductor'],
  [0x04d8, 'Microchip'],
  [0x1fc9, 'NXP'],
  [0x1546, 'u-blox'],
  [0x0525, 'Linux USB gadget'],
  [0x16c0, null],
  [0x1209, null],
  [0x1d50, null],
]);

/** Products by `vendor << 16 | product`. */
const PRODUCTS: ReadonlyMap<number, string> = new Map(
  (
    [
      // FTDI
      [0x0403, 0x6001, 'FTDI FT232R'],
      [0x0403, 0x6010, 'FTDI FT2232'],
      [0x0403, 0x6011, 'FTDI FT4232H'],
      [0x0403, 0x6014, 'FTDI FT232H'],
      [0x0403, 0x6015, 'FTDI FT-X (FT230X/FT231X)'],
      // Silicon Labs
      [0x10c4, 0xea60, 'Silicon Labs CP210x'],
      [0x10c4, 0xea70, 'Silicon Labs CP2105'],
      [0x10c4, 0xea71, 'Silicon Labs CP2108'],
      // WCH
      [0x1a86, 0x7523, 'WCH CH340'],
      [0x1a86, 0x7522, 'WCH CH340K'],
      [0x1a86, 0x5523, 'WCH CH341'],
      [0x1a86, 0x55d2, 'WCH CH342'],
      [0x1a86, 0x55d3, 'WCH CH343'],
      [0x1a86, 0x55d4, 'WCH CH9102'],
      // Prolific
      [0x067b, 0x2303, 'Prolific PL2303'],
      [0x067b, 0x23a3, 'Prolific PL2303GC'],
      [0x067b, 0x23b3, 'Prolific PL2303GB'],
      [0x067b, 0x23c3, 'Prolific PL2303GT'],
      [0x067b, 0x23d3, 'Prolific PL2303GL'],
      [0x067b, 0x23e3, 'Prolific PL2303GE'],
      [0x067b, 0x23f3, 'Prolific PL2303GS'],
      // Raspberry Pi
      [0x2e8a, 0x0004, 'Raspberry Pi Picoprobe'],
      [0x2e8a, 0x0005, 'Raspberry Pi Pico (MicroPython)'],
      [0x2e8a, 0x0009, 'Raspberry Pi Pico 2 (RP2350)'],
      [0x2e8a, 0x000a, 'Raspberry Pi Pico (RP2040)'],
      [0x2e8a, 0x000c, 'Raspberry Pi Debug Probe'],
      // Arduino
      [0x2341, 0x0001, 'Arduino Uno'],
      [0x2341, 0x0043, 'Arduino Uno R3'],
      [0x2a03, 0x0043, 'Arduino Uno R3'],
      [0x2341, 0x0010, 'Arduino Mega 2560'],
      [0x2341, 0x0042, 'Arduino Mega 2560 R3'],
      [0x2341, 0x8036, 'Arduino Leonardo'],
      [0x2341, 0x8037, 'Arduino Micro'],
      [0x2341, 0x8057, 'Arduino Nano 33 IoT'],
      [0x2341, 0x805a, 'Arduino Nano 33 BLE'],
      [0x2341, 0x0069, 'Arduino UNO R4 Minima'],
      [0x2341, 0x1002, 'Arduino UNO R4 WiFi'],
      // Espressif native USB
      [0x303a, 0x0002, 'Espressif ESP32-S2 (native USB)'],
      [0x303a, 0x1001, 'Espressif ESP32 USB Serial/JTAG (S3, C3, C6, H2)'],
      // STMicroelectronics
      [0x0483, 0x5740, 'STM32 Virtual COM Port'],
      [0x0483, 0x374b, 'ST-LINK/V2-1'],
      [0x0483, 0x3752, 'ST-LINK/V2-1'],
      [0x0483, 0x374e, 'STLINK-V3'],
      [0x0483, 0x374f, 'STLINK-V3'],
      [0x0483, 0x3753, 'STLINK-V3'],
      // Others
      [0x0d28, 0x0204, 'Arm DAPLink (micro:bit, mbed)'],
      [0x04d8, 0x00dd, 'Microchip MCP2221'],
      [0x04d8, 0x00df, 'Microchip MCP2200'],
      [0x0525, 0xa4a7, 'Linux USB gadget serial'],
      [0x16c0, 0x0483, 'Teensy'],
      [0x1d50, 0x6018, 'Black Magic Probe'],
    ] as const
  ).map(([v, p, name]) => [((v << 16) | p) >>> 0, name]),
);

/** What the IDs say: the product's name, else the vendor's name with "device", else null. */
export function usbName(vendorId: number | undefined, productId: number | undefined): string | null {
  if (vendorId === undefined) return null;
  if (productId !== undefined) {
    const p = PRODUCTS.get(((vendorId << 16) | productId) >>> 0);
    if (p !== undefined) return p;
  }
  const v = VENDORS.get(vendorId);
  return v ? `${v} device` : null;
}

/**
 * The label of a port: the visitor's name, else the simulated device's own name, else `usbName`, else the IDs
 * (`USB 1234:abcd`), a Bluetooth port, or "Serial port".
 */
export function portLabel(ids: PortIds, given = '', simulated?: string): string {
  if (given.trim()) return given.trim();
  if (simulated) return simulated;
  const n = usbName(ids.usbVendorId, ids.usbProductId);
  if (n) return n;
  if (ids.usbVendorId !== undefined) return `USB ${hex4(ids.usbVendorId)}:${ids.usbProductId === undefined ? '????' : hex4(ids.usbProductId)}`;
  if (ids.bluetoothServiceClassId !== undefined) return 'Bluetooth serial port';
  return 'Serial port';
}
