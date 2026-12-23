// How every script of this harness starts Edge (or Chrome): signed out. A new Edge profile, as Playwright makes for
// each start, otherwise signs in to the Windows user's Microsoft account and syncs (docs/agent-workflow.md, BL506).
// The two switches are passed as they are; a second `--disable-features` replaces Playwright's own list of disabled
// features, and the shared kit (scripts/harness/kit, `launch`) passes one merged entry instead: this harness moves
// onto it when it is next changed (docs/testing/guide.md).
export const SIGNED_OUT = ['--disable-sync', '--disable-features=msImplicitSignin'];
