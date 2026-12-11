// Area `band` of `npm run ui` (U7e, the owner's report of 2026-12-09): an analysis band of 0 to 100.77 kHz typed on one
// example, then each of the six examples chosen: each takes its own setup, its band included, so f₀ is its tone and no
// band is left (the ΔΣ example's own band is its own). Then a user-like file with the same band kept (D18) from the file
// before: check C16 ("the band leaves out the record's strongest tone") shows first, and each of its two fixes,
// "Clear the band" and "Widen the band to include the tone", clears it, changes the band and is one worded undo entry.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { check, closeArea, idle, npyFloat64, openArea, waitFor } from './ui-lib.mjs';
import { fixCase } from './ui-fixes.mjs';

const A = 'band';
const VIEW = { width: 1440, height: 900 };
const BAND = '100.77k';

/** f₀ (Hz) as the Results list shows it, the band's fields and the checks shown. */
const state = (page) => page.evaluate(() => ({
  f0: (() => {
    // The Results list's f₀ (f₁ for two tones) row as shown, five figures: "317.00 kHz".
    const t = (document.querySelector('[data-testid=fft-results-list] [data-metric=M-FUND] [data-part=value]')?.textContent ?? '').replace(/\s/g, '');
    const m = /^([\d.]+)([kMG]?)Hz/.exec(t);
    return m ? Number(m[1]) * ({ '': 1, k: 1e3, M: 1e6, G: 1e9 })[m[2]] : NaN;
  })(),
  lo: document.querySelector('#fft-band-lo')?.value ?? '?',
  hi: document.querySelector('#fft-band-hi')?.value ?? '?',
  checks: [...document.querySelectorAll('[data-testid=fft-check]')].map((c) => c.dataset.check).join(' '),
}));

async function typeField(page, id, v) {
  const el = page.locator(`#${id}`);
  await el.scrollIntoViewIfNeeded();
  await el.fill(v);
  await el.press('Enter');
  await idle(page);
}

function tone(n, cycles, amp = 0.4) {
  const v = new Float64Array(n);
  let s = 11;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    v[i] = amp * Math.sin((2 * Math.PI * cycles * i) / n + 0.3) + 1e-5 * (s / 4294967296 - 0.5);
  }
  return v;
}

async function openFile(page, name) {
  await page.locator('input[type=file]').first().setInputFiles(join(OUT, `${name}.npy`));
  await waitFor(page, () => page.evaluate((n) => document.querySelector('[data-testid=fft-shell]')?.dataset.active?.includes(n), name), 20_000);
  await idle(page);
}

/** Area `band`. */
export async function runBand(browser, base) {
  mkdirSync(OUT, { recursive: true });
  // At fs 1 MHz: a tone at 50 kHz (inside the band) and one at 300 kHz (outside it).
  writeFileSync(join(OUT, 'fft-band-a.npy'), npyFloat64(tone(8192, 409.6)));
  writeFileSync(join(OUT, 'fft-band-b.npy'), npyFloat64(tone(8192, 2457.6)));
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    // The owner's case: the band typed on the 12-bit ADC example, then every example chosen in turn.
    await page.getByRole('button', { name: '12-bit ADC (Diff)', exact: true }).click();
    await idle(page);
    await typeField(page, 'fft-band-hi', BAND);
    const typed = await state(page);
    check(A, 'the band 0–100.77 kHz typed on the 12-bit ADC example: the check "the band leaves out the strongest tone" shows first (C16)',
      typed.hi === '100770' && typed.checks.split(' ')[0] === 'C16', `band ${typed.lo}–${typed.hi}, f0 ${typed.f0}, checks ${typed.checks}`);
    // U7g (BL326): the widen fix and its undo words give the edges in the page's frequency format, not raw hertz.
    const widen = page.locator('[data-testid=fft-check][data-check=C16] [data-testid=fft-check-fix][data-fix=band-widen]');
    const fixText = ((await widen.textContent({ timeout: 5000 }).catch(() => '')) ?? '').trim();
    await widen.click();
    await idle(page);
    const undoWords = (await page.locator('[data-testid=fft-undo]').getAttribute('title')) ?? '';
    await page.locator('[data-testid=fft-undo]').click();
    await idle(page);
    const kHz = /0–100\.77 kHz → 0–22 MHz/;
    check(A, 'the band fix says "0–100.77 kHz → 0–22 MHz" in its button and its undo entry (BL326), not raw hertz', kHz.test(fixText) && kHz.test(undoWords) && !/100770/.test(fixText + undoWords),
      `button "${fixText}"; undo "${undoWords}"`);
    const want = [
      ['Non-coherent Audio', [5125.4], ''],
      ['SPICE Var-Step', [317e3], ''],
      ['2nd-order ΔΣ', [19375], 'own'],
      ['Two-Tone IMD3', [11.218e6, 11.804e6], ''],
      ['4-ch Interleaved', [29.93e6], ''],
      ['12-bit ADC (Diff)', [21.4e6], ''],
    ];
    const seen = [];
    let ok = true;
    for (const [name, fs, band] of want) {
      await page.getByRole('button', { name, exact: true }).click();
      await idle(page);
      const s = await state(page);
      const right = fs.some((f) => Math.abs(s.f0 / f - 1) < 2e-3);
      const noBand = band === 'own' ? s.hi !== '' && s.hi !== '100770' : s.hi === '' && s.lo === '';
      const quiet = !s.checks.includes('C16');
      if (!(right && noBand && quiet)) ok = false;
      seen.push(`${name}: f0 ${(s.f0 / 1e3).toFixed(4)} kHz, band ${s.lo || '0'}–${s.hi || 'fs/2'}${s.checks ? `, ${s.checks}` : ''}${right && noBand && quiet ? '' : ' ✗'}`);
    }
    check(A, 'each of the six examples chosen after it takes its own setup, band included: f₀ is its tone and no kept band is left (U7e)', ok, seen.join('; '));

    // A user-like file keeps the band of the file before (D18): C16 shows, and both fixes clear it and undo.
    await openFile(page, 'fft-band-a');
    await typeField(page, 'fft-fs', '1M');
    await typeField(page, 'fft-band-hi', BAND);
    await openFile(page, 'fft-band-b');
    const kept = await state(page);
    check(A, 'a file opened after another keeps the band (D18) and shows "the band leaves out the strongest tone" first, at 300 kHz',
      kept.hi === '100770' && kept.checks.split(' ')[0] === 'C16', `band ${kept.lo}–${kept.hi}, f0 ${kept.f0}, checks ${kept.checks}`);
    const hi = (p) => p.locator('#fft-band-hi').inputValue();
    await fixCase(page, { area: A, label: 'C16 widen', id: 'C16', fix: 'band-widen', read: hi, want: (a, b) => a === '100770' && Number(b) > 300e3 && Number(b) <= 500e3 });
    await fixCase(page, { area: A, label: 'C16 clear', id: 'C16', fix: 'band-clear', read: hi, want: (a, b) => a === '100770' && b === '' });
    await page.locator('[data-fix=band-widen]').click();
    await waitFor(page, async () => (await page.locator('[data-check=C16]').count()) === 0, 20_000);
    await idle(page);
    const fixed = await state(page);
    check(A, 'after "Widen the band to include the tone" f₀ reads the file\'s 300 kHz tone', Math.abs(fixed.f0 / 300e3 - 1) < 1e-3, `f0 ${fixed.f0}, band ${fixed.lo}–${fixed.hi}`);
  } finally {
    await closeArea(A, context, page);
  }
}
