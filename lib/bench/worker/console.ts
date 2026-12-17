// The console (K1, D46, D64): one read-only query typed by the visitor, sent ahead of the polls through
// `ScpiSession.queryOnly`, whose gate (`consoleRefusal` with the driver's own `console` list, unchanged) refuses
// anything else without sending it: no `;`, no line break, no argument, never `MEAS`, `READ`, `DATA`, `HCOP` or
// `LOG`. Each query sent is a `console` line in the events file and a `console` diagnostic entry (not a warning),
// with its reply, or with the error queue read after a timeout. It works while logging: the query waits only for
// the poll in flight and delays the next ones by its round trip (a few ms).

import { ScpiError } from '../scpi/session';
import type { ConsoleReply } from './protocol';
import type { ToolHost } from './tools';

/** A console query's timeout. The instruments answer a known query in a few ms; after a timeout the session reads
 * the error queue (about 50 ms more) before the polls go on. */
export const CONSOLE_TIMEOUT_MS = 1000;

const round1 = (ms: number): number => Math.round(ms * 10) / 10;

export async function consoleQuery(host: ToolHost, key: string, line: string): Promise<ConsoleReply> {
  const i = host.insts.get(key);
  if (i === undefined) throw new Error(`No instrument ${key}.`);
  const session = i.session;
  if (session === null || !session.open) throw new Error(`${key} is not connected: connect it first.`);
  // Proposed (K1): the front panel is the visitor's while paused (D41); a query would not take it, but it waits.
  if (i.paused) throw new Error(`${key} is paused for its front panel: let the tool read it again first.`);
  const sent = line.trim();
  const b = host.begin('console', key, 0);
  try {
    const r = await session.queryOnly(line, { timeoutMs: CONSOLE_TIMEOUT_MS });
    const ms = round1(r.t - r.tSent);
    host.events().line(r.t, key, 'console', `query=${sent}; ms=${ms}; reply=${r.text}`);
    host.note(key, { t: r.t, kind: 'console', message: `Console: ${sent} answered in ${ms} ms.`, raw: r.text, command: sent });
    return { sent, text: r.text, t: host.wall(r.t), ms, timeout: false, errors: [] };
  } catch (e) {
    if (!(e instanceof ScpiError)) throw e;
    // Refused by the gate: nothing was sent, so nothing is written down.
    if (e.code === 'refused') throw new Error(e.message);
    if (e.code !== 'timeout') throw new Error(`${sent}: ${e.message}`);
    const t = host.clock.now();
    const errors = e.errors.slice();
    const queue = errors.length > 0 ? errors.join(' | ') : 'empty';
    host.events().line(t, key, 'console', `query=${sent}; timeout=yes; errors=${queue}`);
    host.note(key, { t, kind: 'console', message: `Console: ${sent} got no answer within ${CONSOLE_TIMEOUT_MS} ms.`, raw: errors.join('\n'), command: sent });
    return { sent, text: '', t: host.wall(t), ms: null, timeout: true, errors };
  } finally {
    host.end(b);
  }
}
