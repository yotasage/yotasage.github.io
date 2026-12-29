import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

import { detailsText, field } from './format';
import { clip } from './probes/types';
import { CMD_MAX, TEXT_MAX, Trace2Writer, expand, parseDetails, type ExpandedTuple, type Trace2Kind, type Trace2Options } from './trace2';
import type { TraceTuple } from './tuple';
import { TimeWriter, fixedZone } from '../serial/logger/format';

const W0 = 1765787400000; // 2026-12-15 08:30 UTC, the times are the PC's (wall) ms
const KEYS = ['HMC8012:029677825', 'HMC8012:029781787', 'HMC8012:029677826', 'HMC8012:029781788'];
const STATE = 'CONF?;ADCR?;TRIG:MODE?';
const STATE_REPLY = '"VOLT:DC 10,0.1";1;IMM';
const ms1 = (ms: number): number => Math.round(ms * 10) / 10;

interface Line {
  t: number;
  key: string;
  kind: Trace2Kind;
  details: string;
}

function writer(opts?: Trace2Options): { w: Trace2Writer; lines: Line[] } {
  const lines: Line[] = [];
  const w = new Trace2Writer((t, key, kind, details) => lines.push({ t, key, kind, details }), opts);
  return { w, lines };
}

function text(lines: readonly Line[]): string {
  const tw = new TimeWriter('iso', fixedZone(60));
  let out = '';
  for (const l of lines) out += `${tw.write(l.t, 0)}\t${field(l.key)}\t${l.kind}\t${l.details}\n`;
  return out;
}

/** Today's format 1, as KeyTap writes it: a line for each send, reply and timeout. */
function format1(tuples: readonly TraceTuple[]): string {
  const tw = new TimeWriter('iso', fixedZone(60));
  let out = '';
  for (const u of tuples) {
    const d =
      u.kind === 'send'
        ? { cmd: clip(u.cmd, 512) }
        : u.kind === 'reply'
          ? { cmd: clip(u.cmd, 128), ms: ms1(u.ms), text: clip(u.text, 512) }
          : { cmd: clip(u.cmd, 128), waited_ms: ms1(u.ms) };
    out += `${tw.write(u.t, 0)}\t${u.key}\t${u.kind}\t${detailsText(d)}\n`;
  }
  return out;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An R4-like night: four HMC8012s polled with FETC? about 38 times a second, each meter's reading changing 5 times a
 * second, a state poll every 2 s, a write every 2 min, a reply over 60 ms now and then (some at the same instant on
 * every meter, as R4's host stalls), and timeouts (each followed by SYST:ERR?). */
function synth(seconds: number, seed = 1): TraceTuple[] {
  const all: TraceTuple[] = [];
  const end = W0 + seconds * 1000;
  const stalls: number[] = [];
  const g = mulberry(seed * 7919);
  for (let s = W0 + 20_000 * g(); s < end; s += 30_000 + 60_000 * g()) stalls.push(s);
  KEYS.forEach((key, k) => {
    const r = mulberry(seed * 31 + k);
    const phase = 200 * r();
    let t = W0 + 26 * r();
    let nextState = t + 2000 * r();
    let nextWrite = t + 120_000 * r();
    let stall = 0;
    let forcedTimeout = W0 + 50_000 + 1000 * k;
    while (t < end) {
      let cmd = 'FETC?';
      let reply = '';
      if (t >= nextWrite) {
        all.push({ t, key, kind: 'send', cmd: 'CONF:VOLT:DC 10', text: '', ms: NaN });
        nextWrite += 120_000;
        t += 1 + r();
        continue;
      }
      if (t >= nextState) {
        cmd = STATE;
        reply = STATE_REPLY;
        nextState += 2000;
      } else {
        const step = Math.floor((t - W0 - phase) / 200);
        reply = `${(1 + Math.sin(step * 0.37 + k) * 0.5).toFixed(8)}E+00`;
        if (reply.charCodeAt(0) !== 45) reply = `+${reply}`;
      }
      all.push({ t, key, kind: 'send', cmd, text: '', ms: NaN });
      let lat = cmd === STATE ? 6 + 3 * r() : 3 + 2 * r() * r();
      while (stall < stalls.length && stalls[stall] < t) stall++;
      if (stall < stalls.length && stalls[stall] - t < lat + 200) lat = stalls[stall] - t + 80 + 300 * r();
      else if (r() < 1 / 5000) lat = 60 + 200 * r();
      if (t >= forcedTimeout || r() < 1 / 40000) {
        forcedTimeout = Infinity;
        all.push({ t: t + 500.3, key, kind: 'timeout', cmd, text: '', ms: 500.3 });
        t += 560;
        all.push({ t, key, kind: 'send', cmd: 'SYST:ERR?', text: '', ms: NaN });
        all.push({ t: t + 4.2, key, kind: 'reply', cmd: 'SYST:ERR?', text: '0,"No error"', ms: 4.2 });
        t += 30;
        continue;
      }
      all.push({ t: t + lat, key, kind: 'reply', cmd, text: reply, ms: lat });
      t += Math.max(26.3 + 2 * (r() - 0.5), lat + 0.5);
    }
  });
  // The taps' order: by time (each key's own order kept).
  return all.map((u, i) => [u, i] as const).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map((x) => x[0]);
}

function byKey<T extends TraceTuple>(us: readonly T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const u of us) {
    let a = m.get(u.key);
    if (a === undefined) m.set(u.key, (a = []));
    a.push(u);
  }
  return m;
}

const SLOW = 60;
const norm = (s: string, max: number): string => field(clip(s, max));

/** Per key and command: a status question's folded answers come back in one row, not between the readings. */
const byCommand = <T extends TraceTuple>(us: readonly T[]): Map<string, T[]> => byKey(us.map((u) => ({ ...u, key: `${u.key} ${norm(u.cmd, CMD_MAX)}` })));

/** Expanded against raw, per key and command: every tuple's kind, command and text in order; unfolded ones' times to the ms and
 * latencies to 0.1 ms; folded ones near their own time and no slower than their fold's most; every slow reply and
 * every timeout unfolded. */
function compare(raw: readonly TraceTuple[], exp: readonly ExpandedTuple[], maxFoldMs: number): { folded: number } {
  const rk = byCommand(raw);
  const ek = byCommand(exp);
  assert.deepEqual([...ek.keys()].sort(), [...rk.keys()].sort());
  let folded = 0;
  for (const [key, r] of rk) {
    const e = ek.get(key)!;
    assert.equal(e.length, r.length, `${key}: tuples`);
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = e[i];
      const at = `${key} #${i}`;
      assert.equal(b.kind, a.kind, at);
      assert.equal(b.cmd, norm(a.cmd, CMD_MAX), at);
      assert.equal(b.text, norm(a.text, TEXT_MAX), at);
      if (b.folded) {
        folded++;
        assert.ok(a.kind === 'send' || a.ms < SLOW, `${at}: a slow reply folded`);
        assert.ok(Math.abs(b.t - a.t) <= maxFoldMs + SLOW, `${at}: folded time`);
        if (a.kind === 'reply') assert.ok(ms1(a.ms) <= b.maxMs!, `${at}: under the fold's max_ms`);
      } else if (a.kind === 'send') {
        assert.ok(Math.abs(b.t - a.t) <= 0.56, `${at}: send time ${b.t - a.t}`);
      } else {
        assert.ok(Math.abs(b.t - a.t) <= 0.5, `${at}: time`);
        assert.equal(b.ms, ms1(a.ms), at);
      }
    }
  }
  return { folded };
}

test('a 10-minute R4-like trace comes back from format 2 in every command, reply, order per key, slow reply and timeout', () => {
  const raw = synth(600);
  const { w, lines } = writer();
  for (const u of raw) w.add(u);
  w.flush();
  const got = expand(text(lines));
  assert.equal(got.unplaced, 0);
  assert.equal(got.other, 0);
  const { folded } = compare(raw, got.tuples, 5000);
  assert.ok(folded > raw.length / 2, 'most exchanges folded');
  const slow = raw.filter((u) => u.kind === 'reply' && u.ms >= SLOW);
  const timeouts = raw.filter((u) => u.kind === 'timeout');
  const writes = raw.filter((u) => u.cmd.startsWith('CONF:'));
  assert.ok(slow.length >= 20 && timeouts.length >= 4 && writes.length >= 16, `${slow.length} slow, ${timeouts.length} timeouts, ${writes.length} writes`);
  // Each slow reply and each timeout has a line of its own with its latency.
  const full = lines.filter((l) => l.kind === 'reply' && Number(parseDetails(l.details).ms) >= SLOW);
  assert.equal(full.length, slow.length);
  assert.equal(lines.filter((l) => l.kind === 'timeout').length, timeouts.length);
  assert.equal(lines.filter((l) => l.kind === 'send').length, writes.length);
});

test('without the fold every exchange is one line and comes back exactly', () => {
  const raw = synth(60, 2);
  const { w, lines } = writer({ fold: false });
  for (const u of raw) w.add(u);
  w.flush();
  assert.equal(lines.filter((l) => l.kind === 'same').length, 0);
  assert.equal(lines.length, raw.filter((u) => u.kind !== 'send' || u.cmd.startsWith('CONF:')).length);
  const got = expand(text(lines));
  assert.equal(compare(raw, got.tuples, 0).folded, 0);
});

// --- the flush rules -------------------------------------------------------------------------------------------------

const K = 'HMC8012:1';
let clock = W0;
function ex(w: Trace2Writer, reply: string, ms = 4, cmd = 'FETC?', key = K, gap = 26): void {
  w.add({ t: clock, key, kind: 'send', cmd, text: '', ms: NaN });
  w.add({ t: clock + ms, key, kind: 'reply', cmd, text: reply, ms });
  clock += gap;
}
const kinds = (lines: readonly Line[]): string => lines.map((l) => (l.kind === 'same' ? `same${parseDetails(l.details).n}` : l.kind)).join(' ');

test('the fold is written when the reply changes, with n and the most latency', () => {
  clock = W0;
  const { w, lines } = writer();
  ex(w, '1', 4);
  ex(w, '1', 3);
  ex(w, '1', 5.04);
  ex(w, '1', 4);
  ex(w, '2', 4);
  assert.equal(kinds(lines), 'reply same3 reply');
  assert.deepEqual(parseDetails(lines[1].details), { n: '3', max_ms: '5' });
  assert.equal(lines[1].t, W0 + 3 * 26 + 4);
  // Spread evenly after the line before (the reply at W0 + 4): at W0 + 30, 56 and 82, as polled every 26 ms.
  const got = expand(text(lines)).tuples.filter((u) => u.folded && u.kind === 'reply');
  assert.deepEqual(got.map((u) => u.t - W0), [30, 56, 82]);
  assert.deepEqual(got.map((u) => u.maxMs), [5, 5, 5]);
});

test('a slow reply ends the fold and is written in full', () => {
  clock = W0;
  const { w, lines } = writer({ slowMs: 50 });
  ex(w, '1');
  ex(w, '1');
  ex(w, '1', 49.9);
  ex(w, '1', 80);
  ex(w, '1');
  w.flush();
  assert.equal(kinds(lines), 'reply same2 reply same1');
  assert.equal(parseDetails(lines[2].details).ms, '80');
});

test('a status question ends the readings\' fold the first time, and the reading after it is written in full', () => {
  clock = W0;
  const { w, lines } = writer();
  ex(w, '1');
  ex(w, '1');
  ex(w, '1');
  ex(w, STATE_REPLY, 7, STATE);
  ex(w, '1');
  ex(w, '1');
  w.flush();
  assert.equal(kinds(lines), 'reply same2 reply reply same1');
  assert.equal(parseDetails(lines[2].details).text, STATE_REPLY);
});

test('an unchanged status answer writes nothing and leaves the readings\' fold open; a changed or slow one is written in full', () => {
  clock = W0;
  const { w, lines } = writer({ maxFoldMs: Infinity });
  const round = (state: string, ms = 7): void => {
    ex(w, '1');
    ex(w, '1');
    ex(w, state, ms, STATE);
  };
  round('A');
  for (let i = 0; i < 5; i++) round('A', 7 + i);
  assert.equal(kinds(lines), 'reply same1 reply reply', 'nothing for five unchanged answers');
  round('B');
  round('B');
  round('B', 90);
  w.flush();
  // The change: the status fold, the readings' fold, the new answer; the readings go on in full after it.
  assert.equal(kinds(lines), 'reply same1 reply reply same5 same11 reply reply same1 same3 reply');
  assert.deepEqual(parseDetails(lines[4].details), { n: '5', max_ms: '11', cmd: STATE });
  assert.equal(parseDetails(lines[5].details).cmd, undefined);
  assert.equal(parseDetails(lines[10].details).ms, '90');
  const got = expand(text(lines));
  assert.equal(got.unplaced, 0);
  const states = got.tuples.filter((u) => u.kind === 'reply' && u.cmd === STATE);
  assert.deepEqual(states.map((u) => u.text).join(''), 'AAAAAABBB');
  assert.deepEqual(states.slice(0, 6).map((u) => Math.round(u.t - W0)), [59, 138, 217, 295, 374, 453], 'spread as asked, every 78 ms');
  assert.equal(got.tuples.filter((u) => u.kind === 'reply' && u.cmd === 'FETC?').length, 18);
});

test('a line of several commands with a reading in it is a reading, folded as one', () => {
  clock = W0;
  const { w, lines } = writer({ maxFoldMs: 5000 });
  const line = 'INST:NSEL?;INST:NSEL 1;MEAS:VOLT?;MEAS:CURR?;INST:NSEL 1';
  for (let i = 0; i < 8; i++) ex(w, '1;5.000;0.1000', 20, line, K, 1000);
  assert.equal(kinds(lines), 'reply same5');
  assert.equal(parseDetails(lines[1].details).cmd, undefined);
});

test('a status fold is written every statusFoldMs, and a timeout, a write and a new part end it', () => {
  clock = W0;
  const { w, lines } = writer({ statusFoldMs: 10_000 });
  for (let i = 0; i < 13; i++) ex(w, 'ok', 4, 'SYST:ERR?', K, 1000);
  assert.equal(kinds(lines), 'reply same10');
  w.tick(W0 + 11_004 + 10_000);
  assert.equal(kinds(lines), 'reply same10 same2');
  ex(w, 'ok', 4, 'SYST:ERR?');
  w.add({ t: clock, key: K, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
  w.add({ t: clock + 300, key: K, kind: 'timeout', cmd: 'FETC?', text: '', ms: 300 });
  clock += 400;
  ex(w, 'ok', 4, 'SYST:ERR?');
  assert.equal(kinds(lines.slice(3)), 'same1 timeout reply');
  w.add({ t: clock, key: K, kind: 'send', cmd: '*CLS', text: '', ms: NaN });
  clock += 5;
  ex(w, 'ok', 4, 'SYST:ERR?');
  ex(w, 'ok', 4, 'SYST:ERR?');
  w.reset();
  const at = lines.length;
  ex(w, 'ok', 4, 'SYST:ERR?');
  assert.equal(kinds(lines.slice(6)), 'send reply same1 reply');
  assert.equal(expand(text(lines.slice(at))).unplaced, 0, 'a part starts with a line in full');
  assert.equal(expand(text(lines.slice(1, 2))).unplaced, 1);
});

test('questions with ever new texts keep no more than 32 references a key, and none is lost', () => {
  clock = W0;
  const { w, lines } = writer();
  for (let i = 0; i < 100; i++) for (let j = 0; j < 3; j++) ex(w, 'x', 4, `Q${i}?`);
  const held = (w as unknown as { keys: Map<string, { status: Map<string, unknown> }> }).keys.get(K)!.status.size;
  assert.ok(held <= 32, String(held));
  w.flush();
  assert.equal(expand(text(lines)).tuples.length, 600);
});

test('a timeout ends the fold, has a line of its own, and the next reply is written in full', () => {
  clock = W0;
  const { w, lines } = writer();
  ex(w, '1');
  ex(w, '1');
  w.add({ t: clock, key: K, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
  w.add({ t: clock + 500.04, key: K, kind: 'timeout', cmd: 'FETC?', text: '', ms: 500.04 });
  clock += 600;
  ex(w, '1');
  assert.equal(kinds(lines), 'reply same1 timeout reply');
  assert.deepEqual(parseDetails(lines[2].details), { cmd: 'FETC?', waited_ms: '500' });
});

test('a write ends the fold and stands alone; the reply after it is written in full', () => {
  clock = W0;
  const { w, lines } = writer();
  ex(w, '1');
  ex(w, '1');
  w.add({ t: clock, key: K, kind: 'send', cmd: 'CONF:VOLT:DC 10', text: '', ms: NaN });
  clock += 2;
  ex(w, '1');
  w.flush();
  assert.equal(kinds(lines), 'reply same1 send reply');
  const got = expand(text(lines)).tuples.map((u) => `${u.kind} ${u.cmd}`);
  assert.deepEqual(got, ['send FETC?', 'reply FETC?', 'send FETC?', 'reply FETC?', 'send CONF:VOLT:DC 10', 'send FETC?', 'reply FETC?']);
});

test('a fold is written every maxFoldMs, at a repeat and by tick', () => {
  clock = W0;
  const { w, lines } = writer({ maxFoldMs: 5000 });
  for (let i = 0; i < 120; i++) ex(w, '1', 4, 'FETC?', K, 100);
  // repeats at 100…11 900: one fold at the repeat 5 100 ms (100…5 000), one at 10 100 (5 100…10 000), 19 open.
  assert.equal(kinds(lines), 'reply same50 same50');
  w.tick(W0 + 10_100 + 4999);
  assert.equal(lines.length, 3);
  w.tick(W0 + 10_104 + 5000);
  assert.equal(kinds(lines), 'reply same50 same50 same19');
  w.tick(W0 + 60_000);
  assert.equal(lines.length, 4);
});

test('flush writes the open fold and a held send; reset writes the fold and the next reply in full', () => {
  clock = W0;
  const { w, lines } = writer();
  ex(w, '1');
  ex(w, '1');
  w.reset();
  ex(w, '1');
  ex(w, '1');
  w.add({ t: clock, key: K, kind: 'send', cmd: '*RST', text: '', ms: NaN });
  w.flush();
  assert.equal(kinds(lines), 'reply same1 reply same1 send');
  // A part that starts with a fold it cannot place: counted, skipped.
  const part = expand(text(lines.slice(1)));
  assert.equal(part.unplaced, 1);
  assert.equal(part.tuples.length, 2 + 2 + 1);
});

test('a send held past holdMs is written by tick, and its late reply says send=above', () => {
  clock = W0;
  const { w, lines } = writer({ holdMs: 1000 });
  ex(w, '1');
  w.add({ t: W0 + 100, key: K, kind: 'send', cmd: 'READ?', text: '', ms: NaN });
  w.tick(W0 + 1099);
  assert.equal(lines.length, 1);
  w.tick(W0 + 1100);
  assert.equal(kinds(lines), 'reply send');
  w.add({ t: W0 + 2100, key: K, kind: 'reply', cmd: 'READ?', text: '+1E+00', ms: 2000 });
  assert.equal(parseDetails(lines[2].details).send, 'above');
  const got = expand(text(lines)).tuples;
  assert.deepEqual(got.map((u) => `${u.kind} ${u.cmd}`), ['send FETC?', 'reply FETC?', 'send READ?', 'reply READ?']);
  assert.equal(got[2].t, W0 + 100);
});

test('interleaved keys keep their own folds', () => {
  clock = W0;
  const { w, lines } = writer();
  for (let i = 0; i < 10; i++) {
    ex(w, 'a', 4, 'FETC?', 'A', 0);
    ex(w, `c${i}`, 4, 'FETC?', 'C', 0);
    ex(w, 'b', 4, 'FETC?', 'B', 0);
    if (i === 5) ex(w, 'b2', 4, 'FETC?', 'B', 0);
    clock += 26;
  }
  w.flush();
  const per = (k: string): string => kinds(lines.filter((l) => l.key === k));
  assert.equal(per('A'), 'reply same9');
  assert.equal(per('B'), 'reply same5 reply reply same3');
  assert.equal(per('C'), Array(10).fill('reply').join(' '));
});

test('replies with quotes, semicolons, backslashes, spaces, tabs and nothing come back as format 1 wrote them', () => {
  clock = W0;
  const { w, lines } = writer();
  const odd = [' x', '', 'a;b', 'say "hi"\\', 'tab\there', STATE_REPLY, 'x'.repeat(600)];
  for (const s of odd) ex(w, s, 4, `SYST:TEXT "${s.slice(0, 5)}";X?`);
  w.flush();
  const got = expand(text(lines)).tuples.filter((u) => u.kind === 'reply');
  assert.deepEqual(got.map((u) => u.text), odd.map((s) => norm(s, TEXT_MAX)));
  assert.deepEqual(got.map((u) => u.cmd), odd.map((s) => norm(`SYST:TEXT "${s.slice(0, 5)}";X?`, CMD_MAX)));
});

// --- size and speed (numbers for notes-G6a.md) -------------------------------------------------------------------------

test('sizes against format 1, gzip ratios and the time per tuple', (t) => {
  const raw = synth(600, 3);
  const f1 = format1(raw);
  const one = writer({ fold: false });
  for (const u of raw) one.w.add(u);
  one.w.flush();
  const f2a = text(one.lines);
  const { w, lines } = writer();
  for (const u of raw) w.add(u);
  w.flush();
  const f2 = text(lines);
  const b1 = Buffer.byteLength(f1);
  const b2a = Buffer.byteLength(f2a);
  const b2 = Buffer.byteLength(f2);
  const g1 = gzipSync(f1).length;
  const g2 = gzipSync(f2).length;
  const mbh = (b: number): string => ((b * 6) / 1e6).toFixed(2);
  // Encoder speed: the fold over the trace, emit doing nothing but counting.
  let sink = 0;
  const fast = new Trace2Writer((_t, _k, _kind, d) => {
    sink += d.length;
  });
  for (const u of raw) fast.add(u);
  const reps = 5;
  const t0 = performance.now();
  for (let r = 0; r < reps; r++) {
    const f = new Trace2Writer((_t, _k, _kind, d) => {
      sink += d.length;
    });
    for (const u of raw) f.add(u);
    f.flush();
  }
  const nsPer = ((performance.now() - t0) * 1e6) / (reps * raw.length);
  // The fold's own path: replies equal to the one before (4 keys interleaved).
  const same: TraceTuple[] = [];
  for (let i = 0; i < 50_000; i++) {
    const key = KEYS[i & 3];
    same.push({ t: W0 + i, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN }, { t: W0 + i + 3, key, kind: 'reply', cmd: 'FETC?', text: '+1.00000000E+00', ms: 3 });
  }
  const hot = new Trace2Writer(() => {}, { maxFoldMs: Infinity });
  for (const u of same) hot.add(u);
  const th = performance.now();
  for (const u of same) hot.add(u);
  const nsHot = ((performance.now() - th) * 1e6) / same.length;
  const t1 = performance.now();
  expand(f2);
  const nsExpand = ((performance.now() - t1) * 1e6) / raw.length;
  t.diagnostic(`tuples ${raw.length} in 10 min; lines f1 ${raw.length}, one-line ${one.lines.length}, folded ${lines.length}`);
  t.diagnostic(`MB/h plain: format 1 ${mbh(b1)}, one line ${mbh(b2a)} (${(b1 / b2a).toFixed(2)}x), folded ${mbh(b2)} (${(b1 / b2).toFixed(1)}x)`);
  t.diagnostic(`MB/h gzip: format 1 ${mbh(g1)} (${(b1 / g1).toFixed(1)}x), folded ${mbh(g2)} (${(b2 / g2).toFixed(1)}x of folded, ${(b1 / g2).toFixed(0)}x of format 1)`);
  // For the open question in notes-G6a.md: a fold that the key's next reply ends rides on that reply's line instead.
  const ride: Line[] = [];
  const last = new Map<string, number>();
  for (const l of lines) {
    const j = last.get(l.key);
    if (l.kind === 'reply' && j !== undefined && ride[j].kind === 'same') {
      const d = parseDetails(ride[j].details);
      ride[j] = { ...l, details: `${l.details}; before=${d.n}/${d.max_ms}` };
    } else ride.push(l);
    last.set(l.key, ride.length - 1);
  }
  const br = Buffer.byteLength(text(ride));
  t.diagnostic(`riding folds: ${mbh(br)} MB/h plain (${(b1 / br).toFixed(1)}x), gzip ${(b1 / gzipSync(text(ride)).length).toFixed(0)}x of format 1`);
  t.diagnostic(`encoder ${nsPer.toFixed(0)} ns a tuple (emit a no-op), ${nsHot.toFixed(0)} ns on the fold's own path; expand ${nsExpand.toFixed(0)} ns a tuple (sink ${sink})`);
  assert.ok(b1 / b2a > 1.6, 'one line per exchange about 1.75x smaller');
  assert.ok(b1 / b2 > 5, 'the fold several times smaller');
});
