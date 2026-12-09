import type { TranslationKey } from './translations';

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageGroupSummary {
  groupId: string;
  labelKey: TranslationKey;
  keys: string[];
  bytes: number;
}

export interface StorageOverview {
  totalKeys: number;
  totalBytes: number;
  groups: StorageGroupSummary[];
}

export interface SiteBackupV1 {
  version: 1;
  app: 'yotasage.github.io';
  exportedAt: string;
  entries: Record<string, string>;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const PREFIX_MAP: ReadonlyArray<{ prefixes: readonly string[]; groupId: string; labelKey: TranslationKey }> = [
  { prefixes: ['site.'], groupId: 'site', labelKey: 'settings.data.group.site' },
  { prefixes: ['calc.', 'smartcalc', 'calculator.'], groupId: 'calculator', labelKey: 'home.tool.calculator.title' },
  { prefixes: ['integral.', 'calculus.integral'], groupId: 'integral', labelKey: 'home.tool.integral.title' },
  { prefixes: ['derivative.', 'calculus.derivative', 'calculus.'], groupId: 'derivative', labelKey: 'home.tool.derivative.title' },
  { prefixes: ['boolean.'], groupId: 'boolean', labelKey: 'home.tool.boolean.title' },
  { prefixes: ['simsetup.'], groupId: 'simsetup', labelKey: 'home.tool.simsetup.title' },
  { prefixes: ['fft.'], groupId: 'fft', labelKey: 'home.tool.fft.title' },
  { prefixes: ['plotter.'], groupId: 'plotter', labelKey: 'home.tool.plotter.title' },
  { prefixes: ['serial.'], groupId: 'serial', labelKey: 'home.tool.serial.title' },
  { prefixes: ['resistor.'], groupId: 'resistor', labelKey: 'home.tool.resistor.title' },
  { prefixes: ['smith.'], groupId: 'smith', labelKey: 'home.tool.smith.title' },
  { prefixes: ['pcb.'], groupId: 'pcb', labelKey: 'home.tool.pcb.title' },
  { prefixes: ['emsim.', 'em.'], groupId: 'emsim', labelKey: 'home.tool.emsim.title' },
  { prefixes: ['pdf.'], groupId: 'pdf', labelKey: 'home.tool.pdf.title' },
  { prefixes: ['viewer3d.', '3d.'], groupId: 'viewer3d', labelKey: 'home.tool.viewer3d.title' },
  { prefixes: ['paint.'], groupId: 'paint', labelKey: 'home.tool.paint.title' },
  { prefixes: ['base64.'], groupId: 'base64', labelKey: 'home.tool.base64.title' },
  { prefixes: ['python.', 'py.'], groupId: 'python', labelKey: 'home.tool.python.title' },
  { prefixes: ['notepad.', 'scratchpad.'], groupId: 'scratchpad', labelKey: 'home.tool.notepad.title' },
  { prefixes: ['regex.'], groupId: 'regex', labelKey: 'home.tool.regex.title' },
  { prefixes: ['hash.'], groupId: 'hash', labelKey: 'home.tool.hash.title' },
  { prefixes: ['base.'], groupId: 'base', labelKey: 'home.tool.base.title' },
  { prefixes: ['chmod.'], groupId: 'chmod', labelKey: 'home.tool.chmod.title' },
  { prefixes: ['color.'], groupId: 'color', labelKey: 'home.tool.color.title' },
  { prefixes: ['qrcode.', 'qrgen.'], groupId: 'qrcode', labelKey: 'home.tool.qrcode.title' },
  { prefixes: ['qrread.', 'qr-reader.'], groupId: 'qrreader', labelKey: 'home.tool.qrreader.title' },
  { prefixes: ['timedate.'], groupId: 'timedate', labelKey: 'home.tool.timedate.title' },
  { prefixes: ['timestamp.', 'ts.'], groupId: 'timestamp', labelKey: 'home.tool.timestamp.title' },
  { prefixes: ['textcase.'], groupId: 'textcase', labelKey: 'home.tool.textcase.title' },
  { prefixes: ['lorem.'], groupId: 'lorem', labelKey: 'home.tool.lorem.title' },
];

export function classifyStorageKey(key: string): { groupId: string; labelKey: TranslationKey } {
  const lower = key.toLowerCase();
  for (const rule of PREFIX_MAP) {
    if (rule.prefixes.some((prefix) => lower.startsWith(prefix))) {
      return { groupId: rule.groupId, labelKey: rule.labelKey };
    }
  }
  return { groupId: 'other', labelKey: 'settings.data.group.other' };
}

export function utf16ByteSize(text: string): number {
  return text.length * 2;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function inspectStorage(storage: StorageLike | null): StorageOverview {
  if (!storage) {
    return { totalKeys: 0, totalBytes: 0, groups: [] };
  }
  const byGroup = new Map<string, StorageGroupSummary>();
  let totalKeys = 0;
  let totalBytes = 0;

  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key === null) continue;
    const val = storage.getItem(key) ?? '';
    const bytes = utf16ByteSize(key) + utf16ByteSize(val);
    totalKeys += 1;
    totalBytes += bytes;

    const { groupId, labelKey } = classifyStorageKey(key);
    let group = byGroup.get(groupId);
    if (!group) {
      group = { groupId, labelKey, keys: [], bytes: 0 };
      byGroup.set(groupId, group);
    }
    group.keys.push(key);
    group.bytes += bytes;
  }

  const groups = [...byGroup.values()].sort((a, b) => {
    if (a.groupId === 'site') return -1;
    if (b.groupId === 'site') return 1;
    if (a.groupId === 'other') return 1;
    if (b.groupId === 'other') return -1;
    return b.bytes - a.bytes || a.groupId.localeCompare(b.groupId);
  });

  for (const g of groups) {
    g.keys.sort();
  }

  return { totalKeys, totalBytes, groups };
}

export function buildBackupPayload(
  storage: StorageLike,
  exportedAt: string = new Date().toISOString(),
): SiteBackupV1 {
  const entries: Record<string, string> = {};
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k !== null && !FORBIDDEN_KEYS.has(k)) keys.push(k);
  }
  keys.sort();
  for (const k of keys) {
    const val = storage.getItem(k);
    if (val !== null) entries[k] = val;
  }
  return {
    version: 1,
    app: 'yotasage.github.io',
    exportedAt,
    entries,
  };
}

export type ParseBackupResult =
  | { ok: true; payload: SiteBackupV1; count: number }
  | { ok: false; error: string };

const MAX_IMPORT_KEYS = 2000;

export function parseBackupPayload(rawJson: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: 'Unsupported backup version (expected version 1).' };
  }
  if (!obj.entries || typeof obj.entries !== 'object' || Array.isArray(obj.entries)) {
    return { ok: false, error: 'Missing entries map in backup file.' };
  }

  const rawEntries = obj.entries as Record<string, unknown>;
  const keys = Object.keys(rawEntries);
  if (keys.length > MAX_IMPORT_KEYS) {
    return { ok: false, error: `Backup exceeds limit of ${MAX_IMPORT_KEYS} keys.` };
  }

  const entries: Record<string, string> = {};
  for (const key of keys) {
    if (!key || FORBIDDEN_KEYS.has(key)) continue;
    const val = rawEntries[key];
    if (typeof val !== 'string') {
      return { ok: false, error: `Entry "${key}" must have a string value.` };
    }
    entries[key] = val;
  }

  return {
    ok: true,
    count: Object.keys(entries).length,
    payload: {
      version: 1,
      app: 'yotasage.github.io',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      entries,
    },
  };
}

export function applyBackupPayload(
  storage: StorageLike,
  payload: SiteBackupV1,
  mode: 'merge' | 'replace' = 'merge',
): { written: number; removed: number } {
  let removed = 0;
  if (mode === 'replace') {
    const existing: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k !== null) existing.push(k);
    }
    for (const k of existing) {
      storage.removeItem(k);
      removed += 1;
    }
  }

  let written = 0;
  for (const [k, v] of Object.entries(payload.entries)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    storage.setItem(k, v);
    written += 1;
  }
  return { written, removed };
}

export function clearStorageKeys(storage: StorageLike, keys: readonly string[]): number {
  let count = 0;
  for (const k of keys) {
    if (storage.getItem(k) !== null) {
      storage.removeItem(k);
      count += 1;
    }
  }
  return count;
}

export function clearAllStorage(storage: StorageLike): number {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k !== null) keys.push(k);
  }
  return clearStorageKeys(storage, keys);
}
