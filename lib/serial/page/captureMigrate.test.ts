// V1b (D506, D551, D552): old setups read the same. The kept loggers, the session file and the links written before
// U2a (oldFormsFixture.ts), every example's preset loggers and tiles, and hand-made setups with every kind of capture
// (pinned columns, watches, values loggers, shared column names, clashing names, values without names, columns named
// as a logger's own) migrate to the list, loggers picking values and port tiles; the planned specs write byte for byte
// what the old specs write over the simulated devices' lines; a second migration changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../logger/mods';
import { DEVICES, deviceById, type DeviceId } from '../devices/index';
import { simulate } from '../devices/simulate';
import type { CaptureSpec } from '../logger/capture';
import type { LoggerSpec } from '../logger/logger';
import { compilePattern, compileSteps } from '../logger/stepsCompile';
import { DEFAULT_SETTINGS } from '../settings';
import { BASE, Rig } from '../logger/testkit';
import { checkCaptureList, readCaptures, writeCaptures } from './captureCheck';
import { valueMap, valuesOf, type ListCapture } from './captureList';
import { migrate, type OldParts } from './captureMigrate';
import { planCaptures } from './capturePlan';
import { exampleSetup } from './exampleSeed';
import { decodeLink, withLink } from './link';
import { sessionOfLink } from './linkApply';
import { cleanSpec, readLoggers, type LoggerEntry } from './loggers';
import { readLoggerEntries, writeLoggerEntries } from './loggerValues';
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
