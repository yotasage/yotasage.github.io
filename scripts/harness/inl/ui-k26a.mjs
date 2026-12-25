// K26a (docs/inl-dnl/backlog-sweep.md; BL889, BL885, BL886, BL895), the items found during the sweep, on the page:
// - memory (`k26aMemory`, BL889): Runs' "Map on ±0.01 LSB" and the pair's "P and N" (Bits side by side) go into the
//   session file and the settings link (`w`) and come back in a fresh browser from each.
// - tables (`k26aTables`, BL885): the Codes table's "N on P's codes" under the pair, with its ideal column.
// - results (`k26aResults`, BL885, BL886): the pair pooled separately offers Runs with its per-run lines; with no ideal
//   line, % FS says "of the measured span" in the Units select's, the Codes heads' and the headline tile's tooltips.
// - compare (`k26aCompare`, BL895): Runs and Pair (side by side) in V, each number the LSB chart's × that panel's line's
//   |LSB| (from the Codes table of P, N on P's codes and the pair), a limit per code range on Logs named on screen
//   ("Limit per code range (LSB)") and on INL, the Export tab's SVG of Logs in mV. Saves k26a-*.png (≤ 1 000 px wide).
import { chartTab, chartShow } from './ui-strip.mjs';
import { choiceOptions, openSection, pickChoice } from './ui-insp.mjs';
import { grab, grabFigure, SESSION, text } from './ui-exports.mjs';

const near = (a, b, rel = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const prefixOf = (u) => ({ nV: 1e9, µV: 1e6, mV: 1e3, V: 1 })[u] ?? NaN;

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 100 }).catch(() => {});
}

const chart = (page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-chart]');
    if (!e) return null;
    const d = e.dataset;
    return { kind: d.kind, unit: d.unit ?? '', unitK: +(d.unitK ?? NaN), lineK: (d.lineK ?? '').split('|').filter(Boolean).map(Number), lineMax: (d.lineMax ?? '').split('|').filter(Boolean).map(Number), lines: d.lines ?? '', runLines: d.runLines ?? '', inlMax: +(d.inlMax ?? NaN), lsbV: +(d.lsbV ?? NaN), mapScale: d.mapScale ?? '', maxAbs: d.maxAbs ?? '', limitName: d.limitName ?? '', panels: +(d.panels ?? 0), marks: +(d.marks ?? 0), legend: d.legend ? JSON.parse(d.legend).rows.map((r) => r.label) : [] };
  });

async function until(f, pred, ms = 15000, page = null) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f().catch(() => null);
    if (v && pred(v)) return v;
    await (page ? page.waitForTimeout(100) : new Promise((r) => setTimeout(r, 100)));
  }
  return null;
}

async function showChecked(page, id) {
  await page.click('[data-testid=inl-chart-show]');
  const box = page.locator(`[data-testid=inl-chart-show-pop] [data-testid=inl-chart-${id}]`);
  const v = (await box.count()) ? await box.isChecked() : null;
  await page.click('[data-testid=inl-chart-show]').catch(() => {});
  return v;
}

const linkJson = (link) => JSON.parse(Buffer.from(link.split('#inl=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
async function linkOf(page) {
  await page.evaluate(() => document.querySelector('[data-testid=inl-export-msg] button')?.click());
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  return until(() => page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null), (v) => !!v, 8000, page);
}

/** A screenshot of the chart area at most 1 000 px wide. */
async function shot(page, file) {
  const r = await page.locator('[data-testid=inl-chart]').boundingBox();
  if (!r) return;
  await page.screenshot({ path: file, clip: { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 40), width: Math.min(1000, r.width + 16), height: r.height + 48 } });
}

/** The Codes table's TSV for a source (its choice), in the unit the charts show. */
async function codesTsv(page, src) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 });
  await page.click('[data-testid=inl-dock-tab-codes]');
  await page.waitForSelector('[data-testid=inl-codes-table]', { timeout: 8000 });
  if (src) {
    await pickChoice(page, 'inl-codes-source', src);
    await page.waitForFunction((s) => document.querySelector('[data-testid=inl-codes]')?.dataset.source === s, src, { timeout: 8000 }).catch(() => {});
  }
  await page.evaluate(() => (window.__inlTsv = ''));
  await page.click('[data-testid=inl-codes-copy]');
  await page.waitForFunction(() => window.__inlTsv, null, { timeout: 5000 }).catch(() => {});
  const tsv = await page.evaluate(() => window.__inlTsv);
  const lines = tsv.split('\n');
  const head = lines[0].split('\t');
  return { head, rows: lines.slice(1).map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v === '' ? NaN : +v]))) };
}
/** |LSB| of the chosen line from a Codes TSV in LSB and in V (the median ratio of the DNL columns). */
function lsbOf(a, b) {
  const r = [];
  a.rows.forEach((q, i) => {
    const x = q['DNL (LSB)'];
    const y = b.rows[i]?.['DNL (V)'];
    if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) > 1e-6) r.push(y / x);
  });
  r.sort((p, q) => p - q);
  return r.length ? Math.abs(r[r.length >> 1]) : NaN;
}

async function setUnit(page, u) {
  await pickChoice(page, 'inl-chart-unit', u);
  await page.waitForFunction((u) => document.querySelector('[data-testid=inl-chart-unit]')?.dataset.value === u, u, { timeout: 8000 }).catch(() => {});
}

/** BL889: the map scale and P and N kept in the session file and the link. */
export async function k26aMemory(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== K26a: chart switches in the session file and the link (BL889)');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'runs');
  await page.waitForSelector('[data-testid=inl-chart][data-kind=runs]', { timeout: 20000 });
  await chartShow(page, 'map-fixed', true);
  const map = await until(() => chart(page), (c) => c.mapScale === '0.01', 10000, page);
  const bits = await chartTab(page, 'bits').catch(() => false);
  if (bits) {
    await page.waitForSelector('[data-testid=inl-chart][data-kind=bits]', { timeout: 20000 });
    await chartShow(page, 'bits-pn', true);
  }
  await page.waitForTimeout(300);
  const ses = await grab(page, SESSION);
  const json = JSON.parse(text(ses));
  ok(!!map && json.view?.map === true && (!bits || json.view?.pn === true), 'K26a (BL889): the session file keeps Runs\' map on ±0.01 LSB and the pair\'s P and N (Bits side by side)', JSON.stringify(json.view));
  const link = await linkOf(page);
  const w = link ? linkJson(link).w ?? [] : [];
  ok(!!link && w.includes('map') && (!bits || w.includes('pn')), 'K26a (BL889): the settings link carries the switches that are on', JSON.stringify(w));
  await o.context.close();

  // A fresh browser: the session file puts them back.
  const b = await openPage(browser, base);
  await example(h, b.page);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await b.page.waitForTimeout(800);
  const pn1 = bits ? await until(async () => ((await chart(b.page))?.kind === 'bits' ? await showChecked(b.page, 'bits-pn') : null), (v) => v === true, 10000, b.page) : true;
  await chartTab(b.page, 'runs');
  const map1 = await until(() => chart(b.page), (c) => c.kind === 'runs' && c.mapScale === '0.01', 10000, b.page);
  ok(!!pn1 && !!map1, 'K26a (BL889): a fresh browser opening the session shows Bits\' P and N side by side and the Runs map on ±0.01 LSB', JSON.stringify({ pn: pn1, map: map1?.mapScale }));
  ok(b.rec.errors.length === 0, 'K26a memory (session): no page error', b.rec.errors.slice(0, 3).join(' '));
  await b.context.close();

  // A fresh browser opened with the link and the same files.
  const c = await openPage(browser, base, {}, '#' + link.split('#')[1]);
  await example(h, c.page);
  await until(() => c.page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.textContent ?? ''), (v) => v.length > 0, 10000, c.page);
  await chartTab(c.page, 'runs');
  const map2 = await until(() => chart(c.page), (q) => q.kind === 'runs' && q.mapScale === '0.01', 10000, c.page);
  let pn2 = true;
  if (bits) {
    await chartTab(c.page, 'bits');
    pn2 = await until(async () => ((await chart(c.page))?.kind === 'bits' ? await showChecked(c.page, 'bits-pn') : null), (v) => v === true, 10000, c.page);
  }
  ok(!!map2 && !!pn2, 'K26a (BL889): a fresh browser opened with the link shows the Runs map on ±0.01 LSB and Bits\' P and N', JSON.stringify({ map: map2?.mapScale, pn: pn2 }));
  ok(c.rec.errors.length === 0 && o.rec.errors.length === 0, 'K26a memory (link): no page error', [...o.rec.errors, ...c.rec.errors].slice(0, 3).join(' '));
  await c.context.close();
}

/** BL885: the Codes table's N on P's codes with its ideal column. */
export async function k26aTables(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== K26a: N on P\'s codes in the Codes table (BL885)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  const t = await codesTsv(page, 'pair:nOnP');
  const st = await page.evaluate(() => ({ source: document.querySelector('[data-testid=inl-codes]')?.dataset.source, ideal: !!document.querySelector('[data-testid=inl-codes-table-sort-inlI]'), chart: document.querySelector('[data-testid=inl-chart]')?.dataset.source }));
  const col = t.head.find((x) => /ideal/i.test(x));
  const vals = col ? t.rows.map((r) => r[col]).filter(Number.isFinite) : [];
  ok(st.source === 'pair:nOnP' && st.ideal && vals.length >= 8 && st.chart === 'pair', 'K26a (BL885): the Codes table shows N on P\'s codes with the INL against N\'s ideal line carried over; the charts keep the pair', `${col}: ${vals.length} codes, max |INL| ${vals.length ? Math.max(...vals.map(Math.abs)).toFixed(4) : '–'}; chart ${st.chart}`);
  await pickChoice(page, 'inl-codes-source', 'pair');
  const back = await until(() => page.evaluate(() => document.querySelector('[data-testid=inl-codes]')?.dataset.source), (v) => v === 'pair', 8000, page);
  ok(!!back, 'K26a (BL885): choosing the pair again shows its differential');
  ok(o.rec.errors.length === 0, 'K26a tables: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL885 (Runs of the pair pooled separately), BL886 (% FS of the measured span). */
export async function k26aResults(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K26a: Runs of the pair pooled separately (BL885), % FS of the measured span (BL886)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  await openSection(page, 'pair');
  await pickChoice(page, 'inl-set-differential', 'pooled');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 100 }).catch(() => {});
  const offered = await chartTab(page, 'runs').catch(() => false);
  const r = offered ? await until(() => chart(page), (c) => c.kind === 'runs' && /N run/.test(c.runLines) && c.marks > 1, 15000, page) : null;
  ok(!!r, 'K26a (BL885): the pair pooled separately offers Runs, each P run less its paired N run overlaid', r ? `${r.runLines} (${r.marks} lines drawn)` : `offered ${offered}`);
  if (r) await shot(page, join(OUT, 'k26a-runs-pooled-light.png'));
  await pickChoice(page, 'inl-set-differential', 'matched').catch(() => {});

  // BL886: no ideal line, % FS.
  await chartTab(page, 'inl');
  await openSection(page, 'linearity');
  await pickChoice(page, 'inl-set-idealUse', 'none');
  await setUnit(page, 'pctfs');
  const sel = await until(() => page.evaluate(() => document.querySelector('[data-testid=inl-chart-unit-wrap]')?.getAttribute('title') ?? ''), (v) => /measured span/.test(v), 10000, page);
  await codesTsv(page, null);
  const head = await page.evaluate(() => document.querySelector('[data-testid=inl-codes-table-sort-inlT]')?.getAttribute('title') ?? '');
  const f = page.locator('[data-testid=inl-set-limit-inl]');
  await f.fill('0.05');
  await f.press('Enter');
  await pickChoice(page, 'inl-set-limit-inl-unit', 'pctfs');
  const tile = await until(() => page.evaluate(() => document.querySelector('[data-testid=inl-head-tile][data-fig=inl]')?.getAttribute('title') ?? ''), (v) => /measured span/.test(v), 10000, page);
  ok(!!sel && /measured span/.test(head) && !!tile, 'K26a (BL886): with no ideal line, % FS says it is of the measured span: the Units select, the Codes table\'s INL head and the headline\'s INL tile', JSON.stringify({ sel, head: head.slice(0, 80), tile: tile?.slice(-80) }));
  // With the ideal line back, the words go.
  await page.click('[data-testid=inl-set-idealUse-reset]');
  const gone = await until(() => page.evaluate(() => ({ title: document.querySelector('[data-testid=inl-chart-unit-wrap]')?.getAttribute('title') ?? '' })), (v) => !/measured span/.test(v.title), 10000, page);
  ok(gone !== null, 'K26a (BL886): with the ideal line back, the Units select no longer says so');
  await setUnit(page, 'lsb').catch(() => {});
  ok(o.rec.errors.length === 0, 'K26a results: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL895: the comparison charts in V, per panel, the per-range limit drawn and named, the export in mV. */
export async function k26aCompare(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K26a: the comparison charts in V or % FS (BL895)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  // Runs: the overlay's largest |run − pooled| in mV is the LSB one × the pooled line's |LSB|.
  await chartTab(page, 'runs');
  const r0 = await until(() => chart(page), (c) => c.kind === 'runs' && c.unit === 'LSB' && Number.isFinite(c.inlMax), 15000, page);
  await setUnit(page, 'v');
  const r1 = await until(() => chart(page), (c) => c.kind === 'runs' && /V$/.test(c.unit), 15000, page);
  const kRuns = r0 && r1 ? Math.abs(r0.lsbV) * prefixOf(r1.unit) : NaN;
  ok(!!r1 && near(r1.inlMax, r0.inlMax * kRuns, 1e-9), 'K26a (BL895): Runs in V: the overlay\'s numbers are the LSB chart\'s × the pooled line\'s |LSB|', r1 && `${r0.inlMax.toFixed(5)} LSB → ${r1.inlMax.toFixed(5)} ${r1.unit} (|LSB| ${(r0.lsbV * 1e3).toFixed(4)} mV)`);
  // Pair side by side: each panel by its own line's LSB.
  await setUnit(page, 'lsb');
  await chartTab(page, 'pair');
  await chartShow(page, 'side', true);
  const p0 = await until(() => chart(page), (c) => c.kind === 'pair' && c.unit === 'LSB' && c.lineMax.length === 3, 15000, page);
  await setUnit(page, 'v');
  const p1 = await until(() => chart(page), (c) => c.kind === 'pair' && /V$/.test(c.unit) && c.lineK.length === 3, 15000, page);
  await shot(page, join(OUT, 'k26a-pair-volts-light.png'));
  const ratios = p0 && p1 ? p1.lineMax.map((v, i) => v / p0.lineMax[i]) : [];
  ok(!!p1 && p1.panels === 3 && ratios.every((q, i) => near(q, p1.lineK[i], 1e-9)), 'K26a (BL895): Pair side by side in V: each panel\'s numbers are the LSB chart\'s × that panel\'s factor', p1 && `${p1.lines}: × ${p1.lineK.map((k) => k.toFixed(4)).join(', ')} (${p1.unit})`);
  // Each factor is that line's own |LSB| (the Codes table of P, N on P's codes and the pair, in LSB and V).
  // P's log id: the Codes table's source choice (the pair, N on P's codes, then the logs).
  await setUnit(page, 'lsb');
  await codesTsv(page, 'pair');
  const opts = (await choiceOptions(page, 'inl-codes-source')).map((q) => q.value);
  const pId = opts.find((v) => v !== 'pair' && v !== 'pair:nOnP');
  const srcs = { p: pId, n: 'pair:nOnP', diff: 'pair' };
  const tl = {};
  for (const [k, s] of Object.entries(srcs)) tl[k] = await codesTsv(page, s);
  await setUnit(page, 'v');
  const want = {};
  for (const [k, s] of Object.entries(srcs)) want[k] = lsbOf(tl[k], await codesTsv(page, s)) * prefixOf(p1?.unit ?? 'mV');
  await codesTsv(page, 'pair');
  const w3 = [want.p, want.n, want.diff];
  ok(!!p1 && w3.every((q, i) => near(q, p1.lineK[i], 1e-6)), 'K26a (BL895): those factors are P\'s, N on P\'s codes\' and the differential\'s own |LSB| (from the Codes table)', `${w3.map((q) => q.toFixed(4)).join(', ')} mV vs ${p1?.lineK.map((q) => q.toFixed(4)).join(', ')}`);

  // A limit per code range: drawn on Logs and named on screen, also on INL.
  await openSection(page, 'linearity');
  const more = page.locator('[data-testid=inl-limits-more]');
  if (!(await more.evaluate((e) => e.open).catch(() => true))) await more.locator('summary').click();
  await pickChoice(page, 'inl-set-limit-inl-form', 'ranges');
  const rows = page.locator('[data-testid=inl-set-limit-inl-rows]');
  await rows.fill('0-31 0.5\n32-63 1');
  await rows.press('Tab');
  await chartTab(page, 'logs');
  const l1 = await until(() => chart(page), (c) => c.kind === 'logs' && /per code range/.test(c.limitName), 15000, page);
  await shot(page, join(OUT, 'k26a-logs-limit-light.png'));
  await chartTab(page, 'inl');
  const i1 = await until(() => chart(page), (c) => c.kind === 'inl' && c.legend.some((x) => /per code range/.test(x)), 15000, page);
  ok(!!l1 && !!i1, 'K26a (BL895): a limit per code range is drawn on Logs and named on screen there and on INL', JSON.stringify({ logs: l1?.limitName, inl: i1?.legend.find((x) => /per code range/.test(x)) }));
  // The Export tab's figure of Logs follows the unit.
  await chartTab(page, 'logs');
  await until(() => chart(page), (c) => c.kind === 'logs', 10000, page);
  const svg = text(await grabFigure(page, 'inl-chart-export', 'svg'));
  ok(/INL \(mV\)/.test(svg), 'K26a (BL895): the chart\'s figure (SVG) of Logs in V says INL (mV)', `${svg.length} bytes`);
  await setUnit(page, 'lsb').catch(() => {});
  ok(o.rec.errors.length === 0, 'K26a compare: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
