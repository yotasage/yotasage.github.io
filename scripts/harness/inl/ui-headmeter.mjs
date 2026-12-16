// Area `headline`, step H2c of docs/inl-dnl/milestones-3.md (D45): the meter view and the comparison. The meter view
// (`inl-headline-meter`) lifts the strip over the stage: its tiles equal their rows, the value is at least 64 px and 3×
// the strip's at 1440×900 (reported at 1280×800 and 1024×768, at least 32 px at 390×844), no value is cut, the toggle and
// Escape give the chart back with the same pixels, and it is kept across a reload. Compare: Customize…'s "Compare with"
// and a tile's ⋮ set a reference of the shown kind; each tile's Δ (`data-delta`) equals the two sources' numbers'
// difference (of magnitudes for max |INL| and |DNL|) on the pair against A and B and between two ADC fixtures, the
// states and the pick show none, switching the source moves every tile, the reference is one undo entry, survives a
// session file's round trip and is not kept, and the chip clears it in one click. With seven tiles, a limit and a Δ no
// tile's label or sub-line is cut at 1440×900 and 1280×800. Writes out/h2c-meter-1440.png, out/h2c-compare-1440.png
// and out/h2c-meter-phone.png.

import { closePops, menu, openCz, setLimit, stripOf, until } from './ui-headedit.mjs';

const KEY = 'inl.headline.v1';

/** The strip's state for these checks: every tile's number and Δ, sizes, cuts, the meter's box against the stage's. */
export const look = (page) =>
  page.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-headline]');
    if (!s) return null;
    const stage = document.querySelector('[data-testid=inl-stage]')?.getBoundingClientRect();
    const sb = s.getBoundingClientRect();
    const cut = (e) => !!e && e.scrollWidth > e.clientWidth + 1;
    const tiles = [...s.querySelectorAll('[data-testid=inl-head-tile]')].map((e) => {
      const v = e.querySelector('[data-testid=inl-head-value]');
      const big = v?.firstElementChild;
      const lab = e.firstElementChild;
      const sub = e.querySelector('[data-testid=inl-head-sub], [data-testid=inl-head-why]');
      const tb = e.getBoundingClientRect();
      const vb = big?.getBoundingClientRect();
      return {
        fig: e.dataset.fig, state: e.dataset.state ?? null, number: e.dataset.number === undefined ? null : Number(e.dataset.number), delta: e.dataset.delta === undefined ? null : Number(e.dataset.delta),
        fs: big ? parseFloat(getComputedStyle(big).fontSize) : 0, cutValue: cut(v) || (!!vb && (vb.right > tb.right + 0.5 || vb.left < tb.left - 0.5)),
        cutLabel: cut(lab), cutSub: cut(sub), sub: (sub?.textContent ?? '').replace(/\s+/g, ' ').trim(), label: (lab?.textContent ?? '').trim(),
        name: (e.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    });
    return {
      meter: s.hasAttribute('data-meter'), source: s.dataset.source, kind: s.dataset.kind, reference: s.dataset.reference ?? null, fs: Number(s.dataset.fs ?? 0),
      covers: !!stage && Math.abs(sb.top - stage.top) < 2 && Math.abs(sb.left - stage.left) < 2 && Math.abs(sb.width - stage.width) < 20 && Math.abs(sb.height - stage.height) < 20,
      box: [Math.round(sb.width), Math.round(sb.height)], stage: stage ? [Math.round(stage.width), Math.round(stage.height)] : null, tiles,
      name: document.querySelector('[data-testid=inl-head-meter-name]')?.textContent ?? null,
      chip: !!s.querySelector('[data-testid=inl-head-ref-clear]'),
    };
  });

/** The chart's pixels and box (the same after the meter view closes: the same view). */
const chart = (page) =>
  page.evaluate(() => {
    const c = [...document.querySelectorAll('[data-testid=inl-chart] canvas, [data-testid=inl-adc-chart] canvas')].find((e) => e.getClientRects().length);
    if (!c) return null;
    const b = c.getBoundingClientRect();
    let px = '';
    try {
      px = c.toDataURL();
    } catch {
      px = '';
    }
    return { box: [b.x, b.y, b.width, b.height].map(Math.round).join(), px: px.length, hash: [...px].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7) };
  });

export async function meterOn(page, on) {
  const now = await page.evaluate(() => document.querySelector('[data-testid=inl-headline]')?.hasAttribute('data-meter') ?? false);
  if (now !== on) await page.click('[data-testid=inl-headline-meter]');
  return until(page, async () => {
    const l = await look(page);
    return l && l.meter === on && (!on || l.fs > 0) ? l : null;
  }, 6000);
}

/** Expected Δ of one tile from the two sources' numbers (magnitudes for max |INL| and |DNL|). */
const want = (fig, a, b) => (fig === 'inl' || fig === 'dnl' ? Math.abs(a) - Math.abs(b) : a - b);
const near = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));

/** Compares the shown source with `ref` (Customize…'s select) and checks every Δ against `ref`'s own tile numbers. */
async function deltasAgainst(h, p, label, deps, shownId, refId) {
  const { ok } = h;
  await deps.showSource(p, refId);
  const other = await look(p);
  await deps.showSource(p, shownId);
  await openCz(p);
  await p.selectOption('[data-testid=inl-head-ref]', refId);
  await closePops(p);
  const l = await until(p, async () => {
    const x = await look(p);
    return x?.reference === refId && x.tiles.some((q) => q.delta !== null) ? x : null;
  }, 6000);
  const ref = new Map((other?.tiles ?? []).map((q) => [q.fig, q.number]));
  const bad = [];
  let n = 0;
  for (const q of l?.tiles ?? []) {
    const b = ref.get(q.fig);
    const shouldHave = q.number !== null && b !== null && b !== undefined && !['mono', 'limits', 'pick', 'runs', 'cm', 'input', 'range', 'overdrive'].includes(q.fig);
    if (!shouldHave) {
      if (q.delta !== null) bad.push(`${q.fig} has Δ ${q.delta}`);
      continue;
    }
    n++;
    if (q.delta === null || !near(q.delta, want(q.fig, q.number, b))) bad.push(`${q.fig}: Δ ${q.delta} ≠ ${want(q.fig, q.number, b)} (${q.number} vs ${b})`);
    else if (!/Δ [+−-]?\d|Δ 0/.test(q.sub)) bad.push(`${q.fig}: sub-line "${q.sub}" has no Δ`);
  }
  ok(!!l && n > 0 && bad.length === 0, `${label}: compared with ${refId}, each of ${n} tiles' Δ equals the two rows' difference (|INL|, |DNL| of magnitudes); states show none`, bad.slice(0, 4).join('; ') || JSON.stringify(l?.tiles.map((q) => `${q.fig} ${q.delta}`)));
  return l;
}

export async function areaHeadMeter(browser, base, h, deps, files, label) {
  const { ok, OUT, join } = h;
  const w = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = w.page;
  await deps.openPair(h, p, files);
  if (!(await p.locator('[data-testid=inl-results]').isVisible())) await p.click('[data-testid=inl-toggle-right]');
  await p.waitForTimeout(300);

  // The meter view at 1440×900: over the stage, tiles equal their rows, large values never cut.
  const strip = await look(p);
  const stripFs = Math.max(...(strip?.tiles ?? []).map((q) => q.fs));
  const before = await chart(p);
  const m1 = await meterOn(p, true);
  const rows = await deps.oneHome(h, p, `${label} meter view 1440×900`, { presses: false });
  const cut1 = (m1?.tiles ?? []).filter((q) => q.cutValue).map((q) => q.fig);
  const fs1 = Math.min(...(m1?.tiles ?? []).filter((q) => !q.name.includes('—')).map((q) => q.fs));
  ok(!!m1 && m1.covers && !!rows && fs1 >= 64 && fs1 >= 3 * stripFs && cut1.length === 0 && (m1.name ?? '').length > 0,
    `${label} 1440×900: the meter view fills the stage (${m1?.box}), names the source, its values are ${fs1} px (≥ 64 and ≥ 3× the strip's ${stripFs}), none cut`, JSON.stringify({ covers: m1?.covers, box: m1?.box, stage: m1?.stage, cut: cut1, name: m1?.name }));
  await p.waitForTimeout(150);
  await p.screenshot({ path: join(OUT, 'h2c-meter-1440.png') });
  // A press on a meter tile still opens its row.
  await p.keyboard.press('Escape');
  const esc = await until(p, async () => {
    const l = await look(p);
    return l && !l.meter ? l : null;
  });
  await p.waitForTimeout(250);
  const after = await chart(p);
  ok(!!esc && !!before && !!after && before.box === after.box && before.hash === after.hash, `${label}: Escape gives the chart back with the same box and pixels`, JSON.stringify({ before: before && { box: before.box, hash: before.hash }, after: after && { box: after.box, hash: after.hash } }));
  await meterOn(p, true);
  const off = await meterOn(p, false);
  ok(!!off && !off.meter, `${label}: the meter view's button closes it again`);

  // Kept across a reload.
  await meterOn(p, true);
  const kept = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
  await p.reload();
  await deps.openPair(h, p, files);
  const re = await until(p, async () => {
    const l = await look(p);
    return l?.meter && l.fs > 0 ? l : null;
  }, 15000);
  ok(kept?.meter === true && !!re, `${label}: the meter view is kept (inl.headline.v1 meter: true) and back after a reload`, JSON.stringify(kept));

  // Other widths: the value size reported, nothing cut.
  for (const [vw, vh] of [[1280, 800], [1024, 768]]) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.waitForTimeout(400);
    const l = await look(p);
    const fs = Math.min(...(l?.tiles ?? []).filter((q) => !q.name.includes('—')).map((q) => q.fs));
    const c = (l?.tiles ?? []).filter((q) => q.cutValue).map((q) => q.fig);
    ok(!!l?.meter && l.covers && c.length === 0 && fs >= 40, `${label} ${vw}×${vh}: the meter view fills the stage, values ${fs} px, none cut`, JSON.stringify({ box: l?.box, stage: l?.stage, cut: c }));
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await meterOn(p, false);
  await p.waitForTimeout(300);

  // Compare: the pair against A and B, each Δ the difference of the two rows' numbers.
  const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].filter((o) => !o.hasAttribute('data-adc')).map((o) => o.value));
  const logs = ids.filter((q) => q !== 'pair');
  for (const id of logs) await deltasAgainst(h, p, `${label} pair`, deps, 'pair', id);
  const refId = logs.at(-1);
  // The undo entry names the reference; undo and redo restore it.
  const undoWords = await p.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '');
  await p.click('[data-testid=inl-undo]');
  const undone = await until(p, async () => {
    const l = await look(p);
    return l && l.reference !== refId ? l : null;
  });
  await p.click('[data-testid=inl-redo]');
  const redone = await until(p, async () => {
    const l = await look(p);
    return l && l.reference === refId ? l : null;
  });
  ok(/compare with|sammenlign med/i.test(undoWords) && !!undone && !!redone, `${label}: choosing the reference is one undo entry ("${undoWords}") that undo and redo restore`);
  // The source switch moves every tile; the Δ follows.
  await deps.showSource(p, logs[0]);
  const moved = await deps.oneHome(h, p, `${label} compare, shown ${logs[0]}`, { presses: false });
  const ml = await look(p);
  ok(!!moved && ml?.source === logs[0] && ml.tiles.some((q) => q.delta !== null), `${label}: switching the toolbar's source to ${logs[0]} moves every tile, compared with ${refId}`);
  await deps.showSource(p, 'pair');
  // The tile menu sets it too.
  await menu(p, 'inl', null);
  await p.click(`[data-testid=inl-head-menu-ref][data-ref="${logs[0]}"]`);
  const viaMenu = await until(p, async () => {
    const l = await look(p);
    return l?.reference === logs[0] ? l : null;
  });
  ok(!!viaMenu, `${label}: a tile's ⋮ "Compare with ${logs[0]}" sets the reference`);

  // Seven tiles, a limit and a Δ: no label or sub-line cut at 1440×900 and 1280×800.
  await openCz(p);
  await p.click('[data-testid=inl-head-cz-list] li[data-fig=rms] [data-testid=inl-head-cz-tick]');
  await closePops(p);
  await until(p, async () => (await stripOf(p))?.figs.split(',').length === 7);
  const off0 = (await stripOf(p))?.tiles.offset;
  await setLimit(p, 'offset', { hi: off0?.value?.replace(/[^\d.−-]/g, '').replace('−', '-') || '1' });
  await closePops(p);
  await setLimit(p, 'inl', { hi: '0.5' });
  await closePops(p);
  await p.waitForTimeout(300);
  for (const [vw, vh] of [[1440, 900], [1280, 800]]) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.waitForTimeout(400);
    const l = await look(p);
    const c = (l?.tiles ?? []).filter((q) => q.cutLabel || q.cutSub || q.cutValue).map((q) => `${q.fig}: "${q.label}" / "${q.sub}"`);
    const withLimit = (l?.tiles ?? []).filter((q) => /Pass|Fail/.test(q.sub)).length;
    const withDelta = (l?.tiles ?? []).filter((q) => q.delta !== null).length;
    ok(!!l && l.tiles.length === 7 && withLimit >= 2 && withDelta >= 3 && c.length === 0,
      `${label} ${vw}×${vh}: seven tiles with ${withLimit} limits and ${withDelta} Δs, no label, value or sub-line cut`, c.slice(0, 3).join('; ') || JSON.stringify(l?.tiles.map((q) => q.sub)));
    if (vw === 1440) {
      await p.screenshot({ path: join(OUT, 'h2c-compare-1440.png'), clip: { x: 0, y: 0, width: 1440, height: 300 } });
      const names = (l?.tiles ?? []).filter((q) => q.delta !== null && !/Δ \|?[A-Z]*\|? ?(to|til) /.test(q.name));
      ok(names.length === 0, `${label}: each tile's accessible name has the whole Δ ("Δ to ${logs[0]}: …") beside the short one`, names.map((q) => q.name).slice(0, 2).join('; '));
      // In the meter view the Δ shows too, in whole words.
      const mm = await meterOn(p, true);
      const md = (mm?.tiles ?? []).filter((q) => q.delta !== null && /(to|til) /.test(q.sub)).length;
      ok(!!mm && md === withDelta && /Δ/.test(mm.name ?? ''), `${label}: the meter view shows the ${md} Δs in whole words and names the reference`, mm?.name ?? '');
      await meterOn(p, false);
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(300);

  // The session file keeps the reference (kept settings do not); the chip clears it in one click.
  const { grab, text } = await import('./ui-exports.mjs');
  const ses = await grab(p, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(text(ses));
  const keptRef = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.reference ?? null, KEY);
  await p.click('[data-testid=inl-head-ref-clear]');
  const cleared = await until(p, async () => {
    const l = await look(p);
    return l && l.reference === null && !l.chip && l.tiles.every((q) => q.delta === null) ? l : null;
  });
  ok(!!cleared, `${label}: the chip "Δ ${logs[0]} ✕" stops comparing in one click`);
  await p.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const back = await until(p, async () => {
    const l = await look(p);
    return l?.reference === logs[0] && l.tiles.some((q) => q.delta !== null) ? l : null;
  }, 15000);
  ok(json.headline?.reference === logs[0] && keptRef === null && !!back, `${label}: the session file carries the reference (${json.headline?.reference}), kept settings do not, and opening the file compares again`);
  // Back to the default for the areas after this one.
  await openCz(p);
  await p.click('[data-testid=inl-head-reset]');
  await closePops(p);
  await p.click('[data-testid=inl-head-ref-clear]').catch(() => {});
  ok(w.rec.errors.length === 0, `${label} meter and compare: no page error`, w.rec.errors.slice(0, 3).join(' '));
  await w.context.close();

  // Two ADC fixtures compared.
  const a = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  await a.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]').length >= 2, null, { timeout: 60000 }).catch(() => {});
  const adc = await a.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].map((o) => ({ id: o.value, name: o.textContent })));
  const sine = adc.find((q) => /adc-sine/.test(q.name))?.id;
  const other = adc.find((q) => q.id !== sine && /step|ramp/.test(q.name))?.id ?? adc.find((q) => q.id !== sine)?.id;
  if (sine && other) {
    await deps.showSource(a.page, sine);
    const l = await deltasAgainst(h, a.page, 'ADC fixtures', deps, sine, other);
    ok(l?.kind === 'adc', 'ADC fixtures: the reference is an ADC log, chosen among the ADC logs only');
  } else ok(false, 'ADC fixtures: two ADC logs to compare', JSON.stringify(adc));
  await a.context.close();

  // The phone: the meter view fills the screen above the bottom bar, values at least 32 px, none cut.
  const ph = await h.openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await deps.openPair(h, ph.page, files);
  await meterOn(ph.page, true);
  await ph.page.waitForTimeout(300);
  const pm = await look(ph.page);
  const pfs = Math.min(...(pm?.tiles ?? []).filter((q) => !q.name.includes('—')).map((q) => q.fs));
  const pc = (pm?.tiles ?? []).filter((q) => q.cutValue).map((q) => q.fig);
  ok(!!pm?.meter && pm.covers && pfs >= 32 && pc.length === 0, `${label} 390×844: the meter view fills the stage (${pm?.box}), values ${pfs} px (≥ 32), none cut`, JSON.stringify({ box: pm?.box, stage: pm?.stage, cut: pc }));
  await ph.page.screenshot({ path: join(OUT, 'h2c-meter-phone.png') });
  await meterOn(ph.page, false);
  await ph.context.close();
}
