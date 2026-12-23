// The arguments of every Edge this harness starts: signed out and without sync (docs/agent-workflow.md, BL506). A new
// Edge profile otherwise signs in with the Windows user's Microsoft account and begins to sync.
// Chromium reads only the last `--disable-features`, and a launch's own arguments come after Playwright's: so
// Playwright's list (chromiumSwitches.ts of playwright-core 1.65, `disabledFeatures`) is repeated here with
// `msImplicitSignin` added, and nothing Playwright turns off comes back on. Unknown names are ignored by the browser.
// (`--enable-features` is not touched: the WebGPU scripts pass their own, as before.)
const PLAYWRIGHT_OFF = [
  'AvoidUnnecessaryBeforeUnloadCheckSync', 'DestroyProfileOnBrowserClose', 'HttpsUpgrades', 'HttpsFirstBalancedModeAutoEnable',
  'LensOverlay', 'MediaRouter', 'PaintHolding', 'ThirdPartyStoragePartitioning', 'AvoidCorsURLLoaderRestartOnRedirect',
  'TcpPortRandomizationWin', 'OptimizationHints', 'NetworkTimeServiceQuerying', 'AimEnabled', 'PreconnectToSearch',
  'msForceBrowserSignIn', 'msEdgeUpdateLaunchServicesPreferredVersion',
];
export const EDGE_ARGS = ['--disable-sync', `--disable-features=msImplicitSignin,${PLAYWRIGHT_OFF.join(',')}`];
