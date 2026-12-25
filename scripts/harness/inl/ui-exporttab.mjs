// Area `exporttab` of npm run ui (step E5a of docs/inl-dnl/milestones-7.md; D80, D81, D92, D94): the Export tab. The
// title bar's third tab (`inl-ws-export`) opens a view over the analyser (laid out under it, hidden and inert) with
// `#export` in the URL and the focus on the tab; with no logs the Figures panel says to open some. `#export` on load
// opens it, Ctrl+E opens it with its title focused. On the example: every source of Add figure ▾ lists its chart kinds
// by group, the disabled ones with their reason; every available kind is added and its preview drawn (the canvas the
// layout's printed size at 96 DPI × the device ratio, `data-kind` and `data-source` the figure's, ink on the page);
// the same on the ADC fixture's logs. A round trip through the tab keeps the analyser's views, chart tab, pick, undo
// label and canvases; the Analyser's source, chart tab and zoom changed afterwards leave the tab's figures and the
// drawn preview as they were. "Add the chart shown in the Analyser" adds the shown chart. At 390 px in EN and NB the
// three tabs fit the title bar (ui-theory.mjs `barFit`) and nothing overflows sideways. Shots at 1440 and 390 px in
// Light and Dark: out/exporttab-<w>-<theme>.png (about 1000 px wide). No console error, no request outside the site.
// E5b: the settings (Figure, Look, undo, session, kept, the colour check) in ui-exporttab-b.mjs, run at the end.
// E5c: the files, the clipboard, the code views, the data rows and the phone in ui-exporttab-c.mjs, after it
// (`--area exportfiles` runs that part alone). E7a: one size per figure and the Files tab by keyboard in
// ui-exporttab-d.mjs, last (with part 3 under `--area exportfiles`).

import { choiceOptions, pickChoice } from './ui-insp.mjs';
import { barFit } from './ui-theory.mjs';
import { exportSettingsChecks } from './ui-exporttab-b.mjs';
import { exportFilesChecks } from './ui-exporttab-c.mjs';
import { exportSizeChecks } from './ui-exporttab-d.mjs';
import { exportK18bChecks } from './ui-exporttab-e.mjs';
import { exportK18cChecks } from './ui-exporttab-f.mjs';
import { exportK19aChecks } from './ui-exporttab-g.mjs';
import { exportK19bChecks } from './ui-exporttab-h.mjs';
import { exportK19cChecks } from './ui-exporttab-i.mjs';

const VIEW = '[data-testid=inl-export-view]';
const TAB_A = '[data-testid=inl-ws-analyser]';
const TAB_E = '[data-testid=inl-ws-export]';
const PANEL = '[data-testid=inl-xt-add-panel]';

/** Opens the Export tab from the title bar and waits for its lazily loaded content. */
export async function openExport(page, { ms = 20000 } = {}) {
  if (!(await page.locator(VIEW).count())) await page.click(TAB_E);
  await page.waitForSelector(`${VIEW} [data-testid=inl-xt]`, { timeout: ms });
}

const tabState = () => {
  const an = document.querySelector('[data-testid=inl-analyser]');
  const v = document.querySelector('[data-testid=inl-export-view]');
  return {
    view: !!v,
    content: !!document.querySelector('[data-testid=inl-xt]'),
    hash: location.hash,
    focus: document.activeElement?.dataset?.testid ?? document.activeElement?.id ?? '',
    tabs: [...document.querySelectorAll('[data-testid=inl-ws-tabs] [role=tab]')].map((b) => `${b.dataset.testid}:${b.getAttribute('aria-selected')}`).join(),
    inert: !!an?.inert,
    hidden: an ? getComputedStyle(an).visibility === 'hidden' : false,
    main: !!(v?.matches('main[aria-labelledby=inl-export-title]') || v?.querySelector('main[aria-labelledby=inl-export-title]')),
  };
};

/** What a round trip must keep (as area theory's). */
export const analyserState = () => {
  const an = document.querySelector('[data-testid=inl-analyser]');
  return {
    views: [...document.querySelectorAll('[data-view-panels]')].map((e) => e.dataset.viewPanels).join('|'),
    tab: document.querySelector('[data-testid^=inl-chart-tab-][aria-selected=true]')?.dataset.testid ?? '',
    pick: document.querySelector('[data-testid=inl-pick]')?.dataset.code ?? null,
    undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '',
    source: document.querySelector('[data-testid=inl-chart-source]')?.dataset.value ?? '',
    canvases: [...an.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`).join(' '),
  };
};

/** The preview: its state, the canvas against the layout, and whether the page has ink (a cheap sum of its pixels). */
export const previewInfo = () => {
  const p = document.querySelector('[data-testid=inl-xt-preview]');
  const c = document.querySelector('[data-testid=inl-xt-canvas]');
  if (!p || !c) return { state: 'none' };
  const dpr = window.devicePixelRatio || 1;
  const wpt = +c.dataset.widthPt;
  const hpt = +c.dataset.heightPt;
  let ink = 0;
  let sum = 0;
  if (c.width > 1 && c.height > 1) {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4 * 7) {
      if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) ink++;
      sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1000000007;
    }
  }
  return {
    state: p.dataset.state,
    kind: c.dataset.kind,
    source: c.dataset.source,
    w: c.width,
    h: c.height,
    wantW: Math.max(1, Math.round(wpt * (96 / 72) * dpr)),
    wantH: Math.max(1, Math.round(hpt * (96 / 72) * dpr)),
    dpr: +c.dataset.dpr === dpr,
    ink,
    sum,
    size: document.querySelector('[data-testid=inl-xt-size]')?.textContent ?? '',
  };
};

async function waitPreview(page, kind, source, ms = 30000) {
  try {
    await page.waitForFunction(
      ({ kind, source }) => {
        const p = document.querySelector('[data-testid=inl-xt-preview]');
        const c = document.querySelector('[data-testid=inl-xt-canvas]');
        return (p?.dataset.state === 'drawn' && c?.dataset.kind === kind && c?.dataset.source === source) || p?.dataset.state === 'miss' || p?.dataset.state === 'failed';
      },
      { kind, source },
      { timeout: ms, polling: 50 },
    );
  } catch {
    /* reported below */
  }
  return page.evaluate(previewInfo);
}

export async function openAdd(page, key) {
  await page.click('[data-testid=inl-xt-add]');
  await page.waitForSelector(PANEL, { timeout: 5000 });
  if (key && (await page.getAttribute(PANEL, 'data-source')) !== key) {
    await page.click('[data-testid=inl-xt-add-source]');
    await page.click(`[data-testid=inl-xt-add-source-list] [role=option][data-value="${key}"]`);
    await page.waitForSelector(`${PANEL}[data-source="${key}"]`, { timeout: 5000 });
  }
}

export const closeAdd = async (page) => {
  if (await page.locator(PANEL).count()) await page.keyboard.press('Escape');
};

/** Every source's kinds in Add figure ▾: `{ key, kinds: [{ kind, available, why }] }`. */
async function sourcesAndKinds(page) {
  await openAdd(page, null);
  await page.click('[data-testid=inl-xt-add-source]');
  const keys = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((o) => o.dataset.value));
  await page.keyboard.press('Escape');
  await closeAdd(page);
  const out = [];
  for (const key of keys) {
    await openAdd(page, key);
    const kinds = await page.evaluate(() =>
      // K19c: the theory's group (under every source) is part 9's.
      [...document.querySelectorAll('[data-testid=inl-xt-add-panel] [role=group]:not([data-group=theory]) [data-testid=inl-xt-kind]')].map((b) => ({ kind: b.dataset.kind, available: b.dataset.available === 'true' && !b.disabled, why: b.querySelector('[data-testid=inl-xt-why]')?.textContent ?? '' })),
    );
    await closeAdd(page);
    out.push({ key, kinds });
  }
  return out;
}

/** Adds every available kind of every source and checks each preview; returns the kinds added and the faults. */
async function addEvery(page, label) {
  const all = await sourcesAndKinds(page);
  const added = new Set();
  const disabled = new Map();
  const bad = [];
  for (const { key, kinds } of all) {
    const source = key.slice(key.indexOf(':') + 1);
    for (const k of kinds) {
      if (!k.available) {
        disabled.set(k.kind, k.why);
        if (!k.why.trim()) bad.push(`${key}/${k.kind}: disabled without a reason`);
        continue;
      }
      await openAdd(page, key);
      await page.click(`[data-testid=inl-xt-kind][data-kind="${k.kind}"]`);
      const p = await waitPreview(page, k.kind, source);
      const good = p.state === 'drawn' && p.kind === k.kind && p.source === source && p.w === p.wantW && p.h === p.wantH && p.dpr && p.ink > 50;
      if (good) added.add(k.kind);
      else bad.push(`${label} ${key}/${k.kind}: ${JSON.stringify({ ...p, size: undefined })}`);
    }
  }
  return { all, added, disabled, bad };
}

/** The example's suggested pair accepted, then back to the INL chart (accepting shows the Sweep once). */
export async function acceptPair(page, waitSummary) {
  // A click by script: on a phone the button is in the closed Data sheet.
  await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await waitSummary(page, { pair: true });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await page.waitForTimeout(400);
}

export async function areaExportTab(browser, base, flags, h) {
  const { ok, openPage, waitSummary, noOverflow, OUT, join } = h;
  console.log('\n=== area exporttab');
  // K19b: `INL_XT_ONLY=k19b` runs part 8 alone (`--area k19a` style without touching ui.mjs).
  if (process.env.INL_XT_ONLY === 'k19b') return exportK19bChecks(browser, base, h);
  // K19c: `INL_XT_ONLY=k19c` runs part 9 alone.
  if (process.env.INL_XT_ONLY === 'k19c') return exportK19cChecks(browser, base, h);
  const CATALOG_FIGURES = ['transfer', 'inl', 'dnl', 'hist', 'runs', 'updown', 'drift', 'noise', 'pair', 'logs', 'bits', 'allan', 'model', 'aux', 'adc-hist', 'adc-trans', 'sweep', 'settling'];

  // ── No logs: the tab by its tab, the hash, the focus, the analyser under it ──
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  let s = await page.evaluate(tabState);
  ok(!s.view && s.tabs === 'inl-ws-analyser:true,inl-ws-theory:false,inl-ws-export:false', 'the title bar has the tabs Analyser (chosen), Theory and Export; nothing of the Export tab is in the page on load', JSON.stringify(s));
  await page.click(TAB_E);
  await openExport(page);
  s = await page.evaluate(tabState);
  const empty = await page.evaluate(() => ({ empty: !!document.querySelector('[data-testid=inl-xt-empty]'), add: !!document.querySelector('[data-testid=inl-xt-empty-add]'), shown: document.querySelector('[data-testid=inl-xt-add-shown]')?.disabled, text: document.querySelector('[data-testid=inl-xt-empty]')?.textContent ?? '' }));
  ok(s.view && s.content && s.main && s.hash === '#export' && s.focus === 'inl-ws-export' && s.inert && s.hidden && s.tabs.endsWith('inl-ws-export:true'), 'the Export tab (by its tab) shows its view holding the page\'s main, #export in the URL, the focus on the tab; the analyser stays under it, hidden and inert', JSON.stringify(s));
  // K26b (BL896): Add figure stays for the theory's figures, which need no log.
  ok(empty.empty && empty.add && empty.shown === true && /Open logs/.test(empty.text) && /theory/.test(empty.text), 'with no logs the Figures panel says the charts need logs (the theory\'s figures none), offers Add figure, and "Add the chart shown in the Analyser" is disabled', JSON.stringify(empty));
  await page.click(TAB_A);
  await page.waitForTimeout(150);
  s = await page.evaluate(tabState);
  ok(!s.view && s.hash === '' && s.focus === 'inl-ws-analyser' && !s.inert && !s.hidden, 'the Analyser tab returns: no hash, the focus on the tab, the analyser shown', JSON.stringify(s));
  await o.context.close();

  // ── #export on load ──
  const hl = await openPage(browser, base, { viewport: { width: 1280, height: 800 } }, '#export');
  await hl.page.waitForSelector(`${VIEW} [data-testid=inl-xt]`, { timeout: 20000 }).catch(() => {});
  const onLoad = await hl.page.evaluate(tabState);
  ok(onLoad.view && onLoad.content && onLoad.hash === '#export' && onLoad.focus === 'inl-export-title', '#export on load opens the Export tab with its title focused', JSON.stringify(onLoad));
  await hl.context.close();

  // ── The example: Ctrl+E, every kind of every source, the round trip, independence ──
  const ex = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const p = ex.page;
  await p.click('[data-testid=inl-start-example]');
  const ms = await waitSummary(p, { logs: 2 });
  ok(ms !== null, 'example opens to the summary', ms !== null ? `${Math.round(ms)} ms` : 'timed out');
  await acceptPair(p, waitSummary);
  const a0 = await p.evaluate(analyserState);
  await p.locator('body').click({ position: { x: 700, y: 5 } }).catch(() => {});
  await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await p.keyboard.press('Control+e');
  await p.waitForSelector(`${VIEW} [data-testid=inl-xt]`, { timeout: 20000 }).catch(() => {});
  s = await p.evaluate(tabState);
  ok(s.view && s.hash === '#export' && s.focus === 'inl-export-title', 'Ctrl+E opens the Export tab with its title focused', JSON.stringify(s));
  // "Add the chart shown in the Analyser" (the INL chart of the pair, the example's first view).
  await p.click('[data-testid=inl-xt-add-shown]');
  const shown = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((r) => `${r.dataset.kind}@${r.dataset.source}`));
  ok(shown.length === 1 && /@/.test(shown[0]) && !shown[0].startsWith('sweep'), '"Add the chart shown in the Analyser" adds the chart the Analyser shows', shown.join());
  const r = await addEvery(p, 'example');
  const pairKinds = r.all.find((q) => q.key === 'dac:pair')?.kinds.map((k) => k.kind) ?? [];
  ok(r.bad.length === 0 && r.added.size >= 12 && r.disabled.size > 0, `example: every available kind of every source (${r.all.length} sources) is added and drawn at the layout's size at the device ratio, with its kind and source; each disabled kind gives its reason`, r.bad.slice(0, 4).join('; ') || `added ${[...r.added].join(', ')}; disabled ${[...r.disabled.keys()].join(', ') || 'none'}`);
  ok(pairKinds.includes('pair') && r.added.has('sweep'), 'the pair offers its Pair chart, and the Sweep is drawn from its own worker request', `pair kinds: ${pairKinds.join(', ')}`);
  const sel = await p.evaluate(() => {
    const rs = [...document.querySelectorAll('[data-testid=inl-xt-row]')];
    const bg = rs.map((e) => getComputedStyle(e).backgroundColor);
    return { selected: rs.filter((e) => e.dataset.selected).length, current: document.querySelectorAll('[data-testid=inl-xt-name][aria-current=true]').length, last: rs[rs.length - 1]?.dataset.selected === 'true', tinted: bg.filter((c) => c !== bg[0]).length };
  });
  ok(sel.selected === 1 && sel.current === 1 && sel.last, 'one figure is chosen at a time (the one added last), marked on its row and its name', JSON.stringify(sel));
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((e) => `${e.dataset.id}:${e.dataset.kind}@${e.dataset.source}`).join());
  // A figure chosen again draws again; its picture is kept for the independence check.
  await p.click('[data-testid=inl-xt-row] [data-testid=inl-xt-name]');
  const first = await p.evaluate(() => document.querySelector('[data-testid=inl-xt-row]').dataset);
  const before = await waitPreview(p, first.kind, first.source);
  // Back to the analyser: its state as it was.
  await p.click(TAB_A);
  await p.waitForTimeout(400);
  const a1 = await p.evaluate(analyserState);
  ok(JSON.stringify(a0) === JSON.stringify(a1), 'a round trip through the Export tab keeps the analyser\'s views, chart tab, pick, undo label, source and canvases', JSON.stringify(a0) === JSON.stringify(a1) ? '' : JSON.stringify({ a0, a1 }));
  // The Analyser's source, chart tab and zoom changed: the tab's figures and the drawn preview stay.
  const opts = (await choiceOptions(p, 'inl-chart-source', { timeout: 3000 })).map((q) => q.value);
  if (opts.length > 1) await pickChoice(p, 'inl-chart-source', opts[opts.length - 1]);
  await p.click('[data-testid=inl-chart-tab-dnl]').catch(() => {});
  await p.waitForTimeout(300);
  await p.locator('[data-testid=inl-chart]').focus().catch(() => {});
  await p.keyboard.press('+');
  await p.waitForTimeout(400);
  const a2 = await p.evaluate(analyserState);
  await openExport(p);
  const after = await waitPreview(p, first.kind, first.source);
  const rows2 = await p.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((e) => `${e.dataset.id}:${e.dataset.kind}@${e.dataset.source}`).join());
  ok(a2.source !== a1.source || a2.tab !== a1.tab, 'the Analyser\'s source and chart tab were changed for the check', JSON.stringify({ was: [a1.source, a1.tab], now: [a2.source, a2.tab], zoomed: a2.views !== a1.views }));
  ok(rows2 === rows && after.sum === before.sum && after.kind === before.kind && after.source === before.source, 'after the Analyser\'s source, chart tab and zoom changed, the tab\'s figures and the drawn preview are as they were', JSON.stringify({ rows: rows2 === rows, sum: [before.sum, after.sum] }));
  ok(ex.rec.errors.length === 0 && ex.rec.console.length === 0 && ex.rec.outside.length === 0, 'no page or console error, no request outside the site', JSON.stringify({ e: ex.rec.errors.slice(0, 2), c: ex.rec.console.slice(0, 2), o: ex.rec.outside.slice(0, 2) }));
  await ex.context.close();

  // ── The ADC fixture: its logs' kinds ──
  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  await ad.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3 && document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 90000 }).catch(() => {});
  await ad.page.waitForTimeout(500);
  await openExport(ad.page);
  const ra = await addEvery(ad.page, 'adc');
  const adcKeys = ra.all.filter((q) => q.key.startsWith('adc:')).map((q) => `${q.key}: ${q.kinds.map((k) => `${k.kind}${k.available ? '' : ' (off)'}`).join(' ')}`);
  ok(ra.bad.length === 0 && ra.added.has('adc-hist') && ra.added.has('adc-trans'), 'ADC fixture: the code histogram and transition levels of its ADC logs are added and drawn', ra.bad.slice(0, 4).join('; ') || adcKeys.join('; '));
  const covered = CATALOG_FIGURES.filter((k) => r.added.has(k) || ra.added.has(k) || r.disabled.has(k) || ra.disabled.has(k));
  ok(covered.length === CATALOG_FIGURES.length, 'every figure kind of the catalogue is added and drawn, or shown disabled with its reason, on the example and the ADC fixture', `missing: ${CATALOG_FIGURES.filter((k) => !covered.includes(k)).join(', ') || 'none'}; drawn ${new Set([...r.added, ...ra.added]).size} kinds`);
  await ad.context.close();

  // ── The title bar at 390 px in EN and NB; shots at 1440 and 390 in Light and Dark ──
  const fits = [];
  for (const lang of ['en', 'nb']) {
    const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    if (lang === 'nb') {
      await ph.page.click('[data-testid=inl-lang]');
      await ph.page.waitForTimeout(400);
    }
    await openExport(ph.page);
    await ph.page.waitForTimeout(200);
    const bar = await ph.page.evaluate(barFit);
    const nw = await noOverflow(ph.page);
    fits.push({ lang, ok: bar.ok && bar.labels.length === 3 && nw.sw <= nw.w && nw.bw <= nw.w, bar, nw });
    await ph.context.close();
  }
  ok(fits.every((f) => f.ok), 'at 390 px in EN and NB the three tabs fit the title bar on one row beside the home link and the controls, and nothing overflows sideways', fits.map((f) => `${f.lang}: ${f.ok ? f.bar.labels.join(' · ') : JSON.stringify(f)}`).join('; '));

  for (const [w, hgt] of [[1440, 900], [390, 844]]) {
    for (const scheme of ['light', 'dark']) {
      const phone = w < 768;
      const sh = await openPage(browser, base, { viewport: { width: w, height: hgt }, colorScheme: scheme, deviceScaleFactor: phone ? 1 : 0.7, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await sh.page.click('[data-testid=inl-start-example]').catch(async () => {
        await sh.page.click('[data-testid=inl-file-menu]');
        await sh.page.click('[data-testid=inl-menu-example]');
      });
      await waitSummary(sh.page, { logs: 2 });
      await acceptPair(sh.page, waitSummary);
      await openExport(sh.page);
      await sh.page.click('[data-testid=inl-xt-add-shown]');
      await openAdd(sh.page, 'dac:pair');
      await sh.page.click('[data-testid=inl-xt-kind][data-kind="pair"]').catch(() => closeAdd(sh.page));
      await openAdd(sh.page, 'sweep:sweep');
      await sh.page.click('[data-testid=inl-xt-kind][data-kind="sweep"]').catch(() => closeAdd(sh.page));
      await waitPreview(sh.page, 'sweep', 'sweep');
      await sh.page.screenshot({ path: join(OUT, `exporttab-${w}-${scheme}.png`), fullPage: phone });
      await openAdd(sh.page, 'dac:pair');
      await sh.page.screenshot({ path: join(OUT, `exporttab-${w}-${scheme}-add.png`) });
      await closeAdd(sh.page);
      await sh.context.close();
    }
  }
  console.log(`  shots: out/exporttab-{1440,390}-{light,dark}[-add].png`);
  await exportSettingsChecks(browser, base, h);
  await exportFilesChecks(browser, base, h);
  await exportSizeChecks(browser, base, h);
  await exportK18bChecks(browser, base, h);
  await exportK18cChecks(browser, base, h);
  await exportK19aChecks(browser, base, h);
  await exportK19bChecks(browser, base, h);
  await exportK19cChecks(browser, base, h);
}
