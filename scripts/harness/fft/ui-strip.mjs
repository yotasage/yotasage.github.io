// Area `strip` of `npm run ui` (U4d-1, D38, docs/fft/notes-U4d-1.md): the headline strip above the plot. At 1440×900:
// on arrival the ADC preset above the plot across the stage; each of the seven presets on its fixture (the 12-bit ADC
// example; Radio/RF on Two-Tone IMD3; Interleaved ADC on 4-ch Interleaved) shows exactly D38's figures in order with
// each value equal to its home's (the results rail's row value, or a part of the row's sub-line for THD in % and f₀'s
// level and the RMS; HD2 and HD3 the Harmonics table's level) and a figure the analysis does not compute as "—" with
// its reason; a tile's click opens and flashes its home (the SFDR row with Results closed; Audio's HD2 in the dock's
// Harmonics table); Customize… is loaded on first use; a tick, a keyboard and a dragged reorder, a unit, a rail pin and
// a tile's menu each make one worded undo entry and the strip "Custom"; undo walks them all back and redo forward; the
// custom strip survives a reload, the session record alone and its own key alone; with cursors A and B the band power
// and SNR are offered and equal the Cursors tab's; the words in Norwegian; and at 390×844 one row swiped sideways, its
// targets 40 px, the plot at least 60 % under it. U4d-2a adds the limits and collapse (./ui-strip-limits.mjs), U4d-2b
// the meter view and the differences to a reference (./ui-strip-meter.mjs).
import { check, closeArea, idle, note, openArea, stored, waitFor } from './ui-lib.mjs';
import { runStripLimits } from './ui-strip-limits.mjs';
import { runStripMeter } from './ui-strip-meter.mjs';

const A = 'strip';
const VIEW = { width: 1440, height: 900 };
/** D38's presets, written out here (not read from the engine). */
const PRESETS = {
  adc: 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND',
  dac: 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND M-NF M-IMD',
  fom: 'M-ENOB M-SNDR M-FOMW M-FOMS M-SFDR M-JIT',
  rf: 'M-IMD M-IP3 M-SFDR M-NF M-NINT M-FUND',
  audio: 'M-THDN M-THD M-SNR H-2 H-3 M-FUND',
  ilv: 'M-ILV M-SFDR M-SNDR M-ENOB',
  // f₀, its level, THD in %, HD2, HD3, RMS (D38's order).
  power: 'M-FUND M-FUND.level M-THD H-2 H-3 M-STAT.rms',
  // U7g (BL324): a two-tone record's figures, which the untouched ADC preset becomes in two-tone mode.
  twotone: 'M-FUND M-FUND2 M-IMD M-IP3',
};
const FIXTURE = { rf: 'Two-Tone IMD3', ilv: '4-ch Interleaved' };

/** In the page: the strip's tiles, each compared with its home. */
function stripState() {
  const norm = (x) => (x ?? '').replace(/\s+/g, '');
  const strip = document.querySelector('[data-testid=fft-strip]');
  if (!strip) return null;
  const tiles = [...strip.querySelectorAll('[data-figure]')].map((c) => {
    const li = c.closest('li');
    const sub = li.querySelector('[class*=sub]')?.textContent ?? '';
    const value = c.dataset.value ?? null;
    let same = null;
    if (!c.dataset.empty) {
      const home = c.dataset.home ? document.querySelector(c.dataset.home) : null;
      if (!home) same = false;
      else if (c.dataset.figure.startsWith('C-')) same = norm(home.textContent).split('(')[0] === norm(value);
      else if (c.dataset.match === 'part') same = (home.querySelector('[data-part=sub]')?.textContent ?? '').split(/\s·\s|:\s/).map(norm).includes(norm(value));
      else same = norm(home.querySelector('[data-part=value]')?.textContent) === norm(value);
    }
    const r = c.getBoundingClientRect();
    return { fig: c.dataset.figure, value, empty: !!c.dataset.empty, shown: c.textContent.replace(/\s+/g, ' ').trim(), whole: li.textContent, sub, same, top: Math.round(li.getBoundingClientRect().top), w: r.width, h: r.height };
  });
  return { preset: strip.dataset.preset, presetName: document.querySelector('[data-testid=fft-strip-preset]')?.textContent, figs: tiles.map((t) => t.fig).join(' '), tiles };
}
const state = (page) => page.evaluate(stripState);
const fmtTiles = (s) => s.tiles.map((t) => `${t.fig} ${t.empty ? `— (${t.sub})` : `"${t.value}"${t.same ? '' : ' ≠ home'}`}`).join('; ');
const tilesOk = (s) => s.tiles.every((t) => (t.empty ? t.sub.length > 0 : t.same === true));
const undoTitle = (page) => page.locator('[data-testid=fft-undo]').getAttribute('title');
const isOpen = (page, attr) => page.evaluate((a) => document.querySelector('[data-testid=fft-shell]').hasAttribute(a), attr);

async function openCustomize(page) {
  if (!(await page.locator('[data-testid=fft-strip-panel]').count())) await page.locator('[data-testid=fft-strip-customize]').click();
  await page.waitForSelector('[data-testid=fft-strip-panel]', { timeout: 20_000 });
}
async function closePop(page) {
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-strip-panel], [data-testid=fft-tile-menu-panel]')), 3000);
}
async function choosePreset(page, p) {
  await openCustomize(page);
  await page.locator(`[data-testid=fft-strip-preset-${p}]`).check();
  await waitFor(page, async () => (await state(page))?.preset === p, 3000);
  await closePop(page);
}
async function dockHarmonics(page) {
  if (!(await isOpen(page, 'data-dock-open'))) await page.locator('[data-testid=fft-toggle-dock]').click();
  await page.locator('[data-testid=fft-dock-tab-harmonics]').click();
  await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-harmonics-table] tr[data-order="2"]')), 4000);
}
async function starter(page, name) {
  await page.getByRole('button', { name, exact: true }).click();
  await idle(page);
  await page.waitForTimeout(200);
}

export async function runStrip(browser, base) {
  let { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  let saved = null;
  try {
    // 1. Arrival: the ADC preset above the plot, across the stage.
    await page.waitForSelector('[data-testid=fft-strip]');
    const geo = await page.evaluate(() => {
      const b = (s) => document.querySelector(s).getBoundingClientRect();
      const st = b('[data-testid=fft-stage]'), sp = b('[data-testid=fft-strip]'), cv = b('[data-testid=fft-plot] canvas');
      return { left: sp.left - st.left, right: st.right - sp.right, top: sp.top - st.top, above: sp.bottom <= cv.top + 0.5, h: sp.height, w: sp.width };
    });
    let s = await state(page);
    check(A, 'arrival: the ADC preset (SNR, SINAD, ENOB, SFDR, THD, f₀) in one row across the top of the stage, above the plot, each value exactly its rail row\'s with a sub-line in words',
      s.preset === 'adc' && s.figs === PRESETS.adc && tilesOk(s) && geo.left === 0 && geo.right === 0 && geo.top === 0 && geo.above && new Set(s.tiles.map((t) => t.top)).size === 1 && s.tiles.every((t) => t.sub && !/[{}]/.test(t.sub)),
      `${s.presetName}: ${fmtTiles(s)}; strip ${Math.round(geo.w)}×${Math.round(geo.h)} px at the stage's top (${geo.left}, ${geo.right}, ${geo.top}), above the plot ${geo.above}`);
    note(A, 'the ADC tiles\' sub-lines', s.tiles.map((t) => `${t.fig}: ${t.sub}`).join('; '));

    // 2. Customize… is loaded on first use.
    const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.js(\?|$)/.test(e.name)).length);
    const before = await scripts();
    await openCustomize(page);
    const after = await scripts();
    check(A, 'Customize… opens its panel from a chunk loaded on first use (not in the first load, B-JS)', after > before, `scripts ${before} → ${after}`);
    await closePop(page);

    // 3. Each preset on its fixture: D38's figures in order, values equal their homes, "—" with the reason.
    await dockHarmonics(page);
    for (const p of ['adc', 'dac', 'fom', 'audio', 'power', 'rf', 'ilv']) {
      if (FIXTURE[p]) await starter(page, FIXTURE[p]);
      await choosePreset(page, p);
      await dockHarmonics(page);
      await idle(page);
      s = await state(page);
      check(A, `preset ${p}${FIXTURE[p] ? ` on ${FIXTURE[p]}` : ' on the 12-bit ADC example'}: exactly D38's figures in order, each value its home's or "—" with its reason`,
        s.preset === p && s.figs === PRESETS[p] && tilesOk(s), `${s.presetName}: ${fmtTiles(s)}`);
      if (p === 'dac') {
        const imd = s.tiles.find((t) => t.fig === 'M-IMD');
        check(A, 'a figure this analysis does not compute (IMD on a single tone) shows "—" with the reason under it, not hidden',
          !!imd && imd.empty && /—/.test(imd.shown) && /two-tone/i.test(imd.sub), imd ? `"${imd.shown}"` : 'no IMD tile');
      }
      if (p === 'rf') {
        const imd = s.tiles.find((t) => t.fig === 'M-IMD');
        check(A, 'with two tones the same IMD tile has its value, equal to the rail\'s IMD3 / IMD2 row', !!imd && !imd.empty && imd.same === true, imd ? `"${imd.value}"` : 'no tile');
      }
      if (FIXTURE[p]) await starter(page, '12-bit ADC (Diff)');
    }

    // 3b. U7g (BL324): the Two-Tone example from the ADC preset: the two-tone preset (f₁, f₂, IMD, IP3),
    // every tile its row's value; the rail lists f₂ and no THD, HD2 / HD3 or worst non-harmonic spur; Customize… and the
    // tiles name f₁ and f₂; the swap is part of the example's one undo entry; the Markers tab's dBc names its tone.
    {
    await choosePreset(page, 'adc');
    await starter(page, 'Two-Tone IMD3');
    await waitFor(page, async () => (await state(page))?.preset === 'twotone', 4000);
    s = await state(page);
    const rail = await page.evaluate(() => ['M-FUND2', 'M-IMD', 'M-IP3', 'M-THD', 'M-HD2', 'M-SFDR-NH'].filter((id) => document.querySelector(`[data-testid=fft-results-list] [data-metric="${id}"]`)).join(' '));
    const named = (f) => s.tiles.find((t) => t.fig === f)?.whole ?? '';
    check(A, 'Two-Tone from the ADC preset: the two-tone preset, every tile exactly its rail row\'s value, named f₁ and f₂; the rail lists f₂, IMD and IP3 and no THD, HD2 / HD3 or non-harmonic spur row',
      s.preset === 'twotone' && s.figs === PRESETS.twotone && tilesOk(s) && s.tiles.every((t) => !t.empty) && named('M-FUND').includes('f₁') && named('M-FUND2').includes('f₂') && rail === 'M-FUND2 M-IMD M-IP3',
      `${s.presetName}: ${fmtTiles(s)}; rail rows ${rail}`);
    await openCustomize(page);
    const ticks = await page.evaluate(() => ['M-FUND', 'M-FUND2', 'M-FUND.level'].map((f) => document.querySelector(`[data-testid="fft-strip-tick-${f}"]`)?.closest('label, li')?.textContent.trim() ?? ''));
    await closePop(page);
    check(A, 'Customize… names the two-tone tiles f₁, f₂ and "Level of f₁"', ticks[0].includes('f₁') && ticks[1].includes('f₂') && ticks[2].includes('f₁') && !ticks.join(' ').includes('f₀'), ticks.join(' | '));
    if (!(await isOpen(page, 'data-dock-open'))) await page.locator('[data-testid=fft-toggle-dock]').click();
    await page.locator('[data-testid=fft-dock-tab-markers]').click();
    const head = await page.locator('[data-testid=fft-marker-dbc-head]').textContent({ timeout: 5000 }).catch(() => '');
    check(A, 'the Markers tab\'s dBc says it is against f₂, the stronger tone of the Two-Tone example', head.trim() === 'dBc to f₂', `"${head}"`);
    await page.locator('[data-testid=fft-undo]').click();
    await waitFor(page, async () => (await state(page))?.preset === 'adc', 4000);
    const undone = await state(page);
    await page.locator('[data-testid=fft-redo]').click();
    await waitFor(page, async () => (await state(page))?.preset === 'twotone', 4000);
    const redone = await state(page);
    await starter(page, '12-bit ADC (Diff)');
    await waitFor(page, async () => (await state(page))?.preset === 'adc', 4000);
    const back = await state(page);
    check(A, 'the swap is in the example\'s one undo entry (undo: ADC, redo: two-tone) and a one-tone example brings the ADC preset back',
      undone.preset === 'adc' && redone.preset === 'twotone' && back.preset === 'adc' && back.figs === PRESETS.adc, `${undone.preset} → ${redone.preset} → ${back.preset}`);
    }

    // 4. A tile's click opens and flashes its home: SFDR's rail row (Results closed first), Audio's HD2 in the Harmonics table.
    await choosePreset(page, 'audio');
    if (await isOpen(page, 'data-right-open')) await page.locator('[data-testid=fft-toggle-right]').click();
    await page.locator('[data-testid=fft-strip] [data-figure="M-SNR"]').click();
    const fl1 = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="M-SNR"]')?.dataset.flash === '1'), 3000);
    const right = await isOpen(page, 'data-right-open');
    await page.locator('[data-testid=fft-dock-tab-spurs]').click();
    await page.locator('[data-testid=fft-strip] [data-figure="H-2"]').click();
    const fl2 = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-harmonics-table] tr[data-order="2"]')?.dataset.flash === '1'), 3000);
    s = await state(page);
    check(A, 'a tile\'s click opens its home and flashes it: SNR\'s rail row (the Results pane closed first), HD2\'s row in the dock\'s Harmonics table (from the Spurs tab)',
      !!fl1 && right && !!fl2 && s.tiles.find((t) => t.fig === 'H-2')?.same === true, `SNR row flash ${!!fl1}, Results open ${right}; H2 row flash ${!!fl2}`);

    // 5. Edits: each one undo entry, worded, the strip "Custom".
    await choosePreset(page, 'adc');
    const edits = [];
    const entry = async (what, fn, want) => {
      await fn();
      const ok = await waitFor(page, async () => want(await state(page)), 3000);
      edits.push({ what, ok: !!ok, label: await undoTitle(page), s: await state(page) });
    };
    await openCustomize(page);
    await entry('tick Noise floor', () => page.locator('[data-testid=fft-strip-tick-M-NF]').check(), (x) => x.figs.endsWith('M-NF'));
    await entry('↑ on its handle', async () => { await page.locator('[data-testid=fft-strip-handle-M-NF]').focus(); await page.keyboard.press('ArrowUp'); }, (x) => x.figs === 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-NF M-FUND');
    const focusKept = await page.evaluate(() => document.activeElement?.dataset.handle === 'M-NF');
    await entry('drag SNR to the THD row', async () => {
      const h = await page.locator('[data-testid=fft-strip-handle-M-SNR]').boundingBox();
      const row = await page.locator('[data-testid=fft-strip-handle-M-THD]').boundingBox();
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + ((row.y - h.y) * k) / 6);
      await page.mouse.up();
    }, (x) => x.figs === 'M-SNDR M-ENOB M-SFDR M-THD M-SNR M-NF M-FUND');
    await entry('THD in %', () => page.locator('[data-testid=fft-strip-unit-M-THD-pct]').click(), (x) => /%$/.test(x.tiles.find((t) => t.fig === 'M-THD')?.value ?? ''));
    await closePop(page);
    await entry('pin Integrated noise in the rail', () => page.locator('[data-testid=fft-pin-M-NINT]').click(), (x) => x.figs.endsWith('M-NINT'));
    const pressed = await page.locator('[data-testid=fft-pin-M-NINT]').getAttribute('aria-pressed');
    await entry('tile menu: move f₀ right', async () => { await page.locator('[data-testid="fft-tile-menu-M-FUND"]').click(); await page.locator('[data-testid=fft-tile-move-right]').click(); }, (x) => x.figs.endsWith('M-NINT M-FUND'));
    await entry('tile menu: remove SINAD', async () => {
      if (!(await page.locator('[data-testid=fft-tile-menu-panel]').count())) await page.locator('[data-testid="fft-tile-menu-M-SNDR"]').click();
      else { await closePop(page); await page.locator('[data-testid="fft-tile-menu-M-SNDR"]').click(); }
      await page.locator('[data-testid=fft-tile-remove]').click();
    }, (x) => !x.figs.includes('M-SNDR'));
    await entry('unpin Integrated noise in the rail', () => page.locator('[data-testid=fft-pin-M-NINT]').click(), (x) => !x.figs.includes('M-NINT'));
    const last = edits.at(-1).s;
    const thd = last.tiles.find((t) => t.fig === 'M-THD');
    check(A, 'Customize (a tick, ↑ on a handle with the focus kept, a drag), the THD unit, a rail pin and a tile\'s menu (move, remove) each change the strip as asked, with a worded undo entry, the strip "Custom"',
      edits.every((e) => e.ok && /Headline strip: /.test(e.label ?? '')) && focusKept && pressed === 'true' && last.preset === 'custom' && /Custom/.test(last.presetName),
      edits.map((e) => `${e.what}: ${e.ok ? 'ok' : 'NOT DONE'} ("${e.label}")`).join('; ') + `; focus kept ${focusKept}; pin pressed ${pressed}; now ${last.presetName}: ${last.figs}`);
    check(A, 'THD in % shows exactly the part of the THD row\'s sub-line in %, and its sub-line the dBc value', !!thd && thd.same === true && /dBc/.test(thd.sub), thd ? `"${thd.value}", sub "${thd.sub}"` : 'no tile');

    // 6. Undo walks every entry back to ADC, redo forward again.
    const custom = last.figs;
    let n = 0;
    while (n < 20 && (await state(page)).figs !== PRESETS.adc) { await page.keyboard.press('Control+z'); n++; await page.waitForTimeout(60); }
    const atAdc = (await state(page)).figs === PRESETS.adc;
    for (let k = 0; k < n; k++) { await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(60); }
    const redone = (await state(page)).figs;
    check(A, 'undo takes the edits back one entry each to the ADC preset, redo brings them all again', atAdc && n === edits.length && redone === custom,
      `${n} undos for ${edits.length} edits, at ADC ${atAdc}; redo → ${redone}`);

    // 7. A reload keeps the custom strip; the session record alone and the strip's own key alone each bring it back.
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'load' });
    await idle(page);
    await page.waitForSelector('[data-testid=fft-strip]');
    const reloaded = await state(page);
    saved = await page.evaluate(() => ({ session: localStorage.getItem('ys.fft.session.v1'), strip: localStorage.getItem('ys.fft.strip.v1') }));
    check(A, 'a reload keeps the custom strip (order and the THD unit)', reloaded.figs === custom && reloaded.tiles.find((t) => t.fig === 'M-THD')?.value?.endsWith('%'), `${reloaded.figs}`);
  } finally {
    await closeArea(A, context, page);
  }
  const custom = saved ? JSON.parse(saved.strip ?? '{}') : null;
  const want = custom?.tiles?.map((t) => t.fig).join(' ');
  for (const [what, key, text] of [['the session record alone (its file, `ys.fft.session.v1`)', 'ys.fft.session.v1', saved?.session], ['the strip\'s own key alone (`ys.fft.strip.v1`)', 'ys.fft.strip.v1', saved?.strip]]) {
    ({ context, page } = await openArea(browser, base, A, { viewport: VIEW, init: text ? [stored(key, text)] : [] }));
    try {
      await page.waitForSelector('[data-testid=fft-strip]');
      const got = await state(page);
      check(A, `the custom strip comes back from ${what} in a fresh browser`, !!want && got.figs === want, `${got.figs} (want ${want})`);
    } finally {
      await closeArea(A, context, page);
    }
  }

  // 8. The band: with A and B placed the band power and SNR are offered and equal the Cursors tab's; their click opens Cursors.
  ({ context, page } = await openArea(browser, base, A, { viewport: VIEW }));
  try {
    await openCustomize(page);
    const offeredBefore = await page.locator('[data-testid=fft-strip-tick-C-POWER]').count();
    await closePop(page);
    const c = await page.locator('[data-testid=fft-plot] canvas').boundingBox();
    await page.mouse.move(c.x + c.width * 0.3, c.y + c.height * 0.5);
    await page.keyboard.down('Alt');
    await page.mouse.move(c.x + c.width * 0.3 + 1, c.y + c.height * 0.5);
    await page.keyboard.press('c');
    await page.mouse.move(c.x + c.width * 0.45, c.y + c.height * 0.5);
    await page.keyboard.press('Shift+C');
    await page.keyboard.up('Alt');
    await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-chip-band-power]')), 8000);
    await openCustomize(page);
    const offered = await page.locator('[data-testid=fft-strip-tick-C-POWER]').count();
    await page.locator('[data-testid=fft-strip-tick-C-POWER]').check();
    await page.locator('[data-testid=fft-strip-tick-C-SNR]').check();
    await closePop(page);
    const st = page.locator('[data-testid=fft-status-tab-cursors]');
    if (await st.count()) await st.click();
    else await page.locator('[data-testid=fft-dock-tab-cursors]').click();
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursors-tab]')?.dataset.fresh === '1'), 8000);
    const s = await state(page);
    const bandTiles = s.tiles.filter((t) => t.fig.startsWith('C-'));
    await page.locator('[data-testid=fft-dock-tab-harmonics]').click();
    await page.locator('[data-testid=fft-strip] [data-figure="C-POWER"]').click();
    const fl = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursor-power]')?.closest('tr')?.dataset.flash === '1'), 3000);
    check(A, 'with cursors A and B placed, Customize offers the band power and band SNR (not before); as tiles they equal the Cursors tab\'s and a click opens and flashes its row',
      offeredBefore === 0 && offered === 1 && bandTiles.length === 2 && bandTiles.every((t) => t.same === true) && !!fl, `offered before ${offeredBefore}, after ${offered}; ${bandTiles.map((t) => `${t.fig} "${t.value}" ${t.same ? '=' : '≠'}`).join(', ')}; flash ${!!fl}`);
  } finally {
    await closeArea(A, context, page);
  }

  // 9. Norwegian.
  ({ context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored('site.lang', 'nb')] }));
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb');
    await page.waitForSelector('[data-testid=fft-strip]');
    const s = await state(page);
    const btn = await page.locator('[data-testid=fft-strip-customize]').textContent();
    check(A, 'NB: the strip in Norwegian (Tilpass…, Forhåndsvalg named, the SNR sub-line "Uten H2–H10", f₀ "Koherent" or "Ikke-koherent")',
      /^Tilpass…/.test(btn) && s.tiles[0].sub.startsWith('Uten H2') && /koherent/i.test(s.tiles.at(-1).sub) && tilesOk(s), `"${btn}"; ${s.tiles.map((t) => t.sub).join(' | ')}`);
  } finally {
    await closeArea(A, context, page);
  }

  // 10. Phone: one row swiped sideways, 40 px targets, the plot at least 60 % under it.
  ({ context, page } = await openArea(browser, base, A, { viewport: { width: 390, height: 844 }, device: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }));
  try {
    await page.waitForSelector('[data-testid=fft-strip]');
    const m = await page.evaluate(() => {
      const row = document.querySelector('[data-testid=fft-strip-row]');
      const st = document.querySelector('[data-testid=fft-stage]').getBoundingClientRect();
      const sp = document.querySelector('[data-testid=fft-strip]').getBoundingClientRect();
      const tops = new Set([...row.children].map((li) => Math.round(li.getBoundingClientRect().top)));
      const small = [...document.querySelectorAll('[data-testid=fft-strip] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.width < 39.5 || r.height < 39.5); }).map((b) => b.dataset.testid);
      return { rows: tops.size, scroll: row.scrollWidth, client: row.clientWidth, small, share: (st.width * (Math.min(st.bottom, innerHeight) - sp.bottom)) / (innerWidth * innerHeight), stripH: sp.height, page: document.documentElement.scrollWidth - innerWidth };
    });
    const r = await page.locator('[data-testid=fft-strip-row]').boundingBox();
    await page.mouse.move(r.x + r.width * 0.8, r.y + r.height / 2);
    await page.evaluate(() => document.querySelector('[data-testid=fft-strip-row]').scrollBy({ left: 400 }));
    const scrolled = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-strip-row]').scrollLeft > 0), 2000);
    check(A, 'phone 390×844: the tiles in one row that scrolls sideways for more (the page does not), every strip target at least 40 px, the plot at least 60 % of the screen under the strip',
      m.rows === 1 && m.scroll > m.client && !!scrolled && m.page <= 0 && m.small.length === 0 && m.share >= 0.6,
      `rows ${m.rows}, row ${m.scroll}/${m.client} px, scrolled ${!!scrolled}, page +${m.page}; small ${m.small.join(' ') || 'none'}; strip ${Math.round(m.stripH)} px; plot ${(m.share * 100).toFixed(1)} %`);
  } finally {
    await closeArea(A, context, page);
  }

  // U4d-2a: the limits and collapse (ui-strip-limits.mjs).
  await runStripLimits(browser, base);
  // U4d-2b: the meter view and the differences to a reference (ui-strip-meter.mjs).
  await runStripMeter(browser, base);
}
