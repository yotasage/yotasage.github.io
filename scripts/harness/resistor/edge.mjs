// How every script of this harness starts Edge (or Chrome): through the shared kit's `launch`, signed out. A new Edge
// profile, as Playwright makes for each start, otherwise signs in to the Windows user's Microsoft account and syncs
// (docs/agent-workflow.md, BL506). The kit passes one `--disable-features` that holds Playwright's own list and
// `msImplicitSignin` (a second entry in `args` would replace Playwright's), then reads the browser's own command
// line and closes the browser again unless that is what it shows. `npm run check:repo` refuses a script under
// scripts/ that starts Chromium or Edge any other way.

import { launch } from '../kit/index.mjs';

/**
 * Edge, else Chrome, headless and signed out, started with this harness's own playwright-core (`chromium`); null
 * when neither is installed. `options` go to the kit's `launch` (`args`, `disableFeatures`, `headless`, …).
 */
export async function launchEdge(chromium, options = {}) {
  try {
    return (await launch({ chromium, channels: ['msedge', 'chrome'], ...options })).browser;
  } catch (e) {
    if (String(e?.message).startsWith('no browser:')) return null;
    throw e;
  }
}
