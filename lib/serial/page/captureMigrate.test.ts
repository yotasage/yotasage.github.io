// V1b (D506, D551, D552): old setups read the same. The kept loggers, the session file and the links written before
// U2a (oldFormsFixture.ts), every example's preset loggers and tiles, and hand-made setups with every kind of capture
// (pinned columns, watches, values loggers, shared column names, clashing names, values without names, columns named
// as a logger's own) migrate to the list, loggers picking values and port tiles; the planned specs write byte for byte
// what the old specs write over the simulated devices' lines; a second migration changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../../logging/mods';
import { DEVICES, deviceById, type DeviceId } from '../devices/index';
import { simulate } from '../devices/simulate';
import { capturesOf, type CaptureSpec } from '../../logging/capture';
import type { LoggerSpec } from '../../logging/logger';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { DEFAULT_SETTINGS } from '../settings';
import { BASE } from '../../logging/testbase';
import { Rig } from '../logger/testkit';
import { checkCaptureList, readCaptures, writeCaptures } from '../../logging/page/captureCheck';
import { valueMap, valuesOf, type ListCapture } from '../../logging/page/captureList';
import { cleanSpec, readLoggers, type LoggerEntry } from '../../logging/page/loggers';
import { migrate, type OldParts } from './captureMigrate';
import { planCaptures } from './modelPlan';
import { exampleSetup } from './exampleSeed';
import { decodeLink, withLink } from './link';
import { sessionOfLink } from './linkApply';
import { writeLoggerEntries } from '../../logging/page/loggerValues';
import { readLoggerEntries } from './modelRead';
import { OLD_FORMS } from './oldFormsFixture';
import { checkAnyTiles } from './portTiles';
import { readSession, type Session } from './session';
import { planOpen, type SessionParts } from './sessionApply';
import type { StripTileSpec, TileSpec, ValueTileSpec } from './tiles';

const PALETTE = ['#0072b2', '#d55e00', '#009e73', '#cc79a7'];
const NUM = String.raw`-?\d+(?:\.\d+)?`;

/** Every simulated device's lines for 40 s merged by time, with lines of the hand-made formats between them. */
let LINES: { text: string; t: number }[] | null = null;
async function lines(): Promise<{ text: string; t: number }[]> {
  if (LINES) return LINES;
  const all: { text: string; t: number }[] = [];
  for (const id of ['lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'flaky-sensor', 'command-console'] as DeviceId[]) {
    const d = deviceById(id)!;
    const sim = await simulate(d.program, { seconds: 40, seed: d.seed, lineEnd: d.lineEnd });
    const rig = new Rig();
    rig.feed(sim, BASE);
    for (let n = 0; n < rig.store.end; n++) all.push({ text: rig.store.text(n), t: rig.store.time(n) });
  }
  const extra = [
    'temp:21.5 hum:40', '1.5 2.5 3', 'T1=33', '12 C', 'Addd Bwww t=ddd', 'aDD bW T=d', 'x=5 time=7 températur=9', 'v=1,2', 'v=3',
    'temp=,hum=40,press=1000', 'T1 -4.5 C hum=12', 'note: "quoted, text"', '=cmd()', '',
  ];
  extra.forEach((text, i) => {
    for (let k = 0; k < 5; k++) all.push({ text, t: BASE + 1000 * (k * 7 + i) + 333 });
  });
  all.sort((a, b) => a.t - b.t);
  return (LINES = all);
}

/** What a spec writes over the lines (every file of it, joined), or the error it is refused with. */
async function bytes(spec: LoggerSpec): Promise<string> {
  const rig = new Rig();
  rig.now = BASE;
  try {
    rig.set.add(spec);
  } catch (e) {
    return `refused: ${(e as Error).message}`;
  }
  for (const l of await lines()) rig.line(l.text, l.t);
  rig.set.stopAll();
  return rig.sink.of(spec.name).map((f) => rig.sink.text(f)).join('\n--\n');
}

/** Migrates, plans, and checks that every logger that writes files writes the same bytes as before. */
async function sameBytes(what: string, parts: OldParts): Promise<ReturnType<typeof migrate>> {
  const m = migrate(parts);
  const plan = planCaptures(m.captures, m.loggers, m.tiles, compileSteps);
  assert.deepEqual(plan.blocked, [], `${what}: nothing blocked`);
  assert.deepEqual(plan.unfed, [], `${what}: every tile fed`);
  let n = 0;
  for (const old of parts.loggers) {
    if (old.spec.save === false) {
      assert.ok(!m.loggers.some((e) => e.id === old.id), `${what}: the watch ${old.spec.name} left the loggers`);
      continue;
    }
    const now = plan.entries.find((e) => e.id === old.id);
    assert.ok(now, `${what}: ${old.spec.name} is planned`);
    const a = await bytes(old.spec);
    const b = await bytes(now.spec);
    assert.equal(b, a, `${what}: ${old.spec.name} writes the same bytes`);
    if (!a.startsWith('refused')) n++;
  }
  assert.ok(n > 0 || parts.loggers.length === 0, `${what}: some logger wrote`);
  // a second migration changes nothing; the new form is kept and read back the same
  const again = migrate(m);
  assert.deepEqual({ captures: again.captures, loggers: again.loggers, tiles: again.tiles }, { captures: m.captures, loggers: m.loggers, tiles: m.tiles }, `${what}: idempotent`);
  assert.deepEqual(checkCaptureList(m.captures, compilePattern).problems, [], `${what}: the list passes its own check`);
  assert.deepEqual(readCaptures(writeCaptures({ list: m.captures }), compilePattern).list, m.captures);
  const names = new Set(valuesOf(m.captures).map((v) => v.name));
  assert.deepEqual(readLoggerEntries(writeLoggerEntries(m.loggers), names), m.loggers.map(({ history: _h, ...e }) => e), `${what}: loggers kept and read back`);
  assert.deepEqual(checkAnyTiles(JSON.parse(JSON.stringify(m.tiles))), m.tiles, `${what}: tiles kept and read back`);
  return m;
}

const entry = (id: string, port: string, spec: LoggerSpec): LoggerEntry => ({ id, port, portName: port, spec, on: true, colour: '#0072b2', dest: 'browser' });
const oldTile = (id: string, logger: string, column: string, label = column): ValueTileSpec =>
  ({ kind: 'value', id, logger, column, label, unit: '', decimals: null, si: null, staleMs: null });

test('old forms: the kept loggers written before U2a migrate and write the same bytes', async () => {
  const loggers = readLoggers(OLD_FORMS.kept);
  assert.equal(loggers.length, 10);
  const tiles: TileSpec[] = [oldTile('t1', 'lab-board-temperature', 'temp', 'T1'), oldTile('t2', 'cols', 'bee'), oldTile('t3', 'vals', 'hum'), oldTile('t4', 'gps-receiver-position', 'sats')];
  const m = await sameBytes('kept', { loggers, tiles });
  // the weather station's and the flaky sensor's identical capture is one; cols' columns keep their names (bee, n)
  assert.equal(m.captures.filter((c) => c.kind === 'regex' && c.pattern.startsWith('temp=')).length, 1);
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'cols')?.values, ['a', 'bee', 'n']);
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'vals')?.values, ['vals_temp', 'vals_hum'], 'pairs named as regex values are taken: the logger’s name in front');
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'vals')?.headers, { vals_temp: 'temp', vals_hum: 'hum' });
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'plain')?.values, [], 'a text logger without captures picks nothing');
  assert.deepEqual(m.tiles.map((t) => (t.kind === 'value' ? `${t.port}|${t.value}|${t.label}` : '')), [
    'device:lab-board|temp|T1', 'usb:2e8a-0009|bee|bee', 'usb:2e8a-0009|vals_hum|hum', 'device:gps-receiver|sats|sats',
  ]);
  assert.deepEqual(m.notes, []);
});

test('old forms: the session file and both links migrate and write the same bytes', async () => {
  const empty = (): SessionParts => ({ ports: { list: [] }, macros: { sets: {} }, rules: { list: [] }, tiles: { list: [], collapsed: false }, loggers: { list: [] }, filters: { by: {} }, view: DEFAULT_SETTINGS.view, captures: { list: [] } });
  const r = readSession(OLD_FORMS.session);
  assert.ok(r.session);
  // V2a (D568): planOpen migrates; the file's loggers as entries (ids as planOpen gives them) write the same bytes,
  // and planOpen's parts are migrate's
  const asEntries = (x: Session, fb: string): LoggerEntry[] => x.loggers.map((l, i) => ({
    id: `l${i + 1}`, port: l.port ?? fb, portName: l.portName ?? '', spec: cleanSpec(l.spec), on: l.on, colour: l.colour ?? '#000000', dest: l.dest ?? 'browser',
  }));
  const same = (p: ReturnType<typeof planOpen>, m: Awaited<ReturnType<typeof sameBytes>>, what: string) => {
    assert.deepEqual(p.after.captures.list, m.captures, `${what}: captures`);
    assert.deepEqual(p.after.loggers.list.map((e) => [e.spec, e.values, e.headers]), m.loggers.map((e) => [e.spec, e.values, e.headers]), `${what}: loggers`);
    assert.deepEqual(p.after.tiles.list, m.tiles, `${what}: tiles`);
  };
  const first = r.session.sources[0];
  const plan = planOpen(r.session, empty(), { open: [], fallback: null, startLoggers: true, palette: PALETTE });
  same(plan, await sameBytes('session', { loggers: asEntries(r.session, first?.kind === 'device' ? `device:${first.device}` : ''), tiles: r.session.tiles }), 'session');
  for (const [what, value] of [['link', OLD_FORMS.link], ['linkPico', OLD_FORMS.linkPico]] as const) {
    const d = await decodeLink(withLink('', value));
    assert.ok(d.setup, what);
    const s = sessionOfLink(d.setup, 'device:lab-board', 7);
    const p = planOpen(s, empty(), { open: [], fallback: { key: 'device:lab-board', name: 'shown' }, startLoggers: true, palette: PALETTE });
    assert.ok(p.after.loggers.list.length > 0, what);
    same(p, await sameBytes(what, { loggers: asEntries(s, 'device:lab-board'), tiles: s.tiles }), what);
  }
});

test('examples: every device’s preset loggers and tiles migrate, write the same bytes, and their tiles show the same values', async () => {
  let loggers: LoggerEntry[] = [];
  let tiles: TileSpec[] = [];
  for (const d of DEVICES) {
    const r = exampleSetup(d, { key: `device:${d.id}`, name: d.name }, loggers, tiles, PALETTE);
    if (r) ({ loggers, tiles } = r);
  }
  const m = await sameBytes('examples', { loggers, tiles });
  // the weather station's and the flaky sensor's loggers share their capture; the lab board's temp keeps its name and
  // the weather's temp gets the logger's name in front (D506), its header staying `temp`
  const vm = valueMap(m.captures);
  assert.equal(vm.get('temp')?.unit, '°C');
  assert.ok(vm.has('weather_temp'));
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'weather')?.headers, { weather_temp: 'temp' });
  assert.deepEqual(m.loggers.find((e) => e.spec.name === 'weather-2')?.values, m.loggers.find((e) => e.spec.name === 'weather')?.values);
  // each example tile is a tile of its port and value, fed by the watch of its port and capture with the value the logger's column had
  const plan = planCaptures(m.captures, m.loggers, m.tiles, compileSteps);
  for (const t of tiles) {
    if (t.kind !== 'value') continue;
    const now = m.tiles.find((x) => x.id === t.id);
    assert.ok(now && now.kind === 'value', t.id);
    const logger = loggers.find((e) => e.spec.name === t.logger)!;
    assert.equal(now.port, logger.port);
    const watch = plan.entries.find((e) => e.id === plan.feeds[t.id]?.id)!;
    const all = await lines();
    const latest = (spec: LoggerSpec, column: string): string => {
      const rig = new Rig();
      rig.now = BASE;
      const lg = rig.set.add({ ...spec, save: false });
      for (const l of all) rig.line(l.text, l.t);
      const i = lg.capture!.columns.findIndex((c) => c.name === column);
      return lg.valueTexts[i];
    };
    assert.equal(latest(watch.spec, now.value), latest(logger.spec, t.column), `${t.id}: the tile's value`);
  }
});

test('hand-made setups: watches, values loggers, shared and clashing names, values without names, own column names', async () => {
  const TEMP: CaptureSpec = { kind: 'regex', pattern: `T1 (?<temp>${NUM}) C` };
  const port = 'usb:2e8a-0009';
  const loggers: LoggerEntry[] = [
    entry('l1', port, { name: 'temperature', format: 'csv', captures: [TEMP], columns: ['time', 'temp'] }),
    // D363: two captures sharing a column name: one column, the first that matched
    entry('l2', port, { name: 'merged', format: 'csv', captures: [TEMP, { kind: 'regex', pattern: String.raw`T1=(?<temp>\d+)` }, { kind: 'regex', pattern: `hum=(?<hum>${NUM})` }], keepLast: true }),
    // a different recipe under a taken name: the logger's name in front, its header kept
    entry('l3', port, { name: 'other temp', format: 'json', captures: [{ kind: 'regex', pattern: String.raw`(?<temp>\d+) C` }], columns: ['time', 'temp', 'line', 'source', 'deviceTime'], throttle: { onChange: ['temp', 'gone'] } }),
    // values without names: kept inline; its pinned columns become a pairs capture for the tiles
    entry('l4', port, { name: 'auto', format: 'csv', captures: [{ kind: 'values' }] }),
    // a column named as a logger's own (time) and a name that is no value name: kept inline and renamed for tiles
    entry('l5', port, { name: 'odd', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`x=(?<x>\d+) time=(?<time>\d+)` }] }),
    entry('l6', port, { name: 'unicode', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`températur=(?<températur>\d+)` }] }),
    // a watch (save: false) and a values logger ("Values in these lines")
    entry('l7', port, { name: 'watch', format: 'csv', save: false, captures: [{ kind: 'regex', pattern: `hum=(?<hum>${NUM})` }] }),
    { id: 'l8', port, portName: port, spec: { name: 'values', format: 'csv', captures: [{ kind: 'values', names: ['temp', 'hum'] }], columns: ['time', 'temp', 'hum'] }, on: true, colour: '#000000', dest: 'browser' },
    // a text logger whose captures choose its lines, and one whose column names no capture (refused both ways)
    entry('l9', port, { name: 'matching', format: 'text', captures: [TEMP], sent: false }),
    entry('l10', port, { name: 'broken', format: 'csv', captures: [TEMP], columns: ['time', 'nope'] }),
    entry('l11', port, { name: 'optional', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`v=(\d+)(?:,(\d+))?` }] }),
  ];
  const tiles: (TileSpec | StripTileSpec)[] = [
    oldTile('t1', 'temperature', 'temp'), oldTile('t2', 'merged', 'temp'), oldTile('t3', 'other temp', 'temp', 'other'),
    oldTile('t4', 'auto', 'v1'), oldTile('t5', 'auto', 'temp'), oldTile('t6', 'odd', 'time'), oldTile('t7', 'unicode', 'températur'),
    oldTile('t8', 'watch', 'hum'), oldTile('t9', 'values', 'hum'), oldTile('t10', 'optional', 'g2'),
    { kind: 'counter', id: 't11', source: 'dev-fire-hose', counts: 'lines', label: 'lines' },
  ];
  const m = await sameBytes('hand-made', { loggers, tiles });
  const by = (name: string) => m.loggers.find((e) => e.spec.name === name);
  assert.deepEqual(by('merged')?.values, ['temp', 'merged_temp', 'hum']);
  assert.deepEqual(by('merged')?.headers, { merged_temp: 'temp' });
  assert.deepEqual(by('other temp')?.values, ['other_temp_temp']);
  assert.deepEqual(by('other temp')?.spec.columns, ['time', 'other_temp_temp', 'line', 'source', 'deviceTime']);
  assert.deepEqual(by('other temp')?.spec.throttle, { onChange: ['other_temp_temp'] });
  assert.deepEqual(by('unicode')?.values, ['temp_ratur']);
  assert.deepEqual(by('unicode')?.headers, { temp_ratur: 'températur' });
  assert.equal(by('auto')?.values, undefined, 'values without names stay inline');
  assert.equal(by('odd')?.values, undefined, 'a column named time stays inline');
  assert.equal(by('broken')?.values, undefined);
  assert.equal(by('watch'), undefined, 'the watch left the loggers');
  assert.deepEqual(by('values')?.values, ['values_temp', 'values_hum']);
  assert.deepEqual(by('optional')?.values, ['g1', 'g2']);
  assert.deepEqual(m.notes.map((n) => `${n.kind}:${n.logger}`), ['inline:auto', 'inline:odd', 'watch:watch', 'inline:broken']);
  assert.deepEqual(m.tiles.map((t) => (t.kind === 'value' ? t.value : t.id)), ['temp', 'temp', 'other_temp_temp', 'v1', 'auto_temp', 'v_time', 'temp_ratur', 'hum', 'values_hum', 'g2', 't11']);
  // a tile whose logger is gone is left out with a note
  const lost = migrate({ loggers: [], tiles: [oldTile('t1', 'nobody', 'temp')] });
  assert.deepEqual(lost.tiles, []);
  assert.equal(lost.notes[0].kind, 'tile');
});

test('migrate keeps a list it is given, and the list’s limits: a logger that does not fit keeps its captures', () => {
  const start: ListCapture[] = [{ id: 'c1', kind: 'regex', pattern: `T1 (?<temp>${NUM}) C` }];
  const m = migrate({ captures: start, loggers: [entry('l1', 'p', { name: 'a', format: 'csv', captures: [{ kind: 'regex', pattern: `T1 (?<temp>${NUM}) C`, columns: [{ name: 't', group: 'temp' }] }] })], tiles: [] });
  assert.deepEqual(m.captures, start, 'the same recipe under another name is the list’s capture');
  assert.deepEqual(m.loggers[0].values, ['temp']);
  assert.deepEqual(m.loggers[0].headers, { temp: 't' });
  const full: ListCapture[] = Array.from({ length: 64 }, (_, i) => ({ id: `c${i + 1}`, kind: 'pairs', values: [{ name: `v${i}` }] }));
  const f = migrate({ captures: full, loggers: [entry('l1', 'p', { name: 'a', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`(?<z>\d)` }] })], tiles: [] });
  assert.equal(f.captures.length, 64);
  assert.equal(f.loggers[0].values, undefined);
  assert.deepEqual(f.notes.map((n) => n.kind), ['limit', 'inline']);
});

// --- BL620 (D722): an old watch's include and exclude steps --------------------------------------------------------

const RULE_LINES = [
  'clock locked T1 21.5 C', 'T1 22 C', 'T1 23 C clock locked not ready', 'CLOCK LOCKED T1 24 C', 'clock locked t1 25 c', 'hum=40 clock locked',
  'hum=41', 'not ready hum=42', 'clock locked hum=43 T1 26 C', 'x', '', 'T1 27 C clock locked', 'ready T1 28 C', 'Not Ready T1 29 C clock locked',
  '5 µs clock locked T1 30 C', '5 μs T1 31 C', '5 ΜS T1 32 C', '7 ms T1 33 C', 'clock locked T1 34 C [a.b]', 'T1 35 C [aXb] clock locked', 'abc 12 abc 13',
  '12 clock locked 99', 'temp=5 hum=6 clock locked', 'temp=7 hum=8', 'T1 36 C (clock locked)', 'clock  locked T1 37 C', 'T1 38 C T1 39 C clock locked',
];

/** What a watch shows of `column` after each line: its records so far and the column's last text. */
function track(spec: LoggerSpec, column: string): string[] {
  const rig = new Rig({ cpu: () => 0 });
  rig.now = BASE;
  const lg = rig.set.add({ ...spec, save: false });
  return RULE_LINES.map((text, k) => {
    rig.line(text, BASE + k);
    const i = lg.capture ? lg.capture.columns.findIndex((c) => c.name === column) : -1;
    return `${lg.records}|${i < 0 ? '?' : lg.valueTexts[i] ?? ''}`;
  });
}

/** The old watches as tiles see them after the migration: each tile's track from its planned watch, and the old one's. */
function watchTracks(parts: OldParts): { m: ReturnType<typeof migrate>; now: Record<string, string[]>; old: Record<string, string[]> } {
  const m = migrate(parts);
  const plan = planCaptures(m.captures, m.loggers, m.tiles, compileSteps);
  assert.deepEqual(plan.unfed, []);
  assert.deepEqual(checkCaptureList(m.captures, compilePattern).problems, [], 'the list passes its own check');
  const again = migrate(m);
  assert.deepEqual({ captures: again.captures, loggers: again.loggers, tiles: again.tiles }, { captures: m.captures, loggers: m.loggers, tiles: m.tiles }, 'idempotent');
  const now: Record<string, string[]> = {};
  const old: Record<string, string[]> = {};
  for (const t of parts.tiles) {
    if (t.kind !== 'value' || !('logger' in t)) continue;
    const feed = plan.feeds[t.id];
    if (!feed) continue;
    const watch = plan.entries.find((e) => e.id === feed.id)!;
    now[t.id] = track(watch.spec, feed.column);
    // the old watch with the one capture that has the column (a watch is one capture's since D561)
    const spec = parts.loggers.find((e) => e.spec.name === t.logger)!.spec;
    const own = capturesOf(spec).find((c) => new Rig().set.add({ name: 'x', format: 'csv', save: false, captures: [c] }).capture!.columns.some((col) => col.name === t.column))!;
    old[t.id] = track({ ...spec, captures: [own] }, t.column);
  }
  return { m, now, old };
}

const TEMP_RE = String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`;
const watchOf = (id: string, name: string, steps: NonNullable<LoggerSpec['rule']>['steps'], captures: CaptureSpec[]): LoggerEntry =>
  entry(id, 'usb:2e8a-0009', { name, format: 'csv', save: false, rule: { steps }, captures });

test('BL620: an old watch’s include and exclude steps go with its regex captures: its tiles see the lines they saw', () => {
  const loggers: LoggerEntry[] = [
    watchOf('l1', 'locked', [{ kind: 'include', text: 'clock locked' }, { kind: 'exclude', text: 'not ready' }], [{ kind: 'regex', pattern: TEMP_RE }]),
    // a step that ignores case over a capture that does not, with letters that have more than two forms (µ, μ, Μ)
    watchOf('l2', 'loose', [{ kind: 'include', text: 'µS', caseSensitive: false }, { kind: 'exclude', text: 'NOT ready', caseSensitive: false }], [{ kind: 'regex', pattern: TEMP_RE }]),
    // regex steps, and plain text that a regex would read otherwise ([a.b])
    watchOf('l3', 'regexes', [{ kind: 'include', text: String.raw`^(?:clock|\d)`, regex: true }, { kind: 'exclude', text: '[a.b]' }, { kind: 'exclude', text: String.raw`\(.*\)$`, regex: true }], [{ kind: 'regex', pattern: TEMP_RE }]),
    // both ignoring case
    watchOf('l4', 'nocase', [{ kind: 'include', text: 'CLOCK locked', caseSensitive: false }, { kind: 'exclude', text: 'ready$', regex: true, caseSensitive: false }], [{ kind: 'regex', pattern: 't1 (?<t>\\d+) c', caseSensitive: false }]),
    // a regex without groups (its column is the whole match), columns by number with a device time, two captures
    watchOf('l5', 'whole', [{ kind: 'include', text: 'clock locked' }], [{ kind: 'regex', pattern: String.raw`\d+ C` }]),
    watchOf('l6', 'numbered', [{ kind: 'exclude', text: 'clock locked' }], [{ kind: 'regex', pattern: String.raw`(\d+) (?<devtime>\d+)|T1 (\d+)`, columns: [{ name: 'first', group: 1 }, { name: 'third', group: 3, unit: 'C' }] }]),
    watchOf('l7', 'two', [{ kind: 'include', text: 'clock locked' }], [{ kind: 'regex', pattern: TEMP_RE }, { kind: 'regex', pattern: String.raw`hum=(?<hum>\d+)` }]),
    // the same capture in a logger that saves and takes every line stays its own
    entry('l8', 'usb:2e8a-0009', { name: 'saved', format: 'csv', captures: [{ kind: 'regex', pattern: TEMP_RE }] }),
  ];
  const tiles: TileSpec[] = [
    oldTile('t1', 'locked', 'temp'), oldTile('t2', 'loose', 'temp'), oldTile('t3', 'regexes', 'temp'), oldTile('t4', 'nocase', 't'), oldTile('t5', 'whole', 'match'),
    oldTile('t6', 'numbered', 'first'), oldTile('t7', 'numbered', 'third'), oldTile('t8', 'two', 'temp'), oldTile('t9', 'two', 'hum'), oldTile('t10', 'saved', 'temp'),
  ];
  const { m, now, old } = watchTracks({ loggers, tiles });
  assert.deepEqual(Object.keys(now), tiles.map((t) => t.id));
  for (const t of tiles) assert.deepEqual(now[t.id], old[t.id], `${t.id}: the tile’s values line by line`);
  // the rules did something on these lines (else the check above says nothing), and each watch differs from the others
  assert.notDeepEqual(old.t1, old.t10);
  assert.equal(new Set(tiles.map((t) => old[t.id].join())).size, tiles.length);
  assert.deepEqual(m.notes.map((n) => `${n.kind}:${n.logger}`), ['watch:locked', 'watch:loose', 'watch:regexes', 'watch:nocase', 'watch:whole', 'watch:numbered', 'watch:two']);
  assert.deepEqual(m.loggers.map((e) => e.spec.name), ['saved']);
  // the saved logger's capture is as it was; the watch's own holds the steps
  assert.ok(m.captures.some((c) => c.kind === 'regex' && c.pattern === TEMP_RE));
  assert.equal(m.captures.filter((c) => c.kind === 'regex' && c.pattern.endsWith(`(?:${TEMP_RE})`) && c.pattern.includes('clock locked')).length, 2);
});

test('BL666: steps that cannot be part of a capture’s regex go beside it, and the tile sees the lines it saw', () => {
  const loggers: LoggerEntry[] = [
    // label=value pairs have no regex to carry the steps
    watchOf('l1', 'pairs', [{ kind: 'include', text: 'clock locked' }], [{ kind: 'values', names: ['temp', 'hum'] }]),
    // a step with a group of its own, a step that minds case over a capture that does not, a regex step that ignores case over one that minds it
    watchOf('l2', 'grouped', [{ kind: 'include', text: '(clock) locked', regex: true }], [{ kind: 'regex', pattern: TEMP_RE }]),
    watchOf('l3', 'minds', [{ kind: 'include', text: 'clock locked' }], [{ kind: 'regex', pattern: 't1 (?<t>\\d+) c', caseSensitive: false }]),
    watchOf('l4', 'ignores', [{ kind: 'include', text: 'clock\\s+locked', regex: true, caseSensitive: false }], [{ kind: 'regex', pattern: String.raw`T1 (?<t2>\d+) C` }]),
    // a column that is the whole match beside groups
    watchOf('l5', 'zero', [{ kind: 'include', text: 'clock locked' }], [{ kind: 'regex', pattern: String.raw`T1 (\d+) C`, columns: [{ name: 'all', group: 0 }, { name: 'n', group: 1 }] }]),
    // a watch without steps says nothing
    entry('l6', 'usb:2e8a-0009', { name: 'plain', format: 'csv', save: false, captures: [{ kind: 'regex', pattern: String.raw`hum=(?<hum>\d+)` }] }),
  ];
  const tiles: TileSpec[] = [oldTile('t1', 'pairs', 'hum'), oldTile('t2', 'grouped', 'temp'), oldTile('t3', 'minds', 't'), oldTile('t4', 'ignores', 't2'), oldTile('t5', 'zero', 'all'), oldTile('t6', 'plain', 'hum')];
  const { m, now, old } = watchTracks({ loggers, tiles });
  assert.deepEqual(Object.keys(now), tiles.map((t) => t.id), 'every tile is fed');
  for (const t of tiles) assert.deepEqual(now[t.id], old[t.id], `${t.id}: the tile’s values line by line`);
  assert.deepEqual(m.captures.map((c) => (c.kind === 'steps' ? null : c.lines ?? null)), [...loggers.slice(0, 5).map((e) => e.spec.rule?.steps), null]);
  assert.deepEqual([...new Set(m.notes.map((n) => n.kind))], ['watch'], 'nothing left to tell but that the watches became captures');
});

test('BL666: the same capture with other lines, or none, is another capture; a values capture without names carries its lines too', () => {
  const pairs: CaptureSpec = { kind: 'values', names: ['temp', 'hum'] };
  const locked = [{ kind: 'include' as const, text: 'clock locked' }];
  const m = migrate({
    loggers: [
      watchOf('l1', 'a', locked, [pairs]), watchOf('l2', 'b', [{ kind: 'exclude', text: 'clock locked' }], [pairs]), watchOf('l3', 'c', locked, [pairs]),
      entry('l4', 'usb:2e8a-0009', { name: 'saved', format: 'csv', captures: [pairs] }),
      watchOf('l5', 'd', locked, [{ kind: 'values' }]),
    ],
    tiles: [oldTile('t1', 'a', 'hum'), oldTile('t2', 'b', 'hum'), oldTile('t3', 'c', 'hum'), oldTile('t4', 'd', 'v1')],
  });
  assert.deepEqual(m.captures.map((c) => (c.kind === 'pairs' ? [c.values.map((v) => v.label ?? v.name).join(), c.lines?.[0].kind ?? null] : null)), [['temp,hum', 'include'], ['temp,hum', 'exclude'], ['temp,hum', null], ['v1', 'include']]);
  const [t1, , t3] = m.tiles;
  assert.ok(t1.kind === 'value' && t3.kind === 'value' && t1.value === t3.value, 'the same capture and lines are one');
});

test('BL620: random steps over random captures against the watch as it was', () => {
  const r = (() => {
    let a = 20;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const texts = ['clock locked', 'not ready', 'T1', 'hum', 'C', ' ', '[a.b]', 'µs', '(', '3', 'Clock', 'READY'];
  const regexes = [String.raw`^\d`, 'locked$', String.raw`\bT1\b`, 'hum=4[0-2]', String.raw`(?<!not )ready`, String.raw`\d{2}\.\d`, '[A-Z]{3}', String.raw`(?:C|c) `, String.raw`(T1|hum)`];
  const captures: CaptureSpec[] = [
    { kind: 'regex', pattern: TEMP_RE }, { kind: 'regex', pattern: String.raw`hum=(?<hum>\d+)` }, { kind: 'regex', pattern: String.raw`\d+` },
    { kind: 'regex', pattern: 't1 (?<t>\\d+) c', caseSensitive: false }, { kind: 'regex', pattern: String.raw`(\d+) (C|c)` }, { kind: 'regex', pattern: String.raw`^(?<head>\S+) ` },
    { kind: 'regex', pattern: String.raw`(?<a>abc) (?<n>\d+) \k<a>` },
    { kind: 'values', names: ['hum'] }, { kind: 'values', names: ['temp', 'hum'] }, { kind: 'values', names: ['v1'] },
  ];
  let beside = 0;
  for (let k = 0; k < 300; k++) {
    const cap = pick(captures);
    const steps = Array.from({ length: 1 + Math.floor(r() * 3) }, () => {
      const regex = r() < 0.4;
      const s: { kind: 'include' | 'exclude'; text: string; regex?: boolean; caseSensitive?: boolean } = { kind: r() < 0.5 ? 'include' : 'exclude', text: regex ? pick(regexes) : pick(texts) };
      if (regex) s.regex = true;
      if (r() < 0.4) s.caseSensitive = false;
      return s;
    });
    const col = new Rig().set.add({ name: 'x', format: 'csv', save: false, captures: [cap] }).capture!.columns[0].name;
    const { m, now, old } = watchTracks({ loggers: [watchOf('l1', 'w', steps, [cap])], tiles: [oldTile('t1', 'w', col)] });
    if (m.captures.some((c) => c.kind !== 'steps' && c.lines)) beside++;
    assert.deepEqual(now.t1, old.t1, `${JSON.stringify(steps)} over ${JSON.stringify(cap)}`);
  }
  assert.ok(beside > 60 && beside < 240, `${beside} of 300 carried beside the regex, the rest in it`);
});
