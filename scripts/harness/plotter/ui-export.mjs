// npm run ui, area "export": every format of the export dialog (ExportModal.tsx) on the preset plot. A download must
// happen and its bytes must be the format: PNG signature, SVG read by the strict XML reader of the security checks,
// PDF header, TikZ picture, Python with matplotlib, ZIP signature, CSV/TSV header with its separator, workspace JSON.
// Also (B3a) the SVG read by the browser's DOMParser and the CSV/TSV line about the formula prefix (security.md X3, X5).

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, expect, section } from './lib.mjs';
import { svgProblems } from './check-security.mjs';
import { closeArea, openArea } from './ui-lib.mjs';

const DIR = join(HERE, 'out', 'ui-downloads');

const FORMATS = {
  png: (b) => [b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? '' : 'no PNG signature'],
  svg: (b) => { const t = b.toString('utf8'); return [/<svg[\s>]/.test(t) ? '' : 'no <svg> element', ...svgProblems(t)]; },
  pdf: (b) => [b.subarray(0, 5).toString('latin1') === '%PDF-' ? '' : 'does not start %PDF-', /%%EOF\s*$/.test(b.subarray(-32).toString('latin1')) ? '' : 'no %%EOF at the end'],
  tikz: (b) => { const t = b.toString('utf8'); return [/\\begin\{tikzpicture\}/.test(t) && /\\end\{tikzpicture\}/.test(t) ? '' : 'no tikzpicture environment']; },
  python: (b) => { const t = b.toString('utf8'); return [/import matplotlib/.test(t) ? '' : 'no matplotlib import', /\.plot\(|\.step\(|\.scatter\(/.test(t) ? '' : 'no plot call']; },
  zip: (b) => [b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) ? '' : 'no ZIP signature'],
  // E3b: the publication bundle (its files are checked by the presets area).
  bundle: (b) => [b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) ? '' : 'no ZIP signature', b.includes(Buffer.from('.pdf')) && b.includes(Buffer.from('.svg')) && b.includes(Buffer.from('dpi.png')) ? '' : 'no PDF, SVG or PNG entry'],
  csv: (b) => { const l = b.toString('utf8').split(/\r?\n/); return [l[0].split(',').length >= 2 ? '' : `header ${JSON.stringify(l[0].slice(0, 60))}`, l.length > 10 ? '' : `${l.length} lines`]; },
  tsv: (b) => { const l = b.toString('utf8').split(/\r?\n/); return [l[0].split('\t').length >= 2 ? '' : `header ${JSON.stringify(l[0].slice(0, 60))}`, l.length > 10 ? '' : `${l.length} lines`]; },
  workspace: (b) => { try { const w = JSON.parse(b.toString('utf8')); return [w.schema === 'ysplot-v2' ? '' : `schema ${w.schema} (ysplot-v2 since B2)`, w.datasets?.length ? '' : 'no datasets']; } catch (e) { return [`not JSON: ${e.message}`]; } },
};

export async function runExport(browser, base) {
  section('export');
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  const { context, page } = await openArea(browser, base, 'export');
  try {
    const modal = page.locator('[data-testid=plotter-export-modal]');
    const offered = [];
    for (const [id, check] of Object.entries(FORMATS)) {
      if (!(await modal.isVisible())) {
        await page.click('[data-testid=plotter-open-export]');
        await modal.waitFor({ timeout: 5000 });
        if (!offered.length) offered.push(...(await page.locator('[data-testid^=export-fmt-]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace('export-fmt-', '')))));
      }
      await page.click(`[data-testid=export-fmt-${id}]`);
      if (id === 'csv' || id === 'tsv') {
        const said = (await page.locator('[data-testid=export-csv-note]').textContent({ timeout: 3000 }).catch(() => '')) ?? '';
        expect(`${id}: the dialog says in one line that formula-like names get a leading ' (X5)`, [/=/.test(said) && /'/.test(said) ? '' : `note ${JSON.stringify(said)}`], said);
      }
      // E2d: the parity note lists what the chosen format draws differently for this figure (none for PNG).
      if (id === 'png' || id === 'tikz' || id === 'pdf') {
        const cells = await page.locator('[data-testid=export-parity-note] li').evaluateAll((els) => els.map((e) => e.dataset.parity));
        const want = id === 'png' ? [] : ['fonts:approx'];
        const miss = want.filter((c) => !cells.includes(c));
        if (id === 'png' && cells.length) miss.push(`PNG lists ${cells.join(', ')}`);
        if (id === 'tikz' && !cells.some((c) => /^(line|step|scatter|bar|stem|area|digital|bus|eye|eyeUniform|xy):approx$/.test(c))) miss.push('no series cell');
        expect(`${id}: the dialog's parity note lists the format's approximate and missing cells for this figure (E2d)`, miss, cells.join(', ') || 'none');
      }
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.click('[data-testid=export-download-btn]'),
      ]);
      const file = join(DIR, dl.suggestedFilename());
      await dl.saveAs(file);
      const bytes = readFileSync(file);
      expect(`${id}: downloads a non-empty file of its type`, [bytes.length ? '' : 'empty file', ...(bytes.length ? check(bytes) : [])], `${dl.suggestedFilename()}, ${bytes.length} bytes`);
      if (id === 'svg') {
        const err = await page.evaluate((t) => {
          const pe = new DOMParser().parseFromString(t, 'image/svg+xml').getElementsByTagName('parsererror')[0];
          return pe ? (pe.textContent || 'parsererror').slice(0, 160) : '';
        }, bytes.toString('utf8'));
        expect("svg: the browser's DOMParser reads it as XML (X3)", [err]);
      }
    }
    const unchecked = offered.filter((f) => !(f in FORMATS));
    expect('every offered format is checked', unchecked.map((f) => `format ${f} has no check`), offered.join(', '));
  } finally {
    await closeArea('export', context, page);
  }
}
