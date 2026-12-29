// G6b (docs/debug-log/plan.md, "Keeping faults on long runs"): the debug log as two files, events and trace, with the
// SCPI trace taken as tuples from a TraceBus and written in format 2 by the recorder's Trace2Writer. On the fake clock:
// the split (no trace line in the events, format-2 lines in the trace, `expand` of the trace equal to the tuples but
// the fold's losses), each trace mode, the trace's `dropped` lines in the events, each trace part readable on its own,
// and that a log that is off (or has no trace ticked) makes no trace file and leaves the bus without a listener.

import test from 'node:test';
import assert from 'node:assert/strict';

import { TraceBus, type TraceMode } from './bus';
import { FakeDebugClock, MemoryDir, T0 } from './fakes';
import { DebugLog } from './record';
import { PartsSink } from './sink';
import { expand, type ExpandedTuple } from './trace2';
import type { TraceTuple } from './tuple';
import { fixedZone } from '../serial/logger/format';

const KB = 1024;
const KEYS = ['HMC8012:1', 'HMC8012:2', 'HMC8042:3'];
const ms1 = (ms: number): number => Math.round(ms * 10) / 10;
const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
function kv(details: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of details.split('; ')) {
    const at = p.indexOf('=');
    if (at > 0) out[p.slice(0, at)] = p.slice(at + 1).replace(/^"(.*)"$/, '$1');
  }
  return out;
}

interface Rig {
  clock: FakeDebugClock;
  bus: TraceBus;
  evDir: MemoryDir;
  trDir: MemoryDir;
  events: PartsSink;
  trace: PartsSink;
  log: DebugLog;
  /** Every tuple handed to the bus, in order. */
  sent: TraceTuple[];
}

function rig(mode?: TraceMode, traceCap = 64 * 1024 * KB, tracePart?: number): Rig {
  const clock = new FakeDebugClock();
  const bus = new TraceBus();
  const evDir = new MemoryDir(clock);
  const trDir = new MemoryDir(clock);
  const events = new PartsSink(evDir, { capBytes: 1024 * 1024 * KB, prefix: 'events-', suffix: '.txt' });
  const trace = new PartsSink(trDir, { capBytes: traceCap, partBytes: tracePart, prefix: 'trace-', suffix: '.txt' });
  const log = new DebugLog({ tool: 'Test tool', clock, sink: events, trace: { bus, sink: trace, mode }, zone: fixedZone(60) });
  return { clock, bus, evDir, trDir, events, trace, log, sent: [] };
}

/** `seconds` of a poll as the bench's: each key `FETC?` every 26 ms (3–9 ms), the reading changing every 200 ms, a
 * state query every 2 s, and at 7 s a write, at 11 s a slow reply (80 ms), at 13 s a timeout. Times ≤ the clock. */
async function poll(r: Rig, seconds: number, from = 0): Promise<void> {
  const add = (u: TraceTuple): void => {
    if (r.bus.on) {
      r.sent.push(u);
      r.bus.add(u);
    }
  };
  const steps = Math.round((seconds * 1000) / 26);
  for (let i = 0; i < steps; i++) {
    await r.clock.advance(26);
    const T = r.clock.now();
    const s = Math.floor((T - T0) / 1000);
    KEYS.forEach((key, k) => {
      const t = T - 20 + k;
      const second = (T - T0) % 1000 < 26 ? s : -1;
      if (second === 7 && k === 0) {
        add({ t: t - 1, key, kind: 'send', cmd: 'CONF:VOLT:DC 10', text: '', ms: NaN });
        return;
      }
      if (second === 13 && k === 1) {
        add({ t: t - 500, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
        add({ t, key, kind: 'timeout', cmd: 'FETC?', text: '', ms: 500 });
        return;
      }
      const state = second >= 0 && second % 2 === 0 && k === 2;
      const cmd = state ? 'CONF?;ADCR?' : 'FETC?';
      const ms = second === 11 && k === 0 ? 80 : 3 + ((i * 7 + k * 3) % 60) / 10;
      const text = state ? '"VOLT:DC 10,0.1";1' : `+${(1 + k + Math.floor((T - T0 + from) / 200) * 1e-5).toFixed(6)}E+00`;
      add({ t: t - ms, key, kind: 'send', cmd, text: '', ms: NaN });
      add({ t, key, kind: 'reply', cmd, text, ms });
    });
  }
}

/** The trace file's tuples back against those handed to the bus: everything but each folded repeat's own latency
 * and time, and where between the readings a status question's folded answers came, so per command (trace2.ts's losses). */
function compare(raw: readonly TraceTuple[], exp: readonly ExpandedTuple[]): number {
  const byKey = <T extends TraceTuple>(us: readonly T[]): Map<string, T[]> => {
    const m = new Map<string, T[]>();
    for (const u of us) {
      const k = `${u.key} ${u.cmd}`;
      let l = m.get(k);
      if (l === undefined) m.set(k, (l = []));
      l.push(u);
    }
    return m;
  };
  const rk = byKey(raw);
  const ek = byKey(exp);
  assert.deepEqual([...ek.keys()].sort(), [...rk.keys()].sort());
  let folded = 0;
  for (const [key, r] of rk) {
    const e = ek.get(key)!;
    assert.equal(e.length, r.length, `${key}: tuples`);
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = e[i];
      const at = `${key} #${i}`;
      assert.deepEqual([b.kind, b.cmd, b.text], [a.kind, a.cmd, a.text], at);
      if (b.folded) {
        folded++;
        assert.ok(a.kind === 'send' || a.ms < 60, `${at}: a slow reply folded`);
        assert.ok(Math.abs(b.t - a.t) <= 5000 + 60, `${at}: folded time`);
        if (a.kind === 'reply') assert.ok(ms1(a.ms) <= b.maxMs!, `${at}: under max_ms`);
      } else if (a.kind === 'send') {
        assert.ok(Math.abs(b.t - a.t) <= 0.56, `${at}: send time ${b.t - a.t}`);
      } else {
        assert.ok(Math.abs(b.t - a.t) <= 0.5, `${at}: time`);
        assert.equal(b.ms, ms1(a.ms), at);
      }
    }
  }
  return folded;
}

test('the split: the events file has no trace line, the trace file format 2 alone; expand gives back every tuple but the fold\'s losses', async () => {
  const r = rig();
  r.log.start(['lag', 'scpi'], { commit: 'abc' });
  await poll(r, 20);
  await r.log.stop();
  const ev = r.evDir.all();
  const tr = r.trDir.all();
  assert.ok(ev.startsWith('# Test tool debug log, format 2, events\n'), ev.slice(0, 60));
  assert.ok(tr.startsWith('# Test tool debug log, format 2, trace\n'), tr.slice(0, 60));
  assert.ok(tr.includes('\n# trace: mode=folded; slow_ms=60; fold_ms=5000') && tr.includes('\n# meta: commit=abc\n') && /\n# clock pair: unix_ms=\d+/.test(tr));
  assert.match(tr, /\n# trace end: [^\n]+; lines=\d+\n$/);
  const traceKinds = new Set(['reply', 'timeout', 'send', 'same']);
  assert.equal(rows(ev).filter((f) => traceKinds.has(f[2]) || KEYS.includes(f[1])).length, 0, 'no trace line in the events');
  const tRows = rows(tr);
  assert.ok(tRows.length > 100 && tRows.every((f) => traceKinds.has(f[2]) && KEYS.includes(f[1])), 'only format-2 trace lines in the trace');
  assert.ok(tRows.some((f) => f[2] === 'same') && tRows.some((f) => f[2] === 'timeout') && tRows.some((f) => f[2] === 'send'));
  const back = expand(tr);
  assert.deepEqual([back.unplaced, back.other], [0, 0]);
  const folded = compare(r.sent, back.tuples);
  assert.ok(folded > r.sent.length / 2, `${folded} of ${r.sent.length} folded`);
  // The start line names the mode and the trace's cap; the summary has a trace line with the writer's counts.
  const start = kv(rows(ev).find((f) => f[2] === 'start')![3]);
  assert.deepEqual([start.trace, start.trace_cap_mb, start.cap_mb], ['folded', '64', '1024']);
  const sum = r.log.summary();
  assert.deepEqual([sum.trace?.mode, sum.trace?.tuples, sum.trace?.lines], ['folded', r.sent.length, tRows.length]);
  assert.equal(sum.lines.scpi, tRows.length);
  assert.ok(ev.includes('\n# trace: mode=folded; tuples='), 'the summary in the events says it');
  const st = r.log.stats();
  assert.equal(st.trace!.plainBytes, new TextEncoder().encode(tr).length);
  assert.equal(st.plainBytes, new TextEncoder().encode(ev).length);
  assert.equal(r.bus.on, false, 'no listener after the stop');
});

test('the trace modes: off and around-faults write no trace file and do not listen; folded folds; every exchange writes each in full', async () => {
  const lines: Record<string, number> = {};
  for (const mode of ['off', 'faults', 'folded', 'every'] as const) {
    const r = rig(mode);
    r.log.start(['scpi']);
    assert.equal(r.bus.on, mode === 'folded' || mode === 'every', `${mode}: the bus is listened to`);
    await poll(r, 8);
    await r.log.stop();
    const tr = r.trDir.all();
    if (mode === 'off' || mode === 'faults') {
      assert.deepEqual([r.trDir.calls, r.sent.length], [[], 0], `${mode}: no trace file, no tuple made`);
      continue;
    }
    const back = expand(tr);
    assert.equal(back.unplaced, 0);
    compare(r.sent, back.tuples);
    const kinds = rows(tr).map((f) => f[2]);
    lines[mode] = kinds.length;
    if (mode === 'every') {
      assert.equal(kinds.filter((k) => k === 'same').length, 0, 'every: no fold');
      assert.equal(back.tuples.filter((u) => u.folded).length, 0);
      assert.equal(kinds.length, r.sent.filter((u) => u.kind !== 'send').length + 1, 'one line per exchange (and the write)');
    } else assert.ok(kinds.includes('same'));
  }
  assert.ok(lines.folded * 3 < lines.every, `folded ${lines.folded} lines, every ${lines.every}`);
});

test('the trace mode and the scpi tick change while on: the events say so, the trace file a comment, the writer follows', async () => {
  const r = rig();
  r.log.start(['lag']);
  assert.equal(r.bus.on, false, 'scpi not ticked: no listener');
  await poll(r, 2);
  r.log.setCategories(['lag', 'scpi']);
  assert.equal(r.bus.on, true);
  await poll(r, 3);
  r.log.setTraceMode('every');
  await poll(r, 3);
  r.log.setTraceMode('faults');
  assert.equal(r.bus.on, false, 'around faults only: no rolling trace (G7 listens for the captures)');
  await poll(r, 2);
  r.log.setTraceMode('folded');
  await poll(r, 2);
  r.log.setCategories(['lag']);
  assert.equal(r.bus.on, false);
  await poll(r, 2);
  await r.log.stop();
  const ev = rows(r.evDir.all());
  assert.deepEqual(ev.filter((f) => f[2] === 'trace-mode').map((f) => kv(f[3]).mode), ['every', 'faults', 'folded']);
  const tr = r.trDir.all();
  assert.deepEqual(tr.split('\n').filter((l) => l.startsWith('# trace: mode=') && l.includes(' from ')).map((l) => /mode=(\w+)/.exec(l)![1]), ['every', 'faults', 'folded']);
  const back = expand(tr);
  assert.equal(back.unplaced, 0);
  compare(r.sent, back.tuples);
  assert.equal(r.log.traceCounts().tuples, r.sent.length, 'the counts of every writer');
});

test('the trace\'s cap drops its parts and says so in the events, and each trace part reads on its own', async () => {
  const r = rig('folded', 256 * KB, 64 * KB);
  r.log.start(['scpi', 'lag']);
  await poll(r, 240);
  await r.log.stop();
  assert.ok(r.trace.droppedParts.length >= 2, `${r.trace.droppedParts.length} parts dropped`);
  assert.equal(r.events.droppedBytes, 0);
  const ev = rows(r.evDir.all());
  const dropped = ev.filter((f) => f[2] === 'dropped').map((f) => kv(f[3]));
  assert.ok(dropped.length >= 2 && dropped.every((d) => d.file === 'trace' && d.cap_mb === '0'), JSON.stringify(dropped[0]));
  assert.equal(dropped.reduce((s, d) => s + Number(d.parts), 0), r.trace.droppedParts.length, 'every dropped part said, none lost');
  assert.equal(Number(dropped[dropped.length - 1].total_bytes), r.trace.droppedBytes);
  for (const p of r.trace.parts()) {
    const text = r.trDir.text(p.name);
    const one = expand(text);
    assert.deepEqual([one.unplaced, one.other], [0, 0], `${p.name} reads on its own`);
    if (p.n > 1) assert.ok(!text.startsWith('#') && rows(text)[0][2] !== 'same', p.name);
  }
});

test('roll: the events part closes at once, the trace part after its next batch with its folds written in it', async () => {
  const r = rig('folded');
  r.log.start(['scpi', 'lag']);
  await poll(r, 7);
  r.log.roll();
  await poll(r, 7);
  r.log.roll();
  await poll(r, 4);
  await r.log.stop();
  const names = r.trace.parts().map((p) => p.name);
  assert.deepEqual(names, ['trace-1.txt', 'trace-2.txt', 'trace-3.txt']);
  // The events (no probe here) wrote nothing between the rolls: the second roll had no part to close.
  assert.deepEqual(r.events.parts().map((p) => p.name), ['events-1.txt', 'events-2.txt']);
  for (const n of names.slice(1)) assert.equal(expand(r.trDir.text(n)).unplaced, 0, n);
  compare(r.sent, expand(r.trDir.all()).tuples);
});

test('off: nothing is listened to, made or written; on without the trace: no trace file', async () => {
  const r = rig();
  await poll(r, 5);
  assert.deepEqual([r.bus.on, r.sent.length, r.evDir.calls, r.trDir.calls, r.clock.live], [false, 0, [], [], 0]);
  r.log.start(['lag', 'links']);
  await poll(r, 5);
  await r.log.stop();
  assert.deepEqual([r.sent.length, r.trDir.calls], [0, []]);
  assert.ok(r.evDir.calls.length > 0);
  assert.equal(r.log.stats().trace!.bytes, 0);
  assert.equal(r.clock.live, 0);
});
