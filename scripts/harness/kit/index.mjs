// The shared harness kit (T3 of docs/testing/review-2026-12.md): one way to start and stop the browser and the
// server, to wait, to press and to count, for every harness under scripts/harness/. README.md beside this file says
// what each export does; selfcheck.mjs checks the kit itself.

export { commandLineOf, cdpClient, desktop, edgePath, launch, launchPersistent, phone, playwright, playwrightDisabledFeatures, playwrightEnabledFeatures, signedOut, signedOutProblems, SIGN_IN_FEATURE, spawnEdge } from './browser.mjs';
export { alive, killTree, ROOT, stopAll } from './cleanup.mjs';
export { harness } from './count.mjs';
export { screenFit, sideways } from './measure.mjs';
export { click, key, tap, type } from './press.mjs';
export { changes, readResults, resultsFile } from './results.mjs';
export { buildNext, freePort, OUT, portInUse, serveStatic, startNext, startProcess } from './server.mjs';
export { never, pauses, settle, shownText, waitFor, waitForDownload, waitForText, watchPage, withLimit } from './wait.mjs';
