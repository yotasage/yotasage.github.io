// Part of area `headline` of npm run ui (step H2b of docs/inl-dnl/milestones-3.md; D41, D43, D44): Customize…, the
// rail's pins, a tile's menu and limits. On the owner's A0/B0 paired (the example when absent) at 1440×900: Customize…
// opens on first use (a dialog with the focus inside; Escape gives it back to the button) and each preset shows exactly
// its tiles, the strip's and the button's `data-preset` following (By source, DAC static, ADC static, Production); a
// tick, ↑, the handle's arrow keys (the focus kept on the moved figure) and a drag reorder and make Custom; a pin adds
// and removes; a tile's ⋮ (keyboard too) changes the unit (the value is the named part of its row in that unit),
// moves and removes; Limit… flips pass/fail exactly at the row's number (the words Pass and Fail beside the colour);
// INL's limit typed in a tile is the Inspector's and the reverse, the tile agreeing with the verdict row; every change
// is one undo entry with its words that undo and redo restore. A custom strip with limits survives a reload and a
// session file's round trip; on the ADC fixture DAC static chosen shows its "—" with reasons, By source ADC static.
// Writes out/h2b-customize.png and out/h2b-limits.png.

const PRESETS = { dac: 'inl,dnl,mono,missing,offset,gain', adc: 'dnl,inl,missing,rms,offset,gain', production: 'limits,inl,dnl,missing,mono' };

/** The strip as shown: preset, Customize…'s preset, figures, and per tile its unit, state, value and sub-line. */
export const stripOf = (page) =>
  page.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-headline]');
    if (!s) return null;
    const norm = (x) => (x ?? '').replace(/\s+/g, ' ').trim();
    const tiles = [...s.querySelectorAll('[data-testid=inl-head-tile]')];
    return {
      preset: s.dataset.preset, cz: s.querySelector('[data-testid=inl-head-customize]')?.dataset.preset ?? null, figs: tiles.map((e) => e.dataset.fig).join(),
      tiles: Object.fromEntries(tiles.map((e) => [e.dataset.fig, {
        unit: e.dataset.unit ?? null, state: e.dataset.state ?? null, dash: e.hasAttribute('data-dash'), value: norm(e.querySelector('[data-testid=inl-head-value]')?.textContent),
        sub: norm(e.querySelector('[data-testid=inl-head-sub], [data-testid=inl-head-why]')?.textContent), verdict: norm(e.querySelector('[data-testid=inl-head-verdict]')?.textContent) || null,
      }])),
    };
  });

const key = (s) => JSON.stringify(s && { figs: s.figs, t: Object.entries(s.tiles).map(([f, q]) => [f, q.unit, q.state, q.value, q.sub]) });
const undoLabel = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '');

export async function until(page, f, ms = 4000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f();
    if (v) return v;
    await page.waitForTimeout(60);
  }
  return v;
}

export async function openCz(page) {
  if (!(await page.locator('[data-testid=inl-head-cz]').count())) await page.click('[data-testid=inl-head-customize]');
  await page.waitForSelector('[data-testid=inl-head-cz]', { timeout: 10000 });
}
export async function closePops(page) {
  for (let i = 0; i < 3 && (await page.locator('[data-testid=inl-head-cz], [data-testid=inl-head-menu-list], [data-testid=inl-head-limit]').count()); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
  }
}
export async function menu(page, fig, item) {
  await closePops(page);
  await page.click(`[data-testid=inl-head-menu][data-fig=${fig}]`);
  await page.waitForSelector('[data-testid=inl-head-menu-list]', { timeout: 10000 });
  if (item) await page.click(`[data-testid=inl-head-menu-${item}]`);
}

/** One change: the action, then exactly one undo entry with `words` whose undo and redo restore the strip. */
async function oneStep(h, page, name, words, action) {
  const before = await stripOf(page);
  const k0 = key(before);
  await action();
  const after = await until(page, async () => {
    const s = await stripOf(page);
    return key(s) !== k0 ? s : null;
  });
  const label = await undoLabel(page);
  await closePops(page);
  await page.click('[data-testid=inl-undo]');
  const undone = await until(page, async () => key(await stripOf(page)) === k0);
  await page.click('[data-testid=inl-redo]');
  const redone = await until(page, async () => key(await stripOf(page)) === key(after));
  h.ok(!!after && label.includes(words) && !!undone && !!redone, `${name}: one undo entry "${words}" that undo and redo restore`, `label "${label}"; ${before?.figs} → ${after?.figs}`);
  return after;
}

/** The value of a row of the shown rail group, and its sub-line. */
const rowOf = (page, k) =>
  page.evaluate((k) => {
    const g = document.querySelector('[data-testid=inl-rail] section[data-shown]');
    const r = g && [...g.querySelectorAll('div[data-k]')].find((e) => e.dataset.k === k);
    if (!r) return null;
    const dd = r.querySelectorAll('dd');
    return { text: [...dd].map((d) => d.textContent.replace(/\s+/g, ' ').trim()).join(' | '), value: r.dataset.value ?? null, fails: r.dataset.inlFails ?? null, state: r.dataset.state ?? null };
  }, k);

export async function setLimit(page, fig, fields) {
  await menu(page, fig, 'limit');
  await page.waitForSelector('[data-testid=inl-head-limit]', { timeout: 5000 });
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'mono') await page.check('[data-testid=inl-head-limit-mono]');
    else await page.fill(`[data-testid=inl-head-limit-${k}]`, v);
  }
  await page.click('[data-testid=inl-head-limit-set]');
}

export async function areaHeadEdit(browser, base, h, openPair, files, label) {
  const { ok, OUT, join } = h;
  const w = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = w.page;
  await openPair(h, p, files);
  if (!(await p.locator('[data-testid=inl-results]').isVisible())) await p.click('[data-testid=inl-toggle-right]');

  // Customize…: on first use, a dialog with the focus inside; Escape gives the focus back.
  await p.click('[data-testid=inl-head-customize]');
  const cz = await p.waitForSelector('[data-testid=inl-head-cz]', { timeout: 10000 }).then(() => true, () => false);
  const inside = await p.evaluate(() => {
    const d = document.querySelector('[data-testid=inl-head-cz]');
    return { role: d?.getAttribute('role'), modal: d?.getAttribute('aria-modal'), focus: !!d?.contains(document.activeElement), auto: document.querySelector('[data-testid=inl-head-preset-auto]')?.checked };
  });
  ok(cz && inside.role === 'dialog' && inside.modal === 'true' && inside.focus && inside.auto, `${label}: Customize… opens a dialog on first use with the focus on the chosen preset (By source)`, JSON.stringify(inside));
  await p.waitForTimeout(150);
  await p.screenshot({ path: join(OUT, 'h2b-customize.png') });
  // Tab stays inside.
  let out = 0;
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab');
    if (!(await p.evaluate(() => !!document.querySelector('[data-testid=inl-head-cz]')?.contains(document.activeElement)))) out++;
  }
  await p.keyboard.press('Escape');
  const back = await until(p, () => p.evaluate(() => !document.querySelector('[data-testid=inl-head-cz]') && document.activeElement?.dataset.testid === 'inl-head-customize'));
  ok(out === 0 && !!back, `${label}: Tab stays in Customize… (40 presses) and Escape closes it with the focus back on its button`, `${out} outside`);

  // Each preset shows exactly its tiles.
  const seen = [];
  for (const q of ['dac', 'adc', 'production', 'auto']) {
    await openCz(p);
    await p.click(`[data-testid=inl-head-preset-${q}]`);
    const s = await until(p, async () => {
      const x = await stripOf(p);
      return x && x.cz === q && x.figs === PRESETS[q === 'auto' ? 'dac' : q] ? x : null;
    });
    seen.push(`${q}: ${s ? 'ok' : JSON.stringify(await stripOf(p))}`);
  }
  ok(seen.every((x) => x.endsWith('ok')), `${label}: each preset chosen in Customize… shows exactly its tiles, and the strip and the button name it`, seen.join('; '));
  await openCz(p);
  await oneStep(h, p, `${label} preset Production`, 'Headline: Production', () => p.click('[data-testid=inl-head-preset-production]'));
  await openCz(p);
  await p.click('[data-testid=inl-head-preset-auto]');
  await p.waitForTimeout(150);

  // A tick, ↑ (the focus kept), the handle's arrow key, a drag: Custom, each one undo entry.
  await openCz(p);
  const ticked = await oneStep(h, p, `${label} tick LSB`, 'Headline: add LSB', () => p.check('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-tick]'));
  ok(ticked?.figs === `${PRESETS.dac},lsb` && ticked.preset === 'custom', `${label}: a tick adds the figure at the strip's end and makes Custom`, `${ticked?.figs} ${ticked?.preset}`);
  await openCz(p);
  const custom = await p.evaluate(() => document.querySelector('[data-testid=inl-head-preset-custom]')?.checked);
  const up = await oneStep(h, p, `${label} ↑ LSB`, 'Headline: move LSB', async () => {
    await p.click('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-up]');
  });
  await openCz(p);
  await p.click('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-up]');
  const kept = await until(p, () => p.evaluate(() => document.activeElement?.closest('li')?.dataset.fig === 'lsb' && document.activeElement?.dataset.testid === 'inl-head-cz-up'));
  const upFigs = (await stripOf(p))?.figs;
  await p.focus('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-drag]');
  await p.keyboard.press('ArrowUp');
  const keyMoved = await until(p, async () => (await stripOf(p))?.figs.split(',').indexOf('lsb') === upFigs.split(',').indexOf('lsb') - 1);
  const keyFocus = await p.evaluate(() => document.activeElement?.closest('li')?.dataset.fig === 'lsb' && document.activeElement?.dataset.testid === 'inl-head-cz-drag');
  ok(custom && up?.figs.endsWith('lsb,gain') && !!kept && !!keyMoved && keyFocus, `${label}: in Customize… Custom is chosen, ↑ and the handle's ArrowUp move LSB one place with the focus kept on it`, `${up?.figs}; ↑ focus ${kept}; arrow ${keyMoved} focus ${keyFocus}`);
  const drag = await oneStep(h, p, `${label} drag LSB to the top`, 'Headline: move LSB', async () => {
    await openCz(p);
    const hb = await p.locator('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-drag]').boundingBox();
    const top = await p.locator('[data-testid=inl-head-cz-list] li[data-on]').first().boundingBox();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + ((top.y + 2 - (hb.y + hb.height / 2)) * i) / 6);
    await p.mouse.up();
  });
  ok(drag?.figs.startsWith('lsb,'), `${label}: dragging LSB's handle above the first figure puts it first`, drag?.figs);
  await closePops(p);

  // A pin adds and removes (pins on the shown group's rows, folded rows included).
  const pin = await p.evaluate(() => {
    const g = document.querySelector('[data-testid=inl-rail] section[data-shown]');
    const all = [...(g?.querySelectorAll('[data-testid^=inl-pin-]') ?? [])];
    const free = all.find((b) => b.getAttribute('aria-pressed') === 'false' && b.getClientRects().length);
    const on = all.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.testid.slice(8));
    return { n: all.length, fig: free?.dataset.testid.slice(8) ?? null, on };
  });
  const before = await stripOf(p);
  ok(pin.n >= 10 && before.figs.split(',').every((f) => pin.on.includes(f)) && pin.on.length === before.figs.split(',').length, `${label}: every figure of the shown group has a pin, pressed exactly for the strip's (${pin.n} pins)`, JSON.stringify(pin));
  if (pin.fig) {
    const sel = `[data-testid=inl-rail] section[data-shown] [data-testid=inl-pin-${pin.fig}]`;
    const added = await oneStep(h, p, `${label} pin ${pin.fig}`, 'Headline: add', () => p.click(sel));
    const pressed = await p.getAttribute(sel, 'aria-pressed');
    const removed = await oneStep(h, p, `${label} unpin ${pin.fig}`, 'Headline: remove', () => p.click(sel));
    ok(added?.figs.split(',').includes(pin.fig) && pressed === 'true' && !removed?.figs.split(',').includes(pin.fig), `${label}: a pin adds its figure (pressed) and takes it off again`, `${added?.figs} / ${removed?.figs}`);
  }

  // A tile's ⋮: unit (the value is the row's named part), move, remove; the keyboard.
  await p.focus('[data-testid=inl-head-menu][data-fig=offset]');
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-testid=inl-head-menu-list]', { timeout: 10000 });
  const k1 = await p.evaluate(() => document.activeElement?.getAttribute('role'));
  await p.keyboard.press('ArrowDown');
  const k2 = await p.evaluate(() => document.activeElement?.dataset.testid);
  await p.keyboard.press('Escape');
  const k3 = await until(p, () => p.evaluate(() => !document.querySelector('[data-testid=inl-head-menu-list]') && document.activeElement?.dataset.testid === 'inl-head-menu' && document.activeElement?.dataset.fig === 'offset'));
  ok(k1 === 'menuitemradio' && /^inl-head-menu-/.test(k2 ?? '') && !!k3, `${label}: a tile's ⋮ opens its menu from the keyboard, the arrows move, Escape gives the focus back`, `${k1} → ${k2}, back ${k3}`);
  const units = [];
  for (const u of ['pctfs', 'v']) {
    const s = await oneStep(h, p, `${label} offset in ${u}`, 'Headline: Offset in', () => menu(p, 'offset', `unit-${u}`));
    const row = await rowOf(p, 'offset');
    units.push({ u, unit: s?.tiles.offset?.unit, value: s?.tiles.offset?.value, row: row?.text, okk: s?.tiles.offset?.unit === u && !!row && row.text.includes(s.tiles.offset.value) });
    await menu(p, 'offset', `unit-${u}`);
    await until(p, async () => (await stripOf(p))?.tiles.offset?.unit === u);
  }
  ok(units.every((q) => q.okk), `${label}: the offset in % FS and in V shows exactly the named part of its row`, JSON.stringify(units));
  await menu(p, 'offset', 'unit-lsb');
  await p.waitForTimeout(100);
  const inlAt = (await stripOf(p)).figs.split(',').indexOf('inl');
  const right = await oneStep(h, p, `${label} move INL right`, 'Headline: move Max |INL|', () => menu(p, 'inl', 'right'));
  const gone = await oneStep(h, p, `${label} remove gain`, 'Headline: remove Gain error', () => menu(p, 'gain', 'remove'));
  ok(right?.figs.split(',').indexOf('inl') === inlAt + 1 && !gone?.figs.split(',').includes('gain'), `${label}: Move right and Remove from a tile's menu`, `${right?.figs} / ${gone?.figs}`);

  // Limits: offset's flips exactly at its row's number; the words Pass and Fail beside the colour.
  const off = await rowOf(p, 'offset');
  const v = Number(off?.value);
  const below = (v - Math.abs(v) * 1e-9 - 1e-12).toPrecision(17);
  const pass = await oneStep(h, p, `${label} offset limit`, 'Headline: limit Offset ≤', () => setLimit(p, 'offset', { hi: off?.value ?? '0' }));
  await setLimit(p, 'offset', { hi: below });
  const fail = await until(p, async () => {
    const s = await stripOf(p);
    return s?.tiles.offset?.state === 'fail' ? s : null;
  });
  ok(Number.isFinite(v) && pass?.tiles.offset?.state === 'pass' && pass.tiles.offset.verdict === 'Pass' && /· ≤ /.test(pass.tiles.offset.sub) && fail?.tiles.offset?.verdict === 'Fail',
    `${label}: an offset limit at the row's number (${off?.value} LSB) passes and one just below fails, said in words`, `${pass?.tiles.offset?.sub} / ${fail?.tiles.offset?.sub}`);
  // H3: a limit the shown value rounds onto (the value's own text typed, a hair under its number, half way to the
  // shown text). Where the shown value would read the other way than the verdict ("Fail · ≤ 0.477 LSB" beside 0.477),
  // the sub-line puts the value with the digits that decide it ("Fail · 0.4771 > 0.477 LSB"); elsewhere the plain limit.
  const shownNum = Number((pass?.tiles.offset?.value ?? '').replace('−', '-').replace(/[^\d.+-]/g, ''));
  const edgeRows = [];
  for (const hi of [String(shownNum), below, String((v + shownNum) / 2)]) {
    const lim = String(Number(hi)).replace('-', '−');
    await setLimit(p, 'offset', { hi });
    const q = await until(p, async () => {
      const t = (await stripOf(p))?.tiles.offset;
      return t && t.sub.endsWith(` ${lim} LSB`) ? t : null;
    });
    const want = v <= Number(hi) ? 'pass' : 'fail';
    const apart = (shownNum <= Number(hi)) !== (v <= Number(hi));
    const m = /^(Pass|Fail) · (\S+) ([≤>]) (\S+) LSB$/.exec(q?.sub ?? '');
    const okk = !!q && q.state === want && (apart ? !!m && m[2] !== m[4] && m[3] === (want === 'pass' ? '≤' : '>') : /· ≤ /.test(q.sub));
    edgeRows.push({ hi, apart, sub: q?.sub, okk });
  }
  ok(edgeRows.every((q) => q.okk) && (shownNum === v || edgeRows.some((q) => q.apart)),
    `${label}: a limit the shown value ${pass?.tiles.offset?.value} rounds onto says the value with the digits that decide it (${edgeRows.filter((q) => q.apart).length} of ${edgeRows.length} read apart)`, JSON.stringify(edgeRows));
  // Monotonic: "must be monotonic", agreeing with its row.
  await setLimit(p, 'mono', { mono: true });
  const mono = await until(p, async () => (await stripOf(p))?.tiles.mono?.state);
  const monoRow = await rowOf(p, 'mono');
  ok(!!mono && (mono === 'fail') === (monoRow?.state === 'non-monotonic') && /must be monotonic/.test((await stripOf(p)).tiles.mono.sub), `${label}: monotonic "must be monotonic" agrees with its row`, `${mono}, row ${monoRow?.state}`);

  // INL's limit from its tile is the Inspector's, and the reverse; the tile agrees with the verdict row.
  const insp = '[data-testid=inl-inspector] [data-section=linearity]';
  if (!(await p.evaluate((s) => document.querySelector(s)?.open ?? false, insp))) await p.click(`${insp} summary`);
  const inlLim = [];
  for (const lim of ['100', '0.001']) {
    await setLimit(p, 'inl', { hi: lim });
    const r = await until(p, async () => {
      const field = await p.inputValue('[data-testid=inl-set-limit-inl]').catch(() => null);
      const s = await stripOf(p);
      const row = await rowOf(p, 'limits');
      const idle = await p.evaluate(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true');
      return idle && field === lim && s?.tiles.inl?.state && row?.fails !== null ? { field, state: s.tiles.inl.state, sub: s.tiles.inl.sub, fails: row.fails } : null;
    }, 15000);
    inlLim.push({ lim, ...r, label: await undoLabel(p), okk: !!r && r.state === (Number(r.fails) > 0 ? 'fail' : 'pass') });
  }
  ok(inlLim.every((q) => q.okk && q.label.includes('± ')) && inlLim[0].state === 'pass' && inlLim[1].state === 'fail', `${label}: an INL limit typed in its tile is the Inspector's (its own undo words), and the tile passes and fails with the verdict row`, JSON.stringify(inlLim));
  const f = p.locator('[data-testid=inl-set-limit-inl]');
  await f.fill('0.05');
  await f.press('Enter');
  await f.blur();
  const rev = await until(p, async () => (await stripOf(p))?.tiles.inl?.sub.includes('± 0.05 LSB'), 15000);
  ok(!!rev, `${label}: an INL limit typed in the Inspector shows in the tile's sub-line`, (await stripOf(p))?.tiles.inl?.sub);

  // h2b-limits.png: a passing and a failing tile.
  await setLimit(p, 'offset', { hi: off?.value ?? '0' });
  await until(p, async () => (await stripOf(p))?.tiles.offset?.state === 'pass');
  await closePops(p);
  await p.screenshot({ path: join(OUT, 'h2b-limits.png'), clip: { x: 0, y: 0, width: 1440, height: 260 } });

  // A custom strip with limits survives a reload (kept) and a session file's round trip.
  const custom1 = await stripOf(p);
  const kept1 = await p.evaluate(() => localStorage.getItem('inl.headline.v1'));
  const { grab, text } = await import('./ui-exports.mjs');
  const ses = await grab(p, '[data-testid=inl-exp-session-save]');
  const json = JSON.parse(text(ses));
  await p.reload();
  await openPair(h, p, files);
  const again = await until(p, async () => {
    const s = await stripOf(p);
    return s?.figs === custom1.figs && s.tiles.offset?.state ? s : null;
  }, 15000);
  ok(!!kept1 && key(again) === key(custom1), `${label}: a custom strip with limits is the same after a reload (kept as inl.headline.v1)`, `${custom1?.figs} → ${again?.figs}`);
  await openCz(p);
  await p.click('[data-testid=inl-head-reset]');
  await closePops(p);
  const reset = await until(p, async () => (await stripOf(p))?.cz === 'auto');
  await p.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const back2 = await until(p, async () => {
    const s = await stripOf(p);
    return key(s) === key(custom1) ? s : null;
  }, 15000);
  ok(Array.isArray(json.headline?.tiles) && json.headline.tiles.some((q) => q.limit) && !!reset && !!back2, `${label}: the session file carries the headline (${json.headline?.tiles?.length} tiles) and opening it brings the custom strip back`, `${(await stripOf(p))?.figs}`);
  ok(w.rec.errors.length === 0, `${label} headline editing: no page error`, w.rec.errors.slice(0, 3).join(' '));
  await w.context.close();

  // The ADC fixture: DAC static chosen shows its "—" with reasons; By source shows ADC static.
  const a = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  await a.page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]'), null, { timeout: 60000 }).catch(() => {});
  const adcId = await a.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].find((o) => /adc-sine/.test(o.textContent))?.value ?? null);
  if (adcId) await a.page.selectOption('[data-testid=inl-chart-source]', adcId);
  await a.page.waitForFunction((id) => document.querySelector('[data-testid=inl-headline]')?.dataset.source === id, adcId, { timeout: 30000 }).catch(() => {});
  await openCz(a.page);
  await a.page.click('[data-testid=inl-head-preset-dac]');
  const dacOnAdc = await until(a.page, async () => {
    const s = await stripOf(a.page);
    return s?.figs === PRESETS.dac ? s : null;
  });
  await a.page.click('[data-testid=inl-head-preset-auto]');
  const byKind = await until(a.page, async () => {
    const s = await stripOf(a.page);
    return s?.figs === PRESETS.adc ? s : null;
  });
  ok(!!dacOnAdc && dacOnAdc.tiles.mono.dash && dacOnAdc.tiles.mono.sub.length > 3 && !!byKind, `ADC fixture: DAC static chosen shows its tiles with "—" and the reason (${dacOnAdc?.tiles.mono?.sub}); By source shows ADC static`, `${dacOnAdc?.figs} / ${byKind?.figs}`);
  await a.context.close();
}

/** Area a11y: Customize…, a tile's menu and Limit… open, for axe; and Pass/Fail's words against their tile (≥ 4.5:1). */
export async function headEditA11y(page, theme, scan, colourJs) {
  const hard = [];
  await page.click('[data-testid=inl-head-customize]');
  await page.waitForSelector('[data-testid=inl-head-cz]', { timeout: 10000 });
  hard.push(await scan(page, theme, 'Customize…'));
  await closePops(page);
  await menu(page, 'offset');
  hard.push(await scan(page, theme, 'tile menu'));
  await page.click('[data-testid=inl-head-menu-limit]');
  await page.waitForSelector('[data-testid=inl-head-limit]', { timeout: 5000 });
  hard.push(await scan(page, theme, 'Limit…'));
  await closePops(page);
  // A passing and a failing limit: offset ≤ a large number, gain ≤ a tiny one (or missing codes ≤ −1 when no gain).
  await setLimit(page, 'offset', { hi: '1e9' });
  await setLimit(page, 'missing', { hi: '-1' });
  await page.waitForTimeout(200);
  await closePops(page);
  const c = await page.evaluate(`(${colourJs})()`).then(() =>
    page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-head-verdict]')].map((e) => {
      const { rgba, bgOf, ratio, over } = window.__a11y;
      const tile = e.closest('[data-testid=inl-head-tile]');
      const bg = bgOf(tile);
      return { state: tile.dataset.state, r: ratio(over(rgba(getComputedStyle(e).color), bg), bg) };
    })));
  hard.push(await scan(page, theme, 'strip with limits', '[data-testid=inl-headline]'));
  // H2c: compared with another source (the chip and the Δs), and the meter view.
  await menu(page, 'offset');
  const ref = page.locator('[data-testid=inl-head-menu-ref]').first();
  if (await ref.count()) {
    await ref.click();
    await page.waitForSelector('[data-testid=inl-head-ref-clear]', { timeout: 5000 }).catch(() => {});
    hard.push(await scan(page, theme, 'strip compared', '[data-testid=inl-headline]'));
  } else await closePops(page);
  await page.click('[data-testid=inl-headline-meter]');
  await page.waitForSelector('[data-testid=inl-headline][data-meter]', { timeout: 5000 });
  await page.waitForTimeout(150);
  hard.push(await scan(page, theme, 'meter view', '[data-testid=inl-headline]'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=inl-headline]:not([data-meter])', { timeout: 5000 });
  if (await page.locator('[data-testid=inl-head-ref-clear]').count()) await page.click('[data-testid=inl-head-ref-clear]');
  // The limits taken off again.
  for (const fig of ['offset', 'missing']) {
    await menu(page, fig, 'limit');
    await page.click('[data-testid=inl-head-limit-clear]');
  }
  return { hard: hard.reduce((x, y) => x + y, 0), contrast: c };
}
