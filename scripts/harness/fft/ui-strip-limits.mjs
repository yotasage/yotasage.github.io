// Area `strip`, part two (U4d-2a, D38 and D39, docs/fft/notes-U4d-2a.md): the headline strip's limits and collapse,
// run by ui-strip.mjs after its own checks. At 1440×900 on the 12-bit ADC example: a limit set from a tile's menu at
// SNR's exact value (the tile's data-exact, the number its home holds) passes for ≥ and ≤, and the next double either
// side fails on its side, each one worded undo entry; the tile shows the verdict in the status colour with a symbol and
// a word, and the limit in its sub-line; Customize… sets THD's limit (≤ first) and its unit change to % converts it;
// undo walks the limits back and redo forward; a reload, the session record alone and the strip's own key alone keep
// them; a tile showing "—" with a limit shows neither pass nor fail (and in Norwegian the words are Norwegian); the
// strip collapses to a thin bar with one click (one entry, the plot ≥ 60 % of the window with both panels open, the
// bar's tab naming how many limits fail), which reload, the session and undo keep, and the tab brings it back; on a
// phone the collapsed bar is a 40 px tab and the plot keeps ≥ 60 %.
import { check, closeArea, idle, openArea, shot, stored, waitFor } from './ui-lib.mjs';

const A = 'strip';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.fft.strip.v1';
const SESSION = 'ys.fft.session.v1';

/** The next double above or below `x` (the smallest step either side of a limit). */
function step(x, up) {
  const b = new Float64Array([x]);
  const u = new BigInt64Array(b.buffer);
  if (x === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE;
  u[0] += (x > 0) === up ? 1n : -1n;
  return b[0];
}
/** A limit's number as the page writes it (lib/fft/format.ts fmtSig, 6 figures). */
const sig6 = (x) => String(Number(x.toPrecision(6)));

/** In the page: a tile's verdict, sub-line, mark, colours and exact value. */
const tile = (page, fig) => page.evaluate((f) => {
  const li = document.querySelector(`[data-testid=fft-strip] li[data-tile="${f}"]`);
  if (!li) return null;
  const probe = (v) => { const e = document.createElement('span'); e.style.color = `var(${v})`; li.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const main = li.querySelector('[data-figure]');
  return {
    verdict: li.dataset.verdict ?? null,
    sub: (li.querySelector('[class*=sub]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    mark: li.querySelector(`[data-testid="fft-tile-verdict-${f}"]`)?.textContent ?? '',
    border: getComputedStyle(li).borderTopColor,
    good: probe('--pl-good'),
    bad: probe('--pl-bad'),
    exact: main?.dataset.exact !== undefined ? Number(main.dataset.exact) : null,
    unit: main?.dataset.limitUnit ?? null,
    empty: !!main?.dataset.empty,
    title: main?.getAttribute('title') ?? '',
  };
}, fig);
const undoTitle = (page) => page.locator('[data-testid=fft-undo]').getAttribute('title');
const canvasShare = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-testid=fft-plot] canvas').getBoundingClientRect();
  const s = document.querySelector('[data-testid=fft-strip]').getBoundingClientRect();
  const sh = document.querySelector('[data-testid=fft-shell]');
  return { share: (c.width * c.height) / (innerWidth * innerHeight), bar: Math.round(s.height), both: sh.hasAttribute('data-left-open') && sh.hasAttribute('data-right-open') };
});
const MENU = '[data-testid=fft-tile-menu-panel]';

/** Sets a tile's limit from its ⋮ menu (Set, or Enter in the field), which then closes. */
async function menuLimit(page, fig, dir, text, how = 'set') {
  await page.locator(`[data-testid="fft-tile-menu-${fig}"]`).click();
  await page.waitForSelector(`${MENU} [data-testid=fft-limit-value]`, { timeout: 20_000 });
  if (dir) await page.locator(`${MENU} [data-testid=fft-limit-dir-${dir}]`).click();
  await page.locator(`${MENU} [data-testid=fft-limit-value]`).fill(text);
  if (how === 'enter') await page.locator(`${MENU} [data-testid=fft-limit-value]`).press('Enter');
  else await page.locator(`${MENU} [data-testid=fft-limit-set]`).click();
  await waitFor(page, () => page.evaluate((m) => !document.querySelector(m), MENU), 3000);
  await page.waitForTimeout(80);
}

export async function runStripLimits(browser, base) {
  let { context, page } = await openArea(browser, base, `${A}-limits`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  let saved = null;
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    // 1. SNR from its menu: ≥ and ≤ at its exact value and the next double either side.
    const snr0 = await tile(page, 'M-SNR');
    const x = snr0.exact;
    await page.locator('[data-testid="fft-tile-menu-M-SNR"]').click();
    await page.waitForSelector(`${MENU} [data-testid=fft-limit-value]`, { timeout: 20_000 });
    const firstDir = await page.locator(`${MENU} [data-testid=fft-limit-dir-ge]`).getAttribute('aria-pressed');
    await page.keyboard.press('Escape');
    const cases = [['ge', x, 'pass'], ['ge', step(x, true), 'fail'], ['ge', step(x, false), 'pass'], ['le', x, 'pass'], ['le', step(x, true), 'pass'], ['le', step(x, false), 'fail']];
    const got = [];
    for (const [dir, v, want] of cases) {
      await menuLimit(page, 'M-SNR', dir, String(v), got.length === 1 ? 'enter' : 'set');
      const t = await tile(page, 'M-SNR');
      got.push({ dir, want, verdict: t.verdict, sub: t.sub, mark: t.mark, colour: t.border === (t.verdict === 'pass' ? t.good : t.bad), undo: await undoTitle(page) });
    }
    const flips = got.every((g) => g.verdict === g.want);
    const words = got.every((g) => (g.want === 'pass' ? /^✓\s*Pass$/ : /^✗\s*Fail$/).test(g.mark.trim()) && g.colour);
    const subs = got.every((g) => g.sub.endsWith(`${g.dir === 'ge' ? '≥' : '≤'} ${sig6(cases[got.indexOf(g)][1])} dB`));
    const undos = got.every((g, i) => g.undo === `Undo Headline strip: SNR limit ${g.dir === 'ge' ? '≥' : '≤'} ${sig6(cases[i][1])} dB`);
    check(A, 'limits: SNR\'s limit from its menu (≥ first) flips exactly at its exact value: equal passes for ≥ and ≤, the next number either side fails on its side',
      firstDir === 'true' && flips, `exact ${x}; ${got.map((g, i) => `${g.dir} ${cases[i][1]}: ${g.verdict}`).join(', ')}; ≥ pressed first ${firstDir}`);
    check(A, 'limits: the tile shows pass or fail in the status colour with a symbol and a word ("✓ Pass", "✗ Fail") and the limit in its sub-line, each limit one worded undo entry',
      words && subs && undos, `${got.map((g) => `"${g.sub}" (${g.colour ? 'colour' : 'NO colour'})`).join('; ')}; last "${got.at(-1).undo}"`);
    await shot(page, 'u4d2a-limits.png');

    // 2. Customize: THD's limit (≤ first) one dB under its value fails; THD in % converts it.
    const thd0 = await tile(page, 'M-THD');
    await page.locator('[data-testid=fft-strip-customize]').click();
    await page.waitForSelector('[data-testid=fft-strip-panel]', { timeout: 20_000 });
    await page.locator('[data-testid=fft-strip-limit-M-THD]').click();
    const ed = '[data-testid=fft-strip-panel] [data-testid=fft-limit-M-THD]';
    await page.waitForSelector(ed);
    const thdFirst = await page.locator(`${ed} [data-testid=fft-limit-dir-le]`).getAttribute('aria-pressed');
    const lim = thd0.exact - 1;
    await page.locator(`${ed} [data-testid=fft-limit-value]`).fill(`${lim} dBc`);
    await page.locator(`${ed} [data-testid=fft-limit-set]`).click();
    await page.waitForTimeout(100);
    const thd1 = await tile(page, 'M-THD');
    const toggle = (await page.locator('[data-testid=fft-strip-limit-M-THD]').textContent()).trim();
    check(A, 'limits: Customize… sets THD\'s limit (≤ first, the value typed with its unit); one dB under its value fails, and its "Limit…" button shows the limit',
      thdFirst === 'true' && thd1.verdict === 'fail' && thd1.sub.endsWith(`≤ ${sig6(lim)} dBc`) && toggle === `≤ ${sig6(lim)} dBc` && (await undoTitle(page)) === `Undo Headline strip: THD limit ≤ ${sig6(lim)} dBc`,
      `≤ pressed first ${thdFirst}; "${thd1.sub}", ${thd1.verdict}; button "${toggle}"`);
    await page.locator('[data-testid=fft-strip-unit-M-THD-pct]').click();
    await page.waitForTimeout(100);
    const thd2 = await tile(page, 'M-THD');
    const pct = 100 * 10 ** (lim / 20);
    check(A, 'limits: THD in % converts its limit (≤ the same ratio in %), the verdict the same, judged on the row\'s exact value',
      thd2.unit === '%' && thd2.verdict === 'fail' && thd2.sub.endsWith(`≤ ${sig6(pct)} %`) && Math.abs(thd2.exact - 100 * 10 ** (thd0.exact / 20)) < 1e-12 * thd2.exact,
      `"${thd2.sub}", ${thd2.verdict}; exact ${thd2.exact} %`);
    await page.keyboard.press('Escape');

    // 3. Undo walks the limits back to none (the unit, THD's limit, SNR's six), redo forward again.
    const before = JSON.stringify(await page.evaluate(() => localStorage.getItem('ys.fft.strip.v1')));
    let n = 0;
    const none = () => page.evaluate(() => !document.querySelector('[data-testid=fft-strip] li[data-verdict]'));
    while (n < 12 && !(await none())) { await page.keyboard.press('Control+z'); n++; await page.waitForTimeout(60); }
    const cleared = await none();
    for (let k = 0; k < n; k++) { await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(60); }
    await page.waitForTimeout(300);
    const again = [await tile(page, 'M-SNR'), await tile(page, 'M-THD')];
    check(A, 'limits: undo takes them back one entry each to none, redo brings them all again (SNR ≤ fails, THD in % fails)',
      cleared && n === 8 && again[0].verdict === 'fail' && again[1].verdict === 'fail' && again[1].unit === '%',
      `${n} undos for 8 changes, none left ${cleared}; redo: SNR ${again[0].verdict}, THD ${again[1].verdict} in ${again[1].unit}`);

    // 4. A reload keeps them.
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    await idle(page);
    await page.waitForSelector('[data-testid=fft-strip-row]');
    const re = [await tile(page, 'M-SNR'), await tile(page, 'M-THD')];
    saved = await page.evaluate((k) => ({ session: localStorage.getItem(k[1]), strip: localStorage.getItem(k[0]) }), [KEY, SESSION]);
    check(A, 'limits: a reload keeps them (SNR\'s and THD\'s in %, with their verdicts)', re[0].verdict === 'fail' && re[1].verdict === 'fail' && re[1].sub.endsWith(`≤ ${sig6(pct)} %`) && before !== 'null',
      `SNR "${re[0].sub}", THD "${re[1].sub}"`);

    // 5. Collapse: one click, a thin bar with the tab, the plot's share, one undo entry, focus on the tab.
    await page.locator('[data-testid=fft-strip-collapse]').click();
    await page.waitForSelector('[data-testid=fft-strip-expand]');
    await page.waitForTimeout(400);
    const c = await canvasShare(page);
    const tab = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=fft-strip-expand]');
      const r = b.getBoundingClientRect();
      return { text: b.textContent.replace(/\s+/g, ' ').trim(), focus: document.activeElement === b, h: r.height, verdict: b.dataset.verdict ?? null, visible: r.width > 0 && r.top < innerHeight };
    });
    check(A, 'collapse: one click hides the strip to a thin bar with its tab in sight, naming the failing limits; one undo entry; the plot ≥ 60 % of 1440×900 with both panels open (D39)',
      c.bar < 20 && c.both && c.share >= 0.6 && tab.visible && tab.focus && /Headline figures/.test(tab.text) && /Limits: 2 of 2 fail/.test(tab.text) && tab.verdict === 'fail' && (await undoTitle(page)) === 'Undo Headline strip: collapse',
      `bar ${c.bar} px, plot ${(c.share * 100).toFixed(1)} %, tab "${tab.text}" (${Math.round(tab.h)} px, focus ${tab.focus})`);
    await page.keyboard.press('Control+z');
    const unfolded = !!(await page.waitForSelector('[data-testid=fft-strip-row]', { timeout: 5000 }).catch(() => null));
    const undone = (await page.locator('[data-testid=fft-redo]').getAttribute('title')) ?? '';
    await page.keyboard.press('Control+Shift+z');
    const refolded = !!(await page.waitForSelector('[data-testid=fft-strip-expand]', { timeout: 5000 }).catch(() => null));
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    await idle(page);
    await page.waitForSelector('[data-testid=fft-strip-expand]', { timeout: 20_000 });
    const kept = await page.evaluate((k) => ({ strip: JSON.parse(localStorage.getItem(k[0]) ?? '{}').collapsed, session: localStorage.getItem(k[1]) }), [KEY, SESSION]);
    saved.collapsedSession = kept.session;
    await page.locator('[data-testid=fft-strip-expand]').click();
    await page.waitForSelector('[data-testid=fft-strip-row]');
    await page.waitForTimeout(300);
    const shown = await canvasShare(page);
    const showUndo = await undoTitle(page);
    await page.keyboard.press('Control+z');
    const back = !!(await page.waitForSelector('[data-testid=fft-strip-expand]', { timeout: 5000 }).catch(() => null));
    check(A, 'collapse: undo shows the strip and redo collapses it; a reload keeps the bar (its key and the session); the tab brings the strip back (one entry, "show") with the plot under its full strip, and undo collapses it again',
      unfolded && refolded && undone === 'Redo Headline strip: collapse' && kept.strip === true && !!kept.session && showUndo === 'Undo Headline strip: show' && shown.bar > 60 && shown.share >= 0.55 && back,
      `undo shows ${unfolded} ("${undone}"), redo collapses ${refolded}; key collapsed ${kept.strip}; shown: "${showUndo}", strip ${shown.bar} px, plot ${(shown.share * 100).toFixed(1)} %; undo collapses ${back}`);
  } finally {
    await closeArea(A, context, page);
  }

  // 6. The session record alone and the strip's own key alone bring the limits back; the session also the bar.
  for (const [what, key, text, bar] of [['the session record alone', SESSION, saved?.collapsedSession, true], ['the strip\'s own key alone', KEY, saved?.strip, false]]) {
    ({ context, page } = await openArea(browser, base, `${A}-limits`, { viewport: VIEW, init: text ? [stored(key, text)] : [] }));
    try {
      await page.waitForSelector(bar ? '[data-testid=fft-strip-expand]' : '[data-testid=fft-strip-row]', { timeout: 20_000 });
      if (bar) {
        await page.locator('[data-testid=fft-strip-expand]').click();
        await page.waitForSelector('[data-testid=fft-strip-row]');
      }
      const t = [await tile(page, 'M-SNR'), await tile(page, 'M-THD')];
      check(A, `limits${bar ? ' and the collapsed bar' : ''} come back from ${what} in a fresh browser`, !!text && t[0].verdict === 'fail' && t[1].verdict === 'fail' && t[1].unit === '%',
        `SNR "${t[0].sub}", THD "${t[1].sub}"`);
    } finally {
      await closeArea(A, context, page);
    }
  }

  // 7. A tile showing "—" with a limit shows neither (IMD on a single tone); in Norwegian.
  const strip = JSON.stringify({ v: 1, tiles: [{ fig: 'M-SNR', limit: { dir: 'ge', value: 60, unit: 'dB' } }, { fig: 'M-SFDR', limit: { dir: 'ge', value: 100, unit: 'dBc' } }, { fig: 'M-IMD', limit: { dir: 'le', value: -60, unit: 'dBc' } }] });
  ({ context, page } = await openArea(browser, base, `${A}-limits`, { viewport: VIEW, init: [stored(KEY, strip), stored('site.lang', 'nb')] }));
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    await page.waitForTimeout(300);
    const t = [await tile(page, 'M-SNR'), await tile(page, 'M-SFDR'), await tile(page, 'M-IMD')];
    check(A, 'limits: a tile showing "—" (IMD on a single tone) shows neither pass nor fail, only its reason; the others in Norwegian ("✓ Godkjent", "✗ Underkjent")',
      t[2].empty && t[2].verdict === null && !t[2].mark && !/[≤≥]/.test(t[2].sub) && t[2].sub.length > 0 && /^✓\s*Godkjent$/.test(t[0].mark.trim()) && /^✗\s*Underkjent$/.test(t[1].mark.trim()),
      `IMD "${t[2].sub}" (${t[2].verdict}); SNR "${t[0].sub}", SFDR "${t[1].sub}"`);
  } finally {
    await closeArea(A, context, page);
  }

  // 8. Phone: the collapsed bar is a 40 px tab of its own; the plot keeps ≥ 60 % of 390×844.
  ({ context, page } = await openArea(browser, base, `${A}-limits`, { viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }));
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    await page.locator('[data-testid=fft-strip-collapse]').click();
    await page.waitForSelector('[data-testid=fft-strip-expand]');
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const st = document.querySelector('[data-testid=fft-stage]').getBoundingClientRect();
      const sp = document.querySelector('[data-testid=fft-strip]').getBoundingClientRect();
      const b = document.querySelector('[data-testid=fft-strip-expand]').getBoundingClientRect();
      return { share: (st.width * (Math.min(st.bottom, innerHeight) - sp.bottom)) / (innerWidth * innerHeight), tab: [Math.round(b.width), Math.round(b.height)], inside: b.bottom <= sp.bottom + 0.5, page: document.documentElement.scrollWidth - innerWidth };
    });
    check(A, 'phone 390×844: the collapsed strip is a bar with a tab of at least 40 px, the plot under it ≥ 60 % of the screen',
      m.tab[0] >= 40 && m.tab[1] >= 40 && m.inside && m.share >= 0.6 && m.page <= 0, `tab ${m.tab.join('×')} px in the bar ${m.inside}; plot ${(m.share * 100).toFixed(1)} %`);
  } finally {
    await closeArea(A, context, page);
  }
}
