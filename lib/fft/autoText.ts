// X2d-1 (docs/fft/notes-X2d-1.md): what the page writes of the automatic choices (./autoChoices.ts). `autoText` fills
// in a choice's words with its numbers formatted (hertz with an SI prefix, β as the window's own name writes it, dB to
// one decimal, counts grouped), `backChoices` lists the choices the visitor owns now, whose Back to Auto would change
// something (the palette's "… back to Auto" rows), and `SETUP_HOME` says where in Setup a chip's "Show in Setup" goes.
// X2d-2: `markState` is what a Setup field's Auto mark shows (components/Fft/setup/AutoMark.tsx); `menuKey` the keys
// of the chips' and the marks' menus (here, in the module both chunks hold, so neither chunk copies the other's
// component; it touches the DOM only through the elements it is given and `document.activeElement`).
// Framework-free and off the first load: the chips (components/Fft/AutoChips.tsx), the Setup marks and the palette's
// chunk load it.
import { autoChoices, autoDoc, type AutoChoice, type AutoId, type AutoWords } from './autoChoices';
import { fmtDb, fmtNumber, fmtSi, fmtSig } from './format';
import type { DatasetMeta, FftDoc } from './state/doc';
import type { AnalysisResult, Setup } from './types';

type T = (key: string, params?: Record<string, string | number>) => string;

const HZ = new Set(['hz', 'from', 'to']);
const DB = new Set(['sidelobe', 'leakage', 'margin']);

/** A choice's parameters as the page writes them: hertz with a prefix, β as the window's name, dB at one decimal, counts grouped. */
export function autoParams(params: AutoWords['params']): Record<string, string> | undefined {
  if (!params) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== 'number') out[k] = v;
    else if (HZ.has(k)) out[k] = fmtSi(v, 'Hz', 6);
    else if (k === 'beta') out[k] = fmtSig(Number(v.toFixed(1)), 6);
    else if (DB.has(k)) out[k] = fmtDb(v, 1, '');
    else out[k] = fmtNumber(v);
  }
  return out;
}

/** A choice's words (its value or its reason) in the page's language with its numbers formatted. */
export const autoText = (w: AutoWords, t: T): string => t(w.key, autoParams(w.params));

/** The setup fields of each choice that has any (the signal has none), as autoChoices lists them. */
export const AUTO_FIELDS: Readonly<Record<Exclude<AutoId, 'signal'>, readonly (keyof Setup)[]>> = {
  window: ['window'],
  estimator: ['estimator', 'welchSegments'],
  fs: ['fs'],
  n: ['n'],
  start: ['start'],
  fullScale: ['fullScale'],
  bits: ['bits'],
  band: ['band'],
  twoTone: ['twoToneMode'],
  channels: ['interleaveChannels'],
  f0: ['f0Hint'],
  czt: ['cztF1', 'cztF2'],
};

/** The choices the visitor holds as their own now: Back to Auto would change their value or their ownership. */
export function backChoices(doc: FftDoc): Pick<AutoChoice, 'id' | 'fields'>[] {
  const out: Pick<AutoChoice, 'id' | 'fields'>[] = [];
  for (const [id, fields] of Object.entries(AUTO_FIELDS) as [Exclude<AutoId, 'signal'>, readonly (keyof Setup)[]][]) {
    if (autoDoc(doc, fields) !== doc) out.push({ id, fields });
  }
  return out;
}

/** Where a chip's choice lives in Setup: its section and its field (a selector). */
export const SETUP_HOME: Partial<Record<AutoId, { section: 'window' | 'estimator' | 'record'; field: string }>> = {
  window: { section: 'window', field: '[data-testid=fft-window]' },
  estimator: { section: 'estimator', field: '[data-testid=fft-est]' },
  fs: { section: 'record', field: '#fft-fs' },
};

/** X2d-2: the Setup fields with an Auto mark beside them (the window, the estimator, fs and N). */
export type MarkId = 'window' | 'estimator' | 'fs' | 'n';

export interface AutoMarkState {
  /** The automatic choice; null while the visitor owns the field. */
  choice: AutoChoice | null;
  /** What Auto picks (the choice itself while automatic; for an owned field, Auto's pick without a result). */
  would: AutoChoice | null;
  /** Back to Auto would change the field's value or its ownership (autoDoc). */
  back: boolean;
}

/**
 * What field `id`'s Auto mark shows for the active dataset `meta` and the shown `result`: the automatic choice, or for
 * an owned field Auto's pick and its Back to Auto; null (no mark) without a dataset or when neither applies.
 */
export function markState(doc: FftDoc, meta: DatasetMeta | null, result: AnalysisResult | null, id: MarkId): AutoMarkState | null {
  if (!meta) return null;
  const fields = AUTO_FIELDS[id];
  const auto = autoDoc(doc, fields);
  const back = auto !== doc;
  const choice = autoChoices(doc, meta, result).find((c) => c.id === id) ?? null;
  if (!choice && !back) return null;
  return { choice, would: choice ?? autoChoices(auto, meta, null).find((c) => c.id === id) ?? null, back };
}

/** A menu's items (its `role=menuitem` elements), in order. */
export const menuItems = (menu: HTMLElement | null): HTMLElement[] => (menu ? [...menu.querySelectorAll<HTMLElement>('[role=menuitem]')] : []);

/**
 * The keys of the automatic choices' menus (the chips' and the marks'): ↑ ↓ Home End move round the items, Tab closes
 * (`close(false)`), Escape closes with the focus back on the opener (`close(true)`). True when the key was taken.
 */
export function menuKey(e: { key: string; preventDefault(): void; stopPropagation(): void }, menu: HTMLElement | null, close: (focusBack: boolean) => void): boolean {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    close(true);
    return true;
  }
  const list = menuItems(menu);
  if (!list.length || !menu?.contains(document.activeElement)) return false;
  const i = list.indexOf(document.activeElement as HTMLElement);
  const n = list.length;
  const to = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
  if (to >= 0) {
    e.preventDefault();
    e.stopPropagation();
    list[to].focus();
    return true;
  }
  if (e.key === 'Tab') close(false);
  return false;
}
