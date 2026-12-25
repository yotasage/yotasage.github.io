// G8b (BL586, docs/debug-log/retention.md "The owner's answers on the open points"): a long episode open when the log
// ended without a stop. The hourly `summary-hour` line carries it (here every 10 minutes); the log is read back as a
// crash leaves it (no stop, the last batch maybe lost), and the next load closes the episode with `episode-end
// cut=yes; still_going=unknown` at the last line's time, as a new last part of the events; a load after that writes
// nothing again; a session another tab holds, or this worker's own, is left as it is. Through the worker: a reload
// of a bench whose storage holds such a folder writes the part and lists it.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { fixedZone } from '../../serial/logger/format';
import { TraceBus } from '../../debuglog/bus';
import { kv, MemCaptureSink, rows } from '../../debuglog/captureTestKit';
import { FakeDebugClock, MemoryDir } from '../../debuglog/fakes';
import { DebugLog } from '../../debuglog/record';
import { PartsSink } from '../../debuglog/sink';
import { scanEpisodes } from '../../debuglog/episodeCut';
import { DEC } from '../log/testrig';
import { DEBUG_DIR, type DebugEnv } from './debuglog';
import { parseIndex, readFound, INDEX_SUFFIX } from './debugindex';
import type { FileView } from './protocol';
import { makeRig } from './testrig';

const S = 1000;
const MIN = 60 * S;
const SESSION = 'S0cut';
const FOLDER = 'InstrumentControl_debug_2026-12-15_09-30-00';

/** A debug log with captures and episodes (opening 2 min), the checkpoint every 10 min, and meter M2 timing out
 * every second from 35 s on while M1 is polled ten times a second; `ms` of it, then no stop (a crash). Returns the
 * events' parts as the sink wrote them. */
async function crashed(ms: number): Promise<{ parts: Map<string, string>; caps: MemCaptureSink }> {
  const clock = new FakeDebugClock();
  const bus = new TraceBus();
  const dir = new MemoryDir(clock);
  const events = new PartsSink(dir, { capBytes: 1 << 30, partBytes: 256 * 1024, prefix: `${SESSION}_part-`, suffix: '.txt' });
  const caps = new MemCaptureSink();
  const log = new DebugLog({
    tool: 'Instrument control', clock, sink: events, zone: fixedZone(60), summaryMs: 10 * MIN,
    trace: { bus, sink: new PartsSink(new MemoryDir(clock), { prefix: `${SESSION}_trace-`, suffix: '.txt' }), mode: 'folded', captures: { sink: caps, engine: { episodes: { openingMs: 2 * MIN } } } },
  });
  log.start(['scpi']);
  const end = clock.now() + ms;
  let sent = NaN;
  while (clock.now() < end) {
    const t = clock.now();
    if (bus.on) {
      bus.add({ t, key: 'M1', kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
      bus.add({ t: t + 4, key: 'M1', kind: 'reply', cmd: 'FETC?', text: `+1.${Math.floor(t / 200) % 1000}E+00`, ms: 4 });
      if (t % S === 0 && t - (end - ms) >= 35 * S) {
        if (!Number.isNaN(sent)) bus.add({ t, key: 'M2', kind: 'timeout', cmd: 'FETC?', text: '', ms: t - sent });
        sent = t;
        bus.add({ t, key: 'M2', kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
      }
    }
    await clock.advance(100);
  }
  const parts = new Map<string, string>();
  for (const name of [...dir.files.keys()]) parts.set(name, dir.text(name));
  return { parts, caps };
}

/** The parts as files of a session folder (`FOLDER`) under `parent`. */
async function folderOf(parent: MemDir, parts: Map<string, string>): Promise<MemDir> {
  const d = await parent.getDirectoryHandle(FOLDER, { create: true });
  for (const [name, text] of parts) {
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(new TextEncoder().encode(text));
    await w.close();
  }
  return d;
}

const partFiles = (d: MemDir): string[] => d.names().filter((n) => /_part-\d+\.txt$/.test(n));
const text = (d: MemDir, name: string): string => DEC.decode((d.items.get(name) as MemFile).bytes());
const ofKind = (t: string, kind: string): { time: string; d: Record<string, string> }[] => rows(t).filter((f) => f[2] === kind).map((f) => ({ time: f[0], d: kv(f[3] ?? '') }));

test('G8b an episode open at a crash: the checkpoint carries it, the next load closes it cut, once', async () => {
  const { parts } = await crashed(14 * MIN);
  const all = [...parts.values()].join('');
  // The checkpoint at 10 minutes: the episode, since when, its faults counted to the last minute line, its captures.
  const hour = ofKind(all, 'summary-hour');
  assert.equal(hour.length, 1);
  const begin = ofKind(all, 'episode-begin');
  assert.equal(begin.length, 1);
  const h = hour[0].d;
  assert.deepEqual([h.episode, h.episode_since, h.episode_captures, h.episode_samples], ['1', begin[0].d.since, '1', '0']);
  const before = ofKind(all.slice(0, all.indexOf('\tsummary-hour\t')), 'episode-minute').reduce((n, m) => n + Number(m.d.n), 0);
  assert.equal(h.episode_faults, `link-timeout M2 x${Number(/x(\d+)$/.exec(begin[0].d.faults)![1]) + before}`, 'the opening and the minute lines written');
  assert.match(all, /# summary-hour: episode 1: open since \S+; faults: link-timeout M2 x\d+; captures=1; samples=0\n/);
  assert.equal(ofKind(all, 'episode-end').length, 0, 'no end: the log was not stopped');

  // The next load: a new last part with the cut end at the last line's time.
  const top = new MemDir(DEBUG_DIR);
  const d = await folderOf(top, parts);
  const was = partFiles(d);
  const found = await readFound(d, () => Date.parse('2026-12-15T12:00:00Z'), () => true);
  const now = partFiles(d);
  assert.equal(now.length, was.length + 1);
  const added = now.find((n) => !was.includes(n))!;
  assert.equal(added, `${SESSION}_part-${was.length + 1}.txt`);
  const cut = text(d, added);
  assert.match(cut, /^# episode cut: the log ended without a stop while episode 1 was going; .*\(2026-12-15T12:00:00.000Z\)/);
  const end = ofKind(cut, 'episode-end');
  assert.equal(end.length, 1);
  const lastLine = rows(all).at(-1)![0];
  const minutes = ofKind(all, 'episode-minute').reduce((n, m) => n + Number(m.d.n), 0);
  const hits = Number(/x(\d+)$/.exec(begin[0].d.faults)![1]) + minutes;
  const samples = ofKind(all, 'capture-begin').filter((c) => c.d.reason === 'episode-sample').length;
  assert.equal(samples, 1, 'the sample at 10 minutes of the episode, after the checkpoint');
  assert.deepEqual(end[0].d, {
    episode: '1', since: begin[0].d.since, last: lastLine, length_s: String(Math.round((Date.parse(lastLine) - Date.parse(begin[0].d.since)) / 100) / 10),
    triggers: String(hits), faults: `link-timeout M2 x${hits}`, captures: '2', samples: '1', cut: 'yes', still_going: 'unknown',
  });
  assert.equal(rows(cut)[0][0], lastLine, 'at the last time the log saw anything');
  const ev = found.files.find((f) => f.which === 'events')!;
  assert.equal(ev.state, 'interrupted');
  assert.equal(ev.parts.at(-1), added);
  assert.equal(ev.size, [...parts.entries()].filter(([n]) => n.includes('_part-')).reduce((n, [, t]) => n + new TextEncoder().encode(t).length, 0) + cut.length);
  const idx = parseIndex(text(d, `${SESSION}${INDEX_SUFFIX}`))!;
  assert.ok(idx.whole && idx.events.some((p) => p.name === added), 'the index lists the new part');
  assert.equal(scanEpisodes(all + cut).open, null, 'read again, the episode is closed');

  // Loaded again: nothing written (the index is whole, and the end is after the checkpoint anyway).
  const again = await readFound(d, () => Date.now(), () => true);
  assert.deepEqual(partFiles(d), now);
  assert.equal(again.files.find((f) => f.which === 'events')!.size, ev.size);
  d.items.delete(`${SESSION}${INDEX_SUFFIX}`);
  await readFound(d, () => Date.now(), () => true);
  assert.deepEqual(partFiles(d), now, 'without the index too: the end is found after the checkpoint');

  // A session a tab holds (or no permission given): nothing written.
  const other = await folderOf(new MemDir(DEBUG_DIR), parts);
  await readFound(other, () => Date.now(), (s) => s !== SESSION);
  await readFound(other, () => Date.now());
  assert.deepEqual(partFiles(other), was);
});

test('G8b an episode that began after the last checkpoint, and one in a log of under an hour, are closed too; an ended one is not', async () => {
  // No checkpoint at all (the first one would be at 10 minutes): the whole file is read.
  const short = await crashed(6 * MIN);
  assert.equal(ofKind([...short.parts.values()].join(''), 'summary-hour').length, 0);
  const d = await folderOf(new MemDir(DEBUG_DIR), short.parts);
  const was = partFiles(d);
  await readFound(d, () => Date.now(), () => true);
  const added = partFiles(d).filter((n) => !was.includes(n));
  assert.equal(added.length, 1);
  const e = ofKind(text(d, added[0]), 'episode-end')[0].d;
  assert.deepEqual([e.episode, e.cut, e.still_going, e.captures, e.samples], ['1', 'yes', 'unknown', '1', '0']);

  // Lines alone: a begin after the checkpoint, its end, and Mark now's capture not counted.
  const line = (t: string, src: string, kind: string, d: string): string => `2026-12-15T10:${t}+01:00\t${src}\t${kind}\t${d}\n`;
  const base = line('00:00.000', 'debuglog', 'summary-hour', 'n=1; since_s=3600');
  const opened = base + line('05:00.000', 'capture', 'episode-begin', 'episode=2; since=2026-12-15T09:55:00.000+01:00; opening_s=600; triggers=599; faults=link-timeout M2 x599; captures=1')
    + line('05:30.000', 'capture', 'capture-begin', 'name=capture-0009-mark; reason=mark; source=visitor')
    + line('06:00.000', 'capture', 'episode-minute', 'episode=2; trigger=link-timeout; source=M2; n=60');
  const s1 = scanEpisodes(opened);
  assert.deepEqual([s1.open?.episode, s1.open?.faults.get('link-timeout M2'), s1.open?.captures, s1.last], [2, 659, 1, '2026-12-15T10:06:00.000+01:00']);
  const s2 = scanEpisodes(opened + line('07:00.000', 'capture', 'episode-end', 'episode=2; still_going=no'));
  assert.equal(s2.open, null);
  const s3 = scanEpisodes(opened + line('07:00.000', 'debuglog', 'stop', 'lines=9'));
  assert.deepEqual([s3.open, s3.stopped], [null, true]);
});

/** A worker on `root` until its debug files are listed. */
async function load(root: MemDir, debug: DebugEnv): Promise<FileView[]> {
  const b = makeRig({ root, start: 2_000_000.25, debug: { storage: null, serial: null, ...debug } });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const list = (): FileView[] => b.state().files.filter((f) => f.kind === 'debug');
  for (let k = 0; k < 400 && list().length < 1; k++) {
    await new Promise((done) => setTimeout(done, 5));
    await b.clock.advance(100);
  }
  const out = list();
  await b.end();
  return out;
}

test('G8b through the worker: a reload closes the cut episode of a session no tab holds, and lists the part; one a tab holds is left', async () => {
  const { parts } = await crashed(12 * MIN);
  const root = new MemDir('bench');
  const d = await folderOf(await root.getDirectoryHandle(DEBUG_DIR, { create: true }), parts);
  const was = partFiles(d);
  const held = await load(root, { held: async () => new Set([SESSION]) });
  assert.equal(held.length, 1);
  assert.deepEqual(partFiles(d), was, 'held by a tab: nothing written');
  // The index was rebuilt whole by that load: remove it, as after a crash before any index was written.
  d.items.delete(`${SESSION}${INDEX_SUFFIX}`);
  const files = await load(root, { held: async () => new Set() });
  const added = partFiles(d).filter((n) => !was.includes(n));
  assert.equal(added.length, 1);
  assert.equal(ofKind(text(d, added[0]), 'episode-end')[0].d.cut, 'yes');
  const ev = files.find((f) => !f.name.includes('_trace'))!;
  assert.equal(ev.state, 'interrupted');
  const total = partFiles(d).reduce((n, p) => n + (d.items.get(p) as MemFile).size, 0);
  assert.equal(ev.size, total, 'the listed size counts the new part');
});
