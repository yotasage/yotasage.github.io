// Area `drift` of npm run ui (step L12b of docs/inl-dnl/milestones.md): the drift model, the reference, code and
// auxiliary logs on the page. On the linked-logs fixture (`?inlFixture=drift`, lib/inl/synth.ts linkedFixtureParts: D
// with a known o(t) and g(t), R, C, C2, T): "Combine runs: drift model" shows the corrected table with the pooled INL
// faint, the Drift model tab draws o(t) and g(t) with bands at degrees 2 and 1 and the spread falling from hundreds of µV
// to a few; a typed degree is used; R as ratio halves the LSB tile and shows "D ÷ R"; a reference that does not cover the
// readings is an error; C assigns codes 100…131, C2's conflict is warned; T gives the Auxiliary tab with the slope the
// Codes table shows; undo takes each back. On the owner's A0.CSV and B0.CSV (exact paths, skipped with a note when
// absent): the drift model's spread for A is 267 → 113 µV RMS with the honest line, and the chart exports SVG. 390×844
// has no sideways overflow. Called by ui.mjs with its helpers.
import { sourceId, tab as tabOf, waitBox } from './ui-compare.mjs';
import { areaDriftK11 } from './ui-k11.mjs';
import { areaK24b } from './ui-k24b.mjs';
import { chartShow, offered, untilOffered } from './ui-strip.mjs';
import { figureOk, grabFigure, tiles, untilTiles } from './ui-exports.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';

/** The chart tab of `kind` for the source `name`, chosen first (a drift tab is offered only for a source with a model). */
async function tab(page, kind, name) {
  const id = name ? await sourceId(page, name) : null;
  if (id && (await page.locator('[data-testid=inl-chart-source]').count())) await pickChoice(page, 'inl-chart-source', id);
  return tabOf(page, kind, name);
}


const logId = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
const selectLog = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.querySelector('[data-testid=inl-log-name]')?.click(), name);
const idle = (page, ms = 30000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

async function choose(page, id, value) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await pickChoice(page, `inl-set-${id}`, value);
  await page.waitForTimeout(150);
  await idle(page);
}

async function undo(page) {
  await page.click('[data-testid=inl-undo]');
  await page.waitForTimeout(150);
  await idle(page);
}

const volts = (text) => {
  const m = /([−-]?\d+(?:\.\d+)?)\s*(µV|mV|V)/.exec(text ?? '');
  return m ? Number(m[1].replace('−', '-')) * { µV: 1e-6, mV: 1e-3, V: 1 }[m[2]] : NaN;
};

async function untilSel(page, sel, present, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const n = await page.locator(sel).count();
    if ((n > 0) === present) return true;
    await page.waitForTimeout(80);
  }
  return false;
}

async function synth(h, browser, base) {
  const { ok, openPage } = h;
  const o = await openPage(browser, base, {}, '?inlFixture=drift');
  const page = o.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  await idle(page, 60000);
  const ids = { R: await logId(page, 'R'), C: await logId(page, 'C'), C2: await logId(page, 'C2'), T: await logId(page, 'T') };
  await selectLog(page, 'D');
  await openSection(page, 'linearity');
  const t0 = await untilTiles(page, 'D', (t) => !!t.lsb);
  const lsb0 = volts(t0.t?.lsb?.text);
  ok(t0.ok && Math.abs(lsb0 - 0.02) < 0.002, 'fixture D: analysed, LSB about 20 mV', t0.t?.lsb?.text);

  // Combine runs: drift model.
  await choose(page, 'combine', 'drift');
  ok(await untilSel(page, '[data-testid=inl-summary-log][data-name=D] [data-testid=inl-summary-drift]', true), 'fixture D: "Combine runs: drift model" marks the summary as drift-corrected');
  let r = await tab(page, 'model', 'D');
  ok(r.ok && r.c.od === '2' && r.c.gd === '1' && r.c.bands === '2' && r.c.runs === '4', 'fixture D: the Drift model tab draws o(t) and g(t) with their bands at the cross-validated degrees 2 and 1, the 4 runs marked', r.c && `o ${r.c.od}, g ${r.c.gd}, bands ${r.c.bands}, runs ${r.c.runs}; ${r.c.note}`);
  const sb = +r.c?.spreadBefore;
  const sa = +r.c?.spreadAfter;
  ok(sb > 300e-6 && sa < 5e-6 && /→/.test(r.c?.note ?? '') && !/remains/.test(r.c?.note ?? ''), 'fixture D: the caption gives the run-to-run spread falling from hundreds of µV to a few, without the "remains" line', `${(sb * 1e6).toFixed(1)} → ${(sa * 1e6).toFixed(2)} µV; ${r.c?.note}`);
  r = await tab(page, 'inl', 'D');
  r = await waitBox(page, (c) => c.kind === 'inl' && c.driftShown === 'true' && +c.compared > 0);
  ok(r.ok && r.c.driftShown === 'true' && +r.c.compared > 20, 'fixture D: the INL chart shows the corrected INL with the pooled one faint', r.c && `driftShown ${r.c.driftShown}, compared ${r.c.compared}`);
  // A typed degree, then undo to automatic.
  await openSection(page, 'drift');
  const f = page.locator('[data-testid=inl-set-drift-offsetDegree]');
  await f.scrollIntoViewIfNeeded();
  await f.fill('1');
  await f.press('Enter');
  await idle(page);
  r = await tab(page, 'model', 'D');
  r = await waitBox(page, (c) => c.kind === 'model' && c.od === '1');
  ok(r.ok, 'fixture D: a typed offset degree 1 is used', r.c && `o ${r.c.od}, g ${r.c.gd}`);
  await undo(page);
  r = await waitBox(page, (c) => c.kind === 'model' && c.od === '2');
  ok(r.ok, 'fixture D: undo takes the degree back to automatic (2)', r.c?.od);
  await undo(page);
  ok(await untilSel(page, '[data-testid=inl-summary-log][data-name=D] [data-testid=inl-summary-drift]', false), 'fixture D: undo takes the pooled table back');
  r = await tab(page, 'inl', 'D');
  await chartShow(page, 'afterdrift');
  r = await waitBox(page, (c) => +c.compared > 20 && c.driftShown === 'false');
  ok(r.ok, 'fixture D: with the pooled table, "After drift correction" draws the corrected INL faint', r.c && `compared ${r.c.compared}`);
  await chartShow(page, 'afterdrift');

  // Reference R as ratio.
  await openSection(page, 'links');
  await choose(page, 'link-reference', ids.R);
  const tr = await untilTiles(page, 'D', (t) => Math.abs(volts(t.lsb?.text) / lsb0 - 0.5) < 0.002);
  const chip = await page.locator('[data-testid=inl-summary-log][data-name=D] [data-testid=inl-summary-chip]').textContent().catch(() => null);
  ok(tr.ok && chip === 'D ÷ R', 'fixture D: R as reference (ratio) halves the LSB tile and the summary says "D ÷ R"', `${t0.t?.lsb?.text} → ${tr.t?.lsb?.text}; chip ${chip}`);
  const off = page.locator('[data-testid=inl-set-link-offset]');
  await off.fill('100000');
  await off.press('Enter');
  ok(await untilSel(page, '[data-testid=inl-link-error]', true), 'fixture D: a reference clock that leaves the readings uncovered is an error naming them', await page.locator('[data-testid=inl-link-error]').textContent().catch(() => null));
  await undo(page);
  await undo(page);
  const tu = await untilTiles(page, 'D', (t) => Math.abs(volts(t.lsb?.text) / lsb0 - 1) < 1e-6);
  ok(tu.ok && !(await page.locator('[data-testid=inl-summary-chip]').count()), 'fixture D: undo takes the reference away (LSB and no chip)', tu.t?.lsb?.text);

  // Code logs C (codes + 100) and C2 (a conflict).
  await choose(page, 'link-codeLog', ids.C);
  r = await tab(page, 'inl', 'D');
  r = await waitBox(page, (c) => +c.x0 >= 99);
  const facts = await page.locator('[data-testid=inl-link-code-facts]').textContent().catch(() => '');
  ok(r.ok && +r.c.x1 <= 132 && !(await page.locator('[data-testid=inl-warn][data-kind=codeLog]').count()), 'fixture D: the code log C assigns the codes 100…131 without a conflict', r.c && `x ${r.c.x0}…${r.c.x1}; ${facts}`);
  await choose(page, 'link-codeLog', ids.C2);
  ok(await untilSel(page, '[data-testid=inl-warn][data-kind=codeLog]', true), 'fixture D: the code log C2 has its conflict in the warnings', await page.locator('[data-testid=inl-warn][data-kind=codeLog]').textContent().catch(() => null));
  await undo(page);
  await undo(page);
  r = await waitBox(page, (c) => c.kind !== 'model' && +c.x1 < 50);
  ok(r.ok && !(await page.locator('[data-testid=inl-warn][data-kind=codeLog]').count()), 'fixture D: undo takes the code logs away (codes inferred again)', r.c && `x ${r.c.x0}…${r.c.x1}`);

  // Auxiliary T: level against temperature, the slope in the Codes table.
  await choose(page, 'link-auxiliary', ids.T);
  ok(await untilOffered(page, 'aux', true), 'fixture D: the auxiliary log offers the Auxiliary tab');
  // Pick code 3 in the Codes table (a row in view), then the Auxiliary tab shows that code.
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click('[data-testid=inl-dock-tab-codes]');
  const rowOf = (code) => page.evaluate((code) => {
    const row = [...document.querySelectorAll('[data-testid=inl-codes] [role=row]')].find((q) => q.querySelector('[data-col=code]')?.textContent === code);
    if (!row) return null;
    return Object.fromEntries([...row.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, c.textContent]));
  }, code);
  await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-codes] [role=row]')].find((q) => q.querySelector('[data-col=code]')?.textContent === '3')?.click());
  r = await tab(page, 'aux', 'D');
  r = await waitBox(page, (c) => c.kind === 'aux' && c.code === '3' && +c.marks > 0);
  ok(r.ok && r.c.line === 'true' && Number.isFinite(+r.c.slope) && +r.c.marks >= 4, 'fixture D: the Auxiliary tab draws the visits of the picked code against T with the fitted line', r.c && `code ${r.c.code}, ${r.c.marks} visits, slope ${r.c.slope} ± ${r.c.slopeU}; ${r.c.note}`);
  const row = await rowOf('3');
  ok(row && row.auxSlope === (+r.c?.slope * 1e6).toFixed(2) && row.auxSlopeU === (+r.c?.slopeU * 1e6).toFixed(2), 'fixture D: the Codes table shows the same slope ± u for that code (µV per unit)', row && `${row.auxSlope} ± ${row.auxSlopeU} vs ${(+r.c?.slope * 1e6).toFixed(2)} ± ${(+r.c?.slopeU * 1e6).toFixed(2)}`);
  await undo(page);
  ok(await untilOffered(page, 'aux', false), 'fixture D: undo takes the auxiliary log away');
  ok(o.rec.errors.length === 0, 'fixture: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

async function owner(h, browser, base, flags) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE owner's logs not found at ${ownerDir}: the owner's checks are skipped`);
    return;
  }
  const o = await openPage(browser, base);
  const page = o.page;
  await dropFiles(page, [
    { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
    { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
  ]);
  await waitSummary(page, { logs: 2 });
  await selectLog(page, 'A');
  await openSection(page, 'linearity');
  await choose(page, 'combine', 'drift');
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
  await tab(page, 'model', 'A');
  const idA = await sourceId(page, 'A');
  // K31: with the default, Automatic, the change per run takes up what a drift cannot; None is the model of drift alone.
  const q = await waitBox(page, (c) => c.kind === 'model' && c.source === idA && +c.marks > 0);
  ok(q.ok && Math.abs(+q.c.spreadBefore * 1e6 - 267) < 1.5 && Math.abs(+q.c.spreadAfter * 1e6 - 16.8) < 0.5 && /bit 5 by 861 µV/.test(q.c.note), 'K31 owner A: by default the change per run is found (bit 5), and the run-to-run spread goes from 267 to 17 µV RMS', q.c?.note);
  await openSection(page, 'drift');
  await choose(page, 'drift-runChange', 'none');
  const r = await waitBox(page, (c) => c.kind === 'model' && c.source === idA && c.od === '4' && /not a smooth/.test(c.note));
  const sb = +r.c?.spreadBefore * 1e6;
  const sa = +r.c?.spreadAfter * 1e6;
  ok(r.ok && Math.abs(sb - 267) < 1.5 && Math.abs(sa - 113) < 1.5 && /267 µV → 113 µV RMS/.test(r.c.note), 'owner A: the drift model\'s caption gives the run-to-run spread 267 → 113 µV RMS as the core computes it', r.c && `${sb.toFixed(1)} → ${sa.toFixed(1)} µV; ${r.c.note}`);
  ok(r.ok && /not a smooth drift/.test(r.c.note) && r.c.od === '4' && r.c.gd === '0' && r.c.bands === '2', 'owner A: degrees 4 and 0 with bands, and the honest line that most of the largest spread remains', r.c && `o ${r.c.od}, g ${r.c.gd}, bands ${r.c.bands}`);
  ok(await untilSel(page, '[data-testid=inl-drift-remains]', true), 'owner A: the Drift model section says the spread mostly remains');
  const d = await grabFigure(page, 'inl-chart-export', 'svg');
  const fo = await figureOk(page, 'svg', d);
  ok(fo.ok, 'owner A: the Drift model chart exports SVG', `${d.name}: ${fo.what}`);
  if (flags.shots) await page.locator('[data-testid=inl-charts]').screenshot({ path: join(h.OUT, 'ui-drift-model.png') });
  const ta = await tiles(page, 'A');
  ok(!!ta?.inl, 'owner A: the tiles show the drift-corrected table', ta?.inl?.text);
  ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

export async function areaDrift(browser, base, flags, h) {
  const { ok, openPage, noOverflow } = h;
  console.log('\n=== area drift');
  await synth(h, browser, base);
  await owner(h, browser, base, flags);

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, '?inlFixture=drift');
  await ph.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-summary-log]').length >= 1, null, { timeout: 60000 }).catch(() => {});
  await idle(ph.page, 60000);
  let fits = false;
  if (await offered(ph.page, 'model')) {
    const q = await tab(ph.page, 'model', 'D');
    const w = await noOverflow(ph.page);
    fits = q.ok && w.sw <= w.w && w.bw <= w.w;
    if (!fits) console.log(`  ${JSON.stringify(w)} ${q.ok}`);
  }
  ok(fits, 'phone 390×844: the Drift model tab draws without sideways overflow');
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K11 (BL268, BL266): the comparison Drift chart's visits, readings, codes and the pair's differential (ui-k11.mjs).
  await areaDriftK11(browser, base, flags, h);
  // K24b (BL292, BL293, BL295, BL296, BL297): the change per run and the linked logs (ui-k24b.mjs).
  await areaK24b(browser, base, flags, h);
}
