// Area `compare` of npm run ui (step L8b of docs/inl-dnl/milestones.md): the chart tabs Runs, Drift, Logs and Pair, on
// the example and on the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent). Runs draws a
// line per counted run plus the pooled one and a code × run map (owner: 64 columns, 104 cells, the long visits of
// Checkpoint E); the difference view's largest run-to-run difference equals the core's largest run difference
// (A: 0.92 mV at code 31, notes-CPE.md); Drift for code 31 shows A's 3 visits at their clock times, one per run; Logs
// shows A and B; Pair shows the common mode median −3.0299 V (within 0.1 mV) and three panels side by side; LSB axis
// labels have no SI prefix; the status note is at most two lines at 1440 px; 390×844 has no sideways overflow. Called
// by ui.mjs with its helpers.

import { chartShow, chartTab, stripKinds } from './ui-strip.mjs';

export const box = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid=inl-chart]');
    if (!el) return null;
    const cv = el.querySelector('canvas');
    let ink = 0;
    try {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 30) ink++;
    } catch {
      ink = -1;
    }
    return { ...el.dataset, ink, note: document.querySelector('[data-testid=inl-chart-note]')?.textContent ?? '' };
  });

export async function waitBox(page, pred, ms = 8000) {
  const t0 = Date.now();
  let c = null;
  while (Date.now() - t0 < ms) {
    c = await box(page);
    if (c && pred(c)) return { ok: true, c };
    await page.waitForTimeout(60);
  }
  return { ok: false, c };
}

export const plain = (ticks) => ticks.split('|').filter(Boolean);
const plainOk = (ticks) => plain(ticks).length >= 2 && plain(ticks).every((t) => /^[−-]?\d+(\.\d+)?$/.test(t));

/** The option value of the source named `name` (or the pair). */
export const sourceId = (page, name) =>
  page.evaluate((name) => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].find((o) => (name === 'pair' ? o.value === 'pair' : o.textContent === name))?.value ?? null, name);

export async function tab(page, kind, src) {
  await chartTab(page, kind);
  if (src) {
    const id = await sourceId(page, src);
    if (id) await page.selectOption('[data-testid=inl-chart-source]', id);
  }
  return waitBox(page, (c) => c.kind === kind && (!src || c.source === 'pair' || src !== 'pair') && +c.marks > 0 && c.ink > 150);
}

async function flow(h, page, label, owner) {
  const { ok } = h;
  await page.click('[data-testid=inl-pair-accept]');
  ok((await h.waitSummary(page, { pair: true })) !== null, `${label}: the pair accepted`);
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();

  // The INL chart's LSB ticks (L8a's chart, fixed here) and the status note.
  await chartTab(page, 'inl');
  const inl = await waitBox(page, (c) => c.kind === 'inl' && c.lsbTicks);
  ok(inl.ok && plainOk(inl.c.lsbTicks), `${label}: INL axis labels are plain decimals`, inl.c?.lsbTicks);

  // Drift before any pick: a code is suggested.
  const names = owner ? ['A', 'B'] : await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].slice(1).map((o) => o.textContent));
  let r = await tab(page, 'drift', names[0]);
  ok(r.ok && r.c.driftCode !== '' && +r.c.visits >= 1, `${label}: Drift without a pick suggests the code with the largest spread`, r.c && `code ${r.c.driftCode}, ${r.c.visits} visits; ${r.c.note}`);

  // Runs for the differential, P and N.
  for (const src of ['pair', ...names]) {
    r = await tab(page, 'runs', src);
    const runs = r.c ? plain(r.c.runLines).length : 0;
    ok(r.ok && runs >= 1 && +r.c.marks === runs + 1 && +r.c.rows === runs && +r.c.cells > 0 && +r.c.cells <= +r.c.cols * runs && plainOk(r.c.lsbTicks), `${label} ${src}: Runs draws ${runs} runs and the pooled line, the map ${r.c?.cols} × ${runs} with ${r.c?.cells} cells, plain LSB ticks`, r.c && `${r.c.runLines}; ticks ${r.c.lsbTicks}`);
    if (owner && src !== 'pair') ok(+r.c.cols === 64 && +r.c.cells === 104 && runs === 2, `${label} ${src}: 64 codes × 2 long runs, 104 cells (the long visits)`, `${r.c.cols} × ${runs}, ${r.c.cells}`);
    await chartShow(page, 'diff', true);
    const d = await waitBox(page, (c) => c.kind === 'runs' && c.diffView === 'true' && c.lsbTicks !== '' && c.ink > 150);
    // The core differences each run with the counted run before it: the chart's consecutive differences equal it, and
    // with two runs so does the largest spread at one code.
    const same = d.c && d.c.stepV !== '' && Math.abs(+d.c.stepV - +d.c.runMaxV) < 1e-9 && (runs !== 2 || Math.abs(+d.c.spreadV - +d.c.runMaxV) < 1e-9);
    ok(d.ok && plainOk(d.c.lsbTicks) && (runs < 2 || same), `${label} ${src}: the difference view's largest run-to-run difference equals the core's`, d.c && `run to run ${(+d.c.stepV * 1e3).toFixed(4)} mV, spread ${(+d.c.spreadV * 1e3).toFixed(4)} mV at ${d.c.spreadCode}, core ${(+d.c.runMaxV * 1e3).toFixed(4)} mV; max |run − pooled| ${(+d.c.maxAbs).toFixed(5)} LSB`);
    if (owner && src === 'A') ok(Math.abs(+d.c.spreadV - 0.92e-3) < 0.01e-3 && +d.c.spreadCode === 31, `${label} A: run 2 − run 1 up to 0.92 mV at code 31 (Checkpoint E)`, `${(+d.c.spreadV * 1e3).toFixed(4)} mV at ${d.c.spreadCode}`);
    await chartShow(page, 'diff', false);
  }

  // Drift for code 31 of the first log: Home, then → 31 times on the focused chart.
  r = await tab(page, 'drift', names[0]);
  await page.focus('[data-testid=inl-chart]');
  await page.keyboard.press('Home');
  for (let i = 0; i < 31; i++) await page.keyboard.press('ArrowRight');
  const dr = await waitBox(page, (c) => c.kind === 'drift' && c.driftCode === '31');
  const ms = dr.c ? plain(dr.c.visitMs).map(Number) : [];
  const runsOf = dr.c ? plain(dr.c.visitRuns) : [];
  const pick = await page.evaluate(() => document.querySelector('[data-testid=inl-pick]')?.dataset.code ?? null);
  ok(dr.ok && pick === '31' && ms.length >= 1 && ms.every((t, i) => i === 0 || t > ms[i - 1]), `${label}: Drift follows the pick to code 31 with its visits in time order`, dr.c && `${dr.c.visits} visits at ${ms.map((t) => new Date(t).toISOString().slice(11, 19)).join(', ')}, runs ${runsOf.join(',')}`);
  const inRuns = runsOf.filter((r) => r !== '-1');
  if (owner) ok(inRuns.length === 3 && new Set(inRuns).size === 3, `${label} A: code 31 has 3 visits in runs, one in each (a visit outside every run is drawn faded)`, `${ms.length} visits, runs ${runsOf.join(',')}`);
  // Hover on the middle visit reads its clock time.
  if (ms.length) {
    const c = dr.c;
    const bb = await page.locator('[data-testid=inl-chart]').boundingBox();
    const t = ms[Math.floor(ms.length / 2)];
    await page.mouse.move(bb.x + +c.plotX + ((t - +c.x0) / (+c.x1 - +c.x0)) * +c.plotW, bb.y + bb.height * 0.5, { steps: 3 });
    const hv = await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid=inl-chart-hover]');
      return e && e.dataset.ms ? { ms: +e.dataset.ms, text: e.textContent } : null;
    }, null, { timeout: 4000 }).then((x) => x.jsonValue(), () => null);
    ok(hv && hv.ms === t && /\d\d:\d\d/.test(hv.text), `${label}: hover on a visit reads its clock time and mean`, hv?.text);
  }

  // Logs: every log on one chart; Pair: the common mode and three panels side by side.
  r = await tab(page, 'logs');
  const lines = r.c ? plain(r.c.lines) : [];
  ok(r.ok && names.every((n) => lines.includes(n)) && +r.c.marks === lines.length && plainOk(r.c.lsbTicks), `${label}: Logs shows ${names.join(' and ')} (and the differential) on one INL chart`, lines.join(', '));
  r = await tab(page, 'pair');
  const cm = r.c ? +r.c.cmMedian : NaN;
  ok(r.ok && +r.c.marks === 3 && +r.c.panels === 1 && Number.isFinite(cm), `${label}: Pair overlays P, N on P's codes and the differential, with the common mode`, r.c && `${r.c.lines}; median ${cm.toFixed(6)} V`);
  if (owner) ok(Math.abs(cm + 3.0299) < 1e-4, `${label}: the common mode median is −3.0299 V within 0.1 mV`, `${cm.toFixed(6)} V`);
  await chartShow(page, 'side', true);
  const sd = await waitBox(page, (c) => c.kind === 'pair' && c.panels === '3' && c.ink > 150);
  ok(sd.ok, `${label}: side by side draws three panels`, sd.c?.panels);
  await chartShow(page, 'side', false);
}

export async function areaCompare(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area compare');

  const ex = await openPage(browser, base);
  // The status note: at most two lines at 1440 px, the details on demand.
  const note = await ex.page.evaluate(() => {
    const p = document.querySelector('[data-testid=inl-status-note] p');
    if (!p) return null;
    const lh = parseFloat(getComputedStyle(p).lineHeight);
    return { h: p.getBoundingClientRect().height, lh };
  });
  ok(note && note.h <= 2 * note.lh + 1, 'the status note is at most two lines at 1440 px', JSON.stringify(note));
  await ex.page.click('[data-testid=inl-status-note-more]');
  ok(await ex.page.locator('[data-testid=inl-status-note-detail]').isVisible(), 'the note opens what works on demand');
  await ex.page.click('[data-testid=inl-status-note-more]');
  await ex.page.click('[data-testid=inl-start-example]');
  await waitSummary(ex.page, { logs: 2, chip: false });
  await flow(h, ex.page, 'example', false);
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
    await flow(h, o.page, 'owner', true);
    if (flags.shots) {
      await chartTab(o.page, 'runs');
      await o.page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();
      await o.page.waitForTimeout(300);
      await o.page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'ui-compare.png') });
      await chartTab(o.page, 'drift');
      await o.page.waitForTimeout(300);
      await o.page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'ui-compare-drift.png') });
    }
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  const fits = [];
  const kinds = (await stripKinds(ph.page)).filter((k) => ['runs', 'drift', 'logs', 'pair'].includes(k));
  for (const k of kinds) {
    const r = await tab(ph.page, k);
    const w = await noOverflow(ph.page);
    fits.push(r.ok && w.sw <= w.w && w.bw <= w.w);
  }
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-compare-phone.png') });
  ok(fits.length >= 3 && fits.every(Boolean), `phone 390×844: the comparison tabs (${kinds.join(', ')}) draw without sideways overflow`, fits.join(','));
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K9 (BL269, BL429, BL426): the Runs map's fixed scale and looks, no y wheel on it (ui-k9.mjs; imported here when
  // run, as ui-k9.mjs imports this file's helpers).
  await (await import('./ui-k9.mjs')).areaCompareK9(browser, base, flags, h);
}
