// G5 (docs/debug-log/plan.md, "Keeping faults on long runs"): the cap counts stored bytes (a part compressed after it
// closed frees its plain size, one not compressed counts plain), each part knows the time of its first and last line,
// a `dropped` line names the span of time the cap removed, and a `summary-hour` checkpoint every hour survives a crash
// (the file read back without `stop`). All on the fake clock.

import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeDebugClock, MemoryDir, T0 } from './fakes';
import { DebugLog } from './record';
import { CAPTURES_CAP_BYTES, DEFAULT_CAP_BYTES, EVENTS_CAP_BYTES, MB, PartsSink, TRACE_CAP_BYTES, storedSize } from './sink';
import { fixedZone } from '../serial/logger/format';

const ENC = new TextEncoder();
const bytes = (n: number): Uint8Array => ENC.encode('x'.repeat(n - 1) + '\n');
const KB = 1024;

/** The non-comment lines as [time, source, kind, details]. */
const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
const kinds = (text: string, kind: string): string[][] => rows(text).filter((r) => r[2] === kind);
function kv(details: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of details.split('; ')) {
    const at = p.indexOf('=');
    if (at > 0) out[p.slice(0, at)] = p.slice(at + 1);
  }
  return out;
}

test('the default caps are named: trace 200 MB (the default), events 1 GB, captures 500 MB', () => {
  assert.equal(TRACE_CAP_BYTES, 200 * MB);
  assert.equal(EVENTS_CAP_BYTES, 1024 * MB);
  assert.equal(CAPTURES_CAP_BYTES, 500 * MB);
  assert.equal(DEFAULT_CAP_BYTES, TRACE_CAP_BYTES);
  assert.equal(new PartsSink(new MemoryDir()).capBytes, TRACE_CAP_BYTES);
});

test('a compressed part frees its plain size from the cap; a part not compressed counts plain', async () => {
  const dir = new MemoryDir();
  const sink = new PartsSink(dir, { capBytes: 256 * KB, partBytes: 64 * KB });
  for (let i = 0; i < 3; i++) await sink.write(bytes(64 * KB), { first: T0 + i * 1000, last: T0 + i * 1000 + 999 });
  assert.deepEqual(sink.parts().map((p) => [p.name, p.n, p.bytes, p.stored, p.first, p.last]), [
    ['part-1', 1, 64 * KB, null, T0, T0 + 999],
    ['part-2', 2, 64 * KB, null, T0 + 1000, T0 + 1999],
    ['part-3', 3, 64 * KB, null, T0 + 2000, T0 + 2999],
  ]);
  assert.equal(sink.storedBytes, 192 * KB);
  // The part being written and a name the sink does not hold change nothing.
  assert.equal(sink.packed('part-3', 1000), false);
  assert.equal(sink.packed('part-9', 1000), false);
  assert.equal(sink.storedBytes, 192 * KB);
  // Two closed parts compressed 10:1: they count at their stored size, the plain bytes kept stay.
  assert.equal(sink.packed('part-1', 6 * KB), true);
  assert.equal(sink.packed('part-2', 6 * KB), true);
  assert.equal(sink.storedBytes, 64 * KB + 12 * KB);
  assert.equal(sink.plainBytes, 192 * KB);
  // Packed again (a part recompressed): counted once, at the new size.
  assert.equal(sink.packed('part-2', 5 * KB), true);
  assert.equal(sink.storedBytes, 64 * KB + 11 * KB);
  // Two more plain parts fit (64 + 11 + 128 = 203 kB of 256 kB): with all five plain (320 kB) the cap would have dropped.
  for (let i = 3; i < 5; i++) await sink.write(bytes(64 * KB), { first: T0 + i * 1000, last: T0 + i * 1000 + 999 });
  assert.equal(sink.storedBytes, 192 * KB + 11 * KB);
  assert.equal(sink.droppedBytes, 0, 'nothing dropped: compressed parts left room');
  await sink.write(bytes(64 * KB), { first: T0 + 5000, last: T0 + 5999 });
  // Past the cap (267 kB) the oldest part but the first went: part-2, which freed only the 5 kB it took on disk though
  // it held 64 kB of text, so part-3 (plain) went too.
  assert.deepEqual(sink.droppedParts.map((p) => p.name), ['part-2', 'part-3']);
  assert.equal(sink.droppedBytes, 128 * KB);
  assert.equal(sink.droppedStoredBytes, 5 * KB + 64 * KB);
  assert.equal(sink.storedBytes, 6 * KB + 3 * 64 * KB);
  await sink.write(bytes(1), { first: T0 + 6000, last: T0 + 6000 });
  assert.ok(sink.storedBytes <= sink.capBytes, `stored ${sink.storedBytes}`);
  assert.equal(sink.storedBytes, sink.parts().reduce((n, p) => n + storedSize(p), 0));
  assert.equal(sink.plainBytes, sink.parts().reduce((n, p) => n + p.bytes, 0));
  assert.deepEqual([...dir.files.keys()], sink.parts().map((p) => p.name));
});

/** A log writing about 64 kB of SCPI trace a minute, with a part closed and "compressed" 10:1 every 5 minutes when
 * `pack` is on (as Instrument control's "Compress while logging" does). */
async function run(pack: boolean, minutes: number) {
  const clock = new FakeDebugClock();
  const dir = new MemoryDir(clock);
  const sink = new PartsSink(dir, { capBytes: 512 * KB, partBytes: 256 * KB });
  const log = new DebugLog({ tool: 'T', clock, sink, zone: fixedZone(60) });
  log.start(['scpi']);
  const payload = 'FETC? 1.234567E+00 '.repeat(3);
  for (let m = 1; m <= minutes; m++) {
    for (let s = 0; s < 60; s += 3) {
      for (let i = 0; i < 18; i++) log.line(clock.now(), 'HMC8012:1', 'scpi', 'reply', payload);
      await clock.advance(3000);
    }
    if (!pack) continue;
    // A closed part is compressed within the minute; the one being written closes every 5 minutes.
    for (const p of sink.parts().slice(0, -1)) if (p.stored === null) sink.packed(p.name, Math.round(p.bytes / 10));
    if (m % 5 === 0) sink.roll();
  }
  return { clock, dir, sink, log };
}

test('on a fake clock, compressing closed parts keeps about ten times the history in the same stored cap', async () => {
  const plain = await run(false, 60);
  const packed = await run(true, 60);
  assert.ok(plain.sink.droppedBytes > 0, 'plain: the cap dropped parts');
  assert.ok(plain.sink.storedBytes <= 512 * KB && plain.sink.plainBytes === plain.sink.storedBytes);
  assert.equal(packed.sink.droppedBytes, 0, 'compressed: nothing dropped in an hour');
  assert.ok(packed.sink.storedBytes <= 512 * KB, `stored ${packed.sink.storedBytes}`);
  assert.ok(packed.sink.plainBytes > 3 * 512 * KB, `kept ${packed.sink.plainBytes} plain`);
  const st = packed.log.stats();
  assert.deepEqual([st.storedBytes, st.plainBytes], [packed.sink.storedBytes, packed.sink.plainBytes]);
  // The summary says both.
  assert.match(packed.log.summaryLines().find((l) => l.startsWith('size: '))!, /^size: written_mb=[\d.]+; dropped_mb=0; kept_mb=[\d.]+; stored_mb=0\.\d+$/);
  // Run on: the compressed log drops too, later, and only to keep its stored bytes within the cap.
  const more = await run(true, 240);
  assert.ok(more.sink.droppedBytes > 0);
  assert.ok(more.sink.storedBytes <= 512 * KB);
  await Promise.all([plain.log.stop(), packed.log.stop(), more.log.stop()]);
});

test('a dropped line names the span of time the cap removed, from the first to the last line of its parts', async () => {
  const { dir, sink, log } = await run(false, 30);
  await log.stop();
  assert.ok(sink.droppedParts.length >= 3);
  const text = dir.all();
  // A dropped line is written in the next batch, so most of them went with later parts (step G6 puts them in the
  // events, kept whole); each that is kept names its own span, and `total_from` where the whole span dropped began.
  const dropped = kinds(text, 'dropped').map((r) => kv(r[3]));
  assert.ok(dropped.length >= 1);
  const iso = (ms: number): string => new Date(ms + 3_600_000).toISOString().replace('Z', '+01:00');
  for (const d of dropped) {
    const at = sink.droppedParts.findIndex((p) => iso(p.first!) === d.from);
    assert.ok(at >= 0, d.from);
    const gone = sink.droppedParts.slice(at, at + Number(d.parts));
    assert.equal(d.to, iso(gone[gone.length - 1].last!));
    assert.equal(Number(d.span_s), Math.round((gone[gone.length - 1].last! - gone[0].first!) / 1000));
    assert.equal(Number(d.bytes), gone.reduce((s, p) => s + p.bytes, 0));
    assert.equal(Number(d.stored_bytes), gone.reduce((s, p) => s + storedSize(p), 0));
    assert.equal(d.total_from, iso(sink.droppedParts[0].first!));
  }
  const last = dropped[dropped.length - 1];
  assert.equal(last.to, iso(sink.droppedParts[sink.droppedParts.length - 1].last!), 'the last dropped line says the latest part dropped');
  assert.equal(Number(last.total_bytes), sink.droppedBytes);
  // The spans follow on: what went is a run of time after the first part, each part beginning after the one before.
  for (let i = 1; i < sink.droppedParts.length; i++) assert.ok(sink.droppedParts[i].first! >= sink.droppedParts[i - 1].last!);
  assert.ok(sink.droppedParts[0].first! >= sink.parts()[0].last!);
  // Each part's first and last time is that of its own first and last line.
  for (const p of sink.parts()) {
    const r = rows(dir.text(p.name));
    if (r.length === 0) continue;
    assert.equal(iso(p.first!), r[0][0], p.name);
    assert.equal(iso(p.last!), r[r.length - 1][0], p.name);
  }
});

test('a summary-hour checkpoint goes into the file every hour, at once, and a crash (no stop) keeps the last one', async () => {
  const clock = new FakeDebugClock();
  const dir = new MemoryDir(clock);
  const sink = new PartsSink(dir);
  const log = new DebugLog({ tool: 'Test tool', clock, sink, zone: fixedZone(60) });
  log.start(['lag', 'scpi']);
  log.lag('worker', 420, clock.now() + 1000);
  for (let h = 0; h < 3; h++) {
    for (let m = 0; m < 60; m++) {
      log.line(clock.now(), 'HMC8012:1', 'scpi', 'reply', 'cmd=FETC?; ms=4');
      await clock.advance(h === 2 && m === 59 ? 59_990 : 60_000);
    }
  }
  // 10 ms before the third hour: two checkpoints in the file.
  assert.equal(kinds(dir.all(), 'summary-hour').length, 2);
  await clock.advance(10);
  // The third is written at once (not at the next 3 s batch): the file read back now, as after a crash, holds it.
  const text = dir.all();
  assert.ok(!text.includes('\tdebuglog\tstop\t'), 'not stopped');
  const marks = kinds(text, 'summary-hour');
  assert.deepEqual(marks.map((r) => [r[0], r[1], r[3]]), [
    ['2026-12-15T10:30:00.000+01:00', 'debuglog', 'n=1; since_s=3600'],
    ['2026-12-15T11:30:00.000+01:00', 'debuglog', 'n=2; since_s=7200'],
    ['2026-12-15T12:30:00.000+01:00', 'debuglog', 'n=3; since_s=10800'],
  ]);
  const last = text.slice(text.lastIndexOf('\tsummary-hour\t')).split('\n').slice(1).filter((l) => l.startsWith('# summary-hour: '));
  assert.equal(last[0], '# summary-hour: summary: Test tool debug log from 2026-12-15T09:30:00.000+01:00 to 2026-12-15T12:30:00.000+01:00 (10800 s)');
  assert.ok(last.includes('# summary-hour: on: lag, scpi'), last.join('\n'));
  assert.ok(last.some((l) => /^# summary-hour: lines: log=\d+; scpi=180$/.test(l)), last.join('\n'));
  assert.ok(last.includes('# summary-hour: lag worker: over50=1; over250=1; over1000=0; worst_ms=420; worst_at=2026-12-15T09:30:01.000+01:00'), last.join('\n'));
  assert.ok(last.some((l) => /^# summary-hour: size: written_mb=[\d.]+; dropped_mb=0; kept_mb=[\d.]+; stored_mb=[\d.]+$/.test(l)), last.join('\n'));
  // The final summary at stop stays the plain `# summary:` block; no checkpoint, timer or line after it.
  await log.stop();
  const after = dir.all();
  assert.equal(kinds(after, 'summary-hour').length, 3);
  assert.ok(after.includes('\n# summary: Test tool debug log from '));
  assert.equal(clock.live, 0);
  await clock.advance(7_200_000);
  assert.equal(dir.all(), after);
});

test('a short summaryMs gives a checkpoint at that period (the option)', async () => {
  const clock = new FakeDebugClock();
  const dir = new MemoryDir(clock);
  const log = new DebugLog({ tool: 'T', clock, sink: new PartsSink(dir), zone: fixedZone(60), summaryMs: 600_000 });
  log.start(['lag']);
  await clock.advance(1_800_000);
  assert.deepEqual(kinds(dir.all(), 'summary-hour').map((r) => kv(r[3]).n), ['1', '2', '3']);
  await log.stop();
});
