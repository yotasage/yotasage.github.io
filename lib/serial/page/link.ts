// Settings in a link (S5p, D108; D33): an example, or a port profile, with loggers, colour rules, macros, tiles and view
// filters, in the address's hash (`#cfg=1z…`), never received data or the send history. Compact: short keys, then
// deflate-raw through the browser's own CompressionStream (no library; the plain form `1j` when that is not there or is
// no shorter), then base64url. At most MAX_LINK characters, with a clear error when the setup is larger. Decoded with
// the same checks as the session file (session.ts's checkParts, loggerCheck.ts), the inflated size bounded, and what
// came from a link is shown (`linkSummary`) before anything runs or connects (D33, as D22). Framework-free.

import type { DeviceId } from '../devices';
import type { LoggerSpec } from '../../logging/logger';
import type { Pacing } from '../pacing';
import type { LineSettings, PortIds } from '../portRules';
import { checkProfile, type LineEnd, type PortProfile } from '../profiles';
import type { ListCapture } from '../../logging/page/captureList';
import type { ColorRule } from './colorRules';
import { checkMacros, type Macro } from './macros';
import { checkParts, DEVICE_IDS, type FilterSpec, type Problem } from './session';
import type { PortTileSpec, TileSpec } from './tiles';

export const LINK_KEY = 'cfg';
export const LINK_VERSION = 1;
/** Longest hash value written or read (characters): links pasted into chats and mail stay whole well past this. */
export const MAX_LINK = 8000;
/** Largest inflated payload read (bytes). */
export const MAX_INFLATED = 256 * 1024;

/** A port profile without what belongs to one browser (its id, reopen and open count, time). */
export interface LinkProfile {
  /** The device it is for (applied when such a port is connected); absent: any port. */
  ids?: PortIds;
  name: string;
  settings: LineSettings;
  dtr: boolean;
  rts: boolean;
  pacing: Pacing;
  lineEnd: LineEnd;
  connectCommands: string[];
  connectDelay: number;
}

export interface LinkSetup {
  example?: DeviceId;
  profile?: LinkProfile;
  loggers: LoggerSpec[];
  colours: ColorRule[];
  macros: Macro[];
  tiles: (TileSpec | PortTileSpec)[];
  filters: FilterSpec[];
  /** V2a (D568): the captures its loggers and tiles use (key `k`), and the values each logger picks, by its name (its
   * entry in `l` is then `{ spec, values, headers }`; a logger with captures of its own stays its spec). */
  captures?: ListCapture[];
  picks?: Record<string, { values: string[]; headers?: Record<string, string> }>;
}

export type LinkError =
  /** The hash has no setup. */
  | 'none'
  | 'too-long'
  /** Not base64url, not deflate, not JSON. */
  | 'corrupt'
  | 'too-large'
  /** A later version of the page wrote it. */
  | 'newer'
  /** The browser cannot inflate the compressed form. */
  | 'unsupported';

export const emptyLink = (): LinkSetup => ({ loggers: [], colours: [], macros: [], tiles: [], filters: [] });

export function linkProfileOf(p: PortProfile): LinkProfile {
  const l: LinkProfile = { name: p.name, settings: p.settings, dtr: p.dtr, rts: p.rts, pacing: p.pacing, lineEnd: p.lineEnd, connectCommands: p.connectCommands, connectDelay: p.connectDelay };
  if (p.ids.usbVendorId !== undefined || p.ids.bluetoothServiceClassId !== undefined) l.ids = p.ids;
  return l;
}

function checkLinkProfile(x: unknown): LinkProfile | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const hasIds = !!o.ids && typeof o.ids === 'object';
  const p = checkProfile({ ...o, ids: hasIds ? o.ids : { usbVendorId: 0 } });
  if (!p) return null;
  const l = linkProfileOf(p);
  if (!hasIds) delete l.ids;
  return l;
}

// --- bytes -----------------------------------------------------------------------------------------------------------

function toBase64Url(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192) as unknown as number[]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  } catch {
    return null;
  }
}

/** Runs bytes through a (de)compression stream; null past `limit` bytes; throws on corrupt input. */
async function through(data: Uint8Array, stream: { writable: WritableStream<BufferSource>; readable: ReadableStream<Uint8Array> }, limit: number): Promise<Uint8Array | null> {
  const w = stream.writable.getWriter();
  w.write(data as BufferSource).catch(() => undefined);
  w.close().catch(() => undefined);
  const r = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await r.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const hasStreams = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

// --- encode and decode -----------------------------------------------------------------------------------------------

/** The payload with short keys and empty parts left out. */
function payload(s: LinkSetup): Record<string, unknown> {
  const o: Record<string, unknown> = { v: LINK_VERSION };
  if (s.example) o.e = s.example;
  if (s.profile) o.p = s.profile;
  if (s.captures?.length) o.k = s.captures;
  if (s.loggers.length) o.l = s.loggers.map((spec) => (s.picks?.[spec.name] ? { spec, ...s.picks[spec.name] } : spec));
  if (s.colours.length) o.c = s.colours;
  if (s.macros.length) o.m = s.macros;
  if (s.tiles.length) o.t = s.tiles;
  if (s.filters.length) o.f = s.filters;
  return o;
}

/** The hash value (`1z…` or `1j…`), or 'too-long' with the length it would have. */
export async function encodeLink(s: LinkSetup): Promise<{ value: string; error?: undefined } | { value?: undefined; error: 'too-long'; length: number }> {
  const json = new TextEncoder().encode(JSON.stringify(payload(s)));
  let best = `${LINK_VERSION}j${toBase64Url(json)}`;
  if (hasStreams()) {
    try {
      const z = await through(json, new CompressionStream('deflate-raw'), Infinity);
      if (z) {
        const v = `${LINK_VERSION}z${toBase64Url(z)}`;
        if (v.length < best.length) best = v;
      }
    } catch {
      // keep the plain form
    }
  }
  return best.length > MAX_LINK ? { error: 'too-long', length: best.length } : { value: best };
}

/** The full hash for a setup (`#cfg=…`), keeping the hash's other parts. */
export function withLink(hash: string, value: string | null): string {
  const parts = hash.replace(/^#/, '').split('&').filter((p) => p !== '' && !p.startsWith(`${LINK_KEY}=`));
  if (value) parts.push(`${LINK_KEY}=${value}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

/** The setup's value in a hash (`#cfg=…`, among other `&` parts), or null. */
export function linkValue(hash: string): string | null {
  for (const p of hash.replace(/^#/, '').split('&')) if (p.startsWith(`${LINK_KEY}=`)) return p.slice(LINK_KEY.length + 1);
  return null;
}

export async function decodeLink(hash: string): Promise<{ setup: LinkSetup; problems: Problem[]; error?: undefined } | { setup?: undefined; problems?: undefined; error: LinkError }> {
  const v = linkValue(hash);
  if (v === null || v === '') return { error: 'none' };
  if (v.length > MAX_LINK) return { error: 'too-long' };
  const m = /^(\d+)([jz])(.*)$/.exec(v);
  if (!m) return { error: 'corrupt' };
  if (Number(m[1]) > LINK_VERSION) return { error: 'newer' };
  const bytes = fromBase64Url(m[3]);
  if (!bytes) return { error: 'corrupt' };
  let json: Uint8Array | null = bytes;
  if (m[2] === 'z') {
    if (!hasStreams()) return { error: 'unsupported' };
    try {
      json = await through(bytes, new DecompressionStream('deflate-raw'), MAX_INFLATED);
    } catch {
      return { error: 'corrupt' };
    }
    if (!json) return { error: 'too-large' };
  } else if (json.length > MAX_INFLATED) return { error: 'too-large' };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    return { error: 'corrupt' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'corrupt' };
  const o = raw as Record<string, unknown>;
  if (typeof o.v === 'number' && o.v > LINK_VERSION) return { error: 'newer' };
  const problems: Problem[] = [];
  const parts = checkParts({ loggers: o.l, colours: o.c, tiles: o.t, filters: o.f, captures: o.k }, problems);
  const setup: LinkSetup = { loggers: parts.loggers.map((l) => l.spec), colours: parts.colours, tiles: parts.tiles, filters: parts.filters, macros: [] };
  if (parts.captures.length) setup.captures = parts.captures;
  for (const l of parts.loggers) if (l.values) (setup.picks ??= {})[l.spec.name] = { values: l.values, ...(l.headers ? { headers: l.headers } : {}) };
  if (o.e !== undefined) {
    if (DEVICE_IDS.includes(o.e as DeviceId)) setup.example = o.e as DeviceId;
    else problems.push({ part: 'sources', code: 'unknown', detail: String(o.e).slice(0, 64) });
  }
  if (o.p !== undefined) {
    const p = checkLinkProfile(o.p);
    if (p) setup.profile = p;
    else problems.push({ part: 'profiles', code: 'shape' });
  }
  if (o.m !== undefined) {
    setup.macros = checkMacros(o.m);
    const n = Array.isArray(o.m) ? o.m.length : 1;
    if (setup.macros.length < n) problems.push({ part: 'macros', code: 'shape', detail: `${n - setup.macros.length} of ${n}` });
  }
  return { setup, problems };
}

/** What the page shows before a link's setup is used (D33): what it holds and what would send or start. */
export function linkSummary(s: LinkSetup): {
  example: DeviceId | null;
  port: string | null;
  loggers: string[];
  /** Loggers that start without a click (no `start`, `now` or a time). */
  autoStart: string[];
  /** Texts sent to the device on connect: the profile's commands and the flagged macros. */
  onConnect: string[];
  macros: number;
  repeating: number;
  colours: number;
  tiles: number;
  filters: number;
} {
  return {
    example: s.example ?? null,
    port: s.profile ? s.profile.name || 'port' : null,
    loggers: s.loggers.map((l) => l.name),
    autoStart: s.loggers.filter((l) => !l.start || l.start.kind !== 'manual').map((l) => l.name),
    onConnect: [...(s.profile?.connectCommands ?? []), ...s.macros.filter((m) => m.onConnect).map((m) => m.text)],
    macros: s.macros.length,
    repeating: s.macros.filter((m) => m.repeat).length,
    colours: s.colours.length,
    tiles: s.tiles.length,
    filters: s.filters.length,
  };
}
