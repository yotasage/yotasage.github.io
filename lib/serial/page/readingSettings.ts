// The settings hub's parts for S5b (D80, D125–D134): the send bar's choices (`serial.send`), the colour rules
// (`serial.colours`, S5p's kept form, read by rulesCodec.ts, which the page hands the hub), the macros per port
// (`serial.macros`, S5p's kept form) and the view filters per source (kept for the page's life only: a filter that hid lines after a reload would hide them without a word). Each
// part is a plain object so the hub's `set(part, patch, label)` and undo's `restore` work on it as on `view`.

import type { LineEnd } from '../profiles';
import type { ColorRule } from './ruleTypes';
import { checkMacros, readMacroSets, writeMacroSets, type Macro } from './macros';

export const SEND_KEY = 'serial.send';

export type SendEnd = 'auto' | LineEnd;
const SEND_ENDS: readonly SendEnd[] = ['auto', 'none', 'cr', 'lf', 'crlf'];

export interface SendSettings {
  /** The send bar's line end: 'auto' follows the line ends the device sends (S5p's defaultSendEnd). */
  lineEnd: SendEnd;
  /** Escapes (`\r \n \t \xHH …`, D100) read in the send bar. */
  escapes: boolean;
  /** Local echo: sent text shown as a `▸` line. */
  echo: boolean;
  /** Backspace in "Type in terminal": DEL (PuTTY) or BS. */
  backspace: 'del' | 'bs';
}

export const DEFAULT_SEND: Readonly<SendSettings> = Object.freeze({ lineEnd: 'auto', escapes: true, echo: true, backspace: 'del' });

export function parseSend(raw: string | null | undefined): SendSettings {
  const out: SendSettings = { ...DEFAULT_SEND };
  if (!raw) return out;
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!x || typeof x !== 'object') return out;
  const o = x as Record<string, unknown>;
  if (SEND_ENDS.includes(o.lineEnd as SendEnd)) out.lineEnd = o.lineEnd as SendEnd;
  if (typeof o.escapes === 'boolean') out.escapes = o.escapes;
  if (typeof o.echo === 'boolean') out.echo = o.echo;
  if (o.backspace === 'del' || o.backspace === 'bs') out.backspace = o.backspace;
  return out;
}

export interface RulesSettings {
  list: ColorRule[];
}

/** Macros per port key (`device:<id>` or `usb:<vid>-<pid>` until S5a2's profiles give an id). */
export interface MacroSettings {
  sets: Record<string, Macro[]>;
}

export interface FilterSpec {
  /** Unique in its list. */
  id: string;
  text: string;
  regex: boolean;
  caseSensitive: boolean;
  mode: 'show' | 'hide';
  on: boolean;
}

/** View filters per source id (D128). */
export interface FilterSettings {
  by: Record<string, FilterSpec[]>;
}

export function readMacroSettings(raw: string | null | undefined): MacroSettings {
  const sets: Record<string, Macro[]> = {};
  for (const [k, list] of readMacroSets(raw)) sets[k] = list;
  return { sets };
}

export function writeMacroSettings(v: MacroSettings): string {
  const m = new Map<string, Macro[]>();
  for (const [k, list] of Object.entries(v.sets)) m.set(k, checkMacros(list));
  return writeMacroSets(m);
}

export function newFilterId(list: readonly FilterSpec[]): string {
  const used = new Set(list.map((f) => f.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`f${i}`)) return `f${i}`;
}

/** The macro set key of a source: an example's device id, else the port's USB ids (D130). */
export function portKey(s: { kind: string; device?: string; file?: string; usb?: { vendorId?: number; productId?: number } }): string {
  if (s.kind === 'device' && s.device) return `device:${s.device}`;
  // S5d3: a saved log is a port of its own (its loggers, filters and macros never meet a live port's)
  if (s.kind === 'file') return `file:${s.file ?? ''}`;
  const h = (n?: number) => (n === undefined ? 'x' : n.toString(16).padStart(4, '0'));
  return `usb:${h(s.usb?.vendorId)}-${h(s.usb?.productId)}`;
}
