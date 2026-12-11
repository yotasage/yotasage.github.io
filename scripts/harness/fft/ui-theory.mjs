// Area `theory` of `npm run ui` (U1c-3b, D22; P3, P47; U7, D40): the Examples workspace is gone, the examples have one
// home (the Datasets section's list). U7: Theory is a tab in the title bar ("Analyzer · Theory", the site's PillTabs) with
// a full-width view under the title bar (under the top bar on a phone), the analyzer laid out beneath it, hidden and
// inert. Ways in: the tab (mouse, arrows), each metric's "i" (at its part, heading focused), `#theory`, a part's
// `#fft-theory-m-<id>`, a session saved on the tab; ways out: the Analyzer tab, Escape and "Back to the analyzer", the
// focus back on the "i" or the Analyzer tab. Going there and back sends the worker nothing and renders the plot again
// never; its keys are off meanwhile. In EN and NB at 390, 1024 and 1440. Old sessions and links naming `examples` or
// `theory` open the Analyzer without error, Theory on its tab.
import { check, closeArea, idle, openArea, ROUTE, stored, waitFor } from './ui-lib.mjs';
import { WIDTHS } from './shots-states.mjs';

const A = 'theory';
const VIEW = { width: 1440, height: 900 };
const SESSION = 'ys.fft.session.v1';
const TABS = { en: ['Analyzer', 'Theory'], nb: ['Analysator', 'Teori'] };
const BACK = { en: 'Back to the analyzer', nb: 'Tilbake til analysatoren' };
/** Test-only counters: React commits (commitCount.ts) and every message posted to a worker. */
const COUNT = [() => {
  window.__fft = { commits: {} };
  window.__posts = 0;
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (...a) { window.__posts++; return post.apply(this, a); };
}, null];
const langInit = (l) => [(x) => { try { localStorage.setItem('site.lang', x); } catch { /* about:blank */ } }, l];

const errorsOf = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).split('\n')[0]));
  return errors;
};
/** The Theory view as the page shows it (null on the Analyzer), the tabs, the analyzer under it and the address. */
const view = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-testid=fft-theory]');
  const tabs = [...document.querySelectorAll('[data-testid=fft-ws-tabs] [role=tab]')];
  const sel = tabs.find((b) => b.getAttribute('aria-selected') === 'true')?.dataset.testid ?? '';
  const a = document.activeElement;
  const base = { sel, hash: location.hash, focus: a?.dataset?.testid || a?.id || a?.tagName || '', saved: JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}')?.ui?.workspace ?? '' };
  if (!p) return { open: false, ...base };
  const r = p.getBoundingClientRect();
  const shell = document.querySelector('[data-testid=fft-shell]').getBoundingClientRect();
  const above = document.querySelector(document.querySelector('[data-testid=fft-shell]').dataset.mode === 'phone' ? '[data-testid=fft-toolbar-row]' : '[data-testid=fft-title-bar]').getBoundingClientRect();
  const main = document.getElementById('main-content');
  const canvas = document.querySelector('[data-testid=fft-plot] canvas');
  return {
    open: true, ...base, at: p.dataset.at, w: Math.round(r.width), shellW: Math.round(shell.width), top: Math.round(r.top), aboveBottom: Math.round(above.bottom),
    bottom: Math.round(r.bottom), shellBottom: Math.round(shell.bottom), vw: innerWidth, pageW: document.documentElement.scrollWidth,
    loaded: !!p.querySelector('[data-testid=fft-theory-content]'), back: p.querySelector('[data-testid=fft-theory-back]')?.textContent ?? '',
    cites: p.querySelectorAll('[data-testid=fft-theory-content] a[href^="#"]').length,
    refs: /References|Referanser/.test(p.textContent) ? p.querySelectorAll('[data-testid=fft-theory-content] li').length : 0,
    katex: p.querySelectorAll('.katex').length,
    under: { inert: !!main?.inert, hidden: main ? getComputedStyle(main).visibility === 'hidden' : false, display: main ? getComputedStyle(main).display : '', canvas: canvas ? `${canvas.width}x${canvas.height}` : '' },
    tabsShown: tabs.length === 2 && tabs.every((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility === 'visible' && !b.closest('[inert]')),
  };
});
const shown = (page, pred = () => true, ms = 15_000) => waitFor(page, async () => { const v = await view(page); return v.open && v.loaded && pred(v) ? v : null; }, ms);
const gone = (page) => waitFor(page, async () => { const v = await view(page); return v.open ? null : v; }, 3000);
const counts = (page) => page.evaluate(() => ({ posts: window.__posts ?? 0, plot: window.__fft?.commits?.PlotStage ?? 0, canvas: (() => { const c = document.querySelector('[data-testid=fft-plot] canvas'); return c ? `${c.width}x${c.height}` : ''; })() }));

/** The view's state as `old` reads it (null on the Analyzer). */
const panel = async (page) => { const v = await view(page); return v.open ? v : null; };

/** The examples' one home: the Datasets list opens one with a click; no Examples workspace; the title bar's tabs are
 *  Analyzer and Theory only (U7). */
async function examples(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  let saved = null;
  try {
    const list = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-example-]')].map((b) => ({ id: b.dataset.testid.slice(12), tip: b.title, inSetup: !!b.closest('[data-testid=fft-left-pane]') })));
    const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-title-bar] [role=tab]')].map((b) => b.dataset.testid).join(','));
    const before = await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').dataset.active);
    await page.locator('[data-testid=fft-example-two-tone]').click();
    // X1b-1a: the example's generator may come a moment after the press (its own chunk): waited for by name.
    await idle(page, 30_000, (d) => /two_tone/.test(d.result ?? ''));
    const after = await page.evaluate(() => ({ active: document.querySelector('[data-testid=fft-shell]').dataset.active, result: document.querySelector('[data-testid=fft-shell]').dataset.result, pressed: document.querySelector('[data-testid=fft-example-two-tone]')?.getAttribute('aria-pressed') }));
    check(A, 'an example opens from the Datasets list (Two-Tone IMD3: analysed and marked); all six are there with their description as the tooltip; no Examples workspace; the title bar\'s tabs are Analyzer and Theory',
      list.length === 6 && list.every((e) => e.inSetup && e.tip.length > 20) && tabs === 'fft-ws-tab-analyzer,fft-ws-tab-theory' && after.active !== before && /two_tone/.test(after.active) && after.result === after.active && after.pressed === 'true',
      `${list.length} examples (${list.filter((e) => e.tip).length} with a tooltip), title bar tabs ${tabs}; active ${before} → ${after.active}, result ${after.result}, pressed ${after.pressed}`);
    // X1b-1a: the start screen's example already wrote a session; the one with Two-Tone comes 500 ms after its open.
    saved = await waitFor(page, () => page.evaluate((k) => { const v = localStorage.getItem(k); return v && v.includes('two-tone') ? v : null; }, SESSION), 10_000);
  } finally {
    await closeArea(A, context, page);
  }
  return saved || null;
}

/** Each metric's "i" opens the Theory tab at its part; Escape gives the focus back to that "i". The view covers the page
 *  under the title bar, the analyzer beneath it hidden and inert, still laid out (its canvas at its size). */
// U4d-1: a row's "i" is `data-part=info` (its label also holds the pin to the headline strip).
async function infos(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-results-list] [data-testid=fft-result-row]')]
      .filter((r) => r.querySelector('[data-part=info]')).map((r) => r.dataset.metric));
    const bad = [];
    let first = null;
    for (const id of ids) {
      await page.locator(`[data-testid=fft-results-list] [data-metric="${id}"] [data-part=info]`).click();
      const s = await waitFor(page, () => page.evaluate((m) => {
        const p = document.querySelector('[data-testid=fft-theory]');
        const part = document.getElementById(`fft-theory-m-${m}`);
        if (!p || p.dataset.at !== m || !part) return null;
        const body = document.querySelector('[data-testid=fft-theory-body]').getBoundingClientRect();
        const h = part.querySelector('h3').getBoundingClientRect();
        return {
          inView: h.top >= body.top - 1 && h.bottom <= body.bottom + 1,
          focused: document.activeElement === part.querySelector('h3'),
          formula: !!part.querySelector('.katex'),
          convention: /Convention|Konvensjon/.test(part.textContent),
          tab: document.querySelector('[data-testid=fft-ws-tab-theory]')?.getAttribute('aria-selected') === 'true',
        };
      }, id), 15_000);
      if (!first && s) first = await view(page);
      await page.keyboard.press('Escape');
      const back = await waitFor(page, () => page.evaluate((m) => {
        if (document.querySelector('[data-testid=fft-theory]')) return null;
        const a = document.activeElement;
        return a?.closest?.('[data-testid=fft-result-row]')?.dataset.metric === m ? 'back' : `focus on ${a?.tagName} ${a?.textContent?.slice(0, 20)}`;
      }, id), 3000);
      if (!s || !s.inView || !s.focused || !s.formula || !s.convention || !s.tab || back !== 'back') bad.push(`${id}: ${s ? `in view ${s.inView}, focused ${s.focused}, formula ${s.formula}, convention ${s.convention}, tab ${s.tab}` : 'not opened at its part'}; ${back || 'not closed by Escape'}`);
    }
    check(A, `each metric's "i" opens the Theory tab at its part (heading in view and focused, its formula and convention); Escape returns to the Analyzer with the focus on the "i" (${ids.length} metrics)`,
      ids.length >= 12 && bad.length === 0, bad.join('; ') || `${ids.length} of ${ids.length}`);
    const f = first;
    check(A, 'the Theory view covers the page under the title bar at full width; the analyzer under it is hidden and inert but laid out (not display: none, its canvas at its size)',
      !!f && f.w === f.shellW && f.top === f.aboveBottom && f.bottom === f.shellBottom && f.under.inert && f.under.hidden && f.under.display !== 'none' && /^[1-9]\d*x[1-9]/.test(f.under.canvas),
      f ? `${f.w} of ${f.shellW} px from ${f.top} (title bar to ${f.aboveBottom}) to ${f.bottom} of ${f.shellBottom}; under it inert ${f.under.inert}, hidden ${f.under.hidden}, display ${f.under.display}, canvas ${f.under.canvas}` : 'never opened');
  } finally {
    await closeArea(A, context, page);
  }
}

/** The tabs at 1440: Theory at the top with citations and references, the address and session name it; Back returns
 *  with the focus on the Analyzer tab; going there and back sends the worker nothing and renders the plot never. */
async function tabs(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [COUNT] });
  try {
    await idle(page);
    // Once there and back first: the Theory's chunk registers its words, which renders the page's words once (as the
    // drawer did); the round measured is the next one.
    await page.locator('[data-testid=fft-ws-tab-theory]').click();
    await shown(page);
    await page.locator('[data-testid=fft-ws-tab-analyzer]').click();
    await gone(page);
    // The counts once the page has settled (the scene and the strip arrive after the first result).
    let c0 = await counts(page);
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(500);
      const c = await counts(page);
      if (c.plot === c0.plot && c.posts === c0.posts) break;
      c0 = c;
    }
    await page.locator('[data-testid=fft-ws-tab-theory]').click();
    const s = await shown(page, (v) => v.katex >= 10);
    // The analyzer's keys are off while Theory shows: T (zoom to the tone), R (fit) and Ctrl+Z do nothing.
    await page.locator('[data-testid=fft-theory-body]').click({ position: { x: 4, y: 4 } });
    for (const k of ['t', 'r', 'Control+z']) await page.keyboard.press(k);
    await page.waitForTimeout(300);
    const saved = await waitFor(page, () => page.evaluate(() => JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}')?.ui?.workspace === 'theory' || null), 5000);
    check(A, 'the Theory tab opens the view at the top with KaTeX formulas, citations and the reference list; the tab is selected and keeps the focus; the address says #theory and the session the tab',
      !!s && s.at === '' && s.sel === 'fft-ws-tab-theory' && s.focus === 'fft-ws-tab-theory' && s.katex >= 10 && s.cites >= 5 && s.refs >= 5 && s.hash === '#theory' && saved === true,
      s ? `selected ${s.sel}, focus ${s.focus}, ${s.katex} formulas, ${s.cites} citations, ${s.refs} references, address ${s.hash}, session ${saved ? 'theory' : 'not saved'}` : 'not opened');
    await page.locator('[data-testid=fft-theory-back]').click();
    const b = await gone(page);
    await page.waitForTimeout(400);
    const c1 = await counts(page);
    const left = await waitFor(page, () => page.evaluate(() => JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}')?.ui?.workspace === 'analyzer' || null), 5000);
    check(A, '"Back to the analyzer" returns with the focus on the Analyzer tab, the address without its hash and the session on the Analyzer',
      !!b && b.sel === 'fft-ws-tab-analyzer' && b.focus === 'fft-ws-tab-analyzer' && b.hash === '' && left === true,
      b ? `selected ${b.sel}, focus ${b.focus}, address "${b.hash}", session ${left ? 'analyzer' : 'not saved'}` : 'not closed');
    check(A, 'to Theory and back (and T, R, Ctrl+Z pressed there) sends the worker nothing, renders the plot again never and keeps its canvas size (the round after the first, whose chunk adds the Theory’s words)',
      c1.posts === c0.posts && c1.plot === c0.plot && c1.canvas === c0.canvas && !!c0.canvas,
      `worker messages ${c0.posts} → ${c1.posts}, PlotStage commits ${c0.plot} → ${c1.plot}, canvas ${c0.canvas} → ${c1.canvas}`);
    // A reload on Theory comes back to it; after leaving, a reload stays on the Analyzer.
    await page.locator('[data-testid=fft-ws-tab-theory]').click();
    await shown(page);
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'load' });
    const r1 = await shown(page, () => true, 30_000);
    await idle(page);
    await page.keyboard.press('Escape');
    await gone(page);
    await waitFor(page, () => page.evaluate(() => JSON.parse(localStorage.getItem('ys.fft.session.v1') ?? '{}')?.ui?.workspace === 'analyzer' || null), 5000);
    await page.reload({ waitUntil: 'load' });
    await idle(page);
    const r2 = await view(page);
    check(A, 'a reload on Theory comes back to the Theory tab; once back on the Analyzer a reload stays there',
      !!r1 && r1.sel === 'fft-ws-tab-theory' && !r2.open && r2.sel === 'fft-ws-tab-analyzer', `${r1 ? `Theory (${r1.hash})` : 'not Theory'} after the first reload, ${r2.open ? 'Theory' : 'Analyzer'} after the second`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Every way in and out by mouse and keys, in English and Norwegian at 390, 1024 and 1440. */
async function ways(browser, base) {
  const bad = [];
  let n = 0;
  for (const lang of ['en', 'nb']) {
    for (const [width, height] of WIDTHS) {
      const { context, page } = await openArea(browser, base, A, { viewport: { width, height }, init: [langInit(lang)] });
      const at = `${lang} ${width}`;
      try {
        await page.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10_000 });
        const where = await page.evaluate(() => {
          const t = document.querySelector('[data-testid=fft-ws-tabs]');
          return { bar: t?.closest('[data-testid=fft-title-bar]') ? 'title' : t?.closest('[data-testid=fft-toolbar-row]') ? 'top' : 'none', names: [...(t?.querySelectorAll('[role=tab]') ?? [])].map((b) => b.textContent) };
        });
        if (where.bar !== (width < 768 ? 'top' : 'title')) bad.push(`${at}: the tabs in ${where.bar}`);
        if (where.names.join('|') !== TABS[lang].join('|')) bad.push(`${at}: tabs "${where.names.join(' · ')}"`);
        // Mouse: the tab in, Back out; the tab in, the Analyzer tab out.
        await page.locator('[data-testid=fft-ws-tab-theory]').click();
        let v = await shown(page);
        if (!v) bad.push(`${at}: the Theory tab did not open it`);
        else if (v.back !== BACK[lang]) bad.push(`${at}: Back reads "${v.back}"`);
        if (v && !v.tabsShown) bad.push(`${at}: the tabs are not shown over Theory`);
        if (v && v.pageW > width) bad.push(`${at}: the page is ${v.pageW} px wide`);
        if (v && v.top !== v.aboveBottom) bad.push(`${at}: the view starts at ${v.top}, not under the ${width < 768 ? 'top bar' : 'title bar'} (${v.aboveBottom})`);
        await page.locator('[data-testid=fft-theory-back]').click();
        v = await gone(page);
        if (!v || v.focus !== 'fft-ws-tab-analyzer') bad.push(`${at}: Back: ${v ? `focus ${v.focus}` : 'stayed'}`);
        await page.locator('[data-testid=fft-ws-tab-theory]').click();
        await shown(page);
        await page.locator('[data-testid=fft-ws-tab-analyzer]').click();
        v = await gone(page);
        if (!v || v.sel !== 'fft-ws-tab-analyzer') bad.push(`${at}: the Analyzer tab did not return`);
        // Keys: ArrowRight on the Analyzer tab opens Theory, ArrowLeft returns; again, then Escape returns.
        await page.focus('[data-testid=fft-ws-tab-analyzer]');
        await page.keyboard.press('ArrowRight');
        v = await shown(page);
        if (!v || v.focus !== 'fft-ws-tab-theory') bad.push(`${at}: ArrowRight: ${v ? `focus ${v.focus}` : 'not opened'}`);
        await page.keyboard.press('ArrowLeft');
        v = await gone(page);
        if (!v || v.focus !== 'fft-ws-tab-analyzer') bad.push(`${at}: ArrowLeft: ${v ? `focus ${v.focus}` : 'stayed'}`);
        await page.keyboard.press('ArrowRight');
        await shown(page);
        await page.keyboard.press('Escape');
        v = await gone(page);
        if (!v || v.focus !== 'fft-ws-tab-analyzer') bad.push(`${at}: Escape: ${v ? `focus ${v.focus}` : 'stayed'}`);
        // Enter on Back by keys.
        await page.keyboard.press('ArrowRight');
        await shown(page);
        await page.focus('[data-testid=fft-theory-back]');
        await page.keyboard.press('Enter');
        v = await gone(page);
        if (!v || v.focus !== 'fft-ws-tab-analyzer') bad.push(`${at}: Enter on Back: ${v ? `focus ${v.focus}` : 'stayed'}`);
        n++;
      } catch (e) {
        bad.push(`${at}: threw ${String(e?.message ?? e).split('\n')[0].slice(0, 100)}`);
      } finally {
        await closeArea(A, context, page);
      }
    }
  }
  check(A, 'every way in and out by mouse (the tabs, Back) and keys (ArrowRight and ArrowLeft on the tabs, Escape, Enter on Back) in EN and NB at 390, 1024 and 1440: the tabs in the title bar (the top bar below 768 px) in the language shown, the view under them, the focus back on the Analyzer tab',
    n === 6 && bad.length === 0, bad.slice(0, 6).join('; ') || `${n} of 6 (language × width)`);
}

/** `#theory` and a part's `#fft-theory-m-<id>` in the address open the tab (the part once the first analysis is in). */
async function anchors(browser, base) {
  const res = [];
  for (const [hash, at] of [['#theory', ''], ['#fft-theory-m-M-SNDR', 'M-SNDR']]) {
    // X1b-1a: a first visit has no analysis, so a metric's part (made from the analysis) is followed by a visitor who
    // has a session: the example opened from the start screen, then the address with the part's anchor loaded.
    const { context, page } = await openArea(browser, base, A, { viewport: VIEW, route: `${ROUTE}${at ? '' : hash}`, start: at ? 'example' : 'none' });
    if (at) {
      await page.goto('about:blank');
      await page.goto(`${base}${ROUTE}${hash}`, { waitUntil: 'load', timeout: 60_000 });
    }
    const errors = errorsOf(page);
    try {
      const v = await shown(page, (x) => x.at === at, 30_000);
      const part = at ? await waitFor(page, () => page.evaluate((m) => {
        const h = document.getElementById(`fft-theory-m-${m}`)?.querySelector('h3');
        if (!h) return null;
        const body = document.querySelector('[data-testid=fft-theory-body]').getBoundingClientRect();
        const r = h.getBoundingClientRect();
        return document.activeElement === h && r.top >= body.top - 1 && r.bottom <= body.bottom + 1 ? 'in view, focused' : null;
      }, at), 30_000) : 'top';
      res.push({ hash, ok: !!v && v.sel === 'fft-ws-tab-theory' && !!part && errors.length === 0, detail: `${hash}: ${v ? `Theory at "${v.at}", ${part ?? 'part not in view or focused'}` : 'not opened'}${errors.length ? `, errors ${errors.join('; ')}` : ''}` });
    } finally {
      await closeArea(A, context, page);
    }
  }
  check(A, 'an address with #theory opens the Theory tab at the top, one with #fft-theory-m-M-SNDR at SNDR\'s part (heading in view and focused once the analysis is in)',
    res.length === 2 && res.every((r) => r.ok), res.map((r) => r.detail).join('; '));
}

/** Old sessions and links naming `examples` or `theory`: the Analyzer without error, Theory with the Theory tab. */
async function old(browser, base, saved) {
  for (const ws of ['examples', 'theory']) {
    if (saved) {
      const rec = JSON.parse(saved);
      rec.ui.workspace = ws;
      const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [stored(SESSION, JSON.stringify(rec))] });
      const errors = errorsOf(page);
      try {
        const s = ws === 'theory' ? await waitFor(page, async () => { const x = await panel(page); return x?.loaded ? x : null; }, 15_000) : await panel(page);
        const st = await page.evaluate(() => ({ toolbar: !!document.querySelector('[data-testid=fft-toolbar-row]'), active: document.querySelector('[data-testid=fft-shell]').dataset.active, note: document.querySelector('[data-testid=fft-session-note]')?.textContent ?? '' }));
        check(A, `an old session saved in the ${ws === 'theory' ? 'Theory' : 'Examples'} workspace opens the Analyzer${ws === 'theory' ? ' on the Theory tab' : ''}, without error`,
          st.toolbar && /two_tone/.test(st.active) && (ws === 'theory' ? !!s : !s) && errors.length === 0 && !/dropped|ui\.workspace/i.test(st.note),
          `toolbar ${st.toolbar}, active ${st.active}, Theory ${s ? 'shown' : 'not shown'}, note "${st.note.slice(0, 80)}", errors ${errors.join('; ') || 'none'}`);
      } finally {
        await closeArea(A, context, page);
      }
    } else check(A, `an old session saved in the ${ws} workspace opens the Analyzer`, false, 'no session was saved by the first flow');
    const hash = `#s=${Buffer.from(JSON.stringify({ v: 2, setup: {}, workspace: ws })).toString('base64url')}`;
    const l = await openArea(browser, base, A, { viewport: VIEW, route: `${ROUTE}${hash}`, start: 'none' });
    const errors = errorsOf(l.page);
    try {
      await idle(l.page, 30_000);
      const s = ws === 'theory' ? await waitFor(l.page, async () => { const x = await panel(l.page); return x?.loaded ? x : null; }, 15_000) : await panel(l.page);
      const st = await l.page.evaluate(() => ({ toolbar: !!document.querySelector('[data-testid=fft-toolbar-row]'), note: document.querySelector('[data-testid=fft-link-note]')?.textContent ?? '' }));
      check(A, `a v2 link naming the old ${ws === 'theory' ? 'Theory' : 'Examples'} workspace opens the Analyzer${ws === 'theory' ? ' on the Theory tab' : ''}, without error`,
        st.toolbar && (ws === 'theory' ? !!s : !s) && errors.length === 0, `toolbar ${st.toolbar}, Theory ${s ? 'shown' : 'not shown'}, link note "${st.note.slice(0, 80)}", errors ${errors.join('; ') || 'none'}`);
    } finally {
      await closeArea(A, l.context, l.page);
    }
  }
}

/** Phone width: the "i" in the Results sheet opens Theory under the top bar, whose tabs stay (the rest of it hidden);
 *  Escape returns with the focus on the "i" in its sheet; the page does not widen. */
async function phone(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 390, height: 844 } });
  try {
    await page.locator('[data-testid=fft-toggle-right]').click();
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-shell]')?.dataset.sheet === 'right' || null), 3000);
    await page.locator('[data-testid=fft-results-list] [data-metric="M-SNDR"] [data-part=info]').click();
    const s = await shown(page, (v) => v.at === 'M-SNDR');
    const bar = await page.evaluate(() => {
      const more = document.querySelector('[data-testid=fft-phone-more]');
      return { moreHidden: !!more && getComputedStyle(more).visibility === 'hidden' && !!more.closest('[inert]'), sheetHidden: getComputedStyle(document.querySelector('[data-testid=fft-right-pane]')).visibility === 'hidden' };
    });
    await page.keyboard.press('Escape');
    const back = await waitFor(page, () => page.evaluate(() => {
      if (document.querySelector('[data-testid=fft-theory]')) return null;
      const a = document.activeElement;
      return { focus: a?.closest?.('[data-testid=fft-result-row]')?.dataset.metric ?? a?.tagName, sheet: document.querySelector('[data-testid=fft-shell]').dataset.sheet ?? '' };
    }), 3000);
    check(A, 'phone (390×844): the "i" in the Results sheet opens Theory at its part under the top bar, whose tabs stay while More and the sheet are hidden; Escape returns to the sheet with the focus on the "i"; the page does not widen',
      !!s && s.w === 390 && s.top === s.aboveBottom && s.bottom === s.shellBottom && s.tabsShown && bar.moreHidden && bar.sheetHidden && s.pageW <= 390 && back?.focus === 'M-SNDR' && back?.sheet === 'right',
      s ? `${s.w} px from ${s.top} (top bar to ${s.aboveBottom}) to ${s.bottom}, tabs shown ${s.tabsShown}, More hidden ${bar.moreHidden}, sheet hidden ${bar.sheetHidden}, page ${s.pageW} px; back: ${back ? `focus ${back.focus}, sheet ${back.sheet}` : 'not closed'}` : 'not opened');
  } finally {
    await closeArea(A, context, page);
  }
}

/** Area `theory`. */
/**
 * U7b (the INL & DNL analyser's history bug): a citation link in the Theory pushes a history entry (#ref-…). Follow
 * one, leave by the Analyzer tab, go back with the browser's Back and follow a second straight away: the Back opens the
 * Theory at #theory (Next.js's router does not write "/fft/main" over that entry), the second link's entry follows,
 * the page is never loaded again, and Back once more is the Theory at #theory.
 */
async function history(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    await page.evaluate(() => { window.__kept = 1; });
    await page.locator('[data-testid=fft-ws-tab-theory]').click();
    await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
    const cites = page.locator('[data-testid=fft-theory] a[href^="#ref-"]');
    const at = () => page.evaluate(() => ({ hash: location.hash, theory: !!document.querySelector('[data-testid=fft-theory]'), kept: window.__kept === 1, n: navigation.entries().length, i: navigation.currentEntry.index }));
    const first = await cites.nth(0).getAttribute('href');
    const second = await cites.nth(3).getAttribute('href');
    await cites.nth(0).click();
    await waitFor(page, () => page.evaluate(() => location.hash.startsWith('#ref-')), 4000);
    const pushed = await at();
    await page.locator('[data-testid=fft-ws-tab-analyzer]').click();
    await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]')), 4000);
    await page.goBack();
    await page.waitForTimeout(1000);
    const back = await at();
    if (back.theory) await cites.nth(3).click();
    await page.waitForTimeout(1500);
    const again = await at();
    await page.goBack();
    await page.waitForTimeout(1000);
    const back2 = await at();
    const ok = pushed.hash === first && pushed.n === 2 && back.hash === '#theory' && back.theory && back.i === 0 && again.hash === second && again.theory && again.i === 1 && back2.hash === '#theory' && back2.theory && [pushed, back, again, back2].every((x) => x.kept);
    check(A, "history: a citation link pushes one entry; after the Analyzer tab the browser's Back opens the Theory at #theory (not overwritten by the router), a second link followed straight away takes the next entry, Back again is #theory, and the page never loads again",
      ok, JSON.stringify({ pushed, back, again, back2 }));
  } finally {
    await closeArea(A, context, page);
  }
}

export async function runTheory(browser, base) {
  let saved = null;
  for (const [name, f] of [['examples', async (b, u) => { saved = await examples(b, u); }], ['infos', infos], ['tabs', tabs], ['ways', ways], ['anchors', anchors], ['old', (b, u) => old(b, u, saved)], ['phone', phone], ['history', history]]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
