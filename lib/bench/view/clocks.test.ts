import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { en as b1bEn, nb as b1bNb } from '../../ui/i18n/benchB1b';
import { en as b2En, nb as b2Nb } from '../../ui/i18n/benchB2';

import type { FileView, InstrumentView } from '../worker/protocol';
import { ageWords, clockWords, combineWhy, offsetSize, setChoice, settable } from './clocks';
import { whyOf } from './console';
import { NOT_TRIED } from '../scpi/policy';

const clock = (offsetS: number, uncMs = 4, t = 1_000_000) => ({ offsetS, uncMs, t, why: 'connect' as const });

test('M6a a measured offset in words: ahead, behind, level; ms under a second; its age', () => {
  assert.deepEqual(clockWords(clock(-6.1164, 3.6)), { key: 'bench.clock.behind', vars: { size: '6.116 s', unc: '4' } });
  assert.deepEqual(clockWords(clock(15.716, 2)), { key: 'bench.clock.ahead', vars: { size: '15.716 s', unc: '2' } });
  assert.deepEqual(clockWords(clock(0.038, 0.4)), { key: 'bench.clock.ahead', vars: { size: '38 ms', unc: '1' } });
  assert.deepEqual(clockWords(clock(-0.0004)), { key: 'bench.clock.level', vars: { unc: '4' } });
  assert.equal(offsetSize(-0.9996), '1.000 s');
  assert.equal(offsetSize(0.9994), '999 ms');
  const c = clock(1);
  assert.equal(ageWords(c, c.t + 10_000).key, 'bench.clock.ageNow');
  assert.deepEqual(ageWords(c, c.t + 125_000), { key: 'bench.clock.ageMin', vars: { n: '2' } });
  assert.deepEqual(ageWords(c, c.t + 3 * 3_600_000), { key: 'bench.clock.ageH', vars: { n: '3' } });
  assert.deepEqual(ageWords(c, c.t + 2 * 86_400_000), { key: 'bench.clock.ageD', vars: { n: '2' } });
});

const inst = (key: string, driver: 'hmc8012' | 'hmc8042' | 'generic', status: string, logging: boolean | null = false, simulated = true) =>
  ({ key, driver, status, simulated, meter: driver === 'hmc8012' ? { logging } : null, supply: driver === 'hmc8042' ? {} : null }) as unknown as InstrumentView;

test('X9 (D81) a real instrument cannot be ticked until clock-set is allowed on real ones, with the sentence why', () => {
  const untried = { key: 'bench.untried' };
  assert.deepEqual(setChoice(inst('m1', 'hmc8012', 'connected', false, false)), { key: 'm1', supply: false, can: false, ticked: false, note: untried });
  assert.deepEqual(setChoice(inst('s1', 'hmc8042', 'connected', false, false)), { key: 's1', supply: true, can: false, ticked: false, note: untried });
  assert.deepEqual(setChoice(inst('m1', 'hmc8012', 'connected', false, false), ['clock-set']), { key: 'm1', supply: false, can: true, ticked: true, note: null });
  assert.deepEqual(whyOf(NOT_TRIED), untried);
  assert.deepEqual(whyOf('USB 0aad:0135 (3) is not known to be an HMC8012 meter, so nothing was sent: switch the instrument off and on, then connect again.'), { key: 'bench.stream.why.notMeter' });
  for (const words of [b1bEn, b1bNb]) assert.ok((words as Record<string, string>)['bench.untried'].length > 20);
});

test('M6a set clocks (D75): a meter ticked only when its own log is known off, a supply never by default', () => {
  assert.deepEqual(setChoice(inst('m1', 'hmc8012', 'connected', false)), { key: 'm1', supply: false, can: true, ticked: true, note: null });
  assert.deepEqual(setChoice(inst('m2', 'hmc8012', 'connected', true)), { key: 'm2', supply: false, can: false, ticked: false, note: { key: 'bench.clock.ownLog' } });
  assert.deepEqual(setChoice(inst('m3', 'hmc8012', 'connected', null)), { key: 'm3', supply: false, can: true, ticked: false, note: { key: 'bench.clock.ownLogUnknown' } });
  assert.deepEqual(setChoice(inst('s1', 'hmc8042', 'connected')), { key: 's1', supply: true, can: true, ticked: false, note: { key: 'bench.clock.supplyNote' } });
  const list = [inst('a', 'hmc8012', 'connected'), inst('b', 'hmc8012', 'paused'), inst('c', 'generic', 'connected'), inst('d', 'hmc8042', 'connected'), inst('e', 'hmc8042', 'lost')];
  assert.deepEqual(settable(list).map((i) => i.key), ['a', 'd']);
});

const file = (name: string, state: FileView['state'] = 'ready', kind: FileView['kind'] = 'data') => ({ name, state, kind }) as FileView;

test('M6a the files a combined file takes: finished data files of every reading of an HMC8012 or HMC804x', () => {
  assert.equal(combineWhy(file('HMC8012_029970603_3.CSV')), '');
  assert.equal(combineWhy(file('HMC8042_123456_1.csv', 'interrupted')), '');
  assert.equal(combineWhy(file('HMC8012_029970603_3_avg10s.csv')), 'bench.comb.no.mean');
  assert.equal(combineWhy(file('HMC8012_029970603_4.CSV', 'writing')), 'bench.comb.no.writing');
  assert.equal(combineWhy(file('HMC8012_029970603_4.CSV', 'closing')), 'bench.comb.no.writing');
  assert.equal(combineWhy(file('Combined_2026-12-16_010203.csv', 'ready', 'combined')), 'bench.comb.no.kind');
  assert.equal(combineWhy(file('InstrumentControl_events_2026-12-16_010203.txt', 'ready', 'events')), 'bench.comb.no.kind');
  assert.equal(combineWhy(file('B0008.CSV', 'ready', 'stick')), 'bench.comb.no.kind');
});

test('M6a the worker\'s reasons for clocks and combined files are said in the page\'s words', () => {
  const cases: [string, string, Record<string, string>?][] = [
    ['Its own log runs: setting its clock would make that log’s timestamps jump.', 'bench.clock.why.ownLog'],
    ['It answered "2" when asked whether its own log runs.', 'bench.clock.why.ownLogUnknown'],
    ['It did not say whether its own log runs: no answer', 'bench.clock.why.ownLogUnknown'],
    ['A supply is set only when it is ticked: the tool cannot tell whether it logs on its own (its Log is not read).', 'bench.clock.why.supply'],
    ['It is paused for its front panel: let the tool read it again first.', 'bench.con.why.paused'],
    ['It is not connected.', 'bench.clock.why.notConnected'],
    ['No such instrument.', 'bench.con.why.gone'],
    ['Its clock could not be read, so it was not set: no tick', 'bench.clock.why.unread', { why: 'no tick' }],
    ['A combined file is being made: wait for it to finish.', 'bench.comb.why.busy'],
    ['HMC8012_1_2.CSV is still being written: stop its log first.', 'bench.comb.why.writing', { name: 'HMC8012_1_2.CSV' }],
    ['HMC8012_1_2.CSV and HMC8012_1_3.CSV of HMC8012 1 overlap in time: combine them one at a time.', 'bench.comb.why.overlap', { a: 'HMC8012_1_2.CSV', b: 'HMC8012_1_3.CSV', inst: 'HMC8012 1' }],
    ['X.CSV does not say the meter\'s ADC rate: its reading period is not known.', 'bench.comb.why.period', { name: 'X.CSV' }],
    ['X.CSV is not a data file of Instrument control.', 'bench.comb.why.notData', { name: 'X.CSV' }],
  ];
  for (const [text, key, vars] of cases) assert.deepEqual(whyOf(text), vars === undefined ? { key } : { key, vars }, text);
  assert.deepEqual(whyOf('Something new.'), { key: 'bench.con.why.other', vars: { why: 'Something new.' } });
});

test('M6a every word key the clocks and the combined file say has English and Bokmål words', () => {
  const en: Record<string, string> = { ...b1bEn, ...b2En };
  const nb: Record<string, string> = { ...b1bNb, ...b2Nb };
  const keys = ['bench.clock.ahead', 'bench.clock.behind', 'bench.clock.level', 'bench.clock.ageNow', 'bench.clock.ageMin', 'bench.clock.ageH', 'bench.clock.ageD',
    'bench.clock.supplyNote', 'bench.clock.ownLog', 'bench.clock.ownLogUnknown', 'bench.comb.no.kind', 'bench.comb.no.mean', 'bench.comb.no.model', 'bench.comb.no.writing',
    'bench.clock.r.set', 'bench.clock.r.measured', 'bench.clock.r.refused', 'bench.clock.r.failed', 'bench.busy.clocks', 'bench.busy.combine', 'bench.busy.setting'];
  const source = readFileSync(require.resolve('./console'), 'utf8');
  for (const m of source.matchAll(/'((?:clock|comb)\.why\.[a-zA-Z]+)'/g)) keys.push(`bench.${m[1]}`);
  assert.ok(keys.length > 30, String(keys.length));
  for (const k of keys) {
    assert.ok(typeof en[k] === 'string' && en[k] !== '', `English ${k}`);
    assert.ok(typeof nb[k] === 'string' && nb[k] !== '', `Bokmål ${k}`);
    assert.deepEqual([...nb[k].matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort(), [...en[k].matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort(), `the same values in ${k}`);
  }
});
