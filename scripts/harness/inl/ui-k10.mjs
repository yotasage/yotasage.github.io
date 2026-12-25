// K10 (docs/inl-dnl/backlog-sweep.md; BL882, BL257 + BL240, BL241, BL299, BL400, BL258, BL463), run by area `settings`
// after L7a's checks (ui-settings.mjs) and, for the kept settings, by area `memory` (ui-memory.mjs). The Inspector's
// fields for engine steps K2–K5: the trims per band of visit lengths (on the owner's A0/B0, whose fast and slow runs
// make two bands), the typed code count with its words, the noisy-visits toggle, no ideal line, N's own ideal values,
// "Use the sides' line" for P − N, no raw word key in the open sections; in the Data tab the memory removed files hold,
// freed once 100 later undo steps push the remove out of reach. Each change is checked for its undo entry and its way
// back. Saves k10-<section>-<theme>.png (the Inspector's Steps, Levels and codes and Linearity, light and dark).
import { openSection, pickChoice } from './ui-insp.mjs';

const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;

const snap = (page) =>
  page.evaluate(() => {
    const field = (id) => {
      const f = document.querySelector(`[data-setting=${id}]`);
      return f ? { auto: f.dataset.auto ?? '', typed: f.dataset.typed ?? null } : null;
    };
    const groups = [...document.querySelectorAll('[data-testid=inl-summary-log]')].map((g) => ({ name: g.dataset.name, gain: g.querySelector('[data-k=gain]')?.dataset.value ?? null }));
    const exp = document.querySelector('[data-testid=inl-codes-expected]');
    const sides = document.querySelector('[data-testid=inl-ideal-use-sides]');
    const held = document.querySelector('[data-testid=inl-data-held]');
    return {
      busy: document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false',
      undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
      levels: +(document.querySelector('[data-testid=inl-codes-levels]')?.dataset.n ?? 0),
      count: field('expectedCodes'),
      exp: exp ? { text: exp.textContent, codes: +exp.dataset.codes, found: +exp.dataset.found, filled: +exp.dataset.filled, end: +exp.dataset.end } : null,
      noisy: document.querySelector('[data-testid=inl-set-useNoisy]')?.checked ?? null,
      none: !!document.querySelector('[data-testid=inl-ideal-none]'),
      bits: !!document.querySelector('[data-setting=bits]'),
      diffFs: field('diffFullScale'), diffZero: field('diffZero'),
      sides: sides ? { disabled: sides.disabled, fs: sides.dataset.fs, zero: sides.dataset.zero } : null,
      nOwn: document.querySelector('[data-testid=inl-set-nOwn]')?.checked ?? null,
      nFs: field('nFullScale'),
      groups,
      gains: groups.filter((g) => g.gain !== null).length,
      held: held ? { n: +held.dataset.n, text: held.textContent } : null,
      logs: document.querySelectorAll('[data-testid=inl-log]').length,
    };
  });

async function until(page, pred, ms = 20000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await snap(page);
    if (!s.busy && pred(s)) return { ok: true, s, ms: Date.now() - t0 };
    await page.waitForTimeout(60);
  }
  return { ok: false, s, ms: Date.now() - t0 };
}

async function type(page, id, text) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(text);
  await f.press('Enter');
  await f.blur();
}

/** The page's Undo (the toolbar button, as Ctrl+Z outside a field). */
const undo = (page) => page.click('[data-testid=inl-undo]');

/** No word key shown raw in the Inspector (K5 left `inl.fs.anchor.mid` raw). */
const rawKeys = (page) => page.evaluate((re) => (document.querySelector('[data-testid=inl-inspector]')?.innerText.match(new RegExp(re, 'g')) ?? []).slice(0, 5), RAW.source);

export async function areaSettingsK10(browser, base, flags, h) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n--- K10: the Inspector fields of steps K2–K5');
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });

  // BL257 + BL240: the code count, its automatic value (the levels found) and what the levels stage made of it.
  await openSection(page, 'levels');
  let r = await until(page, (s) => s.levels > 0 && s.count);
  const n = r.s.levels;
  ok(r.ok && r.s.count.auto === String(n) && !r.s.exp, 'K10 BL257: the code count field shows the levels found as its automatic value', JSON.stringify(r.s.count));
  await type(page, 'expectedCodes', String(n + 2));
  r = await until(page, (s) => s.exp?.end === 2);
  ok(r.ok && r.s.count.typed === String(n + 2) && !RAW.test(r.s.exp.text) && /66|codes|koder/.test(r.s.undo), 'K10 BL257: a typed count names the codes past the last one in words, one undo entry', `${r.s.exp?.text} (undo "${r.s.undo}")`);
  await page.click('[data-testid=inl-set-expectedCodes-reset]');
  r = await until(page, (s) => s.count.typed === null && !s.exp);
  ok(r.ok, 'K10 BL257: Automatic takes the count back', JSON.stringify(r.s.count));

  // BL241: the noisy-visits toggle, off by default, one undo entry.
  await page.click('[data-testid=inl-set-useNoisy]');
  r = await until(page, (s) => s.noisy === true);
  const noisyUndo = r.s.undo;
  await undo(page);
  const r2 = await until(page, (s) => s.noisy === false);
  ok(r.ok && r2.ok && /noisy|støy/i.test(noisyUndo), 'K10 BL241: "Noisy visits fill run holes" turns on and Undo turns it off', `undo "${noisyUndo}"`);

  // BL400: no ideal line, and back.
  await openSection(page, 'linearity');
  r = await until(page, (s) => s.gains === 2 && s.bits);
  const gains0 = r.s.groups;
  await pickChoice(page, 'inl-set-idealUse', 'none');
  r = await until(page, (s) => s.none && s.gains === 0);
  ok(r.ok && !r.s.bits, 'K10 BL400: "Ideal line: None" leaves the ideal line out (no gain tiles, the ideal fields hidden, a note)', `gain tiles ${r.s.gains}, undo "${r.s.undo}"`);
  await page.click('[data-testid=inl-set-idealUse-reset]');
  r = await until(page, (s) => !s.none && s.gains === 2 && s.bits);
  ok(r.ok && JSON.stringify(r.s.groups) === JSON.stringify(gains0), 'K10 BL400: Default brings the line and the same gain errors back', JSON.stringify(r.s.groups));

  // BL258: "Use the sides' line" fills P − N's fields from the sides' line; Undo empties them.
  r = await until(page, (s) => s.sides && !s.sides.disabled);
  ok(r.ok && r.s.diffFs?.typed === null, "K10 BL258: \"Use the sides' line\" is offered by the P − N fields", JSON.stringify(r.s.sides));
  if (r.ok) {
    const want = r.s.sides;
    await page.click('[data-testid=inl-ideal-use-sides]');
    r = await until(page, (s) => s.diffFs?.typed !== null);
    ok(r.ok && Number(r.s.diffFs.typed) === Number(want.fs) && Number(r.s.diffZero.typed) === Number(want.zero) && r.s.sides.disabled, "K10 BL258: the button fills P − N's full scale and zero with the sides' line and is then done", `${r.s.diffFs?.typed} V, ${r.s.diffZero?.typed} V; undo "${r.s.undo}"`);
    await undo(page);
    r = await until(page, (s) => s.diffFs?.typed === null && s.sides && !s.sides.disabled);
    ok(r.ok, 'K10 BL258: one Undo empties both again', JSON.stringify(r.s.diffFs));
  }

  // BL299: N's own ideal values change N's gain error and leave P's.
  await page.click('[data-testid=inl-set-nOwn]');
  r = await until(page, (s) => s.nOwn === true && s.nFs);
  ok(r.ok && r.s.nFs.typed === null && r.s.gains === 2 && JSON.stringify(r.s.groups) === JSON.stringify(gains0), "K10 BL299: the tick shows N's fields, empty (the shared values), and changes nothing yet", `N full scale ${JSON.stringify(r.s.nFs)}`);
  const nAuto = Number(r.s.nFs?.auto);
  if (r.ok && Number.isFinite(nAuto)) {
    await type(page, 'nFullScale', String(nAuto * 1.01));
    r = await until(page, (s) => s.nFs.typed !== null && s.groups[1]?.gain !== gains0[1]?.gain);
    ok(r.ok && r.s.groups[0].gain === gains0[0].gain, "K10 BL299: N's own full scale changes N's gain error only", `${gains0.map((g) => `${g.name} ${g.gain}`).join(', ')} → ${r.s.groups.map((g) => `${g.name} ${g.gain}`).join(', ')}`);
  }
  await page.click('[data-testid=inl-set-nOwn]');
  r = await until(page, (s) => s.nOwn === false && !s.nFs && JSON.stringify(s.groups) === JSON.stringify(gains0));
  ok(r.ok, "K10 BL299: unticked, N's own values go and the gains are as before", JSON.stringify(r.s.groups));

  // Every word in the open sections is a word (K5 left `inl.fs.anchor.mid` raw).
  await openSection(page, 'steps');
  const raw = await rawKeys(page);
  ok(raw.length === 0, 'K10: no raw word key in the Inspector (Steps, Levels and codes, Linearity open)', raw.join(', '));
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'K10: no page error, no outside request', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' | '));
  await o.context.close();

  // BL882: the owner's A0/B0 have two bands of visit lengths (fast and slow runs), each with its trims.
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the K10 bands check is skipped`);
  else {
    const w = await openPage(browser, base);
    await dropFiles(w.page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }]);
    await waitSummary(w.page, { logs: 2 });
    await openSection(w.page, 'steps');
    const bands = await w.page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('[data-testid=inl-steps-bands] [data-from]')];
      return rows.length ? rows.map((e) => ({ from: +e.dataset.from, lead: +e.dataset.lead, trail: +e.dataset.trail, label: e.closest('[data-k]')?.querySelector('dt')?.textContent })) : null;
    }, null, { timeout: 20000 }).then((x) => x.jsonValue(), () => null);
    ok(bands?.length === 2 && bands.every((b) => b.lead === 1 && b.trail === 0), "K10 BL882: the Steps section shows each band's trims (A0: visits of about 10 and 1350 readings, 1 / 0 each)", JSON.stringify(bands));
    await pickChoice(w.page, 'inl-set-settling', 'fixed');
    const fixed = await w.page.waitForSelector('[data-testid=inl-steps-fixed-all]', { timeout: 10000 }).then(() => true, () => false);
    ok(fixed, 'K10 BL882: fixed trims say they apply to visits of every length');
    await w.context.close();
  }

  // BL463: removed files hold memory, shown in the Data tab, freed once the remove leaves the 100-step undo history.
  const m = await openPage(browser, base);
  await m.page.click('[data-testid=inl-start-example]');
  await waitSummary(m.page, { logs: 2, chip: false });
  await m.page.locator('[data-testid=inl-log]').nth(1).locator('[data-testid=inl-log-remove]').click();
  r = await until(m.page, (s) => s.logs === 1 && s.held?.n > 0);
  ok(r.ok && !RAW.test(r.s.held?.text ?? ''), 'K10 BL463: the Data tab says how much the removed log still holds for Undo', r.s.held?.text);
  await openSection(m.page, 'linearity');
  for (let i = 1; i <= 100; i++) await type(m.page, 'limit-inl', String(i / 10));
  r = await until(m.page, (s) => !s.held && s.logs === 1, 15000);
  ok(r.ok && m.rec.errors.length === 0, 'K10 BL463: after 100 more undo steps the removed log is freed (the note goes, one log stays, no error)', JSON.stringify({ held: r.s.held, logs: r.s.logs, errors: m.rec.errors.slice(0, 2) }));
  await undo(m.page);
  r = await until(m.page, (s) => s.logs === 1 && !s.held);
  const err = await m.page.evaluate(() => document.querySelector('[data-testid=inl-error]')?.textContent ?? '');
  ok(r.ok && !err, 'K10 BL463: Undo after the free works on (no refused grouping)', err);
  await m.context.close();

  // Screenshots of the changed sections, light and dark (the Inspector is 300 px wide).
  {
    for (const theme of ['light', 'dark']) {
      const t = await openPage(browser, base, { viewport: { width: 1440, height: 2200 } });
      await t.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
      await t.page.reload({ waitUntil: 'load' });
      await t.page.click('[data-testid=inl-start-example]');
      await waitSummary(t.page, { logs: 2, chip: false });
      await openSection(t.page, 'levels');
      await type(t.page, 'expectedCodes', '66');
      await until(t.page, (s) => s.exp?.end === 2);
      await t.page.locator('[data-testid=inl-insp-codes]').screenshot({ path: join(OUT, `k10-codes-${theme}.png`) });
      await openSection(t.page, 'linearity');
      await t.page.click('[data-testid=inl-set-nOwn]');
      await until(t.page, (s) => s.nFs);
      await t.page.locator('[data-testid=inl-insp-linearity]').screenshot({ path: join(OUT, `k10-linearity-${theme}.png`) });
      await t.context.close();
    }
    console.log(`K10 screenshots: ${join(OUT, 'k10-*.png')}`);
  }
}

/** Area memory: the new settings are kept in this browser and read back on the next visit (old kept ones: unit test). */
export async function areaMemoryK10(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  const o = await openPage(browser, base);
  await o.page.click('[data-testid=inl-start-example]');
  await waitSummary(o.page, { logs: 2, chip: false });
  await openSection(o.page, 'levels');
  await o.page.click('[data-testid=inl-set-useNoisy]');
  await openSection(o.page, 'linearity');
  await pickChoice(o.page, 'inl-set-idealUse', 'none');
  await until(o.page, (s) => s.none && s.noisy === true);
  const kept = await o.page.waitForFunction(() => {
    const k = JSON.parse(localStorage.getItem('inl.settings.v1') ?? 'null');
    return k?.stages?.ideal?.none === true && k?.stages?.levels?.useNoisy === true ? k.stages : null;
  }, null, { timeout: 10000 }).then((x) => x.jsonValue(), () => null);
  const page2 = await o.context.newPage();
  await page2.goto(o.page.url().split('#')[0], { waitUntil: 'load' });
  await page2.click('[data-testid=inl-start-example]');
  await waitSummary(page2, { logs: 2, chip: false });
  await openSection(page2, 'levels');
  await openSection(page2, 'linearity');
  const r = await until(page2, (s) => s.none && s.noisy === true, 15000);
  ok(!!kept && r.ok && r.s.gains === 0, 'K10: "Ideal line: None" and the noisy-visits toggle are kept in this browser and read back', JSON.stringify({ kept: kept && { ideal: kept.ideal.none, levels: kept.levels }, none: r.s.none, noisy: r.s.noisy }));
  await o.context.close();
}
