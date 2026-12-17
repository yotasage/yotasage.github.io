// Zero-dependency unit test runner for lib/**/*.test.ts on Node 22+.
// Compiles test files (and dynamic-import targets) with the repo's TypeScript compiler (tsc)
// into a temporary directory and executes them with Node's built-in test runner (`node --test`).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function collectTests(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'generated' || entry.name === 'node_modules') continue;
      collectTests(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

const args = process.argv.slice(2);
const testFiles =
  args.length > 0
    ? args.map((p) => join(root, p))
    : collectTests(join(root, 'lib')).sort();

if (testFiles.length === 0) {
  console.error('No *.test.ts files found under lib/.');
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
      : [`${outDir.replace(/\\/g, '/')}/lib/**/*.test.js`];
  // A glob that matches nothing passes with "tests 0": every test must have compiled where the glob looks, and the
  // temp folder must hold no glob characters.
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
  const testArgs = args.length > 0 ? compiledTests : [`${outDir.replace(/\\/g, '/')}/**/*.test.js`];
  const run = spawnSync(
    process.execPath,
    ['--no-warnings', '--import', pathToFileURL(resolveHookPath).href, '--test', ...testArgs],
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
  process.exit(run.status ?? 1);
} finally {
  try {
    rmSync(outDir, { recursive: true, force: true });
  } catch {
    // Ignore temp cleanup failures.
  }
}
