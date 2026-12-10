// Runs a device under a virtual clock and collects what it writes, with the device time of each chunk: for tests
// (here and in later steps' line, logger and port checks). A day of output takes milliseconds.

import { VirtualClock } from './clock';
import type { DeviceProgram, SignalState } from './contract';
import { run, type RunEvent, type RunResult } from './run';

export interface SimStep {
  /** Device time in seconds. */
  at: number;
  /** Bytes or text the host sends. */
  input?: string | Uint8Array;
  signals?: Partial<SignalState>;
}

export interface SimOptions {
  seconds: number;
  seed: number;
  lineEnd: string;
  /** Signals at start: DTR and RTS on when absent (as after Chromium's `open()`). */
  signals?: Partial<SignalState>;
  steps?: readonly SimStep[];
}

export interface SimChunk {
  at: number;
  bytes: Uint8Array;
}

export interface SimResult {
  chunks: SimChunk[];
  events: RunEvent[];
  notes: { at: number; text: string }[];
  result: RunResult;
  /** Every byte written, joined. */
  bytes: Uint8Array;
  /** The bytes as UTF-8 text. */
  text: string;
}

export async function simulate(program: DeviceProgram, options: SimOptions): Promise<SimResult> {
  const clock = new VirtualClock();
  const chunks: SimChunk[] = [];
  const events: RunEvent[] = [];
  const notes: { at: number; text: string }[] = [];
  const device = run(program, {
    clock,
    seed: options.seed,
    lineEnd: options.lineEnd,
    signals: options.signals ?? { dtr: true, rts: true },
    output: (bytes) => chunks.push({ at: clock.now(), bytes }),
    note: (text, at) => notes.push({ at, text }),
    event: (e) => events.push(e),
  });
  const steps = [...(options.steps ?? [])].sort((a, b) => a.at - b.at);
  for (const step of steps) {
    await clock.advanceTo(step.at);
    if (step.signals) device.setSignals(step.signals);
    if (step.input !== undefined) device.input(step.input);
  }
  await clock.advanceTo(options.seconds);
  device.stop();
  const result = await device.done;
  let size = 0;
  for (const c of chunks) size += c.bytes.length;
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c.bytes, at);
    at += c.bytes.length;
  }
  return { chunks, events, notes, result, bytes, text: new TextDecoder().decode(bytes) };
}
