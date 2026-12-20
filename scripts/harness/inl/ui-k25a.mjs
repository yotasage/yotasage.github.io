// K25a (docs/inl-dnl/backlog-sweep.md; BL284, BL298, BL433, BL497), the leftovers of earlier steps on the page:
// - memory (`k25aMemory`, BL284): the value unit (K15's Units select) comes back after a reload, beside the chart tab,
//   guides, dock tab and Inspector section K12 checks.
// - annotate (`k25aAnnotate`, BL433): code markers on Runs, Up/down, Logs and Pair and on the ADC charts: M and a click
//   pin one to a code of a trace, its label says the code and value; the chart button's figure keeps it and its SVG,
//   Python and TikZ draw it; a chart without a code axis (Noise, else Drift model) keeps M off with its reason. Saves
//   k25a-marker-<chart>-<theme>.png (≤ 1 000 px wide).
// - drift (`k25aDrift`, BL298): the Export tab's data row "Drift model: o(t) and g(t)" for the pair and a log (one row
//   per curve point, as many as the chart draws); Show ▾ "P and N beside" on the pair's Drift model draws P's and N's
//   own drift models beside the differential's. Saves k25a-drift-pn-<theme>.png and k25a-drift-pn-narrow.png.
import { writeFileSync } from 'node:fs';
import { chartToTab, grabData, saveSelected, text, toAnalyser } from './ui-exports.mjs';
import { chartShow, chartTab } from './ui-strip.mjs';
import { pickChoice } from './ui-insp.mjs';

const CHART = '[data-testid=inl-chart]';
const ADC = '[data-testid=inl-adc-chart]';

const notesOf = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e?.dataset.notes) return null;
    const r = e.getBoundingClientRect();
    const panels = (e.dataset.viewPanels ?? '').split(';').filter(Boolean).map((s) => {
      const [id, x, y, w, h] = s.split(',');
      return { id, x: +x, y: +y, w: +w, h: +h };
    });
    return { rect: { x: r.left, y: r.top }, panels, N: JSON.parse(e.dataset.notes), traces: e.dataset.markerTraces ?? '', kind: e.dataset.kind ?? '' };
  }, sel);

async function until(page, sel, pred, ms = 6000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await notesOf(page, sel).catch(() => null);
    if (g && pred(g)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}
const markersOf = (g) => (g?.N.notes ?? []).filter((n) => n.kind === 'marker');
const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

async function themed(h, browser, base, theme, query = '') {
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } }, query);
  await o.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
  await o.page.reload({ waitUntil: 'load' });
  await o.page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await o.page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 }).catch(() => {});
  return o;
}

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}

/** A screenshot of the chart area at most 1 000 px wide. */
async function shot(page, sel, file) {
  const r = await page.locator(sel).boundingBox();
  if (!r) return;
  const clip = { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: Math.min(1000, r.width + 16), height: r.height + 16 };
  await page.screenshot({ path: file, clip });
}

/** M and a click at (fx, fy) of the panel `panel` (default the first): the marker placed, or null. */
async function placeMarker(page, sel, fx = 0.5, fy = 0.5, panel = 0) {
  const g = await until(page, sel, (q) => q.panels.length > 0 && q.traces !== '', 15000);
  if (!g) return null;
  const n0 = markersOf(g).length;
  await page.keyboard.press('m');
  const p = g.panels[panel] ?? g.panels[0];
  await page.mouse.click(g.rect.x + p.x + p.w * fx, g.rect.y + p.y + p.h * fy);
  const g2 = await until(page, sel, (q) => markersOf(q).length === n0 + 1);
  await page.keyboard.press('Escape');
  if (!g2) return null;
  const m = markersOf(g2)[n0];
  const box = g2.N.boxes.find((b) => b.id === m.id);
  return { ...m, box, panelId: p.id };
}

/** BL284: the value unit kept over a reload, with the chart tab. */
export async function k25aMemory(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== K25a: the value unit over a reload (BL284)');
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'dnl');
  await page.waitForSelector('[data-testid=inl-chart][data-kind=dnl]', { timeout: 20000 });
  await pickChoice(page, 'inl-chart-unit', 'v');
  const set = await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.unit?.endsWith('V') ?? false, null, { timeout: 10000 }).then(() => true, () => false);
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: 'load' });
  await example(h, page);
  // The chart tab coming back is K12's check (it may open on the Sweep here); the unit is this one's.
  await chartTab(page, 'dnl');
  const back = await page
    .waitForFunction(() => {
      const c = document.querySelector('[data-testid=inl-chart]');
      // The select itself once its part is there, else its stand-in's text (LazyPick.tsx).
      const sel = document.querySelector('[data-testid=inl-chart-unit]')?.dataset.value ?? document.querySelector('[data-testid=inl-chart-unit-wrap]')?.textContent?.trim() ?? null;
      return c?.dataset.kind === 'dnl' && /V$/.test(c.dataset.unit ?? '') && (sel === 'v' || sel === 'V') ? `${c.dataset.kind} ${c.dataset.unit} ${sel}` : null;
    }, null, { timeout: 20000 })
    .then((x) => x.jsonValue(), () => null);
  const now = await page.evaluate(() => ({ kind: document.querySelector('[data-testid=inl-chart]')?.dataset.kind, unit: document.querySelector('[data-testid=inl-chart]')?.dataset.unit, sel: document.querySelector('[data-testid=inl-chart-unit-wrap]')?.textContent }));
  ok(set && !!back, 'K25a (BL284): after a reload the DNL chart comes back in V, the Units select saying V (the kept settings)', back ?? JSON.stringify(now));
  // Back to LSB, so the kept settings of later areas start as before.
  await pickChoice(page, 'inl-chart-unit', 'lsb').catch(() => {});
  await page.waitForTimeout(400);
  ok(o.rec.errors.length === 0, 'K25a memory: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL433: code markers on the More ▾ comparisons with a code axis and on the ADC charts, kept in their exports. */
export async function k25aAnnotate(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K25a: code markers on the More ▾ and ADC charts (BL433)');
  for (const theme of ['light', 'dark']) {
    const o = await themed(h, browser, base, theme);
    const page = o.page;
    await example(h, page);
    const placed = [];
    for (const k of ['runs', 'updown', 'logs', 'pair']) {
      if (!(await chartTab(page, k).catch(() => false))) continue;
      await page.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k, k, { timeout: 15000 }).catch(() => {});
      const m = await placeMarker(page, CHART, 0.45, 0.5);
      placed.push({ k, m });
      if (theme === 'light' && m) {
        // A ring and its label box drawn on its panel.
        ok(Number.isInteger(m.code) && !!m.trace && !!m.box?.rect && m.box.rect.w > 20, `K25a (BL433): ${k}: M and a click pin a marker to a code of a trace, drawn with its label`, `${m.trace} code ${m.code}, label ${m.box?.rect ? m.box.rect.w.toFixed(0) : '–'} px`);
      }
    }
    if (theme === 'light') {
      // Up/down is offered only when a log has runs in both directions (not the example).
      ok(placed.length >= 3 && placed.every((p) => !!p.m), 'K25a (BL433): each of Runs, Up/down, Logs and Pair offered takes a marker', placed.map((p) => `${p.k}:${p.m ? `${p.m.trace}@${p.m.code}` : 'none'}`).join(' '));
      // The Runs marker in its figure: the notes kept, the SVG, Python and TikZ drawing its label.
      await chartTab(page, 'runs');
      const runs = placed.find((p) => p.k === 'runs');
      const fr = await chartToTab(page, 'inl-chart-export');
      const svg = text(await saveSelected(page, 'svg'));
      const py = text(await saveSelected(page, 'python'));
      const tex = text(await saveSelected(page, 'tikz'));
      const png = await saveSelected(page, 'png');
      writeFileSync(join(OUT, 'k25a-marker-runs-export.png'), png.bytes);
      await toAnalyser(page);
      const word = runs?.m ? `code ${runs.m.code}:` : '@@';
      const lsb = new RegExp(`code ${runs?.m?.code}: [-+−]?[\\d.]+(e[-+]?\\d+)? LSB`).test(svg);
      ok(fr.kind === 'runs' && fr.notes >= 1 && lsb && py.includes(word) && tex.includes(word), "K25a (BL433): the Runs chart button's figure keeps the marker; its SVG (code and value in LSB), Python and TikZ draw its label", `${fr.kind}, ${fr.notes} notes, "${word}" svg ${lsb} py ${py.includes(word)} tikz ${tex.includes(word)}`);
      // Pair: its marker in the figure's SVG too (the side layout's panels have their own ids).
      await chartTab(page, 'pair');
      const pair = placed.find((p) => p.k === 'pair');
      const fp = await chartToTab(page, 'inl-chart-export');
      const psvg = text(await saveSelected(page, 'svg'));
      await toAnalyser(page);
      const pw = pair?.m ? `code ${pair.m.code}:` : '@@';
      ok(fp.notes >= 1 && psvg.includes(pw), "K25a (BL433): the Pair chart's figure draws its marker", `${fp.notes} notes, "${pw}" ${psvg.includes(pw)}`);
      // A chart without a code axis: M off with its reason, a click pins nothing.
      const offKind = (await chartTab(page, 'noise').catch(() => false)) ? 'noise' : (await chartTab(page, 'model').catch(() => false)) ? 'model' : null;
      ok(!!offKind, 'K25a (BL433): a chart without a code axis (Noise or Drift model) is offered');
      if (offKind) {
        await page.waitForFunction((k) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === k, offKind, { timeout: 15000 }).catch(() => {});
        await page.click('[data-testid=inl-tool-notes]');
        const mBtn = page.locator('[data-testid=inl-tool-m]');
        const off = await mBtn.isDisabled({ timeout: 3000 }).catch(() => false);
        const title = (await mBtn.getAttribute('title').catch(() => '')) ?? '';
        await page.keyboard.press('Escape');
        ok(off && /no code axis/.test(title) && /Runs, Up\/down, Logs, Pair and the ADC charts/.test(title), `K25a (BL433): on ${offKind} (no code axis) the Marker tool stays off and says where markers go`, title);
      }
    }
    if (theme === 'light') {
      // Up/down on the fixture with runs both ways (ui-k7p.mjs' `flags`).
      const f = await h.openPage(browser, base, {}, '?inlFixture=flags');
      await f.page.waitForSelector('[data-testid=inl-summary][data-busy=false]', { timeout: 60000 }).catch(() => {});
      let um = null;
      if (await chartTab(f.page, 'updown').catch(() => false)) {
        await f.page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'updown', null, { timeout: 20000 }).catch(() => {});
        um = await placeMarker(f.page, CHART, 0.45, 0.5);
      }
      ok(!!um && Number.isInteger(um.code) && !!um.box?.rect, 'K25a (BL433): Up/down (the flags fixture) takes a marker', um ? `${um.trace} code ${um.code}` : 'none');
      await f.context.close();
    }
    // Screenshots of the Runs marker in each theme.
    await chartTab(page, 'runs');
    await page.waitForTimeout(400);
    await shot(page, CHART, join(OUT, `k25a-marker-runs-${theme}.png`));
    ok(o.rec.errors.length === 0, `K25a annotate (${theme}): no page error`, o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();

    // The ADC charts: a marker on the transition levels' INL panel and on the histogram.
    const a = await themed(h, browser, base, theme, '?inlFixture=adc');
    const ap = a.page;
    const v = await ap.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout: 60000 }).then((r) => r.jsonValue(), () => null);
    if (v) await pickChoice(ap, 'inl-chart-source', v).catch(() => {});
    await ap.waitForSelector(ADC, { timeout: 60000 }).catch(() => {});
    const am = await placeMarker(ap, ADC, 0.5, 0.5, 0);
    const akind = await ap.getAttribute(ADC, 'data-kind').catch(() => null);
    let fa = null;
    let asvg = '';
    let apy = '';
    if (am && theme === 'light') {
      fa = await chartToTab(ap, 'inl-adc-export').catch(() => null);
      asvg = fa ? text(await saveSelected(ap, 'svg')) : '';
      apy = fa ? text(await saveSelected(ap, 'python')) : '';
      await toAnalyser(ap);
    }
    await ap.waitForTimeout(400);
    await shot(ap, ADC, join(OUT, `k25a-marker-adc-${theme}.png`));
    if (theme === 'light') {
      const w = am ? `code ${am.code}:` : '@@';
      ok(!!am && !!am.box?.rect && !!fa && fa.notes >= 1 && asvg.includes(w) && apy.includes(w),
        `K25a (BL433): the ADC chart (${akind}) takes a marker; its figure keeps it and its SVG and Python draw "${w}"`, am ? `${am.trace} code ${am.code}, ${fa?.notes} notes` : 'none');
    }
    ok(a.rec.errors.length === 0, `K25a annotate ADC (${theme}): no page error`, a.rec.errors.slice(0, 3).join(' '));
    await a.context.close();
  }
  writeFileSync(join(OUT, 'k25a-annotate.txt'), 'see k25a-marker-*.png\n');
}

const csvRows = (d) => text(d).split(/\r\n/).filter(Boolean).map((l) => l.split(','));

/** BL298: the drift model's CSV and P's and N's drift charts. */
export async function k25aDrift(browser, base, flags, h) {
  const { ok, OUT, join } = h;
  console.log('\n=== K25a: the drift model as CSV, P and N beside (BL298)');
  for (const theme of ['light', 'dark']) {
    const o = await themed(h, browser, base, theme);
    const page = o.page;
    await example(h, page);
    if (!(await chartTab(page, 'model').catch(() => false))) {
      ok(false, 'K25a (BL298): the example offers the Drift model chart');
      await o.context.close();
      return;
    }
    await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'model' && +(document.querySelector('[data-testid=inl-chart]')?.dataset.marks ?? 0) > 0, null, { timeout: 30000 }).catch(() => {});
    const main = await page.evaluate(() => {
      const d = document.querySelector('[data-testid=inl-chart]')?.dataset ?? {};
      return { source: d.source, marks: +(d.marks ?? 0) };
    });
    if (theme === 'light') {
      // The data row: the pair's and a log's drift model, one row per curve point (the chart draws each in o and g).
      const pc = await grabData(page, 'drift-csv');
      const pr = csvRows(pc);
      const head = pr[0]?.join(',') ?? '';
      const okHead = head === 'Time,t - t_ref (h),o (V),u(o) (V),g (V per code),u(g) (V per code)' || head === 'Time (s),t - t_ref (h),o (V),u(o) (V),g (V per code),u(g) (V per code)';
      const n = pr.length - 1;
      const zero = pr.slice(1).some((r) => Math.abs(+r[1]) < 1);
      const finite = pr.slice(1).every((r) => r.slice(1).every((c) => c !== '' && Number.isFinite(+c)));
      ok(main.source === 'pair' && okHead && n >= 2 && 2 * n === main.marks && finite && zero && /_drift_model\.csv$/.test(pc.name ?? ''),
        'K25a (BL298): the data row "Drift model: o(t) and g(t)" saves the pair\'s curve, one row per point the chart draws, every number finite, t_ref inside', `${pc.name}: ${n} rows, chart ${main.marks} marks; ${head}`);
      const logs = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-data-row][data-kind="drift-csv"] [data-testid=inl-xt-data-source]')].length);
      void logs;
    }
    // Show ▾ "P and N beside": three charts, the pair's and P's and N's on their own sources.
    await chartShow(page, 'model-pn', true);
    const pn = await page
      .waitForFunction(() => {
        const row = document.querySelector('[data-testid=inl-drift-pn]');
        if (!row) return null;
        const minis = [...row.querySelectorAll('[data-testid=inl-chart-pn]')].map((e) => ({ source: e.dataset.source, marks: +(e.dataset.marks ?? 0), w: e.clientWidth, h: e.clientHeight }));
        const m = row.querySelector('[data-testid=inl-chart]');
        const names = [...row.querySelectorAll('div')].filter((d) => d.children.length && d.firstElementChild?.tagName === 'SPAN').map((d) => d.textContent.trim());
        return minis.length === 2 && minis.every((q) => q.marks > 0) && m && +m.dataset.marks > 0 ? { minis, main: { source: m.dataset.source, w: m.clientWidth }, names } : null;
      }, null, { timeout: 20000 })
      .then((x) => x.jsonValue(), () => null);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (theme === 'light') {
      ok(!!pn && pn.main.source === 'pair' && pn.minis.every((q) => q.source !== 'pair') && new Set(pn.minis.map((q) => q.source)).size === 2 && pn.minis.every((q) => q.w > 150 && q.h > 150) && wide <= 1,
        'K25a (BL298): Show ▾ "P and N beside" draws P\'s and N\'s own drift models beside the pair\'s, each named', pn ? `${pn.names.join(' | ')}; ${pn.minis.map((q) => `${q.source} ${q.marks} marks ${q.w}×${q.h}`).join(', ')}; main ${pn.main.w} px` : 'none');
      // K26b (BL597): the figure button takes the three as one figure (ui-k26b.mjs checks it further).
      const fr = await chartToTab(page, 'inl-chart-export');
      await toAnalyser(page);
      ok(fr.kind === 'model-pn' && fr.source === 'pair', "K25a (BL298), K26b (BL597): the chart button's figure is the pair's drift model with P and N", `${fr.kind} ${fr.source}`);
    }
    await page.waitForTimeout(400);
    const box = await page.locator('[data-testid=inl-drift-pn]').boundingBox();
    if (box) await page.screenshot({ path: join(OUT, `k25a-drift-pn-${theme}.png`), clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(1000, box.width + 16), height: box.height + 16 } });
    // Off again: the one chart.
    await chartShow(page, 'model-pn', false);
    const off = await page.waitForFunction(() => !document.querySelector('[data-testid=inl-drift-pn]') && !!document.querySelector('[data-testid=inl-chart][data-kind=model]'), null, { timeout: 8000 }).then(() => true, () => false);
    if (theme === 'light') ok(off, 'K25a (BL298): unchecked, the pair\'s drift model alone again');
    ok(o.rec.errors.length === 0, `K25a drift (${theme}): no page error`, o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }
  // A phone: the three over each other, no sideways overflow.
  const n = await h.openPage(browser, base, { viewport: { width: 390, height: 844 } });
  await example(h, n.page);
  if (await chartTab(n.page, 'model').catch(() => false)) {
    await chartShow(n.page, 'model-pn', true).catch(() => {});
    const st = await n.page.waitForFunction(() => {
      const row = document.querySelector('[data-testid=inl-drift-pn]');
      const cs = row ? [...row.children].map((c) => c.getBoundingClientRect()) : [];
      return cs.length === 3 ? { stacked: cs[1].top >= cs[0].bottom - 1 && cs[2].top >= cs[1].bottom - 1, w: Math.round(cs[0].width) } : null;
    }, null, { timeout: 20000 }).then((x) => x.jsonValue(), () => null);
    const wide = await n.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(!!st && st.stacked && wide <= 1, 'K25a (BL298): at 390 px P and N go under the pair\'s chart, no sideways overflow', JSON.stringify(st) + ` overflow ${wide}`);
    const box = await n.page.locator('[data-testid=inl-drift-pn]').boundingBox();
    if (box) await n.page.screenshot({ path: join(OUT, 'k25a-drift-pn-narrow.png'), fullPage: true });
  }
  ok(n.rec.errors.length === 0, 'K25a drift (390 px): no page error', n.rec.errors.slice(0, 3).join(' '));
  await n.context.close();
}
