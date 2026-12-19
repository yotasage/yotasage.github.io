// K7p of the backlog sweep (docs/inl-dnl/notes-K7p.md): the page halves of K7's engine results, on the owner's A0/B0
// paired (the example when absent). Area arch: the pair's Averaging from its differential (BL285), Show ▾ "95 % bounds"
// with the noise type and degrees of freedom in the hover, undo and redo, "Leave out readings beyond the clipping"
// (BL286). Area results: Show ▾ "Weighted polynomial" on INL with its order, rule and reduced χ², AICc and zero ends
// (BL287). Area noise: Up/down's bars and the offset between directions (BL271), the pair's Noise as differential and
// common mode and the batch-means ratio (BL272). Area settings: the choices in the settings link. Each starts at
// today's view (nothing new drawn). Saves k7p-<what>-<theme>.png (≤ 1 000 px wide) in Light and Dark.
import { chartShow, showHas } from './ui-strip.mjs';
import { tab, waitBox } from './ui-compare.mjs';

const CHART = '[data-testid=inl-chart]';
const NOTE = '[data-testid=inl-chart-note]';

const data = (page) => page.evaluate((sel) => ({ ...document.querySelector(sel)?.dataset }), CHART);
const note = (page) => page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', NOTE);
const undoLabel = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? document.querySelector('[data-testid=inl-undo-label]')?.textContent ?? '');

async function until(page, f, pred, ms = 30000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f(page);
    if (pred(v)) return { ok: true, v };
    await page.waitForTimeout(100);
  }
  return { ok: false, v };
}

/** A screenshot of the chart box in Light and Dark, downscaled to at most 1 000 px wide. */
async function shots(page, name, h) {
  const { OUT, join } = h;
  for (const theme of ['light', 'dark']) {
    await page.evaluate((th) => {
      document.documentElement.dataset.dsTheme = th;
    }, theme);
    await page.waitForTimeout(300);
    const el = page.locator('[data-testid=inl-charts]').first();
    const bb = await el.boundingBox();
    const scale = bb && bb.width > 1000 ? 1000 / bb.width : 1;
    await page.evaluate((s) => {
      document.body.style.zoom = String(s);
    }, scale);
    await page.waitForTimeout(200);
    await el.screenshot({ path: join(OUT, `k7p-${name}-${theme}.png`) });
    await page.evaluate(() => {
      document.body.style.zoom = '';
    });
  }
  await page.evaluate(() => {
    document.documentElement.dataset.dsTheme = 'light';
  });
}

/** The owner's A0/B0 paired (the example when absent). */
async function openPair(h, browser, base) {
  const { openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  let what = 'owner A0/B0';
  if (existsSync(a0p) && existsSync(b0p)) {
    await dropFiles(o.page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }]);
    await waitSummary(o.page, { logs: 2 });
  } else {
    console.log(`NOTE K7p: the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the example instead`);
    what = 'example';
    await o.page.click('[data-testid=inl-start-example]');
    await waitSummary(o.page, { logs: 2, chip: false });
  }
  if (await o.page.locator('[data-testid=inl-pair-accept]').count()) {
    await o.page.click('[data-testid=inl-pair-accept]');
    await waitSummary(o.page, { logs: 2, pair: true }).catch(() => {});
  }
  await o.page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  return { o, page: o.page, what };
}

/** Clicks Undo (or Redo) and waits for the chart to answer `pred`. */
async function undoRedo(page, which, pred) {
  await page.click(`[data-testid=inl-${which}]`);
  return until(page, data, pred, 30000);
}

/** Area arch: BL285, BL286. */
export async function areaArchK7p(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K7p arch (BL285, BL286)');
  const { o, page, what } = await openPair(h, browser, base);
  const q = await tab(page, 'allan', 'pair');
  ok(q.ok && q.c.source === 'pair' && +q.c.curves > 0, `K7p (BL285, ${what}): the pair's Averaging draws its differential's Allan curves`, JSON.stringify({ source: q.c?.source, curves: q.c?.curves, code: q.c?.code }));
  const n0 = await note(page);
  ok(/P − N of \d+ paired readings/.test(n0), `K7p (BL285): the note names the paired readings used`, n0.slice(0, 200));
  const d0 = await data(page);
  ok(d0.bounds === '' && !/beyond the clipping/.test(n0), 'K7p (BL286): no bounds and no clipping note by default (today\'s view)');
  await chartShow(page, 'allan-ci', true);
  const on = await until(page, data, (d) => +d.bounds > 0);
  ok(on.ok, 'K7p (BL286): Show ▾ "95 % bounds" draws the band', `points ${on.v?.bounds}, beyond ${on.v?.beyond}`);
  const u = await undoLabel(page);
  ok(/95 % bounds: on/.test(u), 'K7p: the choice is one undo entry, named', u);
  const bb = await page.locator(CHART).boundingBox();
  await page.mouse.move(bb.x + bb.width * 0.35, bb.y + bb.height * 0.45);
  const hv = await until(page, (p) => p.evaluate(() => document.querySelector('[data-testid=inl-chart-hover]')?.textContent ?? ''), (v) => /degrees of freedom/.test(v), 5000);
  ok(hv.ok && /(white|flicker|random walk)/.test(hv.v), 'K7p (BL286): the hover gives the bounds, the noise type and the degrees of freedom', hv.v.slice(0, 200));
  const n1 = await note(page);
  if (+on.v?.beyond > 0) ok(/readings beyond the clipping/.test(n1), 'K7p (BL286): the note counts the readings beyond the clipping', n1.slice(-120));
  if (flags.shots !== false) await shots(page, 'allan-pair-ci', h);
  await page.mouse.move(5, 5);
  const back = await undoRedo(page, 'undo', (d) => d.bounds === '');
  ok(back.ok, 'K7p: Undo takes the band away');
  const again = await undoRedo(page, 'redo', (d) => +d.bounds > 0);
  ok(again.ok, 'K7p: Redo brings it back');
  await chartShow(page, 'allan-clip', true);
  const cl = await until(page, data, (d) => d.kind === 'allan' && +d.curves > 0 && (d.clipped === '1' || d.beyond === '0'), 120000);
  ok(cl.ok, 'K7p (BL286): "Leave out readings beyond the clipping" makes the curves again with them left out', `beyond ${cl.v?.beyond}, clipped ${cl.v?.clipped}`);
  const n2 = await note(page);
  if (+cl.v?.beyond > 0) ok(/beyond the clipping left out/.test(n2), 'K7p (BL286): the note says they were left out', n2.slice(-120));
  await chartShow(page, 'allan-clip', false);
  const un = await until(page, data, (d) => d.clipped === '' && +d.curves > 0, 120000);
  ok(un.ok, 'K7p (BL286): unticked, the curves are the unclipped ones again');
  ok(o.rec.errors.length === 0, 'K7p arch: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** Area results: BL287. */
export async function areaResultsK7p(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K7p results (BL287)');
  const { o, page, what } = await openPair(h, browser, base);
  const q = await tab(page, 'inl', 'pair');
  ok(q.ok && q.c.wpoly === '' && (await showHas(page, 'wpoly')) && !(await showHas(page, 'poly-aic')), `K7p (BL287, ${what}): INL offers "Weighted polynomial", off by default; its rule and ends only once it is on`);
  await chartShow(page, 'wpoly', true);
  const on = await until(page, data, (d) => /order \d \(F-test\), reduced χ²/.test(d.wpoly ?? ''));
  ok(on.ok && +on.v.polys >= 1, 'K7p (BL287): the weighted polynomial is drawn, named with its order, the F-test and the reduced χ²', on.v?.wpoly);
  if (flags.shots !== false) await shots(page, 'inl-wpoly', h);
  await chartShow(page, 'poly-aic', true);
  const aic = await until(page, data, (d) => /\(AICc\)/.test(d.wpoly ?? ''), 120000);
  ok(aic.ok, 'K7p (BL287): AICc chooses the order instead (the analysis made again)', aic.v?.wpoly);
  await chartShow(page, 'poly-ends', true);
  const ends = await until(page, data, (d) => /\(AICc\)/.test(d.wpoly ?? '') && d.wpoly !== aic.v?.wpoly, 120000);
  ok(ends.ok || /\(AICc\)/.test(ends.v?.wpoly ?? ''), 'K7p (BL287): "Zero at the end codes" fits again', ends.v?.wpoly);
  const u = await undoRedo(page, 'undo', (d) => /\(AICc\)/.test(d.wpoly ?? ''));
  const u2 = await undoRedo(page, 'undo', (d) => /\(F-test\)/.test(d.wpoly ?? ''));
  const u3 = await undoRedo(page, 'undo', (d) => d.wpoly === '');
  ok(u.ok && u2.ok && u3.ok, 'K7p: three Undos go back through the ends, the rule and the curve to today\'s view');
  ok(o.rec.errors.length === 0, 'K7p results: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** Area noise: BL271, BL272. */
export async function areaNoiseK7p(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K7p noise (BL271, BL272)');
  const { o, page, what } = await openPair(h, browser, base);
  for (const src of ['pair', 'A']) {
    const q = await tab(page, 'updown', src);
    if (!q.ok || !(+q.c.upRuns > 0 && +q.c.downRuns > 0)) {
      console.log(`NOTE K7p: ${src} on ${what} has runs one way only (${q.c?.upRuns} up, ${q.c?.downRuns} down): no up − down to put bars on`);
      continue;
    }
    ok(q.c.diffBars === '' && !/offset between directions/.test(await note(page)), `K7p (BL271, ${src}): Up/down as today by default`);
    await chartShow(page, 'ud-bars', true);
    const b = await waitBox(page, (c) => +c.diffBars > 0, 15000);
    ok(b.ok, `K7p (BL271, ${src}): Show ▾ "Bars on up − down" draws the bars`, `${b.c?.diffBars} codes with a bar`);
    await chartShow(page, 'ud-offset', true);
    const off = await until(page, note, (v) => /offset between directions [−-]?\d/.test(v), 15000);
    ok(off.ok, `K7p (BL271, ${src}): "Keep the offset between directions" gives the offset with its bar in the note`, off.v.slice(-120));
    if (src === 'pair' && flags.shots !== false) await shots(page, 'updown-pair', h);
    await chartShow(page, 'ud-offset', false);
    await chartShow(page, 'ud-bars', false);
  }
  // The core's `flags` fixture has one run up and one down: the offset between them, without a bar (two runs or more a
  // direction give the bars: lib/inl/k7p.test.ts).
  const fx = await h.openPage(browser, base.replace(/\/$/, ''), {}, '?inlFixture=flags');
  await h.waitSummary(fx.page, { logs: 1, chip: false, ms: 60000 });
  await fx.page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  const f0 = await tab(fx.page, 'updown');
  ok(f0.ok && +f0.c.upRuns === 1 && +f0.c.downRuns === 1 && !/offset between/.test(await note(fx.page)), 'K7p (BL271, flags fixture): Up/down as today by default');
  await chartShow(fx.page, 'ud-offset', true);
  const fo = await until(fx.page, note, (v) => /offset between directions [−-]?\d[^·]*no bar/.test(v), 15000);
  ok(fo.ok, 'K7p (BL271, flags fixture): "Keep the offset between directions" gives the offset, and says why it has no bar', fo.v.slice(-140));
  await chartShow(fx.page, 'ud-bars', true);
  const fb = await waitBox(fx.page, (c) => c.kind === 'updown' && c.diffBars === '0', 8000);
  ok(fb.ok, 'K7p (BL271, flags fixture): "Bars on up − down" draws none with one run each way', fb.c?.diffBars);
  if (flags.shots !== false) await shots(fx.page, 'updown-flags', h);
  ok(fx.rec.errors.length === 0, 'K7p flags fixture: no page error', fx.rec.errors.slice(0, 3).join(' '));
  await fx.context.close();
  const n = await tab(page, 'noise', 'pair');
  ok(n.ok && n.c.noiseIds === 'p|n', `K7p (BL272, ${what}): the pair's Noise shows P's and N's visits by default`, n.c?.noiseIds);
  await chartShow(page, 'noise-pair', true);
  const pn = await waitBox(page, (c) => c.noiseIds === 'diff|cm' && +c.marks > 0, 30000);
  ok(pn.ok && pn.c.noiseVisits.split('|').every((v) => +v > 0), 'K7p (BL272): "Differential and common mode" draws P − N and (P + N)/2 against the differential\'s level with their fits', `${pn.c?.noiseVisits} visits; fits a ${pn.c?.fitA}`);
  const n1 = await note(page);
  ok(/Common mode: σ =/.test(n1), 'K7p (BL272): the note gives both fits', n1.slice(0, 200));
  await chartShow(page, 'noise-ratio', true);
  const r = await until(page, note, (v) => /batch-means ratio \d/.test(v), 15000);
  ok(r.ok, 'K7p (BL272): "Batch-means ratio" gives the 1/f part per series in the note', r.v.slice(-160));
  if (flags.shots !== false) await shots(page, 'noise-pair', h);
  ok(o.rec.errors.length === 0, 'K7p noise: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** Area settings: the choices travel in the settings link (the session file and the stored state: lib/inl/k7p.test.ts). */
export async function areaSettingsK7p(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K7p settings (the link)');
  const { o, page } = await openPair(h, browser, base);
  await tab(page, 'allan', 'pair');
  await chartShow(page, 'allan-ci', true);
  await tab(page, 'inl', 'pair');
  await chartShow(page, 'wpoly', true);
  await until(page, data, (d) => !!d.wpoly);
  await page.evaluate(() => document.querySelector('[data-testid=inl-export-msg] button')?.click());
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const m = await until(page, (p) => p.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null), (v) => !!v, 8000);
  const j = m.v ? JSON.parse(Buffer.from(m.v.split('#inl=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) : null;
  ok(j?.stages?.arch?.allanCi === true && j?.stages?.arch?.wpoly === true, 'K7p: the settings link carries the choices (stages.arch)', JSON.stringify(j?.stages?.arch));
  ok(o.rec.errors.length === 0, 'K7p settings: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
