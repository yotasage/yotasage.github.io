// The serial monitor's `npm run ui` (S5a1): next build, next start on 3050 (or a base URL given as the first
// argument), Edge headless with the fake Web Serial in every page and its worker, the areas in turn (UI_ONLY=a,b picks
// some), then the session's checks: every request to the site itself, no page error, no console error, and the
// Serial*.module.css and Logging*.module.css files free of raw colours outside SerialTokens.module.css. One table; exit 1 on a FAIL.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { devicesBundle, launchEdge, printSummary, record, ROOT } from './lib.mjs';
import { session, startSite } from './ui-lib.mjs';
import { runConnect } from './ui-connect.mjs';
import { runFind } from './ui-find.mjs';
import { runLoggers } from './ui-loggers.mjs';
import { runLogs } from './ui-logs.mjs';
import { runFolder } from './ui-folder.mjs';
import { runRecover, runRecoverLate } from './ui-recover.mjs';
import { runRules } from './ui-rules.mjs';
import { runSelect } from './ui-select.mjs';
import { runSend } from './ui-send.mjs';
import { runSession } from './ui-session.mjs';
import { runStart } from './ui-start.mjs';
import { runTerminal } from './ui-terminal.mjs';
import { runValues } from './ui-values.mjs';
import { runWrap } from './ui-wrap.mjs';
import { runPhone } from './ui-phone.mjs';
import { runOffline } from './ui-offline.mjs';
import { runLink } from './ui-link.mjs';
import { runFiles } from './ui-files.mjs';
import { runKeys } from './ui-keys.mjs';
import { runParts } from './ui-logging-parts.mjs';
import { runPerf } from './ui-perf.mjs';
import { shellConnect, shellPhone, shellSend, shellStart } from './ui-shellfix.mjs';
import { checkBjs } from './check-bjs.mjs';
import { w3Logs, w3Phone } from './ui-w3.mjs';
import { w5Loggers, w5Phone, w5Values } from './ui-w5.mjs';
import { u1aConnect, u1aKeys, u1aLoggers, u1aPhone, u1aStart } from './ui-u1a.mjs';
import { u1bKeys, u1bLoggers, u1bPhone } from './ui-u1b.mjs';
import { u2bLoggers } from './ui-u2b.mjs';
import { u3aLogs, u3aPhone } from './ui-u3a.mjs';
import { u3bLogs, u3bPhone } from './ui-u3b.mjs';
import { u4aConnect, u4aKeys, u4aLoggers, u4aPhone } from './ui-u4a.mjs';
import { u4bGuide, u4bLoggers, u4bValues } from './ui-u4b.mjs';
import { v0Loggers, v0Phone } from './ui-v0.mjs';
import { v4Loggers, v4Session } from './ui-v4.mjs';
import { v2aSession, v2aValues } from './ui-v2a.mjs';
import { v2bPhone, v2bValues } from './ui-v2b.mjs';
import { v3aPerf, v3aPhone, v3aValues } from './ui-v3a.mjs';
import { v3bPhone, v3bValues } from './ui-v3b.mjs';
import { v6aGuide, v6aPhone } from './ui-v6a.mjs';
import { w1Phone, w1Select, w1Values } from './ui-w1.mjs';
import { w2Connect, w2Loggers } from './ui-w2.mjs';
import { w6Phone, w6Start } from './ui-w6.mjs';
import { w4Keys, w4Phone, w4Values } from './ui-w4.mjs';
import { l6TwoTools } from './ui-l6.mjs';
import { bl856Find, bl856Perf, bl857Filter, bl857Million, bl858Rules } from './ui-bl856.mjs';
import { bl854Logger, bl854Perf, bl854Steps, bl854Values } from './ui-bl854.mjs';

/** S6c2: an area's own run, then the review fixes' rows that belong to it (ui-shellfix.mjs; U1a's in ui-u1a.mjs, U1b's in ui-u1b.mjs). */
const also = (run, ...more) => async (...a) => {
  // U1b: each part runs even when one before it threw; the first throw is the area's FAIL row
  let first = null;
  for (const r of [run, ...more]) {
    try {
      await r(...a);
    } catch (e) {
      first ??= e;
    }
  }
  if (first) throw first;
};
const AREAS = { start: also(runStart, shellStart, u1aStart), connect: also(runConnect, shellConnect, u1aConnect, u4aConnect), terminal: runTerminal, send: also(runSend, shellSend), find: runFind, rules: runRules, select: also(runSelect, w1Select), loggers: also(runLoggers, u1aLoggers, u1bLoggers, u2bLoggers, u4aLoggers, u4bLoggers, v0Loggers, v4Loggers), values: also(runValues, u4bValues, v2aValues, v2bValues, v3aValues, v3bValues, w1Values), logs: also(runLogs, u3aLogs, u3bLogs), folder: runFolder, recover: also(runRecover, runRecoverLate), session: also(runSession, v2aSession, v4Session), phone: also(runPhone, shellPhone, u1aPhone, u1bPhone, u3aPhone, u3bPhone, u4aPhone, v0Phone, v2bPhone, v3aPhone, v3bPhone, v6aPhone, w1Phone), offline: runOffline, link: runLink, files: runFiles, keys: also(runKeys, u1aKeys, u1bKeys, u4aKeys), wrap: runWrap, guide: also(u4bGuide, v6aGuide), parts: runParts, bjs: runBjs, perf: also(runPerf, v3aPerf) };
/** S6b (D336): area perf (ui-perf.mjs, about 5 minutes) is `npm run perf`'s; `npm run ui` runs it only when named. */
const BY_NAME_ONLY = new Set(['perf']);
/** Area bjs (S5d1): B-JS of the build just made (or the newest build), by check-bjs.mjs. */
async function runBjs() {
  checkBjs(ROOT, (ok, row, detail) => record('bjs', row, ok, detail));
}
const only = process.env.UI_ONLY ? process.env.UI_ONLY.split(',') : Object.keys(AREAS).filter((a) => !BY_NAME_ONLY.has(a));
/** W3 (R43): several logs selected and deleted at once, rows in areas logs and phone (ui-w3.mjs). */
AREAS.logs = also(AREAS.logs, w3Logs);
AREAS.phone = also(AREAS.phone, w3Phone);
/** W2 (R37): simulated ports named like real ones (SCOM1) and {port} in a logger's template (ui-w2.mjs). */
AREAS.connect = also(AREAS.connect, w2Connect);
AREAS.loggers = also(AREAS.loggers, w2Loggers);
/** W6 (R42): no Start; the terminal's × shows the start page while the ports run on, and the ways back (ui-w6.mjs). */
AREAS.start = also(AREAS.start, w6Start);
AREAS.phone = also(AREAS.phone, w6Phone);
/** W5 (R38–R40): a logger's own names in the file, a tile's own name from the tile, captures tied to no port (ui-w5.mjs). */
AREAS.loggers = also(AREAS.loggers, w5Loggers);
AREAS.values = also(AREAS.values, w5Values);
AREAS.phone = also(AREAS.phone, w5Phone);
/** W4 (R41): the values strip's meter view (ui-w4.mjs). */
AREAS.values = also(AREAS.values, w4Values);
AREAS.phone = also(AREAS.phone, w4Phone);
AREAS.keys = also(AREAS.keys, w4Keys);
/** BL854: a capture that runs away on a line that comes later, and the marks at full speed (ui-bl854.mjs). */
AREAS.values = also(AREAS.values, bl854Values, bl854Steps, bl854Logger);
AREAS.perf = also(AREAS.perf, bl854Perf);
/** BL856–BL858: a find, a filter and a colour rule whose pattern runs away on a line (ui-bl856.mjs). */
AREAS.find = also(AREAS.find, bl856Find, bl857Filter, bl857Million);
AREAS.rules = also(AREAS.rules, bl858Rules);
AREAS.perf = also(AREAS.perf, bl856Perf);
/** L6 (D36): the storage manager with two tools' logs in the browser (ui-l6.mjs). */
AREAS.files = also(AREAS.files, l6TwoTools);

/** Raw colours (hex, rgb(), hsl(), named-free) outside the token file. */
function tokenProblems() {
  const dir = join(ROOT, 'styles');
  const out = [];
  for (const f of readdirSync(dir).filter((x) => /^(Serial|Logging).*\.module\.css$/.test(x) && x !== 'SerialTokens.module.css')) {
    const text = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|--ds-/g)) out.push(`${f}: ${m[0]}`);
  }
  return out;
}

const t0 = performance.now();
const { base, stop } = await startSite(process.argv[2]);
const bundle = devicesBundle();
const browser = await launchEdge();
console.log(`=== ${browser.version()} against ${base}`);
try {
  for (const name of only) {
    const run = AREAS[name];
    if (!run) {
      record('ui', `unknown area ${name}`, false);
      continue;
    }
    console.log(`=== area ${name}`);
    try {
      await run(browser, base, bundle);
    } catch (e) {
      record(name, 'area ran to the end', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
    }
  }
} finally {
  await browser.close().catch(() => {});
  stop();
}

const origin = new URL(base).origin;
const foreign = session.requests.filter((r) => !r.url.startsWith(origin) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
record('session', 'every request to the site itself', foreign.length === 0, foreign.length ? foreign.slice(0, 3).map((r) => r.url).join(' ') : `${session.requests.length} requests`);
record('session', 'no page error', session.pageErrors.length === 0, session.pageErrors.slice(0, 2).map((e) => `${e.area}: ${e.text}`).join(' | '));
record('session', 'no console error', session.consoleErrors.length === 0, session.consoleErrors.slice(0, 2).map((e) => `${e.area}: ${e.text}`).join(' | '));
const tok = tokenProblems();
record('session', 'Serial styles use tokens only', tok.length === 0, tok.slice(0, 4).join('; '));
process.exit(printSummary(t0) > 0 ? 1 : 0);
