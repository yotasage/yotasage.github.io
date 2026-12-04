// T2 on the plotter (research.md §6): from t2-two-channels.csv, a PDF for an IEEE single column (3.5 in, 8 pt text,
// both axes labelled with units). Today: the reader takes the axis labels with units from the CSV header ("t [ms]",
// "Voltage [V]"), the export dialog has an "IEEE Single-Col (3.5 in)" width, but no text size: the PDF's text is
// drawn at fixed sizes (9–13 pt) and the title (the file name) stays. Returns the actions, the work and the PDF path.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openArea } from '../ui-lib.mjs';
import { BENCH, T2 } from './data.mjs';
import { newSession, openThroughDialog } from './session.mjs';

export async function plotterT2(browser, base, outDir, run = 1) {
  const { context, page } = await openArea(browser, base, 'bench:T2');
  const s = newSession(page);
  const tw = performance.now();
  try {
    await openThroughDialog(s, [join(BENCH, T2.file)], 'open the CSV and draw it');
    await page.click('[data-testid=plotter-open-export]');
    s.act('click', 'Export');
    await page.click('[data-testid=export-fmt-pdf]');
    s.act('click', 'Vector PDF');
    s.act('click', 'Publication width list');
    s.act('click', 'IEEE Single-Col (3.5 in)');
    await page.selectOption('#export-size-preset', 'ieee-single');
    let download;
    const got = page.waitForEvent('download', { timeout: 30000 }).then((d) => { download = d; });
    s.act('click', 'Download');
    await s.timed('write the PDF', () => page.click('[data-testid=export-download-btn]'), () => true);
    const t0 = performance.now();
    await got;
    s.work[s.work.length - 1].ms += performance.now() - t0;
    mkdirSync(outDir, { recursive: true });
    const pdf = join(outDir, `t2-plotter-${run}.pdf`);
    await download.saveAs(pdf);
    return { s, wallMs: performance.now() - tw, pdf };
  } finally {
    await context.close().catch(() => {});
  }
}
