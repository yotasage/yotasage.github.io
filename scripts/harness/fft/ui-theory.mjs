// Area `theory` of `npm run ui` (U1c-3b, D22; P3, P47): the Examples and Theory workspaces are gone. The examples have
// one home, the Datasets section's list (each with its description as the tooltip; one click opens and analyses it).
// Theory is a panel over the Results pane: each metric's "i" opens it at that metric's part (its heading focused and in
// view, with its formula and convention), Escape closes it and gives the focus back to the "i"; the title bar's Theory
// button opens it at the top with the citations and the references, "Full width" widens it over the row and × closes
// it (the focus back on the button). Old sessions and links naming `examples` or `theory` open the Analyzer without
// error, Theory with its panel open. At phone width the panel fills the screen and Escape closes it.
import { check, closeArea, idle, openArea, ROUTE, stored, waitFor } from './ui-lib.mjs';

const A = 'theory';
const VIEW = { width: 1440, height: 900 };
const SESSION = 'ys.fft.session.v1';

const errorsOf = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).split('\n')[0]));
  return errors;
};
/** The panel as the page shows it, or null when it is closed. */
const panel = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-testid=fft-theory]');
  if (!p) return null;
  const r = p.getBoundingClientRect();
  const row = document.querySelector('[data-testid=fft-stage-row]').getBoundingClientRect();
  const a = document.activeElement;
  return {
    at: p.dataset.at, wide: p.hasAttribute('data-wide'), w: Math.round(r.width), rowW: Math.round(row.width), right: Math.round(row.right - r.right),
    vw: innerWidth, top: Math.round(r.top), h: Math.round(r.height), focus: a?.id || a?.dataset?.testid || a?.tagName || '',
    loaded: !!p.querySelector('[data-testid=fft-theory-content]'),
    cites: p.querySelectorAll('[data-testid=fft-theory-content] a[href^="#"]').length,
    refs: /References|Referanser/.test(p.textContent) ? p.querySelectorAll('[data-testid=fft-theory-content] li').length : 0,
    katex: p.querySelectorAll('.katex').length,
  };
});

/** The examples' one home: the Datasets list opens one with a click; no Examples workspace, no title bar tabs. */
async function examples(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  let saved = null;
  try {
    const list = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-example-]')].map((b) => ({ id: b.dataset.testid.slice(12), tip: b.title, inSetup: !!b.closest('[data-testid=fft-left-pane]') })));
    const tabs = await page.locator('[data-testid=fft-title-bar] [role=tab]').count();
    const before = await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').dataset.active);
    await page.locator('[data-testid=fft-example-two-tone]').click();
    await idle(page, 30_000);
    const after = await page.evaluate(() => ({ active: document.querySelector('[data-testid=fft-shell]').dataset.active, result: document.querySelector('[data-testid=fft-shell]').dataset.result, pressed: document.querySelector('[data-testid=fft-example-two-tone]')?.getAttribute('aria-pressed') }));
    check(A, 'an example opens from the Datasets list (Two-Tone IMD3: analysed and marked); all six are there with their description as the tooltip; no Examples workspace or title bar tabs',
      list.length === 6 && list.every((e) => e.inSetup && e.tip.length > 20) && tabs === 0 && after.active !== before && /two_tone/.test(after.active) && after.result === after.active && after.pressed === 'true',
      `${list.length} examples (${list.filter((e) => e.tip).length} with a tooltip), ${tabs} title bar tabs; active ${before} → ${after.active}, result ${after.result}, pressed ${after.pressed}`);
    saved = await waitFor(page, () => page.evaluate((k) => localStorage.getItem(k), SESSION), 10_000);
  } finally {
    await closeArea(A, context, page);
  }
  return saved || null;
}

/** Each metric's "i" opens the panel at its part; Escape closes it and the focus is back on that "i". */
// U4d-1: a row's "i" is `data-part=info` (its label also holds the pin to the headline strip).
async function infos(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-results-list] [data-testid=fft-result-row]')]
      .filter((r) => r.querySelector('[data-part=info]')).map((r) => r.dataset.metric));
    const bad = [];
    let first = null;
    for (const id of ids) {
      const btn = page.locator(`[data-testid=fft-results-list] [data-metric="${id}"] [data-part=info]`);
      await btn.click();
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
        };
      }, id), 15_000);
      if (!first && s) first = await panel(page);
      await page.keyboard.press('Escape');
      const back = await waitFor(page, () => page.evaluate((m) => {
        if (document.querySelector('[data-testid=fft-theory]')) return null;
        const a = document.activeElement;
        return a?.closest?.('[data-testid=fft-result-row]')?.dataset.metric === m ? 'back' : `focus on ${a?.tagName} ${a?.textContent?.slice(0, 20)}`;
      }, id), 3000);
      if (!s || !s.inView || !s.focused || !s.formula || !s.convention || back !== 'back') bad.push(`${id}: ${s ? `in view ${s.inView}, focused ${s.focused}, formula ${s.formula}, convention ${s.convention}` : 'not opened at its part'}; ${back || 'not closed by Escape'}`);
    }
    check(A, `each metric's "i" opens Theory at its part (heading in view and focused, its formula and convention); Escape closes it and the focus returns to the "i" (${ids.length} metrics)`,
      ids.length >= 12 && bad.length === 0, bad.join('; ') || `${ids.length} of ${ids.length}`);
    check(A, 'the panel lies over the Results pane at the right of the row, at least 480 px wide, not modal (the plot stays)',
      !!first && first.right === 0 && first.w >= 480 && first.w < first.rowW && (await page.locator('[data-testid=fft-plot] canvas').count()) > 0,
      first ? `${first.w} of ${first.rowW} px, ${first.right} px from the right` : 'never opened');
  } finally {
    await closeArea(A, context, page);
  }
}

/** The title bar's Theory button: the top of the panel with citations and references; Full width; × gives the focus back. */
async function titleBar(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    const open = page.locator('[data-testid=fft-theory-open]');
    await open.click();
    const s = await waitFor(page, async () => { const x = await panel(page); return x?.loaded && x.katex > 0 ? x : null; }, 15_000) || (await panel(page));
    const expanded = await open.getAttribute('aria-expanded');
    check(A, 'the title bar\'s Theory button opens the panel at the top, its title focused, with KaTeX formulas, citations and the reference list (Bibliography from getStaticProps)',
      !!s && s.at === '' && s.focus === 'fft-theory-title' && s.katex >= 10 && s.cites >= 5 && s.refs >= 5 && expanded === 'true',
      s ? `focus ${s.focus}, ${s.katex} formulas, ${s.cites} citations, ${s.refs} references, aria-expanded ${expanded}` : 'not opened');
    await page.locator('[data-testid=fft-theory-wide]').click();
    const w = await panel(page);
    await page.locator('[data-testid=fft-theory-wide]').click();
    const n = await panel(page);
    await page.locator('[data-testid=fft-theory-close]').click();
    const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]') && document.activeElement?.dataset?.testid), 3000);
    check(A, 'Full width widens the panel over the whole row and back; × closes it and the focus returns to the Theory button',
      !!w && w.wide && w.w === w.rowW && !!n && !n.wide && n.w < n.rowW && gone === 'fft-theory-open',
      `wide ${w?.w}/${w?.rowW} px, back ${n?.w} px; focus after × ${gone || 'not closed'}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** Old sessions and links naming `examples` or `theory`: the Analyzer without error, Theory with the panel open. */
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
        check(A, `an old session saved in the ${ws === 'theory' ? 'Theory' : 'Examples'} workspace opens the Analyzer${ws === 'theory' ? ' with the Theory panel open' : ''}, without error`,
          st.toolbar && /two_tone/.test(st.active) && (ws === 'theory' ? !!s : !s) && errors.length === 0 && !/dropped|ui\.workspace/i.test(st.note),
          `toolbar ${st.toolbar}, active ${st.active}, panel ${s ? 'open' : 'closed'}, note "${st.note.slice(0, 80)}", errors ${errors.join('; ') || 'none'}`);
      } finally {
        await closeArea(A, context, page);
      }
    } else check(A, `an old session saved in the ${ws} workspace opens the Analyzer`, false, 'no session was saved by the first flow');
    const hash = `#s=${Buffer.from(JSON.stringify({ v: 2, setup: {}, workspace: ws })).toString('base64url')}`;
    const l = await openArea(browser, base, A, { viewport: VIEW, route: `${ROUTE}${hash}` });
    const errors = errorsOf(l.page);
    try {
      await idle(l.page, 30_000);
      const s = ws === 'theory' ? await waitFor(l.page, async () => { const x = await panel(l.page); return x?.loaded ? x : null; }, 15_000) : await panel(l.page);
      const st = await l.page.evaluate(() => ({ toolbar: !!document.querySelector('[data-testid=fft-toolbar-row]'), note: document.querySelector('[data-testid=fft-link-note]')?.textContent ?? '' }));
      check(A, `a v2 link naming the old ${ws === 'theory' ? 'Theory' : 'Examples'} workspace opens the Analyzer${ws === 'theory' ? ' with the Theory panel open' : ''}, without error`,
        st.toolbar && (ws === 'theory' ? !!s : !s) && errors.length === 0, `toolbar ${st.toolbar}, panel ${s ? 'open' : 'closed'}, link note "${st.note.slice(0, 80)}", errors ${errors.join('; ') || 'none'}`);
    } finally {
      await closeArea(A, l.context, l.page);
    }
  }
}

/** Phone width: the panel fills the screen from an "i", Escape closes it. */
async function phone(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: { width: 390, height: 844 } });
  try {
    await page.locator('[data-testid=fft-results-list] [data-metric="M-SNDR"] [data-part=info]').evaluate((e) => e.click());
    const s = await waitFor(page, async () => { const x = await panel(page); return x?.loaded && x.at === 'M-SNDR' ? x : null; }, 15_000) || (await panel(page));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    await page.keyboard.press('Escape');
    const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]')), 3000);
    check(A, 'phone (390×844): the "i" opens Theory over the whole screen at its part; Escape closes it; the page does not widen',
      !!s && s.w === 390 && s.top === 0 && s.h === 844 && wide <= 390 && gone === true, s ? `${s.w}×${s.h} at ${s.top}, page ${wide} px, closed ${gone}` : 'not opened');
  } finally {
    await closeArea(A, context, page);
  }
}

/** Area `theory`. */
export async function runTheory(browser, base) {
  let saved = null;
  for (const [name, f] of [['examples', async (b, u) => { saved = await examples(b, u); }], ['infos', infos], ['titleBar', titleBar], ['old', (b, u) => old(b, u, saved)], ['phone', phone]]) {
    try {
      await f(browser, base);
    } catch (e) {
      check(A, `${name}: ran to the end`, false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
}
