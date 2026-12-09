// Example 1, the lab board with a temperature sensor. It copies the line form of a Pico 2 stimulus board
// (test-files.md): a help text when DTR goes on, then once a second a CRLF status line ending in the sensor's
// `T1 31.25 C` (now and then `T1 not ready`), and commands that end at CR, LF or a 0.3 s pause, cut at 31 characters,
// lower-cased and echoed as `> cmd` before the answer. Nothing is written while DTR is off (the Pico SDK's USB
// stdio drops output until the host raises DTR).

import type { Device, DeviceProgram } from './contract';

const RATE = 25_000_000;
const FIRST_LINE = 0.8; // s after start, then every second
const IDLE = 0.3; // s: a command ends after this pause
const CMD_MAX = 31;
const CODES = 64;
const WARM_TAU = 240; // s: the warm-up curve 31 − 6·(τ/(t + τ))² °C

export const LAB_HELP: readonly string[] = [
  '',
  'Commands (type one and press Enter):',
  '  help, h, ?      show this text',
  '  status          print the status line now',
  '  sine <Hz>       a sine wave at <Hz>, 1 to 1000000',
  '  dc <code>       hold one code, 0 to 63',
  '  stair <s>       step through every code, <s> seconds each',
  '',
  'Words may be split by spaces, tabs or "=". Commands are not case sensitive.',
  'A command ends at Enter or after a pause of 0.3 s.',
  '',
  'Status line, once a second:',
  '  <clock>, <rate> samples/s, <waveform>, clock <state>, T1 <temperature>',
  '',
  'Clock:      internal, 25000000 samples/s',
  'Codes:      6 bits, 0 to 63',
  'Sensor:     T1, 0.01 C resolution',
  'Firmware:   lab board 1.4.2 (simulated)',
  '',
  'Outputs: EN=1 RST=0.',
  '',
];

type Wave =
  | { kind: 'sine'; hz: number }
  | { kind: 'dc'; code: number }
  | { kind: 'stair'; hold: number; start: number };

const two = (n: number): string => (n < 10 ? `0${n}` : String(n));

function hms(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/**
 * The board's own record of what it sent (for the logger checks of S3): each status line's device time and its
 * temperature as printed (`31.25`), or null for `T1 not ready`.
 */
export type LabRecord = (at: number, temp: string | null) => void;

export const labBoard: DeviceProgram = (d: Device) => labProgram(d, null);

/** The lab board, calling `record` for every status line it prints. */
export function recordingLabBoard(record: LabRecord): DeviceProgram {
  return (d: Device) => labProgram(d, record);
}

async function labProgram(d: Device, record: LabRecord | null): Promise<void> {
  const r = d.random;
  let shown: string | null = null;
  let wave: Wave = { kind: 'sine', hz: 1000 };
  let tick = 0;
  let notReady = r.int(120, 300);
  let noise = 0;
  let cmd = '';
  let idleAt = Infinity;

  const help = (): void => {
    for (const line of LAB_HELP) d.print(line);
  };

  const describe = (at: number): string => {
    if (wave.kind === 'sine') return `sine ${wave.hz.toFixed(3)} Hz (${Math.round(RATE / wave.hz)} samples)`;
    if (wave.kind === 'dc') return `dc, code ${wave.code}`;
    const since = Math.floor(at - wave.start + 1e-6);
    const code = Math.floor(since / wave.hold);
    if (code >= CODES) {
      wave = { kind: 'dc', code: CODES - 1 };
      return `dc, code ${CODES - 1}`;
    }
    return `stair, code ${code} (${wave.hold} s each, ${wave.hold - (since % wave.hold)} s left, ${hms(since)} since start)`;
  };

  const temperature = (at: number, ready: boolean): string => {
    if (!ready) {
      shown = null;
      return 'T1 not ready';
    }
    const k = WARM_TAU / (at + WARM_TAU);
    shown = (31 - 6 * k * k + noise).toFixed(2);
    return `T1 ${shown} C`;
  };

  const status = (at: number, ready = true): string =>
    `Internal, ${RATE} samples/s, ${describe(at)}, clock locked, ${temperature(at, ready)}`;

  const printStatus = (at: number, ready = true): void => {
    d.print(status(at, ready));
    record?.(at, shown);
  };

  const answer = (text: string): void => {
    d.print(`> ${text}`);
    const words = text.split(/[ \t=]+/).filter((w) => w.length > 0);
    if (words.length === 0) return;
    const [word, arg] = words;
    const num = arg === undefined ? NaN : Number(arg);
    switch (word) {
      case 'help':
      case 'h':
      case '?':
        help();
        return;
      case 'status':
        printStatus(d.time());
        return;
      case 'sine':
        if (!(num >= 1 && num <= 1_000_000)) d.print(`Bad value: ${arg ?? '(none)'} (1 to 1000000 Hz)`);
        else {
          wave = { kind: 'sine', hz: num };
          d.print(`OK, ${describe(d.time())}`);
        }
        return;
      case 'dc':
        if (!(Number.isInteger(num) && num >= 0 && num < CODES)) d.print(`Bad value: ${arg ?? '(none)'} (0 to 63)`);
        else {
          wave = { kind: 'dc', code: num };
          d.print(`OK, dc, code ${num}`);
        }
        return;
      case 'stair':
        if (!(Number.isInteger(num) && num >= 1 && num <= 86_400)) d.print(`Bad value: ${arg ?? '(none)'} (1 to 86400 s)`);
        else {
          wave = { kind: 'stair', hold: num, start: d.time() };
          d.print(`OK, stair 0 to 63, ${num} s each`);
        }
        return;
      default:
        d.print(`Unknown command: ${word}. Type help for the list.`);
    }
  };

  const finish = (): void => {
    const text = cmd.toLowerCase();
    cmd = '';
    idleAt = Infinity;
    if (text.length > 0) answer(text);
  };

  d.onSignal('dtr', (on) => {
    if (on) help();
  });
  if (d.signals().dtr) help();

  for (;;) {
    const due = FIRST_LINE + tick;
    const now = d.time();
    if (now >= due) {
      noise += 0.3 * (0.02 * r.gauss() - noise);
      const ready = tick !== notReady;
      if (!ready) notReady += r.int(120, 300);
      if (d.signals().dtr) printStatus(due, ready);
      tick++;
      continue;
    }
    if (now >= idleAt) {
      finish();
      continue;
    }
    const bytes = await d.read(Math.min(due, idleAt) - now);
    if (bytes === null) continue;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === 13 || b === 10) finish();
      else {
        if (cmd.length < CMD_MAX) cmd += String.fromCharCode(b);
        idleAt = d.time() + IDLE;
      }
    }
  }
}
