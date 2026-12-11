// The device contract (decision D5): a simulated device is an async program over these calls. The waiting calls
// (`readLine`, `read`, `sleep`, `unplug`) are awaited, so a runtime without blocking reads (a Python device with JSPI
// or `await`, phase 2's T5) can host the same contract. `run.ts` drives a program as a byte stream.
//
// Times are in seconds. Devices compute their output with + − × ÷ and `Math.sqrt` only (all correctly rounded in
// IEEE 754), so a seeded device writes the same bytes on every JavaScript engine and Node version.

/** The host-driven signals a device sees: DTR, RTS and break (the host's `setSignals`). */
export type SignalName = 'dtr' | 'rts' | 'break';
export type SignalState = Record<SignalName, boolean>;

/** A seeded, deterministic random source (`random.ts`). */
export interface Random {
  readonly seed: number;
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [lo, hi] (both included). */
  int(lo: number, hi: number): number;
  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number;
  /** About normal, mean 0, standard deviation 1 (the sum of four uniforms, so within ±3.47). */
  gauss(): number;
  pick<T>(items: readonly T[]): T;
}

export interface Device {
  /** The device's line end, which `print` appends (`\r\n` for the lab board, as the Pico SDK writes). */
  readonly lineEnd: string;
  readonly random: Random;
  /** Writes `text` and the line end. */
  print(text?: string): void;
  /** Writes text (UTF-8) or bytes as they are. */
  write(data: string | Uint8Array): void;
  /** The next line the host sent (without its CR, LF or CRLF), or `null` when `timeout` seconds pass first. No
   * timeout (or `Infinity`) waits for ever; 0 only takes a line already there. */
  readLine(timeout?: number): Promise<string | null>;
  /** Every byte the host sent and no call has taken yet, or `null` when `timeout` seconds pass with none. */
  read(timeout?: number): Promise<Uint8Array | null>;
  /** Seconds since the device started. */
  time(): number;
  sleep(seconds: number): Promise<void>;
  /** Calls `handler` each time the host changes `signal` (only on a change). */
  onSignal(signal: SignalName, handler: (on: boolean) => void): void;
  /** The signals as the host last set them. */
  signals(): SignalState;
  /** A note for the terminal, not part of the byte stream. */
  log(note: string): void;
  /** A simulated fault: the device leaves the bus for `seconds` and comes back (the flaky sensor). The host decides
   * what the port does (`run.ts` reports `unplug` and `replug` events); bytes sent meanwhile are lost. */
  unplug(seconds: number): Promise<void>;
}

/** A device program. It normally runs until the host stops it, which rejects its pending wait with `DeviceStopped`
 * (a program must let that error pass). */
export type DeviceProgram = (d: Device) => Promise<void>;

/** Thrown into a device's pending (and every later) wait once the host stops it. */
export class DeviceStopped extends Error {
  constructor() {
    super('The device was stopped.');
    this.name = 'DeviceStopped';
  }
}
