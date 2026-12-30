import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { fromPreset } from '../logger/preset';
import { checkProfile, defaultProfile } from '../profiles';
import { DEFAULT_VIEW } from '../settings';
import { checkLoggerSpec } from '../../logging/page/loggerCheck';
import { cleanSpec, type LoggerEntry } from '../../logging/page/loggers';
import { checkRules, ruleFromPreset, type ColorRule } from './colorRules';
import { decodeLink, encodeLink, withLink } from './link';
import { linkOf, sessionOfLink, type LinkShown } from './linkApply';
import { migrate } from './captureMigrate';
import { checkMacros, macroFromPreset, type Macro } from './macros';
import { newFilterId, type FilterSpec } from './readingSettings';
import { exampleSourceId, planOpen, sessionPatterns, withoutRunaways, type SessionParts } from './sessionApply';
import { checkTiles, tileFromPreset, type TileSpec } from './tiles';

const PALETTE = ['#0072b2', '#d55e00', '#009e73', '#cc79a7'];

function empty(): SessionParts {
  return {
    ports: { list: [] }, macros: { sets: {} }, rules: { list: [] }, tiles: { list: [], collapsed: false },
    loggers: { list: [] }, filters: { by: {} }, view: { ...DEFAULT_VIEW }, captures: { list: [] },
  };
}

/** The lab board example with its presets, plus a Pico port profile with a logger, a macro and a filter turned off. */
function setup(): { parts: SessionParts; lab: LinkShown; pico: LinkShown } {
  const d = DEVICES.find((x) => x.id === 'lab-board') ?? DEVICES[0];
  const sid = exampleSourceId(d.id);
  const rules: ColorRule[] = [], tiles: TileSpec[] = [], loggers: LoggerEntry[] = [], ms: Macro[] = [];
  for (const c of d.colourRules) rules.push(ruleFromPreset(c, rules));
  for (const t of d.tiles) tiles.push(tileFromPreset(t, sid, tiles));
  for (const m of d.macros) ms.push(macroFromPreset(m, ms));
  const fl: FilterSpec[] = [];
  for (const v of d.viewExclude) fl.push({ id: newFilterId(fl), text: v, regex: true, caseSensitive: true, mode: 'hide', on: true });
  d.loggers.forEach((l, i) => {
    const spec = cleanSpec(checkLoggerSpec({ ...fromPreset(l) }).value!);
    loggers.push({ id: `l${i + 1}`, port: `device:${d.id}`, portName: d.id, spec, on: true, colour: PALETTE[i % 4], dest: 'browser' });
  });
  const pico = checkProfile({ ...defaultProfile({ usbVendorId: 0x2e8a, usbProductId: 0x0009 }, 5), name: 'Bench Pico', connectCommands: ['status'] })!;
  loggers.push({ id: 'l9', port: 'usb:2e8a-0009', portName: 'Bench Pico', spec: cleanSpec(checkLoggerSpec({ name: 'pico', format: 'text' }).value!), on: true, colour: PALETTE[0], dest: 'browser' });
  const parts: SessionParts = {
    ...empty(),
    ports: { list: [pico] },
    macros: { sets: { [`device:${d.id}`]: checkMacros(ms), [pico.id]: checkMacros([macroFromPreset({ label: 'pm', text: 'status' } as never, [])]) } },
    rules: { list: checkRules(rules) },
    // V2a: the page holds the model (D506): captures, loggers picking values, tiles of a port and a value
    ...((m) => ({ tiles: { list: m.tiles, collapsed: false }, loggers: { list: m.loggers }, captures: { list: m.captures } }))(migrate({ loggers, tiles: checkTiles(tiles) })),
    filters: { by: { [sid]: fl, 'port-1': [{ id: 'f1', text: 'debug', regex: false, caseSensitive: false, mode: 'hide', on: false }] } },
  };
  return {
    parts,
    lab: { id: sid, key: `device:${d.id}`, device: d.id, profile: null },
    pico: { id: 'port-1', key: 'usb:2e8a-0009', profile: pico },
  };
}

/** Link → hash → decoded → session → the parts after Open in a fresh page. */
async function through(parts: SessionParts, shown: LinkShown, fallback: LinkShown | null) {
  const link = linkOf(parts, shown);
  const enc = await encodeLink(link);
  assert.ok(enc.value, 'fits in a link');
  const dec = await decodeLink(withLink('', enc.value!));
  assert.ok(dec.setup, `decodes: ${dec.error}`);
  assert.deepEqual(dec.problems, []);
  const s = sessionOfLink(dec.setup!, fallback?.key ?? null, 7);
  const open = fallback ? [{ id: fallback.id, kind: (fallback.device ? 'device' : 'port') as 'device' | 'port', device: fallback.device, key: fallback.key, profile: fallback.profile?.id ?? null }] : [];
  const plan = planOpen(s, empty(), { open, fallback: fallback ? { key: fallback.key, name: 'shown' } : null, startLoggers: true, palette: PALETTE });
  return { link, enc: enc.value!, s, plan };
}

test('an example link opened in a fresh page gives the same setup (the round trip, deep-equal)', async () => {
  const { parts, lab } = setup();
  const { link, s, plan } = await through(parts, lab, lab);
  assert.equal(link.example, lab.device);
  assert.deepEqual(s.sources, [{ kind: 'device', device: lab.device }]);
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.examples, [], 'already open');
  assert.deepEqual(planOpen(s, empty(), { open: [], fallback: null, startLoggers: true, palette: PALETTE }).examples, [lab.device], 'the example opens');
  // the page after Open, linked again: deep-equal to the first link
  const again = linkOf(plan.after, lab);
  assert.deepEqual(again, link);
  assert.deepEqual(plan.after.loggers.list.map((e) => e.port), parts.loggers.list.filter((e) => e.port === lab.key).map(() => lab.key));
});

test('a port profile link keeps the profile, its macros, loggers and a filter turned off', async () => {
  const { parts, pico } = setup();
  const { link, s, plan } = await through(parts, pico, pico);
  assert.equal(link.profile?.name, 'Bench Pico');
  assert.deepEqual(link.loggers.map((l) => l.name), ['pico']);
  assert.equal(s.profiles[0].id, pico.profile!.id, 'the profile id comes from its device IDs');
  assert.deepEqual(plan.ports, [], 'a link never opens a port by itself');
  const again = linkOf(plan.after, { ...pico, profile: plan.after.ports.list[0] });
  assert.deepEqual(again, link);
  assert.equal(plan.after.filters.by['port-1'][0].on, false);
});

test('a runaway regex in a link is left out by the session checks', async () => {
  const { parts, lab } = setup();
  parts.loggers.list.push({ id: 'l99', port: lab.key, portName: 'x', spec: { name: 'bad', format: 'csv', capture: { kind: 'regex', pattern: '^(?<x>(.+)+Z)$' } } as never, on: true, colour: PALETTE[1], dest: 'browser' });
  const link = linkOf(parts, lab);
  const enc = await encodeLink(link);
  const dec = await decodeLink(withLink('#a=1', enc.value!));
  const s = sessionOfLink(dec.setup!, null);
  const pats = sessionPatterns(s).filter((p) => p.pattern.includes('(.+)+'));
  assert.ok(pats.length >= 1, 'the pattern goes to the trial');
  const kept = withoutRunaways(s, pats.map((p) => ({ ...p, kind: 'runaway' as const, ms: 1003 })));
  assert.ok(!kept.session.loggers.some((l) => l.spec.name === 'bad'));
  assert.ok(kept.problems.some((p) => p.name === 'bad'));
});

test('a setup over the limit is refused with its length', async () => {
  const { parts, lab } = setup();
  const base: ColorRule = { id: 'r', text: 'x', regex: false, caseSensitive: false, scope: 'line', target: 'fg', colour: '#ff0000', on: true };
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 400; i++) parts.rules.list.push({ ...base, id: `r${i}`, text: Array.from({ length: 40 }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('') });
  const enc = await encodeLink(linkOf(parts, lab));
  assert.equal(enc.error, 'too-long');
  assert.ok((enc as { length: number }).length > 8000);
});
