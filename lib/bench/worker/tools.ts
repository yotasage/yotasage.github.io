// The commands of B1b and B2 (K1 on), each in a file of its own, reached from `BenchCore.run` by one line
// (`default: return this.tools.run(cmd)`), so core.ts stays inside its budget. `ToolHost` is what they need of the
// core: the scan's host, the port scan itself, the remembered list and two of the core's own steps.

import type { Command, ConsoleReply } from './protocol';
import { consoleQuery } from './console';
import { cleanNickname, nicknameRefusal, Nicknames } from './names';
import type { PortScan, ScanHost } from './scan';
import type { Remembered } from './state';
import { streamStop } from './stream';

export interface ToolHost extends ScanHost {
  readonly scan: PortScan;
  readonly remembered: ReadonlyMap<string, Remembered>;
  /** Opens the events file if none is (as a connect does). */
  open(): void;
  /** Writes the remembered list (with the names) soon. */
  save(): void;
}

export interface ToolExtra {
  console?: ConsoleReply;
}

const NONE: ToolExtra = {};

export class BenchTools {
  readonly names = new Nicknames();

  constructor(private readonly host: ToolHost) {}

  /** A command the core does not handle itself. */
  async run(cmd: Command): Promise<ToolExtra> {
    switch (cmd.type) {
      case 'console':
        return { console: await consoleQuery(this.host, cmd.key, String(cmd.line ?? '')) };
      case 'nickname':
        this.nickname(cmd.key, String(cmd.name ?? ''));
        return NONE;
      case 'streamStop':
        await streamStop(this.host, cmd.port);
        return NONE;
      default:
        throw new Error(`Unknown command "${(cmd as { type: string }).type}".`);
    }
  }

  private nickname(key: string, raw: string): void {
    const host = this.host;
    if (!host.insts.has(key) && !host.remembered.has(key)) throw new Error(`No instrument ${key}.`);
    const name = cleanNickname(raw);
    const why = nicknameRefusal(name);
    if (why !== null) throw new Error(why);
    const before = this.names.set(key, name);
    if (before === name) return;
    host.events().line(host.clock.now(), key, 'nickname', `from=${before}; to=${name}`);
    if (host.remembered.has(key)) host.save();
    host.touch();
  }
}
