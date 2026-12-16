// "Stop the stream" (K1, D34, D67): a meter left streaming by a dead tab is found at connect (bytes that are no
// `*IDN?` reply) and left alone: nothing is sent unasked. On the visitor's click its port is opened again and
// `DATA:STREAM 0` is sent as the only line, through the action gate (D80); the meter sends one more byte after it
// (hmc8012.md "Streaming"), so the line is drained until it has been quiet for 300 ms (2 s at most), and then the
// port is identified as usual and the meter bound by its serial number. A `stream-stop` line in the events file
// says what was sent and drained. Whether the real meter takes the line (and goes to Remote) is not tried yet: the
// first use on a real meter waits for the owner (D37): X9 (D81) refuses it on every port that is not simulated
// until `REAL_ACTIONS_ALLOWED` lists it. X9 (review 4 finding 3): only a port whose USB id is the HMC8012's
// (`0aad:00ff`) gets the line; a stray numeric reply can make any port look "streaming".

import { SESSION } from '../log/events';
import { HMC8012_USB, IDENTIFY_POLICY, realRefusal, STREAM_STOP_POLICY } from '../scpi/policy';
import type { DrainResult, ScpiSession } from '../scpi/session';
import type { ToolHost } from './tools';

export const STREAM_STOP_LINE = 'DATA:STREAM 0';
export const STREAM_QUIET_MS = 300;
export const STREAM_DRAIN_MAX_MS = 2000;
/** The write's own timeout: a meter that does not take the line in this long has its link closed. */
export const STREAM_WRITE_MS = 1000;

export async function streamStop(host: ToolHost, portId: string): Promise<void> {
  const rec = host.scan.byId.get(portId);
  if (rec === undefined) throw new Error(`No port ${portId}.`);
  const label = rec.handle.label;
  if (rec.status !== 'streaming') throw new Error(`${label} is not streaming: nothing was sent.`);
  if (rec.handle.usb !== HMC8012_USB) throw new Error(`${label} is not known to be an HMC8012 meter, so nothing was sent: switch the instrument off and on, then connect again.`);
  const locked = realRefusal('stream-stop', rec.handle.simulated, host.realAllowed);
  if (locked !== null) throw new Error(locked);
  if (rec.busy) throw new Error(`${label} is busy: try again in a moment.`);
  host.open();
  const b = host.begin('stream-stop', portId, 0);
  const before = async (session: ScpiSession): Promise<void> => {
    session.setPolicy(STREAM_STOP_POLICY);
    let sent = false;
    let drained: DrainResult | null = null;
    try {
      await session.action('stream-stop', STREAM_STOP_LINE, { timeoutMs: STREAM_WRITE_MS });
      sent = true;
      drained = await session.drain(STREAM_QUIET_MS, STREAM_DRAIN_MAX_MS);
    } finally {
      session.setPolicy(IDENTIFY_POLICY);
      const tail = drained === null ? 'drained=none' : `drained=${drained.bytes}; quiet=${drained.quiet ? 'yes' : 'no'}`;
      host.events().line(host.clock.now(), SESSION, 'stream-stop', `port=${label}; sent=${sent ? STREAM_STOP_LINE : 'nothing'}; ${tail}`);
    }
  };
  try {
    await host.scan.reopen(rec, before);
  } finally {
    host.end(b);
  }
  if (rec.status === 'streaming') throw new Error(`${label} still streams after "${STREAM_STOP_LINE}": switch the meter off and on, then connect again.`);
  if (rec.status !== 'bound') throw new Error(`${label} stopped streaming but was not identified (${rec.status}${rec.message === '' ? '' : `: ${rec.message}`}).`);
}
