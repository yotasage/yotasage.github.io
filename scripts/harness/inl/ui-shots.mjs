// V6b: area `shots` of npm run ui (not in the default run: `npm run ui -- --area shots`). With the owner's A0/B0 paired
// (as area studio opens them; the example when absent) on the INL tab, the page in Light, Dark and High Contrast at
// 1440×900, 1280×800, 1024×768 and 390×844, in English and Norwegian (24 shots), plus at 1440 Light EN the Sweep, DNL,
// Transfer, one chart from More ▾, the Theory panel open and the INL chart with notes and a hidden trace (6 more). Each
// shot is measured too: no sideways overflow of the page, the strip's controls inside the strip and the screen
// (`stripReach`), and at 1280×800 and up the chart on screen without scrolling (R14); elements whose text is cut
// (scrollWidth past clientWidth with overflow hidden) are printed as NOTEs. Then contact sheets: an HTML page of six
// shots in a grid, each labelled (theme, width, language and the measures), rendered by the same browser and saved as
// out/v6b-sheet-<n>.png at most 1600 px wide. H3 adds a last sheet: the headline compared with a log and two limits,
// and its meter view, in Light, Dark and High Contrast at 1440×900 (the meter view also on a phone in Dark). P7 adds
// sheets 11–19: the Theory tab, the trace inspector (opened on the INL trace from the Traces tab) and the dialog "Figure for
// publication…" (from Export ▾), each in Light, Dark and High Contrast at 1440×900, 1024×768 and 390×844 in English
// and Norwegian (one context per theme, size and language, the three views in turn: 54 shots). W6 adds sheets 20 on
// (ui-shots-w6.mjs): phase 8's layout, the left panel's Data and Traces tabs, the right panel's Results and Inspector.
import { chartTab, stripKinds } from './ui-strip.mjs';
import { stripReach } from './ui-studio-narrow.mjs';
import { closeTheory, openTheory } from './ui-theory.mjs';
import { closePops, openCz, setLimit, until } from './ui-headedit.mjs';
import { look, meterOn } from './ui-headmeter.mjs';
import { w6Shots } from './ui-shots-w6.mjs';

const THEMES = ['light', 'dark', 'hc'];
const LANGS = ['en', 'nb'];
const SIZES = [
  { w: 1440, h: 900 },
  { w: 1280, h: 800 },
  { w: 1024, h: 768 },
  { w: 390, h: 844 },
];
const THEME_NAME = { light: 'Light', dark: 'Dark', hc: 'High Contrast' };

/** A fresh context in `theme` and `lang` (set in localStorage before the page's own scripts run). */
export async function openAs(h, browser, base, { w, h: ht }, theme, lang) {
  const context = await browser.newContext({ viewport: { width: w, height: ht } });
  await context.addInitScript(([th, lg]) => {
    try {
      localStorage.setItem('site.theme', th);
      localStorage.setItem('site.lang', lg);
    } catch {
      /* no storage */
    }
  }, [theme, lang]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(base + '/inl-dnl/main', { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 }).catch(() => {});
  return { context, page, errors };
}

/** The owner's pair (or the example) opened, accepted and the INL tab shown. */
export async function openPair(h, page, files) {
  if (files) await h.dropFiles(page, files);
  else await page.evaluate(() => document.querySelector('[data-testid=inl-start-example]').click());
  await h.waitSummary(page, { logs: 2 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await h.waitSummary(page, { logs: 2, pair: true });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === 'inl', null, { timeout: 15000 }).catch(() => {});
  await settle(page);
}

export async function settle(page, ms = 350) {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(ms);
}

/** What a shot shows: sideways overflow, the chart's place, the strip, the language, cut text. */
const measure = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const vw = innerWidth;
    const vh = innerHeight;
    const seen = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? null;
    const chart = box(seen('[data-testid=inl-chart] canvas') ?? seen('[data-testid=inl-overview-canvas]') ?? seen('[data-testid=inl-chart]'));
    const onScreen = !!chart && chart.x >= -0.5 && chart.y >= -0.5 && chart.x + chart.w <= vw + 0.5 && chart.y + chart.h <= vh + 0.5;
    // Cut text: a visible element with text of its own whose content is wider than its box and does not scroll.
    const cut = [];
    for (const el of document.querySelectorAll('[data-testid=inl-shell] *, [data-testid=inl-fig] *')) {
      if (cut.length >= 12) break;
      // The strip's note is an ellipsis by design (V6a) with its full text in its title.
      if (el.dataset.testid === 'inl-chart-note') continue;
      if (!el.getClientRects().length || el.scrollWidth <= el.clientWidth + 1 || el.clientWidth === 0) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      const cs = getComputedStyle(el);
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.visibility === 'hidden') continue;
      // An ellipsis with the whole text in the title is by design (the status line's long chip, V6b).
      if (cs.textOverflow === 'ellipsis' && el.title) continue;
      const r = el.getBoundingClientRect();
      // Text for screen readers only (a 1 px clipped box, H2c's whole words) is not seen.
      if (r.width <= 1 && r.height <= 1) continue;
      if (r.right < 0 || r.left > vw || r.bottom < 0 || r.top > vh) continue;
      const name = el.dataset.testid || el.getAttribute('aria-label') || `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`;
      cut.push(`${name} "${el.textContent.trim().slice(0, 28)}" ${el.scrollWidth}>${el.clientWidth}`);
    }
    // Crops for the detail sheets: the title bar, toolbar and strip across the width; the status line; the chart.
    const tb = box(seen('[data-testid=inl-toolbar]'));
    const bar = box(seen('[data-testid=inl-charts] > div:first-child'));
    const st = box(seen('[data-testid=inl-status-line]'));
    const head = box(seen('[data-testid=inl-headline]'));
    const clip = (y0, y1) => (y1 > y0 ? { x: 0, y: Math.max(0, y0), width: vw, height: Math.min(vh, y1) - Math.max(0, y0) } : null);
    const crops = {
      top: bar ? clip(0, bar.y + bar.h + 2) : null,
      status: st ? clip(st.y - 2, st.y + st.h + 2) : null,
      head: head ? clip(head.y - 2, head.y + head.h + 2) : null,
      chart: chart ? { x: Math.max(0, chart.x - 60), y: Math.max(0, chart.y - 40), width: Math.min(vw - Math.max(0, chart.x - 60), chart.w + 60), height: Math.min(vh - Math.max(0, chart.y - 40), chart.h + 60) } : null,
    };
    void tb;
    const nb = [...document.querySelectorAll('[data-notes]')].find((e) => e.getClientRects().length && e.dataset.notes);
    let notes = 0;
    try {
      notes = nb ? JSON.parse(nb.dataset.notes).notes.length : 0;
    } catch {
      /* none */
    }
    return {
      crops, notes, vw, vh, sw: document.documentElement.scrollWidth, scrollY: Math.round(scrollY), chart, onScreen, cut,
      lang: document.documentElement.lang, theme: document.documentElement.dataset.dsTheme,
    };
  });

/** One shot: its PNG (bytes), label and measures; checks for the overflow, the strip and (≥ 1280) R14. */
async function shoot(h, page, label, { r14 = false, strip = true } = {}) {
  const { ok } = h;
  const m = await measure(page);
  const sr = strip ? await stripReach(page) : null;
  ok(m.sw <= m.vw, `${label}: nothing overflows sideways`, `${m.sw} of ${m.vw}`);
  if (sr) ok(sr.out.length === 0 && (sr.cut <= 1 || sr.scrolls) && sr.tabsIn && sr.toolsOut.length === 0, `${label}: every control of the strip in the strip and on screen`, JSON.stringify({ rows: sr.h, out: sr.out, cut: sr.cut }));
  if (r14) ok(m.onScreen && m.scrollY === 0, `${label}: the chart on screen without scrolling (R14)`, JSON.stringify(m.chart));
  if (m.cut.length) console.log(`NOTE ${label}: text wider than its box: ${m.cut.join('; ')}`);
  const png = await page.screenshot();
  const crops = {};
  for (const [k, c] of Object.entries(m.crops)) if (c && c.width > 0 && c.height > 0) crops[k] = { png: await page.screenshot({ clip: c }), w: c.width };
  const facts = `${m.chart ? `chart ${m.chart.w}×${m.chart.h}` : 'no chart'}${sr ? `, strip ${sr.h} px` : ''}${m.cut.length ? `, ${m.cut.length} cut` : ''}${m.notes ? `, ${m.notes} notes` : ''}`;
  return { png, label, facts, w: m.vw, h: m.vh, crops };
}

/** A contact sheet of `shots` in `cols` columns, at most 1600 px wide, written to out/v6b-sheet-<n>.png. */
export async function sheet(browser, h, n, title, shots, cols, max = 1600) {
  const gap = 12;
  const natural = Math.max(...shots.map((s) => s.w));
  const cell = Math.min(natural, Math.floor((max - gap * (cols + 1)) / cols));
  const width = cell * cols + gap * (cols + 1);
  const cells = shots
    .map((s) => `<figure><img src="data:image/png;base64,${s.png.toString('base64')}" style="width:${Math.min(s.w, cell)}px"><figcaption><b>${s.label}</b> · ${s.facts}</figcaption></figure>`)
    .join('');
  const html = `<!DOCTYPE html><html><head><style>
    body{margin:0;padding:${gap}px;background:#777;font:13px/1.3 system-ui,sans-serif;color:#fff;width:${width - 2 * gap}px}
    h1{font-size:15px;margin:0 0 ${gap}px}
    .g{display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:${gap}px}
    figure{margin:0}img{display:block;border:1px solid #222}figcaption{padding:3px 0 0}
  </style></head><body><h1>${title}</h1><div class="g">${cells}</div></body></html>`;
  const context = await browser.newContext({ viewport: { width, height: 800 } });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const path = h.join(h.OUT, `v6b-sheet-${n}.png`);
  await page.screenshot({ path, fullPage: true });
  await context.close();
  console.log(`wrote ${path} (${shots.length} shots, ${width} px wide)`);
}

export async function areaShots(browser, base, flags, h) {
  const { ok, ownerDir, join, existsSync, readFileSync } = h;
  console.log('\n=== area shots');
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const owner = existsSync(a0p) && existsSync(b0p);
  if (!owner) console.log(`NOTE shots: ${a0p} or ${b0p} not found, the example is used`);
  const files = owner ? [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }] : null;
  const src = owner ? 'owner A0/B0' : 'example';
  // W6: only phase 8's sheets (20 on) with --w6.
  if (process.argv.includes('--w6')) return w6Shots(browser, base, h, files, src);

  let n = 0;
  const all = [];
  for (const size of SIZES) {
    const shots = [];
    for (const lang of LANGS) {
      for (const theme of THEMES) {
        const o = await openAs(h, browser, base, size, theme, lang);
        await openPair(h, o.page, files);
        const label = `${THEME_NAME[theme]} ${size.w}×${size.h} ${lang.toUpperCase()}`;
        shots.push(await shoot(h, o.page, label, { r14: size.w >= 1280 }));
        ok(o.errors.length === 0, `${label}: no page errors`, o.errors.join(' | '));
        await o.context.close();
      }
    }
    await sheet(browser, h, ++n, `INL tab, ${src}, ${size.w}×${size.h}`, shots, size.w < 600 ? 3 : 2);
    all.push(...shots);
  }

  // At 1440 Light EN: the Sweep, DNL, Transfer, a More ▾ chart, the theory, and INL with notes and a hidden trace.
  const extra = [];
  const one = async (what, go) => {
    const o = await openAs(h, browser, base, SIZES[0], 'light', 'en');
    await openPair(h, o.page, files);
    const strip = await go(o.page);
    await settle(o.page, 500);
    extra.push(await shoot(h, o.page, `Light 1440 EN ${what}`, { r14: true, strip }));
    ok(o.errors.length === 0, `Light 1440 EN ${what}: no page errors`, o.errors.join(' | '));
    await o.context.close();
  };
  await one('Sweep', async (p) => {
    await p.click('[data-testid=inl-chart-tab-sweep]');
    await p.waitForSelector('[data-testid=inl-overview-canvas]', { timeout: 15000 }).catch(() => {});
    return true;
  });
  await one('DNL', async (p) => (await chartTab(p, 'dnl'), true));
  await one('Transfer', async (p) => (await chartTab(p, 'transfer'), true));
  let moreKind = null;
  await one('More ▾', async (p) => {
    const kinds = await p.evaluate(() => (document.querySelector('[data-testid=inl-chart-more-wrap]')?.dataset.kinds ?? '').split(' ').filter(Boolean));
    moreKind = kinds[0] ?? null;
    if (moreKind) await chartTab(p, moreKind);
    return true;
  });
  extra[extra.length - 1].label += ` (${moreKind ?? 'none offered'})`;
  ok(!!moreKind, 'Light 1440 EN: More ▾ offers a chart', (await Promise.resolve(moreKind)) ?? '');
  await one('Theory', async (p) => {
    await openTheory(p);
    return true;
  });
  await one('INL notes + hidden trace', async (p) => {
    const g = await p.evaluate(() => {
      const e = document.querySelector('[data-testid=inl-chart]');
      const box = e.dataset.notes !== undefined ? e : e.parentElement;
      const r = box.getBoundingClientRect();
      const lg = (box.dataset.legend !== undefined ? box : e).dataset.legend;
      const panels = (box.dataset.viewPanels ?? e.dataset.viewPanels ?? '').split(';').filter(Boolean).map((s) => s.split(',').slice(1).map(Number));
      return { x: r.left, y: r.top, p: panels[0], legend: lg ? JSON.parse(lg) : null };
    });
    const at = (fx, fy) => ({ x: g.x + g.p[0] + g.p[2] * fx, y: g.y + g.p[1] + g.p[3] * fy });
    const write = async (s) => {
      const input = p.locator('[data-testid=inl-ann-input]');
      if (await input.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
        await input.fill(s);
        await input.press('Enter');
      }
    };
    await p.keyboard.press('t');
    const a = at(0.2, 0.25);
    await p.mouse.click(a.x, a.y);
    await write('Largest step here');
    await p.keyboard.press('a');
    const t0 = at(0.5, 0.15);
    const t1 = at(0.62, 0.45);
    await p.mouse.move(t0.x, t0.y);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(t0.x + ((t1.x - t0.x) * i) / 6, t0.y + ((t1.y - t0.y) * i) / 6);
    await p.mouse.up();
    await write('Arrow note');
    await p.waitForTimeout(200);
    await p.keyboard.press('m');
    await p.waitForTimeout(100);
    const m = at(0.75, 0.5);
    await p.mouse.click(m.x, m.y);
    await p.waitForTimeout(200);
    await p.keyboard.press('Escape');
    // Hide the first shown trace by a click on its name in the legend.
    const row = g.legend?.rows.filter((r) => !r.hidden).at(-1);
    if (row) await p.mouse.click(g.x + row.name.x + row.name.w / 2, g.y + row.name.y + row.name.h / 2);
    const off = at(0.9, 0.95);
    await p.mouse.click(off.x, off.y);
    return true;
  });
  await sheet(browser, h, ++n, `1440×900 Light EN, ${src}: Sweep, DNL, Transfer, More ▾, Theory, notes`, extra, 2);

  // Detail sheets at 1:1 (the parts where text is small): title bar, toolbar and strip; the status lines and the
  // phone's headline strip; the extra shots' charts.
  const part = (list, k) => list.filter((s) => s.crops[k]).map((s) => ({ png: s.crops[k].png, label: s.label, facts: k, w: s.crops[k].w }));
  const desk = all.filter((s) => s.w >= 1000);
  await sheet(browser, h, ++n, 'Detail: title bar, toolbar and strip (1:1)', [...part(desk.filter((s) => s.w >= 1280), 'top'), ...part(extra, 'top')], 1);
  await sheet(browser, h, ++n, 'Detail: 1024 title bar, toolbar and strip; phone top (1:1)', [...part(desk.filter((s) => s.w < 1280), 'top'), ...part(all.filter((s) => s.w < 600), 'top')], 1);
  await sheet(browser, h, ++n, 'Detail: status lines and the headline strips (1:1)', [...part(all, 'status'), ...part(all, 'head')], 1);
  await sheet(browser, h, ++n, "Detail: the extra shots' charts", part(extra, 'chart'), 2);

  // H3: the headline compared with a log, with an offset and an INL limit, and the meter view, in the three themes at
  // 1440 EN; the meter view on a phone in Dark.
  const head = [];
  for (const [theme, size] of [...THEMES.map((t) => [t, SIZES[0]]), ['dark', SIZES.at(-1)]]) {
    const o = await openAs(h, browser, base, size, theme, 'en');
    const p = o.page;
    await openPair(h, p, files);
    const label = `${THEME_NAME[theme]} ${size.w}×${size.h} EN`;
    await p.waitForFunction(() => document.querySelector('[data-testid=inl-headline]'), null, { timeout: 15000 }).catch(() => {});
    if (size.w > 600) {
      await openCz(p);
      const ref = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-head-ref] option')].map((x) => x.value).find((v) => v && v !== 'pair') ?? null);
      if (ref) await p.selectOption('[data-testid=inl-head-ref]', ref);
      await closePops(p);
      const off = (await look(p))?.tiles.find((q) => q.fig === 'offset')?.number;
      await setLimit(p, 'offset', { hi: String(off ?? 1) });
      await setLimit(p, 'inl', { hi: '0.5' });
      await closePops(p);
      await until(p, async () => ((await look(p))?.tiles.filter((q) => q.state).length ?? 0) >= 2, 15000);
      await settle(p, 400);
      head.push(await shoot(h, p, `${label} compared, two limits`, { strip: true }));
    }
    await meterOn(p, true);
    await settle(p, 400);
    head.push(await shoot(h, p, `${label} meter view`, { strip: false }));
    ok(o.errors.length === 0, `${label} headline compared and meter: no page errors`, o.errors.join(' | '));
    await o.context.close();
  }
  await sheet(browser, h, ++n, `Headline: compared with limits, and the meter view (${src})`, head, 2);
  await p7Shots(browser, base, h, files, src, n);
}

/** P7: the trace inspector open on the INL trace (the Traces tab's inspect button, W5b), in sight; the left panel or Setup sheet opened when needed. */
async function openInspector(page, phone) {
  await page.click('[data-testid=inl-chart-traces]');
  const ok = await page.locator('[data-testid=inl-trace-props-inl]').click({ timeout: 6000 }).then(() => true, () => false);
  if (!ok) return false;
  const shown = () => page.waitForFunction(() => {
    const e = document.querySelector('[data-testid=inl-trace-inspector]');
    const r = e?.getBoundingClientRect();
    return !!r && r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && !!e.querySelector('[data-testid=inl-inspector-toggle-trace]');
  }, null, { timeout: 4000 }).then(() => true, () => false);
  if (!(await shown())) {
    await page.click(`[data-testid=${phone ? 'inl-sheet-left' : 'inl-toggle-left'}]`).catch(() => {});
    if (!(await shown())) return false;
  }
  // As the page leaves it (the section's heading takes the focus): the shot shows what a visitor sees.
  return true;
}

/** P7: the dialog from Export ▾'s chart item (on a phone the chart's export button, as area exports), its preview drawn. */
async function openDialog(page, phone) {
  await page.click(`[data-testid=${phone ? 'inl-chart-export' : 'inl-export-menu'}]`);
  const ok = await page.locator(`[data-testid=${phone ? 'inl-chart-export-pub' : 'inl-exp-fig-chart-pub'}]`).click({ timeout: 15000 }).then(() => true, () => false);
  if (!ok) return false;
  await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-fig-preview]')?.dataset.w, null, { timeout: 30000 }).catch(() => {});
  return page.locator('[data-testid=inl-fig]').count().then((c) => c > 0);
}

async function p7Shots(browser, base, h, files, src, n0) {
  const { ok } = h;
  const sizes = [SIZES[0], SIZES[2], SIZES[3]];
  const views = [['theory', 'Theory tab'], ['trace', 'Trace inspector'], ['fig', 'Figure for publication…']];
  const got = Object.fromEntries(views.flatMap(([v]) => sizes.map((s) => [`${v}${s.w}`, []])));
  for (const size of sizes) {
    const phone = size.w < 600;
    for (const lang of LANGS) {
      for (const theme of THEMES) {
        const o = await openAs(h, browser, base, size, theme, lang);
        const p = o.page;
        await openPair(h, p, files);
        const label = `${THEME_NAME[theme]} ${size.w}×${size.h} ${lang.toUpperCase()}`;
        await openTheory(p);
        await settle(p, 400);
        got[`theory${size.w}`].push(await shoot(h, p, `${label} Theory`, { strip: false }));
        await closeTheory(p);
        await settle(p);
        const dg = await openDialog(p, phone);
        ok(dg, `${label}: the figure dialog opens from ${phone ? "the chart's export button" : 'Export ▾'} with its preview`);
        await settle(p, 400);
        got[`fig${size.w}`].push(await shoot(h, p, `${label} figure dialog`, { strip: false }));
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !document.querySelector('[data-testid=inl-fig]'), null, { timeout: 5000 }).catch(() => {});
        await settle(p);
        // Last, as on a phone it leaves the Setup sheet open.
        const tr = await openInspector(p, phone);
        ok(tr, `${label}: the trace inspector opens on the INL trace from the Traces tab, in sight`);
        await settle(p, 400);
        got[`trace${size.w}`].push(await shoot(h, p, `${label} trace inspector`, { strip: false }));
        ok(o.errors.length === 0, `${label} theory, trace inspector and figure dialog: no page errors`, o.errors.join(' | '));
        await o.context.close();
      }
    }
  }
  let n = n0;
  for (const [v, what] of views) for (const s of sizes) await sheet(browser, h, ++n, `P7 ${what}, ${src}, ${s.w}×${s.h}`, got[`${v}${s.w}`], s.w < 600 ? 3 : 2);
  await w6Shots(browser, base, h, files, src);
}
