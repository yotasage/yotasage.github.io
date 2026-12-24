// The Python playground's standalone build (docs/python/move.md, M3). With NEXT_PUBLIC_PYTHON_STANDALONE=1 the export is
// built for https://python.yotasage.com, where scripts/python-standalone.mjs keeps only the playground and the few pages
// it needs (M4). Links to the rest of the site then go to https://yotasage.github.io, and canonical, Open Graph, citation
// and share URLs name the playground's own origin. Without the switch every value here is the site's own and every
// href is returned as it was given, so the export is built exactly as before.

/** True only in the playground's standalone build. The pages under pages/python/ read the variable themselves: only there
 *  does the build see a constant and leave the playground out of the main site (docs/python/move.md PM6). */
export const PYTHON_STANDALONE = process.env.NEXT_PUBLIC_PYTHON_STANDALONE === '1';

/** The main site, which keeps every tool but the playground. */
export const MAIN_SITE_ORIGIN = 'https://yotasage.github.io';

/** The playground's own origin (D52, D82 in docs/log-hub/plan.md). */
export const PYTHON_ORIGIN = 'https://python.yotasage.com';

/** The origin this build is published at: canonical and Open Graph URLs, citations and share links. */
export const SITE_ORIGIN = PYTHON_STANDALONE ? PYTHON_ORIGIN : MAIN_SITE_ORIGIN;

/** Whether the standalone origin serves `path` itself (the playground and /licenses; see the prune script). */
export function servedStandalone(path: string): boolean {
  const end = path.search(/[?#]/);
  const p = end < 0 ? path : path.slice(0, end);
  return p === '/python' || p.startsWith('/python/') || p === '/licenses' || p === '/licenses/';
}

/**
 * The href for a root-relative link to a page of the site. In the standalone build a page the playground's origin
 * does not serve becomes an absolute link to the main site; otherwise (and always without the switch) `path` is
 * returned unchanged. Anything that is not root-relative (`https:`, `#x`, `//host`) is returned unchanged too.
 */
export function mainSiteHref(path: string): string {
  if (!PYTHON_STANDALONE || !path.startsWith('/') || path.startsWith('//') || servedStandalone(path)) return path;
  return MAIN_SITE_ORIGIN + path;
}
