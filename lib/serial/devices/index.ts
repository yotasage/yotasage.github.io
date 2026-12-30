// The built-in simulated devices (examples.md): program, line end, seed, USB IDs, default port settings, and what each
// opens with (loggers, tiles, colour rules, macros, view filters) as plain data. Loggers are built in S3 and the page
// in S5; those steps read these descriptions and may refine their types.
//
// USB IDs: vendor 0x1209 (pid.codes, the shared vendor ID of open hardware) with product IDs made up for the
// simulation (0x5E01…0x5E07); the port layer names them as simulated devices.

import type { StepsListCapture } from '../../logging/page/captureList';
import { bootingGadget } from './bootingGadget';
import { commandConsole } from './commandConsole';
import type { DeviceProgram } from './contract';
import { fireHose } from './fireHose';
import { flakySensor } from './flakySensor';
import { gpsReceiver } from './gpsReceiver';
import { labBoard } from './labBoard';
import { weatherStation } from './weatherStation';

export type DeviceId = 'lab-board' | 'weather-station' | 'gps-receiver' | 'booting-gadget' | 'command-console' | 'flaky-sensor' | 'fire-hose';

export interface PortSettings {
  baudRate: number;
  dataBits: 7 | 8;
  stopBits: 1 | 2;
  parity: 'none' | 'even' | 'odd';
  flowControl: 'none' | 'hardware';
}

/** A logger a device opens with (S3 builds loggers). Patterns are JavaScript regular expression sources. */
export interface LoggerPreset {
  name: string;
  /** `csv`: one row per matching line with `columns`; `text`: the lines as they are. */
  format: 'csv' | 'text';
  /** Only lines matching this are logged (all lines when absent). */
  include?: string;
  /** Lines matching this are not logged. */
  exclude?: string;
  /** For CSV: the rule whose named groups fill the columns. */
  rule?: string;
  /** For CSV: `time` (the PC's receive time), `deviceTime`, or a named group of `rule`. */
  columns?: readonly string[];
  /**
   * V5a (D623): the values of `rule` as captures made of steps (feedback-2.md R26), one per named group in `columns`'
   * order, with the unit the device's tiles give it: what V5b seeds the captures list with in place of `rule`
   * (`{ id: newCaptureId(list), ...capture }`). devices.test.ts checks that they give the same values as `rule` on the
   * device's own lines.
   */
  captures?: readonly Omit<StepsListCapture, 'id'>[];
  /** `open`: logging starts with the port; `manual`: set up but off until started. */
  starts: 'open' | 'manual';
}

export type TilePreset =
  | { kind: 'value'; label: string; logger: string; capture: string; unit?: string }
  | { kind: 'counter'; label: string; counts: 'lines' | 'bytes' };

export interface ColourRulePreset {
  pattern: string;
  style: 'error' | 'warn' | 'ok' | 'note';
}

export interface MacroPreset {
  label: string;
  text: string;
  /** Sends again every this many milliseconds once started. */
  repeatMs?: number;
}

export interface DeviceEntry {
  id: DeviceId;
  name: string;
  /** One sentence for the card. */
  summary: string;
  program: DeviceProgram;
  lineEnd: '\n' | '\r\n';
  seed: number;
  usb: { vendorId: number; productId: number };
  settings: PortSettings;
  loggers: readonly LoggerPreset[];
  tiles: readonly TilePreset[];
  colourRules: readonly ColourRulePreset[];
  macros: readonly MacroPreset[];
  /** Lines matching these are hidden in the view (not in the loggers). */
  viewExclude: readonly string[];
  /** A rule whose groups `h`, `m`, `s` give the device's own time on a line (D8). */
  deviceTime?: string;
}

const VENDOR = 0x1209;
const NUM = '-?\\d+(?:\\.\\d+)?';
const s8n1 = (baudRate: number): PortSettings => ({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
const weatherRule = `temp=(?<temp>${NUM}),hum=(?<hum>${NUM}),press=(?<press>${NUM})`;
const weatherTiles: readonly TilePreset[] = [
  { kind: 'value', label: 'temp', logger: 'weather', capture: 'temp', unit: '°C' },
  { kind: 'value', label: 'hum', logger: 'weather', capture: 'hum', unit: '%' },
  { kind: 'value', label: 'press', logger: 'weather', capture: 'press', unit: 'hPa' },
];
/** The word after `label=`, read as a number (V5a, D623). */
const wordNumber = (label: string, name: string, unit?: string): Omit<StepsListCapture, 'id'> => ({
  kind: 'steps',
  steps: [{ kind: 'wordAfter', text: `${label}=` }, { kind: 'read', as: 'number' }],
  name,
  ...(unit ? { unit } : {}),
});
/** Field `n` of a `$GPGGA` sentence (V5a, D623). */
const ggaField = (n: number, name: string, as: 'number' | 'text' | 'integer' | 'digits'): Omit<StepsListCapture, 'id'> => ({
  kind: 'steps',
  steps: [{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n, sep: ',' }, as === 'digits' ? { kind: 'read', as, digits: 1 } : { kind: 'read', as }],
  name,
});
const weatherLogger: LoggerPreset = {
  name: 'weather',
  format: 'csv',
  rule: weatherRule,
  columns: ['time', 'temp', 'hum', 'press'],
  captures: [wordNumber('temp', 'temp', '°C'), wordNumber('hum', 'hum', '%'), wordNumber('press', 'press', 'hPa')],
  starts: 'open',
};

export const DEVICES: readonly DeviceEntry[] = [
  {
    id: 'lab-board',
    name: 'Lab board with a temperature sensor',
    summary: 'A help text on connect, then a status line every second with a warming sensor; answers commands.',
    program: labBoard,
    lineEnd: '\r\n',
    seed: 1,
    usb: { vendorId: VENDOR, productId: 0x5e01 },
    settings: s8n1(115200),
    loggers: [
      {
        name: 'temperature',
        format: 'csv',
        rule: `T1 (?<temp>${NUM}) C`,
        columns: ['time', 'temp'],
        // compiles to `rule` itself (steps.test.ts)
        captures: [{ kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' }],
        starts: 'open',
      },
    ],
    tiles: [{ kind: 'value', label: 'T1', logger: 'temperature', capture: 'temp', unit: '°C' }],
    colourRules: [{ pattern: 'not ready', style: 'warn' }],
    macros: [],
    viewExclude: [],
    deviceTime: '(?<h>\\d+):(?<m>\\d\\d):(?<s>\\d\\d) since start',
  },
  {
    id: 'weather-station',
    name: 'Weather station',
    summary: 'Temperature, humidity and pressure every 2 s.',
    program: weatherStation,
    lineEnd: '\n',
    seed: 2,
    usb: { vendorId: VENDOR, productId: 0x5e02 },
    settings: s8n1(9600),
    loggers: [weatherLogger],
    tiles: weatherTiles,
    colourRules: [],
    macros: [],
    viewExclude: [],
  },
  {
    id: 'gps-receiver',
    name: 'GPS receiver',
    summary: 'NMEA sentences once a second; a position fix after 20 s.',
    program: gpsReceiver,
    lineEnd: '\r\n',
    seed: 3,
    usb: { vendorId: VENDOR, productId: 0x5e03 },
    settings: s8n1(9600),
    loggers: [
      {
        name: 'position',
        format: 'csv',
        include: '^\\$GPGGA',
        rule: '^\\$GPGGA,[^,]*,(?<lat>[^,]*),(?<ns>[NS]?),(?<lon>[^,]*),(?<ew>[EW]?),(?<fix>\\d),(?<sats>\\d+)',
        columns: ['time', 'lat', 'ns', 'lon', 'ew', 'fix', 'sats'],
        captures: [ggaField(3, 'lat', 'number'), ggaField(4, 'ns', 'text'), ggaField(5, 'lon', 'number'), ggaField(6, 'ew', 'text'), ggaField(7, 'fix', 'digits'), ggaField(8, 'sats', 'integer')],
        starts: 'open',
      },
      { name: 'all', format: 'text', starts: 'open' },
    ],
    tiles: [],
    colourRules: [],
    macros: [],
    viewExclude: ['^\\$GPGSV'],
  },
  {
    id: 'booting-gadget',
    name: 'Booting gadget',
    summary: 'A coloured boot log, a progress bar, then a prompt that answers help, version and reboot.',
    program: bootingGadget,
    lineEnd: '\r\n',
    seed: 4,
    usb: { vendorId: VENDOR, productId: 0x5e04 },
    settings: s8n1(115200),
    loggers: [{ name: 'errors', format: 'text', include: 'ERROR|WARN', starts: 'open' }],
    tiles: [],
    colourRules: [
      { pattern: 'ERROR', style: 'error' },
      { pattern: 'WARN', style: 'warn' },
    ],
    macros: [],
    viewExclude: [],
  },
  {
    id: 'command-console',
    name: 'Command console',
    summary: 'Silent until spoken to; answers help, get, set, ping and echo.',
    program: commandConsole,
    lineEnd: '\n',
    seed: 5,
    usb: { vendorId: VENDOR, productId: 0x5e05 },
    settings: s8n1(115200),
    loggers: [],
    tiles: [],
    colourRules: [{ pattern: '^ERR', style: 'error' }],
    macros: [
      { label: 'ping', text: 'ping' },
      { label: 'get all', text: 'get all' },
      { label: 'ping every second', text: 'ping', repeatMs: 1000 },
    ],
    viewExclude: [],
  },
  {
    id: 'flaky-sensor',
    name: 'Flaky sensor',
    summary: 'Like the weather station, but it drops off the bus for a few seconds about once a minute.',
    program: flakySensor,
    lineEnd: '\n',
    seed: 6,
    usb: { vendorId: VENDOR, productId: 0x5e06 },
    settings: s8n1(9600),
    loggers: [weatherLogger],
    tiles: weatherTiles,
    colourRules: [],
    macros: [],
    viewExclude: [],
  },
  {
    id: 'fire-hose',
    name: 'Fire hose',
    summary: '15 000 numbered lines a second (1 MB/s), to show that nothing is lost.',
    program: fireHose,
    lineEnd: '\n',
    seed: 7,
    usb: { vendorId: VENDOR, productId: 0x5e07 },
    // USB serial ignores the baud rate; at 8N1 a real UART would need 10 Mbaud for 1 MB/s.
    settings: s8n1(12_000_000),
    loggers: [{ name: 'raw', format: 'text', starts: 'manual' }],
    tiles: [{ kind: 'counter', label: 'lines', counts: 'lines' }],
    colourRules: [],
    macros: [],
    viewExclude: [],
  },
];

export function deviceById(id: string): DeviceEntry | undefined {
  return DEVICES.find((d) => d.id === id);
}

export { run } from './run';
export type { DeviceRun, RunEvent, RunOptions, RunResult } from './run';
export { realClock, VirtualClock } from './clock';
export type { Clock } from './clock';
export type { Device, DeviceProgram, Random, SignalName, SignalState } from './contract';
export { DeviceStopped } from './contract';
export { createRandom } from './random';
