// The static export (`out/` of `npm run build:export`) served as GitHub Pages serves it, for the site checks: the
// kit's static server (scripts/harness/kit/server.mjs) pointed at `out/`.

import { existsSync } from 'node:fs';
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
