// Area `headhome` of npm run ui (step H3 of docs/inl-dnl/milestones-3.md; D40–D45; notes-H0.md §7): the one-home rule
// over every preset and every source kind, D42's shares at every width with the default strip and with seven tiles, a
// limit and a reference, and a reference dropped with a note when its source goes away (BL449).
//
// One home: on the owner's A0/B0 (the example when absent) as A − B, A and B, and on the ADC fixtures (adc-sine and
// adc-code as histograms, adc-sine typed as a ramp, adc-in linked to adc-code as a stepped test), in EN and NB, for By
// source, DAC static, ADC static, Production and two Custom strips (every figure of the kind, each in its last unit,
// then in its middle one), every tile's value text equals its home row's value text
// in the shown group, or in a second unit the part of the row's sub-line that names that unit, its `data-number` the
// row's `data-value`, `data-pct` or `data-v`; each "—" tile is no button and says why in words; a press flashes
// exactly its row with the focus there (the rail closed before the first press of each strip, so that press opens it;
// in NB only the Custom strips are pressed, which hold every figure). The same for the meter view's tiles (By source
// and the first Custom strip). D42: 1440×900 (both panels ≥ 45 %, collapsed ≥ 50 %, one panel closed ≥ 55 %),
// 1280×800 and 1024×768 (reported), 390×844 on arrival (≥ 60 %), in EN and NB; then seven tiles with an offset limit
// and a reference: the strip keeps its height and the chart its share, and no label, value or sub-line is cut (the row
// scrolls). BL449: a reference to A − B is dropped with the toolbar's note when the pair is unpaired.
import { closePops, openCz, setLimit, until } from './ui-headedit.mjs';
import { exact, openPair, press, share, showSource } from './ui-headline.mjs';
import { look, meterOn } from './ui-headmeter.mjs';

/** A fresh context in `lang` (set before the page's own scripts) at a size; phone sizes are touch devices. */
async function openLang(browser, base, lang, { w = 1440, h = 900, phone = false } = {}, query = '') {
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript((lg) => {
    try {
      localStorage.setItem('site.lang', lg);
    } catch {
      /* no storage */
    }
  }, lang);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(`${base}/inl-dnl/main${query}`, { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  return { context, page, errors };
}

/** Every tile against its home row in the shown group: value text or the named part of the sub-line, the number. */
const homes = (page) =>
  page.evaluate(() => {
    const strip = document.querySelector('[data-testid=inl-headline]');
    if (!strip) return null;
    const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
    const group = document.querySelector('[data-testid=inl-rail] section[data-shown]');
    const UNIT = { pctfs: /% FS$/, v: /\d [mµn]?V$/ };
    const near = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
    const num = (s) => (s === undefined || s === '' ? null : Number(s));
    return {
      preset: strip.dataset.preset, source: strip.dataset.source, kind: strip.dataset.kind, meter: strip.hasAttribute('data-meter'),
      group: group ? group.dataset.source ?? group.dataset.log : null,
      tiles: [...strip.querySelectorAll('[data-testid=inl-head-tile]')].map((e) => {
        const dash = e.hasAttribute('data-dash');
        const text = norm(e.querySelector('[data-testid=inl-head-value]')?.textContent);
        const why = dash ? norm(e.querySelector('[data-testid=inl-head-why]')?.textContent) : null;
        const base = { fig: e.dataset.fig, home: e.dataset.home ?? null, unit: e.dataset.unit ?? null, dash, button: e.tagName === 'BUTTON', text, why };
        if (dash) return { ...base, ok: e.tagName !== 'BUTTON' && !!why && why !== '—' && !/\binl\.|\{\w+\}/.test(why) };
        const row = group && [...group.querySelectorAll('div[data-k]')].find((r) => r.dataset.k === e.dataset.home);
        if (!row) return { ...base, ok: false, row: null };
        const dd = row.querySelectorAll('dd');
        const value = norm(dd[0]?.textContent);
        const parts = norm(dd[1]?.textContent).split(' · ');
        const n = num(e.dataset.number);
        let found = null;
        let rowNum = null;
        if (text === value) {
          found = 'value';
          rowNum = num(row.dataset.value);
        } else if (UNIT[base.unit] && parts.includes(text) && UNIT[base.unit].test(text)) {
          found = `sub ${parts.indexOf(text)}`;
          rowNum = num(base.unit === 'pctfs' ? row.dataset.pct : row.dataset.v);
        }
        // A tile without a number (a state, words) has none in its row either.
        const numOk = n === null ? rowNum === null || found === 'value' : near(n, rowNum);
        const name = norm(e.textContent);
        return { ...base, row: value, found, ok: !!found && numOk && e.tagName === 'BUTTON' && name.includes(text), n, rowNum };
      }),
    };
  });

/** A Setup field of a log (ui-adc.mjs's way): the log selected, its Inspector section open, the value chosen. */
async function setup(page, log, section, field, value) {
  await page.evaluate((n) => document.querySelector(`[data-testid=inl-log][data-name="${n}"]`)?.querySelector('[data-testid=inl-log-name]')?.click(), log);
  const open = await page.evaluate((id) => document.querySelector(`[data-testid=inl-inspector] [data-section=${id}]`)?.open ?? false, section);
  if (!open) await page.click(`[data-testid=inl-inspector] [data-section=${section}] summary`);
  const f = page.locator(`[data-testid=inl-set-${field}]`);
  await f.scrollIntoViewIfNeeded();
  await f.selectOption(value);
  await page.waitForTimeout(150);
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true', null, { timeout: 30000 }).catch(() => {});
}

const railOpen = (page) => page.locator('[data-testid=inl-results]').isVisible();

/** The one-home rule on the strip as it is: values, reasons, and (when `presses`) a press on every tile flashing
 *  exactly its row, the rail closed before the first. */
async function checkHome(h, page, label, { presses = true, closeFirst = true } = {}) {
  const r = await homes(page);
  const bad = (r?.tiles ?? []).filter((q) => !q.ok);
  const live = (r?.tiles ?? []).filter((q) => !q.dash);
  h.ok(!!r && r.tiles.length > 0 && r.source === r.group && bad.length === 0,
    `${label}: ${live.length} tiles equal their rows (${live.filter((q) => q.found !== 'value').length} as a sub-line's unit), ${r?.tiles.length - live.length} "—" say why`,
    JSON.stringify({ source: r?.source, group: r?.group, bad: bad.slice(0, 4) }));
  if (!presses || !r) return { r, pressed: 0 };
  const wrong = [];
  let first = true;
  let opened = null;
  for (const q of r.tiles.filter((t) => t.button)) {
    if (first && closeFirst && (await railOpen(page))) {
      await page.click('[data-testid=inl-toggle-right]');
      await until(page, async () => !(await railOpen(page)), 3000);
    }
    const p = await press(page, q.fig);
    if (first) opened = p?.railShown ?? false;
    first = false;
    if (!exact(p, q)) wrong.push(`${q.fig}: ${JSON.stringify(p)}`);
  }
  h.ok(wrong.length === 0 && (!closeFirst || opened !== false), `${label}: a press on each of ${r.tiles.filter((t) => t.button).length} tiles flashes exactly its row with the focus there${closeFirst ? ', the first opening the closed rail' : ''}`, wrong.slice(0, 3).join('; '));
  return { r, pressed: r.tiles.filter((t) => t.button).length };
}

/** Chooses a preset in Customize…, or a Custom strip of every figure of the shown kind in its last (or middle) unit. */
async function choose(page, preset) {
  await openCz(page);
  if (preset === 'custom-last' || preset === 'custom-mid') {
    if (preset === 'custom-last') {
      for (let i = 0; i < 40; i++) {
        const off = page.locator('[data-testid=inl-head-cz-list] li:not([data-on]) [data-testid=inl-head-cz-tick]');
        if (!(await off.count())) break;
        await (await off.first().elementHandle()).click();
        await page.waitForTimeout(30);
      }
    }
    const n = await page.locator('[data-testid=inl-head-cz-unit]').count();
    for (let i = 0; i < n; i++) {
      const sel = page.locator('[data-testid=inl-head-cz-unit]').nth(i);
      const opts = await sel.evaluate((s) => [...s.options].map((o) => o.value));
      const want = preset === 'custom-last' ? opts.at(-1) : opts[Math.min(1, opts.length - 1)];
      await sel.selectOption(want);
      await page.waitForTimeout(30);
    }
  } else await page.check(`[data-testid=inl-head-preset-${preset}]`);
  await closePops(page);
  await page.waitForTimeout(200);
}

const PRESETS = ['auto', 'dac', 'adc', 'production', 'custom-last', 'custom-mid'];
const NAME = { auto: 'By source', dac: 'DAC static', adc: 'ADC static', production: 'Production', 'custom-last': 'Custom (last units)', 'custom-mid': 'Custom (middle units)' };

/** One page's sources under every preset (and the meter view under two). */
async function homePage(h, page, label, lang, sources) {
  const count = { strips: 0, tiles: 0, presses: 0 };
  for (const preset of PRESETS) {
    await showSource(page, sources[0]);
    await choose(page, preset);
    const st = await homes(page);
    const want = preset.startsWith('custom') ? 'custom' : preset === 'auto' ? (st?.kind === 'adc' ? 'adc' : 'dac') : preset;
    h.ok(st?.preset === want, `${label} ${lang}: ${NAME[preset]} chosen shows as ${want}`, st?.preset);
    for (const id of sources) {
      await showSource(page, id);
      const pressIt = lang === 'en' || preset.startsWith('custom');
      const { r, pressed } = await checkHome(h, page, `${label} ${lang} ${NAME[preset]} on ${id}`, { presses: pressIt });
      count.strips++;
      count.tiles += r?.tiles.length ?? 0;
      count.presses += pressed;
    }
  }
  // The meter view's tiles: By source and every figure, on every source.
  for (const preset of ['auto', 'custom-last']) {
    await showSource(page, sources[0]);
    await choose(page, preset);
    if (!(await railOpen(page))) await page.click('[data-testid=inl-toggle-right]');
    await meterOn(page, true);
    for (const id of sources) {
      await showSource(page, id);
      const { r, pressed } = await checkHome(h, page, `${label} ${lang} meter view, ${NAME[preset]} on ${id}`, { closeFirst: false, presses: lang === 'en' || preset !== 'auto' });
      h.ok(!!r?.meter, `${label} ${lang} meter view on ${id}: still the meter view after the presses`);
      count.strips++;
      count.tiles += r?.tiles.length ?? 0;
      count.presses += pressed;
    }
    await meterOn(page, false);
  }
  await choose(page, 'auto');
  return count;
}

export async function areaHeadHome(browser, base, flags, h) {
  const { ok, ownerDir, join, existsSync, readFileSync } = h;
  console.log('\n=== area headhome');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }] : null;
  const label = owner ? 'A0/B0' : 'example (owner logs absent)';
  const totals = { strips: 0, tiles: 0, presses: 0 };
  const add = (c) => Object.keys(totals).forEach((k) => (totals[k] += c[k]));
  const errors = [];

  for (const lang of ['en', 'nb']) {
    // The pair, A and B.
    const d = await openLang(browser, base, lang);
    await openPair(h, d.page, files);
    const ids = await d.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option')].filter((o) => !o.hasAttribute('data-adc')).map((o) => o.value));
    add(await homePage(h, d.page, label, lang, ['pair', ...ids.filter((q) => q !== 'pair')]));

    // BL449: a reference whose source goes away is dropped with the toolbar's note.
    if (lang === 'en') {
      const logA = ids.find((q) => q !== 'pair');
      await showSource(d.page, logA);
      await openCz(d.page);
      await d.page.selectOption('[data-testid=inl-head-ref]', 'pair');
      await closePops(d.page);
      const on = await until(d.page, async () => {
        const l = await look(d.page);
        return l?.reference === 'pair' && l.tiles.some((q) => q.delta !== null) ? l : null;
      }, 6000);
      await d.page.click('[data-testid=inl-pair-unpair]');
      const gone = await until(d.page, async () => {
        const l = await look(d.page);
        const msg = await d.page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.textContent ?? '');
        return l && l.reference === null && !l.chip && l.tiles.every((q) => q.delta === null) && /no longer compares/.test(msg) ? { msg, source: l.source } : null;
      }, 20000);
      ok(!!on && !!gone && gone.source === logA, `${label}: a reference to A − B (${on?.tiles.filter((q) => q.delta !== null).length} Δs) is dropped when the pair is unpaired, with the toolbar's note (BL449)`, JSON.stringify(gone));
    }
    errors.push(...d.errors);
    await d.context.close();

    // The ADC fixtures (lib/inl/adc/synth.ts): adc-sine (a sine histogram) and adc-code (a histogram of its own) as
    // they open; adc-sine with its input typed as a ramp; adc-in linked to adc-code as an ADC stepped test.
    const a = await openLang(browser, base, lang, {}, '?inlFixture=adc');
    const P = a.page;
    await P.waitForFunction(() => document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]').length >= 2, null, { timeout: 60000 }).catch(() => {});
    const adcIds = () => P.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].map((o) => ({ id: o.value, name: o.textContent })));
    const adc = await adcIds();
    const sine = adc.find((q) => /adc-sine/.test(q.name))?.id;
    const code = adc.find((q) => /adc-code/.test(q.name))?.id;
    ok(!!sine && !!code, `ADC fixtures ${lang}: adc-sine and adc-code open as ADC logs`, JSON.stringify(adc));
    if (sine && code) {
      await showSource(P, sine);
      add(await homePage(h, P, 'ADC fixtures (histograms)', lang, [sine, code]));
      // A ramp: adc-sine's input typed as a ramp.
      await setup(P, 'adc-sine', 'test', 'adc-input', 'ramp');
      await showSource(P, sine);
      const ramp = await P.waitForFunction(() => [...document.querySelectorAll('[data-testid=inl-rail] section[data-shown] div[data-k]')].some((r) => r.dataset.k === 'range'), null, { timeout: 30000 }).then(() => true, () => false);
      ok(ramp, `ADC fixtures ${lang}: adc-sine typed as a ramp shows the ramp's range in its group`);
      add(await homePage(h, P, 'ADC fixtures (ramp)', lang, [sine]));
      // Stepped: adc-in linked to adc-code, switched to ADC stepped.
      const codeLog = await P.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="adc-code"]')?.dataset.logId ?? null);
      await setup(P, 'adc-in', 'links', 'link-codeLog', codeLog);
      await setup(P, 'adc-in', 'test', 'adc-mode', 'adc-stepped');
      await P.waitForFunction(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].some((o) => /adc-in/.test(o.textContent)), null, { timeout: 60000 }).catch(() => {});
      const stepped = (await adcIds()).find((q) => /adc-in/.test(q.name))?.id;
      ok(!!stepped, `ADC fixtures ${lang}: adc-in is an ADC stepped test`);
      if (stepped) {
        await showSource(P, stepped);
        add(await homePage(h, P, 'ADC fixtures (stepped)', lang, [stepped]));
      }
    }
    errors.push(...a.errors);
    await a.context.close();
  }
  console.log(`one home: ${totals.strips} strips, ${totals.tiles} tiles, ${totals.presses} presses`);

  // D42 at every width in EN and NB, with the default strip and with seven tiles, a limit and a reference.
  const sizes = [{ w: 1440, h: 900 }, { w: 1280, h: 800 }, { w: 1024, h: 768 }, { w: 390, h: 844, phone: true }];
  const d42 = [];
  for (const lang of ['en', 'nb']) {
    for (const sz of sizes) {
      const o = await openLang(browser, base, lang, sz);
      const p = o.page;
      await openPair(h, p, files);
      const tag = `${lang} ${sz.w}×${sz.h}`;
      let row = { tag };
      if (sz.phone) {
        const arr = await share(p);
        row = { ...row, shown: arr.pct };
        ok(arr.pct >= 60 && arr.scrollY === 0, `${label} ${tag} (D42): the chart keeps ≥ 60 % on arrival`, `${arr.w}×${arr.h} = ${arr.pct.toFixed(1)} %`);
      } else {
        await p.evaluate(() => document.querySelector('[data-testid=inl-status-note] > button')?.click());
        await p.waitForTimeout(250);
        const both = await share(p);
        await p.click('[data-testid=inl-headline-toggle]');
        await p.waitForTimeout(250);
        const coll = await share(p);
        await p.click('[data-testid=inl-headline-toggle]');
        await p.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 10000 }).catch(() => {});
        await p.waitForTimeout(250);
        row = { ...row, shown: both.pct, collapsed: coll.pct };
        if (sz.w === 1440) {
          await p.click('[data-testid=inl-toggle-left]');
          await p.waitForTimeout(250);
          const one = await share(p);
          await p.click('[data-testid=inl-toggle-left]');
          await p.waitForTimeout(250);
          row.oneClosed = one.pct;
          ok(both.pct >= 45 && coll.pct >= 50 && one.pct >= 55, `${label} ${tag} (D42): ≥ 45 % with the strip and both panels, ≥ 50 % collapsed, ≥ 55 % with one panel closed`, `${both.pct.toFixed(1)} / ${coll.pct.toFixed(1)} / ${one.pct.toFixed(1)} %`);
        } else ok(both.strip === 76 && coll.strip === 0 && coll.pct > both.pct, `${label} ${tag} (D42, reported): the strip is 76 px and collapsing gives its room to the chart`, `${both.pct.toFixed(1)} → ${coll.pct.toFixed(1)} %`);
      }
      // Seven tiles, an offset limit and a reference: the same height and share, nothing cut.
      const before = await share(p);
      await openCz(p);
      await (await p.locator('[data-testid=inl-head-cz-list] li[data-fig=rms] [data-testid=inl-head-cz-tick]').elementHandle()).click();
      const refId = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-head-ref] option')].map((o) => o.value).find((v) => v && v !== 'pair') ?? null);
      if (refId) await p.selectOption('[data-testid=inl-head-ref]', refId);
      await closePops(p);
      const off = await look(p);
      const offNum = off?.tiles.find((q) => q.fig === 'offset')?.number;
      await setLimit(p, 'offset', { hi: String(offNum ?? 1) });
      await closePops(p);
      const l = await until(p, async () => {
        const x = await look(p);
        return x && x.tiles.length === 7 && x.tiles.some((q) => q.fig === 'offset' && q.state) && x.tiles.some((q) => q.delta !== null) ? x : null;
      }, 8000);
      await p.waitForTimeout(250);
      const after = await share(p);
      const pageWide = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      const cut = (l?.tiles ?? []).flatMap((q) => [q.cutLabel && `${q.fig} label`, q.cutValue && `${q.fig} value`, q.cutSub && `${q.fig} sub "${q.sub}"`].filter(Boolean));
      row.seven = after.pct;
      ok(!!l && cut.length === 0 && after.strip === before.strip && Math.abs(after.pct - before.pct) < 0.05 && pageWide,
        `${label} ${tag}: seven tiles with a limit and Δ to ${refId} keep the strip's ${after.strip} px and the chart's ${after.pct.toFixed(1)} %, nothing cut, the page no wider`, cut.slice(0, 3).join('; ') || JSON.stringify({ seven: l?.tiles.length, before: before.pct, after: after.pct, pageWide }));
      d42.push(row);
      errors.push(...o.errors);
      await o.context.close();
    }
  }
  const f = (x) => (x === undefined ? '' : `${x.toFixed(1)} %`);
  for (const r of d42) console.log(`D42 ${r.tag}: shown ${f(r.shown)}${r.collapsed !== undefined ? `, collapsed ${f(r.collapsed)}` : ''}${r.oneClosed !== undefined ? `, one panel closed ${f(r.oneClosed)}` : ''}, seven tiles ${f(r.seven)}`);
  ok(errors.length === 0, 'headhome: no page error', errors.slice(0, 3).join(' '));
}
