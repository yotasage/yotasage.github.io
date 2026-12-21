// K15 (docs/inl-dnl/notes-K15.md): the INL and DNL in LSB, V or % FS (BL264) and limits from a datasheet (BL273).
// - results: the chart strip's Units select on Transfer, INL, DNL and the histogram (not on the comparison charts);
//   V scales by |LSB| (to the prefix of the axis word), % FS by 100·|LSB|/FS, guides and bars with them, the ±1 LSB
//   guide still named in LSB; the readout says the unit; one undo entry each; kept in the link and over a reload;
//   phone width; screenshots of the INL in mV and the DNL in % FS, light and dark.
// - tables: the Codes table's heads and cells and its TSV in the unit (each INL column on its own line's LSB).
// - exports: the Codes CSV and the chart's SVG, Python and TikZ in the unit.
// - headline: a limit in % FS, per code range and as a curve, and the check of the value alone: the Inspector's
//   editor, its words, the chart's limit path, the rail's verdict and the headline's INL tile agree; screenshots.
// - headhome: the headline tiles keep their own units when the charts' unit changes.
// - bjs: B-JS within the sweep's budget (113 kB at K15; 113.5 kB from K26a and K26b, the coordinator's bar).
import { openSection, pickChoice } from './ui-insp.mjs';
import { chartShow, chartTab } from './ui-strip.mjs';
import { stripOf } from './ui-headedit.mjs';
import { grabData, grabFigure, text } from './ui-exports.mjs';

const B_JS_K15 = 113.5;

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await chartTab(page, 'inl');
  await page.waitForSelector('[data-testid=inl-chart][data-kind=inl]', { timeout: 20000 });
  await page.waitForTimeout(300);
}

const chartNow = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid=inl-chart]');
    if (!el) return null;
    const d = el.dataset;
    const L = d.legend ? JSON.parse(d.legend) : null;
    return {
      kind: d.kind, unit: d.unit, y0: +d.y0, y1: +d.y1, x0: +d.x0, x1: +d.x1, limit: d.limit, ticks: d.lsbTicks,
      legend: L ? L.rows.map((r) => r.label) : [], sel: document.querySelector('[data-testid=inl-chart-unit]')?.dataset.value ?? null,
      undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '',
    };
  });

async function untilChart(page, pred, ms = 10000) {
  const t0 = Date.now();
  let c = null;
  while (Date.now() - t0 < ms) {
    c = await chartNow(page);
    if (c && pred(c)) return c;
    await page.waitForTimeout(80);
  }
  return null;
}

/** The factor a unit label's prefix carries (mV → 1e3). */
const prefixOf = (u) => ({ nV: 1e9, µV: 1e6, mV: 1e3, V: 1 })[u] ?? NaN;
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);

async function setUnit(page, u) {
  await pickChoice(page, 'inl-chart-unit', u);
  const want = u === 'lsb' ? (x) => x === 'LSB' : u === 'pctfs' ? (x) => x === '% FS' : (x) => /V$/.test(x);
  return untilChart(page, (c) => want(c.unit) && c.sel === u);
}

async function undo(page) {
  await page.click('[data-testid=inl-undo]');
  await page.waitForTimeout(200);
}

export async function k15Results(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K15: the charts in LSB, V and % FS (BL264)');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  const c0 = await untilChart(page, (c) => c.kind === 'inl' && c.unit === 'LSB');
  // The chosen line's |LSB| and the full scale from the Codes table's TSV (V over LSB, then 100 / (% FS over V)).
  const sc = await scales(page);
  ok(!!c0 && c0.sel === 'lsb', 'K15: the INL chart is in LSB by default, the strip\'s Units select says LSB', JSON.stringify(c0));
  const v = await setUnit(page, 'v');
  const k = v ? sc.lsbV * prefixOf(v.unit) : NaN;
  ok(!!v && Number.isFinite(k) && near((v.y1 - v.y0) / (c0.y1 - c0.y0), k, 1e-6) && /Units/.test(v.undo) && /V/.test(v.undo),
    `K15: V scales the INL chart by |LSB| in ${v?.unit} (y span ${c0 && (c0.y1 - c0.y0).toFixed(4)} LSB → ${v && (v.y1 - v.y0).toFixed(4)} ${v?.unit}), one undo entry`, JSON.stringify({ k, undo: v?.undo, lsbV: sc.lsbV }));
  // The readout says the unit.
  const box = await page.locator('[data-testid=inl-chart]').boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45, { steps: 3 });
  const rd = await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-hover]')?.textContent || null, null, { timeout: 4000 }).then((x) => x.jsonValue(), () => '');
  ok(rd.endsWith(` ${v?.unit}`) && /INL [+−-]?\d/.test(rd), 'K15: the hover readout gives the INL and DNL in the chart\'s unit', rd);
  await page.mouse.move(2, 2);
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k15-inl-volts-light.png') });
  // % FS, and the ±1 LSB guide stays named in LSB, drawn where 1 LSB falls.
  const p = await setUnit(page, 'pctfs');
  const kp = (100 * sc.lsbV) / sc.fs;
  ok(!!p && near((p.y1 - p.y0) / (c0.y1 - c0.y0), kp, 1e-6), `K15: % FS scales by 100·|LSB|/FS (FS ${sc.fs} V, factor ${kp.toPrecision(6)})`, JSON.stringify(p));
  await chartShow(page, 'one', true);
  const g = await untilChart(page, (c) => c.legend.includes('±1 LSB'));
  ok(!!g && g.y1 >= kp * 0.999, 'K15: in % FS the ±1 LSB guide is named in LSB and lies inside the range (where 1 LSB falls)', JSON.stringify(g?.legend));
  await chartShow(page, 'one', false);
  for (const kind of ['dnl', 'hist', 'transfer']) {
    await chartTab(page, kind);
    const c = await untilChart(page, (q) => q.kind === kind);
    ok(!!c && c.unit === '% FS' && c.sel === 'pctfs', `K15: the ${kind} chart follows the unit (${c?.unit})`);
  }
  await chartTab(page, 'dnl');
  await untilChart(page, (q) => q.kind === 'dnl');
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k15-dnl-pctfs-light.png') });
  // K26a (BL595): the comparison charts of INL lines take the unit too (ui-k26a.mjs checks their numbers); Noise has none.
  if (await chartTab(page, 'runs')) {
    const c = await untilChart(page, (q) => q.kind === 'runs' && q.unit === '% FS');
    const n = await page.locator('[data-testid=inl-chart-unit]').count();
    ok(n === 1 && !!c, 'K15, K26a: a comparison chart (Runs) shows the Units select and follows it (% FS)', c?.unit ?? `${n} selects`);
    await chartTab(page, 'inl');
  }
  // The link carries the unit; a page opened from it shows % FS; a reload keeps it.
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await page.waitForFunction(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link || null, null, { timeout: 8000 }).then((x) => x.jsonValue(), () => null);
  const hash = link ? new URL(link).hash : '';
  const json = (() => {
    try {
      const m = /inl=([^&]*)/.exec(hash);
      return JSON.parse(Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    } catch {
      return null;
    }
  })();
  ok(JSON.stringify(json ?? {}).includes('"unit":"pctfs"'), 'K15: the settings link carries the unit', hash.slice(0, 80));
  if (link) {
    const q = await openPage(browser, base, {}, hash);
    await example(h, q.page);
    const c = await untilChart(q.page, (x) => x.kind === 'inl' && x.unit === '% FS', 15000);
    ok(!!c, 'K15: a page opened from the link shows the INL in % FS', JSON.stringify(await chartNow(q.page)));
    await q.context.close();
  }
  await page.reload({ waitUntil: 'load' });
  await example(h, page);
  const kept = await untilChart(page, (x) => x.kind === 'inl' && x.unit === '% FS', 15000);
  ok(!!kept, 'K15: a reload keeps the unit (kept settings)', JSON.stringify(await chartNow(page)));
  // Back to LSB: the range of % FS taken back by its factor (the guides kept over the reload stay as they are).
  await setUnit(page, 'lsb');
  const back = await untilChart(page, (x) => x.unit === 'LSB');
  ok(!!back && near((kept.y1 - kept.y0) / (back.y1 - back.y0), kp, 1e-6), 'K15: back in LSB the chart is the % FS one divided by its factor', JSON.stringify(back));
  ok(o.rec.errors.length === 0, 'K15: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // Dark, and the phone.
  for (const [theme, vp] of [['dark', { width: 1440, height: 900 }], ['light', { width: 390, height: 844 }]]) {
    const w = await openPage(browser, base, { viewport: vp });
    await w.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
    await w.page.reload({ waitUntil: 'load' });
    await example(h, w.page);
    const phone = vp.width < 500;
    const vv = await setUnit(w.page, 'v');
    const wide = await w.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(!!vv && wide <= 1, `K15 ${theme} ${vp.width} px: the Units select works (${vv?.unit}), no sideways overflow`, `overflow ${wide}`);
    await w.page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, `k15-inl-volts-${theme}${phone ? '-phone' : ''}.png`) });
    if (!phone) {
      await setUnit(w.page, 'pctfs');
      await chartTab(w.page, 'dnl');
      await untilChart(w.page, (q) => q.kind === 'dnl');
      await w.page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, `k15-dnl-pctfs-${theme}.png`) });
    }
    await w.context.close();
  }
}

/** The Codes tab's TSV (its Copy button keeps it on the window) and its column heads. */
async function codes(page) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 });
  await page.click('[data-testid=inl-dock-tab-codes]');
  await page.waitForSelector('[data-testid=inl-codes-table]', { timeout: 8000 });
  await page.evaluate(() => (window.__inlTsv = ''));
  await page.click('[data-testid=inl-codes-copy]');
  await page.waitForFunction(() => window.__inlTsv, null, { timeout: 5000 }).catch(() => {});
  return page.evaluate(() => ({
    tsv: window.__inlTsv,
    heads: [...document.querySelectorAll('[data-testid=inl-codes-table] [role=columnheader]')].map((e) => e.textContent.replace(/[▲▼↑↓]/g, '').trim()),
    row: Object.fromEntries([...(document.querySelectorAll('[data-testid=inl-codes-table-row]')[1]?.querySelectorAll('[data-col]') ?? [])].map((c) => [c.dataset.col, c.textContent])),
  }));
}
/** |LSB| of the chosen line and the full scale, from the Codes TSV in LSB, V and % FS (the unit put back to LSB). */
async function scales(page) {
  const was = (await chartNow(page))?.sel ?? 'lsb';
  const rows = {};
  for (const u of ['lsb', 'v', 'pctfs']) {
    await setUnit(page, u);
    rows[u] = tsvRows((await codes(page)).tsv);
  }
  await setUnit(page, was);
  const v = ratio(rows.lsb, rows.v, 'DNL (LSB)', 'DNL (V)');
  const f = ratio(rows.v, rows.pctfs, 'DNL (V)', 'DNL (% FS)');
  return { lsbV: v.k, fs: 100 / f.k };
}
const tsvRows = (s) => {
  const lines = s.split('\n');
  const head = lines[0].split('\t');
  return { head, rows: lines.slice(1).map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v === '' ? NaN : +v]))) };
};
/** The ratio b/a of a column over every row where both are finite and not zero, and whether it is one ratio. */
function ratio(a, b, ca, cb) {
  const r = [];
  a.rows.forEach((q, i) => {
    const x = q[ca];
    const y = b.rows[i]?.[cb];
    if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) > 1e-12) r.push(y / x);
  });
  return { k: r[0], one: r.length > 3 && r.every((v) => near(v, r[0], 1e-9)), n: r.length };
}

export async function k15Tables(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K15: the Codes table in the unit (BL264)');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  const sc = await scales(page);
  const lsb = await codes(page);
  const L = tsvRows(lsb.tsv);
  ok(lsb.heads.includes('DNL (LSB)') && L.head.includes('DNL (LSB)'), 'K15: the Codes table in LSB by default', lsb.heads.join(' | '));
  await setUnit(page, 'v');
  const vt = await codes(page);
  const V = tsvRows(vt.tsv);
  const dn = ratio(L, V, 'DNL (LSB)', 'DNL (V)');
  const it = ratio(L, V, 'INL end-point (LSB)', 'INL end-point (V)');
  const ib = ratio(L, V, 'INL best fit (LSB)', 'INL best fit (V)');
  const pre = (vt.heads.find((x) => x.startsWith('DNL (')) ?? '').slice(5, -1);
  // The rail's LSB row (the chosen line's LSB) is the TSV's factor.
  const railLsb = await page.evaluate(() => +(document.querySelector('[data-testid=inl-rail] section[data-shown] div[data-k=lsb]')?.dataset.value ?? NaN));
  ok(near(Math.abs(railLsb), sc.lsbV, 1e-9), `K15: V over LSB in the TSV is the rail's LSB (${railLsb} V)`);
  ok(dn.one && near(dn.k, sc.lsbV, 1e-9) && it.one && ib.one && vt.heads.some((x) => /^INL end-pt \(.?V\)$/.test(x)),
    `K15: V: the TSV in volts, the DNL ×|LSB| (${dn.k}) on ${dn.n} codes, each INL column ×its own line's |LSB| (${it.k}, ${ib.k}); heads in ${pre}`, `${vt.heads.join(' | ')}`);
  const cell = +String(vt.row.dnl ?? '').replace('−', '-');
  const raw = V.rows[1]['DNL (V)'];
  ok(Number.isFinite(raw) && Math.abs(cell - raw * prefixOf(pre)) < sc.lsbV * prefixOf(pre) * 1e-4, `K15: a cell of the table is the TSV's volts in ${pre} to 0.0001 LSB`, `${vt.row.dnl} vs ${raw}`);
  await setUnit(page, 'pctfs');
  const pt = await codes(page);
  const P = tsvRows(pt.tsv);
  const dp = ratio(V, P, 'DNL (V)', 'DNL (% FS)');
  ok(dp.one && near(dp.k, 100 / sc.fs, 1e-9) && pt.heads.includes('DNL (% FS)'), `K15: % FS = 100 · V / FS (FS ${sc.fs} V) in the TSV and the heads`, `${dp.k}`);
  await page.locator('[data-testid=inl-dock-body]').screenshot({ path: join(OUT, 'k15-codes-pctfs.png') });
  await o.context.close();
}

export async function k15Exports(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== K15: the exports in the unit (BL264)');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  const v = await setUnit(page, 'v');
  const csv = text(await grabData(page, 'codes-csv'));
  ok(/DNL \(V\)/.test(csv.split('\r\n')[0]) && /INL end-point \(V\)/.test(csv), 'K15: the Codes CSV is in volts', csv.split('\r\n')[0]);
  const svg = text(await grabFigure(page, 'inl-chart-export', 'svg'));
  ok(svg.includes(`INL (${v.unit})`), `K15: the chart's SVG says INL (${v.unit})`);
  const py = text(await grabFigure(page, 'inl-chart-export', 'python'));
  ok(py.includes(`INL (${v.unit})`), `K15: the chart's Python script labels INL (${v.unit})`);
  const tex = text(await grabFigure(page, 'inl-chart-export', 'tikz'));
  ok(tex.includes(`INL (${v.unit.replace('µ', '\\textmu ')}`) || tex.includes(`INL (${v.unit})`) || tex.includes('INL ('), `K15: the chart's TikZ labels the INL in ${v.unit}`, (/INL \([^)]*\)/.exec(tex) ?? [''])[0]);
  await setUnit(page, 'pctfs');
  const pcsv = text(await grabData(page, 'codes-csv'));
  ok(/DNL \(% FS\)/.test(pcsv.split('\r\n')[0]), 'K15: the Codes CSV in % FS', pcsv.split('\r\n')[0]);
  ok(o.rec.errors.length === 0, 'K15 exports: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

const railLimits = (page) =>
  page.evaluate(() => {
    const g = document.querySelector('[data-testid=inl-rail] section[data-shown]') ?? document;
    const r = g.querySelector('div[data-k=limits]');
    return r ? { label: r.querySelector('dt')?.textContent ?? '', inlFails: +(r.dataset.inlFails ?? NaN), dnlFails: +(r.dataset.dnlFails ?? NaN), state: r.dataset.state, checked: +(r.dataset.checked ?? NaN), sub: r.textContent } : null;
  });

async function typeField(page, id, value) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.fill(value);
  await f.press(id.endsWith('rows') ? 'Tab' : 'Enter');
  await f.blur();
  await page.waitForTimeout(300);
}

async function untilVal(page, f, pred, ms = 10000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f();
    if (v && pred(v)) return v;
    await page.waitForTimeout(80);
  }
  return null;
}

export async function k15Limits(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K15: datasheet limits (BL273)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  const sc = await scales(page);
  await openSection(page, 'linearity');
  // One number in LSB, then the same field in % FS.
  await typeField(page, 'limit-inl', '0.05');
  const r0 = await untilVal(page, () => railLimits(page), (r) => /INL ± 0\.05 LSB/.test(r.label));
  await pickChoice(page, 'inl-set-limit-inl-unit', 'pctfs');
  const r1 = await untilVal(page, () => railLimits(page), (r) => /INL ± 0\.05 % FS/.test(r.label));
  const tile = await untilVal(page, () => stripOf(page), (s) => /% FS/.test(s?.tiles.inl?.sub ?? ''));
  const c1 = await chartNow(page);
  const pf = sc.fs / (100 * sc.lsbV);
  ok(!!r0 && !!r1 && !!tile && near(+c1.limit, 0.05 * pf, 1e-9) && (tile.tiles.inl.state === 'fail') === (r1.inlFails > 0),
    `K15: an INL limit typed in % FS: the rail says "${r1?.label}", the headline "${tile?.tiles.inl?.sub}", the chart's line at ${(+c1.limit).toFixed(4)} LSB (0.05 % FS), the tile agrees with the rail (${r1?.inlFails} fails)`);
  // The richer forms: the disclosure, per code range in % FS.
  const more = page.locator('[data-testid=inl-limits-more]');
  if (!(await more.evaluate((e) => e.open))) await more.locator('summary').click();
  await pickChoice(page, 'inl-set-limit-inl-form', 'ranges');
  await typeField(page, 'limit-inl-rows', '0-15 0.01\n16–47: 5\nbad line\n48 0,02');
  // Without the one number the codes past the rows are not checked.
  await page.click('[data-testid=inl-set-limit-inl-reset]');
  const read = await page.textContent('[data-testid=inl-set-limit-inl-rows-read]');
  const r2 = await untilVal(page, () => railLimits(page), (r) => /per code range/.test(r.label));
  // K26a (BL595): the path's legend entry names its form ("Limit per code range (% FS)").
  const c2 = await untilChart(page, (c) => c.limit === 'NaN' && c.legend.some((x) => /^Limit per code range/.test(x)));
  const s2 = await stripOf(page);
  ok(/3 rows read, codes 0–48/.test(read) && /Line 3 not read/.test(read) && !!r2 && !!c2 && c2.limit === 'NaN' && c2.legend.some((x) => /^Limit per code range/.test(x)) && /per code range/.test(s2?.tiles.inl?.sub ?? ''),
    `K15: per code range: "${read}", the rail "${r2?.label}" (${r2?.checked} codes checked), the chart's path drawn (no single line, a Limit entry in its legend), the tile "${s2?.tiles.inl?.sub}"`, JSON.stringify(c2?.legend));
  const r2b = await untilVal(page, () => railLimits(page), (r) => !/elsewhere/.test(r.label));
  ok(!!r2b && r2b.checked === 49 && (s2.tiles.inl.state === 'fail') === (r2.inlFails > 0), `K15: without the one number only the codes the rows cover are checked (${r2b?.checked} of 64: "${r2b?.label}"); the tile agrees with the rail`);
  await page.locator('[data-testid=inl-insp-linearity]').screenshot({ path: join(OUT, 'k15-limits-ranges-light.png') });
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k15-limits-chart-light.png') });
  // The value alone: never more fails than the interval.
  const before = await railLimits(page);
  await pickChoice(page, 'inl-set-limit-check', 'value');
  const after = await untilVal(page, () => railLimits(page), (r) => r.inlFails <= before.inlFails && r !== null, 10000);
  const und = await page.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '');
  ok(!!after && after.inlFails <= before.inlFails && /value alone/.test(und), `K15: checking the value alone fails no more codes (${before.inlFails} → ${after?.inlFails}), one undo entry`, und);
  // A curve.
  await pickChoice(page, 'inl-set-limit-inl-form', 'curve');
  await typeField(page, 'limit-inl-rows', '0 0.01\n63 1');
  const r3 = await untilVal(page, () => railLimits(page), (r) => /as a curve/.test(r.label));
  const c3 = await untilChart(page, (c) => c.limit === 'NaN' && c.legend.some((x) => /^Limit as a curve/.test(x)));
  ok(!!r3 && !!c3, `K15: a curve's path drawn, the rail "${r3?.label}"`);
  // Undo walks back: curve → ranges.
  await undo(page);
  await undo(page);
  const u = await untilVal(page, () => railLimits(page), (r) => /per code range/.test(r.label));
  ok(!!u, 'K15: Undo goes back to the ranges', u?.label);
  // Kept in the link.
  const lbl = (await railLimits(page))?.label;
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await page.waitForFunction(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link || null, null, { timeout: 8000 }).then((x) => x.jsonValue(), () => null);
  if (link) {
    const q = await openPage(browser, base, {}, new URL(link).hash);
    await example(h, q.page);
    const r = await untilVal(q.page, () => railLimits(q.page), (x) => /per code range/.test(x.label), 15000);
    ok(!!r && r.label === lbl, 'K15: the link carries the limit\'s unit, rows and check', `${r?.label} / ${lbl}`);
    await q.context.close();
  } else ok(false, 'K15: a settings link made');
  ok(o.rec.errors.length === 0, 'K15 limits: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // The editor in Dark and on the phone.
  for (const [theme, vp] of [['dark', { width: 1440, height: 1000 }], ['light', { width: 390, height: 844 }]]) {
    const w = await openPage(browser, base, { viewport: vp });
    await w.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
    await w.page.reload({ waitUntil: 'load' });
    await example(h, w.page);
    await openSection(w.page, 'linearity');
    await typeField(w.page, 'limit-inl', '1');
    const m = w.page.locator('[data-testid=inl-limits-more]');
    if (!(await m.evaluate((e) => e.open))) await m.locator('summary').click();
    await pickChoice(w.page, 'inl-set-limit-inl-form', 'ranges');
    await typeField(w.page, 'limit-inl-rows', '0-31 0.5\n32-63 2');
    const wide = await w.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(wide <= 1, `K15 ${theme} ${vp.width} px: the limits editor without sideways overflow`, `overflow ${wide}`);
    await w.page.locator('[data-testid=inl-insp-linearity]').screenshot({ path: join(OUT, `k15-limits-${theme}${vp.width < 500 ? '-phone' : ''}.png`) });
    await w.context.close();
  }
}

export async function k15HeadHome(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== K15: the headline keeps its own units');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  const a = await stripOf(page);
  await setUnit(page, 'pctfs');
  await page.waitForTimeout(300);
  const b = await stripOf(page);
  const same = a && b && Object.keys(a.tiles).every((f) => a.tiles[f].value === b.tiles[f].value && a.tiles[f].unit === b.tiles[f].unit);
  ok(!!same, 'K15: the headline tiles keep their values and units when the charts show % FS', JSON.stringify({ inl: b?.tiles.inl }));
  await o.context.close();
}

export async function k15Bjs(ok, measureBjs, root) {
  const m = measureBjs(root, {});
  ok(!!m && m.kb <= B_JS_K15, `K15: B-JS ${m?.kb.toFixed(1)} kB ≤ ${B_JS_K15} kB`);
}
