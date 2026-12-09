// Example 4, the booting gadget: a boot log with ANSI colours (green OK, yellow WARN, red ERROR), a progress bar
// redrawn with `\r` up to 100 %, then the prompt `gadget> ` without a line end. It echoes each command line and
// answers `help`, `version` and `reboot` (which boots again).

import type { Device, DeviceProgram } from './contract';

export const GADGET_PROMPT = 'gadget> ';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const RESET = '\x1b[0m';
const BAR = 20;

const STEPS: readonly (readonly [string, 'OK' | 'WARN' | 'ERROR', string?])[] = [
  ['Checking memory (64 MiB)', 'OK'],
  ['Starting clocks', 'OK'],
  ['Mounting storage', 'OK'],
  ['Reading settings', 'WARN', 'no settings saved, defaults used'],
  ['Starting radio', 'ERROR', 'no antenna found'],
  ['Starting network', 'OK'],
  ['Starting sensors', 'OK'],
  ['Starting shell', 'OK'],
];

const COLOUR = { OK: GREEN, WARN: YELLOW, ERROR: RED } as const;

function stamp(t: number): string {
  return `[${t.toFixed(3).padStart(9, ' ')}]`;
}

async function boot(d: Device): Promise<void> {
  const r = d.random;
  const t0 = d.time();
  d.print('Gadget boot loader 2.1 (simulated)');
  d.print(`${stamp(0)} Booting...`);
  for (const [what, result, why] of STEPS) {
    await d.sleep(r.range(0.05, 0.6));
    const tail = why === undefined ? '' : `: ${why}`;
    d.print(`${stamp(d.time() - t0)} ${what} ... ${COLOUR[result]}${result}${RESET}${tail}`);
  }
  for (let p = 0; p <= 100; p += 5) {
    const full = p / 5;
    d.write(`\rLoading firmware [${'#'.repeat(full)}${'-'.repeat(BAR - full)}] ${String(p).padStart(3, ' ')} %`);
    if (p < 100) await d.sleep(0.1);
  }
  d.print();
  d.print(`${stamp(d.time() - t0)} Ready.`);
  d.write(GADGET_PROMPT);
}

export const bootingGadget: DeviceProgram = async (d) => {
  await boot(d);
  for (;;) {
    const line = await d.readLine();
    if (line === null) continue;
    d.print(line);
    const [word, ...rest] = line.trim().split(/\s+/);
    switch (word) {
      case '':
        break;
      case 'help':
        d.print('help      this list');
        d.print('version   the firmware version');
        d.print('reboot    start again');
        break;
      case 'version':
        d.print('gadget 2.1.0 (simulated), built 2026-01-15');
        break;
      case 'reboot':
        d.print('Rebooting...');
        await d.sleep(0.5);
        await boot(d);
        continue;
      default:
        d.print(`${RED}error:${RESET} unknown command '${[word, ...rest].join(' ')}' (try help)`);
    }
    d.write(GADGET_PROMPT);
  }
};
