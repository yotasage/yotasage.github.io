// The few per-route facts a page's first paint needs: PageHead's citation tags and the footer's date, commit and hash.
// They come from lib/generated/page-head.json, written with page-meta.json by scripts/generate-page-meta.mjs, so the
// full metadata of every route and the citation formats (lib/citation.ts) are loaded only after first paint or on
// first use of Cite (P5b), not by every page's first load.
import type { PageKind } from '../citation';
import rawHead from '../generated/page-head.json';

/** route: [title, kind code (p project, g page, t tool), lastChanged, commitShort, first 8 hex digits of the hash]. */
type HeadRow = [string, string, string, string, string];

interface PageHeadManifest {
  project: {
    title: string;
    author: string;
    origin: string;
    repository: string;
    commitShort: string;
    lastChanged: string;
    hash8: string;
  };
  routes: Record<string, HeadRow>;
}

export interface PageHeadMeta {
  route: string;
  title: string;
  kind: PageKind;
  lastChanged: string;
  commitShort: string;
  /** The first 8 hex digits of the route's content hash, as the footer shows it. */
  hash8: string;
}

const head = rawHead as unknown as PageHeadManifest;
const KINDS: Record<string, PageKind> = { p: 'project', g: 'page', t: 'tool' };

export const SITE_AUTHOR = head.project.author;
export const SITE_REPOSITORY = head.project.repository;

export function normalizePathname(pathname: string): string {
  const withoutHash = pathname.split('#', 1)[0] ?? '';
  const withoutQuery = withoutHash.split('?', 1)[0] ?? '';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  const withLeading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
  if (withLeading.length > 1 && withLeading.endsWith('/')) {
    return withLeading.slice(0, -1);
  }
  return withLeading || '/';
}

/** A title for a route the manifest does not list ("/foo/bar-baz/main" → "Foo bar baz"). */
export function humanizePath(route: string): string {
  const cleaned = route.replace(/^\/+/, '').replace(/\/main$/, '');
  if (!cleaned) return head.project.title;
  const words = cleaned.split(/[/_-]+/).filter(Boolean);
  if (words.length === 0) return head.project.title;
  const joined = words.join(' ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/** The same route, title, kind, date and commit as `getPageMeta` of lib/citation.ts gives. */
export function getPageHeadMeta(pathname: string): PageHeadMeta {
  const route = normalizePathname(pathname);
  const row = head.routes[route];
  if (row) {
    return { route, title: row[0], kind: KINDS[row[1]] ?? 'page', lastChanged: row[2], commitShort: row[3], hash8: row[4] };
  }
  const p = head.project;
  return {
    route,
    title: humanizePath(route),
    kind: route === '/' ? 'project' : 'page',
    lastChanged: p.lastChanged,
    commitShort: p.commitShort,
    hash8: p.hash8,
  };
}
