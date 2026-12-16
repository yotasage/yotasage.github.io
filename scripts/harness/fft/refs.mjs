// npm run refs: regenerates the committed reference numbers in ref/ — writes the fixtures (generate.mjs), runs
// ref-windows.py, ref-fft.py and ref-metrics.py with numpy and scipy (`python -E -P`: the user site kept, no
// environment variables, the script's folder off the path), then ref-matlab.m through `matlab -batch` when MATLAB is
// found (a few minutes; skipped with a note otherwise). `--no-matlab` skips it; PYTHON and MATLAB override the paths.
// npm run check reads only ref/*.json, so neither Python nor MATLAB is needed to run it.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { HERE } from './lib.mjs';

const args = process.argv.slice(2);
const run = (cmd, a, opts = {}) => {
  console.log(`> ${cmd} ${a.join(' ')}`);
  const r = spawnSync(cmd, a, { cwd: HERE, stdio: 'inherit', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status ?? r.error?.message})`);
};

run(process.execPath, ['fixtures/generate.mjs']);
const python = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
for (const s of ['ref-windows.py', 'ref-fft.py', 'ref-metrics.py']) run(python, ['-E', '-P', s]);

const matlabCandidates = [process.env.MATLAB, 'C:/Program Files/MATLAB/R2023a/bin/matlab.exe', 'C:/Program Files/MATLAB/R2024a/bin/matlab.exe', '/usr/local/bin/matlab'].filter(Boolean);
const matlab = matlabCandidates.find((p) => existsSync(p));
if (args.includes('--no-matlab')) console.log('MATLAB skipped (--no-matlab): ref/matlab.json kept as it is');
else if (!matlab) console.log('MATLAB not found (set MATLAB=<path to matlab>): ref/matlab.json kept as it is, A-MATLAB uses it or is skipped');
else {
  const here = HERE.replace(/\\/g, '/');
  run(matlab, ['-batch', `FFT_HARNESS='${here}'; eval(fileread(fullfile(FFT_HARNESS,'ref-matlab.m')))`], { timeout: 20 * 60 * 1000 });
}
console.log('references written to ref/');
