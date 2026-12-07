// Browser check of the FFT tool's "Coherent setup…" panel (BL227), standalone: node ui-fftcoherent.mjs [base URL]
// (default http://localhost:3000, a running `next dev` or `next start`). Writes a 1.1 M-sample square wave (period
// 24 999.98 samples, 20-sample edges, 2 % noise) as a float64 .npy into the OS temp folder, opens it in /fft/main at
// fs = 1.25 GS/s and checks the fitted f0, Lock M, ◀, Prime M only, Lock bin width, Cancel, Done and Escape against
// a copy of lib/fft/dsp/coherent.ts's rules here, then takes one screenshot at 1280 px and one at 390 px.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const FS = 1.25e9;
const PERIOD = 24999.98;
const ROWS = 1_100_000;
const MAX_FFT_N = 1 << 20;
const TRUE_F0 = FS / PERIOD;

// --- the file ------------------------------------------------------------------------------------------------------
function npyFloat64(values) {
  const dict = `{'descr': '<f8', 'fortran_order': False, 'shape': (${values.length},), }`;
  let header = dict;
  const pre = 10;
  while ((pre + header.length + 1) % 64 !== 0) header += ' ';
  header += '\n';
  const out = Buffer.alloc(pre + header.length + values.length * 8);
  out.write('\x93NUMPY', 0, 'latin1');
  out[6] = 1;
  out[7] = 0;
  out.writeUInt16LE(header.length, 8);
  out.write(header, pre, 'latin1');
  Buffer.from(values.buffer).copy(out, pre + header.length);
  return out;
}

function squareWave() {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) + 0.5) / 4294967296;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const v = new Float64Array(ROWS);
  const half = PERIOD / 2;
  const edge = 20;
  for (let i = 0; i < ROWS; i++) {
    const u = i - Math.floor(i / PERIOD) * PERIOD;
    let y;
    if (u < edge) y = -1 + (2 * u) / edge;
    else if (u < half) y = 1;
    else if (u < half + edge) y = 1 - (2 * (u - half)) / edge;
    else y = -1;
    v[i] = y + 0.02 * gauss();
  }
  return v;
}

const file = join(tmpdir(), 'fft-coherent-square.npy');
writeFileSync(file, npyFloat64(squareWave()));

// --- the engine's rules (lib/fft/dsp/coherent.ts) ------------------------------------------------------------------
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
const isPrime = (m) => { if (m < 2) return false; for (let d = 2; d * d <= m; d++) if (m % d === 0) return false; return true; };
function setupFor(m, f0, maxN, tol = 1e-3, maxNudge = 16) {
  const nStar = (m * FS) / f0;
  const n0 = Math.round(nStar);
  const side = nStar >= n0 ? 1 : -1;
  for (let d = 0; d <= 2 * maxNudge; d++) {
    const s = (d + 1) >> 1;
    const n = d === 0 ? n0 : d & 1 ? n0 + side * s : n0 - side * s;
    if (n < 16 || n > maxN || gcd(m, n) !== 1) continue;
    const err = (n * f0 - m * FS) / FS;
    return Math.abs(err) <= tol ? { m, n } : null;
  }
  return null;
}
function firstValid(m, dir, o) {
  const mHi = Math.floor((o.maxN + 17) * (o.f0 / FS));
  if (dir > 0 && m < 1) m = 1;
  if (dir < 0 && m > mHi) m = mHi;
  for (; m >= 1 && m <= mHi; m += dir) {
    if (o.prime && !isPrime(m)) continue;
    const s = setupFor(m, o.f0, o.maxN);
    if (s) return s;
  }
  return null;
}
function nearestN(n, o) {
  const b = Math.floor((n * o.f0) / FS);
  const lo = firstValid(b, -1, o);
  const hi = firstValid(b + 1, 1, o);
  if (!lo || !hi) return lo ?? hi;
  return Math.abs(hi.n - n) < Math.abs(lo.n - n) ? hi : lo;
}

// --- the page ------------------------------------------------------------------------------------------------------
let failed = 0;
const report = (ok, name, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${base}/fft/main`, { timeout: 180_000 });
  await page.waitForSelector('[data-testid=fft-shell]');
  const shell = () => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-shell]').dataset }));
  const settled = (n) =>
    page.waitForFunction(
      (want) => {
        const d = document.querySelector('[data-testid=fft-shell]')?.dataset;
        return d && d.analysing === '0' && (want === null || d.n === String(want));
      },
      n ?? null,
      { timeout: 60_000 },
    );
  const badge = () => page.locator('[data-testid=fft-coherence-badge]').textContent();
  const target = () => page.locator('[data-testid=fft-coh-target]').inputValue();

  await page.locator('input[type=file]').first().setInputFiles(file);
  await page.waitForFunction(() => document.querySelector('[data-testid=fft-shell]')?.dataset.active?.includes('fft-coherent-square'));
  await page.locator('#fft-fs').fill(String(FS));
  await page.waitForTimeout(300);
  await settled(null);
  const before = await shell();

  const open = async () => {
    await page.locator('[data-testid=fft-open-coherent]').click();
    await page.waitForSelector('[data-testid=fft-coherent]');
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-coh-f0]')?.dataset.f0 !== '');
  };
  await open();
  const f0 = Number(await page.locator('[data-testid=fft-coh-f0]').getAttribute('data-f0'));
  const rel = Math.abs(f0 - TRUE_F0) / TRUE_F0;
  report(rel < 1e-6, 'fitted f0', `${f0.toFixed(6)} Hz, true ${TRUE_F0.toFixed(6)} Hz, rel ${rel.toExponential(1)}`);
  const o = { f0, maxN: Math.min(MAX_FFT_N, ROWS), prime: false };

  // Lock M = 41.
  await page.locator('[data-testid=fft-coh-lock-m]').check();
  await page.locator('[data-testid=fft-coh-target]').fill('41');
  await page.locator('[data-testid=fft-coh-target]').press('Enter');
  await settled(1024999);
  let s = await shell();
  let b = await badge();
  report(s.n === '1024999' && s.estimator === 'dft' && /M=41\b/.test(b) && b.startsWith('Coherent'),
    'Lock M = 41', `N ${s.n}, ${s.estimator}, window ${s.window}, badge "${b}"`);

  // ◀: the next lower valid M.
  const lower = firstValid(40, -1, o);
  await page.locator('[data-testid=fft-coh-prev]').click();
  await settled(lower.n);
  s = await shell();
  report(s.n === String(lower.n) && (await target()) === String(lower.m), '◀ to the next lower M', `M ${await target()}, N ${s.n}, want M ${lower.m} N ${lower.n}`);

  // Prime M only: the nearest prime to the locked M, then ◀ skips non-primes; every row is prime.
  await page.locator('[data-testid=fft-coh-prime]').check();
  const op = { ...o, prime: true };
  const nearP = [firstValid(lower.m, -1, op), firstValid(lower.m + 1, 1, op)].filter(Boolean)
    .sort((a, c) => Math.abs(a.m - lower.m) - Math.abs(c.m - lower.m) || a.m - c.m)[0];
  await settled(nearP.n);
  const prevP = firstValid(nearP.m - 1, -1, op);
  await page.locator('[data-testid=fft-coh-prev]').click();
  await settled(prevP.n);
  const rowsM = await page.locator('[data-testid=fft-coh-table] tbody tr').evaluateAll((r) => r.map((e) => Number(e.dataset.m)));
  s = await shell();
  report(s.n === String(prevP.n) && rowsM.length > 0 && rowsM.every(isPrime),
    'Prime M only', `nearest prime M ${nearP.m}, ◀ to M ${await target()} (want ${prevP.m}), rows ${rowsM.join(' ')}`);
  await page.locator('[data-testid=fft-coh-prime]').uncheck();
  await page.waitForTimeout(200);
  await settled(null);

  // Lock bin width = 1220 Hz.
  const wantBin = nearestN(FS / 1220, o);
  await page.locator('[data-testid=fft-coh-lock-bin]').check();
  await page.locator('[data-testid=fft-coh-target]').fill('1220');
  await page.locator('[data-testid=fft-coh-target]').press('Enter');
  await settled(wantBin.n);
  s = await shell();
  report(s.n === String(wantBin.n), 'Lock bin width 1220 Hz', `N ${s.n} (M ${wantBin.m}), field "${await target()}"`);

  // Cancel restores the setup as it was when the panel opened.
  await page.locator('[data-testid=fft-coh-cancel]').click();
  await settled(Number(before.n));
  s = await shell();
  const gone = (await page.locator('[data-testid=fft-coherent]').count()) === 0;
  report(gone && s.n === before.n && s.estimator === before.estimator && s.window === before.window,
    'Cancel restores', `N ${s.n}, ${s.estimator}, ${s.window}; before N ${before.n}, ${before.estimator}, ${before.window}`);

  // Done keeps a row chosen in the table (opened from the badge this time).
  await page.locator('[data-testid=fft-coherence-badge]').click();
  await page.waitForSelector('[data-testid=fft-coherent]');
  await page.waitForFunction(() => document.querySelector('[data-testid=fft-coh-f0]')?.dataset.f0 !== '');
  await page.locator('[data-testid=fft-coh-table] tbody tr[data-m="41"]').click();
  await settled(1024999);
  await page.locator('[data-testid=fft-coh-done]').click();
  await page.waitForTimeout(300);
  s = await shell();
  report((await page.locator('[data-testid=fft-coherent]').count()) === 0 && s.n === '1024999' && s.estimator === 'dft',
    'Done keeps (opened from the badge, row M = 41)', `N ${s.n}, ${s.estimator}`);

  // Escape cancels.
  await open();
  await page.locator('[data-testid=fft-coh-prev]').click();
  await settled(lower.n);
  await page.keyboard.press('Escape');
  await settled(1024999);
  s = await shell();
  const focusBack = await page.evaluate(() => document.activeElement?.dataset?.testid ?? document.activeElement?.tagName);
  report((await page.locator('[data-testid=fft-coherent]').count()) === 0 && s.n === '1024999',
    'Escape cancels', `N ${s.n}, focus back on ${focusBack}`);

  // Screenshots, downscaled to at most 1000 px wide.
  const shot = async (p, name) => {
    const png = await p.screenshot();
    const view = await ctx.newPage();
    const w = Math.min(1000, p.viewportSize().width);
    await view.setViewportSize({ width: w, height: 100 });
    await view.setContent(`<body style="margin:0"><img id="i" style="width:${w}px;display:block" src="data:image/png;base64,${png.toString('base64')}"></body>`);
    await view.waitForFunction(() => document.getElementById('i').complete);
    const out = join(tmpdir(), name);
    await view.locator('#i').screenshot({ path: out });
    await view.close();
    console.log(`shot ${out}`);
  };
  await open();
  await settled(null);
  await shot(page, 'fft-coherent-1280.png');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await open();
  await settled(null);
  await shot(page, 'fft-coherent-390.png');
  await page.keyboard.press('Escape');
} catch (e) {
  failed++;
  console.log(`FAIL error ${String(e.message ?? e).split('\n')[0]}`);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
