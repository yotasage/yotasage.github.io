// Area `overview` of npm run ui (step L6b of docs/inl-dnl/milestones.md): the overview of every log (stacked, one time
// axis) with bands and runs, for the example and the owner's A0.CSV and B0.CSV (read by exact path, skipped with a
// note when absent); a drag sets the range and the summary changes; the flags toggle and a stretch left out change the
// readings used by exactly the core's own counts; undo restores them; a typed range and "Whole log"; hover; fullscreen;
// B-PAN (draw time per frame while zooming and panning a 10M-reading synthetic log made in the core, p95 ≤ 16 ms);
// no sideways overflow at 390×844. Called by ui.mjs with its helpers.

import { areaSweep } from './ui-sweep.mjs';

const B_PAN_MS = 16;

const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN;
};

/** The readings used per log, by name, as the page shows them (the core's mask counts). */
const used = (page) =>
  page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll('[data-testid=inl-ov-used]')].map((u) => [u.dataset.name, { kept: +u.dataset.kept, n: +u.dataset.n, flagged: +u.dataset.flagged, excluded: +u.dataset.excluded, range: +u.dataset.range }])),
  );

/** After an edit: waits until the readings used differ from `prev` (the analysis has answered), then for the summary. */
async function settle(page, waitSummary, prev, ms = 20000) {
  const before = JSON.stringify(prev);
  await page
    .waitForFunction(
      (before) => JSON.stringify(Object.fromEntries([...document.querySelectorAll('[data-testid=inl-ov-used]')].map((u) => [u.dataset.name, { kept: +u.dataset.kept, n: +u.dataset.n, flagged: +u.dataset.flagged, excluded: +u.dataset.excluded, range: +u.dataset.range }]))) !== before,
      before,
      { timeout: ms, polling: 50 },
    )
    .catch(() => {});
  await waitSummary(page, { logs: 2, chip: false });
}

/** Waits until the overview shows `lanes` lanes, each with bands and runs; its dataset, or null. */
/** V1a (D29): the overview is the stage's Sweep tab; chooses it (the tab is there once logs are open). Clicked even
 * when it shows already: before the first result it shows by itself and would give way to the INL chart after. */
export async function showSweep(page, ms = 30000) {
  const tab = '[data-testid=inl-chart-tab-sweep]';
  await page.waitForSelector(tab, { timeout: ms });
  await page.click(tab);
}

export async function waitOverview(page, lanes, ms = 30000) {
  await showSweep(page, ms).catch(() => {});
  try {
    const h = await page.waitForFunction(
      (lanes) => {
        const o = document.querySelector('[data-testid=inl-overview]');
        if (!o || o.dataset.lanes !== String(lanes)) return null;
        const bands = (o.dataset.bands ?? '').split(',').map(Number);
        const runs = (o.dataset.runs ?? '').split(',').map(Number);
        if (bands.length !== lanes || bands.some((b) => !(b > 0)) || runs.some((r) => !(r > 0))) return null;
        if ((o.dataset.kind ?? '').split(',').some((k) => !k)) return null;
        return { ...o.dataset };
      },
      lanes,
      { timeout: ms, polling: 100 },
    );
    return await h.jsonValue();
  } catch {
    return null;
  }
}

/** The canvas box and the overview's plot place, in page pixels. */
async function geometry(page) {
  const box = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
  const d = await page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-overview]').dataset }));
  return { box, plotX: +d.plotX, plotW: +d.plotW, from: +d.from, to: +d.to };
}

async function drag(page, g, a, b, y = 40, shift = false) {
  const x0 = g.box.x + g.plotX + a * g.plotW;
  const x1 = g.box.x + g.plotX + b * g.plotW;
  await page.mouse.move(x0, g.box.y + y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(x0 + ((x1 - x0) * k) / 6, g.box.y + y);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

/** The example or the owner's pair: overview, range, flags, exclusion, undo, typed range, whole log, hover, fullscreen. */
async function edits(h, page, label) {
  const { ok, waitSummary, readout } = h;
  const o = await waitOverview(page, 2);
  ok(o !== null, `${label}: two stacked overviews with bands and runs`, o ? `bands ${o.bands}, runs ${o.runs}, ${o.kind}` : 'timed out');
  if (!o) return;
  const u0 = await used(page);
  const names = Object.keys(u0);
  const sum = (u) => u.kept + u.flagged + u.excluded + u.range;
  ok(names.length === 2 && names.every((n) => sum(u0[n]) <= u0[n].n && u0[n].flagged > 0), `${label}: readings used shown per log, flagged left out by default`, JSON.stringify(u0));
  const r0 = JSON.stringify(await readout(page));

  // A drag sets the range (both logs) and the results change.
  let g = await geometry(page);
  await drag(page, g, 0.25, 0.75);
  await settle(page, waitSummary, u0);
  const u1 = await used(page);
  const r1 = JSON.stringify(await readout(page));
  const from = await page.inputValue('[data-testid=inl-ov-from]');
  ok(names.every((n) => u1[n].range > 0 && u1[n].kept < u0[n].kept && u1[n].kept + u1[n].range + u1[n].flagged + u1[n].excluded === u0[n].kept + u0[n].flagged + u0[n].excluded + u0[n].range), `${label}: a drag sets the range of both logs`, `${names.map((n) => `${n} ${u1[n].kept} kept, ${u1[n].range} outside`).join('; ')}; From ${from}`);
  ok(r1 !== r0 && from !== '', `${label}: the summary changes with the range`);

  // Flags in: every reading left out for its flag comes back, no more and no less.
  await page.click('[data-testid=inl-ov-flags]');
  await settle(page, waitSummary, u1);
  const u2 = await used(page);
  ok(names.every((n) => u2[n].flagged === 0 && u2[n].kept === u1[n].kept + u1[n].flagged), `${label}: letting flagged readings in adds exactly the flagged count`, names.map((n) => `${n} +${u2[n].kept - u1[n].kept} (flagged ${u1[n].flagged})`).join('; '));

  // A stretch left out with Shift+drag on lane A: its readings leave the count exactly.
  g = await geometry(page);
  await drag(page, g, 0.4, 0.5, 40, true);
  await settle(page, waitSummary, u2);
  const u3 = await used(page);
  const [a, b] = names;
  const chips = await page.locator('[data-testid=inl-ov-exclusion]').count();
  ok(u3[a].excluded > 0 && u3[a].kept === u2[a].kept - u3[a].excluded && u3[b].excluded === 0 && u3[b].kept === u2[b].kept && chips === 1, `${label}: Shift+drag leaves a stretch of log ${a} out`, `${u3[a].excluded} readings left out, ${chips} listed`);

  // Hover reads the time, the value, the visit and its code.
  g = await geometry(page);
  await page.mouse.move(g.box.x + g.plotX + 0.6 * g.plotW, g.box.y + 60);
  const tip = await page.locator('[data-testid=inl-overview-tip]').textContent().catch(() => '');
  ok(/\d\d:\d\d:\d\d/.test(tip) && /code|between/.test(tip), `${label}: hover shows time, value, visit and code`, tip.replace(/\n/g, ' | '));
  await page.mouse.move(g.box.x + 2, g.box.y + 2);

  // Undo three times restores the counts and the results.
  for (const prev of [u3, u2, u1]) {
    await page.keyboard.press('Control+z');
    await settle(page, waitSummary, prev);
  }
  const u4 = await used(page);
  ok(JSON.stringify(u4) === JSON.stringify(u0) && JSON.stringify(await readout(page)) === r0, `${label}: undo restores the readings used and the summary`);

  // A typed range, then the whole log again.
  await page.keyboard.press('Control+Shift+z');
  await settle(page, waitSummary, u4);
  const typed = await page.inputValue('[data-testid=inl-ov-to]');
  await page.fill('[data-testid=inl-ov-to]', '');
  await page.press('[data-testid=inl-ov-to]', 'Enter');
  await settle(page, waitSummary, u1);
  const u5 = await used(page);
  await page.click('[data-testid=inl-ov-whole]');
  await settle(page, waitSummary, u5);
  const u6 = await used(page);
  ok(names.every((n) => u5[n].range > 0 && u5[n].range < u1[n].range && u6[n].range === 0 && u6[n].kept === u0[n].kept), `${label}: a cleared To field opens the range to the end, Whole log uses everything`, `To was ${typed}; ${names.map((n) => `${n} ${u1[n].range} → ${u5[n].range} → ${u6[n].range}`).join('; ')}`);
}

/** V6a: the Sweep's toolbar row: how many lines its controls take, how many there are, ids of zoom or traces controls of its own, and the strip's Fit and the Traces tab present. */
const sweepRow = (page) =>
  page.evaluate(() => {
    const row = document.querySelector('[data-testid=inl-overview] [role=toolbar]');
    const kids = row ? [...row.children].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width > 0) : [];
    const tops = [];
    for (const e of kids) {
      const t = Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2);
      if (!tops.some((q) => Math.abs(q - t) <= 6)) tops.push(t);
    }
    const dupes = ['inl-ov-zoom-in', 'inl-ov-zoom-out', 'inl-ov-fit', 'inl-ov-traces'].filter((id) => document.querySelector(`[data-testid=${id}]`));
    if (row?.querySelector('[data-testid=inl-ov-colour]')) dupes.push('inl-ov-colour');
    const strip = !!document.querySelector('[data-testid=inl-view-tools] [data-testid=inl-fit]') && !!document.querySelector('[data-testid=inl-view-tools] [data-testid=inl-chart-traces]') && !!document.querySelector('[data-testid=inl-charts] [data-testid=inl-chart-show]');
    return { lines: tops.length, n: kids.length, whole: document.querySelector('[data-testid=inl-ov-whole]')?.textContent ?? '', w: row ? Math.round(row.getBoundingClientRect().width) : 0, dupes, strip };
  });

export async function areaOverview(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area overview');

  // 1. The example.
  const ex = await openPage(browser, base);
  await ex.page.click('[data-testid=inl-start-example]');
  ok((await waitSummary(ex.page, { logs: 2 })) !== null, 'example: opens');
  await edits(h, ex.page, 'example');
  // V6a: without a pair the Sweep's own row (drag mode, range, flags, fullscreen) stays one line at 1440 and 1280, in
  // EN and NB; band colours, zoom, Show all and the traces are the strip's (Show ▾, Fit, the Traces tab), each in one place.
  for (const [w, lang] of [[1440, 'en'], [1280, 'en'], [1280, 'nb']]) {
    await ex.page.setViewportSize({ width: w, height: 900 });
    if (lang === 'nb') await ex.page.click('[data-testid=inl-lang]');
    await ex.page.waitForTimeout(200);
    const r = await sweepRow(ex.page);
    if (lang === 'nb') await ex.page.click('[data-testid=inl-lang]');
    ok(r.lines === 1 && r.n >= 7 && (lang === 'en') === /Whole/.test(r.whole) && r.dupes.length === 0 && r.strip, `example ${w}×900 ${lang.toUpperCase()} unpaired: the Sweep's row is one line, with no zoom or traces control of its own beside the strip's`, JSON.stringify(r));
    if (w === 1440) await ex.page.screenshot({ path: join(OUT, 'v6a-sweep-unpaired-1440.png'), clip: { x: 0, y: 0, width: 1440, height: 420 } });
  }
  await ex.page.setViewportSize({ width: 1440, height: 900 });
  // Fullscreen: the overview alone between the toolbar and the status line; Escape leaves it.
  await ex.page.click('[data-testid=inl-ov-fullscreen]');
  const fs = await ex.page.evaluate(() => ({ on: document.querySelector('[data-testid=inl-shell]').hasAttribute('data-fullscreen'), logs: !!document.querySelector('[data-testid=inl-logs]')?.offsetParent, h: document.querySelector('[data-testid=inl-overview-canvas]').getBoundingClientRect().height }));
  if (flags.shots) await ex.page.screenshot({ path: join(OUT, 'ui-overview-full.png') });
  await ex.page.keyboard.press('Escape');
  const off = await ex.page.evaluate(() => document.querySelector('[data-testid=inl-shell]').hasAttribute('data-fullscreen'));
  ok(fs.on && !fs.logs && fs.h > 400 && !off, 'fullscreen shows the overview alone; Escape leaves it', JSON.stringify({ ...fs, after: off }));
  ok(ex.rec.outside.length === 0 && ex.rec.errors.length === 0, 'example: no outside request, no page error', [...ex.rec.outside, ...ex.rec.errors].slice(0, 3).join(' '));
  await ex.context.close();

  // 2. The owner's A0.CSV and B0.CSV.
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: skipped`);
  else {
    const o = await openPage(browser, base);
    const t0 = Date.now();
    await dropFiles(o.page, [
      { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
      { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
    ]);
    await waitSummary(o.page, { logs: 2 });
    const ov = await waitOverview(o.page, 2);
    console.log(`  owner: overviews with bands ${Date.now() - t0} ms after the drop`);
    if (flags.shots && ov) await o.page.screenshot({ path: join(OUT, 'ui-overview-owner.png') });
    await edits(h, o.page, 'owner');
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  // 2b. V2b: the pair's differential sweep (ui-sweep.mjs).
  await areaSweep(browser, base, flags, h);

  // 3. B-PAN: a 10M-reading log made in the core; zoom and pan by the wheel with its modifiers.
  const big = await openPage(browser, base.replace(/\/$/, ''), {}, '?inlFixture=10M');
  const ready = await waitOverview(big.page, 1, 120000);
  ok(ready !== null, 'synth 10M: the overview with bands and runs', ready ? `bands ${ready.bands}, runs ${ready.runs}` : 'timed out');
  if (ready) {
    await waitSummary(big.page, { logs: 1, chip: false, ms: 120000 });
    const g = await geometry(big.page);
    await big.page.evaluate(() => {
      window.__inlFrames = [];
      window.__inlReplies = [];
    });
    const y = g.box.y + 80;
    await big.page.mouse.move(g.box.x + g.plotX + g.plotW * 0.5, y);
    const steps = 80;
    const t0 = Date.now();
    let mid = null;
    for (let k = 0; k < steps; k++) {
      if (k === steps / 2) mid = await geometry(big.page);
      const zoom = k < steps / 2 ? k % 4 !== 3 : k % 4 === 3;
      const mod = zoom ? 'Control' : 'Shift';
      await big.page.mouse.move(g.box.x + g.plotX + g.plotW * (0.3 + 0.4 * ((k * 7) % 10) / 10), y);
      await big.page.keyboard.down(mod);
      await big.page.mouse.wheel(0, zoom ? (k < steps / 2 ? -240 : 240) : k % 2 ? 300 : -300);
      await big.page.keyboard.up(mod);
      await big.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    const frames = await big.page.evaluate(() => window.__inlFrames ?? []);
    const replies = await big.page.evaluate(() => window.__inlReplies ?? []);
    const p95 = pct(frames, 0.95);
    console.log(`  B-PAN: ${frames.length} frames over ${steps} wheel steps in ${Date.now() - t0} ms; draw p50 ${pct(frames, 0.5).toFixed(2)} ms, p95 ${p95.toFixed(2)} ms, max ${Math.max(...frames).toFixed(2)} ms; ${replies.length} worker replies p50 ${pct(replies, 0.5).toFixed(1)} ms, p95 ${pct(replies, 0.95).toFixed(1)} ms; view ${((g.to - g.from) / 1000).toFixed(0)} s zoomed to ${((mid.to - mid.from) / 1000).toFixed(1)} s`);
    ok(frames.length >= steps / 2 && p95 <= B_PAN_MS && mid.to - mid.from < (g.to - g.from) / 10, `B-PAN: pan and zoom at 10M, draw p95 ≤ ${B_PAN_MS} ms`, `p95 ${p95.toFixed(2)} ms`);
  }
  ok(big.rec.errors.length === 0, 'synth 10M: no page error', big.rec.errors.slice(0, 3).join(' '));
  await big.context.close();

  // 4. Phone width.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: flags.shots ? 1.6 : 1 });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  const pv = await waitOverview(ph.page, 2);
  const w = await noOverflow(ph.page);
  ok(pv !== null && w.sw <= w.w && w.bw <= w.w, 'phone 390×844: the overview shows and nothing overflows sideways', JSON.stringify(w));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-overview-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
}
