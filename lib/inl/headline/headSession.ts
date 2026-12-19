/**
 * K12 (BL583): the session file's `headline` field (H1, D43), moved from config.ts so it loads with the session module
 * (lib/inl/export/session.ts, loaded on first use) and not on the page's first load.
 */
import { plainHead, put, sanitize, type HeadDoc } from './config';

/** The session's `headline`: the whole doc, or nothing for plain DAC static (so older files stay byte for byte). */
export const headlineJson = (d: HeadDoc | null | undefined): HeadDoc | undefined => (d && !plainHead(d) ? d : undefined);

/** A session's `headline` read back (absent: no doc); bad parts dropped and named. */
export function readHeadline(v: unknown): { doc?: HeadDoc; dropped: string[] } {
  if (v === undefined) return { dropped: [] };
  const { doc, dropped } = sanitize(v, 'headline');
  return doc ? { doc, dropped } : { dropped };
}

/** The reference dropped (and named) when no source of that id opened. */
export function withSources(d: HeadDoc, ids: readonly string[]): { doc: HeadDoc; dropped: string[] } {
  return d.reference === undefined || ids.includes(d.reference) ? { doc: d, dropped: [] } : { doc: put(d, 'reference', undefined), dropped: ['headline.reference'] };
}
