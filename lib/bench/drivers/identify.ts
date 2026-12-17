// Who is on the link (plan D39): after every open and resume the session drains, asks `*IDN?` and picks the driver
// by model; the serial number, never the port, says which instrument it is. A meter left streaming by a dead tab
// (D34) is recognised by its bytes and reported; nothing is sent to it unasked.

import type { Clock } from '../clock';
import type { Policy } from '../scpi/policy';
import { IDENTIFY_POLICY } from '../scpi/policy';
import type { SessionOptions } from '../scpi/session';
import { ScpiError, ScpiSession } from '../scpi/session';
import type { Transport } from '../transport/transport';
import { HMC8012_POLICY } from './hmc8012';
import { HMC8042_POLICY } from './hmc8042';

export type DriverId = 'hmc8012' | 'hmc8042' | 'generic';

export interface Instrument {
  kind: 'instrument';
  /** The `*IDN?` reply as sent. */
  idn: string;
  maker: string;
  model: string;
  serial: string;
  firmware: string;
  driver: DriverId;
  /** `<model>:<serial>`: what a link is bound to its panel and its files by. */
  key: string;
  /** Errors found waiting in the instrument's queue are read by the driver, not here. */
}

export type Identity =
  | Instrument
  /** Bytes keep arriving unasked and look like `DATA:STREAM` values. `sample` is some of them. */
  | { kind: 'streaming'; sample: string }
  /** No reply to `*IDN?`. */
  | { kind: 'silent'; message: string }
  /** A reply that is no `*IDN?` reply. */
  | { kind: 'unknown'; reply: string };

export interface IdentifyOptions {
  /** The line is quiet after this long without a byte. Default 300: a meter streaming at SLOW sends every 200 ms. */
  quietMs?: number;
  /** Bytes still arriving after this long are a stream. Default 1500. */
  maxMs?: number;
  /** Default 500. */
  timeoutMs?: number;
}

const STREAM = /^[-\d.E+,\s]+$/;

/** `HAMEG,HMC8012,029645241,01.207` (4 fields) or `Rohde&Schwarz,HMC8042,029979958,HW42000000,SW01.303` (5). */
export function parseIdn(reply: string): Instrument | null {
  const f = reply.split(',');
  if (f.length < 4) return null;
  for (let i = 0; i < f.length; i++) f[i] = f[i].trim();
  const model = f[1];
  const serial = f[2];
  if (f[0] === '' || model === '' || serial === '' || !/[A-Za-z]/.test(f[0]) || STREAM.test(reply)) return null;
  const last = f[f.length - 1];
  const upper = model.toUpperCase();
  return {
    kind: 'instrument',
    idn: reply,
    maker: f[0],
    model,
    serial,
    firmware: last.startsWith('SW') ? last.slice(2) : last,
    driver: upper === 'HMC8012' ? 'hmc8012' : upper === 'HMC8042' ? 'hmc8042' : 'generic',
    key: `${model}:${serial}`,
  };
}

export function policyFor(driver: DriverId): Policy {
  return driver === 'hmc8012' ? HMC8012_POLICY : driver === 'hmc8042' ? HMC8042_POLICY : IDENTIFY_POLICY;
}

/** Drains, then asks `*IDN?`. Sends nothing when the instrument is streaming, and nothing but `*IDN?` (and the
 * session's own `SYST:ERR?` after a timeout) otherwise. */
export async function identify(session: ScpiSession, options: IdentifyOptions = {}): Promise<Identity> {
  const quietMs = options.quietMs ?? 300;
  const drained = await session.drain(quietMs, options.maxMs ?? 1500);
  if (!drained.quiet && STREAM.test(drained.text)) return { kind: 'streaming', sample: drained.text.slice(0, 64) };
  for (let attempt = 0; ; attempt++) {
    let reply: string;
    try {
      reply = await session.query('*IDN?', { timeoutMs: options.timeoutMs ?? 500 });
    } catch (error) {
      if (!(error instanceof ScpiError) || (error.code !== 'timeout' && error.code !== 'notAnswering')) throw error;
      const stray = session.lastStray;
      if (stray !== '' && STREAM.test(stray)) return { kind: 'streaming', sample: stray.slice(0, 64) };
      return { kind: 'silent', message: error.message };
    }
    const found = parseIdn(reply);
    if (found !== null) return found;
    if (STREAM.test(reply)) return { kind: 'streaming', sample: reply.slice(0, 64) };
    // A reply cut off by an earlier session can come first: drain once and ask again.
    if (attempt === 1) return { kind: 'unknown', reply };
    await session.drain(quietMs, options.maxMs ?? 1500);
  }
}

export interface ConnectOptions extends Omit<SessionOptions, 'policy' | 'clock'> {
  clock: Clock;
  identify?: IdentifyOptions;
  /** K1: run on the new session before identity is asked (the stop of a stream, D67); its sends go through the
   * session's gates as any other. A rejection closes nothing: the caller closes the transport. */
  before?(session: ScpiSession): Promise<void>;
}

export interface Connection {
  session: ScpiSession;
  identity: Identity;
}

/** Opens a session on a transport and finds out what is there. For an instrument the session then holds its
 * driver's allow-list; in every other case it keeps the identify list (`*IDN?`, `SYST:ERR?`). The caller makes the
 * driver (`new Hmc8012(session, …)`, `new Hmc8042(session, …)`) after checking `identity.key` against the
 * instrument it expects on this link. */
export async function connect(transport: Transport, options: ConnectOptions): Promise<Connection> {
  const session = new ScpiSession(transport, { ...options, policy: IDENTIFY_POLICY });
  if (options.before) await options.before(session);
  const identity = await identify(session, options.identify);
  if (identity.kind === 'instrument') session.setPolicy(policyFor(identity.driver));
  return { session, identity };
}
