// What a tool gives the loggers' parts of this folder (steps L5a and L5b, D131, D135; docs/logging/modules.md): the picked
// folder, the loggers with their live counters, and the editor's draft with its preview, as plain values and calls. The
// names are those the serial monitor's `useLoggers` and `useLogs` have had all along (it adds two in
// components/Serial/loggerHost.ts); a second tool writes these members itself. Each part asks for the members it uses
// (`Pick`). What only one tool has (a port to choose, a pin to a tile, a builder to open) is an optional property of the
// part that shows it, never a member here. Types only.
import type { ListCapture } from '../../lib/logging/page/captureList';
import type { LoggerPreview } from '../../lib/logging/page/loggerPreview';
import type { LoggerDest, LoggerEntry } from '../../lib/logging/page/loggers';
import type { LoggerInfo } from '../../lib/logging/worker/protocol';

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

/** The logger in the editor. */
export interface EditorDraft {
  entry: LoggerEntry;
  isNew: boolean;
  /** The saved entry's JSON (for "changed"), '' for a new one. */
  base: string;
  /** V2a (D562): captures made for it ("Log this value") that join the list when it is saved. */
  add?: ListCapture[];
  /** V4 (D601): "New capture…" opened the builder: the list's capture ids then. The first capture the list gains has
   * its values picked in this draft. */
  waitFor?: string[];
}

/** The loggers' counters, outside React's tree: a batch can bring them every frame, and only the parts that show them
 * draw again, as often as `subscribe` calls (the serial monitor: at most four times a second). */
export interface LoggersLive {
  subscribe: (fn: () => void) => () => void;
  /** A number that changes with every call of the subscribers. */
  get: () => number;
  /** By the entry's id. */
  infos: ReadonlyMap<string, LoggerInfo>;
  /** The files by logger name, newest last. */
  files: ReadonlyMap<string, readonly { name: string }[]>;
}

/** Everything the list (LoggersPanel.tsx) and the editor (LoggerEditor.tsx) need. */
export interface LoggerEditorHost extends LoggersHost {
  live: LoggersLive;
  draft: EditorDraft | null;
  preview: PreviewState;
  /** Whether the draft can be saved (its preview went well, it has a name and a source). */
  canSave: boolean;
  /** Loggers that wait because the captures list lacks values they pick, by id with the names. */
  blocked: Readonly<Record<string, readonly string[]>>;
  /** Loggers the engine refused, by id with its words. */
  refusals: Readonly<Record<string, string>>;
  /** The state of what a logger reads (`open` while it can write), or null when that is not there. */
  sourceFor: (e: LoggerEntry) => { state: string } | null;
  /** Its name as shown, there or not. */
  sourceLabel: (e: LoggerEntry) => string;
  /** `raw`: bytes as they came can be logged; without it that format is not offered (D55). */
  capabilities: { readonly raw: boolean };
  newLogger: () => void;
  /** Opens a saved logger in the editor (again: its draft is dropped). */
  edit: (id: string) => void;
  closeEditor: () => void;
  /** Saves the draft; `start`: a new logger starts at once. */
  saveDraft: (start: boolean) => unknown;
  start: (id: string) => void;
  stop: (id: string) => void;
  /** Lets a paused logger go on. */
  resume: (id: string) => void;
  /** A saved logger's colour, at once. */
  setColour: (id: string, hex: string) => void;
  /** Renames a value of the captures list everywhere it is used. */
  renameValue: (from: string, to: string) => unknown;
}
