// Area `results` of npm run ui (step L8a of docs/inl-dnl/milestones.md): the summary tiles, the chart tabs and the
// dock's Codes tab, on the example and on the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when
// absent). The tiles' max |DNL| and |INL| with their codes equal the Codes table's (both from the core's result) and,
// for the owner's logs, Checkpoint E's numbers (notes-CPE.md: A −0.207 at 31→32 and −0.106 at 32, B −0.204 and
// −0.108, A − B −0.206 and +0.104 at 31); every chart tab draws (marks > 0, canvas not blank) for the differential,
// P and N; hover at code 32 on the INL chart reads the table's INL; the arrow keys on the focused chart move the pick;
// the Codes TSV has a header row and one line per code; the line kind changes the INL chart and undo restores it;
// 390×844 has no sideways overflow. Called by ui.mjs with its helpers.
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaResultsK11b } from './ui-k11b.mjs';
import { areaResultsK9 } from './ui-k9.mjs';

const KINDS = ['transfer', 'inl', 'dnl', 'hist'];

/** The tiles per group: name → { dnl: { value, code, prev, text }, inl: … }. */
const tiles = (page) =>
  page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll('[data-testid=inl-summary-pair], [data-testid=inl-summary-log]')].map((g) => {
      const get = (k) => {
        const el = g.querySelector(`[data-k=${k}]`);
        return el ? { value: +el.dataset.value, code: +el.dataset.code, prev: +el.dataset.prev, text: el.querySelector('dd').textContent } : null;
      };
      return [g.dataset.testid === 'inl-summary-pair' ? 'pair' : g.dataset.name, { dnl: get('dnl'), inl: get('inl'), rms: get('rms')?.text, runs: get('runs')?.text }];
    })),
  );

const chart = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid=inl-chart]');
    if (!el) return null;
    const cv = el.querySelector('canvas');
    // Pixels that differ from the corner (the background): a drawn chart has many.
    let ink = 0;
    try {
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const [r, g, b] = [d[0], d[1], d[2]];
      for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) > 30) ink++;
    } catch {
      ink = -1;
    }
    const n = (k) => +el.dataset[k];
    return { kind: el.dataset.kind, source: el.dataset.source, line: el.dataset.line, pick: el.dataset.pick, marks: n('marks'), gaps: n('gaps'), items: n('items'), plotX: n('plotX'), plotW: n('plotW'), x0: n('x0'), x1: n('x1'), y0: n('y0'), y1: n('y1'), ink };
  });

async function waitChart(page, pred, ms = 8000) {
  const t0 = Date.now();
  let c = null;
  while (Date.now() - t0 < ms) {
    c = await chart(page);
    if (c && pred(c)) return { ok: true, c };
    await page.waitForTimeout(60);
  }
  return { ok: false, c };
}

/** Moves the pointer over `code` on the chart; the hover readout's data, or null. */
async function hoverCode(page, code) {
  await page.locator('[data-testid=inl-chart]').scrollIntoViewIfNeeded();
  const c = await chart(page);
  const box = await page.locator('[data-testid=inl-chart]').boundingBox();
  const x = box.x + c.plotX + ((code - c.x0) / (c.x1 - c.x0)) * c.plotW;
  await page.mouse.move(x, box.y + box.height * 0.45, { steps: 3 });
  return page.waitForFunction(() => {
    const h = document.querySelector('[data-testid=inl-chart-hover]');
    return h && h.dataset.code ? { code: +h.dataset.code, inl: +h.dataset.inl, dnl: h.dataset.dnl === '' ? null : +h.dataset.dnl, text: h.textContent } : null;
  }, null, { timeout: 4000 }).then((h) => h.jsonValue(), () => null);
}

const pickCode = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-pick]')?.dataset.code ?? null);
const selRow = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-codes-table-row][aria-selected=true]');
    return r ? Object.fromEntries([...r.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, c.textContent])) : null;
  });
const num = (s) => +String(s ?? '').replace('−', '-');

async function flow(h, page, label, expect) {
  const { ok } = h;
  await page.click('[data-testid=inl-pair-accept]');
  const pms = await h.waitSummary(page, { pair: true });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  ok(pms !== null, `${label}: the pair accepted`);
  const tl = await tiles(page);
  const groups = Object.keys(tl);
  ok(groups[0] === 'pair' && groups.length === 3 && groups.every((g) => tl[g].dnl && tl[g].inl), `${label}: tiles for the differential first, then P and N, each with max |DNL| and |INL|`, groups.join(', '));
  console.log(JSON.stringify(tl));
  if (expect) {
    for (const [g, e] of Object.entries(expect)) {
      const t = tl[g];
      const good = t && Math.abs(t.dnl.value - e.dnl) < 6e-4 && t.dnl.prev === e.dnlAt[0] && t.dnl.code === e.dnlAt[1] && Math.abs(t.inl.value - e.inl) < 6e-4 && t.inl.code === e.inlAt;
      ok(good, `${label} ${g}: max |DNL| and |INL| with their codes equal Checkpoint E's`, t ? `DNL ${t.dnl.value.toFixed(4)} at ${t.dnl.prev}→${t.dnl.code}, INL ${t.inl.value.toFixed(4)} at ${t.inl.code}` : 'no tiles');
    }
  }

  // Every chart tab for every source.
  const sources = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].map((o) => o.value));
  ok(sources.length === 3 && sources[0] === 'pair', `${label}: the charts show the differential, P and N`, sources.join(', '));
  const drawn = [];
  for (const src of sources) {
    await page.selectOption('[data-testid=inl-chart-source]', src);
    for (const k of KINDS) {
      await page.click(`[data-testid=inl-chart-tab-${k}]`);
      const r = await waitChart(page, (c) => c.kind === k && c.source === src && c.marks > 0 && c.ink > 200);
      drawn.push(`${src === 'pair' ? 'diff' : 'log'}/${k}:${r.c?.marks}${r.ok ? '' : '✗'}`);
      if (!r.ok) ok(false, `${label}: chart ${k} of ${src} draws`, JSON.stringify(r.c));
    }
  }
  ok(!drawn.some((d) => d.endsWith('✗')), `${label}: every chart tab draws for the differential, P and N (marks > 0, canvas not blank)`, drawn.join(' '));

  // Hover at code 32 on P's INL chart reads the Codes table's INL.
  await page.selectOption('[data-testid=inl-chart-source]', sources[1]);
  await page.click('[data-testid=inl-chart-tab-inl]');
  await waitChart(page, (c) => c.kind === 'inl' && c.source === sources[1] && c.marks > 0);
  const hv = await hoverCode(page, 32);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-pick]')?.dataset.code === '32', null, { timeout: 4000 }).catch(() => {});
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 });
  await page.click('[data-testid=inl-dock-tab-codes]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-codes-table-row][aria-selected=true]'), null, { timeout: 5000 }).catch(() => {});
  const row = await selRow(page);
  const c0 = await chart(page);
  const col = c0.line === 'best' ? 'inlB' : 'inlT';
  ok(hv && hv.code === 32 && row && +row.code === 32 && Math.abs(num(row[col]) - hv.inl) < 6e-5, `${label}: hover at code 32 on the INL chart reads the table's INL, a click picks it`, hv ? `hover ${hv.inl.toFixed(5)}, table ${row?.[col]} (${col}); "${hv.text}"` : 'no hover');

  // The arrow keys on the focused chart move the pick.
  await page.locator('[data-testid=inl-chart]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-pick]')?.dataset.code === '33', null, { timeout: 3000 }).catch(() => {});
  const p1 = await pickCode(page);
  const row1 = await selRow(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-pick]')?.dataset.code === '31', null, { timeout: 3000 }).catch(() => {});
  const p2 = await pickCode(page);
  const c2 = await chart(page);
  ok(p1 === '33' && row1?.code === '33' && p2 === '31' && c2.pick === '31', `${label}: → and ← on the focused chart step the pick (chip, table row, chart)`, `32 → ${p1} (row ${row1?.code}) → ${p2} (chart ${c2.pick})`);

  // The Codes table's TSV: a header row and one line per code.
  await page.click('[data-testid=inl-codes-copy]');
  const tsv = await page.waitForFunction(() => window.__inlTsv ?? null, null, { timeout: 3000 }).then((x) => x.jsonValue(), () => null);
  const lines = (tsv ?? '').split('\n');
  const codes = await page.evaluate(() => +document.querySelector('[data-testid=inl-codes]')?.dataset.count);
  ok(tsv && lines.length === codes + 1 && /^Code\tLevel \(V\)/.test(lines[0]) && lines.slice(1).every((l) => l.split('\t').length === lines[0].split('\t').length), `${label}: Copy as TSV gives a header row with units and one line per code`, `${lines.length} lines for ${codes} codes; "${lines[0].slice(0, 60)}…"`);

  // The tiles' extremes are the table's: P's largest |DNL| and |INL| (end-point line) and their codes.
  const rows = lines.slice(1).map((l) => l.split('	').map(Number));
  const maxBy = (i) => rows.reduce((a, r) => (Number.isFinite(r[i]) && Math.abs(r[i]) > Math.abs(a[i] ?? 0) ? r : a), []);
  const [md, mi] = [maxBy(3), maxBy(5)];
  const pt = tl[groups[1]];
  ok(c0.line === 'terminal' && Math.abs(md[3] - pt.dnl.value) < 1e-9 && md[0] === pt.dnl.code && Math.abs(mi[5] - pt.inl.value) < 1e-9 && mi[0] === pt.inl.code, `${label}: P's tiles equal the Codes table's largest |DNL| and |INL| and their codes`, `table DNL ${md[3]?.toFixed(4)} at ${md[0]}, INL ${mi[5]?.toFixed(4)} at ${mi[0]}`);

  // The line kind changes the INL chart; undo restores it.
  const before = await chart(page);
  await openSection(page, 'linearity');
  await pickChoice(page, 'inl-set-line', 'best');
  const after = await waitChart(page, (c) => c.line === 'best', 10000);
  const hb = await hoverCode(page, 32);
  ok(after.ok && (after.c.y0 !== before.y0 || after.c.y1 !== before.y1) && hb && Math.abs(hb.inl - hv.inl) > 1e-4, `${label}: the best-fit line changes the INL chart`, `${before.line} ${before.y0.toFixed(3)}…${before.y1.toFixed(3)} → ${after.c?.line} ${after.c?.y0.toFixed(3)}…${after.c?.y1.toFixed(3)}; INL at 32 ${hv?.inl.toFixed(4)} → ${hb?.inl.toFixed(4)}`);
  await page.mouse.move(5, 5);
  await page.locator('[data-testid=inl-chart]').focus();
  await page.keyboard.press('Control+z');
  const back = await waitChart(page, (c) => c.line === before.line && c.y0 === before.y0, 10000);
  ok(back.ok, `${label}: undo brings the line and the chart back`);
}

export async function areaResults(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area results');

  const ex = await openPage(browser, base);
  await ex.page.click('[data-testid=inl-start-example]');
  await waitSummary(ex.page, { logs: 2, chip: false });
  await flow(h, ex.page, 'example', null);
  if (flags.shots) await ex.page.screenshot({ path: join(OUT, 'ui-results.png') });
  ok(ex.rec.outside.length === 0 && ex.rec.errors.length === 0, 'example: no outside request, no page error', [...ex.rec.outside, ...ex.rec.errors].slice(0, 3).join(' '));
  await ex.context.close();

  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: skipped`);
  else {
    const o = await openPage(browser, base);
    await dropFiles(o.page, [
      { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
      { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
    ]);
    await waitSummary(o.page, { logs: 2 });
    await flow(h, o.page, 'owner', {
      A: { dnl: -0.207, dnlAt: [31, 32], inl: -0.106, inlAt: 32 },
      B: { dnl: -0.204, dnlAt: [31, 32], inl: -0.108, inlAt: 32 },
      pair: { dnl: -0.206, dnlAt: [31, 32], inl: 0.104, inlAt: 31 },
    });
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.locator('[data-testid=inl-chart]').scrollIntoViewIfNeeded();
  const r = await waitChart(ph.page, (c) => c.marks > 0 && c.ink > 100);
  const w = await noOverflow(ph.page);
  const cb = await ph.page.locator('[data-testid=inl-chart]').boundingBox();
  // V1a (D28, notes-V0 §1): on a phone the figures are in the Results sheet.
  await ph.page.click('[data-testid=inl-sheet-right]');
  await ph.page.locator('[data-testid=inl-summary]').waitFor({ timeout: 5000 }).catch(() => {});
  const tb = await ph.page.locator('[data-testid=inl-summary]').boundingBox();
  ok(r.ok && w.sw <= w.w && w.bw <= w.w && cb && cb.x >= 0 && cb.x + cb.width <= 390.5 && tb && tb.x + tb.width <= 390.5, 'phone 390×844: the chart and the tiles fit the width', JSON.stringify({ ...w, chart: cb && Math.round(cb.width), tiles: tb && Math.round(tb.width) }));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-results-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K11b (BL263, BL267): the crosshair's axis badges, the readout box kept, Runs after each run's fit (ui-k11b.mjs).
  await areaResultsK11b(browser, base, flags, h);
  // K9 (BL290, BL436, BL460, BL425): predicted ticks, P and N Bits, whole-code ticks, zoomed charts (ui-k9.mjs).
  await areaResultsK9(browser, base, flags, h);
  // K7p (BL287): the weighted polynomial on INL (ui-k7p.mjs).
  await (await import('./ui-k7p.mjs')).areaResultsK7p(browser, base, flags, h);
}
