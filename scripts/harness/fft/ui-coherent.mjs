// The FFT tool's "Coherent setup…" panel (BL227), area `coherent` of `npm run ui` (moved in S1b from the plotter
// harness's standalone ui-fftcoherent.mjs). Writes a 1.1 M-sample square wave (period 24 999.98 samples, 20-sample
// edges, 2 % noise) as a float64 .npy into fixtures/out/, opens it in /fft/main at fs = 1.25 GS/s and checks the fitted
// f0, Lock M, ◀, Prime M only, Lock bin width, Cancel, Done and Escape against a copy of lib/fft/dsp/coherent.ts's
// rules here. Screenshots at 1280 and 390 px only with UI_SHOTS=<folder>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { check, closeArea, npyFloat64, openArea, openSheet, shot as shotTo, waitFor } from './ui-lib.mjs';

const A = 'coherent';
const FS = 1.25e9;
const PERIOD = 24999.98;
const ROWS = 1_100_000;
const MAX_FFT_N = 1 << 20;
const TRUE_F0 = FS / PERIOD;

// --- the file ------------------------------------------------------------------------------------------------------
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
/** Area `coherent`. */
export async function runCoherent(browser, base) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, 'fft-coherent-square.npy');
  writeFileSync(file, npyFloat64(squareWave()));
  const report = (ok, name, detail) => check(A, name, ok, detail);
  const { context: ctx, page } = await openArea(browser, base, A, { viewport: { width: 1280, height: 860 } });
  try {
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
    await page.locator('#fft-fs').press('Enter');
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
    // U4b-2 (D36, P59): M is the "Cycles in record (M)" row's; the f₀ row's coherence line says Coherent without it.
    const cyc = (await page.locator('[data-testid=fft-results-list] [data-metric=M-CYCLES] [data-part=value]').textContent()) ?? '';
    report(s.n === '1024999' && s.estimator === 'dft' && /^41\s*coherent$/.test(cyc.trim()) && b.trim() === 'Coherent',
      'Lock M = 41', `N ${s.n}, ${s.estimator}, window ${s.window}, Cycles row "${cyc}", badge "${b}"`);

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

    // Done keeps a row chosen in the table. U4c-1 (P2, D37): the f₀ row's coherence line points at the coherence home in
    // Record (it opens and flashes it); the panel is opened from there.
    await page.locator('[data-testid=fft-coherence-badge]').click();
    const flashed = await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-coherence][data-flash]')), 3000);
    await page.locator('[data-testid=fft-open-coherent]').click();
    await page.waitForSelector('[data-testid=fft-coherent]');
    await page.waitForFunction(() => document.querySelector('[data-testid=fft-coh-f0]')?.dataset.f0 !== '');
    await page.locator('[data-testid=fft-coh-table] tbody tr[data-m="41"]').click();
    await settled(1024999);
    await page.locator('[data-testid=fft-coh-done]').click();
    await page.waitForTimeout(300);
    s = await shell();
    // U4c-1: the entry is worded with what it changed ("Coherent setup: N … → 1024999").
    const undoTitle = (await page.locator('[data-testid=fft-undo]').getAttribute('title')) ?? '';
    report((await page.locator('[data-testid=fft-coherent]').count()) === 0 && s.n === '1024999' && s.estimator === 'dft' && !!flashed && /^Undo Coherent setup: N [\d\s]+ → 1\s?024\s?999/.test(undoTitle),
      'Done keeps (opened from the coherence home the f₀ line flashes, row M = 41), one undo entry worded with N', `N ${s.n}, ${s.estimator}, home flashed ${!!flashed}, undo "${undoTitle}"`);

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

    // Screenshots (UI_SHOTS only), downscaled to at most 1000 px wide.
    const shot = (p, name) => shotTo(p, name);
    await open();
    await settled(null);
    await shot(page, 'fft-coherent-1280.png');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    // U5a: Record's coherence home is in the Data & Setup sheet on a phone.
    await openSheet(page, 'left');
    await page.locator('[data-testid=fft-open-coherent]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await open();
    await settled(null);
    await shot(page, 'fft-coherent-390.png');
    await page.keyboard.press('Escape');
  } finally {
    await closeArea(A, ctx, page);
  }
}
