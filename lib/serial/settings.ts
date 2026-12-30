// The serial monitor's settings hub (S5a1, D20, D30–D32, D80): every setting the page shows goes through one place,
// so S5c can hook the undo history into it (`onCommit`) without touching the controls. The view's settings (font size,
// time column, clear separator, scrollback limit) are kept in localStorage under `serial.view` (D19), each field
// validated on its own: a damaged or hand-edited entry gives the default for that field only.

import type { LoggersSettings } from '../logging/page/loggers';
import type { CapturesSettings } from '../logging/page/captureList';
import type { TimeForm } from './view/time';
import { MACROS_KEY } from './page/macros';
import { PROFILES_KEY, readProfiles, writeProfiles, type PortProfile } from './profiles';
import type { StripTileSpec } from './page/tiles';
import {
  DEFAULT_SEND, parseSend, readMacroSettings, SEND_KEY, writeMacroSettings,
  type FilterSettings, type MacroSettings, type RulesSettings, type SendSettings,
} from './page/readingSettings';

export const VIEW_KEY = 'serial.view';

/** Font sizes (px) the terminal offers with Ctrl+= and Ctrl+− (D30). */
export const FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24] as const;
export const DEFAULT_FONT = 13;

/** Scrollback limits in lines (D31); the byte limit follows (256 B a line, at least 256 MB). */
export const SCROLLBACK = [10_000, 100_000, 1_000_000, 2_000_000] as const;
export const DEFAULT_SCROLLBACK = 1_000_000;
export const scrollbackBytes = (lines: number): number => Math.max(256 * 1024 * 1024, lines * 256);

const FORMS: readonly TimeForm[] = ['off', 'absolute', 'relative', 'delta', 'device'];

export interface ViewSettings {
  /** Terminal font size in px (D30). */
  fontSize: number;
  /** Time column (D74). */
  time: TimeForm;
  /** Digits after the point, 0–6. */
  decimals: number;
  /** Absolute times with the date. */
  date: boolean;
  /** Clear codes (FF, ESC[2J) show a "screen cleared" separator (D32). */
  clearSeparator: boolean;
  /** Most lines kept per port (D31). */
  scrollback: number;
  /** S6d1 (D310): long lines wrap at the view's width ('on'), scroll sideways ('off'), or by the width ('auto': wrapped
   * below 768 px, the phone's layout). */
  wrap: WrapMode;
}

export type WrapMode = 'auto' | 'on' | 'off';
const WRAPS: readonly WrapMode[] = ['auto', 'on', 'off'];

/** Whether lines wrap: the setting, or its default by the layout (on for the phone's, below 768 px). */
export function wrapsAt(mode: WrapMode, phone: boolean): boolean {
  return mode === 'auto' ? phone : mode === 'on';
}

export const DEFAULT_VIEW: Readonly<ViewSettings> = Object.freeze({
  fontSize: DEFAULT_FONT,
  time: 'absolute',
  decimals: 3,
  date: false,
  clearSeparator: false,
  scrollback: DEFAULT_SCROLLBACK,
  wrap: 'auto',
});

export function parseView(raw: string | null | undefined): ViewSettings {
  let o: unknown = null;
  if (typeof raw === 'string' && raw.length > 0 && raw.length < 4096) {
    try {
      o = JSON.parse(raw);
    } catch {
      o = null;
    }
  }
  const r = (o && typeof o === 'object' && !Array.isArray(o) ? o : {}) as Record<string, unknown>;
  const d = DEFAULT_VIEW;
  return {
    fontSize: (FONT_SIZES as readonly number[]).includes(r.fontSize as number) ? (r.fontSize as number) : d.fontSize,
    time: FORMS.includes(r.time as TimeForm) ? (r.time as TimeForm) : d.time,
    decimals: Number.isInteger(r.decimals) && (r.decimals as number) >= 0 && (r.decimals as number) <= 6 ? (r.decimals as number) : d.decimals,
    date: typeof r.date === 'boolean' ? r.date : d.date,
    clearSeparator: typeof r.clearSeparator === 'boolean' ? r.clearSeparator : d.clearSeparator,
    scrollback: (SCROLLBACK as readonly number[]).includes(r.scrollback as number) ? (r.scrollback as number) : d.scrollback,
    wrap: WRAPS.includes(r.wrap as WrapMode) ? (r.wrap as WrapMode) : d.wrap,
  };
}

export const serializeView = (v: ViewSettings): string => JSON.stringify(v);

/** The next font size up (dir 1) or down (−1); the same at either end. */
export function stepFont(size: number, dir: 1 | -1): number {
  const i = FONT_SIZES.findIndex((s) => s >= size);
  const at = i < 0 ? FONT_SIZES.length - 1 : i;
  const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, FONT_SIZES[at] === size ? at + dir : dir > 0 ? at : at - 1))];
  return next;
}

/** All settings the hub holds (S5b and S5c add their parts here). */
export interface Settings {
  view: ViewSettings;
  /** S5b: the send bar (`serial.send`), colour rules (`serial.colours`), macros (`serial.macros`), view filters (not kept). */
  send: SendSettings;
  rules: RulesSettings;
  macros: MacroSettings;
  filters: FilterSettings;
  /** S5a2: the port profiles (`serial.ports`, D57): settings, name, pacing and reopen per kind of device. */
  ports: PortsSettings;
  /** S5c2: the loggers (`serial.loggers`, D150–D158): one entry per logger with its port, spec, on/off and colour. */
  loggers: LoggersSettings;
  /** S5c3: the values strip (`serial.tiles`, D165–D170; the page hands in page/tilesCodec.ts) and keep awake (`serial.awake`, D11, D171). */
  tiles: TilesSettings;
  awake: AwakeSettings;
  /** V2a (D500, D560): the tool's captures (`serial.captures`); with the loggers and tiles read by the page's model
   * part once it has loaded (`adopt`), so the first load carries none of their checks. */
  captures: CapturesSettings;
}

/** S5c3's values strip: the tiles in order (tiles.ts `checkTiles`) and whether the strip is folded to one line of chips. */
export interface TilesSettings {
  list: StripTileSpec[];
  collapsed: boolean;
  /** W4 (R41, D680): the tiles shown as meters over the stage; absent is off (kept forms from before read as off). */
  meter?: true;
}

/** S5c3: keep the screen awake while a logger runs (D11, D171; on unless turned off). */
export interface AwakeSettings {
  on: boolean;
}

export const AWAKE_KEY = 'serial.awake';

/** S5a2's part: the checked profile list, newest first (profiles.ts). */
export interface PortsSettings {
  list: PortProfile[];
}

/** The parts' defaults before the page reads its storage (the server render, a fresh hub). */
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  view: DEFAULT_VIEW, send: DEFAULT_SEND, rules: { list: [] }, macros: { sets: {} }, filters: { by: {} },
  ports: { list: [] }, loggers: { list: [] }, tiles: { list: [], collapsed: false }, awake: { on: true }, captures: { list: [] },
});

/** A kept part: its storage key, its checked reader and its written form. */
export interface PartCodec<K extends SettingsPart> {
  key: string;
  read: (raw: string | null) => Settings[K];
  write: (v: Settings[K]) => string;
}

export type PartCodecs = { [K in SettingsPart]?: PartCodec<K> };

/** The parts the hub keeps itself (filters are not kept; the page hands in the colour rules' codec, S5b's
 * page/rulesCodec.ts, so this file never pulls colorRules.ts and the theme swatches outside lib/serial). */
const KEPT: PartCodecs = {
  view: { key: VIEW_KEY, read: parseView, write: serializeView },
  send: { key: SEND_KEY, read: parseSend, write: (v) => JSON.stringify(v) },
  macros: { key: MACROS_KEY, read: readMacroSettings, write: writeMacroSettings },
  ports: { key: PROFILES_KEY, read: (raw) => ({ list: readProfiles(raw) }), write: (v) => writeProfiles(v.list) },
  awake: { key: AWAKE_KEY, read: (raw) => ({ on: raw !== 'off' }), write: (v) => (v.on ? 'on' : 'off') },
};

export type SettingsPart = keyof Settings;

/** A change as the undo history sees it: the part, its value before and after, and its words. */
export interface SettingsCommit<K extends SettingsPart = SettingsPart> {
  part: K;
  before: Settings[K];
  after: Settings[K];
  /** What changed, in the page's language ("Font size 14 px"). */
  label: string;
}

export interface Storage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/**
 * The hub: `get()` is a snapshot (a new object after every change, so React's useSyncExternalStore sees it);
 * `set(part, patch, label)` changes and keeps it, tells the listeners, then `onCommit` (S5c's undo); `restore(part,
 * value)` changes it without `onCommit` (undo and redo themselves).
 */
export class SettingsHub {
  private state: Settings;
  private readonly listeners = new Set<() => void>();
  onCommit: ((c: SettingsCommit) => void) | null = null;

  private readonly kept: PartCodecs;

  constructor(private readonly store: Storage | null, codecs: PartCodecs = {}) {
    const k = (this.kept = { ...KEPT, ...codecs });
    const read = this.read;
    this.state = {
      view: parseView(read(VIEW_KEY)), send: parseSend(read(SEND_KEY)), rules: k.rules ? k.rules.read(read(k.rules.key)) : { list: [] },
      macros: readMacroSettings(read(MACROS_KEY)), filters: { by: {} },
      ports: { list: readProfiles(read(PROFILES_KEY)) }, loggers: DEFAULT_SETTINGS.loggers,
      tiles: DEFAULT_SETTINGS.tiles, awake: { on: read(AWAKE_KEY) !== 'off' }, captures: DEFAULT_SETTINGS.captures,
    };
  }

  /** A kept value's text (null when none or unreadable). */
  readonly read = (k: string): string | null => {
    try {
      return this.store?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };

  /**
   * V2a (D560): the parts the page's model part reads once it has loaded (captures, loggers, tiles: read together and
   * migrated, D506): their codecs from now on, their values written back in the new form. Not an undo entry. Until
   * then those parts are kept nowhere, so nothing writes over the kept setup before it is read.
   */
  adopt(codecs: PartCodecs, values: Partial<Settings>): void {
    Object.assign(this.kept, codecs);
    for (const [part, value] of Object.entries(values)) this.apply(part as SettingsPart, value as never);
  }

  get = (): Settings => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  set<K extends SettingsPart>(part: K, patch: Partial<Settings[K]>, label: string): boolean {
    const before = this.state[part];
    const after = { ...before, ...patch } as Settings[K];
    if (JSON.stringify(after) === JSON.stringify(before)) return false;
    this.apply(part, after);
    this.onCommit?.({ part, before, after, label } as SettingsCommit);
    return true;
  }

  restore<K extends SettingsPart>(part: K, value: Settings[K]): void {
    this.apply(part, value);
  }

  private apply<K extends SettingsPart>(part: K, value: Settings[K]): void {
    this.state = { ...this.state, [part]: value };
    const kept = this.kept[part] as PartCodec<K> | undefined;
    if (kept) {
      try {
        this.store?.setItem(kept.key, kept.write(value));
      } catch {
        // private mode or full: the setting is only not kept
      }
    }
    for (const fn of [...this.listeners]) fn();
  }
}
