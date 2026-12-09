import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { deviceById } from './index';
import { LAB_HELP } from './labBoard';
import { simulate, type SimOptions, type SimStep } from './simulate';

const lab = deviceById('lab-board')!;
const sim = (seconds: number, steps: SimStep[] = [], extra: Partial<SimOptions> = {}) =>
  simulate(lab.program, { seconds, seed: lab.seed, lineEnd: lab.lineEnd, steps, ...extra });

// The first 10 minutes with DTR on from the start and nothing sent: a known answer, byte for byte.
const TEN_MINUTES = {
  sha256: '3f9c6bd0b5f3002c4777251c63b270372e656017bc9976b289b4ac55d0c1edbf',
  bytes: 54692,
  firstStatus: 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 25.05 C',
  lastLine: 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 30.49 C',
};

const STATUS = /^Internal, 25000000 samples\/s, sine 1000\.000 Hz \(25000 samples\), clock locked, T1 (?:(-?\d+\.\d\d) C|not ready)$/;

test('lab-board: the first 10 minutes byte for byte (hash, first and last lines), CRLF, one status line a second', async () => {
  const r = await sim(600);
  const hash = createHash('sha256').update(r.bytes).digest('hex');
  assert.ok(r.text.endsWith('\r\n'));
  const lines = r.text.slice(0, -2).split('\r\n');
  assert.ok(!r.text.replace(/\r\n/g, '').includes('\n') && !r.text.replace(/\r\n/g, '').includes('\r'), 'only CRLF line ends');
  assert.deepEqual(lines.slice(0, LAB_HELP.length), LAB_HELP);
  const status = lines.slice(LAB_HELP.length);
  assert.equal(status.length, 600);
  const temps: number[] = [];
  let notReady = 0;
  for (const line of status) {
    const m = STATUS.exec(line);
    assert.ok(m, `status line: ${line}`);
    if (m[1] === undefined) notReady++;
    else temps.push(Number(m[1]));
  }
  assert.ok(notReady >= 1 && notReady <= 5, `not ready ${notReady} times`);
  assert.ok(Math.min(...temps) > 24.8 && Math.max(...temps) < 31.1, `temperatures ${Math.min(...temps)}…${Math.max(...temps)}`);
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  assert.ok(mean(temps.slice(0, 60)) + 3 < mean(temps.slice(-60)), 'warms up');
  const statusAt = r.chunks.slice(LAB_HELP.length).map((c) => c.at);
  statusAt.forEach((at, i) => assert.ok(Math.abs(at - (0.8 + i)) < 1e-9, `line ${i} at ${at}`));
  assert.deepEqual(
    { sha256: hash, bytes: r.bytes.length, firstStatus: status[0], lastLine: status[status.length - 1] },
    TEN_MINUTES,
  );
});

test('lab-board: silent while DTR is off; DTR on prints the help text as the Pico does, then the status lines', async () => {
  const r = await sim(8, [{ at: 5, signals: { dtr: true } }], { signals: { dtr: false, rts: false } });
  assert.equal(r.chunks[0].at, 5);
  const lines = r.text.split('\r\n');
  assert.deepEqual(lines.slice(0, LAB_HELP.length), LAB_HELP);
  assert.equal(lines.length - 1 - LAB_HELP.length, 3, 'status lines at 5.8, 6.8 and 7.8 s');
  const off = await sim(3, [{ at: 1.5, signals: { dtr: false } }]);
  assert.equal(off.text.split('\r\n').length - 1 - LAB_HELP.length, 1, 'one status line before DTR went off');
});

test('lab-board: commands are echoed and answered; they end at CR, LF or a 0.3 s pause, cut at 31 characters', async () => {
  const r = await sim(30, [
    { at: 2.3, input: 'STATUS\r\n' },
    { at: 3.1, input: 'sine 2000\n' },
    { at: 4.1, input: 'dc=70\r' },
    { at: 5.1, input: 'dc 12\r' },
    { at: 6.1, input: 'frobnicate\r' },
    { at: 7.1, input: 'he' },
    { at: 7.2, input: 'lp' },
    { at: 8.1, input: 'echo-this-is-a-very-long-command-text\n' },
    { at: 9.1, input: 'stair 10\n' },
  ]);
  const lines = r.text.split('\r\n');
  const after = (prefix: string) => lines[lines.indexOf(prefix) + 1];
  assert.match(after('> status'), /^Internal, .*, sine 1000\.000 Hz/);
  assert.equal(after('> sine 2000'), 'OK, sine 2000.000 Hz (12500 samples)');
  assert.equal(after('> dc=70'), 'Bad value: 70 (0 to 63)');
  assert.equal(after('> dc 12'), 'OK, dc, code 12');
  assert.equal(after('> frobnicate'), 'Unknown command: frobnicate. Type help for the list.');
  assert.equal(after('> help'), '');
  assert.equal(lines[lines.indexOf('> help') + 2], 'Commands (type one and press Enter):');
  const helpChunk = r.chunks.find((c) => new TextDecoder().decode(c.bytes) === '> help\r\n');
  assert.ok(helpChunk && Math.abs(helpChunk.at - 7.5) < 1e-9, 'help ran 0.3 s after the last key');
  assert.ok(lines.includes('> echo-this-is-a-very-long-comman'), 'cut at 31 characters');
  assert.equal(after('> stair 10'), 'OK, stair 0 to 63, 10 s each');
  assert.ok(lines.some((l) => l.includes('dc, code 12, clock locked')));
  assert.ok(lines.some((l) => l.includes('sine 2000.000 Hz (12500 samples), clock locked')));
  const stair = lines.filter((l) => l.includes('stair, code'));
  assert.match(stair[0], /stair, code 0 \(10 s each, 10 s left, 0:00:00 since start\)/);
  assert.match(stair[stair.length - 1], /stair, code 2 \(10 s each, 10 s left, 0:00:20 since start\)/);
});

test('lab-board: the same seed gives the same bytes, another seed other temperatures', async () => {
  const a = await sim(120);
  const b = await sim(120);
  const c = await sim(120, [], { seed: lab.seed + 1 });
  assert.equal(Buffer.compare(Buffer.from(a.bytes), Buffer.from(b.bytes)), 0);
  assert.notEqual(Buffer.compare(Buffer.from(a.bytes), Buffer.from(c.bytes)), 0);
});
