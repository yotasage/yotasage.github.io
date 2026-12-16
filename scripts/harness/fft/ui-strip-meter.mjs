// Area `strip`, part three (U4d-2b, D38, docs/fft/notes-U4d-2b.md): the headline strip's meter view and its
// differences to a reference dataset, run by ui-strip.mjs after the limits. The meter view (▣ at the strip's end) fills
// the stage with the strip's own tiles and values in large type, one undo entry, the plot under it inert; its type at
// 1440×900, 1280×800 and 390×844 (reported) with nothing cut off or overlapping; a failing limit shows as on the strip;
// Escape, ▣ and "Back to plot" give the plot back with its zoom and cursor as they were; reload, the strip's key, undo
// and redo keep it. With three datasets the strip follows the analysed one (its values are that dataset's Compare row);
// a reference chosen in Customize… gives each tile its difference, equal to the Compare tab's numbers for two
// references, one undo entry naming it, kept on reload, undone and redone; a reference without the figure shows "Δ —"
// with the reason, and the reference itself analysed says so.
import { check, closeArea, idle, openArea, plot, stored, waitFor } from './ui-lib.mjs';

const A = 'strip';
const KEY = 'ys.fft.strip.v1';
const METER = '[data-testid=fft-meter]';
const undoTitle = (page) => page.locator('[data-testid=fft-undo]').getAttribute('title');
/** The figures and values the strip (or the meter view) shows, in order. */
const tiles = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-strip] [data-figure]')].map((e) => `${e.dataset.figure}=${e.dataset.value ?? '—'}`));

/** In the page: the meter view's type and fit (every value whole inside its tile, the tiles inside the grid, apart). */
const meterFit = (page) => page.evaluate((sel) => {
  const g = document.querySelector(sel);
  if (!g) return null;
  const gr = g.getBoundingClientRect();
  const lis = [...g.children];
  const bad = [];
  const boxes = lis.map((li) => li.getBoundingClientRect());
  lis.forEach((li, i) => {
    const r = boxes[i];
    const fig = li.dataset.tile;
    if (r.left < gr.left - 0.5 || r.right > gr.right + 0.5 || r.top < gr.top - 0.5 || r.bottom > gr.bottom + 0.5) bad.push(`${fig} outside the grid`);
    for (let k = i + 1; k < boxes.length; k++) {
      const o = boxes[k];
      if (r.left < o.right - 0.5 && o.left < r.right - 0.5 && r.top < o.bottom - 0.5 && o.top < r.bottom - 0.5) bad.push(`${fig} overlaps ${lis[k].dataset.tile}`);
    }
    const main = li.querySelector('[data-figure]');
    for (const part of main.children) {
      const p = part.getBoundingClientRect();
      if (p.bottom > r.bottom + 0.5 || p.right > r.right + 0.5) bad.push(`${fig}: a line outside its tile`);
    }
    const v = main.querySelector('[class*=value]');
    if (v.scrollWidth > v.clientWidth + 1 || v.getBoundingClientRect().right > r.right + 0.5) bad.push(`${fig}: value cut`);
  });
  const v0 = g.querySelector('[class*=value]');
  const stage = document.querySelector('[data-testid=fft-stage]').getBoundingClientRect();
  const strip = document.querySelector('[data-testid=fft-strip]').getBoundingClientRect();
  return {
    px: parseFloat(getComputedStyle(v0).fontSize),
    cols: g.style.getPropertyValue('--cols'),
    n: lis.length,
    capHeight: Math.round(parseFloat(getComputedStyle(v0).fontSize) * 0.73),
    fills: Math.abs(strip.top - stage.top) < 1 && Math.abs(strip.bottom - stage.bottom) < 1 && Math.abs(strip.width - stage.width) < 1,
    bad,
  };
}, METER);

/** The plot's view and cursors (its data-* without the frame count and the hover). */
const plotView = async (page) => {
  const d = await plot(page);
  const c = await page.evaluate(() => { const o = document.querySelector('[data-testid=fft-cursors]'); return { a: o?.dataset.a ?? '', pa: o?.dataset.pa ?? '' }; });
  return d ? JSON.stringify({ xlim: d.xlim, ylim: d.ylim, zoomed: d.zoomed, tab: d.tab, a: c.a, pa: c.pa }) : '';
};

async function meterOn(page, how = 'toggle') {
  if (how === 'toggle') await page.locator('[data-testid=fft-strip-meter]').click();
  await page.waitForSelector(METER, { timeout: 20_000 });
  await page.waitForTimeout(250);
}

async function oneSize(browser, base, width, height) {
  const { context, page } = await openArea(browser, base, `${A}-meter-${width}`, { viewport: { width, height }, init: [stored('site.theme', 'light')] });
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    const before = await tiles(page);
    await meterOn(page);
    const f = await meterFit(page);
    const after = await tiles(page);
    check(A, `meter view at ${width}×${height}: the strip's tiles and values in large type, nothing cut off or overlapping, the stage filled`,
      !!f && f.fills && f.bad.length === 0 && after.join() === before.join() && f.px >= (width < 768 ? 28 : 60),
      f ? `value ${f.px} px (cap height ≈ ${f.capHeight} px), ${f.n} tiles in ${f.cols} columns; ${f.bad.join('; ') || 'all whole'}; same values ${after.join() === before.join()}` : 'no meter view');
    return f;
  } finally {
    await closeArea(`${A}-meter-${width}`, context, page);
  }
}

export async function runStripMeter(browser, base) {
  // 1. The meter view at 1440×900: on, a failing limit, the plot's view kept, Escape, Back, reload, the key, undo.
  let { context, page } = await openArea(browser, base, `${A}-meter`, { viewport: { width: 1440, height: 900 }, init: [stored('site.theme', 'light')] });
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    // A zoom (T, Zoom to tone) and cursor A (C) on the plot first.
    const canvas = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.5);
    await page.keyboard.press('t');
    await page.waitForTimeout(400);
    await page.keyboard.press('c');
    await page.waitForTimeout(400);
    const view0 = await plotView(page);
    // A limit SNR fails (≥ 90 dB) from the tile's menu.
    await page.locator('[data-testid="fft-tile-menu-M-SNR"]').click();
    await page.waitForSelector('[data-testid=fft-tile-menu-panel] [data-testid=fft-limit-value]', { timeout: 20_000 });
    await page.locator('[data-testid=fft-tile-menu-panel] [data-testid=fft-limit-dir-ge]').click();
    await page.locator('[data-testid=fft-tile-menu-panel] [data-testid=fft-limit-value]').fill('90');
    await page.locator('[data-testid=fft-tile-menu-panel] [data-testid=fft-limit-set]').click();
    await page.waitForTimeout(200);
    const strip0 = await tiles(page);
    const past0 = await page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.getAttribute('title'));
    await meterOn(page);
    const m = await page.evaluate(() => {
      const st = document.querySelector('[data-testid=fft-strip]');
      const li = document.querySelector('[data-testid=fft-meter] li[data-tile="M-SNR"]');
      const plotEl = document.querySelector('[data-testid=fft-plot]');
      const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      return {
        meter: st?.hasAttribute('data-meter'),
        pressed: document.querySelector('[data-testid=fft-strip-meter]')?.getAttribute('aria-pressed'),
        verdict: li?.dataset.verdict,
        word: li?.querySelector('[data-testid="fft-tile-verdict-M-SNR"]')?.textContent ?? '',
        border: li ? getComputedStyle(li).borderTopColor : '',
        inert: !!plotEl?.closest('[inert]'),
        covered: !!hit?.closest('[data-testid=fft-strip]'),
        focus: document.activeElement?.dataset?.testid ?? '',
      };
    });
    const strip1 = await tiles(page);
    const t1 = await undoTitle(page);
    check(A, '▣ opens the meter view: the strip\'s figures and values fill the stage, one undo entry, the plot under it covered and inert, the focus on ▣ (pressed)',
      m.meter && m.pressed === 'true' && strip1.join() === strip0.join() && /^Undo Headline strip: meter view/.test(t1) && t1 !== past0 && m.inert && m.covered && m.focus === 'fft-strip-meter',
      `values same ${strip1.join() === strip0.join()} (${strip1.slice(0, 3).join(', ')}…); "${t1}"; inert ${m.inert}, covered ${m.covered}, focus ${m.focus}`);
    const bad = await page.evaluate(() => { const e = document.createElement('span'); e.style.color = 'var(--pl-bad)'; document.querySelector('[data-testid=fft-meter]').appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; });
    check(A, 'a failing limit shows in the meter view as on the strip: the status colour, ✗ and the word',
      m.verdict === 'fail' && /Fail/.test(m.word) && m.border === bad, `verdict ${m.verdict}, "${m.word}", border ${m.border} (bad ${bad})`);
    // Escape, then ▣ again and "Back to plot".
    await page.keyboard.press('Escape');
    const e1 = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-meter]')), 3000);
    const view1 = await plotView(page);
    const inert1 = await page.evaluate(() => !!document.querySelector('[data-testid=fft-plot]')?.closest('[inert]'));
    await meterOn(page);
    await page.locator('[data-testid=fft-strip-plot]').click();
    const e2 = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-meter]')), 3000);
    await meterOn(page);
    await page.locator('[data-testid=fft-strip-meter]').click();
    const e3 = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-meter]')), 3000);
    const view2 = await plotView(page);
    const t2 = await undoTitle(page);
    check(A, 'Escape, "Back to plot" and ▣ again each give the plot back with its zoom and cursor as they were (one undo entry each)',
      !!e1 && !!e2 && !!e3 && !inert1 && view1 === view0 && view2 === view0 && /"zoomed":"1"/.test(view0) && /"a":"\d/.test(view0) && /^Undo Headline strip: back to the plot/.test(t2),
      `Escape ${!!e1}, Back ${!!e2}, ▣ ${!!e3}; inert after ${inert1}; view kept ${view1 === view0 && view2 === view0} (${view0.slice(0, 120)}); "${t2}"`);
    // Kept: reload, the key; undo and redo.
    await meterOn(page);
    await page.waitForTimeout(800);
    const key = await page.evaluate((k) => localStorage.getItem(k), KEY);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    const back = await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-meter]')), 20_000);
    const valsR = await tiles(page);
    await page.locator('[data-testid=fft-strip-plot]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=fft-undo]').click();
    const u = await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-meter]')), 3000);
    await page.locator('[data-testid=fft-redo]').click();
    const r = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-meter]')), 3000);
    check(A, 'the meter view is kept under the strip\'s key and over a reload (same values); undo brings it back and redo takes it away',
      /"meter":true/.test(key ?? '') && !!back && valsR.join() === strip0.join() && !!u && !!r,
      `key ${key?.slice(0, 40)}…${key?.slice(-30)}; after reload ${!!back} (same values ${valsR.join() === strip0.join()}); undo ${!!u}, redo ${!!r}`);
  } finally {
    await closeArea(`${A}-meter`, context, page);
  }

  // 2. The meter view's type at the three window sizes.
  for (const [w, h] of [[1440, 900], [1280, 800], [390, 844]]) await oneSize(browser, base, w, h);

  // 3. Compare: the strip follows the analysed dataset; the differences to a reference equal the Compare tab's.
  ({ context, page } = await openArea(browser, base, `${A}-ref`, { viewport: { width: 1440, height: 900 } }));
  try {
    await page.waitForSelector('[data-testid=fft-strip-row]');
    for (const label of ['Non-coherent Audio', 'Two-Tone IMD3']) {
      await page.locator('[data-testid=fft-left-pane]').getByRole('button', { name: label, exact: true }).click();
      await idle(page, 30_000);
    }
    const status = page.locator('[data-testid=fft-status-tab-compare]');
    if (await status.count()) await status.click();
    else await page.locator('[data-testid=fft-dock-tab-compare]').click();
    await page.waitForSelector('[data-testid=fft-compare]', { timeout: 15_000 });
    const COLS = { 'M-SNDR': 5, 'M-ENOB': 6, 'M-SNR': 7, 'M-THD': 8, 'M-SFDR': 9 };
    const cmp = () => page.evaluate((cols) => [...document.querySelectorAll('[data-testid=fft-compare-row]')].map((r) => ({
      name: r.dataset.name, active: r.dataset.active === '1', done: r.dataset.state === 'done',
      v: Object.fromEntries(Object.entries(cols).map(([f, i]) => [f, Number(r.cells[i]?.textContent)])),
    })), COLS);
    const num = (s) => Number(String(s ?? '').replace(/[^\d.+-]/g, ''));
    const strip = () => page.evaluate((figs) => Object.fromEntries(figs.map((f) => {
      const t = document.querySelector(`[data-testid=fft-tile-${f}]`);
      const d = document.querySelector(`[data-testid=fft-tile-delta-${f}]`);
      return [f, { value: t?.dataset.value ?? null, delta: d?.dataset.delta ?? null, exact: d?.dataset.deltaExact ?? null, title: d?.getAttribute('title') ?? '' }];
    })), Object.keys(COLS));
    const done = () => waitFor(page, async () => { const c = await cmp(); return c.length === 3 && c.every((x) => x.done) ? c : null; }, 30_000);
    // The strip follows the analysed dataset: two of them made active in turn.
    const follows = [];
    for (const k of [1, 0]) {
      await page.locator('[data-testid=fft-dataset-name]').nth(k).click();
      await idle(page, 30_000);
      const c = await done();
      const act = c && c.find((x) => x.active);
      const s = await strip();
      follows.push(!!act && Object.keys(COLS).every((f) => Math.abs(num(s[f].value) - act.v[f]) < 1e-9) ? act.name : `no (${act?.name}: ${JSON.stringify(s['M-SNR'])})`);
    }
    check(A, 'with three datasets the strip follows the analysed one: its SNR, SINAD, ENOB, THD and SFDR are that dataset\'s Compare row',
      follows.every((x) => !x.startsWith('no')), follows.join('; '));
    // A reference chosen in Customize…: two references in turn, the differences against the Compare tab's numbers.
    const pickRef = async (name) => {
      await page.locator('[data-testid=fft-strip-customize]').click();
      await page.waitForSelector('[data-testid=fft-strip-ref]');
      // The page's own list (P50: no native <select>): the button, then the option with the dataset's name.
      await page.locator('[data-testid=fft-strip-ref]').click();
      const opt = page.locator('[data-testid=fft-strip-ref-list] [role=option]').filter({ hasText: name }).first();
      await opt.click();
      await page.waitForTimeout(100);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    };
    const rows = [];
    let okAll = true;
    const c0 = await done();
    const act = c0.find((x) => x.active);
    for (const ref of c0.filter((x) => !x.active)) {
      await pickRef(ref.name);
      const s = await waitFor(page, async () => { const x = await strip(); return Object.values(x).every((d) => d.exact !== null || d.delta === '—') ? x : null; }, 20_000) || (await strip());
      for (const f of Object.keys(COLS)) {
        const want = act.v[f] - ref.v[f];
        const shown = num(s[f].delta);
        // U7g (BL324): a two-tone reference has no THD (the Compare tab shows "—"): the difference is "—" too.
        const ok = Number.isNaN(want)
          ? s[f].delta === '—'
          : s[f].delta !== null && s[f].delta !== '—' && Math.abs(shown - want) <= 0.0101 && Math.abs(Number(s[f].exact) - want) <= 0.0101;
        okAll &&= ok;
        if (!ok || f === 'M-SNR') rows.push(`${f} vs ${ref.name.slice(0, 14)}: ${s[f].delta} (Compare ${act.v[f]} − ${ref.v[f]} = ${want.toFixed(2)})`);
      }
    }
    const tRef = await undoTitle(page);
    const refs = c0.filter((x) => !x.active).map((x) => x.name);
    check(A, 'a reference chosen in Customize… gives each tile its difference, equal to the Compare tab\'s numbers within the last digit (two references), one undo entry naming it',
      okAll && rows.length >= 2 && tRef === `Undo Headline strip: differences to ${refs[1]}`, `${rows.join('; ')}; "${tRef}"`);
    // Undo walks the references back (the first, then none) and redo forward.
    const vsNow = () => page.evaluate(() => document.querySelector('[data-testid=fft-strip-vs]')?.textContent ?? '');
    await page.locator('[data-testid=fft-undo]').click();
    const u1 = await waitFor(page, async () => ((await vsNow()).includes(refs[0]) ? vsNow() : null), 3000);
    await page.locator('[data-testid=fft-undo]').click();
    const u2 = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid^=fft-tile-delta-]') && !document.querySelector('[data-testid=fft-strip-vs]')), 3000);
    await page.locator('[data-testid=fft-redo]').click();
    await page.locator('[data-testid=fft-redo]').click();
    const r2 = await waitFor(page, async () => ((await vsNow()).includes(refs[1]) ? vsNow() : null), 3000);
    check(A, 'undo walks the reference back (the first, then none: no differences) and redo forward',
      !!u1 && u2 === true && !!r2, `undo "${u1}", then none ${u2}; redo "${r2}"`);
    // Without the figure: the DAC preset's IMD on the two-tone dataset against the 12-bit example (no second tone).
    await page.locator('[data-testid=fft-strip-customize]').click();
    await page.locator('[data-testid=fft-strip-preset-dac]').check();
    await page.keyboard.press('Escape');
    const twoTone = c0.find((x) => /imd|two/i.test(x.name));
    const adc = c0.find((x) => /adc_12bit/.test(x.name));
    await pickRef(adc.name);
    await page.locator('[data-testid=fft-dataset-name]').filter({ hasText: twoTone.name }).click();
    await idle(page, 30_000);
    const imd = await waitFor(page, () => page.evaluate(() => {
      const d = document.querySelector('[data-testid=fft-tile-delta-M-IMD]');
      return d && d.dataset.delta === '—' ? { text: d.textContent, title: d.getAttribute('title') } : null;
    }), 20_000);
    await page.locator('[data-testid=fft-dataset-name]').filter({ hasText: adc.name }).click();
    await idle(page, 30_000);
    const self = await waitFor(page, () => page.evaluate(() => {
      const d = document.querySelector('[data-testid=fft-tile-delta-M-SNR]');
      return d && d.dataset.delta === 'self' ? d.textContent : null;
    }), 20_000);
    check(A, 'a reference without the figure shows "Δ —" with the reason (IMD against a record without a second tone); with the reference analysed the tiles say it is the reference',
      !!imd && /^Δ —/.test(imd.text) && /Needs two-tone mode/.test(imd.title) && self === 'The reference', `IMD ${imd ? `"${imd.text}" (${imd.title})` : 'none'}; SNR "${self}"`);
    // Kept on reload.
    await page.locator('[data-testid=fft-dataset-name]').filter({ hasText: twoTone.name }).click();
    await idle(page, 30_000);
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    const kept = await waitFor(page, () => page.evaluate(() => {
      const d = document.querySelector('[data-testid=fft-tile-delta-M-SNR]')?.dataset.delta;
      return d && /^[+-]?\d/.test(d) ? d : null;
    }), 30_000);
    const vs = await page.locator('[data-testid=fft-strip-vs]').textContent().catch(() => '');
    check(A, 'the reference is kept over a reload: the differences come back, the reference named under Customize…',
      !!kept && (vs ?? '').includes(adc.name.slice(0, 8)), `after reload SNR ${kept}, "${vs}"`);
  } finally {
    await closeArea(`${A}-ref`, context, page);
  }
}
