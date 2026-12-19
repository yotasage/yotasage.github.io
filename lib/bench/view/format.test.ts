import test from 'node:test';
import assert from 'node:assert/strict';

import { FixedFormat, fmtQuantity, fmtReading, magnitude, prefixFor, ReadingFormat, readingWidth, shiftPoint, unitOf } from './format';
import { sensorLine, sensorMarks, sensorNoteKey, sensorSoftSub } from './sensorView';
import { SENSOR_END_NOTE, SENSOR_START_NOTE } from '../drivers/hmc8012sensor';

// Every expectation below was written by hand from the rule (the base-unit text with the point moved), not
// computed by the code under test. S is the no-break space that holds the sign's place.
const S = ' ';

test('unitOf: the meter functions the driver can report', () => {
  const table: [string, string][] = [
    ['VOLT', 'V'], ['VOLT:AC', 'V'], ['CURR', 'A'], ['CURR:AC', 'A'], ['RES', 'Ω'], ['FRES', 'Ω'], ['CONT', 'Ω'],
    ['DIOD', 'V'], ['FREQ', 'Hz'], ['CAP', 'F'], ['SENS', '°C'], ['TEMP', '°C'], ['volt', 'V'], ['XYZ', ''],
  ];
  for (const [func, unit] of table) assert.equal(unitOf(func), unit, func);
});

test('shiftPoint moves the point and keeps every digit', () => {
  const table: [string, number, string][] = [
    ['0.47999700', -3, '479.99700'],
    ['0.00048010', -3, '0.48010'],
    ['0.0107', -3, '10.7'],
    ['0.330', -3, '330'],
    ['0.000', -3, '0'],
    ['12.5000000', -3, '12500.0000'],
    ['0.0000000047000000', -9, '4.7000000'],
    ['0.000012300', -6, '12.300'],
    ['1234.5000', 3, '1.2345000'],
    ['560.12', 3, '0.56012'],
    ['12345678', 6, '12.345678'],
    ['5', 3, '0.005'],
    ['1.25', 0, '1.25'],
  ];
  for (const [text, e, want] of table) assert.equal(shiftPoint(text, e), want, `${text} e${e}`);
});

test('magnitude is right at the powers of ten', () => {
  const table: [number, number][] = [[1000, 3], [999.9, 2], [1, 0], [0.4, -1], [0.001, -3], [5e-9, -9], [1e-9, -9], [4e7, 7], [0.02, -2]];
  for (const [x, m] of table) assert.equal(magnitude(x), m, String(x));
});

test('prefixFor: within the unit\'s span', () => {
  const table: [number, string, number][] = [
    [0.4, 'V', -3], [4, 'V', 0], [1000, 'V', 0], [1, 'V', 0], [0.999, 'V', -3], [2e-5, 'V', -6],
    [0.02, 'A', -3], [10, 'A', 0], [400, 'Ω', 0], [4000, 'Ω', 3], [4e7, 'Ω', 6], [2.5e8, 'Ω', 6], [1e9, 'Ω', 9],
    [5e-9, 'F', -9], [5e-4, 'F', -6], [1e-13, 'F', -12], [1234, 'Hz', 3], [1e5, '°C', 0], [0.01, '°C', 0], [0.01, '', 0],
  ];
  for (const [a, unit, e] of table) assert.equal(prefixFor(a, unit), e, `${a} ${unit}`);
});

test('ReadingFormat with prefixes: the prefix is the range\'s, the digits the base text\'s', () => {
  // [unit, range, value, text, unit shown, width in characters]
  const table: [string, number, number, string, string, number][] = [
    ['V', 0.4, 0.479997, `${S}479.99700`, 'mV', 10],
    ['V', 0.4, -0.0004801, '-0.48010', 'mV', 10],
    ['V', 0.4, 0, `${S}0.00000`, 'mV', 10],
    ['V', 4, 1.2, `${S}1.2000000`, 'V', 10],
    ['V', 4, -3.9999999, '-3.9999999', 'V', 10],
    ['V', 40, 2.400012, `${S}2.400012`, 'V', 10],
    ['V', 40, -2.4, '-2.400000', 'V', 10],
    ['V', 40, 0.00048, `${S}0.000480`, 'V', 10],
    ['V', 400, 230.5, `${S}230.50000`, 'V', 10],
    ['V', 1000, 999.5, `${S}999.5000`, 'V', 10],
    ['A', 0.02, 0.0107, `${S}10.700000`, 'mA', 10],
    ['A', 0.2, -0.15, '-150.00000', 'mA', 10],
    ['A', 2, 1.5, `${S}1.5000000`, 'A', 10],
    ['A', 10, 9.25, `${S}9.250000`, 'A', 10],
    ['Ω', 400, 560.12, `${S}560.12000`, 'Ω', 10],
    ['Ω', 4000, 1234.5, `${S}1.2345000`, 'kΩ', 10],
    ['Ω', 40000, 12345.6, `${S}12.345600`, 'kΩ', 10],
    ['Ω', 400000, 123456, `${S}123.45600`, 'kΩ', 10],
    ['Ω', 4e6, 1234567, `${S}1.2345670`, 'MΩ', 10],
    ['Ω', 4e7, 12345678, `${S}12.345678`, 'MΩ', 10],
    ['F', 5e-9, 4.7e-9, `${S}4.7000000`, 'nF', 10],
    ['F', 5e-6, 1e-6, `${S}1.0000000`, 'µF', 10],
    ['F', 5e-4, 1.5e-4, `${S}150.00000`, 'µF', 10],
  ];
  for (const [unit, range, v, text, shown, width] of table) {
    const f = new ReadingFormat(unit, range, 'si');
    assert.equal(f.format(v), text, `${v} ${unit} on ${range}`);
    assert.equal(f.unit, shown, `unit on ${range} ${unit}`);
    assert.equal(f.width, width, `width on ${range} ${unit}`);
    assert.ok(f.format(v).length <= f.width, `fits: ${v} on ${range}`);
  }
});

test('ReadingFormat in base units is the reading as it was before the setting', () => {
  const table: [string, number | null, number, string][] = [
    ['V', 0.4, 0.479997, `${S}0.47999700`],
    ['V', 40, -2.4, '-2.400000'],
    ['V', 40, 0, `${S}0.000000`],
    ['Ω', 4000, 1234.5, `${S}1234.5000`],
    ['A', 0.02, 0.0107, `${S}0.010700000`],
    ['V', null, 0.6234567, `${S}0.6234567`],
  ];
  // A temperature (BL566) is written as the HMC8012's screen writes it: its own test below.
  for (const [unit, range, v, text] of table) {
    const f = new ReadingFormat(unit, range, 'base');
    assert.equal(f.format(v), text, `${v} ${unit} on ${range}`);
    assert.equal(f.unit, unit);
    assert.equal(f.format(v), fmtReading(v, range));
    assert.equal(f.width, readingWidth(range));
  }
});

test('ReadingFormat without a range: the prefix follows the value and does not flip at a boundary', () => {
  const f = new ReadingFormat('Hz', null, 'si');
  const steps: [number, string, string][] = [
    [1234.5678, `${S}1.234568`, 'kHz'],
    [990, `${S}0.9900000`, 'kHz'],
    [940, `${S}940.0000`, 'Hz'],
    [1020, `${S}1020.000`, 'Hz'],
    [1100, `${S}1.100000`, 'kHz'],
    [0, `${S}0.000000`, 'kHz'],
    [50, `${S}50.00000`, 'Hz'],
    [2500000, `${S}2.500000`, 'MHz'],
  ];
  for (const [v, text, unit] of steps) {
    assert.equal(f.format(v), text, String(v));
    assert.equal(f.unit, unit, String(v));
  }
  const d = new ReadingFormat('V', null, 'si');
  assert.equal(d.format(-0.6234567), '-623.4567');
  assert.equal(d.unit, 'mV');
  // A temperature takes no prefix, and the HMC8012 screen's one decimal for °C (BL566).
  const c = new ReadingFormat('°C', null, 'si');
  assert.equal(c.format(-0.25), '-0.3');
  assert.equal(c.unit, '°C');
  assert.equal(c.format(1234.5), `${S}1234.5`);
  assert.equal(c.unit, '°C');
});

test('ReadingFormat far over the range falls back to seven significant digits in the same unit', () => {
  const f = new ReadingFormat('V', 0.4, 'si');
  assert.equal(f.format(45), `${S}45000.00`);
  assert.equal(f.unit, 'mV');
});

test('FixedFormat: a supply\'s values as sent', () => {
  const v = new FixedFormat('V', 3, 'si');
  const a = new FixedFormat('A', 4, 'si');
  const vb = new FixedFormat('V', 3, 'base');
  const ab = new FixedFormat('A', 4, 'base');
  const volts: [string, string, string][] = [
    ['6.000E+00', '6.000 V', '6.000 V'],
    ['3.200E+01', '32.000 V', '32.000 V'],
    ['0.000E+00', '0.000 V', '0.000 V'],
    ['3.300E-01', '330 mV', '0.330 V'],
    ['-1.000E-03', '-1 mV', '-0.001 V'],
    ['', '', ''],
    ['OVER', 'OVER', 'OVER'],
  ];
  for (const [sent, si, base] of volts) {
    assert.equal(v.format(sent), si, sent);
    assert.equal(vb.format(sent), base, sent);
  }
  const amps: [string, string, string][] = [
    ['0.000E+00', '0.0000 A', '0.0000 A'],
    ['1.070E-02', '10.7 mA', '0.0107 A'],
    ['9.800E-01', '980.0 mA', '0.9800 A'],
    ['1.020E+00', '1020.0 mA', '1.0200 A'],
    ['1.100E+00', '1.1000 A', '1.1000 A'],
    ['9.700E-01', '0.9700 A', '0.9700 A'],
    ['9.000E-01', '900.0 mA', '0.9000 A'],
    ['0.000E+00', '0.0 mA', '0.0000 A'],
    ['1.000E-04', '0.1 mA', '0.0001 A'],
    ['5.0000E+00', '5.0000 A', '5.0000 A'],
  ];
  for (const [sent, si, base] of amps) {
    assert.equal(a.format(sent), si, sent);
    assert.equal(ab.format(sent), base, sent);
  }
});

test('fmtQuantity: settings said short', () => {
  const table: [number, string, string, string][] = [
    [0.4, 'V', '400 mV', '0.4 V'],
    [40, 'V', '40 V', '40 V'],
    [1000, 'V', '1000 V', '1000 V'],
    [0.02, 'A', '20 mA', '0.02 A'],
    [0.5, 'A', '500 mA', '0.5 A'],
    [4000, 'Ω', '4 kΩ', '4000 Ω'],
    [4e7, 'Ω', '40 MΩ', '40000000 Ω'],
    [5e-9, 'F', '5 nF', '5e-9 F'],
    [-0.00012, 'V', '-120 µV', '-0.00012 V'],
    [0, 'V', '0 V', '0 V'],
    [6, 'V', '6 V', '6 V'],
    [25, '°C', '25 °C', '25 °C'],
  ];
  for (const [v, unit, si, base] of table) {
    assert.equal(fmtQuantity(v, unit, 'si'), si, `${v} ${unit}`);
    assert.equal(fmtQuantity(v, unit, 'base'), base, `${v} ${unit}`);
  }
});

// ---- Step X5: the diagnostics view's entries and "Copy debug" (diag.ts) -----------------------------------------
// Here and not in a test file of its own: one more file takes the runner's command line past Windows' limit
// (notes-U4.md). The runner sets TZ=Europe/Oslo, so 13:03 UTC is 14:03 local in December.

import { csvCell, debugCsv, debugExport, debugFileName, DEFAULT_PARTS, filterEntries, fmtClock, fmtStamp, mergeEntries } from './diag';
import type { DebugReport, DiagEntry, DiagKind } from '../worker/protocol';

const T0 = Date.UTC(2026, 11, 15, 13, 3, 7, 512);
const entry = (seq: number, key: string, kind: DiagKind, o: Partial<DiagEntry> = {}): DiagEntry => ({
  seq, t: T0 + seq, key, kind, warning: ['missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen'].includes(kind), message: `m${seq}`, raw: '', command: null, ...o,
});

test('mergeEntries: appends, puts late or repeated entries in order once, keeps the newest, and keeps the list when nothing is new', () => {
  const a = [entry(1, 'A', 'connect'), entry(3, 'A', 'state')];
  assert.equal(mergeEntries(a, []), a);
  assert.deepEqual(mergeEntries(a, [entry(5, 'A', 'missed')]).map((e) => e.seq), [1, 3, 5]);
  assert.deepEqual(mergeEntries(a, [entry(2, 'A', 'fault'), entry(3, 'A', 'state'), entry(4, 'A', 'lost')]).map((e) => e.seq), [1, 2, 3, 4]);
  assert.deepEqual(mergeEntries(a, [entry(9, 'A', 'back'), entry(7, 'A', 'lost')], 3).map((e) => e.seq), [3, 7, 9]);
  const same = mergeEntries(a, [a[0]]);
  assert.equal(same, a);
});

test('filterEntries: one instrument or all, a kind or the warnings, text in any field or the kind\'s words, newest first', () => {
  const by = new Map<string, readonly DiagEntry[]>([
    ['HMC8012:A', [entry(1, 'HMC8012:A', 'connect'), entry(4, 'HMC8012:A', 'missed', { command: 'FETC?' }), entry(6, 'HMC8012:A', 'panel')]],
    ['HMC8042:B', [entry(2, 'HMC8042:B', 'connect'), entry(5, 'HMC8042:B', 'fault', { raw: 'An unknown system error has occurred.' })]],
  ]);
  const words = (k: DiagKind): string => (k === 'panel' ? 'Pause' : k);
  const seqs = (l: DiagEntry[]): number[] => l.map((e) => e.seq);
  assert.deepEqual(seqs(filterEntries(by, null, 'all', '', words)), [6, 5, 4, 2, 1]);
  assert.deepEqual(seqs(filterEntries(by, ['HMC8012:A'], 'all', '', words)), [6, 4, 1]);
  assert.deepEqual(seqs(filterEntries(by, null, 'warnings', '', words)), [5, 4]);
  assert.deepEqual(seqs(filterEntries(by, null, 'connect', '', words)), [2, 1]);
  assert.deepEqual(seqs(filterEntries(by, null, 'all', 'fetc', words)), [4]);
  assert.deepEqual(seqs(filterEntries(by, null, 'all', 'UNKNOWN system', words)), [5]);
  assert.deepEqual(seqs(filterEntries(by, null, 'all', 'pause', words)), [6]);
  assert.deepEqual(seqs(filterEntries(by, null, 'all', 'hmc8042 b', words)), [5, 2]);
  assert.deepEqual(seqs(filterEntries(by, ['HMC8042:B'], 'missed', '', words)), []);
});

test('fmtClock, fmtStamp and debugFileName: local time with milliseconds', () => {
  assert.equal(fmtClock(T0), '14:03:07.512');
  assert.equal(fmtClock(Date.UTC(2026, 11, 14, 23, 0, 0, 5)), '00:00:00.005');
  assert.equal(fmtStamp(T0), '2026-12-15 14:03:07.512 +01:00');
  assert.equal(debugFileName(T0, 'json'), 'bench-debug-20261215-140307.json');
  assert.equal(debugFileName(T0, 'csv'), 'bench-debug-20261215-140307.csv');
});

const REPORT = {
  kind: 'bench-debug', format: 1, protocol: 3, t: T0, iso: '2026-12-15T13:03:07.512Z', clock: { wall: T0, stamp: 10, offsetMs: T0 - 10 },
  session: { id: 's1', boot: 'ready', serial: true, simulated: true, armed: false, logging: true, logSince: T0 - 1000, runAll: true, busy: [], problems: [], files: [{ name: 'a.csv', size: 10 }] },
  ports: [{ id: 1, label: 'COM3' }],
  instruments: [{
    key: 'HMC8012:A', model: 'HMC8012', serial: 'A', firmware: '01.207', driver: 'hmc8012', simulated: true, port: 'COM3', usb: '0aad:0118', status: 'connected', reason: null,
    message: '', raw: '', since: T0 - 5000, lastSeen: T0, losses: 0, paused: false, state: null, reading: null,
    counters: { readings: 5, perSecond: 5, polls: 5, held: 0, missed: 1, faults: 0, relocks: 0, skipped: 0 }, latency: { lastMs: 2, maxMs: 9 }, driverStats: { pollHz: 10 }, link: null,
    logging: { on: true, file: 'a.csv', rows: 5, bytes: 100, fileRows: 5, fileBytes: 100, rowsPerSecond: 5, bytesPerHour: 1 },
    diagnostics: { since: T0 - 5000, counts: {}, dropped: 0, total: 3, warnings: 1, unseen: 1, last: 3, acked: 0,
      entries: [entry(1, 'HMC8012:A', 'connect'), entry(2, 'HMC8012:A', 'missed', { command: 'FETC?', raw: 'a "quoted", text' }), entry(3, 'HMC8012:A', 'state', { message: 'two\nlines' })] },
  }],
} as unknown as DebugReport;
const PAGE = { route: '/instruments/main', commit: 'abc1234', lastChanged: '2026-12-15', userAgent: 'UA', language: 'en', timeZone: 'Europe/Oslo',
  screen: { width: 1920, height: 1080, pixelRatio: 1 }, window: { width: 1280, height: 900 }, theme: 'light', settings: { v: 1 }, view: {} };

test('debugExport: only the parts chosen, the newest entries, never anything else', () => {
  const all = debugExport(REPORT, DEFAULT_PARTS, PAGE);
  assert.deepEqual(all.included, ['instruments', 'counters', 'diagnostics', 'session', 'page']);
  assert.deepEqual(Object.keys(all), ['kind', 'format', 'protocol', 't', 'iso', 'included', 'clock', 'session', 'ports', 'instruments', 'page']);
  const i0 = (all.instruments as Record<string, unknown>[])[0];
  assert.equal(i0.status, 'connected');
  assert.deepEqual((i0.counters as { missed: number }).missed, 1);
  assert.equal((i0.diagnostics as { shown: number }).shown, 3);

  const few = debugExport(REPORT, { ...DEFAULT_PARTS, instruments: false, counters: false, entries: 2, session: false, page: false }, PAGE);
  assert.deepEqual(Object.keys(few), ['kind', 'format', 'protocol', 't', 'iso', 'included', 'instruments']);
  const f0 = (few.instruments as Record<string, unknown>[])[0];
  assert.deepEqual(Object.keys(f0), ['key', 'model', 'serial', 'diagnostics']);
  assert.deepEqual((f0.diagnostics as { entries: DiagEntry[] }).entries.map((e) => e.seq), [2, 3]);

  const none = debugExport(REPORT, { instruments: false, counters: false, diagnostics: false, entries: 200, session: false, page: true }, PAGE);
  assert.deepEqual(Object.keys(none), ['kind', 'format', 'protocol', 't', 'iso', 'included', 'page']);
  assert.ok(!JSON.stringify(none).includes('a.csv'));
});

test('debugCsv: key,value rows of the state, an empty line, then the entries with their fields quoted', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(null), '');
  const csv = debugCsv(debugExport(REPORT, DEFAULT_PARTS, PAGE));
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'key,value');
  assert.ok(lines.includes('kind,bench-debug'));
  assert.ok(lines.includes('instruments.0.counters.missed,1'));
  assert.ok(lines.includes('session.files.0.name,a.csv'));
  assert.ok(!lines.some((l) => l.startsWith('instruments.0.diagnostics.entries')));
  const at = lines.indexOf('seq,time,instrument,kind,warning,message,command,raw');
  assert.equal(lines[at - 1], '');
  assert.equal(lines[at + 1], '1,2026-12-15T13:03:07.513Z,HMC8012:A,connect,0,m1,,');
  assert.equal(lines[at + 2], '2,2026-12-15T13:03:07.514Z,HMC8012:A,missed,1,m2,FETC?,"a ""quoted"", text"');
  // A line break inside a quoted field stays a bare \n; rows end in \r\n.
  assert.equal(lines[at + 3], '3,2026-12-15T13:03:07.515Z,HMC8012:A,state,0,"two\nlines",,');
  const noDiag = debugCsv(debugExport(REPORT, { ...DEFAULT_PARTS, diagnostics: false }, PAGE));
  assert.ok(!noDiag.includes('seq,time'));
});

test('G3 debugExport: the debug log\'s part (state and summary, never its lines) when ticked and a log was recorded', () => {
  const log = { on: true, categories: ['lag', 'storage'], since: 1_765_000_000_000, bytes: 2_300_000, written: 2_300_000, lines: 9_000, dropped: 0, capBytes: 200 * 1024 * 1024,
    file: { session: 's-1', id: 'debug:InstrumentControl_debug_20261217_101500', name: 'InstrumentControl_debug_20261217_101500.txt' }, summary: ['# summary', '# lag worker: over50=1'], error: null,
    traceMode: 'folded', files: [{ which: 'events', name: 'InstrumentControl_debug_20261217_101500.txt' }, { which: 'trace', name: 'InstrumentControl_debug_20261217_101500_trace.txt' }] } as never;
  const withLog = debugExport(REPORT, DEFAULT_PARTS, PAGE, log);
  assert.deepEqual(withLog.included, ['instruments', 'counters', 'diagnostics', 'session', 'page', 'debugLog']);
  assert.deepEqual(withLog.debugLog, { on: true, file: 'InstrumentControl_debug_20261217_101500.txt', traceFile: 'InstrumentControl_debug_20261217_101500_trace.txt', traceMode: 'folded', since: 1_765_000_000_000, categories: ['lag', 'storage'], bytes: 2_300_000, lines: 9_000, dropped: 0, error: null, summary: ['# summary', '# lag worker: over50=1'] });
  assert.ok(debugCsv(withLog).split('\r\n').includes('debugLog.summary.1,# lag worker: over50=1'));
  const unticked = debugExport(REPORT, { ...DEFAULT_PARTS, debugLog: false }, PAGE, log);
  assert.equal(unticked.debugLog, undefined);
  assert.ok(!(unticked.included as string[]).includes('debugLog'));
  const never = debugExport(REPORT, DEFAULT_PARTS, PAGE, { ...(log as object), on: false, file: null, summary: [] } as never);
  assert.equal(never.debugLog, undefined, 'no log recorded in this tab: no part');
});

test('BL566b: a SENSOR meter\'s set-up as the page writes it (marks, Standard line, soft keys, diagnostics words)', () => {
  const t = (k: string): string => ({ 'bench.sensor.wires2': '2-wire', 'bench.sensor.wires4': '4-wire', 'bench.panel.null': 'Null' } as Record<string, string>)[k] ?? k;
  const f = { func: 'SENS', sensor: { pt: 'PT100', wires: 2 as const, unit: 'F' as const }, nullOn: false, nullValue: 0 };
  const k = { func: 'SENS', sensor: { pt: 'PT1000', wires: 4 as const, unit: 'K' as const }, nullOn: true, nullValue: 0.5 };
  const v = { func: 'VOLT', sensor: null, nullOn: true, nullValue: 0.001 };
  assert.deepEqual(sensorMarks(f), ['PT100', 'RTD 2W']);
  assert.deepEqual(sensorMarks(k), ['PT1000', 'RTD 4W']);
  assert.equal(sensorMarks(v), null);
  assert.equal(sensorLine(f, t, 'si'), 'PT100 · 2-wire · °F');
  assert.equal(sensorLine(k, t, 'si'), 'PT1000 · 4-wire · K · Null 0.5 K');
  assert.equal(sensorLine(v, t, 'si'), '');
  assert.deepEqual(['sens.pt', 'sens.wires', 'sens.unit', 'sens.null', 'rate'].map((id) => sensorSoftSub(id, f, 'si')), ['PT100', '2W', '°F', 'Off', '']);
  assert.deepEqual(['sens.wires', 'sens.null'].map((id) => sensorSoftSub(id, k, 'si')), ['4W', '0.5 K']);
  assert.equal(sensorSoftSub('sens.pt', v, 'si'), '');
  assert.deepEqual([sensorNoteKey(SENSOR_START_NOTE), sensorNoteKey(SENSOR_END_NOTE), sensorNoteKey('State read.')], ['bench.diag.m.sensor', 'bench.diag.m.sensorEnd', null]);
});

test('ReadingFormat: a temperature has the decimals of the HMC8012\'s own screen and no prefix (BL566)', () => {
  const nb = '\u00a0';
  for (const units of ['si', 'base'] as const) {
    const c = new ReadingFormat('°C', null, units);
    assert.equal(c.format(23.2000008), `${nb}23.2`);
    assert.equal(c.format(-192.4000092), '-192.4');
    assert.equal(c.unit, '°C');
    const f = new ReadingFormat('°F', null, units);
    assert.equal(f.format(73.0400009), `${nb}73.04`);
    assert.equal(f.format(0.004), `${nb}0.00`);
    assert.equal(f.unit, '°F');
    const k = new ReadingFormat('K', null, units);
    assert.equal(k.format(295.950012), `${nb}295.95`);
    assert.equal(k.unit, 'K');
    assert.equal(k.width, 8);
  }
});
