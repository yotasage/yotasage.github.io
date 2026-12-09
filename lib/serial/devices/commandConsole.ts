// Example 5, the command console: silent until spoken to; answers one line per command (no echo, so the terminal's
// local echo shows what was sent): `help`, `get <name>` or `get all`, `set <name> <value>`, `ping` (`pong <ms> ms`
// after 1 to 5 ms), `echo <text>`, and `ERR …` for anything else.

import type { DeviceProgram } from './contract';

type Check = (value: string) => boolean;

const NAMES: readonly (readonly [string, string, Check, string])[] = [
  ['rate', '10', (v) => /^\d+$/.test(v) && +v >= 1 && +v <= 1000, 'a whole number from 1 to 1000'],
  ['mode', 'auto', (v) => v === 'auto' || v === 'manual' || v === 'off', 'auto, manual or off'],
  ['gain', '1.0', (v) => /^-?\d+(\.\d+)?$/.test(v), 'a number'],
  ['label', 'console', (v) => v.length > 0 && v.length <= 32, '1 to 32 characters'],
];

export const CONSOLE_HELP: readonly string[] = [
  'help               this list',
  'get <name>|all     show a setting (rate, mode, gain, label)',
  'set <name> <value> change a setting',
  'ping               answer pong with the time taken',
  'echo <text>        send <text> back',
];

export const commandConsole: DeviceProgram = async (d) => {
  const r = d.random;
  const values = new Map(NAMES.map(([name, value]) => [name, value]));
  for (;;) {
    const line = await d.readLine();
    if (line === null) continue;
    const text = line.trim();
    if (text.length === 0) continue;
    const space = text.indexOf(' ');
    const word = (space < 0 ? text : text.slice(0, space)).toLowerCase();
    const rest = space < 0 ? '' : text.slice(space + 1).trim();
    const args = rest.length > 0 ? rest.split(/\s+/) : [];
    switch (word) {
      case 'help':
        for (const l of CONSOLE_HELP) d.print(l);
        break;
      case 'get':
        if (args.length !== 1) d.print('ERR usage: get <name>|all');
        else if (args[0].toLowerCase() === 'all') for (const [k, v] of values) d.print(`${k}=${v}`);
        else if (values.has(args[0].toLowerCase())) d.print(`${args[0].toLowerCase()}=${values.get(args[0].toLowerCase())}`);
        else d.print(`ERR unknown name: ${args[0]}`);
        break;
      case 'set': {
        if (args.length < 2) {
          d.print('ERR usage: set <name> <value>');
          break;
        }
        const name = args[0].toLowerCase();
        const value = rest.slice(rest.indexOf(args[0]) + args[0].length).trim();
        const entry = NAMES.find(([n]) => n === name);
        if (entry === undefined) d.print(`ERR unknown name: ${args[0]}`);
        else if (!entry[2](value)) d.print(`ERR bad value for ${name}: ${value} (${entry[3]})`);
        else {
          values.set(name, value);
          d.print(`OK ${name}=${value}`);
        }
        break;
      }
      case 'ping': {
        const t0 = d.time();
        await d.sleep(r.range(0.001, 0.005));
        d.print(`pong ${Math.max(1, Math.round((d.time() - t0) * 1000))} ms`);
        break;
      }
      case 'echo':
        d.print(rest);
        break;
      default:
        d.print(`ERR unknown command: ${word} (try help)`);
    }
  }
};
