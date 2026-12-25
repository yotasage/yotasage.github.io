// How every script of this harness starts Edge: through the shared kit's `launch`, signed out. A new Edge profile, as
// Playwright makes for each start, otherwise signs in to the Windows user's Microsoft account and syncs
// (docs/agent-workflow.md, BL506). The kit reads Playwright's own list of disabled features from this harness's
// playwright-core at run time (no copy here to go stale) and passes one `--disable-features` that holds it and
// `msImplicitSignin`; the WebGPU scripts' `--enable-features=Vulkan` is merged with Playwright's own
// `--enable-features` in the same way, since a second entry of either replaces the first. The kit then reads the
// browser's own command line and closes the browser again unless that is what it shows. Firefox and WebKit are
// started by the scripts themselves. `npm run check:repo` refuses a script under scripts/ that starts Chromium or
// Edge any other way.

import { launch } from '../kit/index.mjs';

/**
 * Edge, headless and signed out, started with this harness's own playwright-core (`chromium`). `options` go to the
 * kit's `launch`: a script's own switches in `args` (the WebGPU ones), `headless`, `timeout`.
 */
export const launchEdge = async (chromium, options = {}) => (await launch({ chromium, channels: ['msedge'], ...options })).browser;
