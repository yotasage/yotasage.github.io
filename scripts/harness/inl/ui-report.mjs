// Area `report` of npm run ui (step L9b of docs/inl-dnl/milestones.md): the files' SHA-256, the one-page report and
// the Python script. On the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent): the
// SHA-256 each part's menu shows equals Node's crypto hash of the file; the report PDF starts with %PDF, has one A4
// page, embeds the font (FontFile2) and pdf.js extracts from it the file names, their hashes and every source's max
// |DNL| and max |INL| tile; the report HTML, opened in the browser, has the same text, inline SVG charts and makes no
// request; the exported script, run with Python on the exported visits CSV, prints the tiles' max |DNL| and |INL| of
// A and B within 1e-9 relative. Called by ui.mjs with its helpers.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { grab, text, tiles, untilTiles } from './ui-exports.mjs';

const PYTHON = process.env.INL_PYTHON ?? 'C:/Python314/python.exe';
const norm = (s) => s.replace(/\s+/g, ' ');

async function readPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const pg = await doc.getPage(1);
  const [, , w, h] = pg.view;
  const text = (await pg.getTextContent()).items.map((it) => it.str).join(' ');
  const pages = doc.numPages;
  await task.destroy();
  return { pages, w, h, text };
}

/** The hash a part's menu shows (data-sha of its label), the menu opened and closed again. */
async function partSha(page, file) {
  const li = page.locator(`[data-testid=inl-part][data-part="${file}"]`);
  await li.locator('[data-testid=inl-part-menu]').first().click();
  const sha = await page.locator('[data-testid=inl-part-sha]').first().getAttribute('data-sha', { timeout: 5000 }).catch(() => null);
  const shown = await page.locator('[data-testid=inl-part-sha]').first().textContent().catch(() => '');
  await page.keyboard.press('Escape');
  return { sha, shown };
}

export async function areaReport(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area report');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: area report skipped`);
    return;
  }
  const dir = join(OUT, 'report');
  mkdirSync(dir, { recursive: true });
  const bytes = { 'A0.CSV': readFileSync(a0p), 'B0.CSV': readFileSync(b0p) };
  const want = Object.fromEntries(Object.entries(bytes).map(([n, b]) => [n, createHash('sha256').update(b).digest('hex')]));
  const o = await openPage(browser, base);
  await dropFiles(o.page, Object.entries(bytes).map(([name, b]) => ({ name, b64: b.toString('base64'), lastModified: 1_765_000_000_000 })));
  await waitSummary(o.page, { logs: 2 });
  await o.page.click('[data-testid=inl-pair-accept]');
  await waitSummary(o.page, { pair: true });
  await o.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL

  // The hash in each part's menu.
  for (const f of Object.keys(bytes)) {
    const s = await partSha(o.page, f);
    ok(s.sha === want[f] && s.shown.includes(want[f].slice(0, 16)), `${f}: the part menu's SHA-256 is Node's hash of the file`, `${s.shown} (${s.sha?.slice(0, 16)}…; Node ${want[f].slice(0, 16)}…)`);
  }

  // The tiles every check compares with.
  const ta = await untilTiles(o.page, 'A', (q) => q.dnl?.value && q.inl?.value);
  const tb = await untilTiles(o.page, 'B', (q) => q.dnl?.value && q.inl?.value);
  const groups = await o.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].map((g) => g.dataset.name));
  const all = [];
  for (const g of groups) {
    const t = await tiles(o.page, g);
    if (t?.dnl?.text) all.push(norm(t.dnl.text));
    if (t?.inl?.text) all.push(norm(t.inl.text));
  }

  // The PDF.
  const pdf = await grab(o.page, '[data-testid=inl-exp-report-pdf]');
  writeFileSync(join(dir, pdf.name), pdf.bytes);
  const pr = await readPdf(pdf.bytes);
  const pt = norm(pr.text);
  const lostPdf = [...Object.keys(bytes), ...Object.values(want), ...all].filter((s) => !pt.includes(s));
  ok(pdf.name === 'A_B_report.pdf' && pdf.bytes.subarray(0, 5).toString('latin1') === '%PDF-' && pr.pages === 1 && Math.abs(pr.w - 595.28) < 0.5 && Math.abs(pr.h - 841.89) < 0.5,
    'owner: the report PDF is one A4 page', `${pdf.name}: ${pdf.bytes.length} bytes, ${pr.pages} page, ${pr.w.toFixed(1)} × ${pr.h.toFixed(1)} pt`);
  ok(pdf.bytes.includes('/FontFile2') && /\/BaseFont\s*\/[A-Z]{6}\+/.test(pdf.bytes.toString('latin1')), 'owner: the report PDF embeds a subset of the font', '');
  ok(lostPdf.length === 0, 'owner: the PDF text has the file names, their SHA-256 and every max |DNL| and |INL| tile', lostPdf.length ? `missing: ${lostPdf.slice(0, 3).join(' | ')}` : `${all.length} tile values, 2 hashes, ${pt.length} characters`);

  // The HTML, opened as a page of its own: same text, inline SVG charts, no request.
  const html = await grab(o.page, '[data-testid=inl-exp-report-html]');
  writeFileSync(join(dir, html.name), html.bytes);
  const hp = await o.context.newPage();
  const asked = [];
  hp.on('request', (r) => { if (!/^(data|about):/.test(r.url())) asked.push(r.url()); });
  await hp.setContent(text(html), { waitUntil: 'load' });
  const hv = await hp.evaluate(() => ({ title: document.title, body: document.body.innerText, svgs: document.querySelectorAll('svg').length, scripts: document.querySelectorAll('script').length }));
  await hp.close();
  const ht = norm(hv.body);
  const lostHtml = [...Object.keys(bytes), ...Object.values(want), ...all].filter((s) => !ht.includes(s));
  ok(html.name === 'A_B_report.html' && /A, B/.test(hv.title) && hv.svgs >= 6 && hv.scripts === 0 && lostHtml.length === 0 && asked.length === 0,
    'owner: the report HTML parses with the same names, hashes and tiles, inline SVG charts and no request',
    `${html.bytes.length} bytes, ${hv.svgs} SVGs, ${asked.length} requests${lostHtml.length ? `; missing: ${lostHtml.slice(0, 3).join(' | ')}` : ''}`);

  // The script on the visits CSV.
  const visits = await grab(o.page, '[data-testid=inl-exp-visits]');
  const script = await grab(o.page, '[data-testid=inl-exp-script]');
  const vPath = join(dir, visits.name);
  const sPath = join(dir, script.name);
  writeFileSync(vPath, visits.bytes);
  writeFileSync(sPath, script.bytes);
  ok(script.name === 'A_B_inl_from_visits.py' && /^#!\/usr\/bin\/env python3/.test(text(script)) && /COUNTED_RUNS = \{\n {4}"A": \[2, 3\],\n {4}"B": \[2, 3\],/.test(text(script)), 'owner: the script is offered with the counted runs written in (A and B: runs 2 and 3, as the tiles\' runs used)', script.name);
  if (!existsSync(PYTHON)) console.log(`NOTE no Python at ${PYTHON} (INL_PYTHON): the script was not run`);
  else {
    const r = spawnSync(PYTHON, [sPath, vPath], { encoding: 'utf8', timeout: 60000 });
    const sum = {};
    for (const m of (r.stdout ?? '').matchAll(/^SUMMARY (\S+) end-point: .*maxDNL=(\S+) .*maxINL=(\S+) code=/gm)) sum[m[1]] = { dnl: +m[2], inl: +m[3] };
    const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
    const rows = [['A', ta.t], ['B', tb.t]].map(([n, t]) => ({ n, dnl: rel(sum[n]?.dnl, +t?.dnl?.value), inl: rel(sum[n]?.inl, +t?.inl?.value), py: sum[n], tile: [t?.dnl?.value, t?.inl?.value] }));
    ok(r.status === 0 && rows.every((q) => q.dnl <= 1e-9 && q.inl <= 1e-9), 'owner: the script, run with Python on the visits CSV, prints the tiles\' max |DNL| and |INL| (within 1e-9)',
      r.status !== 0 ? (r.stderr || r.error?.message || '').slice(-300) : rows.map((q) => `${q.n}: DNL ${q.py?.dnl} vs ${q.tile[0]} (${q.dnl.toExponential(1)}), INL ${q.py?.inl} vs ${q.tile[1]} (${q.inl.toExponential(1)})`).join('; '));
  }
  if (flags.shots) await o.page.screenshot({ path: join(OUT, 'ui-report.png') });
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
  await o.context.close();
}
