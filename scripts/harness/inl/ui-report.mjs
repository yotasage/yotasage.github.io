// Area `report` of npm run ui (step L9b of docs/inl-dnl/milestones.md): the files' SHA-256, the one-page report and
// the Python script. On the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent): the
// SHA-256 each part's menu shows equals Node's crypto hash of the file; the report PDF starts with %PDF, has one A4
// page, embeds the font (FontFile2) and pdf.js extracts from it the file names, their hashes and every source's max
// |DNL| and max |INL| tile; the report HTML, opened in the browser, has the same text, inline SVG charts and makes no
// request; the exported script, run with Python on the exported visits CSV, prints the tiles' max |DNL| and |INL| of
// A and B within 1e-9 relative. K17: the summary's missing-codes row (BL418) in the PDF and HTML; pdffonts lists
// every font of the report PDF as embedded (when pdffonts is on PATH); the longer report (BL278, BL288), chosen on the
// report's row, has more A4 pages with the hints, every other chart (Bits among them), the runs and the Codes table,
// in the PDF (fonts embedded, no arrow left to a Symbol font, BL279) and the HTML; the one page stays one page. K18
// (BL280): the script's own Codes table (--out) equals the analyser's Codes CSV of A, B and the matched A − B, bars too.
// Called by ui.mjs with its helpers.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { grabData, text, tiles, toAnalyser, toExport, untilTiles } from './ui-exports.mjs';
import { sourceOptions } from './ui-insp.mjs';

/** Python for the script: INL_PYTHON, else C:/Python314, else `python` on PATH (null: none). */
const PYTHON = (() => {
  for (const p of [process.env.INL_PYTHON, 'C:/Python314/python.exe', 'python']) {
    if (!p) continue;
    const r = spawnSync(p, ['-c', 'import numpy'], { encoding: 'utf8', timeout: 30000 });
    if (r.status === 0) return p;
  }
  return null;
})();

/** `pdffonts` of a PDF file: each font's name and whether it is embedded (null: pdffonts not on PATH). */
function pdfFonts(path) {
  const r = spawnSync('pdffonts', [path], { encoding: 'utf8', timeout: 30000 });
  if (r.status !== 0 || !r.stdout) return null;
  const rows = r.stdout.split(/\r?\n/).slice(2).filter((l) => l.trim());
  // name type encoding emb sub uni object ID: the emb column is the third "yes/no" from the end of the line's flags.
  return rows.map((l) => {
    const m = /^(\S+)\s+.*?\s(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+\s*$/.exec(l);
    return { name: m ? m[1] : l.trim().split(/\s+/)[0], emb: m ? m[2] === 'yes' : false };
  });
}

/** The PDF's page count and its text, every page. */
async function readAll(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((it) => it.str).join(' '));
  const pages = doc.numPages;
  await task.destroy();
  return { pages, text: out.join(' ') };
}

/** Sets the report rows' length (`one` or `long`) on the Export tab. */
async function reportLength(page, v) {
  await toExport(page);
  const sel = '[data-testid=inl-xt-data-row][data-kind="report-pdf"] [data-testid=inl-xt-report-length]';
  await page.waitForSelector(sel, { timeout: 30000 });
  // Scrolled to first, as a scroll closes its list.
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.click(sel);
  await page.click(`[data-testid=inl-xt-report-length-list] [role=option][data-value="${v}"]`);
  await page.waitForFunction((want) => document.querySelector('[data-testid=inl-xt-data-row][data-kind="report-pdf"] [data-long]')?.dataset.long === want, v === 'long' ? 'true' : 'false', { timeout: 5000 });
  await toAnalyser(page);
}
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

/** K18 (BL280): the script's Codes table (--out) against the analyser's Codes CSV of A, B and the pair A − B: every
 *  code's DNL, INL and their 95 % bars (the run model's INL bars, D23's DNL bars) within 1e-9 relative. */
async function scriptBars(page, ok, dir, sPath, vPath, visitsText) {
  const cells = (l) => {
    const out = [];
    let cur = '';
    let q = false;
    for (const ch of l) {
      if (q) { if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const table = (t) => {
    const L = t.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(cells);
    return L.slice(1).map((c) => Object.fromEntries(L[0].map((h, i) => [h, c[i]])));
  };
  const paired = table(visitsText).filter((r) => r.Log === 'A − B');
  ok(paired.length > 0 && paired.some((r) => r.Role === 'matched') && table(visitsText).some((r) => r.Log === 'A' && r['In runs']),
    'K18 owner: the visits CSV carries each visit\'s runs ("In runs") and the pair\'s matched visits as the log "A − B" (BL280)', `${paired.length} paired rows, ${paired.filter((r) => r.Role === 'matched').length} matched`);
  const outPath = join(dir, 'script_codes.csv');
  const r = spawnSync(PYTHON, [sPath, vPath, '--out', outPath], { encoding: 'utf8', timeout: 120000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  ok(r.status === 0, 'K18 owner: the script runs with --out', (r.stderr || '').slice(-300));
  if (r.status !== 0) return;
  const mine = table(readFileSync(outPath, 'utf8'));
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  const ids = Object.fromEntries((await sourceOptions(page)).map((o) => [o.text, o.value]));
  const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(1e-12, Math.abs(b)));
  const res = [];
  for (const name of ['A', 'B', 'A − B']) {
    const id = name === 'A − B' ? 'pair' : ids[name];
    const codes = table(text(await grabData(page, 'codes-csv', { source: `dac:${id}` })));
    const head = Object.keys(codes[0] ?? {});
    const bar = head.find((h) => /^INL (U95|u) \(LSB\)$/.test(h));
    const u95 = bar === 'INL U95 (LSB)';
    const py = new Map(mine.filter((q) => q.Log === name).map((q) => [+q.Code, q]));
    let worst = 0;
    let worstBar = 0;
    let n = 0;
    for (const c of codes) {
      const q = py.get(+c.Code);
      if (!q) { worst = Infinity; continue; }
      n++;
      worst = Math.max(worst, rel(+q['INL end-point (LSB)'], +c['INL end-point (LSB)']), c['DNL (LSB)'] ? rel(+q['DNL (LSB)'], +c['DNL (LSB)']) : 0);
      if (u95) worstBar = Math.max(worstBar, rel(+q['INL U95 (LSB)'], +c['INL U95 (LSB)']), c['DNL U95 (LSB)'] ? rel(+q['DNL U95 (LSB)'], +c['DNL U95 (LSB)']) : 0);
    }
    res.push({ name, n, all: codes.length, worst, worstBar, u95 });
  }
  ok(res.every((q) => q.n === q.all && q.n > 2 && q.u95 && q.worst <= 1e-9 && q.worstBar <= 1e-9),
    'K18 owner: the script\'s Codes table equals the analyser\'s for A, B and the matched A − B: DNL, INL and their 95 % bars per code within 1e-9 (BL280)',
    res.map((q) => `${q.name}: ${q.n}/${q.all} codes, values ${q.worst.toExponential(1)}, bars ${q.u95 ? q.worstBar.toExponential(1) : 'not U95'}`).join('; '));
  await toAnalyser(page).catch(() => {});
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
  const pdf = await grabData(o.page, 'report-pdf');
  writeFileSync(join(dir, pdf.name), pdf.bytes);
  const pr = await readPdf(pdf.bytes);
  const pt = norm(pr.text);
  const lostPdf = [...Object.keys(bytes), ...Object.values(want), ...all].filter((s) => !pt.includes(s));
  ok(pdf.name === 'A_B_report.pdf' && pdf.bytes.subarray(0, 5).toString('latin1') === '%PDF-' && pr.pages === 1 && Math.abs(pr.w - 595.28) < 0.5 && Math.abs(pr.h - 841.89) < 0.5,
    'owner: the report PDF is one A4 page', `${pdf.name}: ${pdf.bytes.length} bytes, ${pr.pages} page, ${pr.w.toFixed(1)} × ${pr.h.toFixed(1)} pt`);
  ok(pdf.bytes.includes('/FontFile2') && /\/BaseFont\s*\/[A-Z]{6}\+/.test(pdf.bytes.toString('latin1')), 'owner: the report PDF embeds a subset of the font', '');
  ok(lostPdf.length === 0, 'owner: the PDF text has the file names, their SHA-256 and every max |DNL| and |INL| tile', lostPdf.length ? `missing: ${lostPdf.slice(0, 3).join(' | ')}` : `${all.length} tile values, 2 hashes, ${pt.length} characters`);
  // K17 (BL418): the Results rail's missing-codes row is in the summary table.
  ok(/Missing codes/.test(pt), 'K17 owner: the report\'s summary has the missing-codes row (BL418)', (/Missing codes.{0,40}/.exec(pt) ?? ['none'])[0]);
  const pf = pdfFonts(join(dir, pdf.name));
  if (!pf) console.log('NOTE pdffonts is not on PATH: the report\'s fonts were checked by the bytes only');
  else ok(pf.length > 0 && pf.every((f) => f.emb), 'K17 owner: pdffonts lists every font of the one-page report as embedded', pf.map((f) => `${f.name} ${f.emb ? 'emb' : 'NOT embedded'}`).join(', '));

  // The HTML, opened as a page of its own: same text, inline SVG charts, no request.
  const html = await grabData(o.page, 'report-html');
  writeFileSync(join(dir, html.name), html.bytes);
  const hp = await o.context.newPage();
  const asked = [];
  hp.on('request', (r) => { if (!/^(data|about):/.test(r.url())) asked.push(r.url()); });
  await hp.setContent(text(html), { waitUntil: 'load' });
  const hv = await hp.evaluate(() => ({ title: document.title, body: document.body.innerText, svgs: document.querySelectorAll('svg').length, scripts: document.querySelectorAll('script').length }));
  await hp.close();
  const ht = norm(hv.body);
  const lostHtml = [...Object.keys(bytes), ...Object.values(want), ...all].filter((s) => !ht.includes(s));
  ok(/<tr data-k="missing">/.test(text(html)), 'K17 owner: the report HTML\'s summary has the missing-codes row (BL418)', '');
  ok(html.name === 'A_B_report.html' && /A, B/.test(hv.title) && hv.svgs >= 6 && hv.scripts === 0 && lostHtml.length === 0 && asked.length === 0,
    'owner: the report HTML parses with the same names, hashes and tiles, inline SVG charts and no request',
    `${html.bytes.length} bytes, ${hv.svgs} SVGs, ${asked.length} requests${lostHtml.length ? `; missing: ${lostHtml.slice(0, 3).join(' | ')}` : ''}`);

  // The script on the visits CSV.
  const visits = await grabData(o.page, 'visits-csv');
  const script = await grabData(o.page, 'numpy-script');
  const vPath = join(dir, visits.name);
  const sPath = join(dir, script.name);
  writeFileSync(vPath, visits.bytes);
  writeFileSync(sPath, script.bytes);
  ok(script.name === 'A_B_inl_from_visits.py' && /^#!\/usr\/bin\/env python3/.test(text(script)) && /COUNTED_RUNS = \{\n {4}"A": \[2, 3\],\n {4}"B": \[2, 3\],/.test(text(script)), 'owner: the script is offered with the counted runs written in (A and B: runs 2 and 3, as the tiles\' runs used)', script.name);
  ok(/ANALYSER_LINKS = \{\n {4}"A": \{"drift": \{"offset_degree": \d, "gain_degree": \d, "run_change": True, "shown": False\}, "reference": None, "auxiliary": None\},/.test(text(script)),
    'K17 owner: the script names the drift model the analyser fitted on A and that its pooled table was the one shown (BL298)', (/ANALYSER_LINKS = \{\n.*/.exec(text(script)) ?? ['none'])[0]);
  if (!PYTHON) console.log('NOTE no Python with numpy (INL_PYTHON, C:/Python314, PATH): the script was not run');
  else {
    const r = spawnSync(PYTHON, [sPath, vPath], { encoding: 'utf8', timeout: 60000 });
    const sum = {};
    for (const m of (r.stdout ?? '').matchAll(/^SUMMARY (\S+) end-point: .*maxDNL=(\S+) .*maxINL=(\S+) .*code=/gm)) sum[m[1]] = { dnl: +m[2], inl: +m[3] };
    const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
    const rows = [['A', ta.t], ['B', tb.t]].map(([n, t]) => ({ n, dnl: rel(sum[n]?.dnl, +t?.dnl?.value), inl: rel(sum[n]?.inl, +t?.inl?.value), py: sum[n], tile: [t?.dnl?.value, t?.inl?.value] }));
    ok(r.status === 0 && rows.every((q) => q.dnl <= 1e-9 && q.inl <= 1e-9), 'owner: the script, run with Python on the visits CSV, prints the tiles\' max |DNL| and |INL| (within 1e-9)',
      r.status !== 0 ? (r.stderr || r.error?.message || '').slice(-300) : rows.map((q) => `${q.n}: DNL ${q.py?.dnl} vs ${q.tile[0]} (${q.dnl.toExponential(1)}), INL ${q.py?.inl} vs ${q.tile[1]} (${q.inl.toExponential(1)})`).join('; '));
    await scriptBars(o.page, ok, dir, sPath, vPath, text(visits));
  }
  // K17 (BL278, BL288, BL279): the longer report, chosen on the report's row.
  await reportLength(o.page, 'long');
  const lp = await grabData(o.page, 'report-pdf');
  writeFileSync(join(dir, lp.name), lp.bytes);
  const lr = await readAll(lp.bytes);
  const lt = norm(lr.text);
  const wantLong = ['Details by source', 'What stands out', 'drift model', 'Bits', 'Transfer', 'Runs of', 'Codes table of', 'Page 2 of'];
  const lostLong = wantLong.filter((w) => !lt.includes(w));
  ok(lp.name === 'A_B_report_long.pdf' && lr.pages >= 3 && lostLong.length === 0 && all.every((v) => lt.includes(v)),
    'K17 owner: the longer report PDF has more A4 pages with the hints, the drift model, every other chart (Bits among them), the runs and the Codes table (BL278, BL288, BL298)',
    `${lp.name}: ${lr.pages} pages, ${lp.bytes.length} bytes${lostLong.length ? `; missing: ${lostLong.join(' | ')}` : ''}`);
  const lb = lp.bytes.toString('latin1');
  const lf = pdfFonts(join(dir, lp.name));
  ok(!/\/BaseFont\s*\/Symbol/.test(lb) && (lf ? lf.length > 0 && lf.every((f) => f.emb) : /\/FontFile2/.test(lb)),
    'K17 owner: the longer report embeds every font it uses, no arrow left to the reader\'s Symbol font (BL279)', lf ? lf.map((f) => `${f.name} ${f.emb ? 'emb' : 'NOT embedded'}`).join(', ') : 'pdffonts not on PATH');
  const lh = await grabData(o.page, 'report-html');
  writeFileSync(join(dir, lh.name), lh.bytes);
  const lht = text(lh);
  ok(/<h2 data-k="more">/.test(lht) && /<table class="more" data-k="codes">/.test(lht) && /<table class="more" data-k="runs">/.test(lht) && (lht.match(/<svg/g) ?? []).length > 6,
    'K17 owner: the longer report HTML has the details: the charts, the runs and the Codes table', `${lh.name}: ${(lht.match(/<svg/g) ?? []).length} SVGs`);
  await reportLength(o.page, 'one');
  const op = await grabData(o.page, 'report-pdf');
  ok((await readAll(op.bytes)).pages === 1 && op.name === 'A_B_report.pdf', 'K17 owner: back on One page, the report is one page again', op.name);
  if (flags.shots) await o.page.screenshot({ path: join(OUT, 'ui-report.png') });
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
  await o.context.close();
}
