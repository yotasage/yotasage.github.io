// Area `codesel` of npm run ui (step V6c of docs/inl-dnl/milestones-2.md): the code selector of the charts that show
// one code. On Drift and Averaging (the example; the owner's A0.CSV and B0.CSV when the example offers neither) and on
// Auxiliary (`?inlFixture=drift` with T linked as D's auxiliary log): ▶, ◀, a typed code and Page Up / Page Down change
// the code shown (the chart's `data-drift-code` or `data-code`, the selector's `data-code` and the head's title in
// `data-title`, "Code 37 · picked"); a typed word or a code without data is refused with the reason; the suggestion's
// button (Largest spread, Mid-scale) goes back to it; the INL chart's pick follows. At 1280 px (EN and NB) the strip
// stays one row and the head one line; at 390×844 the head is on screen with no sideways overflow. `--shots` (and every run) writes
// out/v6c-drift-selector.png at 1440×900. Called by ui.mjs with its helpers.
import { chartTab, offered } from './ui-strip.mjs';
import { waitBox } from './ui-compare.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaCodeselK11 } from './ui-k11.mjs';

const ATTR = { drift: 'driftCode', allan: 'code', aux: 'code' };
const SUGGEST = { drift: ['spread', /largest run-to-run spread/], allan: ['mid', /mid-scale/], aux: ['mid', /mid-scale/] };

const sel = (page) =>
  page.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-code-sel]');
    const c = document.querySelector('[data-testid=inl-chart]');
    if (!s || !c) return null;
    return {
      code: s.dataset.code, why: s.dataset.why, title: s.dataset.title ?? '', whyText: s.querySelector('[data-testid=inl-code-why]')?.textContent ?? '', field: s.querySelector('[data-testid=inl-code-field]')?.value ?? '',
      error: document.querySelector('[data-testid=inl-code-error]')?.textContent ?? '', kind: c.dataset.kind, chart: { ...c.dataset },
    };
  });

/** Waits until the selector and the chart both show `code` (a string) on the chart `kind`. */
async function shows(page, kind, code, ms = 8000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await sel(page);
    if (s && s.kind === kind && s.code === code && s.field === code && s.chart[ATTR[kind]] === code && s.title.startsWith(`Code ${code} ·`)) return { ok: true, s };
    await page.waitForTimeout(60);
  }
  return { ok: false, s };
}

async function typeCode(page, text) {
  const f = page.locator('[data-testid=inl-code-field]');
  await f.fill(text);
  await f.press('Enter');
}

/** Every check of the selector on the chart `kind`, which is shown. */
async function exercise(h, page, kind, label) {
  const { ok } = h;
  // Start from no pick, so the chart shows its own suggestion.
  const clear = page.locator('[data-testid=inl-pick] button');
  if (await clear.count()) await clear.first().click();
  await page.waitForTimeout(150);
  const s0 = await sel(page);
  const c0 = s0?.code;
  const [sugId, sugWords] = SUGGEST[kind];
  ok(!!s0 && s0.kind === kind && c0 !== '' && s0.chart[ATTR[kind]] === c0 && s0.why === sugId && sugWords.test(s0.title) && sugWords.test(s0.whyText),
    `${label}: the selector shows the chart's code and the title says why (${sugId})`, s0 && `code ${c0}, chart ${s0.chart[ATTR[kind]]}, why ${s0.why}; "${s0.title}"`);
  if (!s0) return;
  const nextOn = !(await page.locator('[data-testid=inl-code-next]').isDisabled());
  const dir = nextOn ? 'next' : 'prev';
  await page.click(`[data-testid=inl-code-${dir}]`);
  let r = await shows(page, kind, 'x', 400);
  const c1 = r.s?.code;
  r = c1 && c1 !== c0 ? await shows(page, kind, c1) : { ok: false, s: r.s };
  ok(r.ok && (nextOn ? +c1 > +c0 : +c1 < +c0) && /· picked/.test(r.s.title), `${label}: ${dir === 'next' ? '▶' : '◀'} shows the ${dir} code with data, its title "picked"`, r.s && `${c0} → ${c1}; "${r.s.title}"`);
  await page.click(`[data-testid=inl-code-${dir === 'next' ? 'prev' : 'next'}]`);
  r = await shows(page, kind, c0);
  ok(r.ok, `${label}: ${dir === 'next' ? '◀' : '▶'} goes back to code ${c0}`, r.s && `code ${r.s.code}`);
  // A typed code with data, then Page Down / Page Up on the focused chart.
  await typeCode(page, c1);
  r = await shows(page, kind, c1);
  ok(r.ok, `${label}: a typed code ${c1} is shown`, r.s && `code ${r.s.code}; "${r.s.title}"`);
  await page.focus('[data-testid=inl-chart]');
  await page.keyboard.press(nextOn ? 'PageUp' : 'PageDown');
  r = await shows(page, kind, c0);
  const back = r.ok;
  await page.keyboard.press(nextOn ? 'PageDown' : 'PageUp');
  r = await shows(page, kind, c1);
  ok(back && r.ok, `${label}: Page Up and Page Down on the chart step the code (${c1} ↔ ${c0})`, r.s && `code ${r.s.code}`);
  // INL's pick follows.
  await chartTab(page, 'inl');
  const pk = await waitBox(page, (c) => c.kind === 'inl' && c.pick === c1);
  ok(pk.ok, `${label}: the INL chart's pick follows (code ${c1})`, pk.c && `INL pick ${pk.c.pick}`);
  await chartTab(page, kind);
  r = await shows(page, kind, c1);
  ok(r.ok, `${label}: back on the chart, the pick is still shown`, r.s && `code ${r.s.code}`);
  // Refusals: a word, then a code without data; the code shown does not change.
  await typeCode(page, 'abc');
  let s = await sel(page);
  ok(s && /whole number/i.test(s.error) && s.code === c1 && s.field === c1, `${label}: a typed word is refused with the reason`, s && `"${s.error}", code ${s.code}`);
  await typeCode(page, '99999');
  s = await sel(page);
  ok(s && /99999 has no data/.test(s.error) && s.code === c1 && s.chart[ATTR[kind]] === c1, `${label}: a code without data is refused with the reason`, s && `"${s.error}", code ${s.code}`);
  // The suggestion's button.
  await page.click(`[data-testid=inl-code-${sugId}]`);
  r = await shows(page, kind, c0);
  ok(r.ok && r.s.why === sugId && sugWords.test(r.s.title) && (await page.locator(`[data-testid=inl-code-${sugId}]`).isDisabled()),
    `${label}: the ${sugId === 'spread' ? 'Largest spread' : 'Mid-scale'} button goes back to code ${c0}`, r.s && `code ${r.s.code}, why ${r.s.why}; "${r.s.title}"`);
}

/** The strip at the page's width: one row of at most 32 px, nothing cut off; the head one line of at most 30 px. */
const stripOneRow = (page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-testid=inl-charts] > div:first-child');
    const head = document.querySelector('[data-testid=inl-code-sel]');
    if (!bar) return { oneRow: false };
    const b = bar.getBoundingClientRect();
    const items = [...bar.querySelectorAll(':scope > *, :scope [role=tablist] > *')].filter((e) => e.getClientRects().length && e.getAttribute('role') !== 'tablist');
    const out = items.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
    });
    const hh = head ? head.getBoundingClientRect().height : 99;
    const hcut = head ? head.scrollWidth - head.clientWidth : 99;
    return { h: Math.round(b.height), out: out.length, cut: bar.scrollWidth - bar.clientWidth, head: Math.round(hh), hcut, oneRow: b.height <= 32.5 && out.length === 0 && bar.scrollWidth - bar.clientWidth <= 1 && hh <= 30.5 && hcut <= 1 };
  });

async function openWith(h, browser, base, ctx, kinds) {
  const { openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const o = await openPage(browser, base, ctx);
  await o.page.click('[data-testid=inl-start-example]');
  await waitSummary(o.page, { logs: 2, chip: false });
  const miss = [];
  for (const k of kinds) if (!(await offered(o.page, k))) miss.push(k);
  if (!miss.length) return { o, what: 'example' };
  await o.context.close();
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE the example offers no ${miss.join(', ')} and the owner's logs are not in ${ownerDir}: skipped`);
    return null;
  }
  const q = await openPage(browser, base, ctx);
  await dropFiles(q.page, [
    { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
    { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
  ]);
  await waitSummary(q.page, { logs: 2 });
  return { o: q, what: 'owner' };
}

async function auxiliary(h, browser, base) {
  const { ok, openPage } = h;
  const o = await openPage(browser, base, {}, '?inlFixture=drift');
  const page = o.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 5, null, { timeout: 30000 });
  const idle = () => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 100 }).catch(() => {});
  await idle();
  const idOf = (name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
  const T = await idOf('T');
  await page.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="D"]')?.querySelector('[data-testid=inl-log-name]')?.click());
  await openSection(page, 'links');
  const f = page.locator('[data-testid=inl-set-link-auxiliary]');
  await f.scrollIntoViewIfNeeded();
  await pickChoice(page, 'inl-set-link-auxiliary', T);
  await page.waitForTimeout(150);
  await idle();
  const t0 = Date.now();
  while (!(await offered(page, 'aux')) && Date.now() - t0 < 15000) await page.waitForTimeout(100);
  const went = await chartTab(page, 'aux');
  const r = went ? await waitBox(page, (c) => c.kind === 'aux' && +c.marks > 0) : { ok: false };
  ok(r.ok, 'fixture D with T: the Auxiliary chart is shown', r.c && `code ${r.c.code}`);
  if (r.ok) await exercise(h, page, 'aux', 'Auxiliary');
  ok(o.rec.errors.length === 0, 'Auxiliary: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

export async function areaCodesel(browser, base, flags, h) {
  const { ok, noOverflow, OUT, join } = h;
  console.log('\n=== area codesel');
  const w = await openWith(h, browser, base, {}, ['drift', 'allan']);
  if (w) {
    const page = w.o.page;
    for (const [kind, label] of [['drift', 'Drift'], ['allan', 'Averaging']]) {
      const went = await chartTab(page, kind);
      const r = went ? await waitBox(page, (c) => c.kind === kind && +c.marks > 0) : { ok: false };
      ok(r.ok, `${w.what}: the ${label} chart is shown`, r.c && `kind ${r.c.kind}`);
      if (r.ok) await exercise(h, page, kind, `${label} (${w.what})`);
    }
    // The strip with the selector stays one row at 1280 px, in English and Norwegian.
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const kind of ['drift', 'allan']) {
      await chartTab(page, kind);
      await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-code-sel]'), null, { timeout: 8000 }).catch(() => {});
      for (const lang of ['EN', 'NB']) {
        if (lang === 'NB') await page.click('[data-testid=inl-lang]');
        await page.waitForTimeout(150);
        const row = await stripOneRow(page);
        ok(row.oneRow, `1280 px ${lang}: on ${kind} the strip stays one 32 px row and the head one line`, JSON.stringify(row));
        if (lang === 'NB') await page.click('[data-testid=inl-lang]');
      }
    }
    // The screenshot for the coordinator: Drift with its selector at 1440×900.
    await page.setViewportSize({ width: 1440, height: 900 });
    await chartTab(page, 'drift');
    const spread = page.locator('[data-testid=inl-code-spread]');
    if ((await spread.count()) && !(await spread.isDisabled())) await spread.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, 'v6c-drift-selector.png') });
    ok(w.o.rec.errors.length === 0, `${w.what}: no page error`, w.o.rec.errors.slice(0, 3).join(' '));
    await w.o.context.close();
  }
  await auxiliary(h, browser, base);

  // Phone: the selector on screen and no sideways overflow.
  const ph = await openWith(h, browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ['allan']);
  if (ph) {
    const page = ph.o.page;
    const fits = [];
    for (const kind of ['allan', 'drift']) {
      if (!(await offered(page, kind))) continue;
      await chartTab(page, kind);
      await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-code-sel]'), null, { timeout: 8000 }).catch(() => {});
      const box = await page.evaluate(() => {
        const r = document.querySelector('[data-testid=inl-code-sel]')?.getBoundingClientRect();
        return r ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null;
      });
      const o = await noOverflow(page);
      const good = !!box && box.l >= 0 && box.r <= o.w && box.t >= 0 && box.b <= 844 && o.sw <= o.w && o.bw <= o.w;
      fits.push(`${kind} ${good ? 'fits' : JSON.stringify({ box, o })}`);
    }
    ok(fits.length > 0 && fits.every((q) => q.endsWith('fits')), 'phone 390×844: the selector is on screen with no sideways overflow', fits.join('; '));
    ok(ph.o.rec.errors.length === 0, 'phone: no page error', ph.o.rec.errors.slice(0, 3).join(' '));
    await ph.o.context.close();
  }
  // K11 (BL439): steps of ten and the Max |INL| / |DNL| jumps (ui-k11.mjs).
  await areaCodeselK11(browser, base, flags, h);
}
