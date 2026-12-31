// A rule of scripts/check-repo.mjs (steps L1 and L5a of docs/log-hub/engine-steps.md): the shared logging engine,
// lib/logging/, and its page parts, components/Logging/, import nothing from the tools that use them: lib/serial/,
// lib/bench/, lib/debuglog/, components/Serial/ and components/Bench/. Three live tools write visitors' logs through the
// engine and the Log hub will be the fourth; one import the wrong way takes a whole tool's code to the others, and the
// build does not say so. A type import counts too, since it ties the shared code to that tool's shapes.
//
// What counts: a quoted relative path outside comments that leads into one of the tools' folders, so `from '…'`,
// `import '…'`, `import('…')`, `typeof import('…')`, `require('…')` and `new URL('…')` alike, tests included. It misses a
// path put together from parts. The rule tries itself on the lines of SAMPLES each time it runs, so it cannot stop
// reading without saying so.

import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const ENGINE = 'lib/logging';
const PARTS = 'components/Logging';
const TOOLS = ['lib/serial', 'lib/bench', 'lib/debuglog', 'components/Serial', 'components/Bench'];

/** Source of a file in the shared folders, and whether the rule must refuse it. */
const SAMPLES = [
  [`${ENGINE}/a.ts`, `import { LineStore } from '../serial/store';`, true],
  [`${ENGINE}/a.ts`, `import type { BenchStore } from '../bench/log/store';`, true],
  [`${ENGINE}/a.ts`, `import '../debuglog/log';`, true],
  [`${ENGINE}/a.ts`, `import {\n  a,\n  b,\n} from "../serial/logger/testkit";`, true],
  [`${ENGINE}/a.ts`, `export * from '../serial/logger/preset';`, true],
  [`${ENGINE}/a.ts`, `const m = await import('../serial/page/captureBuild');`, true],
  [`${ENGINE}/a.ts`, `type M = typeof import('../bench/clock');`, true],
  [`${ENGINE}/a.ts`, `const u = new URL('../serial/worker/serial.worker.ts', import.meta.url);`, true],
  [`${ENGINE}/worker/a.ts`, `import { x } from '../../serial/store';`, true],
  [`${ENGINE}/a.ts`, `import { x } from './../../lib/serial/store';`, true],
  [`${ENGINE}/worker/a.ts`, `import { x } from '../serial/store';`, false], // the engine's own lib/logging/serial/
  [`${ENGINE}/a.ts`, `import type { Loggers } from '../../components/Serial/useLoggers';`, true],
  [`${PARTS}/a.tsx`, `import type { Loggers } from '../Serial/useLoggers';`, true],
  [`${PARTS}/a.tsx`, `import PortSelect from '../Serial/PortSelect';`, true],
  [`${PARTS}/a.tsx`, `import { items } from "../Bench/items";`, true],
  [`${PARTS}/a.tsx`, `import { shownPort } from '../../lib/serial/simPorts';`, true],
  [`${PARTS}/a.tsx`, `type C = typeof import('../../lib/bench/clock');`, true],
  [`${PARTS}/a.tsx`, `import lg from '../../styles/SerialLoggers.module.css';`, false], // the shared look, named after its first tool
  [`${PARTS}/a.tsx`, `import '../../lib/ui/i18nRegister/serialCapture';\nimport type { LoggersHost } from './host';`, false],
  [`${ENGINE}/a.ts`, `import { Journal } from './journal';\nimport test from 'node:test';`, false],
  [`${ENGINE}/a.ts`, `import { x } from '../serialise/x';`, false],
  [`${ENGINE}/a.ts`, `// as '../serial/store' does\n/* import '../bench/clock'; */`, false],
];

/** The imports in `text`, the source of `rel` without its comments, that lead to a tool's folder. */
function toolImports(rel, text) {
  const out = [];
  for (const m of text.matchAll(/(['"`])(\.{1,2}\/[^'"`\s]+)\1/g)) {
    const target = posix.join(posix.dirname(rel), m[2]);
    if (TOOLS.some((t) => target === t || target.startsWith(`${t}/`))) out.push(m[2]);
  }
  return out;
}

/** The rule's problems, for check-repo.mjs, which hands over its function that takes the comments out. */
export function loggingImportProblems(root, stripComments) {
  const problems = [];
  for (const [rel, text, refused] of SAMPLES) {
    if (toolImports(rel, stripComments(text)).length > 0 !== refused) problems.push(`scripts/check-logging-imports.mjs is broken: it ${refused ? 'lets through' : 'refuses'} ${JSON.stringify(text)} in ${rel}`);
  }
  for (const folder of [ENGINE, PARTS]) {
    const files = readdirSync(join(root, folder), { recursive: true }).map((f) => `${folder}/${String(f).replaceAll('\\', '/')}`).filter((f) => /\.(tsx?|m?js)$/.test(f));
    if (files.length === 0) problems.push(`no source file was found in ${folder}/`);
    for (const rel of files) {
      for (const spec of toolImports(rel, stripComments(readFileSync(join(root, rel), 'utf8')))) {
        problems.push(`${rel} imports '${spec}': the shared logging code takes nothing from the tools that use it (docs/logging/modules.md). Move what it needs into ${folder}/, or let the tool hand it over`);
      }
    }
  }
  return problems;
}
