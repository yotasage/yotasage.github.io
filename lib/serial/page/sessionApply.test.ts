import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { fromPreset } from '../logger/preset';
import type { JournalEntry } from '../../logging/journal';
import { checkProfile, defaultProfile } from '../profiles';
import { DEFAULT_SETTINGS, DEFAULT_VIEW } from '../settings';
import { checkLoggerSpec } from '../../logging/page/loggerCheck';
import { cleanSpec, type LoggerEntry } from '../../logging/page/loggers';
import { checkRules, ruleFromPreset, type ColorRule } from './colorRules';
import { migrate } from './captureMigrate';
import type { LogRow } from './logs';
import { checkMacros, macroFromPreset, type Macro } from './macros';
import { newFilterId, type FilterSpec } from './readingSettings';
import { lateRows, offerKind, offerRows, readSeen, writeSeen, MAX_SEEN } from './recoverOffer';
import { readSession, writeSession } from './session';
import {
  exampleSourceId, normalSession, planOpen, sessionOf, sessionPatterns, sessionSummary, STRESS_LINES, withoutRunaways,
  type OpenSource, type SessionParts,
} from './sessionApply';
import { checkTiles, tileFromPreset, type TileSpec } from './tiles';

const PALETTE = ['#0072b2', '#d55e00', '#009e73', '#cc79a7'];

/** Every example opened, its presets in the hub, a port profile, loggers of each destination and a filter turned off. */
function pageSetup(): { parts: SessionParts; open: OpenSource[] } {
  const rules: ColorRule[] = [], tiles: TileSpec[] = [], loggers: LoggerEntry[] = [];
  const sets: Record<string, Macro[]> = {};
  const by: Record<string, FilterSpec[]> = {};
  const open: OpenSource[] = [];
  let n = 0;
  for (const d of DEVICES) {
    open.push({ id: exampleSourceId(d.id), kind: 'device', device: d.id, key: `device:${d.id}`, profile: null });
    for (const c of d.colourRules) rules.push(ruleFromPreset(c, rules));
    for (const t of d.tiles) tiles.push(tileFromPreset(t, exampleSourceId(d.id), tiles));
    const ms: Macro[] = [];
    for (const m of d.macros) ms.push(macroFromPreset(m, ms));
    if (ms.length) sets[`device:${d.id}`] = ms;
    const fl: FilterSpec[] = [];
    for (const v of d.viewExclude) fl.push({ id: newFilterId(fl), text: v, regex: true, caseSensitive: true, mode: 'hide', on: true });
    if (fl.length) by[exampleSourceId(d.id)] = fl;
    for (const l of d.loggers) {
      n++;
      const spec = cleanSpec(checkLoggerSpec({ ...fromPreset(l), name: `${d.id}-${l.name}` }).value!);
      loggers.push({ id: `l${n}`, port: `device:${d.id}`, portName: d.id, spec, on: n % 2 === 0, colour: PALETTE[n % 4], dest: (['browser', 'folder', 'download'] as const)[n % 3] });
    }
  }
  const pico = checkProfile({ ...defaultProfile({ usbVendorId: 0x2e8a, usbProductId: 0x0009 }, 5), name: 'Bench Pico', connectCommands: ['status'] })!;
  open.push({ id: 'port-1', kind: 'port', key: 'usb:2e8a-0009', profile: pico.id });
  by['port-1'] = [{ id: 'f1', text: 'debug', regex: false, caseSensitive: false, mode: 'hide', on: false }];
  const parts: SessionParts = {
    ports: { list: [pico] }, macros: { sets: Object.fromEntries(Object.entries(sets).map(([k, l]) => [k, checkMacros(l)])) },
    rules: { list: checkRules(rules) },
    // V2a: the page holds the model (D506): captures, loggers picking values, tiles of a port and a value
    ...((m) => ({ tiles: { list: m.tiles, collapsed: false }, loggers: { list: m.loggers }, captures: { list: m.captures } }))(migrate({ loggers, tiles: checkTiles(tiles) })),
    filters: { by }, view: { ...DEFAULT_VIEW, fontSize: 15, time: 'delta' },
  };
  return { parts, open };
}

test('a session saved, read back and opened gives the same session file (the round trip)', () => {
  const { parts, open } = pageSetup();
  const a = writeSession(sessionOf(parts, open), 1);
  const r = readSession(a);
  assert.ok(r.session, String(r.error));
  assert.deepEqual(r.problems, []);
  // a fresh profile: nothing open, the default settings
  const fresh: SessionParts = { ...DEFAULT_SETTINGS, tiles: { list: [], collapsed: false } };
  const plan = planOpen(r.session, fresh, { open: [], fallback: null, startLoggers: true, palette: PALETTE });
  // the port's filter needs its port open: left out and named
  assert.equal(plan.problems.length, 1);
  assert.equal(plan.problems[0].part, 'filters');
  assert.deepEqual(plan.examples, DEVICES.map((d) => d.id));
  assert.equal(plan.ports.length, 1);
  // with the sources open as the plan opens them, the file comes back equal
  const reopened: OpenSource[] = [...open];
  const b = writeSession(sessionOf(plan.after, reopened), 2);
  const want = JSON.parse(normalSession(a));
  want.filters = want.filters.filter((f: { source: string }) => f.source !== 'usb:2e8a-0009');
  assert.deepEqual(JSON.parse(normalSession(b)), want);
  // and with the port's source open while the file is opened, the port's filter comes too
  const plan2 = planOpen(r.session, fresh, { open, fallback: null, startLoggers: true, palette: PALETTE });
  assert.deepEqual(plan2.problems, []);
  assert.equal(normalSession(writeSession(sessionOf(plan2.after, open), 3)), normalSession(a));
});

test('an opened logger gets an id no logger has now; profiles and macro sets merge, the rest is the file\'s', () => {
  const { parts, open } = pageSetup();
  const s = readSession(writeSession(sessionOf(parts, open))).session!;
  const mine: SessionParts = {
    ...parts,
    ports: { list: [{ ...defaultProfile({ usbVendorId: 0x303a, usbProductId: 0x1001 }, 1), name: 'Mine' }] },
    macros: { sets: { 'device:other': [] } },
  };
  const plan = planOpen(s, mine, { open, fallback: null, startLoggers: false, palette: PALETTE });
  const ids = new Set(parts.loggers.list.map((e) => e.id));
  assert.ok(plan.after.loggers.list.every((e) => !ids.has(e.id)));
  assert.ok(plan.after.loggers.list.every((e) => !e.on), 'start off: every logger stopped');
  assert.deepEqual(plan.after.ports.list.map((p) => p.name), ['Bench Pico', 'Mine']);
  const fileSets = Object.keys(parts.macros.sets);
  assert.ok(fileSets.length > 0 && fileSets.every((k) => k in plan.after.macros.sets) && 'device:other' in plan.after.macros.sets);
  assert.deepEqual(plan.after.rules.list, parts.rules.list);
});

test('a logger without a port goes to the shown port, else the file\'s first source', () => {
  const s = readSession(JSON.stringify({ format: 'serial-monitor-session', v: 1, sources: [{ kind: 'device', device: 'weather-station' }], loggers: [{ name: 'a', format: 'text' }] })).session!;
  const cur: SessionParts = { ...DEFAULT_SETTINGS };
  assert.equal(planOpen(s, cur, { open: [], fallback: { key: 'device:lab-board', name: 'Lab' }, startLoggers: true, palette: PALETTE }).after.loggers.list[0].port, 'device:lab-board');
  assert.equal(planOpen(s, cur, { open: [], fallback: null, startLoggers: true, palette: PALETTE }).after.loggers.list[0].port, 'device:weather-station');
  const none = readSession(JSON.stringify({ format: 'serial-monitor-session', v: 1, loggers: [{ name: 'a', format: 'text' }] })).session!;
  const p = planOpen(none, cur, { open: [], fallback: null, startLoggers: true, palette: PALETTE });
  assert.equal(p.after.loggers.list.length, 0);
  assert.equal(p.problems[0].detail, 'port');
});

test('the patterns of loggers, colour rules and filters go to the trial; a runaway leaves its entry out, named', () => {
  const s = readSession(JSON.stringify({
    format: 'serial-monitor-session', v: 1,
    loggers: [{ spec: { name: 'ok', format: 'text', rule: { steps: [{ kind: 'include', text: 'T1', regex: true }] } }, on: true },
      { spec: { name: 'bad', format: 'csv', capture: { kind: 'regex', pattern: '^(?<x>(.+)+Z)$' } }, on: true }],
    colours: [{ id: 'r1', text: 'ERR', regex: true, caseSensitive: false, scope: 'line', target: 'fg', colour: '#dc2626', on: true }],
    filters: [{ text: 'x+', regex: true, caseSensitive: true, mode: 'show', source: 'device:lab-board' }],
  })).session!;
  const pats = sessionPatterns(s);
  assert.deepEqual(pats.map((p) => `${p.part}:${p.index}:${p.where}:${p.flags}`), ['loggers:0:rule.0:', 'loggers:1:capture:', 'colours:0:text:i', 'filters:0:text:']);
  const bad = pats[1];
  const r = withoutRunaways(s, [{ ...bad, kind: 'runaway', ms: 1000 }]);
  assert.deepEqual(r.session.loggers.map((l) => l.spec.name), ['ok']);
  assert.equal(r.problems.length, 1);
  assert.equal(r.problems[0].name, 'bad');
  assert.match(r.problems[0].detail ?? '', /^runaway:capture:1000$/);
  assert.ok(STRESS_LINES.every((l) => l.length >= 40 && !/Z/.test(l)), 'no stress line ends a (.+)+Z match early');
});

test('the summary names what starts, what is sent on connect and what repeats', () => {
  const s = readSession(JSON.stringify({
    format: 'serial-monitor-session', v: 1,
    profiles: [{ ...defaultProfile({ usbVendorId: 0x2e8a, usbProductId: 0x0009 }, 5), name: 'Pico', connectCommands: ['status'] }],
    loggers: [{ spec: { name: 'a', format: 'text' }, on: true }, { spec: { name: 'b', format: 'text', start: { kind: 'manual' } }, on: true },
      { spec: { name: 'c', format: 'text' }, on: false, dest: 'folder' }],
    macros: [['device:lab-board', [{ id: 'm1', name: 'ping', text: 'PING', escapes: true, lineEnd: 'profile', key: 0, repeat: { every: 1000, count: 0 }, onConnect: true }]]],
  })).session!;
  const sum = sessionSummary(s);
  assert.deepEqual(sum.autoStart, ['a']);
  assert.deepEqual(sum.toFolder, ['c']);
  assert.deepEqual(sum.onConnect.map((x) => x.text), ['status', 'PING']);
  assert.deepEqual(sum.repeating, [{ name: 'ping', every: 1000 }]);
  assert.deepEqual(sessionSummary(s, false).autoStart, []);
});

const entry = (id: string, dest: LoggerEntry['dest']): JournalEntry => ({ id, name: id, dest } as unknown as JournalEntry);
const row = (key: string, status: LogRow['status'], dest: LoggerEntry['dest'], live = false): LogRow =>
  ({ key, session: 's', live, entry: entry(key, dest), status, size: 1, start: 0, end: 0 });

test('recovery offers each earlier interrupted or unsaved log once, resumed into a ready folder', () => {
  const rows = [row('s/3', 'interrupted', 'folder'), row('s/2', 'unsaved', 'browser'), row('s/1', 'browser', 'browser'), row('n/1', 'writing', 'browser', true)];
  assert.deepEqual(offerRows(rows, new Set()).map((r) => r.key), ['s/2', 's/3']);
  assert.deepEqual(offerRows(rows, new Set(['s/3'])).map((r) => r.key), ['s/2']);
  assert.equal(offerKind(rows[0], 'ready', true), 'resume');
  assert.equal(offerKind(rows[0], 'ask', true), 'wait');
  assert.equal(offerKind(rows[0], 'none', true), 'kept');
  assert.equal(offerKind(rows[1], 'ready', true), 'kept');
  assert.equal(offerKind(rows[1], 'ready', false), 'download');
  assert.equal(offerKind(row('x', 'interrupted', 'download'), 'ready', true), 'download');
  const many = Array.from({ length: MAX_SEEN + 10 }, (_, i) => `k${i}`);
  assert.deepEqual(readSeen(writeSeen(many)), many.slice(-MAX_SEEN));
  assert.deepEqual(readSeen('{"x":1}'), []);
  assert.deepEqual(readSeen('not json'), []);
});

test('BL841: a further look offers the logs of sessions that were held at the look before and are free now, and no others', () => {
  const at = (session: string, id: string, status: Parameters<typeof row>[1]) => ({ ...row(`${session}/${id}`, status, 'browser'), session });
  const rows = [at('dead', '2', 'interrupted'), at('dead', '1', 'unsaved'), at('dead', '3', 'browser'), at('live', '1', 'interrupted'), at('old', '1', 'interrupted')];
  const keys = (was: string[], held: string[], seen: string[] = []) => lateRows(rows, was, held, new Set(seen)).map((r) => r.key);
  assert.deepEqual(keys(['dead', 'live'], ['live']), ['dead/1', 'dead/2'], 'not the live tab, and not a log the first look had');
  assert.deepEqual(keys(['dead', 'live'], ['dead', 'live']), []);
  assert.deepEqual(keys(['dead'], [], ['dead/1']), ['dead/2'], 'each once');
  assert.deepEqual(keys([], []), []);
});

test('BL666: the regexes of the lines a capture takes go to the trial too', () => {
  const s = sessionPatterns({
    saved: '', sources: [], profiles: [], loggers: [], macros: [], colours: [], tiles: [], filters: [], view: null,
    captures: [{ id: 'c1', kind: 'pairs', values: [{ name: 'temp' }], lines: [{ kind: 'include', text: 'plain' }, { kind: 'exclude', text: '(.+)+X', regex: true, caseSensitive: false }] }],
  });
  assert.deepEqual(s.map((p) => [p.part, p.index, p.name, p.pattern, p.flags]), [['captures', 0, 'c1', '(.+)+X', 'i']]);
});
