/**
 * H2b (D43): where the headline strip's config lives on the page. Its tiles (figures, order, units, limits), the
 * reference and `chosen` are `InlEditState.head` (useInlSession.ts), so each change is one undo entry and undo and redo
 * restore it; collapse and the meter view are views (no undo entry, D43) and live here, outside the undo stack, read
 * with `useHeadFlags`. `headOf` joins the two into the whole doc that is kept (`inl.headline.v1`) and written to a
 * session file.
 */
import { useSyncExternalStore } from 'react';
import { DEFAULT_HEAD, type HeadDoc } from '../../lib/inl/headline/config';

export interface HeadFlags {
  collapsed: boolean;
  meter: boolean;
}

const NONE: HeadFlags = { collapsed: false, meter: false };
let flags: HeadFlags = NONE;
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};

export const headFlags = (): HeadFlags => flags;

export function setHeadFlags(f: Partial<HeadFlags>): void {
  const next = { ...flags, ...f };
  if (next.collapsed === flags.collapsed && next.meter === flags.meter) return;
  flags = next;
  for (const fn of [...subs]) fn();
}

export const useHeadFlags = (): HeadFlags => useSyncExternalStore(subscribe, headFlags, () => NONE);

/** The doc without its views: what `InlEditState.head` holds. */
export function headTiles(d: HeadDoc): HeadDoc {
  if (!d.collapsed && !d.meter) return d;
  const out = { ...d };
  delete out.collapsed;
  delete out.meter;
  return out;
}

/** The whole config: the edit's tiles with the view flags. */
export function headOf(head: HeadDoc | undefined, f: HeadFlags = flags): HeadDoc {
  const d = headTiles(head ?? DEFAULT_HEAD);
  return f.collapsed || f.meter ? { ...d, ...(f.collapsed ? { collapsed: true } : {}), ...(f.meter ? { meter: true } : {}) } : d;
}
