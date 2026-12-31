// What a tool gives the loggers' parts of this folder (step L5a, D131; docs/logging/modules.md): the picked folder, the
// loggers and the editor's draft, as plain values and calls. The names are those the serial monitor's `useLoggers` and
// `useLogs` have had all along, so its `Loggers` is a `LoggersHost` as it stands, with no object made in between; a second
// tool writes these few members itself. Each part asks for the members it uses (`Pick`). What only one tool has (a pin to
// a tile, a builder to open) is an optional property of the part that shows it, never a member here. Types only.
import type { LoggerPreview } from '../../lib/logging/page/loggerPreview';
import type { LoggerDest, LoggerEntry } from '../../lib/logging/page/loggers';

/** The editor's preview state (D155, D156). */
export type PreviewState =
  | { kind: 'idle' }
  | { kind: 'trying'; where: string }
  | { kind: 'ok'; result: LoggerPreview; untried: boolean }
  /** A regex took the trial's whole second on one line: named, never saved (D45, D156). */
  | { kind: 'runaway'; where: string; line: number; text: string; ms: number }
  | { kind: 'error'; where: string; message: string }
  | { kind: 'nolines' };

/** The picked folder as shown; `ask`: "Reconnect folder" (after a restart, or `refused` once the visitor said no). */
export type FolderView = { kind: 'none' } | { kind: 'ready' | 'ask'; name: string; refused?: boolean };

/** Why the last pick gave no folder (the system-folder refusal is a `cancel`: Edge rejects it the same way). */
export interface FolderNote {
  why: 'cancel' | 'gesture' | 'error' | 'store';
  message: string;
}

export interface FolderHost {
  /** Whether this browser can write to a picked folder; without it "Saves to" offers downloads (Firefox). */
  canPick: boolean;
  folder: FolderView;
  note: FolderNote | null;
  /** Opens the browser's picker, in the click that calls it. Anything falsy: no folder was picked (`note` says why). */
  choose: () => Promise<unknown>;
  /** Asks for the kept folder's permission again, in the click that calls it. */
  reconnect: () => Promise<unknown>;
  clearNote: () => void;
}

export interface LoggersHost {
  list: readonly LoggerEntry[];
  logs: FolderHost;
  /** Changes the editor's draft (saved with Apply or Start). */
  setDraft: (fn: (e: LoggerEntry) => LoggerEntry) => void;
  /** Where a saved logger's files go, at once. */
  setDest: (id: string, dest: LoggerDest) => void;
  /** A logger with lines kept only in this browser that waits for the visitor's answer before it goes. */
  asking: { id: string; name: string; lines: number } | null;
  cancelRemove: () => void;
  /** Deletes a logger; `force`: the visitor has answered. */
  remove: (id: string, force?: boolean) => void;
}
