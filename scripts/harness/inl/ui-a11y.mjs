// Area `a11y` of npm run ui (step L14b of docs/inl-dnl/milestones.md): accessibility, High Contrast, keys and phone.
// axe-core (harness only, MPL-2.0, never served; loaded by path from the plotter harness's node_modules as
// playwright-core is) scans, in Light, Dark and High Contrast: the shell with the owner's A0/B0 (the example where they
// are missing) and every Inspector section open, every dock tab, every chart tab, File ▾, the Export tab (E6), the key map, the
// Theory tab opened (P3; the Theory panel until then), and the ADC box (`?inlFixture=adc`) with both its charts: no serious or critical violation; moderate
// and minor ones are NOTEs by rule id. Contrast, read from the computed styles in every theme: the theory's citation
// links ≥ 4.5:1 on their background and ≥ 3:1 against the text around them, the chart tokens (ink ≥ 4.5:1, accent,
// axis and bad ≥ 3:1 on --pl-canvas), and every chart canvas painted in --pl-canvas, also after a theme switch without
// a reload. The keys, the tab order and phone width are in ui-a11y-keys.mjs. Called by ui.mjs with its helpers.

import { traceA11y } from './ui-traceinsp.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaA11yKeys } from './ui-a11y-keys.mjs';
import { showSweep } from './ui-overview.mjs';
import { chartTab, stripKinds } from './ui-strip.mjs';
import { closeTheory, drawAllFigs, openTheory } from './ui-theory.mjs';
import { headEditA11y } from './ui-headedit.mjs';
import { exportA11y } from './ui-exporttab-b.mjs';
import { chartToTab, toAnalyser } from './ui-exports.mjs';
import { openAllSections, openTraces, pickChoice } from './ui-insp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const AXE_PATH = join(here, '..', 'plotter', 'node_modules', 'axe-core', 'axe.min.js');
const THEMES = ['light', 'dark', 'hc'];

/** axe-core on `include` (a selector, or the whole document); violations with their nodes in short. */
async function axeScan(page, src, include = null) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(src);
  return page.evaluate(async (inc) => {
    const ctx = { include: inc ? [[inc]] : [['html']], exclude: [['nextjs-portal']] };
    const r = await window.axe.run(ctx, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      n: v.nodes.length,
      where: v.nodes.slice(0, 3).map((n) => {
        const d = n.any[0]?.data ?? {};
        const pair = v.id === 'color-contrast' ? ` ${d.fgColor} on ${d.bgColor} ${d.contrastRatio}:1` : '';
        return n.target.join(' ').slice(-70) + pair;
      }),
    }));
  }, include);
}

/** Colours in the page: any CSS colour to [r, g, b, a] by painting it, the background behind an element, contrast. */
export const COLOUR_JS = () => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, bot) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1);
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 1) break;
    }
    let out = [255, 255, 255, 1];
    for (let i = stack.length - 1; i >= 0; i--) out = over(stack[i], out);
    return out;
  };
  const lum = (c) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  window.__a11y = { rgba, over, bgOf, ratio };
};

/** Opens the page in `theme` (kept in localStorage, then a reload) with `query`; returns openPage's result. */
async function openThemed(h, browser, base, theme, query = '', ctx = {}) {
  const o = await h.openPage(browser, base, ctx, query);
  await o.page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
  await o.page.reload({ waitUntil: 'load' });
  await o.page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await o.page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 10000 });
  await o.page.evaluate(COLOUR_JS);
  return o;
}

/** The owner's A0/B0 dropped (or the example where they are missing); ms to the summary or null. */
async function openLogs(h, page) {
  const a0 = h.join(h.ownerDir, 'A0.CSV');
  const b0 = h.join(h.ownerDir, 'B0.CSV');
  if (existsSync(a0) && existsSync(b0)) {
    await h.dropFiles(page, [
      { name: 'A0.CSV', b64: readFileSync(a0).toString('base64'), lastModified: 1_765_000_000_000 },
      { name: 'B0.CSV', b64: readFileSync(b0).toString('base64'), lastModified: 1_765_000_000_000 },
    ]);
    return { ms: await h.waitSummary(page, { logs: 2, ms: 90000 }), what: 'owner A0/B0' };
  }
  await page.click('[data-testid=inl-start-example]');
  return { ms: await h.waitSummary(page, { logs: 2 }), what: 'example (owner files missing)' };
}

const settle = (page, ms = 250) => page.waitForTimeout(ms);

/** V1c: the ADC fixture shows its DAC log first and folds the ADC groups in the rail; this shows the first ADC log. */
async function showFirstAdc(page) {
  const v = await page.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  if (v) await pickChoice(page, 'inl-chart-source', v);
}

export async function areaA11y(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n=== area a11y');
  if (!existsSync(AXE_PATH)) {
    ok(false, `axe-core is at ${AXE_PATH}`, 'run npm install in scripts/harness/plotter (its own dependency)');
    return;
  }
  const AXE = readFileSync(AXE_PATH, 'utf8');
  const counts = {};
  let scans = 0;
  const scan = async (page, theme, state, include = null) => {
    // A colour half way through its transition (0.14 s on the title bar's tabs) is not a colour of the page.
    await page.waitForFunction(() => !document.getAnimations().some((a) => a.constructor.name === 'CSSTransition' && a.playState === 'running'), null, { timeout: 3000 }).catch(() => {});
    const v = await axeScan(page, AXE, include);
    scans++;
    const hard = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
    const soft = v.filter((x) => !(x.impact === 'serious' || x.impact === 'critical'));
    counts[theme] ??= { hard: 0, soft: 0, rules: new Set() };
    counts[theme].hard += hard.length;
    counts[theme].soft += soft.length;
    for (const x of soft) counts[theme].rules.add(`${x.id} (${x.impact})`);
    if (hard.length) for (const x of hard) console.log(`  ${theme} ${state}: ${x.id} (${x.impact}) ×${x.n}: ${x.where.join(' | ')}`);
    if (soft.length && flags.verbose) console.log(`NOTE ${theme} ${state}: ${soft.map((x) => `${x.id} ×${x.n} (${x.impact}): ${x.where.join(' | ')}`).join('; ')}`);
    return hard.length;
  };

  for (const theme of THEMES) {
    // The shell with the owner's logs, every Inspector section open, the dock with each tab, each chart tab, the menu.
    const o = await openThemed(h, browser, base, theme);
    const { page } = o;
    const logs = await openLogs(h, page);
    ok(logs.ms !== null, `${theme}: ${logs.what} open to the summary`, logs.ms !== null ? `${Math.round(logs.ms)} ms` : 'timed out');
    if (logs.ms === null) {
      await o.context.close();
      continue;
    }
    await openAllSections(page);
    await settle(page);
    const shellHard = await scan(page, theme, 'shell + Inspector');
    if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
    let dockHard = 0;
    for (const tab of ['codes', 'visits', 'runs', 'levels', 'notes']) {
      await page.click(`[data-testid=inl-dock-tab-${tab}]`);
      await settle(page, 300);
      dockHard += await scan(page, theme, `dock ${tab}`, '[data-testid=inl-dock-body]');
    }
    const tabs = ['sweep', ...(await stripKinds(page))];
    let chartHard = 0;
    for (const tab of tabs) {
      await chartTab(page, tab);
      await settle(page, 300);
      chartHard += await scan(page, theme, tab, '[data-testid=inl-charts]');
    }
    // V1b: More ▾ and Show ▾ open.
    await chartTab(page, 'inl');
    for (const m of ['more', 'show']) {
      if (!(await page.locator(`[data-testid=inl-chart-${m}]`).count())) continue;
      await page.click(`[data-testid=inl-chart-${m}]`);
      await settle(page, 150);
      chartHard += await scan(page, theme, `${m} ▾`);
      await page.click(`[data-testid=inl-chart-${m}]`);
      await settle(page, 150);
    }
    // V4b-2, W5b: the left panel's Traces tab (opened by the toolbar's Traces button), and the legend's colour popover.
    let looksHard = 0;
    let looksSeen = 0;
    if (await page.locator('[data-testid=inl-chart-traces]:not([disabled])').count()) {
      if (await openTraces(page)) looksSeen++;
      await settle(page, 150);
      looksHard += await scan(page, theme, 'Traces tab');
    }
    const lgd = await page.evaluate(() => {
      const e = document.querySelector('[data-testid=inl-chart]');
      const L = e?.dataset.legend ? JSON.parse(e.dataset.legend) : null;
      const r = e?.getBoundingClientRect();
      return L && r ? { x: r.left + L.rows[0].swatch.x + 8, y: r.top + L.rows[0].swatch.y + 7 } : null;
    });
    if (lgd) {
      await page.mouse.click(lgd.x, lgd.y);
      if (await page.waitForSelector('[data-testid=inl-legend-pop] [role=dialog]', { timeout: 3000 }).then(() => true, () => false)) {
        looksSeen++;
        looksHard += await scan(page, theme, 'legend colour popover');
      }
      await page.keyboard.press('Escape');
      await settle(page, 400);
    }
    ok(looksSeen === 2 && looksHard === 0, `${theme}: the Traces tab and the legend's colour popover have no serious or critical axe violation`, `${looksSeen} of 2 opened, ${looksHard}`);
    // P5b: the trace inspector (the Inspector's section Trace) from the legend popover's "More…": axe and a Tab walk.
    const ti = await traceA11y(page, theme, scan);
    ok(ti.opened && ti.hard === 0 && ti.reached && ti.rings, `${theme}: the trace inspector has no serious or critical axe violation and Tab reaches its close, colour, width, line style, opacity, name and shown, each with a focus ring`, JSON.stringify(ti));
    // E6: File ▾ holds the session items (Save, Open, Copy settings link) the Export menu had.
    await page.click('[data-testid=inl-file-menu]');
    await page.waitForSelector('[role=menu]', { timeout: 5000 });
    const menuHard = await scan(page, theme, 'File menu');
    await page.keyboard.press('Escape');
    await settle(page, 150);
    // E6 (the dialog Figure for publication… is gone): the Export tab opened by the chart's export button, axe.
    const xt = await chartToTab(page, 'inl-chart-export').then((f) => f.state === 'drawn', () => false);
    const xtHard = xt ? await scan(page, theme, 'Export tab') : -1;
    await toAnalyser(page);
    ok(xt && xtHard === 0, `${theme}: the chart's export button opens the Export tab, which has no serious or critical axe violation`, `opened ${xt}, ${xtHard}`);
    // E5b: the Export tab's settings (Figure with a trace's look, and Look): axe and a Tab walk with rings.
    const xs = await exportA11y(page, theme, scan);
    ok(xs.hard === 0 && xs.reached && xs.rings, `${theme}: the Export tab's settings (Figure, Look, Files) and its Python view with Copy ▾ have no serious or critical axe violation, and Tab from their tabs reaches the source and chart fields, each stop with a focus ring`, JSON.stringify(xs));
    await settle(page, 150);
    // H2b: the headline's Customize…, a tile's menu and Limit…; Pass and Fail in words on their tiles.
    const he = await headEditA11y(page, theme, scan, COLOUR_JS);
    ok(he.hard === 0 && he.contrast.some((c) => c.state === 'pass') && he.contrast.some((c) => c.state === 'fail') && he.contrast.every((c) => c.r >= 4.5),
      `${theme}: the headline's Customize…, tile menu and Limit… have no serious or critical axe violation, and Pass and Fail read ≥ 4.5:1 on their tiles`, JSON.stringify(he));
    let keysHard = -1;
    if (await page.locator('[data-testid=inl-keys-open]').count()) {
      await page.click('[data-testid=inl-keys-open]');
      await page.waitForSelector('[data-testid=inl-keys]', { timeout: 5000 });
      keysHard = await scan(page, theme, 'key map');
      await page.keyboard.press('Escape');
    }
    // The theory (P3: the Theory tab, the tabs in the title bar scanned with it), every topic open; its citation links
    // against their background and the text around them.
    await openTheory(page);
    await page.evaluate(() => document.querySelectorAll('#inl-theory details').forEach((d) => (d.open = true)));
    // T4: the figures load as they near the view; all of them drawn, so axe reads them.
    await drawAllFigs(page);
    await settle(page, 300);
    const theoryHard = (await scan(page, theme, 'theory', '[data-testid=inl-theory-view]')) + (await scan(page, theme, 'workspace tabs', '[data-testid=inl-title-bar]'));
    const cites = await page.evaluate(() => {
      const A = window.__a11y;
      return [...document.querySelectorAll('#inl-theory a[href^="#ref-"]')].map((a) => {
        const fg = A.rgba(getComputedStyle(a).color);
        const bg = A.bgOf(a);
        const p = a.parentElement.closest('p, li, div');
        const text = A.rgba(getComputedStyle(p).color);
        const deco = getComputedStyle(a).textDecorationLine;
        return { bg: A.ratio(A.over(fg, bg), bg), text: A.ratio(A.over(fg, bg), A.over(text, bg)), underline: deco.includes('underline'), weight: Number(getComputedStyle(a).fontWeight) };
      });
    });
    const minBg = Math.min(...cites.map((c) => c.bg));
    const apart = cites.every((c) => c.text >= 3 || c.underline);
    ok(cites.length > 0 && minBg >= 4.5 && apart, `${theme}: the theory's citation links are ≥ 4.5:1 on their background and stand apart from the text (≥ 3:1 or underlined)`, `${cites.length} links, min ${minBg.toFixed(2)}:1, against text ${Math.min(...cites.map((c) => c.text)).toFixed(2)}:1, underlined ${cites.filter((c) => c.underline).length}`);
    await closeTheory(page);
    // Chart tokens and canvases (the Results chart, the overview).
    await page.click('[data-testid=inl-chart-tab-inl]').catch(() => {});
    await settle(page, 400);
    const tok = await page.evaluate(() => {
      const A = window.__a11y;
      const el = document.querySelector('[data-testid=inl-charts]');
      const cs = getComputedStyle(el);
      const v = (n) => A.rgba(cs.getPropertyValue(n).trim());
      const canvas = v('--pl-canvas');
      const r = (n) => Number(A.ratio(v(n), canvas).toFixed(2));
      const paint = [...document.querySelectorAll('[data-testid=inl-shell] canvas')].filter((c) => c.width > 4 && c.height > 4).map((c) => {
        const d = c.getContext('2d').getImageData(1, 1, 1, 1).data;
        return Math.max(...[0, 1, 2].map((i) => Math.abs(d[i] - canvas[i])));
      });
      return { ink: r('--pl-ink'), ink2: r('--pl-ink-2'), accent: r('--pl-accent'), axis: r('--pl-line-strong'), bad: r('--pl-bad'), focus: r('--pl-focus'), paint };
    });
    ok(tok.ink >= 4.5 && tok.ink2 >= 4.5 && tok.accent >= 3 && tok.axis >= 3 && tok.bad >= 3 && tok.focus >= 3, `${theme}: the chart tokens contrast with --pl-canvas (ink, ink-2 ≥ 4.5:1; accent, axis, bad, focus ≥ 3:1)`, JSON.stringify(tok, (k, x) => (k === 'paint' ? undefined : x)));
    ok(tok.paint.length >= 2 && tok.paint.every((d) => d <= 2), `${theme}: every chart canvas is painted in --pl-canvas`, `${tok.paint.length} canvases, colour distance ${tok.paint.join(', ')}`);
    if (flags.shots && theme === 'hc') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${h.OUT}/a11y-hc.png`, clip: { x: 0, y: 0, width: 1000, height: 900 } });
    }
    ok(shellHard + dockHard + chartHard + menuHard + Math.max(0, keysHard) + theoryHard === 0 && keysHard === 0, `${theme}: no serious or critical axe violation on the shell, Inspector, ${tabs.length} chart tabs, 5 dock tabs, File ▾, the key map and the theory`, JSON.stringify({ shellHard, dockHard, chartHard, menuHard, keysHard, theoryHard }));
    ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, `${theme}: no request outside the site, no page error`, JSON.stringify({ outside: o.rec.outside.slice(0, 2), errors: o.rec.errors.slice(0, 2) }));
    await o.context.close();

    // The ADC box with both its charts.
    const a = await openThemed(h, browser, base, theme, '?inlFixture=adc');
    await showFirstAdc(a.page);
    const tiles = await a.page.waitForSelector('[data-testid=inl-adc-tiles]', { timeout: 30000 }).then(() => true, () => false);
    let adcHard = 0;
    for (const k of ['hist', 'trans']) {
      if (!(await a.page.locator(`[data-testid=inl-adc-tab-${k}]`).count())) continue;
      await a.page.click(`[data-testid=inl-adc-tab-${k}]`);
      await settle(a.page, 300);
      adcHard += await scan(a.page, theme, `ADC ${k}`, '[data-testid=inl-charts][data-adc]');
    }
    ok(tiles && adcHard === 0, `${theme}: the ADC box (histogram and transition levels) has no serious or critical axe violation`, tiles ? `${adcHard}` : 'no ADC tiles');
    await a.context.close();
  }
  for (const th of THEMES) {
    const c = counts[th];
    if (c) console.log(`NOTE axe ${th}: ${c.hard} serious/critical, ${c.soft} moderate/minor${c.rules.size ? `: ${[...c.rules].join(', ')}` : ''}`);
  }
  console.log(`NOTE ${scans} axe scans`);

  // A theme switch without a reload repaints the charts in the new theme's --pl-canvas.
  const s = await openThemed(h, browser, base, 'light');
  await s.page.click('[data-testid=inl-start-example]');
  await h.waitSummary(s.page, { logs: 2 });
  await s.page.click('[data-testid=inl-title-bar] [role=group] button:nth-child(3)');
  await s.page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'hc', null, { timeout: 5000 });
  // V1a: the shown canvases (the chart, then the Sweep tab's overview; a hidden one repaints when shown).
  const paintOf = async () => {
    let d = null;
    for (let i = 0; i < 40; i++) {
      await settle(s.page, 100);
      d = await s.page.evaluate(() => {
        const A = window.__a11y;
        const canvas = A.rgba(getComputedStyle(document.querySelector('[data-testid=inl-charts]')).getPropertyValue('--pl-canvas').trim());
        return [...document.querySelectorAll('[data-testid=inl-shell] canvas')].filter((c) => c.width > 4 && c.height > 4 && c.getClientRects().length > 0).map((c) => {
          const px = c.getContext('2d').getImageData(1, 1, 1, 1).data;
          return Math.max(...[0, 1, 2].map((k) => Math.abs(px[k] - canvas[k])));
        });
      });
      if (d.length >= 1 && d.every((q) => q <= 2)) break;
    }
    return d;
  };
  const paintChart = await paintOf();
  await showSweep(s.page);
  const paint = [...paintChart, ...(await paintOf())];
  ok(paint.length >= 2 && paint.every((d) => d <= 2), 'Light → High Contrast without a reload repaints every chart canvas in the new --pl-canvas', `colour distance ${paint.join(', ')}`);
  await s.context.close();

  await areaA11yKeys(browser, base, flags, { ...h, openThemed, COLOUR_JS });
}

// K16 (BL411): the Norwegian key map and axe pass (ui-k16.mjs).
export { AXE_PATH, axeScan, openThemed };
