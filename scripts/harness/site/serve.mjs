// The static export (`out/` of `npm run build:export`) served as GitHub Pages serves it, for the site checks: the
// kit's static server (scripts/harness/kit/server.mjs) pointed at `out/`.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, ROOT, serveStatic } from '../kit/index.mjs';

export { OUT, ROOT };

/**
 * Serves `out/` on 127.0.0.1; returns `{ base, port, stop }`. Without a port it takes any free one, so two checks
 * never meet; a given port that is already in use is refused.
 */
export function serveOut(port = 0) {
  if (!existsSync(join(OUT, 'index.html'))) throw new Error('out/ is missing: run `npm run build:export` first');
  return serveStatic({ dir: OUT, port });
}

/** Every page of the export: the HTML files Next.js wrote, as routes. Other HTML (a site verification file) is not a page. */
export function exportedRoutes(dir = OUT) {
  const found = [];
  const walk = (folder, at) => {
    for (const e of readdirSync(folder, { withFileTypes: true })) {
      if (e.isDirectory()) { if (at !== '' || e.name !== '_next') walk(join(folder, e.name), `${at}/${e.name}`); continue; }
      if (!e.name.endsWith('.html') || !readFileSync(join(folder, e.name), 'utf8').includes('__NEXT_DATA__')) continue;
      const route = `${at}/${e.name.slice(0, -5)}`;
      found.push(route === '/index' ? '/' : route.replace(/\/index$/, ''));
    }
  };
  walk(dir, '');
  return found.sort();
}
