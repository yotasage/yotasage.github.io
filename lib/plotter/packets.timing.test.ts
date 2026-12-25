// The time limits of the plotter's packet table (N5), run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): 100 000 decoded UART frames built within 3 s, and a filtered page of
// them within 1 s. What the table holds and returns is in packets.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PacketTable } from './packets';
import type { ProtocolDecoderConfig, ResolvedTrace } from './types';
import { timedMessage, timedRetry } from './worker/timingTest';

/** A UART line of `frames` bytes at bit time `bt`: the times of its level changes and the levels, idle high. */
function uartLine(frames: number, bt: number): { times: Float64Array; values: string[] } {
  const times: number[] = [0];
  const values: string[] = ['1'];
  const set = (t: number, b: number): void => {
    const s = String(b & 1);
    if (values[values.length - 1] === s) return;
    times.push(t);
    values.push(s);
  };
  let t = 2 * bt;
  for (let i = 0; i < frames; i++) {
    const byte = (i * 37) & 0xff;
    set(t, 0);
    for (let b = 0; b < 8; b++) set(t + (1 + b) * bt, (byte >> b) & 1);
    set(t + 9 * bt, 1);
    t += 11 * bt;
  }
  return { times: Float64Array.from(times), values };
}

test('100 000 frames: built within 3 s, a filtered page within 1 s', async (tt) => {
  const track = uartLine(100_000, 1e-6);
  const trace = { config: { id: 'tx', label: 'tx' }, digital: { ...track, width: 1, radix: 'bin', scope: '' }, x: new Float64Array(0), y: new Float64Array(0) } as unknown as ResolvedTrace;
  const dec: ProtocolDecoderConfig = { id: 'u', protocol: 'uart', label: 'U', enabled: true, channels: { rx: 'tx' }, subplot: 0, baudRate: 1_000_000 };
  // Up to three runs, each on a new table (F55, worker/timingTest.ts).
  const r = await timedRetry(
    () => {
      const table = new PacketTable();
      const t0 = performance.now();
      table.update([dec], [trace]);
      const built = performance.now() - t0;
      assert.equal(table.all().length, 100_000);
      const t1 = performance.now();
      const p = table.query({ offset: 99_990, limit: 50, text: '41', protocols: [] });
      const filtered = performance.now() - t1;
      assert.ok(p.total > 0);
      return { built, filtered };
    },
    ({ built, filtered }) => [built >= 3000 && `built in ${built.toFixed(0)} ms`, filtered >= 1000 && `filtered in ${filtered.toFixed(0)} ms`]
  );
  assert.deepEqual(r.problems, [], timedMessage('packet table', r));
  tt.diagnostic(`built in ${r.value.built.toFixed(0)} ms, a filtered page in ${r.value.filtered.toFixed(0)} ms${r.runs > 1 ? ` (${r.report})` : ''}`);
});
