// npm run ui, area "precision" (P2c): the sample precision setting and the FFT handoff (F39) from a 32-bit dataset.
// The setting is left at "Always 32-bit" in localStorage as the Data panel's select stores it; gen-1M-2ch opened
// then must be listed as 32-bit with the select showing the setting, any time note of a uniform axis must name a
// number (its maxError, rounding-sized for evenly sampled files), and "Send to FFT Analyzer" (its popover, O1b) must
// open the FFT tool in a new page with the trace.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, section, skip } from './lib.mjs';
import { closeArea, openArea, openFiles, waitFor } from './ui-lib.mjs';

export async function runPrecision(browser, base) {
  section('precision and FFT handoff (P2c)');
  const file = join(OUT, 'gen-1M-2ch.npz');
  if (!existsSync(file)) { skip('32-bit dataset and FFT handoff', 'fixture missing: run npm run fixtures'); return; }
  const prepare = (page) => page.evaluate(() => localStorage.setItem('ys.plotter.precision.v1', 'f32'));
  const { context, page } = await openArea(browser, base, 'precision', { prepare });
  try {
    const r = await openFiles(page, [file], 30000);
    if (!r.done?.ok) { expect('gen-1M-2ch opens at 32-bit', [`not loaded: ${r.done?.error ?? 'timeout'}`]); return; }
    const panel = await page.evaluate(() => ({
      select: document.querySelector('[data-testid=plotter-precision-select]')?.getAttribute('data-value') ?? null,
      labels: [...document.querySelectorAll('[data-testid=dataset-precision]')].map((e) => e.textContent),
      errors: [...document.querySelectorAll('[data-testid=dataset-max-error]')].map((e) => e.textContent.trim()),
      hint: document.querySelector('[data-testid=plotter-precision-hint]')?.textContent ?? '',
    }));
    expect(
      'the Data panel shows the setting, the new dataset as 32-bit, and each uniform axis note with its largest time difference',
      [
        panel.select === 'f32' ? '' : `select shows ${panel.select}`,
        panel.labels.at(-1) === '32-bit' ? '' : `datasets listed as ${panel.labels.join(', ')}`,
        panel.errors.every((t) => Number.isFinite(Number(/within (\S+)/.exec(t)?.[1]))) ? '' : `time notes ${panel.errors.join(' / ')}`,
        /opened from now on/.test(panel.hint) ? '' : `hint "${panel.hint}"`,
      ],
      `${panel.labels.join(', ')}; select ${panel.select}; ${panel.errors.join(' / ') || 'no time notes'}`
    );

    // U3b: Send to FFT Analyzer is in the toolbar's File menu (the readout bar is gone).
    await page.click('[data-testid=plotter-tb-file-more]');
    const send = page.locator('[data-testid=plotter-send-fft]');
    await send.waitFor({ state: 'visible', timeout: 5000 });
    // O1b: two traces shown, so the item opens the popover; Send opens the FFT tool in a new page, the plotter stays.
    await send.click();
    await page.locator('[data-testid=plotter-send-pop]').waitFor({ state: 'visible', timeout: 5000 });
    const opened = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await page.click('[data-testid=plotter-send-go]');
    const fft = await opened;
    await fft?.waitForLoadState('load').catch(() => {});
    const arrived = fft ? await waitFor(fft, async () => fft.evaluate(() => location.pathname.startsWith('/fft/') && /from Plotter/.test(document.body?.innerText ?? '')), 15000, 100) : false;
    expect(
      'Send to FFT Analyzer opens the FFT tool in a new page with the 32-bit trace; the plotter stays',
      [arrived ? '' : `at ${fft?.url() ?? 'no new page'}, no "(from Plotter)" dataset`, new URL(page.url()).pathname.startsWith('/plotter/') ? '' : `plotter page at ${page.url()}`],
      fft?.url().replace(base, '') ?? ''
    );
    await fft?.close();
  } finally {
    await closeArea('precision', context, page);
  }
}
