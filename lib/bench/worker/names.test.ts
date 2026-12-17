// K1 (D65): nicknames. Kept with the remembered instruments (a new worker knows them), written as `name=` on the
// `connect` and `present` lines and as a `nickname` line when changed, shown in the state, never in a data file's
// name or header.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { DEC, eventLines } from '../log/testrig';
import { REMEMBERED_FILE } from './core';
import { cleanNickname, NICKNAME_MAX, nicknameRefusal, Nicknames } from './names';
import type { FileView } from './protocol';
import { connected, makeRig, M1, M2, S1, SERIALS, type Rig } from './testrig';

const remembered = (root: MemDir): { key: string; name?: string }[] => JSON.parse(DEC.decode(root.file(REMEMBERED_FILE).bytes()));
/** Every events file of this session, oldest first, as lines of fields. */
const allEvents = (r: Rig): string[][] => r.files('events').filter((f) => f.current).flatMap((f) => eventLines(r.text(f)));
const field = (details: string, name: string): string | null => {
  for (const p of details.split('; ')) if (p.startsWith(`${name}=`)) return p.slice(name.length + 1);
  return null;
};

test('K1 a nickname is checked, cleaned and counted in characters, not bytes', () => {
  assert.equal(cleanNickname('  Left meter  '), 'Left meter');
  assert.equal(cleanNickname('Mäler'), 'Mäler', 'NFC');
  assert.equal(nicknameRefusal(''), null);
  assert.equal(nicknameRefusal('P side (DAC out)'), null);
  assert.equal(nicknameRefusal('æøå'.repeat(8)), null, '24 characters of two bytes each');
  assert.equal(nicknameRefusal('\u{1F50C}'.repeat(NICKNAME_MAX)), null, '24 characters outside the BMP');
  assert.match(nicknameRefusal('x'.repeat(NICKNAME_MAX + 1)) ?? '', /at most 24 characters \(this one has 25\)/);
  for (const bad of ['a;b', 'a\tb', 'a\nb', 'a\rb', 'a\u0000b', 'a\u007fb', 'a\u0085b', 'a b', 'a b']) assert.match(nicknameRefusal(bad) ?? '', /cannot hold/, JSON.stringify(bad));
  const n = new Nicknames();
  n.load([{ key: 'A:1', model: 'A', serial: '1', firmware: '', driver: 'generic', usb: '', lastSeen: 0, name: ' Kept ' }, { key: 'A:2', model: 'A', serial: '2', firmware: '', driver: 'generic', usb: '', lastSeen: 0, name: 'bad;one' }]);
  assert.deepEqual([n.get('A:1'), n.get('A:2'), n.get('A:3')], ['Kept', '', '']);
  assert.equal(n.set('A:1', ''), 'Kept');
  assert.deepEqual(n.into([{ key: 'A:1', model: 'A', serial: '1', firmware: '', driver: 'generic', usb: '', lastSeen: 0, name: 'stale' }]).map((r) => r.name), [undefined]);
});

test('K1 a nickname is in the state and the events file, kept across a new worker, and never in a data file', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root });
  await r.run(r.client.nickname(M1, '  Left meter '));
  await r.run(r.client.nickname(S1, 'P side'));
  await assert.rejects(r.run(r.client.nickname(M2, 'a;b')), /cannot hold/);
  await assert.rejects(r.run(r.client.nickname(M2, 'x'.repeat(25))), /at most 24/);
  await assert.rejects(r.run(r.client.nickname('HMC8012:nobody', 'x')), /No instrument/);
  assert.deepEqual([r.inst(M1).nickname, r.inst(M2).nickname, r.inst(S1).nickname], ['Left meter', '', 'P side']);
  // The same name again writes nothing.
  await r.run(r.client.nickname(M1, 'Left meter'));
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  await r.run(r.client.stopLog());
  // A second run: its events file starts with `present` lines that carry the names.
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(1500);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const ev = allEvents(r);
  const named = ev.filter((f) => f[2] === 'nickname').map((f) => [f[1], f[3]]);
  assert.deepEqual(named, [[M1, 'from=; to=Left meter'], [S1, 'from=; to=P side']]);
  const present = ev.filter((f) => f[2] === 'present');
  assert.equal(present.length, 4, 'the second file names the four instruments');
  for (const f of present) assert.equal(field(f[3], 'name'), f[1] === M1 ? 'Left meter' : f[1] === S1 ? 'P side' : null, `${f[1]} ${f[3]}`);
  for (const f of present) assert.match(f[3], /; port=[^;]+(; name=[^;]+)?; idn=[^;]+$/, 'the name between the port and the reply to *IDN?');
  // The data files: named by model and serial only (D50), and the names are nowhere in them.
  const data = r.files('data');
  assert.ok(data.length >= 5);
  for (const f of data as FileView[]) {
    assert.match(f.name, /^HMC80(12|42)_\d+_\d+\.CSV$/);
    const text = r.text(f);
    assert.ok(!text.includes('Left meter') && !text.includes('P side'), f.name);
  }
  assert.deepEqual(remembered(root).filter((x) => x.name !== undefined).map((x) => [x.key, x.name]).sort(), [[S1, 'P side'], [M1, 'Left meter']].sort());
  await r.end();

  // A new worker on the same storage: the names come back with the remembered list, before any connect.
  const r2 = makeRig({ root, start: 9_000_000.25 });
  await r2.run(r2.client.start());
  assert.deepEqual([r2.inst(M1).status, r2.inst(M1).nickname, r2.inst(S1).nickname, r2.inst(M2).nickname], ['absent', 'Left meter', 'P side', '']);
  await r2.run(r2.client.connect());
  await r2.clock.advance(1500);
  assert.deepEqual([r2.inst(M1).status, r2.inst(M1).nickname], ['connected', 'Left meter']);
  const connects = allEvents(r2).filter((f) => f[2] === 'connect');
  assert.equal(connects.length, 4);
  for (const f of connects) assert.equal(field(f[3], 'name'), f[1] === M1 ? 'Left meter' : f[1] === S1 ? 'P side' : null, f[3]);
  assert.match(connects.find((f) => f[1] === M1)?.[3] ?? '', new RegExp(`^serial=${SERIALS[0]}; model=HMC8012; firmware=01\\.207; port=[^;]+; name=Left meter; idn=HAMEG,HMC8012,${SERIALS[0]},01\\.207$`));
  // Cleared: the name goes from the state, the file and the next lines.
  await r2.run(r2.client.nickname(M1, '   '));
  assert.equal(r2.inst(M1).nickname, '');
  await r2.clock.advance(100);
  await r2.run(r2.client.note('after the clear'));
  assert.deepEqual(allEvents(r2).filter((f) => f[2] === 'nickname').map((f) => f[3]), ['from=Left meter; to=']);
  assert.deepEqual(remembered(root).filter((x) => x.name !== undefined).map((x) => x.key), [S1]);
  // Forgetting an instrument takes its name with it.
  await r2.run(r2.client.disconnect(S1));
  await r2.run(r2.client.forget(S1));
  await r2.clock.advance(100);
  assert.deepEqual(remembered(root).filter((x) => x.name !== undefined), []);
  await r2.end();
});

test('K1 a simulated instrument can have a name for the visit; it is not stored', async () => {
  const root = new MemDir('bench');
  const r = makeRig({ root });
  await r.run(r.client.start());
  await r.run(r.client.simulate(true));
  await r.clock.advance(1500);
  const sim = r.state().instruments.find((i) => i.simulated && i.model === 'HMC8012');
  assert.ok(sim);
  await r.run(r.client.nickname(sim.key, 'Pretend'));
  assert.equal(r.inst(sim.key).nickname, 'Pretend');
  await r.clock.advance(100);
  assert.ok(!root.items.has(REMEMBERED_FILE) || !remembered(root).some((x) => x.key === sim.key));
  await r.end();
});
