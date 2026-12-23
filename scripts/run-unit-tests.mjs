// Zero-dependency unit test runner for lib/**/*.test.ts on Node 22+.
// Compiles test files (and dynamic-import targets) with the repo's TypeScript compiler (tsc)
// into a temporary directory and executes them with Node's built-in test runner (`node --test`).
//
// Two kinds of test file (docs/testing/guide.md, "Stop doing" 1; T2 of review-2026-12.md):
// - `*.test.ts`: what the code computes. `npm test` runs these, and CI before each deploy. No limit on real time.
// - `*.timing.test.ts`: limits on how long real work takes. Only `npm run test:timing` (`--timing`) runs these, one
//   file at a time, on a quiet PC and never in CI: such a limit fails when the machine is busy, and a failed unit
//   test stops the deploy. It prints its own count and fails when no timing test ran.
// Files named on the command line are run as they are, whichever kind.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const argv = process.argv.slice(2);
const timing = argv.includes('--timing');
const args = argv.filter((a) => a !== '--timing');
const TIMING_SUFFIX = '.timing.test.ts';

function collectTests(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'generated' || entry.name === 'node_modules') continue;
      collectTests(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts') && entry.name.endsWith(TIMING_SUFFIX) === timing) {
      out.push(full);
    }
  }
  return out;
}

const testFiles =
  args.length > 0
    ? args.map((p) => join(root, p))
    : collectTests(join(root, 'lib')).sort();

if (testFiles.length === 0) {
  console.error(`No ${timing ? '*.timing.test.ts' : '*.test.ts'} files found under lib/.`);
  process.exit(1);
}

// TypeScript's own entry script, run with this Node and no shell: `.bin/tsc.cmd` through a shell split a repo path
// with a space in it ("C:\...\Opus 5.5\repo") and the run failed before compiling (2026-12-16).
const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

if (!existsSync(tscBin)) {
  console.error('TypeScript compiler not found at node_modules/.bin/tsc. Run npm install first.');
  process.exit(1);
}

// Dynamic-import targets referenced via extensionless `import('./...')` under @ts-expect-error.
const dynamicTargets = [
  join(root, 'lib', 'pcb', 'markers.ts'),
  join(root, 'lib', 'pcb', 'design', 'open.ts'),
].filter((p) => existsSync(p));

const outDir = mkdtempSync(join(tmpdir(), 'yotasage-unit-tests-'));
// Removed when the process ends, whichever way: every path below leaves through process.exit(), which skips a
// `finally` (2 194 of these folders were left in the temp folder by 2026-12-23).
process.on('exit', () => {
  try {
    rmSync(outDir, { recursive: true, force: true });
  } catch {
    // Ignore temp cleanup failures.
  }
});
const tsconfigPath = join(outDir, 'tsconfig.tests.json');
const resolveHookPath = join(outDir, 'resolve-hook.mjs');

try {
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'],
      target: 'ES2022',
      module: 'node16',
      moduleResolution: 'node16',
      esModuleInterop: true,
      resolveJsonModule: true,
      isolatedModules: true,
      jsx: 'react-jsx',
      skipLibCheck: true,
      strict: false,
      noEmit: false,
      outDir,
      rootDir: root,
      typeRoots: [join(root, 'node_modules', '@types')],
      types: ['node'],
    },
    files: [...testFiles, ...dynamicTargets],
  };
  writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2), 'utf8');

  const compile = spawnSync(process.execPath, [tscBin, '-p', tsconfigPath], {
    cwd: root,
    stdio: 'inherit',
  });

  if (compile.status !== 0) {
    process.exit(compile.status ?? 1);
  }

  // Ensure Node treats emitted .js files inside outDir as CommonJS regardless of parent package.json.
  writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n', 'utf8');

  // Allow native ESM dynamic `import('./foo')` inside CommonJS output to resolve `./foo.js`.
  const hookCode = `
import { register } from 'node:module';
const src = \`
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (specifier.startsWith('.') && context.parentURL) {
      const base = new URL(specifier, context.parentURL);
      for (const suffix of ['.js', '/index.js']) {
        const cand = new URL(base.href + suffix);
        if (fs.existsSync(fileURLToPath(cand))) {
          return { url: cand.href, shortCircuit: true };
        }
      }
    }
    // A bare package loaded with a dynamic import (fflate in the npz reader): resolve it from the repo.
    if (!specifier.startsWith('.') && !specifier.includes(':')) {
      return await nextResolve(specifier, { ...context, parentURL: ${JSON.stringify(pathToFileURL(join(root, 'package.json')).href)} });
    }
    throw err;
  }
}
\`;
register('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
`;
  writeFileSync(resolveHookPath, hookCode, 'utf8');

  // Every test file by one glob when none is named: the list of all of them (348 paths in the temp folder, about
  // 33 400 characters) passes Windows' 32 767-character command line, and the spawn then fails with no output.
  const compiledTests =
    args.length > 0
      ? testFiles.map((absFile) => join(outDir, relative(root, absFile).replace(/\.tsx?$/, '.js')))
      : [`${outDir.replace(/\\/g, '/')}/lib/**/*${timing ? '.timing' : ''}.test.js`];
  // The other kind of test file is not compiled (nothing imports a test file), so the unit run's glob finds no
  // timing test. A glob that matches nothing passes with "tests 0": every test must have compiled where the glob
  // looks, and the temp folder must hold no glob characters.
  const missing = testFiles.filter((absFile) => !existsSync(join(outDir, relative(root, absFile).replace(/\.tsx?$/, '.js'))));
  if (missing.length > 0 || (args.length === 0 && /[*?[\]{}!]/.test(outDir))) {
    console.error(missing.length > 0 ? `Not compiled: ${missing.map((f) => relative(root, f)).join(', ')}` : `The temp folder ${outDir} holds glob characters.`);
    process.exit(1);
  }

  const nodeModulesPath = join(root, 'node_modules');
  const existingNodePath = process.env.NODE_PATH
    ? `${process.env.NODE_PATH}${process.platform === 'win32' ? ';' : ':'}`
    : '';
  // A full run passes one glob for the compiled tests: their paths, one argument each, passed Windows' 32 767-character
  // command line at about 360 test files, and the spawn then failed without a word (2026-12-16). Named files are
  // passed as they are.
  const testArgs = args.length > 0 ? compiledTests : [`${outDir.replace(/\\/g, '/')}/**/*${timing ? '.timing' : ''}.test.js`];
  // The timing run: one file at a time (files run side by side would time each other), and Node's own counts kept
  // in a TAP file beside the usual report, for the summary below.
  const tapPath = join(outDir, 'timing.tap');
  const timingArgs = timing
    ? ['--test-concurrency=1', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=tap', `--test-reporter-destination=${tapPath}`]
    : [];
  if (timing) console.log(`Timing tests (${testFiles.length} file${testFiles.length === 1 ? '' : 's'}, one at a time): the limits are a quiet workstation's. Close what loads the PC first.`);
  const run = spawnSync(
    process.execPath,
    ['--no-warnings', '--import', pathToFileURL(resolveHookPath).href, '--test', ...timingArgs, ...testArgs],
    {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        // Charts label clock axes in local time (lib/plotter/ticks.ts timeTicks), so goldens hashed on the workstation
        // (Europe/Oslo) differ on a UTC runner: every run uses the workstation's zone.
        TZ: 'Europe/Oslo',
        NODE_PATH: `${existingNodePath}${nodeModulesPath}`,
      },
    },
  );

  if (run.error) console.error(`Could not start node --test: ${run.error.message}`);
  if (timing) {
    const tap = existsSync(tapPath) ? readFileSync(tapPath, 'utf8') : '';
    const count = (name) => Number(new RegExp(`^# ${name} (\\d+)$`, 'm').exec(tap)?.[1] ?? NaN);
    const [tests, pass, fail, cancelled, skipped] = ['tests', 'pass', 'fail', 'cancelled', 'skipped'].map(count);
    if (!(tests >= 0)) {
      console.error('Timing tests: no counts came from node --test.');
      process.exit(1);
    }
    console.log(`Timing tests: ${tests} run in ${testFiles.length} file${testFiles.length === 1 ? '' : 's'}: ${pass} passed, ${fail} failed, ${cancelled} cancelled, ${skipped} skipped.`);
    if (tests === 0 || tests === skipped) {
      console.error('Timing tests: none ran, which is a failure (a count of zero checks nothing).');
      process.exit(1);
    }
    if (skipped > 0) console.log(`Timing tests: ${skipped} skipped; a skip is not a pass.`);
  }
  process.exit(run.status ?? 1);
} finally {
  // The temp folder is removed by the 'exit' handler above.
}
