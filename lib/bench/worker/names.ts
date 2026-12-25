// The visitor's names for instruments (K1, D65): "Left meter", "P side". One per instrument key, at most 24
// characters, kept by the worker with the remembered instruments in `instruments.json` (so a later visit and the
// events file know them; a simulated instrument's name lasts for the visit). Shown beside model and serial on the
// page, written as `name=` on `connect` and `present` lines and as a `nickname` line when changed. Never in a data
// file's name or header (D50): those say only what the instrument itself says.

import type { Remembered } from './state';

export const NICKNAME_MAX = 24;
/** Control characters (C0, DEL, C1), the line and paragraph separators, and `;` (the events file's pair separator). */
function bad(name: string): boolean {
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 || c === 0x3b) return true;
  }
  return false;
}

/** The name as kept: trimmed and in NFC. */
export function cleanNickname(name: string): string {
  return name.normalize('NFC').trim();
}

/** Why `name` (as `cleanNickname` gives it) cannot be a nickname, or `null`. '' is allowed: it takes the name away. */
export function nicknameRefusal(name: string): string | null {
  if (bad(name)) return 'A name cannot hold a line break, a tab, a control character or ";".';
  const n = Array.from(name).length;
  if (n > NICKNAME_MAX) return `A name has at most ${NICKNAME_MAX} characters (this one has ${n}).`;
  return null;
}

export class Nicknames {
  private readonly map = new Map<string, string>();

  /** The name of `key`, '' when none. */
  get(key: string): string {
    return this.map.get(key) ?? '';
  }

  /** Sets (or with '' takes away) a name already cleaned and checked; returns the one before. */
  set(key: string, name: string): string {
    const before = this.get(key);
    if (name === '') this.map.delete(key);
    else this.map.set(key, name);
    return before;
  }

  delete(key: string): void {
    this.map.delete(key);
  }

  /** The names of a remembered list as read from `instruments.json`; a stored name that is not a valid one now is
   * left out. */
  load(list: readonly Remembered[]): void {
    for (const r of list) {
      if (r.name === undefined) continue;
      const name = cleanNickname(r.name);
      if (name !== '' && nicknameRefusal(name) === null) this.map.set(r.key, name);
    }
  }

  /** The remembered list as written, each record with its name when it has one. */
  into(list: readonly Remembered[]): Remembered[] {
    return list.map((r) => {
      const name = this.map.get(r.key);
      const out: Remembered = { ...r };
      if (name === undefined) delete out.name;
      else out.name = name;
      return out;
    });
  }
}
