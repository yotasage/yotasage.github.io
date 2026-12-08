// Area `settings` of npm run ui (step L7a of docs/inl-dnl/milestones.md): the stage settings in the Inspector, on the
// example and on the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent). A typed k reruns
// the steps stage and the edge count shown changes; "Automatic" brings it back; the line kind changes the summary; the
// ideal line asks for bits and full scale and, once typed, shows a gain error; undo and redo go through the settings;
// the settling chart draws; the bars switch between the 95 % interval and u; 390×844 has no sideways overflow. Called
// by ui.mjs with its helpers.

/** The steps section's numbers (the selected log's) and the summary as the page shows them. */
const state = (page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-steps-edges]');
    const k = document.querySelector('[data-setting=k]');
    const st = document.querySelector('[data-testid=inl-settling]');
    const rows = [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].map((c) =>
      Object.fromEntries([...c.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, { label: r.querySelector('dt').textContent, value: r.querySelector('dd').textContent, title: r.querySelector('dd').title }])),
    );
    return {
      edges: e ? +e.dataset.n : null, kTyped: k?.dataset.typed ?? null, kAuto: k?.dataset.auto ?? null,
      settling: st ? { drawn: +(st.dataset.drawn ?? 0), lead: +st.dataset.lead, trail: +st.dataset.trail, suggested: st.dataset.suggested } : null,
      undo: document.querySelector('[data-testid=inl-undo-label]')?.textContent ?? '', rows,
    };
  });

/** Waits until `pred(state)` holds and the summary is not busy; the state, or the last one seen. */
async function until(page, pred, ms = 20000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    const busy = await page.evaluate(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false');
    s = await state(page);
    if (!busy && pred(s)) return { ok: true, s, ms: Date.now() - t0 };
    await page.waitForTimeout(60);
  }
  return { ok: false, s, ms: Date.now() - t0 };
}

async function openSection(page, id) {
  const open = await page.evaluate((id) => document.querySelector(`[data-testid=inl-inspector] [data-section=${id}]`)?.open ?? false, id);
  if (!open) await page.click(`[data-testid=inl-inspector] [data-section=${id}] summary`);
}

async function typeSetting(page, id, text) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(text);
  await f.press('Enter');
  // A text field keeps Ctrl+Z for its own text; the page's undo is for everywhere else.
  await f.blur();
}

async function flow(h, page, label, fullScale) {
  const { ok } = h;
  await openSection(page, 'steps');
  let r = await until(page, (s) => s.edges !== null && s.settling?.drawn > 10);
  const s0 = r.s;
  ok(r.ok && s0.kAuto === '8', `${label}: Steps shows the edges, k's automatic value and the settling chart`, `${s0.edges} edges, k auto ${s0.kAuto}, chart ${JSON.stringify(s0.settling)}`);

  // k typed: the steps stage reruns and the edge count follows.
  await typeSetting(page, 'k', '0.5');
  r = await until(page, (s) => s.kTyped === '0.5' && s.edges !== s0.edges);
  ok(r.ok, `${label}: a typed k reruns the steps and shows the new edge count`, `k 0.5: ${r.s.edges} edges (was ${s0.edges}) in ${r.ms} ms; undo label "${r.s.undo}"`);
  await page.click('[data-testid=inl-set-k-reset]');
  r = await until(page, (s) => s.kTyped === null && s.edges === s0.edges);
  ok(r.ok, `${label}: "Automatic" restores k and the edges`, `${r.s.edges} edges`);

  // The line kind changes the summary.
  await openSection(page, 'linearity');
  const lsb0 = r.s.rows[0]?.lsb;
  await page.selectOption('[data-testid=inl-set-line]', 'best');
  r = await until(page, (s) => s.rows[0]?.lsb && s.rows[0].lsb.label !== lsb0.label);
  ok(r.ok && /best|beste/.test(r.s.rows[0].lsb.label) && r.s.rows[0].lsb.value !== lsb0.value, `${label}: the best-fit line changes the summary`, `${lsb0.label} ${lsb0.value} → ${r.s.rows[0].lsb.label} ${r.s.rows[0].lsb.value}`);

  // The ideal line: a note until bits and full scale are typed, then a gain error.
  await page.selectOption('[data-testid=inl-set-line]', 'ideal');
  const note = await page.locator('[data-testid=inl-ideal-note]').isVisible().catch(() => false);
  ok(note, `${label}: the ideal line asks for bits and full scale`);
  await typeSetting(page, 'bits', '6');
  await typeSetting(page, 'fullScale', fullScale);
  r = await until(page, (s) => s.rows.some((x) => x.gain));
  const withGain = r.s.rows.find((x) => x.gain);
  const noteGone = !(await page.locator('[data-testid=inl-ideal-note]').count());
  ok(r.ok && noteGone && /ideal|ideell/.test(withGain.lsb.label), `${label}: 6 bits and full scale ${fullScale} V give the ideal line and a gain error`, withGain ? `${withGain.lsb.label} ${withGain.lsb.value}; gain ${withGain.gain.value}` : 'no gain row');

  // Undo and redo through the settings.
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => !s.rows.some((x) => x.gain));
  ok(r.ok, `${label}: undo takes the full scale away (no gain error)`, `undo label now "${r.s.undo}"`);
  await page.keyboard.press('Control+Shift+z');
  r = await until(page, (s) => s.rows.some((x) => x.gain));
  ok(r.ok, `${label}: redo brings it back`);

  // The bars: 95 % interval by default, u on request; the tooltip carries k and the degrees of freedom.
  const dnl95 = r.s.rows[0].dnl;
  await page.selectOption('[data-testid=inl-set-interval]', 'u');
  r = await until(page, (s) => s.rows[0]?.dnl?.value !== dnl95.value);
  const bar = (v) => +(/±\s*([\d.]+)/.exec(v)?.[1] ?? NaN);
  ok(r.ok && bar(r.s.rows[0].dnl.value) < bar(dnl95.value) && /degrees|frihetsgrader/.test(dnl95.title), `${label}: bars 95 % by default, u on request, k and degrees of freedom in the tooltip`, `${dnl95.value} → ${r.s.rows[0].dnl.value}; "${dnl95.title}"`);
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.rows[0]?.dnl?.value === dnl95.value);
  ok(r.ok, `${label}: undo brings the 95 % interval back`);
}

export async function areaSettings(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== area settings');

  // 1. The example (two logs and the suggested pair).
  const ex = await openPage(browser, base);
  await ex.page.click('[data-testid=inl-start-example]');
  await waitSummary(ex.page, { logs: 2, chip: false });
  await flow(h, ex.page, 'example', '6.155');
  if (flags.shots) await ex.page.screenshot({ path: join(OUT, 'ui-settings.png') });
  ok(ex.rec.outside.length === 0 && ex.rec.errors.length === 0, 'example: no outside request, no page error', [...ex.rec.outside, ...ex.rec.errors].slice(0, 3).join(' '));
  await ex.context.close();

  // 2. The owner's A0.CSV and B0.CSV.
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
    await flow(h, o.page, 'owner', '6.155');
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  // 3. Phone width: the Inspector sheet with its settings and the settling chart.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.click('[data-testid=inl-sheet-right]');
  await openSection(ph.page, 'steps');
  await openSection(ph.page, 'linearity');
  const r = await until(ph.page, (s) => s.settling?.drawn > 10, 15000);
  const w = await noOverflow(ph.page);
  const box = await ph.page.locator('[data-testid=inl-inspector]').boundingBox();
  const chart = await ph.page.locator('[data-testid=inl-settling]').boundingBox();
  ok(r.ok && w.sw <= w.w && w.bw <= w.w && box && box.x >= 0 && box.x + box.width <= 390.5 && chart && chart.x + chart.width <= 390.5, 'phone 390×844: the Inspector sheet with the settings and the chart fits the width', JSON.stringify({ ...w, inspector: box && Math.round(box.width), chart: chart && Math.round(chart.width) }));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-settings-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
}
