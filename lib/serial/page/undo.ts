// The undo history (S5p, D109; D20): named, reversible changes of every setting, logger, rule, macro, colour rule and
// bookmark (never data, connects or disconnects). An entry is a pair of closures that set the state before and after
// (so undo and redo are exact whatever happened between); quick repeats of the same change (a slider dragged, a font
// stepped, a name typed) with the same `key` within COALESCE_MS join into one entry that undoes to the state before
// the first. S5a1's SettingsHub plugs in through `attachHub` (its `onCommit` and `restore`); other parts push entries
// themselves. Framework-free.

export const UNDO_LIMIT = 200;
export const COALESCE_MS = 1000;

export interface UndoEntry {
  /** What changed, in the page's words ("Font size 14 px"). */
  label: string;
  undo(): void;
  redo(): void;
}

interface Kept extends UndoEntry {
  key: string | null;
  at: number;
}

const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class UndoHistory {
  private done: Kept[] = [];
  private undone: Kept[] = [];
  private applying = false;
  private readonly listeners = new Set<() => void>();

  constructor(readonly limit = UNDO_LIMIT, private readonly now: () => number = clock) {}

  /**
   * Records a change already made. With a `key` equal to the last entry's, within COALESCE_MS of it and nothing undone
   * since, the two join: the label and redo are the new ones, undo the first's. Ignored while an undo or redo runs.
   */
  push(entry: UndoEntry, key: string | null = null): void {
    if (this.applying) return;
    const at = this.now();
    const top = this.done[this.done.length - 1];
    this.undone = [];
    if (key !== null && top && top.key === key && at - top.at <= COALESCE_MS) {
      this.done[this.done.length - 1] = { label: entry.label, undo: top.undo, redo: entry.redo, key, at };
    } else {
      this.done.push({ label: entry.label, undo: entry.undo, redo: entry.redo, key, at });
      if (this.done.length > this.limit) this.done.splice(0, this.done.length - this.limit);
    }
    this.emit();
  }

  /** Undoes the last change; its label, or null when there is none. */
  undo(): string | null {
    const e = this.done.pop();
    if (!e) return null;
    this.run(() => e.undo());
    e.at = -Infinity; // a change after an undo and redo never joins it
    this.undone.push(e);
    this.emit();
    return e.label;
  }

  redo(): string | null {
    const e = this.undone.pop();
    if (!e) return null;
    this.run(() => e.redo());
    this.done.push(e);
    this.emit();
    return e.label;
  }

  /**
   * S5c3 (D166): a change made together with the last entry (the tiles a logger's capture pins as the logger is saved)
   * becomes part of it: undone before it, redone after it. With no entry it is one of its own, labelled `label`.
   * Ignored while an undo or redo runs.
   */
  join(change: { undo(): void; redo(): void }, label = ''): void {
    if (this.applying) return;
    const top = this.done[this.done.length - 1];
    if (!top) {
      this.push({ label, undo: () => change.undo(), redo: () => change.redo() });
      return;
    }
    const u = top.undo, r = top.redo;
    top.undo = () => {
      change.undo();
      u();
    };
    top.redo = () => {
      r();
      change.redo();
    };
    this.emit();
  }

  /** Ends the joining of the last entry (a blur, Enter): the next change is an entry of its own. */
  seal(): void {
    const top = this.done[this.done.length - 1];
    if (top) top.at = -Infinity;
  }

  clear(): void {
    this.done = [];
    this.undone = [];
    this.emit();
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** Labels for the status line and the menu ("Undo: …"), or null. */
  get undoLabel(): string | null {
    return this.done[this.done.length - 1]?.label ?? null;
  }

  get redoLabel(): string | null {
    return this.undone[this.undone.length - 1]?.label ?? null;
  }

  /** True while an entry's undo or redo runs (changes made then are not recorded). */
  get busy(): boolean {
    return this.applying;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private run(fn: () => void): void {
    this.applying = true;
    try {
      fn();
    } finally {
      this.applying = false;
    }
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

/** What `attachHub` needs of S5a1's SettingsHub (lib/serial/settings.ts). */
export interface CommitSource<P extends string, V> {
  onCommit: ((c: { part: P; before: V; after: V; label: string }) => void) | null;
  restore(part: P, value: V): void;
}

/**
 * Records every hub change: undo restores the part's value before, redo after. Changes of the same fields of a part
 * join (a font stepped five times is one entry). Returns the detach.
 */
export function attachHub<P extends string, V>(history: UndoHistory, hub: CommitSource<P, V>): () => void {
  hub.onCommit = (c) => {
    const b = c.before as Record<string, unknown>, a = c.after as Record<string, unknown>;
    const fields = b && a && typeof b === 'object' && typeof a === 'object' ? Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])) : [];
    history.push({ label: c.label, undo: () => hub.restore(c.part, c.before), redo: () => hub.restore(c.part, c.after) }, `hub:${c.part}:${fields.sort().join(',')}`);
  };
  return () => {
    hub.onCommit = null;
  };
}
