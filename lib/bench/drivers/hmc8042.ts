// HMC8042 power supply, read only (B1, plan D36), by the numbered rules of docs/bench/hmc8042.md: the state is read
// first and nothing is changed; every channel query acts on the channel selected with `INST:NSEL`, which the front
// panel shares, so the selection found is put back at the end of every poll line, after a failed poll, on stop and
// before `SYST:LOC`; an output that is off reads 0 V whatever is on its terminals, so it is given as blank; `LOG`
// and `DATA` commands are never sent (they froze the USB interface); every write has a timeout (the session's).

import type { Clock } from '../clock';
import type { Policy } from '../scpi/policy';
import type { ScpiError, ScpiSession } from '../scpi/session';

/** Forms of a measured-value query that names the channel instead of selecting it. None is known to work; the
 * probe (off by default) tries them once. */
export const CHANNEL_READ_PROBES: readonly string[] = ['MEAS:VOLT? OUT1', 'MEAS:VOLT? (@1)', 'MEAS:VOLT? CH1'];

const ALLOW = [
  '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', 'SYST:LOC',
  'INST:NSEL?', 'INST:NSEL 1', 'INST:NSEL 2',
  'MEAS:VOLT?', 'MEAS:CURR?', 'MEAS:POW?', 'VOLT?', 'CURR?',
  'OUTP:CHAN?', 'OUTP:MAST?', 'STAT:QUES:INST:ISUM1:COND?', 'STAT:QUES:INST:ISUM2:COND?',
  'VOLT:PROT:TRIP?', 'POW:PROT:TRIP?', 'FUSE:TRIP?', 'SYST:DATE?', 'SYST:TIME?',
];

const CONSOLE: ReadonlySet<string> = new Set([
  '*IDN?', 'SYST:ERR?', 'SYST:VERS?', '*OPC?', '*ESR?', '*STB?', 'INST:NSEL?', 'INST?', 'VOLT?', 'CURR?', 'APPL?',
  'OUTP?', 'OUTP:CHAN?', 'OUTP:MAST?', 'STAT:QUES:INST:ISUM1:COND?', 'STAT:QUES:INST:ISUM2:COND?',
  'VOLT:PROT:TRIP?', 'POW:PROT:TRIP?', 'FUSE:TRIP?', 'SYST:DATE?', 'SYST:TIME?',
]);

export const HMC8042_POLICY: Policy = {
  allow: new Set(ALLOW),
  // Never LOG or DATA (they froze the supply's USB interface, rule 12), HCOP or MEAS.
  console: CONSOLE,
};

/** The list with the probe's forms added: only a session whose driver was made with `probeChannelRead` gets it. */
export const HMC8042_PROBE_POLICY: Policy = {
  allow: new Set(ALLOW.concat(CHANNEL_READ_PROBES.map((p) => p.toUpperCase()))),
  console: CONSOLE,
};

export type SupplyMode = 'off' | 'CV' | 'CC' | '?';

export interface SupplyChannel {
  setV: number | null;
  setI: number | null;
  /** Armed (`OUTP:CHAN?`). The output is live only with the master on too. */
  armed: boolean;
  /** `STAT:QUES:INST:ISUM<n>:COND?`: 1 CV, 2 CC, 8 OPP, 512 OVP, 1024 fuse. */
  cond: number;
  mode: SupplyMode;
  /** `mode` was told from the readback, as `cond` said neither CV nor CC on a live output (029979945, R1). */
  modeInferred: boolean;
  ovp: boolean;
  opp: boolean;
  fuse: boolean;
}

export interface SupplyState {
  /** The channel selected on the front panel as found (1 or 2); it is put back after every poll. */
  selected: number;
  master: boolean;
  channels: [SupplyChannel, SupplyChannel];
  errors: string[];
  /** Some output is on (armed with the master on). */
  anyLive: boolean;
  t: number;
}

export interface SupplyReading {
  /** When the reply with the measured values arrived, ms. */
  t: number;
  /** Volts per channel; `null` while the output is off or just switched on (the readback is stale). */
  v: [number | null, number | null];
  i: [number | null, number | null];
  /** U1, I1, U2, I2 as sent; `null` where blank. */
  text: [string | null, string | null, string | null, string | null];
  /** Some output is on (armed with the master on). False: every output is off, and no data row is due; true with
   * blank values: an output is on but its readback is not yet to be trusted, or the others are off. */
  anyLive: boolean;
}

export type SupplyEvent =
  | { kind: 'state'; t: number; state: SupplyState }
  | { kind: 'set'; t: number; channel: number; what: 'V' | 'I'; from: number | null; to: number | null }
  | { kind: 'master'; t: number; from: boolean; to: boolean }
  /** Every output went off (`anyLive` false) or the first one came on. */
  | { kind: 'live'; t: number; anyLive: boolean }
  | { kind: 'armed'; t: number; channel: number; from: boolean; to: boolean }
  /** The mode changed, or how it is known (`inferred`: from the readback, see `modeOf`). */
  | { kind: 'mode'; t: number; channel: number; from: SupplyMode; to: SupplyMode; inferred: boolean }
  | { kind: 'trip'; t: number; channel: number; what: 'OVP' | 'OPP' | 'fuse'; on: boolean }
  /** The visitor chose another channel on the panel; that one is put back from now on. */
  | { kind: 'selection'; t: number; from: number; to: number }
  | { kind: 'gap'; t: number; open: boolean; reason: string }
  | { kind: 'errors'; t: number; errors: string[] }
  /** A combined line got no answer: from now on every query is sent on its own. */
  | { kind: 'compound'; t: number; on: boolean }
  | { kind: 'probe'; t: number; command: string; reply: string | null; errors: string[] }
  /** `command`: the line that was asked, when one was (X2). */
  | { kind: 'fault'; t: number; code: string; message: string; fatal: boolean; command?: string };

export interface SupplyOptions {
  clock: Clock;
  onReading(reading: SupplyReading): void;
  onEvent?(event: SupplyEvent): void;
  /** Polls per second, 1 to 2. Default 1. */
  pollHz?: number;
  /** Set values and trip flags are read every this many polls. Default 5. */
  slowEvery?: number;
  /** A channel's readings are blank until it has been seen live for this long (rule 8). Default 700. */
  staleMs?: number;
  /** Several queries in one line (measured for the readings; the driver falls back by itself). Default true. */
  compound?: boolean;
  /** Per command. Default 500. */
  timeoutMs?: number;
  /** Try once, on `start`, the forms of `CHANNEL_READ_PROBES` and report each as a `probe` event. The session
   * must hold `HMC8042_PROBE_POLICY`. Default false: the real run decides. */
  probeChannelRead?: boolean;
}

const FAULT_LIMIT = 3;

function channel(): SupplyChannel {
  return { setV: null, setI: null, armed: false, cond: 0, mode: 'off', modeInferred: false, ovp: false, opp: false, fuse: false };
}

/** A readback for telling the mode: NaN when blank or no number. */
function measured(text: string | undefined): number {
  return text === undefined || text.trim() === '' ? NaN : Number(text);
}

function num(text: string, command: string): number {
  const v = Number(text);
  if (text.trim() === '' || v !== v) throw new Error(`The supply answered "${text}" to ${command}.`);
  return v;
}

export class Hmc8042 {
  state: SupplyState | null = null;
  readonly stats = { polls: 0, faults: 0, restores: 0 };

  private readonly clock: Clock;
  private readonly options: SupplyOptions;
  private readonly timeoutMs: number;
  private readonly staleMs: number;
  private readonly slowEvery: number;
  private compound: boolean;
  private pollMs: number;
  private running = false;
  private paused = false;
  private cancelTimer: (() => void) | null = null;
  private cycle: Promise<void> | null = null;
  private nextDue = 0;
  private count = 0;
  private faults = 0;
  private found = 1;
  private liveSince: [number | null, number | null] = [null, null];

  constructor(
    private readonly session: ScpiSession,
    options: SupplyOptions,
  ) {
    this.options = options;
    this.clock = options.clock;
    this.timeoutMs = options.timeoutMs ?? 500;
    this.staleMs = options.staleMs ?? 700;
    this.slowEvery = Math.max(1, options.slowEvery ?? 5);
    this.compound = options.compound ?? true;
    this.pollMs = 1000;
    this.setPollHz(options.pollHz);
  }

  get polling(): boolean {
    return this.running;
  }

  get usesCompound(): boolean {
    return this.compound;
  }

  setPollHz(hz: number | undefined): void {
    const h = hz === undefined || !(hz > 0) ? 1 : hz < 1 ? 1 : hz > 2 ? 2 : hz;
    this.pollMs = 1000 / h;
  }

  /** The whole state, nothing changed but the selected channel, which is put back. */
  async readState(): Promise<SupplyState> {
    const s = this.session;
    const o = { timeoutMs: this.timeoutMs };
    const errors = await s.readErrors(o);
    const selected = num(await s.query('INST:NSEL?', o), 'INST:NSEL?');
    this.found = selected === 2 ? 2 : 1;
    const state: SupplyState = { selected: this.found, master: false, channels: [channel(), channel()], errors, anyLive: false, t: 0 };
    const readback = [NaN, NaN, NaN, NaN];
    try {
      for (let n = 1; n <= 2; n++) {
        const c = state.channels[n - 1];
        await s.write(`INST:NSEL ${n}`, o);
        c.setV = num(await s.query('VOLT?', o), 'VOLT?');
        c.setI = num(await s.query('CURR?', o), 'CURR?');
        c.armed = (await s.query('OUTP:CHAN?', o)) === '1';
        c.cond = num(await s.query(`STAT:QUES:INST:ISUM${n}:COND?`, o), 'COND?');
        if ((c.cond & 3) === 0 && c.armed) {
          // The register cannot tell CV from CC here: the readback will (modeOf).
          readback[2 * n - 2] = measured(await s.query('MEAS:VOLT?', o));
          readback[2 * n - 1] = measured(await s.query('MEAS:CURR?', o));
        }
        c.ovp = (await s.query('VOLT:PROT:TRIP?', o)) === '1';
        c.opp = (await s.query('POW:PROT:TRIP?', o)) === '1';
        c.fuse = (await s.query('FUSE:TRIP?', o)) === '1';
      }
      state.master = (await s.query('OUTP:MAST?', o)) === '1';
    } finally {
      await this.restore();
    }
    const now = this.clock.now();
    state.t = now;
    for (let n = 0; n < 2; n++) {
      const c = state.channels[n];
      const live = c.armed && state.master;
      if (live) state.anyLive = true;
      modeOf(c, live, readback[2 * n], readback[2 * n + 1]);
      // Seen live for the first time now: how long it has been on is not known, so the stale time counts from here.
      this.liveSince[n] = live ? (this.liveSince[n] ?? now) : null;
    }
    const previous = this.state;
    this.state = state;
    if (previous !== null) this.compare(previous, state, now, true);
    this.emit({ kind: 'state', t: now, state });
    return state;
  }

  /** Reads the state and starts polling. */
  async start(): Promise<SupplyState> {
    const state = await this.readState();
    if (this.options.probeChannelRead === true) await this.probe();
    this.paused = false;
    this.begin();
    return state;
  }

  /** The front-panel button: polling stops, the selection is put back, the keys are given back. */
  async pause(): Promise<void> {
    if (this.paused) return;
    this.paused = true;
    await this.halt();
    this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'panel' });
    await this.release();
  }

  async resume(): Promise<SupplyState> {
    const state = await this.readState();
    if (this.paused) {
      this.paused = false;
      this.emit({ kind: 'gap', t: this.clock.now(), open: false, reason: 'panel' });
    }
    this.begin();
    return state;
  }

  /** Stops polling, puts the selection back and gives the front panel back. Call before closing the link. */
  async stop(): Promise<void> {
    const was = this.running;
    await this.halt();
    if (was) this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'stop' });
    if (this.session.open) await this.release();
  }

  // Inside

  private async release(): Promise<void> {
    const o = { timeoutMs: this.timeoutMs, priority: true };
    this.stats.restores++;
    await this.session.write(`INST:NSEL ${this.found}`, o);
    await this.session.write('SYST:LOC', o);
  }

  private async restore(): Promise<void> {
    if (!this.session.open) return;
    this.stats.restores++;
    try {
      await this.session.write(`INST:NSEL ${this.found}`, { timeoutMs: this.timeoutMs, priority: true });
    } catch {
      // The link is gone: nothing can be put back.
    }
  }

  private begin(): void {
    if (this.running) return;
    this.running = true;
    this.faults = 0;
    this.count = 0;
    this.nextDue = this.clock.now();
    this.tick();
  }

  private async halt(): Promise<void> {
    this.running = false;
    if (this.cancelTimer !== null) {
      this.cancelTimer();
      this.cancelTimer = null;
    }
    if (this.cycle !== null) await this.cycle;
  }

  private readonly tick = (): void => {
    this.cancelTimer = null;
    if (!this.running) return;
    this.nextDue += this.pollMs;
    this.cycle = this.poll().then(this.after, this.after);
  };

  private readonly after = (): void => {
    this.cycle = null;
    if (!this.running) return;
    const now = this.clock.now();
    if (this.nextDue <= now) this.nextDue = now + Math.min(this.pollMs, 100);
    this.cancelTimer = this.clock.timer(this.nextDue - now, this.tick);
  };

  /** Several queries as one line, or one after the other; the replies in order. */
  private async line(items: readonly string[]): Promise<{ replies: string[]; t: number }> {
    const s = this.session;
    const o = { timeoutMs: this.timeoutMs };
    const replies: string[] = [];
    if (this.compound) {
      let queries = 0;
      for (const item of items) if (item.charCodeAt(item.length - 1) === 63) queries++;
      const command = items.join(';:');
      let reply;
      try {
        reply = await s.ask(command, o);
      } catch (error) {
        if ((error as Partial<ScpiError>).code === 'timeout') {
          this.compound = false;
          this.emit({ kind: 'compound', t: this.clock.now(), on: false });
        }
        throw error;
      }
      const f = reply.text.split(';');
      if (f.length !== queries) throw new Error(`The supply answered "${reply.text}" to ${command}.`);
      return { replies: f, t: reply.t };
    }
    let t = 0;
    for (const item of items) {
      if (item.charCodeAt(item.length - 1) === 63) {
        const reply = await s.ask(item, o);
        replies.push(reply.text);
        t = reply.t;
      } else await s.write(item, o);
    }
    return { replies, t };
  }

  private async poll(): Promise<void> {
    const state = this.state!;
    try {
      // The measured values, with the selection as it is now in front and the one found put back at the end.
      const a = await this.line(['INST:NSEL?', 'INST:NSEL 1', 'MEAS:VOLT?', 'MEAS:CURR?', 'INST:NSEL 2', 'MEAS:VOLT?', 'MEAS:CURR?', `INST:NSEL ${this.found}`]);
      const selected = num(a.replies[0], 'INST:NSEL?') === 2 ? 2 : 1;
      if (selected !== this.found) {
        this.emit({ kind: 'selection', t: a.t, from: this.found, to: selected });
        this.found = selected;
      }
      // Arming, CV/CC and trips per channel, the master.
      const b = await this.line(['INST:NSEL 1', 'OUTP:CHAN?', 'STAT:QUES:INST:ISUM1:COND?', 'INST:NSEL 2', 'OUTP:CHAN?', 'STAT:QUES:INST:ISUM2:COND?', 'OUTP:MAST?', `INST:NSEL ${this.found}`]);
      const next: SupplyState = { selected, master: b.replies[4] === '1', channels: [{ ...state.channels[0] }, { ...state.channels[1] }], errors: state.errors, anyLive: false, t: b.t };
      for (let n = 0; n < 2; n++) {
        const c = next.channels[n];
        c.armed = b.replies[2 * n] === '1';
        c.cond = num(b.replies[2 * n + 1], 'COND?');
        c.ovp = (c.cond & 512) !== 0;
        c.opp = (c.cond & 8) !== 0;
        c.fuse = (c.cond & 1024) !== 0;
      }
      if (this.count % this.slowEvery === 0 && this.count > 0) {
        const c = await this.line([
          'INST:NSEL 1', 'VOLT?', 'CURR?', 'VOLT:PROT:TRIP?', 'POW:PROT:TRIP?', 'FUSE:TRIP?',
          'INST:NSEL 2', 'VOLT?', 'CURR?', 'VOLT:PROT:TRIP?', 'POW:PROT:TRIP?', 'FUSE:TRIP?', `INST:NSEL ${this.found}`,
        ]);
        for (let n = 0; n < 2; n++) {
          const ch = next.channels[n];
          ch.setV = num(c.replies[5 * n], 'VOLT?');
          ch.setI = num(c.replies[5 * n + 1], 'CURR?');
          ch.ovp = ch.ovp || c.replies[5 * n + 2] === '1';
          ch.opp = ch.opp || c.replies[5 * n + 3] === '1';
          ch.fuse = ch.fuse || c.replies[5 * n + 4] === '1';
        }
      } else {
        // Between the slow reads a trip flag stays until the slow read says it is gone.
        for (let n = 0; n < 2; n++) {
          const ch = next.channels[n];
          const old = state.channels[n];
          ch.ovp = ch.ovp || old.ovp;
          ch.opp = ch.opp || old.opp;
          ch.fuse = ch.fuse || old.fuse;
        }
      }
      this.count++;
      this.stats.polls++;
      this.faults = 0;
      // A channel's values count only if it was live before the values were read and still is after (rules 8, 14).
      const reading: SupplyReading = { t: a.t, v: [null, null], i: [null, null], text: [null, null, null, null], anyLive: false };
      for (let n = 0; n < 2; n++) {
        const c = next.channels[n];
        const live = c.armed && next.master;
        if (live) next.anyLive = true;
        modeOf(c, live, measured(a.replies[1 + 2 * n]), measured(a.replies[2 + 2 * n]));
        const since = this.liveSince[n];
        if (!live) this.liveSince[n] = null;
        else if (since === null) this.liveSince[n] = b.t;
        else if (a.t - since >= this.staleMs) {
          const vt = a.replies[1 + 2 * n];
          const it = a.replies[2 + 2 * n];
          reading.v[n] = num(vt, 'MEAS:VOLT?');
          reading.i[n] = num(it, 'MEAS:CURR?');
          reading.text[2 * n] = vt;
          reading.text[2 * n + 1] = it;
        }
      }
      reading.anyLive = next.anyLive;
      this.state = next;
      this.compare(state, next, b.t, false);
      if (this.running) this.options.onReading(reading);
    } catch (error) {
      const e = error as Partial<ScpiError>;
      this.stats.faults++;
      const gone = e.code === 'closed' || e.code === 'lost';
      const fatal = gone || e.code === 'notAnswering' || e.code === 'refused' || e.code === 'writeTimeout' || ++this.faults >= FAULT_LIMIT;
      // Half a poll leaves the other channel selected: put the visitor's back before anything else.
      if (!gone) await this.restore();
      if (this.running || fatal) this.emit({ kind: 'fault', t: this.clock.now(), code: e.code ?? 'reply', message: (error as Error).message, fatal, command: e.command });
      if (fatal && this.running) {
        this.running = false;
        this.emit({ kind: 'gap', t: this.clock.now(), open: true, reason: 'fault' });
      }
    }
  }

  private compare(a: SupplyState, b: SupplyState, t: number, selection: boolean): void {
    if (selection && a.selected !== b.selected) this.emit({ kind: 'selection', t, from: a.selected, to: b.selected });
    if (a.master !== b.master) this.emit({ kind: 'master', t, from: a.master, to: b.master });
    if (a.anyLive !== b.anyLive) this.emit({ kind: 'live', t, anyLive: b.anyLive });
    for (let n = 0; n < 2; n++) {
      const x = a.channels[n];
      const y = b.channels[n];
      const ch = n + 1;
      if (x.setV !== y.setV) this.emit({ kind: 'set', t, channel: ch, what: 'V', from: x.setV, to: y.setV });
      if (x.setI !== y.setI) this.emit({ kind: 'set', t, channel: ch, what: 'I', from: x.setI, to: y.setI });
      if (x.armed !== y.armed) this.emit({ kind: 'armed', t, channel: ch, from: x.armed, to: y.armed });
      if (x.mode !== y.mode || x.modeInferred !== y.modeInferred) this.emit({ kind: 'mode', t, channel: ch, from: x.mode, to: y.mode, inferred: y.modeInferred });
      if (x.ovp !== y.ovp) this.emit({ kind: 'trip', t, channel: ch, what: 'OVP', on: y.ovp });
      if (x.opp !== y.opp) this.emit({ kind: 'trip', t, channel: ch, what: 'OPP', on: y.opp });
      if (x.fuse !== y.fuse) this.emit({ kind: 'trip', t, channel: ch, what: 'fuse', on: y.fuse });
    }
  }

  /** Once: does a measured-value query take a channel? A form that is not known gets no reply and an error. */
  private async probe(): Promise<void> {
    for (const command of CHANNEL_READ_PROBES) {
      let reply: string | null = null;
      let errors: string[] = [];
      try {
        reply = await this.session.query(command, { timeoutMs: this.timeoutMs });
      } catch (error) {
        const e = error as Partial<ScpiError>;
        if (e.code !== 'timeout') {
          await this.restore();
          throw error;
        }
        errors = (e.errors ?? []).slice();
      }
      this.emit({ kind: 'probe', t: this.clock.now(), command, reply, errors });
    }
    await this.restore();
  }

  private emit(event: SupplyEvent): void {
    if (this.options.onEvent) this.options.onEvent(event);
  }
}

/** A current this close to the limit is current limiting: two counts of the 0.1 mA readback, or 1 % of the limit. */
const CC_MARGIN_A = 2e-4;
const CC_MARGIN_SHARE = 0.01;

/** Sets a channel's `mode` and `modeInferred`. The condition register says CV (bit 0) or CC (bit 1), the other way
 * round from the manual (hmc8042.md). When it says neither on a live output (029979945 answered 0 on both channels in
 * R1, at 53.8 and 16.8 mA against limits of 60 and 50 mA, the other supply 1), the mode is told from the readback
 * and marked as inferred: CC when the current is at the limit, CV otherwise. `?` only when neither can tell. */
export function modeOf(c: SupplyChannel, live: boolean, volts: number, amps: number): void {
  c.modeInferred = false;
  if (!live) c.mode = 'off';
  else if ((c.cond & 2) !== 0) c.mode = 'CC';
  else if ((c.cond & 1) !== 0) c.mode = 'CV';
  else if (amps === amps && c.setI !== null) {
    c.modeInferred = true;
    c.mode = amps >= c.setI - Math.max(CC_MARGIN_A, CC_MARGIN_SHARE * c.setI) ? 'CC' : 'CV';
  } else if (volts === volts && amps === amps) {
    c.modeInferred = true;
    c.mode = 'CV';
  } else c.mode = '?';
}

