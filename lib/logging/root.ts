// Where a tool keeps its logs in the browser: names that released versions have written on visitors' devices, so a value
// here never changes once a tool has shipped (oldData.test.ts, root.test.ts).

export interface LogRoot {
  /** The folder in the origin's private storage (OPFS), one folder per session in it. */
  readonly opfs: string;
  /** The Web Lock of a live session is this and the session's name. No tool's prefix may begin with another's. */
  readonly lockPrefix: string;
  /** The IndexedDB database that keeps the picked folder's handle. */
  readonly idbName: string;
  /** The folder picker's id: the browser opens it where it was last time. */
  readonly pickerId: string;
  /** Give every new file an id of its own (`JournalEntry.fid`), for a tool that sends its files elsewhere. */
  readonly fileIds?: boolean;
}

/** The serial monitor's, and the default everywhere. Instrument control has a folder, a database and a picker of its own
 * but takes its locks under this prefix too. */
export const SERIAL_ROOT: LogRoot = {
  opfs: 'serial',
  lockPrefix: 'serial-journal:',
  idbName: 'yotasage_serial_v1',
  pickerId: 'serial-logs',
};
