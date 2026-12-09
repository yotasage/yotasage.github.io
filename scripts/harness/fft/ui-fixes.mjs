// Area `fixes` of `npm run ui` (U4c-1, findings P2 and P18; milestones.md U4c-1 "Done when": each fix button's setting
// is checked to clear its check). Writes small float64 .npy records into fixtures/out/ that raise C1, C5 and C6 (and
// C10 with the Rectangular window), and uses the Two-Tone IMD3 example with two-tone mode off (C8) and the 12-bit
// example with a CZT zoom past fs/2 (C13). For each: the check shows a fix button worded with its change, a click
// clears the check, changes that one setting, says the change under the Checks' header and is one undo entry with the
// same words; one Undo brings back both the setting and the check. Also: the header counts in words, no check shows
// its id, each check has a fix or what to look at (never both), and Snap in the coherence home is one worded undo
// entry said in the home. Screenshots with UI_SHOTS=<folder>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { check, closeArea, idle, npyFloat64, openArea, pick, shot, waitFor } from './ui-lib.mjs';

const A = 'fixes';
const VIEW = { width: 1440, height: 900 };

/** A record of `n` samples with a little seeded noise (lib/fft/checkFixes.test.ts writes the same). */
function record(n, f, noise = 1e-5) {
  const v = new Float64Array(n);
  let s = 7;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    v[i] = f(i) + noise * (s / 4294967296 - 0.5);
  }
  return v;
}
const sine = (cycles, len, amp = 0.4, dc = 0) => (i) => dc + amp * Math.sin((2 * Math.PI * cycles * i) / len + 0.3);
const FILES = {
  // 1013 cycles in 7919 samples, 8192 read: not coherent at N = 8192, coherent at 7919.
  'fft-fix-c1': record(8192, sine(1013, 7919)),
  // f0 = fs/7: H4 folds onto H3, so H2…H3 is the most that overlaps nothing.
  'fft-fix-c5': record(7168, (i) => { const s = Math.sin((2 * Math.PI * i) / 7 + 0.2); return 0.4 * s + 0.004 * s * s + 0.002 * s * s * s; }),
  // 1 V of DC under a 100 mV tone.
  'fft-fix-c6': record(4096, sine(101, 4096, 0.1, 1)),
};

const field = (page, id) => page.locator(`#${id}`).inputValue();
const shellData = (page) => page.evaluate(() => ({ ...document.querySelector('[data-testid=fft-shell]').dataset }));
const rowOf = (page, id) => page.locator(`[data-testid=fft-check][data-check="${id}"]`);

async function openFile(page, name) {
  const file = join(OUT, `${name}.npy`);
  await page.locator('input[type=file]').first().setInputFiles(file);
  await waitFor(page, () => page.evaluate((n) => document.querySelector('[data-testid=fft-shell]')?.dataset.active?.includes(n), name), 20_000);
  await idle(page);
}

/**
 * One fix: its button on check `id` (fix `fix`), the setting read by `read` before, after and after Undo, and `want`
 * judging the change. The check must be cleared by the click and back after one Undo.
 */
export async function fixCase(page, { label, id, fix, read, want, area = A }) {
  const row = rowOf(page, id);
  await waitFor(page, async () => (await row.count()) > 0, 20_000);
  const btn = row.locator(`[data-testid=fft-check-fix][data-fix="${fix}"]`);
  const has = (await btn.count()) === 1;
  if (!has) {
    check(area, `${label}: ${id} offers its fix`, false, `checks ${(await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-check]')].map((c) => `${c.dataset.check}:${c.querySelector('[data-fix]')?.dataset.fix ?? '-'}`).join(' ')))}`);
    return;
  }
  const words = ((await btn.textContent()) ?? '').trim();
  const before = await read(page);
  if (label === 'C10') await checksShot(page, 'fft-fix-before.png');
  await btn.click();
  const cleared = !!(await waitFor(page, async () => (await row.count()) === 0, 20_000));
  await idle(page);
  if (label === 'C10') await checksShot(page, 'fft-fix-after.png');
  const after = await read(page);
  const note = ((await page.locator('[data-testid=fft-check-applied]').textContent().catch(() => '')) ?? '').trim();
  const undoTitle = (await page.locator('[data-testid=fft-undo]').getAttribute('title')) ?? '';
  await page.locator('[data-testid=fft-undo]').click();
  const back = !!(await waitFor(page, async () => (await row.count()) > 0, 20_000));
  await idle(page);
  const restored = await read(page);
  const noteGone = (await page.locator('[data-testid=fft-check-applied]').count()) === 0;
  const ok = cleared && want(before, after) && note.includes(words) && undoTitle === `Undo ${words}` && back && restored === before && noteGone;
  check(area, `${label}: "${words}" clears ${id} and changes its setting; the change is said and is one undo entry, and one Undo brings both back (P18)`, ok,
    `"${before}" → "${after}" → undo "${restored}"; cleared ${cleared}, back ${back}; note "${note}"; undo "${undoTitle}"; note gone ${noteGone}`);
}

/** The Checks section alone (UI_SHOTS only). */
async function checksShot(page, name) {
  if (!process.env.UI_SHOTS) return;
  const el = page.locator('[data-testid=fft-checks]');
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: join(process.env.UI_SHOTS, name) });
}

/** Every shown check: no id in its text, its level in words, and a fix button or what to look at (one, never both). */
const checksShape = (page) => page.evaluate(() => {
  const bad = [];
  const items = [...document.querySelectorAll('[data-testid=fft-check]')];
  for (const c of items) {
    const fixes = c.querySelectorAll('[data-testid=fft-check-fix]').length;
    const looks = c.querySelectorAll('[data-testid=fft-check-look]').length;
    if (fixes + looks !== 1) bad.push(`${c.dataset.check}: ${fixes} fix, ${looks} look`);
    if (/\bC\d{1,2}\b/.test(c.innerText)) bad.push(`${c.dataset.check}: id in "${c.innerText.slice(0, 40)}"`);
  }
  const head = document.querySelector('[data-testid=fft-checks-count]')?.textContent.trim() ?? '';
  const n = items.length;
  const headOk = n === 0 ? head === 'All clear' : n === 1 ? head === '1 to look at' : head === `${n} to look at`;
  if (!headOk) bad.push(`header "${head}" for ${n}`);
  return { n, bad, ids: items.map((c) => c.dataset.check).join(' ') };
});

/** Area `fixes`. */
export async function runFixes(browser, base) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, v] of Object.entries(FILES)) writeFileSync(join(OUT, `${name}.npy`), npyFloat64(v));
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    // The examples' checks: in words, each with a fix or what to look at.
    const shapes = [];
    for (const name of ['12-bit ADC (Diff)', 'Non-coherent Audio', 'SPICE Var-Step', '2nd-order ΔΣ', 'Two-Tone IMD3']) {
      await page.getByRole('button', { name, exact: true }).click();
      await idle(page);
      const s = await checksShape(page);
      shapes.push(`${name}: ${s.ids || 'none'}${s.bad.length ? ` [${s.bad.join('; ')}]` : ''}`);
    }
    check(A, 'the checks of five examples: the header counts in words, no id shown, each check a fix button or what to look at (P18)',
      shapes.every((x) => !x.includes('[')), shapes.join('; '));

    // Snap in the coherence home: one entry worded with its change, said in the home until it is undone (P2).
    await openFile(page, 'fft-fix-c1');
    await shot(page, 'fft-fix-checks.png');
    const nBefore = (await shellData(page)).n;
    await page.locator('[data-testid=fft-snap]').click();
    await waitFor(page, async () => (await shellData(page)).n !== nBefore, 20_000);
    await idle(page);
    const homeNote = ((await page.locator('[data-testid=fft-coherence-note]').textContent().catch(() => '')) ?? '').trim();
    const snapUndo = (await page.locator('[data-testid=fft-undo]').getAttribute('title')) ?? '';
    const state = ((await page.locator('[data-testid=fft-coherence-state]').textContent()) ?? '').trim();
    const nSnap = (await shellData(page)).n;
    if (process.env.UI_SHOTS) await page.locator('[data-testid=fft-setup]').screenshot({ path: join(process.env.UI_SHOTS, 'fft-coherence-home.png') });
    await page.locator('[data-testid=fft-undo]').click();
    await waitFor(page, async () => (await shellData(page)).n === nBefore, 20_000);
    await idle(page);
    const noteGone = (await page.locator('[data-testid=fft-coherence-note]').count()) === 0;
    check(A, 'Snap to integer cycles in the coherence home: N to the coherent length, one undo entry "Snap to integer cycles: N … → …", said in the home until undone (P2)',
      nSnap === '7919' && state === 'Coherent' && snapUndo === `Undo Snap to integer cycles: N 8192 → 7919` && homeNote.includes('Snap to integer cycles: N 8192 → 7919') && noteGone,
      `N ${nBefore} → ${nSnap}, home "${state}", undo "${snapUndo}", note "${homeNote}", gone after Undo ${noteGone}`);

    const nOf = async (p) => (await shellData(p)).n;
    await fixCase(page, { label: 'C1', id: 'C1', fix: 'coherent', read: nOf, want: (a, b) => a === '8192' && b === '7919' });
    // C10 with a typed window: Auto chooses one.
    await pick(page, 'fft-window', 'rectangular');
    await idle(page);
    await fixCase(page, { label: 'C10', id: 'C10', fix: 'window-auto', read: async (p) => (await shellData(p)).window, want: (a, b) => a === 'rectangular' && b === 'auto' });
    await page.locator('[data-testid=fft-undo]').click(); // the Rectangular window back off
    await idle(page);

    await openFile(page, 'fft-fix-c5');
    await fixCase(page, { label: 'C5', id: 'C5', fix: 'harmonics', read: (p) => field(p, 'fft-harm-count'), want: (a, b) => a === '10' && b === '3' });
    await openFile(page, 'fft-fix-c6');
    await fixCase(page, { label: 'C6', id: 'C6', fix: 'offset', read: (p) => field(p, 'fft-offset'), want: (a, b) => a === '0' && Number(b.replace('−', '-')) === -1 });

    await page.getByRole('button', { name: 'Two-Tone IMD3', exact: true }).click();
    await idle(page);
    const twoTone = page.getByRole('checkbox', { name: 'Two-tone IMD mode' });
    await twoTone.uncheck();
    await idle(page);
    await fixCase(page, { label: 'C8', id: 'C8', fix: 'two-tone', read: async () => String(await twoTone.isChecked()), want: (a, b) => a === 'false' && b === 'true' });

    await page.getByRole('button', { name: '12-bit ADC (Diff)', exact: true }).click();
    await idle(page);
    await pick(page, 'fft-est', 'czt');
    await idle(page);
    for (const [id, v] of [['fft-czt-f1', '20M'], ['fft-czt-f2', '60M']]) {
      await page.locator(`#${id}`).fill(v);
      await page.locator(`#${id}`).press('Enter');
      await idle(page);
    }
    await fixCase(page, { label: 'C13', id: 'C13', fix: 'zoom', read: (p) => field(p, 'fft-czt-f2'), want: (a, b) => Number(a) === 6e7 && Number(b) === 5e7 });
  } finally {
    await closeArea(A, context, page);
  }
}
