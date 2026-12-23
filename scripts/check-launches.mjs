// Rule 11 of scripts/check-repo.mjs (BL506): every script under scripts/ starts Chromium or Edge through the shared
// harness kit (scripts/harness/kit: `launch`, `launchPersistent`, `spawnEdge`).
//
// A new Edge profile signs in to the Windows user's Microsoft account and syncs unless Edge gets `--disable-sync` and
// the feature `msImplicitSignin` disabled, and a `--disable-features` of a script's own beside Playwright's replaces
// Playwright's list. The kit passes one merged entry and reads the browser's own command line to be sure; a script
// that starts the browser itself has neither. What counts as a start, on a line that is not a comment:
//
//  - `chromium.launch(`, `chromium.launchPersistentContext(`, `chromium.launchServer(` (Playwright's Chromium);
//  - `channel: 'msedge'` or `channel: 'chrome'` (a start under another name);
//  - a browser's own switches in a string, `--remote-debugging-port`, `--remote-debugging-pipe`, `--user-data-dir`
//    (a browser started as a process).
//
// Firefox and WebKit are not Chromium and are left alone. It misses a start through a name it cannot see
// (`const b = pw.chromium; b.launch()` without a channel), and a browser started by a tool the script calls.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

const STARTS = [
  [/\bchromium\s*\.\s*(?:launch|launchPersistentContext|launchServer)\s*\(/, 'starts Chromium through Playwright itself'],
  [/\bchannel\s*:\s*['"`](?:msedge|chrome)(?:-[a-z]+)?['"`]/, 'names a browser channel for a start of its own'],
  [/['"`]--(?:remote-debugging-port|remote-debugging-pipe|user-data-dir)\b/, 'starts a browser as a process with its own switches'],
];

// Ratcheted, as KNOWN_LARGE in check-repo.mjs: the lines each file may hold, never more. Lower a count, or take the
// file off, when its lines go. Start, 2026-12-23: the folders BL506's step was told to leave alone (the INL & DNL
// analyser's, Instrument control's and the Log hub's harnesses, each with a session of its own), and two scripts of
// the serial monitor that start msedge.exe themselves.
const ALLOWED = new Map([
  // 2026-12-23, INL & DNL analyser: Playwright without msImplicitSignin; moves with that tool's next step.
  ['scripts/harness/inl/check-py.mjs', 1],
  ['scripts/harness/inl/ui.mjs', 1],
  // 2026-12-23, Instrument control: msedge.exe over raw CDP with one correct --disable-features entry of its own.
  ['scripts/harness/bench/ui/cdp.mjs', 2],
  // 2026-12-23, Log hub: the step-1 measurements and kits start each browser as a process, Edge with --disable-sync
  // and msImplicitSignin disabled in one entry (reach/ui.mjs: through Playwright, the old way).
  ['scripts/harness/log-hub/csp/run.mjs', 2],
  ['scripts/harness/log-hub/measure/m1/browsers.mjs', 2], // one of them Firefox, which the pattern cannot tell apart
  ['scripts/harness/log-hub/measure/m10/lib.mjs', 1],
  ['scripts/harness/log-hub/measure/m11/run.mjs', 1], // Firefox
  ['scripts/harness/log-hub/measure/m17/run.mjs', 2],
  ['scripts/harness/log-hub/measure/m21/run.mjs', 2],
  ['scripts/harness/log-hub/measure/p5/run.mjs', 2],
  ['scripts/harness/log-hub/protocol/wc.mjs', 2],
  ['scripts/harness/log-hub/reach/ui.mjs', 2],
  // 2026-12-23, serial monitor: msedge.exe started directly with one correct entry (--disable-sync and
  // msEdgeWelcomePage, msUndersideButton, msImplicitSignin), in a window, on a profile whose folder name the native
  // folder dialog's helper looks for and which storage.mjs opens twice. The kit's spawnEdge makes and removes its
  // own profile; they move when it can take one.
  ['scripts/harness/serial/background.mjs', 1],
  ['scripts/harness/serial/storage.mjs', 1],
]);

const KIT = 'scripts/harness/kit/';

/** The lines of a script that start Chromium or Edge, as `[line number, why, text]`. */
export function browserStarts(text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    const code = line.trim();
    if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
    const hit = STARTS.find(([re]) => re.test(code));
    if (hit) out.push([i + 1, hit[1], code]);
  });
  return out;
}

/** The rule's problems for the repository at `root`; an empty list when every start goes through the kit. */
export function launchProblems(root) {
  const rel = (abs) => relative(root, abs).split(sep).join(posix.sep);
  const files = [];
  const stack = [join(root, 'scripts')];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) stack.push(full);
      } else if (/\.(?:mjs|cjs|js|ts)$/.test(entry.name)) files.push(full);
    }
  }
  files.sort((a, b) => rel(a).localeCompare(rel(b), 'en'));
  const errors = [];
  let kitStarts = 0;
  for (const file of files) {
    const name = rel(file);
    // This file and its neighbour describe the patterns in their own text.
    if (name === 'scripts/check-launches.mjs') continue;
    const found = browserStarts(readFileSync(file, 'utf8'));
    if (name.startsWith(KIT)) { kitStarts += found.length; continue; }
    const allowed = ALLOWED.get(name) ?? 0;
    if (found.length <= allowed) continue;
    for (const [n, why, code] of found) {
      errors.push(`${name}:${n} ${why} (${found.length} such line${found.length === 1 ? '' : 's'}, ${allowed} allowed): start it through scripts/harness/kit (launch, launchPersistent or spawnEdge), which starts Edge signed out and reads the browser's command line to be sure: ${code.slice(0, 110)}`);
    }
  }
  // A rule that finds nothing anywhere has stopped reading: the kit itself starts the browser in three places.
  if (!existsSync(join(root, KIT, 'browser.mjs')) || kitStarts < 3) errors.push(`${KIT}browser.mjs: the rule found ${kitStarts} browser starts in the kit, where there are at least three: its patterns no longer match how a browser is started`);
  return errors;
}
