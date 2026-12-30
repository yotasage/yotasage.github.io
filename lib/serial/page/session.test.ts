import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import type { LoggerSpec } from '../../logging/logger';
import { fromPreset } from '../logger/preset';
import { defaultProfile } from '../profiles';
import { DEFAULT_VIEW } from '../settings';
import { checkLoggerSpec } from '../../logging/page/loggerCheck';
import { ruleFromPreset, type ColorRule } from './colorRules';
import { macroFromPreset, type Macro } from './macros';
import { DEVICE_IDS, emptySession, readSession, sessionFileName, writeSession, type Session } from './session';
import { tileFromPreset, type TileSpec } from './tiles';

const norm = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Every example's setup, as the page builds it when they are opened. */
function exampleSession(): Session {
  const s = emptySession();
  const colours: ColorRule[] = [], tiles: TileSpec[] = [];
  for (const d of DEVICES) {
    s.sources.push({ kind: 'device', device: d.id });
    for (const l of d.loggers) s.loggers.push({ spec: { ...fromPreset(l), name: `${d.id}-${l.name}` }, on: l.starts === 'open' });
    for (const c of d.colourRules) colours.push(ruleFromPreset(c, colours));
    for (const t of d.tiles) tiles.push(tileFromPreset(t, d.id, tiles));
    const macros: Macro[] = [];
    for (const m of d.macros) macros.push(macroFromPreset(m, macros));
    if (macros.length) s.macros.push([`device:${d.id}`, macros]);
    for (const v of d.viewExclude) s.filters.push({ text: v, regex: true, caseSensitive: true, mode: 'hide', source: d.id });
  }
  const pico = { ...defaultProfile({ usbVendorId: 0x2e8a, usbProductId: 0x0009 }, 5), name: 'Bench Pico', lineEnd: 'crlf' as const, connectCommands: ['status'] };
  s.profiles.push(pico);
  s.sources.push({ kind: 'port', profile: pico.id });
  s.loggers.push({
    spec: {
      name: 'everything', format: 'json', rule: { steps: [{ kind: 'exclude', text: 'GSV' }], sources: ['gps-receiver'] },
      captures: [{ kind: 'regex', pattern: '(?<h>\\d+):(?<m>\\d+)', caseSensitive: false, columns: [{ name: 'h', type: 'number', unit: 'h' }, { name: 'm', group: 2 }], deviceTime: 'hms' }],
      columns: ['time', 'h', 'm'], throttle: { every: 5, onChange: ['h'], nth: 2 }, start: { kind: 'pattern', pattern: { text: 'go' }, include: false },
      stop: { kind: 'lines', count: 100 }, rotate: { size: 1 << 20, every: 3600, midnight: true }, time: 'unix', sent: true, clockLine: false, delimiter: ';', guard: false, save: false,
    },
    on: false,
  });
  s.colours = colours;
  s.tiles = tiles;
  s.view = { ...DEFAULT_VIEW, fontSize: 15, time: 'relative' };
  return s;
}

test('session: the examples\' ids match the devices', () => {
  assert.deepEqual([...DEVICE_IDS].sort(), DEVICES.map((d) => d.id).sort());
});

test('session: logger specs from every example pass the check unchanged', () => {
  for (const d of DEVICES) {
    for (const l of d.loggers) {
      const spec = fromPreset(l);
      const r = checkLoggerSpec(norm(spec));
      assert.ok(r.value, `${d.id}/${l.name}: ${JSON.stringify(r.problem)}`);
      assert.deepEqual(norm(r.value), norm(spec));
    }
  }
});

test('session: the logger check drops what is unknown and names what is bad', () => {
  const base: LoggerSpec = { name: 'temp', format: 'csv', captures: [{ kind: 'regex', pattern: 'T1 (?<temp>\\d+) C' }] };
  assert.deepEqual(checkLoggerSpec({ ...base, extra: 1, rule: { steps: [], sources: ['a'], other: 2 } }).value, { ...base, rule: { steps: [], sources: ['a'] } });
  assert.equal(checkLoggerSpec({ ...base, captures: [{ kind: 'regex', pattern: '(' }] }).problem?.code, 'regex');
  assert.equal(checkLoggerSpec({ ...base, rule: { steps: [{ kind: 'include', text: '[', regex: true }] } }).problem?.code, 'regex');
  assert.equal(checkLoggerSpec({ ...base, rule: { steps: [{ kind: 'maybe', text: 'x' }] } }).problem?.code, 'shape');
  assert.equal(checkLoggerSpec({ ...base, format: 'xml' }).problem?.detail, 'format');
  assert.equal(checkLoggerSpec({ ...base, name: '   ' }).problem?.detail, 'name');
  assert.equal(checkLoggerSpec({ ...base, start: { kind: 'at', wall: -1 } }).problem?.detail, 'start');
  assert.equal(checkLoggerSpec({ ...base, stop: { kind: 'now' } }).problem?.detail, 'stop');
  assert.equal(checkLoggerSpec({ ...base, delimiter: 'x' }).problem?.detail, 'delimiter');
  assert.equal(checkLoggerSpec(null).problem?.code, 'shape');
  // bounded numbers are left out, not clamped into something else
  assert.deepEqual(checkLoggerSpec({ ...base, throttle: { every: -1, nth: 1 }, rotate: { size: 10 } }).value, { ...base, throttle: {}, rotate: {} });
});

test('session: round trip', () => {
  const s = exampleSession();
  const text = writeSession(s, Date.UTC(2026, 11, 9, 14, 30));
  const r = readSession(text);
  assert.ok(r.session, String(r.error));
  assert.deepEqual(r.problems, []);
  assert.equal(r.session.saved, '2026-12-09T14:30:00.000Z');
  assert.deepEqual(norm({ ...r.session, saved: '' }), norm(s));
  // and again: stable
  const again = readSession(writeSession(r.session));
  assert.deepEqual(again.session, { ...r.session, saved: again.session?.saved });
  assert.deepEqual(again.problems, []);
  assert.match(sessionFileName(Date.UTC(2026, 0, 2, 3, 4)), /^serial-2026-01-0[12]-\d{4}\.serial\.json$/);
});

test('session: a damaged file keeps its good parts and names the bad ones', () => {
  const s = JSON.parse(writeSession(exampleSession())) as Record<string, unknown>;
  const loggers = s.loggers as { spec: Record<string, unknown>; on: boolean }[];
  loggers[0].spec.captures = [{ kind: 'regex', pattern: '(?<x' }];
  loggers.push({ ...loggers[1] });
  (s.sources as unknown[]).push({ kind: 'device', device: 'toaster' }, { kind: 'port', profile: 'usb:dead:beef' });
  (s.colours as unknown[]).push({ id: 'zz', text: 'x', colour: 'blue' });
  (s.tiles as unknown[]).push('tile');
  (s.filters as unknown[]).push({ text: '(', regex: true });
  (s.macros as unknown[]).push(['k', [{ id: 'ok', text: 'a' }, { id: '!', text: 'b' }]], 'junk');
  (s.profiles as unknown[]).push({ ids: {} });
  (s.view as Record<string, unknown>).fontSize = 99;
  s.v = 2;
  const r = readSession(JSON.stringify(s));
  assert.ok(r.session);
  const got = r.problems.map((p) => `${p.part}:${p.code}${p.index !== undefined ? `@${p.index}` : ''}`);
  const n = loggers.length;
  assert.deepEqual(got.sort(), [
    'colours:shape', 'file:newer', 'filters:regex@' + String((s.filters as unknown[]).length - 1), `loggers:duplicate@${n - 1}`, 'loggers:regex@0', 'macros:shape@' + String((s.macros as unknown[]).length - 2),
    'macros:shape@' + String((s.macros as unknown[]).length - 1), 'profiles:shape@1', 'sources:shape@' + String((s.sources as unknown[]).length - 1), 'sources:unknown@' + String((s.sources as unknown[]).length - 2),
    'tiles:shape', 'view:shape',
  ].sort());
  assert.equal(r.session.loggers.length, n - 2);
  assert.equal(r.session.view?.fontSize, DEFAULT_VIEW.fontSize);
  assert.equal(r.session.view?.time, 'relative');
  assert.deepEqual(r.session.macros[r.session.macros.length - 1], ['k', [{ id: 'ok', name: '', text: 'a', escapes: true, lineEnd: 'profile', key: 0, repeat: null, onConnect: false }]]);
  const named = r.problems.find((p) => p.code === 'regex' && p.part === 'loggers');
  assert.equal(named?.name, (loggers[0].spec.name as string));
});

test('session: files it refuses', () => {
  assert.equal(readSession('{').error, 'not-json');
  assert.equal(readSession('[]').error, 'not-session');
  assert.equal(readSession(JSON.stringify({ format: 'other' })).error, 'not-session');
  assert.equal(readSession(' '.repeat(8 * 1024 * 1024 + 1)).error, 'too-large');
  const minimal = readSession('﻿{"format":"serial-monitor-session","v":1}');
  assert.deepEqual(minimal.problems, []);
  assert.deepEqual(minimal.session, emptySession());
});
