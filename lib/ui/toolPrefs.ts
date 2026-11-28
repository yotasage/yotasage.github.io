import { VALID_TOOL_IDS } from './toolCatalog';

export const PINNED_STORAGE_KEY = 'site.pinnedTools';
export const RECENT_STORAGE_KEY = 'site.recentTools';
export const MAX_RECENT_TOOLS = 6;
export const TOOL_PREFS_EVENT = 'site:tool-prefs-changed';

export function parseToolIdList(
  raw: string | null,
  validIds: ReadonlySet<string> = VALID_TOOL_IDS,
  maxItems?: number,
): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string' || !validIds.has(item) || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (maxItems !== undefined && out.length >= maxItems) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function togglePinnedToolId(current: readonly string[], toolId: string): string[] {
  if (!VALID_TOOL_IDS.has(toolId)) return [...current];
  if (current.includes(toolId)) {
    return current.filter((id) => id !== toolId);
  }
  return [toolId, ...current];
}

export function pushRecentToolId(
  current: readonly string[],
  toolId: string,
  maxItems: number = MAX_RECENT_TOOLS,
): string[] {
  if (!VALID_TOOL_IDS.has(toolId)) return [...current];
  const filtered = current.filter((id) => id !== toolId);
  return [toolId, ...filtered].slice(0, maxItems);
}

function notifyChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(TOOL_PREFS_EVENT));
  }
}

export function readPinnedToolIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseToolIdList(window.localStorage.getItem(PINNED_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function writePinnedToolIds(ids: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(PINNED_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(ids));
    }
    notifyChange();
  } catch {
    // Ignore storage failures.
  }
}

export function readRecentToolIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseToolIdList(
      window.localStorage.getItem(RECENT_STORAGE_KEY),
      VALID_TOOL_IDS,
      MAX_RECENT_TOOLS,
    );
  } catch {
    return [];
  }
}

export function recordRecentToolVisit(toolId: string): string[] {
  const next = pushRecentToolId(readRecentToolIds(), toolId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      notifyChange();
    } catch {
      // Ignore storage failures.
    }
  }
  return next;
}

export function clearRecentToolIds(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_STORAGE_KEY);
    notifyChange();
  } catch {
    // Ignore storage failures.
  }
}
