// Area `tables` of npm run ui (step L7b of docs/inl-dnl/milestones.md): the dock's Visits, Runs and Levels tabs, the
// pick (BL252) and the warnings, on the example and on the owner's A0.CSV and B0.CSV (read by exact path, skipped with
// a note when absent). The visits table lists every visit (its count equals the overview's band of that log, both
// from the core's result); leaving a visit out lowers that code's readings used in the Levels tab and changes the
// summary, and undo restores both; a split adds a visit, a merge of its first half takes it away again, and undo
// goes back through both; a run's "counts" box is L7a's runs setting (the Inspector shows the chosen list) and undo
// restores it; every warning chip leads to its place; a click on the overview's band picks a code, shown in the
// overview's marks, the visits table and the summary, and Escape clears it; 390×844 has no sideways overflow with the
// dock sheet open; with a code picked, the arrow keys on the overview step through the codes and Enter opens the
// Visits tab; "Show in overview" zooms to the selected visit. Called by ui.mjs with its helpers.

import { showSweep } from './ui-overview.mjs';
import { openSection } from './ui-insp.mjs';

/** The page as the checks need it. */
const state = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const o = q('[data-testid=inl-overview]');
    const vis = q('[data-testid=inl-visits]');
    const sel = (id) => {
      const r = q(`[data-testid=${id}-row][aria-selected=true]`);
      return r ? { i: +r.dataset.i, cells: Object.fromEntries([...r.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, c.textContent])) } : null;
    };
    const cards = [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].map((c) =>
      Object.fromEntries([...c.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, r.querySelector('dd').textContent])),
    );
    return {
      busy: q('[data-testid=inl-summary]')?.dataset.busy !== 'false',
      bands: (o?.dataset.bands ?? '').split(',').map(Number),
      marks: (o?.dataset.marks ?? '').split(',').map(Number),
      from: +(o?.dataset.from ?? NaN),
      to: +(o?.dataset.to ?? NaN),
      visits: vis ? { log: vis.dataset.log, count: +vis.dataset.count, info: q('[data-testid=inl-visits-info]')?.textContent ?? '' } : null,
      tab: q('[data-testid^=inl-dock-tab-][aria-selected=true]')?.dataset.testid?.slice('inl-dock-tab-'.length) ?? null,
      visitSel: sel('inl-visits-table'),
      levelSel: sel('inl-levels-table'),
      runSel: sel('inl-runs-table'),
      pick: q('[data-testid=inl-pick]')?.dataset.code ?? null,
      warns: [...document.querySelectorAll('[data-testid=inl-warn]')].map((b) => ({ kind: b.dataset.kind, text: b.textContent })),
      summary: JSON.stringify(cards),
      pickRows: cards.map((c) => c.pick ?? null).filter(Boolean),
      undo: q('[data-testid=inl-undo-label]')?.textContent ?? '',
    };
  });

async function until(page, pred, ms = 20000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await state(page);
    if (!s.busy && pred(s)) return { ok: true, s, ms: Date.now() - t0 };
    await page.waitForTimeout(60);
  }
  return { ok: false, s, ms: Date.now() - t0 };
}

async function openDock(page) {
  const shown = await page.locator('[data-testid=inl-dock-body]').count();
  if (!shown) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 });
}

const tab = (page, id) => page.click(`[data-testid=inl-dock-tab-${id}]`);

/** Clicks a rendered row of a table (the k-th in view, after scrolling to `at` of its height) whose cells pass `want`; its index, or −1. */
async function clickRow(page, id, want, k = 4, at = 0) {
  if (at) {
    await page.evaluate(([id, at]) => {
      const box = document.querySelector(`[data-testid=${id}]`);
      box.scrollTop = at * box.scrollHeight;
    }, [id, at]);
    await page.waitForTimeout(150);
  }
  const i = await page.evaluate(([id, wantSrc, k]) => {
    const want = new Function('c', `return (${wantSrc})(c)`);
    const rows = [...document.querySelectorAll(`[data-testid=${id}-row]`)].filter((r) => want(Object.fromEntries([...r.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, c.textContent]))));
    const r = rows[Math.min(k, rows.length - 1)];
    return r ? +r.dataset.i : -1;
  }, [id, want.toString(), k]);
  if (i >= 0) await page.click(`[data-testid=${id}-row][data-i="${i}"]`);
  return i;
}

async function flow(h, page, label) {
  const { ok } = h;
  await showSweep(page);
  await openDock(page);
  await tab(page, 'visits');
  let r = await until(page, (s) => s.visits && s.visits.count > 0);
  const n0 = r.s.visits.count;
  ok(r.ok && r.s.bands.includes(n0), `${label}: the visits table lists every visit of the first log`, `${n0} rows, overview band ${r.s.bands.join('/')}`);

  // Leave out a visit in a run of the dominant dwell class (one that counts): that code's readings used drop by the
  // visit's, the summary changes, undo restores.
  const vi = await clickRow(page, 'inl-visits-table', (c) => (c.role === 'in a run' || c.role === 'i en runde') && c.dwell.includes('★'), 6, 0.5);
  r = await until(page, (s) => s.visitSel?.i === vi && s.pick !== null);
  const v = r.s.visitSel;
  const code = v?.cells.code;
  await tab(page, 'levels');
  r = await until(page, (s) => s.levelSel?.cells.code === code);
  const used0 = +(r.s.levelSel?.cells.readings ?? NaN);
  const sum0 = r.s.summary;
  ok(r.ok && r.s.pickRows.length > 0, `${label}: a row click picks the code in the Levels tab and the summary`, `visit ${vi + 1}, code ${code}, used ${v?.cells.used}; code's readings ${used0}; summary "${r.s.pickRows[0]}"`);
  await tab(page, 'visits');
  await page.click('[data-testid=inl-visit-exclude]');
  r = await until(page, (s) => /: 1/.test(s.visits?.info ?? ''));
  await tab(page, 'levels');
  r = await until(page, (s) => s.levelSel?.cells.code === code && +s.levelSel.cells.readings !== used0);
  const used1 = +(r.s.levelSel?.cells.readings ?? NaN);
  ok(r.ok && used0 - used1 === +v.cells.used && r.s.summary !== sum0, `${label}: leaving the visit out lowers code ${code}'s readings used and changes the summary`, `${used0} → ${used1} (visit ${v.cells.used}); undo "${r.s.undo}"`);
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.levelSel?.cells.code === code && +s.levelSel.cells.readings === used0 && s.summary === sum0);
  ok(r.ok, `${label}: undo uses the visit again (readings and summary as before)`, `${r.s.levelSel?.cells.readings}`);

  // Split the visit at its middle, merge its first half with the second, undo both.
  await tab(page, 'visits');
  await page.click(`[data-testid=inl-visits-table-row][data-i="${vi}"]`);
  await page.click('[data-testid=inl-visit-split]');
  // The overview draws (and writes its bands) in the animation frame after the render that updates the table, so
  // wait for both rather than read the overview one frame early.
  r = await until(page, (s) => s.visits?.count === n0 + 1 && s.bands.includes(n0 + 1));
  ok(r.ok && r.s.bands.includes(n0 + 1), `${label}: a split adds a visit (table and overview)`, `${r.s.visits?.count} rows, band ${r.s.bands[0]}, in ${r.ms} ms; undo "${r.s.undo}"`);
  await page.click(`[data-testid=inl-visits-table-row][data-i="${vi}"]`);
  await page.click('[data-testid=inl-visit-merge]');
  r = await until(page, (s) => s.visits?.count === n0);
  ok(r.ok && /: 2/.test(r.s.visits.info), `${label}: merging the first half with the second takes it away again`, `${r.s.visits?.count} rows; ${r.s.visits?.info}`);
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.visits?.count === n0 + 1);
  const afterOne = r.ok;
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.visits?.count === n0 && !s.visits.info.includes('·'));
  ok(afterOne && r.ok, `${label}: undo goes back through the merge and the split`, `${r.s.visits?.count} rows, "${r.s.visits?.info}"`);

  // A run's "counts" box is L7a's runs setting.
  await openSection(page, 'linearity');
  await tab(page, 'runs');
  const ri = await clickRow(page, 'inl-runs-table', (c) => c.counts === 'yes' || c.counts === 'ja', 0);
  r = await until(page, (s) => s.runSel?.i === ri);
  await page.click('[data-testid=inl-run-counts]');
  r = await until(page, (s) => s.runSel?.i === ri && /no|nei/.test(s.runSel.cells.counts));
  const insp = await page.evaluate((ri) => {
    const sel = document.querySelector('[data-testid=inl-set-runs]');
    const boxes = [...document.querySelectorAll('[data-testid=inl-runs-list] input[type=checkbox]')];
    return { mode: sel?.dataset.value ?? null, boxes: boxes.length, thisOn: boxes[ri]?.checked ?? null };
  }, ri);
  ok(r.ok && insp.mode === 'list' && insp.thisOn === false, `${label}: the runs table's "counts" box sets Linearity › Runs that count`, `run ${ri + 1}: ${r.s.runSel?.cells.counts}; Inspector ${JSON.stringify(insp)}; undo "${r.s.undo}"`);
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.runSel?.i === ri && /yes|ja/.test(s.runSel.cells.counts));
  ok(r.ok, `${label}: undo makes the run count again`);

  // Every warning chip leads to its place.
  const warns = (await state(page)).warns;
  ok(warns.length > 0 || label === 'owner', `${label}: warnings on the status line`, warns.map((w) => w.text).join(' | ') || 'none');
  // K8 (BL437, BL261): the chips that do not fit whole are hidden and counted on "+ n", which opens the dock's Notes
  // tab; Notes lists every warning, each a button to its place.
  const fold = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-testid=inl-warn]')];
    const box = document.querySelector('[data-testid=inl-warnings]')?.getBoundingClientRect();
    const over = all.filter((b) => b.hasAttribute('data-over'));
    const cut = all.filter((b) => !b.hasAttribute('data-over') && box && b.getBoundingClientRect().right > box.right + 0.5).length;
    const more = document.querySelector('[data-testid=inl-warn-more]');
    return { n: all.length, over: over.length, cut, more: more ? +more.dataset.n : 0, hiddenOk: over.every((b) => getComputedStyle(b).visibility === 'hidden') };
  });
  ok(fold.cut === 0 && fold.over === fold.more && fold.hiddenOk, `${label}: no warning chip is cut at the status line's end; those that do not fit are counted on "+ n" (BL437)`, JSON.stringify(fold));
  if (warns.length) {
    await openDock(page);
    if (fold.more) await page.click('[data-testid=inl-warn-more]');
    else await tab(page, 'notes');
    const listed = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-note-warn]')].map((b) => b.textContent));
    const tabNow = (await state(page)).tab;
    ok(tabNow === 'notes' && listed.length === warns.length && warns.every((w, i) => listed[i] === w.text), `${label}: the dock's Notes tab lists every warning as a link${fold.more ? ', opened by "+ n"' : ''} (BL261)`, `tab ${tabNow}, ${listed.length} of ${warns.length}`);
  }
  for (let k = 0; k < warns.length; k++) {
    const before = await state(page);
    const hidden = await page.evaluate((k) => document.querySelectorAll('[data-testid=inl-warn]')[k]?.hasAttribute('data-over'), k);
    if (hidden) {
      await openDock(page);
      await tab(page, 'notes');
      await page.click(`[data-testid=inl-note-warn] >> nth=${k}`);
    } else await page.click(`[data-testid=inl-warn] >> nth=${k}`);
    const w = warns[k];
    r = await until(page, (s) => {
      if (w.kind === 'flagged') return true;
      if (w.kind === 'offSchedule') return s.tab === 'visits' && (s.to - s.from < before.to - before.from);
      const want = w.kind === 'partial' ? 'runs' : 'levels';
      return s.tab === want && (want === 'runs' ? s.runSel !== null : s.levelSel !== null || s.pick !== null);
    }, 8000);
    const where = w.kind === 'flagged'
      ? await page.evaluate(() => {
        const el = document.querySelector('[data-testid=inl-ov-used]');
        const b = el?.getBoundingClientRect();
        return b ? b.top >= 0 && b.bottom <= window.innerHeight : false;
      })
      : true;
    ok(r.ok && where, `${label}: the "${w.text}" chip leads to its place`, `tab ${r.s.tab}, run ${r.s.runSel?.i ?? '–'}, code ${r.s.levelSel?.cells.code ?? r.s.pick ?? '–'}, view ${Math.round((r.s.to - r.s.from) / 1000)} s`);
  }
  await showSweep(page);
  await page.click('[data-testid=inl-fit]');

  // A click on the band picks a code: marked on the overview, selected in the visits table, in the summary; Escape clears.
  await page.keyboard.press('Escape');
  await tab(page, 'visits');
  const box = await page.locator('[data-testid=inl-overview] canvas').boundingBox();
  const plot = await page.evaluate(() => {
    const o = document.querySelector('[data-testid=inl-overview]');
    return { x: +o.dataset.plotX, w: +o.dataset.plotW };
  });
  let picked = null;
  for (const f of [0.5, 0.53, 0.47, 0.56, 0.44, 0.6, 0.4, 0.65, 0.35]) {
    await page.mouse.click(box.x + plot.x + f * plot.w, box.y + box.height * 0.22);
    r = await until(page, (s) => s.pick !== null && s.pick !== '' && s.marks[0] > 0, 1500);
    if (r.ok) {
      picked = r.s;
      break;
    }
  }
  const rowCode = picked?.visitSel?.cells.code;
  ok(!!picked && rowCode === picked.pick && picked.pickRows.length > 0, `${label}: a click on the band picks a code (overview marks, visits table row, summary)`, picked ? `code ${picked.pick}, marks ${picked.marks.join('/')}, row ${picked.visitSel?.i} code ${rowCode}, "${picked.pickRows[0]}"` : 'no visit under the clicks');
  if (picked) {
    await tab(page, 'notes');
    await page.focus('[data-testid=inl-overview-canvas]');
    await page.keyboard.press('ArrowRight');
    r = await until(page, (s) => s.pick !== null && s.pick !== picked.pick, 3000);
    const stepped = r.s.pick;
    await page.keyboard.press('Enter');
    r = await until(page, (s) => s.tab === 'visits' && s.marks[0] > 0, 3000);
    ok(r.ok && stepped !== null, `${label}: ArrowRight on the overview steps to the next code, Enter opens its visits`, `code ${picked.pick} → ${stepped}; tab ${r.s.tab}, marks ${r.s.marks.join('/')}`);
    await page.focus('[data-testid=inl-overview-canvas]');
  }
  await page.keyboard.press('Escape');
  r = await until(page, (s) => s.pick === null && s.marks.every((m) => !m), 3000);
  ok(r.ok, `${label}: Escape clears the pick`);

  // "Show in overview" zooms to the selected visit and its neighbours.
  const span0 = r.s.to - r.s.from;
  await page.click(`[data-testid=inl-visits-table-row] >> nth=3`);
  await page.click('[data-testid=inl-visit-show]');
  r = await until(page, (s) => s.to - s.from < span0 / 4, 5000);
  ok(r.ok, `${label}: "Show in overview" zooms to the selected visit`, `${Math.round(span0 / 1000)} s → ${Math.round((r.s.to - r.s.from) / 1000)} s`);
  await page.click('[data-testid=inl-fit]');
}

export async function areaTables(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area tables');

  const ex = await openPage(browser, base);
  await ex.page.click('[data-testid=inl-start-example]');
  await waitSummary(ex.page, { logs: 2, chip: false });
  await flow(h, ex.page, 'example');
  if (flags.shots) await ex.page.screenshot({ path: join(OUT, 'ui-tables.png') });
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
    await flow(h, o.page, 'owner');
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.click('[data-testid=inl-sheet-dock]');
  await tab(ph.page, 'visits');
  const r = await until(ph.page, (s) => s.visits && s.visits.count > 0, 10000);
  const w = await noOverflow(ph.page);
  const tb = await ph.page.locator('[data-testid=inl-visits-table]').boundingBox();
  ok(r.ok && w.sw <= w.w && w.bw <= w.w && tb && tb.x >= 0 && tb.x + tb.width <= 390.5, 'phone 390×844: the dock sheet with the visits table fits the width (the table scrolls inside)', JSON.stringify({ ...w, table: tb && Math.round(tb.width) }));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-tables-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
}

// K16 (BL260): the state reader and its wait, for ui-k16.mjs.
export { state as tablesState, until as tablesUntil };
