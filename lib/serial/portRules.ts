// The serial monitor's port rules as pure functions (architecture §4): line settings and their checks, the read
// buffer's size, the 1200-baud guard (D17), which granted port a request means (architecture §1), the reconnect rule
// (D16) and which saved ports reopen after a reload (D27). port.ts and ports.ts apply them to real ports.

export type Parity = 'none' | 'even' | 'odd';
export type FlowControl = 'none' | 'hardware';

/** What `SerialPort.open()` takes besides `bufferSize`. */
export interface LineSettings {
  baudRate: number;
  dataBits: 7 | 8;
  stopBits: 1 | 2;
  parity: Parity;
  flowControl: FlowControl;
}

export const DEFAULT_SETTINGS: LineSettings = Object.freeze({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });

/** The list the page offers; any whole number from 1 up is allowed (the driver decides, research-platform §1). */
export const COMMON_BAUDS: readonly number[] = [
  300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000,
  1500000, 2000000, 3000000,
];

export const MAX_BAUD = 4294967295;

/** Checked settings: anything missing or out of range takes the default. */
export function checkSettings(x: unknown): LineSettings {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const b = o.baudRate;
  return {
    baudRate: typeof b === 'number' && Number.isInteger(b) && b >= 1 && b <= MAX_BAUD ? b : DEFAULT_SETTINGS.baudRate,
    dataBits: o.dataBits === 7 ? 7 : 8,
    stopBits: o.stopBits === 2 ? 2 : 1,
    parity: o.parity === 'even' || o.parity === 'odd' ? o.parity : 'none',
    flowControl: o.flowControl === 'hardware' ? 'hardware' : 'none',
  };
}

export const sameSettings = (a: LineSettings, b: LineSettings): boolean =>
  a.baudRate === b.baudRate && a.dataBits === b.dataBits && a.stopBits === b.stopBits && a.parity === b.parity && a.flowControl === b.flowControl;

/** Short form for a status line: `115200 8N1`, `9600 7E2 RTS/CTS`. */
export function settingsLabel(s: LineSettings): string {
  return `${s.baudRate} ${s.dataBits}${s.parity[0].toUpperCase()}${s.stopBits}${s.flowControl === 'hardware' ? ' RTS/CTS' : ''}`;
}

// --- the read buffer -----------------------------------------------------------------------------------------------

export const MIN_BUFFER = 64 * 1024;
export const MAX_BUFFER = 16 * 1024 * 1024;
/** Seconds of data the buffer holds: a hidden tab's worker was late by up to 3.7 s (research-platform §3). */
export const BUFFER_SECONDS = 4;

/** Bits on the wire per character: start, data, parity, stop. */
export const bitsPerChar = (s: LineSettings): number => 1 + s.dataBits + (s.parity === 'none' ? 0 : 1) + s.stopBits;

/** `bufferSize` for `open()`: max(64 KiB, 4 s of data at the baud rate), at most 16 MiB (architecture §4). */
export function bufferSizeFor(s: LineSettings): number {
  const bytes = Math.ceil((BUFFER_SECONDS * s.baudRate) / bitsPerChar(s));
  return Math.min(MAX_BUFFER, Math.max(MIN_BUFFER, bytes));
}

// --- the 1200-baud touch (D17) -------------------------------------------------------------------------------------

export const RASPBERRY_PI_VENDOR = 0x2e8a;
export const TOUCH_BAUD = 1200;

/** True when opening would reboot a Raspberry Pi board into BOOTSEL: the page must have asked first. */
export const isBootselTouch = (ids: PortIds, baudRate: number): boolean => ids.usbVendorId === RASPBERRY_PI_VENDOR && baudRate === TOUCH_BAUD;

// --- port identity -------------------------------------------------------------------------------------------------

/** What `getInfo()` gives: USB vendor and product, or a Bluetooth service class; nothing else (research-platform §1). */
export interface PortIds {
  usbVendorId?: number;
  usbProductId?: number;
  bluetoothServiceClassId?: number | string;
}

export const sameIds = (a: PortIds, b: PortIds): boolean =>
  a.usbVendorId === b.usbVendorId && a.usbProductId === b.usbProductId && a.bluetoothServiceClassId === b.bluetoothServiceClassId;

/** True when the IDs name a kind of device (so matching by them means something). */
export const hasIds = (ids: PortIds): boolean => ids.usbVendorId !== undefined || ids.bluetoothServiceClassId !== undefined;

/** The ids as one key: `usb:2e8a:0009`, `bt:<class>`, or `unknown`. */
export function idsKey(ids: PortIds): string {
  if (ids.usbVendorId !== undefined) return `usb:${hex4(ids.usbVendorId)}:${ids.usbProductId === undefined ? '-' : hex4(ids.usbProductId)}`;
  if (ids.bluetoothServiceClassId !== undefined) return `bt:${String(ids.bluetoothServiceClassId).toLowerCase()}`;
  return 'unknown';
}

export const hex4 = (n: number): string => n.toString(16).padStart(4, '0');

/** The filter for `requestPort` that asks for the same kind of device (the Reconnect button, D16). */
export function requestFilter(ids: PortIds): PortIds[] {
  if (ids.usbVendorId !== undefined) return [ids.usbProductId === undefined ? { usbVendorId: ids.usbVendorId } : { usbVendorId: ids.usbVendorId, usbProductId: ids.usbProductId }];
  if (ids.bluetoothServiceClassId !== undefined) return [{ bluetoothServiceClassId: ids.bluetoothServiceClassId }];
  return [];
}

// --- which port ----------------------------------------------------------------------------------------------------

/** One port, several to ask between, or none. */
export type Pick<P> = { kind: 'one'; port: P } | { kind: 'ask'; ports: P[] } | { kind: 'none' };

/** A candidate as the rules see it. */
export interface Candidate<P> {
  port: P;
  ids: PortIds;
  /** Open in this tool (by any link). */
  busy: boolean;
  /** Seen by this context before (the set of architecture §1). */
  seen: boolean;
}

/**
 * The port the page's `requestPort()` meant, among the context's granted ports (architecture §1): the one with these
 * IDs that is new to the context's set; else the only free one with these IDs; several free: ask; else none.
 */
export function pickRequested<P>(cands: readonly Candidate<P>[], want: PortIds): Pick<P> {
  const free = cands.filter((c) => !c.busy && sameIds(c.ids, want));
  const fresh = free.filter((c) => !c.seen);
  if (fresh.length === 1) return { kind: 'one', port: fresh[0].port };
  if (free.length === 1) return { kind: 'one', port: free[0].port };
  if (free.length > 1) return { kind: 'ask', ports: free.map((c) => c.port) };
  return { kind: 'none' };
}

/**
 * D16 when a port arrives (a `connect`, or a rescan after Reconnect): `waiting` links lost a device with `ids`. When
 * exactly one free granted port has those IDs and exactly one link waits for them, that link takes it; with more on
 * either side, the page asks; with none, the links go on waiting. After Reconnect (`preferFresh`), a single port new to
 * the set is the one the visitor just picked and wins.
 */
export function pickReconnect<P>(cands: readonly Candidate<P>[], ids: PortIds, waiting: number, preferFresh = false): Pick<P> {
  if (!hasIds(ids)) return { kind: 'none' };
  const free = cands.filter((c) => !c.busy && sameIds(c.ids, ids));
  if (free.length === 0 || waiting === 0) return { kind: 'none' };
  if (preferFresh && waiting === 1) {
    const fresh = free.filter((c) => !c.seen);
    if (fresh.length === 1) return { kind: 'one', port: fresh[0].port };
  }
  if (free.length === 1 && waiting === 1) return { kind: 'one', port: free[0].port };
  return { kind: 'ask', ports: free.map((c) => c.port) };
}

/** A port to reopen after a reload (D27): its IDs and a key that is equal for interchangeable entries (same settings). */
export interface SavedRef {
  ids: PortIds;
  sameAs: string;
}

/**
 * D27: which granted free port each saved entry reopens. Entries and ports are grouped by IDs. One entry and one port:
 * that port. Several entries that are all alike (same `sameAs`) and no more ports than entries: the ports in order, the
 * rest missing. Otherwise the browser cannot tell the boards apart: each entry asks among the ports. No port: missing.
 */
export function assignSaved<P>(saved: readonly SavedRef[], cands: readonly Candidate<P>[]): Pick<P>[] {
  const out: Pick<P>[] = saved.map(() => ({ kind: 'none' }));
  const groups = new Map<string, number[]>();
  saved.forEach((s, i) => {
    if (!hasIds(s.ids)) return;
    const k = idsKey(s.ids);
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  for (const idx of groups.values()) {
    const ids = saved[idx[0]].ids;
    const free = cands.filter((c) => !c.busy && sameIds(c.ids, ids)).map((c) => c.port);
    if (free.length === 0) continue;
    const alike = idx.every((i) => saved[i].sameAs === saved[idx[0]].sameAs);
    if ((idx.length === 1 && free.length === 1) || (alike && idx.length > 1 && free.length <= idx.length)) {
      idx.forEach((i, j) => {
        if (j < free.length) out[i] = { kind: 'one', port: free[j] };
      });
    } else for (const i of idx) out[i] = { kind: 'ask', ports: free };
  }
  return out;
}

// --- receive errors --------------------------------------------------------------------------------------------------

/** The receive errors of research-platform §1: the first five end only the current reader. */
export type ReceiveError = 'BreakError' | 'FramingError' | 'ParityError' | 'BufferOverrunError' | 'UnknownError';

export const RECOVERABLE: readonly ReceiveError[] = ['BreakError', 'FramingError', 'ParityError', 'BufferOverrunError', 'UnknownError'];

/** The kind of a read error: a recoverable one by its name, else `lost` (NetworkError and anything unexpected). */
export function classifyReadError(e: unknown): ReceiveError | 'lost' {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  return (RECOVERABLE as readonly string[]).includes(name) ? (name as ReceiveError) : 'lost';
}
