// Port profiles (D19, D24, D25, D27): per kind of device (USB vendor and product, or a Bluetooth service), the line
// settings, DTR and RTS after open, send pacing, the line end of sent text, the commands sent on connect, the name the
// visitor gave it, and whether it reopens after a reload. Pure functions; the page keeps the list in localStorage
// under PROFILES_KEY in the checked form below, so a damaged or hand-edited value never reaches a port.

import { checkPacing, NO_PACING, type Pacing } from './pacing';
import { checkSettings, DEFAULT_SETTINGS, hasIds, idsKey, type LineSettings, type PortIds } from './portRules';

export const PROFILES_KEY = 'serial.ports';
export const PROFILES_VERSION = 1;
export const MAX_PROFILES = 64;
export const MAX_NAME = 64;
export const MAX_COMMANDS = 16;
export const MAX_COMMAND = 1024;
export const MAX_CONNECT_DELAY = 60_000;
export const MAX_OPEN = 16;

export type LineEnd = 'none' | 'cr' | 'lf' | 'crlf';
export const LINE_END_BYTES: Readonly<Record<LineEnd, string>> = { none: '', cr: '\r', lf: '\n', crlf: '\r\n' };

export interface PortProfile {
  /** `idsKey(ids)`: one profile per kind of device. */
  id: string;
  ids: PortIds;
  /** The visitor's name for it ('' = the device's own name, usbNames.ts). */
  name: string;
  settings: LineSettings;
  dtr: boolean;
  rts: boolean;
  pacing: Pacing;
  lineEnd: LineEnd;
  /** Text sent after every open and reopen (D25), each with `lineEnd`, `connectDelay` ms after opening. */
  connectCommands: string[];
  connectDelay: number;
  /** D27: reopen after a reload when it was open (on by default). */
  reopen: boolean;
  /** How many ports of this kind were open when the page was last left (kept by the page as ports open and close;
   * two identical boards share a profile). */
  openCount: number;
  /** Last change, ms since 1970 (the oldest go first past MAX_PROFILES). */
  updated: number;
}

export function defaultProfile(ids: PortIds, now = Date.now()): PortProfile {
  return {
    id: idsKey(ids),
    ids: cleanIds(ids),
    name: '',
    settings: { ...DEFAULT_SETTINGS },
    dtr: true,
    rts: true,
    pacing: { ...NO_PACING },
    lineEnd: 'lf',
    connectCommands: [],
    connectDelay: 0,
    reopen: true,
    openCount: 0,
    updated: now,
  };
}

function cleanIds(x: unknown): PortIds {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const u16 = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffff ? v : undefined);
  const ids: PortIds = {};
  const vid = u16(o.usbVendorId);
  const pid = u16(o.usbProductId);
  if (vid !== undefined) {
    ids.usbVendorId = vid;
    if (pid !== undefined) ids.usbProductId = pid;
  } else {
    const bt = o.bluetoothServiceClassId;
    if ((typeof bt === 'string' && bt.length > 0 && bt.length <= 64) || (typeof bt === 'number' && Number.isInteger(bt) && bt >= 0)) ids.bluetoothServiceClassId = bt;
  }
  return ids;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** The checked form of one kept profile, or null when it names no device. */
export function checkProfile(x: unknown): PortProfile | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const ids = cleanIds(o.ids);
  if (!hasIds(ids)) return null;
  const le = o.lineEnd;
  const cmds = Array.isArray(o.connectCommands) ? o.connectCommands.filter((c): c is string => typeof c === 'string').slice(0, MAX_COMMANDS).map((c) => c.slice(0, MAX_COMMAND)) : [];
  const delay = typeof o.connectDelay === 'number' && Number.isFinite(o.connectDelay) && o.connectDelay > 0 ? Math.min(o.connectDelay, MAX_CONNECT_DELAY) : 0;
  const updated = typeof o.updated === 'number' && Number.isFinite(o.updated) && o.updated >= 0 ? o.updated : 0;
  return {
    id: idsKey(ids),
    ids,
    name: str(o.name, MAX_NAME).trim(),
    settings: checkSettings(o.settings),
    dtr: o.dtr !== false,
    rts: o.rts !== false,
    pacing: checkPacing(o.pacing),
    lineEnd: le === 'none' || le === 'cr' || le === 'crlf' ? le : 'lf',
    connectCommands: cmds,
    connectDelay: delay,
    reopen: o.reopen !== false,
    openCount: typeof o.openCount === 'number' && Number.isInteger(o.openCount) && o.openCount > 0 ? Math.min(o.openCount, MAX_OPEN) : 0,
    updated,
  };
}

/** Reads the kept list (a JSON string or null): bad entries dropped, one per device (the newest), the newest 64. */
export function readProfiles(json: string | null | undefined): PortProfile[] {
  if (!json) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { ports?: unknown }).ports) ? (raw as { ports: unknown[] }).ports : [];
  const byId = new Map<string, PortProfile>();
  for (const x of list) {
    const p = checkProfile(x);
    if (!p) continue;
    const had = byId.get(p.id);
    if (!had || had.updated <= p.updated) byId.set(p.id, p);
  }
  return [...byId.values()].sort((a, b) => b.updated - a.updated).slice(0, MAX_PROFILES);
}

/** The kept form: `{ v: 1, ports: [...] }`. */
export function writeProfiles(list: readonly PortProfile[]): string {
  return JSON.stringify({ v: PROFILES_VERSION, ports: list.slice(0, MAX_PROFILES) });
}

/** The profile for a device: the kept one, or the defaults. */
export function profileFor(list: readonly PortProfile[], ids: PortIds): PortProfile {
  const id = idsKey(ids);
  return list.find((p) => p.id === id) ?? defaultProfile(ids);
}

/** The list with `p` in place of its device's profile (checked, stamped now), newest first. */
export function upsertProfile(list: readonly PortProfile[], p: PortProfile, now = Date.now()): PortProfile[] {
  const checked = checkProfile({ ...p, updated: now });
  if (!checked) return [...list];
  return [checked, ...list.filter((q) => q.id !== checked.id)].slice(0, MAX_PROFILES);
}

const enc = new TextEncoder();

/** A command as bytes: UTF-8 text and the profile's line end. */
export const encodeCommand = (text: string, lineEnd: LineEnd): Uint8Array => enc.encode(text + LINE_END_BYTES[lineEnd]);

/** The commands on connect as bytes for LinkOptions.connectCommands. */
export const connectBytes = (p: PortProfile): Uint8Array[] => p.connectCommands.map((c) => encodeCommand(c, p.lineEnd));

/** Equal for profiles that open a port the same way (D27's interchangeable entries). */
export const sameAsKey = (p: PortProfile): string =>
  JSON.stringify([p.settings, p.dtr, p.rts, p.pacing, p.lineEnd, p.connectCommands, p.connectDelay]);

/** D27: the kept profiles to reopen after a reload, one entry per port that was open (alike entries reopen in order). */
export function toReopen(list: readonly PortProfile[]): PortProfile[] {
  const out: PortProfile[] = [];
  for (const p of list) if (p.reopen) for (let i = 0; i < p.openCount; i++) out.push(p);
  return out;
}
