import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { SerialClient, type WorkerLike } from '../client';
import { SerialCore } from './core';
import { checkRepeat, MAX_REPEATS, Repeats, type RepeatHost, type RepeatInfo } from './repeats';
import type { Command, RepeatInfo as ProtocolRepeatInfo } from './protocol';
import { blankMacro, connectCommands, MAX_CONNECT, type Macro } from '../page/macros';

const tick = () => new Promise<void>((r) => setImmediate(r));

/** A virtual clock: waits resolve when `advance` passes their deadline (the next one registered `late` ms after it: a sleeping tab's wake-up). */
class Virtual {
  t = 0;
  late = 0;
  private timers: { at: number; resolve: () => void }[] = [];
  now = (): number => this.t;
  wait = (deadline: number): Promise<void> => {
    const at = deadline + this.late;
    this.late = 0;
    return new Promise((resolve) => this.timers.push({ at, resolve }));
  };
  sleep = (ms: number): Promise<void> => new Promise((resolve) => this.timers.push({ at: this.t + ms, resolve }));
  async advance(to: number): Promise<void> {
    await tick();
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers[0];
      if (!next || next.at > to) break;
      this.timers.shift();
      this.t = Math.max(this.t, next.at);
      next.resolve();
      await tick();
    }
    this.t = Math.max(this.t, to);
    await tick();
  }
}

function harness(o: { busy?: number; fail?: () => Error | null; why?: RepeatHost['why'] } = {}) {
  const v = new Virtual();
  const sends: { t: number; id: string; data: string }[] = [];
  const changes: RepeatInfo[] = [];
  let inFlight = 0, maxInFlight = 0;
  const host: RepeatHost = {
    now: v.now,
    wait: (d) => v.wait(d),
    async send(source, data) {
      const e = o.fail?.();
      if (e) throw e;
      sends.push({ t: v.t, id: source, data: new TextDecoder().decode(data) });
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (o.busy) await v.sleep(o.busy);
      inFlight--;
    },
    changed: (i) => changes.push(i),
    why: o.why ?? (() => null),
  };
  return { v, sends, changes, r: new Repeats(host), max: () => maxInFlight };
}
const bytes = (s: string) => new TextEncoder().encode(s);
const spec = (id: string, every: number, count: number, source = 's') => ({ id, source, data: bytes(`${id}\n`), every, count, echo: false });

test('repeats: a count of 5 every 100 ms sends on the grid and ends done', async () => {
  const h = harness();
  h.r.start(spec('a', 100, 5));
  await h.v.advance(1000);
  assert.deepEqual(h.sends.map((s) => s.t), [0, 100, 200, 300, 400]);
  const last = h.changes[h.changes.length - 1];
  assert.equal(last.end, 'done');
  assert.equal(last.sent, 5);
  assert.equal(h.r.size, 0);
  assert.deepEqual(h.changes.filter((c) => c.end === null).map((c) => c.sent), [1, 2, 3, 4]);
});

test('repeats: until stopped; stop ends it and nothing is sent after', async () => {
  const h = harness();
  h.r.start(spec('a', 100, 0));
  await h.v.advance(250);
  assert.equal(h.r.stop('a'), true);
  assert.equal(h.r.stop('a'), false);
  await h.v.advance(2000);
  assert.deepEqual(h.sends.map((s) => s.t), [0, 100, 200]);
  assert.equal(h.changes[h.changes.length - 1].end, 'stopped');
});

test('repeats: a late wake-up skips the missed sends (counted, no burst) and keeps the grid', async () => {
  const h = harness();
  h.r.start(spec('a', 100, 6));
  await tick(); // the wait for 100 is registered
  h.v.late = 350; // the wait after the send at 100 wakes 350 ms late (a sleeping tab)
  await h.v.advance(560);
  await h.v.advance(2000);
  assert.deepEqual(h.sends.map((s) => s.t), [0, 100, 550, 600, 700, 800]);
  const last = h.changes[h.changes.length - 1];
  assert.equal(last.end, 'done');
  assert.equal(last.sent, 6);
  assert.equal(last.skipped, 3);
});

test('repeats: a send slower than the interval waits for the last one, skips, never queues two', async () => {
  const h = harness({ busy: 250 });
  h.r.start(spec('a', 100, 0));
  await h.v.advance(2000);
  h.r.stop('a');
  await h.v.advance(3000);
  assert.equal(h.max(), 1);
  const t = h.sends.map((s) => s.t);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 250 && t[i] - t[i - 1] < 350, `gap ${t[i] - t[i - 1]}`);
  const last = h.changes[h.changes.length - 1];
  assert.ok(last.skipped > 0 && last.sent === t.length);
});

test('repeats: a source closed or lost ends its repeats only; a failed send ends with the source state', async () => {
  let lost = false;
  const h = harness({ fail: () => (lost ? new Error('The device has been lost.') : null), why: (s) => (s === 'y' && lost ? 'lost' : null) });
  h.r.start(spec('a', 100, 0, 'x'));
  h.r.start(spec('b', 100, 0, 'y'));
  await h.v.advance(120);
  h.r.endSource('x', 'closed');
  assert.deepEqual(h.r.list().map((i) => i.id), ['b']);
  lost = true;
  await h.v.advance(400);
  const ends = h.changes.filter((c) => c.end !== null).map((c) => `${c.id}:${c.end}`);
  assert.deepEqual(ends, ['a:closed', 'b:lost']);
  assert.equal(h.changes.find((c) => c.id === 'b' && c.end)!.error, 'The device has been lost.');
});

test('repeats: one per id (a second start replaces), bounds checked', async () => {
  const h = harness();
  h.r.start(spec('a', 100, 0));
  h.r.start(spec('a', 50, 2));
  await h.v.advance(1000);
  assert.deepEqual(h.changes.filter((c) => c.end).map((c) => `${c.every}:${c.end}`), ['100:replaced', '50:done']);
  assert.throws(() => checkRepeat(5, 0, 1), RangeError);
  assert.throws(() => checkRepeat(10, -1, 1), RangeError);
  assert.throws(() => checkRepeat(10, 1.5, 1), RangeError);
  assert.throws(() => checkRepeat(10, 0, 0), RangeError);
  for (let i = 0; i < MAX_REPEATS; i++) h.r.start(spec(`m${i}`, 1000, 0));
  assert.throws(() => h.r.start(spec('over', 1000, 0)), RangeError);
  h.r.stopAll();
  assert.equal(h.r.size, 0);
});

// --- through the client and the core (real clock, the command console simulated in the core) ----------------------

const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});
const unref = (x: unknown) => (x as { unref?: () => void }).unref?.();

function channelWorker(): WorkerLike {
  const ch = new MessageChannel();
  const core = new SerialCore({ post: (m, t) => ch.port2.postMessage(m, t ?? []), serial: null, local: false });
  ch.port2.onmessage = (e) => core.handle(e.data as Command);
  unref(ch.port1);
  unref(ch.port2);
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (m, t) => ch.port1.postMessage(m, t ?? []),
    terminate() {
      core.handle({ type: 'dispose', req: -1 });
      unref(setTimeout(() => (ch.port1.close(), ch.port2.close()), 50));
    },
  };
  ch.port1.onmessage = (e) => w.onmessage?.(e);
  return w;
}

async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('repeats: through the client, a count runs out, the list follows, a close ends a running one', { timeout: 20_000 }, async () => {
  const c = await SerialClient.open({ spawn: channelWorker, loadCore: () => Promise.reject(new Error('no page core')), journal: false });
  cleanups.push(() => c.dispose());
  const seen: ProtocolRepeatInfo[] = [];
  c.on('repeats', (list) => seen.push(...list));
  const m = await c.openSource('con', { kind: 'device', device: 'command-console' });
  await c.repeat('r1', 'con', 'echo rr\n', { every: 30, count: 4 });
  await until('listed', () => c.repeats.has('r1') || seen.some((s) => s.id === 'r1'));
  await until('done', () => seen.some((s) => s.id === 'r1' && s.end === 'done'));
  await until('answers', () => {
    let sent = 0, got = 0;
    for (let i = m.first; i < m.end; i++) {
      if (!m.has(i)) continue;
      if (m.text(i) === 'echo rr') sent++;
      else if (m.text(i) === 'rr') got++;
    }
    return sent === 4 && got === 4; // four SENT echoes and four answers
  });
  assert.equal(c.repeats.size, 0);
  await c.repeat('r2', 'con', 'ping\n', { every: 20, count: 0, echo: false });
  await until('running', () => (c.repeats.get('r2')?.sent ?? 0) >= 3);
  await c.closeSource('con');
  await until('closed', () => seen.some((s) => s.id === 'r2' && s.end === 'closed'));
  assert.equal(c.repeats.size, 0);
  await assert.rejects(c.repeat('r3', 'con', 'x', { every: 20, count: 1 }), /not open/);
  await assert.rejects(c.repeat('r4', 'nope', 'x', { every: 20, count: 1 }), /no source/);
});

test('repeats: commands on connect carry a macro\'s raw bytes (D112); bad escapes and those past the limit are named', () => {
  const list: Macro[] = [];
  const add = (text: string, onConnect = true) => {
    const m = { ...blankMacro(list), text, lineEnd: 'lf' as const, onConnect };
    list.push(m);
    return m.id;
  };
  add(String.raw`echo \xFF\x00\x80`);
  const bad = add(String.raw`oops \q`);
  add('not flagged', false);
  for (let i = 0; i < MAX_CONNECT; i++) add(`c${i}`);
  const r = connectCommands(list, 'crlf');
  assert.deepEqual([...r.commands[0]], [0x65, 0x63, 0x68, 0x6f, 0x20, 0xff, 0x00, 0x80, 0x0a]);
  assert.equal(r.commands.length, MAX_CONNECT);
  assert.deepEqual(r.bad, [bad]);
  assert.deepEqual(r.over, [list[list.length - 1].id]);
});
