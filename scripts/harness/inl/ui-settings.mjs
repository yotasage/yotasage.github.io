// Area `settings` of npm run ui (step L7a of docs/inl-dnl/milestones.md): the stage settings in the Inspector, on the
// example and on the owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent). A typed k reruns
// the steps stage and the edge count shown changes; "Automatic" brings it back; the line kind changes the summary; the
// ideal line is assumed from the data (L13c, D25: the fields' automatic values marked assumed, the gain and offset tiles
// say so, on the owner's logs 6 bits, 6.25 V, code 63 at 0 V and 12.5 V for P − N), a typed full scale overrides it and
// changes the gain error, "Automatic" and undo go back; undo and redo go through the settings;
// the settling chart draws; the bars switch between the 95 % interval and u; 390×844 has no sideways overflow. Called
// by ui.mjs with its helpers.
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaSettingsK10 } from './ui-k10.mjs';
import { areaSettingsK12 } from './ui-k12.mjs';

/** The steps section's numbers (the selected log's) and the summary as the page shows them. */
const state = (page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-steps-edges]');
    const k = document.querySelector('[data-setting=k]');
    const st = document.querySelector('[data-testid=inl-settling]');
    const rows = [...document.querySelectorAll('[data-testid=inl-summary-log], [data-testid=inl-summary-pair]')].map((c) =>
      Object.fromEntries([...c.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, { label: r.querySelector('dt').textContent, value: r.querySelector('dd').textContent, title: r.querySelector('dd').title, assumed: r.dataset.assumed === 'true' }])),
    );
    const field = (id) => {
      const f = document.querySelector(`[data-setting=${id}]`);
      return f ? { auto: f.dataset.auto ?? '', typed: f.dataset.typed ?? null, autoText: f.querySelector(`[data-testid=inl-set-${id}-autoval]`)?.textContent ?? '' } : null;
    };
    const note = document.querySelector('[data-testid=inl-ideal-assumed]');
    const diffNote = document.querySelector('[data-testid=inl-ideal-assumed-diff]');
    return {
      edges: e ? +e.dataset.n : null, kTyped: k?.dataset.typed ?? null, kAuto: k?.dataset.auto ?? null,
      settling: st ? { drawn: +(st.dataset.drawn ?? 0), lead: +st.dataset.lead, trail: +st.dataset.trail, suggested: st.dataset.suggested } : null,
      undo: document.querySelector('[data-testid=inl-undo-label]')?.textContent ?? '', rows,
      ideal: { bits: field('bits'), fs: field('fullScale'), zero: field('zero'), diffFs: field('diffFullScale'), diffZero: field('diffZero'), note: note?.textContent ?? '', diffNote: diffNote?.textContent ?? '' },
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


async function typeSetting(page, id, text) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(text);
  await f.press('Enter');
  // A text field keeps Ctrl+Z for its own text; the page's undo is for everywhere else.
  await f.blur();
}

async function flow(h, page, label, fullScale, expect = null) {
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
  await pickChoice(page, 'inl-set-line', 'best');
  r = await until(page, (s) => s.rows[0]?.lsb && s.rows[0].lsb.label !== lsb0.label);
  ok(r.ok && /best|beste/.test(r.s.rows[0].lsb.label) && r.s.rows[0].lsb.value !== lsb0.value, `${label}: the best-fit line changes the summary`, `${lsb0.label} ${lsb0.value} → ${r.s.rows[0].lsb.label} ${r.s.rows[0].lsb.value}`);

  // L13c (D25): the ideal line is assumed from the data; its fields show the guess marked assumed, the tiles say so.
  r = await until(page, (s) => s.rows.some((x) => x.gain) && s.ideal.fs?.auto);
  const id0 = r.s.ideal;
  const gain0 = r.s.rows.find((x) => x.gain)?.gain;
  ok(r.ok && /assumed|antatt/.test(id0.fs.autoText) && /assumed|antatt/.test(id0.bits.autoText) && id0.fs.typed === null && /assumed|antatt/i.test(id0.note) && gain0?.assumed && /assumed|antatt/.test(gain0.label) && r.s.rows.every((x) => !x.gain || x.offset),
    `${label}: the ideal line is assumed from the data, its fields and the gain and offset tiles say so`, `bits ${id0.bits?.auto}, full scale ${id0.fs?.auto}, zero ${id0.zero?.auto}, P − N ${id0.diffFs?.auto ?? '–'}; gain "${gain0?.label}" ${gain0?.value}; "${id0.note.slice(0, 160)}…"`);
  if (expect) {
    ok(id0.bits.auto === expect.bits && id0.fs.auto === expect.fs && id0.zero.auto === expect.zero && (!expect.diffFs || id0.diffFs?.auto === expect.diffFs),
      `${label}: the assumed line is ${expect.bits} bits, ${expect.fs} V, zero ${expect.zero} V${expect.diffFs ? `, P − N ${expect.diffFs} V` : ''} (D25)`, `bits ${id0.bits.auto}, full scale ${id0.fs.auto}, zero ${id0.zero.auto}, P − N ${id0.diffFs?.auto}, zero ${id0.diffZero?.auto}`);
  }
  await pickChoice(page, 'inl-set-line', 'ideal');
  r = await until(page, (s) => /ideal|ideell/.test(s.rows[0]?.lsb?.label ?? ''));
  const noNote = !(await page.locator('[data-testid=inl-ideal-note]').count());
  ok(r.ok && noNote, `${label}: the ideal line is used at once, nothing to type first`, `${r.s.rows[0]?.lsb?.label} ${r.s.rows[0]?.lsb?.value}`);

  // A typed full scale overrides the assumed one and changes the gain error.
  const g0 = (s) => s.rows.find((x) => x.gain)?.gain?.value;
  const before = g0(r.s);
  await typeSetting(page, 'fullScale', fullScale);
  r = await until(page, (s) => s.ideal.fs?.typed !== null && g0(s) !== before);
  ok(r.ok && r.s.ideal.fs.typed === String(Number(fullScale)), `${label}: a typed full scale ${fullScale} V overrides the assumed ${id0.fs.auto} V and changes the gain error`, `gain ${before} → ${g0(r.s)}`);
  const typedGain = g0(r.s);

  // Undo and redo through the settings; "Automatic" goes back to the assumed value too.
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.ideal.fs?.typed === null && g0(s) === before);
  ok(r.ok, `${label}: undo restores the assumed full scale and its gain error`, `gain ${g0(r.s)}; undo label now "${r.s.undo}"`);
  await page.keyboard.press('Control+Shift+z');
  r = await until(page, (s) => s.ideal.fs?.typed !== null && g0(s) === typedGain);
  ok(r.ok, `${label}: redo brings the typed full scale back`);
  await page.click('[data-testid=inl-set-fullScale-reset]');
  r = await until(page, (s) => s.ideal.fs?.typed === null && g0(s) === before);
  ok(r.ok, `${label}: "Automatic" goes back to the assumed full scale`, `gain ${g0(r.s)}`);
  await page.keyboard.press('Control+z');
  r = await until(page, (s) => s.ideal.fs?.typed !== null && g0(s) === typedGain);
  ok(r.ok, `${label}: undo after "Automatic" brings the typed full scale back`);

  // The bars: 95 % interval by default, u on request; the tooltip carries k and the degrees of freedom.
  const dnl95 = r.s.rows[0].dnl;
  await pickChoice(page, 'inl-set-interval', 'u');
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
    await flow(h, o.page, 'owner', '6.4', { bits: '6', fs: '6.25', zero: '-6.15234375', diffFs: '12.5' });
    ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }

  // 3. Phone width: the Inspector sheet with its settings and the settling chart.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.click('[data-testid=inl-sheet-left]');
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
  // K10: the Inspector fields of the backlog sweep's engine steps K2–K5 (ui-k10.mjs).
  await areaSettingsK10(browser, base, flags, h);
  // K12: the link's shown traces, a log's traces by key, each log's choices, its size (ui-k12.mjs).
  await areaSettingsK12(browser, base, flags, h);
  // K7p: the Averaging, polynomial, Up/down and Noise choices in the settings link (ui-k7p.mjs).
  await (await import('./ui-k7p.mjs')).areaSettingsK7p(browser, base, flags, h);
}
