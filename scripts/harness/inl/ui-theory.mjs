// Area `theory` of npm run ui (step L14a of docs/inl-dnl/milestones.md; V1d of milestones-2.md; P3 of
// milestones-4.md, D49): the theory as a tab in the title bar. Nothing of it is in the page on load; the centred tabs
// "Analyser · Theory" (`inl-ws-analyser`, `inl-ws-theory`) switch to a full-width view (`inl-theory-view`) with the
// analyser kept laid out under it, hidden and inert, the URL's hash `#theory`, the focus left on the tab. The view: a
// sticky contents list (chips below 1024 px) with the topic in view marked, one text column of at most 760 px, seven
// topics open, every citation number at its place in the reference list and every reference cited, 18 equations as
// MathML with no KaTeX error, the references at the end; a contents entry scrolls the view (not the page) to its topic,
// names it in the URL and focuses its heading; a citation moves to its reference. On the example at 1440×900 every "i"
// and every TermLink (rows, folded rows, hints) of the rail's shown group opens the tab at its topic with its heading
// focused and one history entry pushed, and Escape, the browser's Back, the Analyser tab and "← Back to the analyser"
// (in turn) each return with the focus on the link; a round trip keeps the Sweep's view, the chart tab, the rail's and
// the dock's scroll, the pick and the undo label, and the worker gets no message. The ADC fixture's "i"s open `adc`.
// A reload on `#theory` and on `#inl-theory-bits` opens the tab there. K20 (BL421): every "i" opens its figure's own
// paragraph (`#inl-theory-<topic>-<part>`, its title focused), `#inl-theory-adc-beta` on a reload too, and the 33
// paragraphs have their words in EN and NB and their formulas drawn. A session file with `workspace` opens the tab,
// one saved on the analyser has none and opens the analyser, saved again byte for byte (but its time); the recent
// logs' session kept on the tab continues on it. At 1440, 1024, 390 and 360 px in EN and NB the tabs fit the title
// bar on one row beside the title and the controls (centred from 1024 px up) and the column is at most 760 px.
// No request leaves the site. Called by ui.mjs with its helpers; `openTheory` is used by the areas a11y, inventory and
// shots.

import { grab, text } from './ui-exports.mjs';
import { showSweep } from './ui-overview.mjs';
import { pickChoice } from './ui-insp.mjs';

const TOPICS = ['lines', 'pooling', 'runs', 'bits', 'allan', 'adc', 'fullscale'];
const EQUATIONS = 18;
const VIEW = '[data-testid=inl-theory-view]';
const TAB_A = '[data-testid=inl-ws-analyser]';
const TAB_T = '[data-testid=inl-ws-theory]';

/** Opens the Theory tab from the title bar and waits for its lazily loaded content. */
export async function openTheory(page, { ms = 15000 } = {}) {
  if (!(await page.locator(VIEW).count())) await page.click(TAB_T);
  await page.waitForSelector(`${VIEW} #inl-theory [data-testid=inl-theory-refs] li`, { timeout: ms });
}

/** K20: English or Norwegian by the title bar's language button (`html[lang]` says which is on). */
async function setLang(page, lang) {
  if (!(await page.evaluate(() => document.documentElement.lang)).startsWith(lang)) await page.click('[data-testid=inl-lang]');
  await page.waitForFunction((l) => document.documentElement.lang.startsWith(l), lang, { timeout: 5000 }).catch(() => {});
}

/** Back to the analyser by its tab. */
export async function closeTheory(page) {
  if (await page.locator(VIEW).count()) await page.click(TAB_A);
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-theory-view]'), null, { timeout: 5000 }).catch(() => {});
}

/** T4: every topic opened and the theory's body scrolled from top to bottom a screen at a time, so each figure is drawn
 *  (a figure loads as it nears the view, components/Inl/theoryFig/LazyFig.tsx), then back to the top. Returns the ids
 *  of the figures still not drawn. */
export async function drawAllFigs(page, { ms = 15000 } = {}) {
  await page.evaluate(() => document.querySelectorAll('#inl-theory details').forEach((d) => (d.open = true)));
  const t0 = Date.now();
  let y = 0;
  for (;;) {
    const st = await page.evaluate((to) => {
      const b = document.querySelector('[data-theory-body]');
      b.scrollTop = to;
      return { h: b.scrollHeight, c: b.clientHeight, top: b.scrollTop };
    }, y);
    await page.waitForTimeout(120);
    await page.waitForFunction(() => !document.querySelector('#inl-theory figure[aria-busy=true]'), null, { timeout: ms }).catch(() => {});
    if (st.top + st.c >= st.h - 1 || Date.now() - t0 > 60000) break;
    y = st.top + st.c;
  }
  await page.waitForTimeout(100);
  return page.evaluate(() => {
    document.querySelector('[data-theory-body]').scrollTop = 0;
    return [...document.querySelectorAll('#inl-theory figure[data-fig-wait]')].map((f) => f.dataset.figWait);
  });
}

/** The theory's state: the view, the analyser under it, the topics, the citations against the list, the focus. */
const state = () => {
  const view = document.querySelector('[data-testid=inl-theory-view]');
  const th = document.getElementById('inl-theory');
  const an = document.querySelector('[data-testid=inl-analyser]');
  const stage = document.querySelector('[data-testid=inl-stage]')?.getBoundingClientRect();
  const base = {
    view: !!view,
    content: !!th,
    hash: window.location.hash,
    selected: document.querySelector('[data-testid=inl-ws-theory]')?.getAttribute('aria-selected'),
    analyser: an ? { inert: an.inert === true, hidden: getComputedStyle(an).visibility === 'hidden', stageW: Math.round(stage?.width ?? 0), stageH: Math.round(stage?.height ?? 0) } : null,
    focus: document.activeElement?.dataset?.testid ?? document.activeElement?.tagName ?? '',
    focusTopic: document.activeElement?.tagName === 'SUMMARY' ? document.activeElement.parentElement?.dataset.topic ?? '' : '',
    focusTitle: document.activeElement?.id === 'inl-theory-title',
    // K20 (BL421): a Results figure's own paragraph's title focused: "<topic>-<part>".
    focusPart: document.activeElement?.tagName === 'H5' && document.activeElement.parentElement?.dataset.part ? `${document.activeElement.closest('details')?.dataset.topic}-${document.activeElement.parentElement.dataset.part}` : '',
    pushed: !!window.history.state?.inlTheory,
    pageY: window.scrollY,
  };
  if (!view || !th) return base;
  const items = [...th.querySelectorAll('[data-testid=inl-theory-refs] li')];
  const cites = [...th.querySelectorAll('a[href^="#ref-"]')].map((a) => {
    const id = a.getAttribute('href').slice(1);
    const li = document.getElementById(id);
    const n = Number(/\[(\d+)\]/.exec(a.textContent)?.[1] ?? NaN);
    return { id, n, inList: !!li && th.contains(li), at: items.indexOf(li) + 1 };
  });
  const eqs = [...th.querySelectorAll('[data-testid=inl-theory-eq]')];
  const col = document.querySelector('[data-testid=inl-theory-column]');
  const toc = document.querySelector('[data-testid=inl-theory-toc]');
  const vr = view.getBoundingClientRect();
  return {
    ...base,
    topic: view.dataset.topic,
    viewBox: { x: Math.round(vr.left), w: Math.round(vr.width), vw: window.innerWidth },
    topics: Object.fromEntries([...th.querySelectorAll('details[data-topic]')].map((d) => [d.dataset.topic, d.open])),
    refs: items.length,
    refsLast: col?.lastElementChild?.dataset.testid === 'inl-theory-refs',
    cites,
    cited: [...new Set(cites.map((c) => c.id))].length,
    eqs: eqs.length,
    math: eqs.filter((e) => e.querySelector('math')).length,
    errors: th.querySelectorAll('.katex-error, merror').length,
    colW: Math.round(col?.getBoundingClientRect().width ?? 0),
    toc: toc ? { sticky: getComputedStyle(toc).position === 'sticky', links: toc.querySelectorAll('a').length, current: toc.querySelector('a[aria-current]')?.getAttribute('href') ?? '' } : null,
    back: !!document.querySelector('[data-testid=inl-theory-back]'),
  };
};

/** Whether the element's top is in the upper half of the view (after a scroll that may take a frame or two). */
async function inView(page, id) {
  for (let i = 0; i < 40; i++) {
    const r = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const body = document.querySelector('[data-testid=inl-theory-view]');
      if (!el || !body) return null;
      const b = el.getBoundingClientRect();
      const p = body.getBoundingClientRect();
      return { top: Math.round(b.top - p.top), h: Math.round(p.height), open: el.open };
    }, id);
    if (r && r.top >= -2 && r.top < r.h * 0.5 && r.open !== false) return { ok: true, ...r };
    await page.waitForTimeout(50);
  }
  return { ok: false };
}

const WAYS = ['escape', 'browser', 'tab', 'link'];
/** Returns from the tab one way: Escape, the browser's Back, the Analyser tab or "← Back to the analyser". */
async function goBack(page, way) {
  if (way === 'escape') await page.keyboard.press('Escape');
  else if (way === 'browser') await page.evaluate(() => window.history.back());
  else if (way === 'tab') await page.click(TAB_A);
  else await page.click('[data-testid=inl-theory-back]');
  await page.waitForFunction(() => !document.querySelector('[data-testid=inl-theory-view]'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(80);
}

/** Clicks each link (by its index among `sel`): the tab opens at its topic with its heading focused and one history
 *  entry pushed; then a way back in turn (`ways`) returns with the focus on the link and no topic in the URL. */
async function eachLink(page, sel, ways = WAYS) {
  const n = await page.locator(sel).count();
  const bad = [];
  const seen = new Set();
  const used = {};
  const parts = new Set();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const link = page.locator(sel).nth(i);
    if (!(await link.isVisible())) continue;
    const topic = await link.getAttribute('data-topic');
    // K20 (BL421): an "i" with `data-part` opens the figure's own paragraph, its title focused.
    const part = await link.getAttribute('data-part');
    const where = part ? `${topic}-${part}` : topic;
    await link.click();
    const opened = await page.waitForFunction((tp) => document.querySelector('[data-testid=inl-theory-view]')?.dataset.topic === tp.topic && document.getElementById(`inl-theory-${tp.where}`), { topic, where }, { timeout: 15000 }).then(() => true, () => false);
    const v = opened ? await inView(page, `inl-theory-${where}`) : { ok: false };
    await page.waitForFunction((tp) => (tp.part ? document.activeElement?.parentElement?.dataset?.part === tp.part : document.activeElement?.parentElement?.dataset?.topic === tp.topic), { topic, part }, { timeout: 2000 }).catch(() => {});
    const s = await page.evaluate(state);
    const way = ways[k++ % ways.length];
    used[way] = (used[way] ?? 0) + 1;
    await goBack(page, way);
    const back = await page.evaluate((i) => {
      const links = document.querySelectorAll(i.sel);
      return { closed: !document.querySelector('[data-testid=inl-theory-view]'), focus: document.activeElement === links[i.i], hash: window.location.hash, pushed: !!window.history.state?.inlTheory };
    }, { sel, i });
    seen.add(topic);
    if (part) parts.add(where);
    const good = opened && v.ok && (part ? s.focusPart === where : s.focusTopic === topic) && s.hash === `#inl-theory-${where}` && s.pushed && back.closed && back.focus && back.hash === '' && !back.pushed;
    if (!good) bad.push(`${i}:${where}:${way} ${JSON.stringify({ opened, view: v.ok, focusTopic: s.focusTopic, focusPart: s.focusPart, hash: s.hash, pushed: s.pushed, ...back })}`);
  }
  return { n, bad, topics: [...seen], parts: [...parts], used };
}

/** Counts the messages the page posts to its worker (patched on the prototype, so the worker already made counts). */
const countPosts = (page) =>
  page.evaluate(() => {
    if (window.__inlPosts !== undefined) return;
    window.__inlPosts = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...a) {
      window.__inlPosts++;
      return post.apply(this, a);
    };
  });

/** What a round trip through the tab must keep: views, chart tab, scroll, pick, undo label. */
const analyserState = () => {
  const an = document.querySelector('[data-testid=inl-analyser]');
  const scrolls = [...an.querySelectorAll('*')].filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => `${e.closest('[data-testid]')?.dataset.testid}:${e.scrollTop},${e.scrollLeft}`);
  return {
    views: [...document.querySelectorAll('[data-view-panels]')].map((e) => e.dataset.viewPanels),
    tab: document.querySelector('[data-testid^=inl-chart-tab-][aria-selected=true]')?.dataset.testid ?? '',
    sweep: !document.querySelector('[data-testid=inl-sweep]')?.hasAttribute('data-off'),
    scrolls,
    pick: document.querySelector('[data-testid=inl-pick]')?.dataset.code ?? null,
    undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '',
    canvases: [...an.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`).join(' '),
  };
};

/** The title bar at a width in a language: the tabs on one row inside the bar, apart from the title and the controls. */
export const barFit = () => {
  const bar = document.querySelector('[data-testid=inl-title-bar]').getBoundingClientRect();
  const list = document.querySelector('[data-testid=inl-ws-tabs] [role=tablist]');
  const lr = list.getBoundingClientRect();
  const tabs = [...list.querySelectorAll('[role=tab]')].map((b) => b.getBoundingClientRect());
  const left = document.querySelector('[data-testid=inl-title-bar] h1').getBoundingClientRect();
  const home = document.querySelector('[data-testid=inl-home]').getBoundingClientRect();
  const right = [...document.querySelectorAll('[data-testid=inl-title-bar] button:not([role=tab])')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect());
  const oneRow = tabs.every((t) => Math.abs(t.top - tabs[0].top) < 1) && tabs.every((t) => t.height <= 34);
  const inside = lr.left >= bar.left && lr.right <= bar.right && lr.top >= bar.top && lr.bottom <= bar.bottom;
  const scrolls = list.scrollWidth > list.clientWidth + 1;
  const apart = lr.left >= left.right + 2 && right.every((r) => r.left >= lr.right + 2);
  const h1 = document.querySelector('[data-testid=inl-title-bar] h1');
  const shown = [...h1.children].find((c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 2);
  const cut = h1.scrollWidth > h1.clientWidth + 1 || left.left < home.right;
  const labels = [...list.querySelectorAll('[role=tab]')].map((b) => b.textContent.trim());
  return { ok: oneRow && inside && !scrolls && apart && !cut, oneRow, inside, scrolls, apart, cut, centre: Math.round((lr.left + lr.right) / 2 - (bar.left + bar.right) / 2), barH: Math.round(bar.height), title: shown?.textContent ?? '', labels };
};

export async function areaTheory(browser, base, flags, h) {
  const { ok, openPage, waitSummary, noOverflow, OUT } = h;
  console.log('\n=== area theory');
  const { context, page, rec } = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const before = await page.evaluate(() => ({ content: !!document.getElementById('inl-theory'), view: !!document.querySelector('[data-testid=inl-theory-view]'), tabs: [...document.querySelectorAll('[data-testid=inl-ws-tabs] [role=tab]')].map((b) => `${b.dataset.testid}:${b.getAttribute('aria-selected')}`) }));
  ok(!before.content && !before.view && before.tabs.join() === 'inl-ws-analyser:true,inl-ws-theory:false,inl-ws-export:false', 'nothing of the theory is in the page on load; the title bar has the tabs Analyser (chosen), Theory and Export (E5a)', JSON.stringify(before));
  // The Theory tab from the keyboard: the view, the hash, the focus kept on the tab, the analyser laid out under it.
  await page.focus(TAB_A);
  await page.keyboard.press('ArrowRight');
  await openTheory(page);
  let s = await page.evaluate(state);
  ok(s.selected === 'true' && s.hash === '#theory' && s.focus === 'inl-ws-theory' && s.analyser?.inert && s.analyser.hidden && s.analyser.stageW > 400 && s.viewBox.x === 0 && s.viewBox.w === s.viewBox.vw, 'the Theory tab (by the arrow key) shows the full-width view, #theory in the URL, the focus on the tab; the analyser stays laid out under it, hidden and inert', JSON.stringify({ selected: s.selected, hash: s.hash, focus: s.focus, analyser: s.analyser, view: s.viewBox }));
  ok(TOPICS.every((t) => s.topics[t]) && s.back && s.toc?.sticky && s.toc.links === TOPICS.length + 1, 'the view holds "← Back to the analyser", the sticky contents list (seven topics and References) and the seven topics, open', JSON.stringify({ topics: s.topics, toc: s.toc }));
  ok(s.colW > 0 && s.colW <= 760, 'the text column is at most 760 px wide', `${s.colW} px`);
  ok(s.cites.length > 0 && s.cites.every((c) => c.inList && c.at === c.n), 'every citation number has its reference at that place in the list', `${s.cites.length} citations, ${s.refs} references`);
  ok(s.refs === s.cited && s.refsLast, 'every listed reference is cited, and the references end the column', `${s.cited} cited, ${s.refs} listed`);
  ok(s.eqs === EQUATIONS && s.math === EQUATIONS && s.errors === 0, 'every equation is MathML with no KaTeX error', `${s.math} of ${s.eqs} (want ${EQUATIONS}), ${s.errors} errors`);
  // Every contents entry: the view (not the page) moves to its topic, the URL names it, its heading has the focus.
  const toc = [];
  for (const t of TOPICS) {
    await page.click(`${VIEW} [data-testid=inl-theory-toc] a[href="#inl-theory-${t}"]`);
    const v = await inView(page, `inl-theory-${t}`);
    await page.waitForTimeout(60);
    const q = await page.evaluate(state);
    if (!(v.ok && q.focusTopic === t && q.pageY === 0 && q.hash === `#inl-theory-${t}` && !q.pushed)) toc.push(`${t} ${JSON.stringify({ view: v.ok, focus: q.focusTopic, pageY: q.pageY, hash: q.hash, pushed: q.pushed })}`);
  }
  await page.waitForTimeout(150);
  const cur = await page.evaluate(() => document.querySelector('[data-testid=inl-theory-toc] a[aria-current]')?.getAttribute('href'));
  ok(toc.length === 0 && cur === '#inl-theory-fullscale', 'every contents entry scrolls the view (not the page) to its topic, names it in the URL (replaced, no entry pushed) and focuses its heading; the list marks the topic in view', toc.slice(0, 3).join('; ') || `marked ${cur}`);
  await page.click(`${VIEW} [data-testid=inl-theory-toc] a[href="#inl-theory-refs"]`);
  await page.waitForTimeout(300);
  // The list is at the end, so the view may not scroll it to the top: its heading on screen is enough.
  const refsTop = await page.evaluate(() => {
    const r = document.getElementById('inl-theory-refs').getBoundingClientRect();
    const v = document.querySelector('[data-testid=inl-theory-view]').getBoundingClientRect();
    return { ok: r.top >= v.top - 2 && r.top + 24 <= v.bottom, top: Math.round(r.top - v.top) };
  });
  // A citation moves the view to its reference, not the page.
  await page.evaluate(() => (document.querySelector('[data-testid=inl-theory-view]').scrollTop = 0));
  await page.locator(`${VIEW} a[href^="#ref-"]`).first().click();
  await page.waitForTimeout(150);
  const ref = await page.evaluate(() => {
    const a = document.activeElement;
    const body = document.querySelector('[data-testid=inl-theory-view]').getBoundingClientRect();
    const r = a?.getBoundingClientRect();
    return { li: a?.tagName === 'LI', inBody: !!r && r.top >= body.top - 2 && r.bottom <= body.bottom + 2, pageY: window.scrollY };
  });
  ok(refsTop.ok && ref.li && ref.inBody && ref.pageY === 0, 'the contents\' References and a citation move the view to the list (the citation focuses its entry), the page stays', JSON.stringify({ refs: refsTop.ok, ...ref }));
  // "← Back to the analyser" when the tab was opened by the tabs: the focus on the Analyser tab, no hash.
  await page.click('[data-testid=inl-theory-back]');
  await page.waitForTimeout(150);
  s = await page.evaluate(state);
  ok(!s.view && s.hash === '' && s.focus === 'inl-ws-analyser' && s.analyser && !s.analyser.inert && !s.analyser.hidden, '"← Back to the analyser" returns: the analyser shown and not inert, the URL without a hash, the focus on the Analyser tab', JSON.stringify({ view: s.view, hash: s.hash, focus: s.focus, analyser: s.analyser }));
  // The tabs by click: the focus stays on the clicked tab, both ways.
  await page.click(TAB_T);
  await openTheory(page);
  const onT = await page.evaluate(state);
  await page.click(TAB_A);
  await page.waitForTimeout(150);
  const onA = await page.evaluate(state);
  await page.click(TAB_T);
  await openTheory(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const esc = await page.evaluate(state);
  ok(onT.focus === 'inl-ws-theory' && onA.focus === 'inl-ws-analyser' && !onA.view && onA.hash === '' && !esc.view && esc.focus === 'inl-ws-analyser', 'the tabs by click switch with the focus on the clicked tab; Escape returns from the tab with the focus on the Analyser tab', JSON.stringify({ onT: onT.focus, onA: [onA.focus, onA.hash], esc: [esc.view, esc.focus] }));

  // The example: every "i" and TermLink of the shown group and its hints opens the tab at its topic.
  await page.evaluate(() => (window.__inlT0 = performance.now()));
  await page.click('[data-testid=inl-start-example]');
  const ms = await waitSummary(page, { logs: 2 });
  ok(ms !== null, 'example opens to the summary', ms !== null ? `${Math.round(ms)} ms` : 'timed out');
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=inl-summary] [data-testid=inl-theory-link]')].map((a) => ({ k: a.closest('[data-k]')?.dataset.k, topic: a.dataset.topic, assumed: a.closest('[data-k]')?.dataset.assumed === 'true', href: a.getAttribute('href') })),
  );
  ok(links.length > 0 && links.every((l) => TOPICS.includes(l.topic) && l.href === `#inl-theory-${l.topic}`), 'the rail’s terms link to topics that exist', `${links.length} links`);
  ok(links.some((l) => l.k === 'dnl' && l.topic === 'lines') && links.some((l) => l.k === 'runs' && l.topic === 'runs'), 'Max |DNL| links to INL and DNL, Runs to runs and drift');
  const off = links.find((l) => l.k === 'offset');
  ok(!off || off.topic === (off.assumed ? 'fullscale' : 'lines'), 'the offset row links to the full scale when its line is assumed', JSON.stringify(off ?? 'no offset row'));
  const infos = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]')].map((a) => ({ topic: a.dataset.topic, part: a.dataset.part, href: a.getAttribute('href'), name: a.getAttribute('aria-label') ?? '', label: a.closest('[data-k]')?.querySelector('[data-testid=inl-theory-link]')?.dataset.topic })));
  // K20 (BL421): the "i" goes to the figure's own paragraph in its label's topic (the picked code and the common mode have
  // no term link, only the "i"), and says which figure.
  ok(infos.length >= 5 && infos.every((l) => TOPICS.includes(l.topic) && (!l.label || l.topic === l.label) && l.part && l.href === `#inl-theory-${l.topic}-${l.part}` && l.name.includes('“')), 'each rail row’s "i" goes to its figure’s own paragraph in its label’s theory topic, named in its label', `${infos.length} rows: ${[...new Set(infos.map((l) => `${l.topic}-${l.part}`))].join(', ')}`);
  // The hints in the shown group, all unfolded, so their "More on …" links are on screen too.
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-hints] li').length > 0, null, { timeout: 15000 }).catch(() => {});
  const allBtn = page.locator('[data-testid=inl-results] [data-shown] [data-testid=inl-hints-all][aria-expanded=false]');
  if (await allBtn.count()) await allBtn.click();
  await page.click('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-more] > summary').catch(() => {});
  const iRes = await eachLink(page, '[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]');
  ok(iRes.n >= 5 && iRes.bad.length === 0 && Object.keys(iRes.used).length === 4, 'every "i" opens the tab at its figure’s own paragraph, in view, its title focused, one history entry pushed; Escape, Back, the Analyser tab and "← Back" each return with the focus on the "i"', iRes.bad.slice(0, 3).join('; ') || `${iRes.n} "i"s: ${iRes.parts.join(', ')}; ways ${JSON.stringify(iRes.used)}`);
  const tRes = await eachLink(page, '[data-testid=inl-results] [data-shown] [data-testid=inl-theory-link]');
  ok(tRes.n >= 5 && tRes.bad.length === 0 && tRes.topics.includes('bits') && Object.keys(tRes.used).length === 4, 'every TermLink (rows and hints, "More on …") opens the tab at its topic with its heading focused; each way back returns the focus to the link', tRes.bad.slice(0, 3).join('; ') || `${tRes.n} links: ${tRes.topics.join(', ')}; ways ${JSON.stringify(tRes.used)}`);

  // A round trip keeps the analyser as it was and asks the worker nothing.
  await page.locator('[data-testid=inl-results] [data-shown] [data-k=inl] [data-testid=inl-rail-go]').click();
  await page.waitForTimeout(300);
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click('[data-testid=inl-dock-tab-codes]');
  await page.waitForTimeout(300);
  await showSweep(page);
  await page.waitForTimeout(400);
  const ov = await page.locator('[data-testid=inl-overview-canvas]').boundingBox();
  if (ov) {
    await page.mouse.click(ov.x + ov.width * 0.4, ov.y + ov.height * 0.5);
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await page.waitForTimeout(600);
  }
  await page.evaluate(() => {
    for (const q of ['[data-testid=inl-results]', '[data-testid=inl-dock]']) {
      for (const e of document.querySelectorAll(`${q}, ${q} *`)) if (e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible') e.scrollTop = 37;
    }
  });
  await page.waitForTimeout(400);
  await countPosts(page);
  const a0 = await page.evaluate(analyserState);
  const p0 = await page.evaluate(() => window.__inlPosts);
  await page.locator('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]').first().click();
  await page.waitForSelector(`${VIEW} #inl-theory`, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.click(TAB_T);
  await page.waitForTimeout(300);
  await page.click(TAB_A);
  await page.waitForTimeout(800);
  const a1 = await page.evaluate(analyserState);
  const p1 = await page.evaluate(() => window.__inlPosts);
  const same = JSON.stringify(a0) === JSON.stringify(a1);
  ok(same && a0.sweep && a0.views.length > 0 && a0.scrolls.length >= 2 && a0.pick !== null && a0.undo !== '' && p1 === p0, 'two round trips (an "i" and Escape, the tabs) keep the Sweep\'s view, the chart tab, the rail\'s and the dock\'s scroll, the pick and the undo label, and the worker gets no message', same ? `${a0.views.length} views, scroll ${a0.scrolls.join(' ')}, pick ${a0.pick}, ${p1 - p0} messages` : JSON.stringify({ before: a0, after: a1, messages: p1 - p0 }).slice(0, 900));

  // The session file: saved on the analyser it has no workspace and, opened, keeps the analyser; saved again it is the
  // same but its time. A file with `workspace` opens the tab at its topic with the heading focused.
  const s1 = await grab(page, '[data-testid=inl-menu-session-save]');
  await page.setInputFiles('[data-testid=inl-session-input]', { name: s1.name, mimeType: 'application/json', buffer: s1.bytes });
  await page.waitForTimeout(800);
  const s1ws = await page.evaluate(state);
  const s2 = await grab(page, '[data-testid=inl-menu-session-save]');
  const noTime = (d) => text(d).replace(/"saved": "[^"]*"/, '');
  ok(!text(s1).includes('"workspace"') && !s1ws.view && noTime(s1) === noTime(s2), 'a session saved on the analyser has no workspace, opens on the analyser and is saved again byte for byte (but its time)', `${s1.bytes.length} B and ${s2.bytes.length} B`);
  const withWs = { ...JSON.parse(text(s1)), workspace: 'theory', theoryTopic: 'allan' };
  await page.setInputFiles('[data-testid=inl-session-input]', { name: 'on-theory.inl.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(withWs)) });
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-theory-view]')?.dataset.topic === 'allan', null, { timeout: 15000 }).catch(() => {});
  const vAllan = await inView(page, 'inl-theory-allan');
  await page.waitForTimeout(100);
  const sws = await page.evaluate(state);
  ok(sws.view && sws.topic === 'allan' && vAllan.ok && sws.focusTopic === 'allan' && sws.hash === '#inl-theory-allan', 'a session file saved on the tab (workspace "theory", topic "allan") opens the tab at that topic with its heading focused', JSON.stringify({ view: sws.view, topic: sws.topic, inView: vAllan.ok, focus: sws.focusTopic, hash: sws.hash }));
  await closeTheory(page);
  ok(rec.outside.length === 0 && rec.errors.length === 0, 'no request outside the site, no page error', JSON.stringify({ outside: rec.outside.slice(0, 3), errors: rec.errors.slice(0, 3) }));
  await context.close();

  // The recent logs' session, kept while the tab shows, continues on it (the owner's A0/B0: the example's generated
  // files are not kept as files, so Continue cannot open them again).
  const { dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (existsSync(a0p) && existsSync(b0p)) {
    const m = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
    await dropFiles(m.page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64'), lastModified: 1_765_000_000_000 }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64'), lastModified: 1_765_000_000_000 }]);
    await waitSummary(m.page, { logs: 2 });
    await m.page.waitForTimeout(1500);
    await m.page.click(TAB_T);
    await openTheory(m.page);
    await m.page.click(`${VIEW} [data-testid=inl-theory-toc] a[href="#inl-theory-runs"]`);
    await m.page.waitForTimeout(2000);
    await m.page.goto(`${base}/inl-dnl/main`, { waitUntil: 'load' });
    // W5d (D60): Continue is in the Data tab while it is on screen, else in the start area (one copy).
    const contBtn = m.page.locator('[data-testid=inl-mem-continue], [data-testid=inl-data-mem-continue]').first();
    const cont = await contBtn.waitFor({ timeout: 15000 }).then(() => true, () => false);
    if (cont) await contBtn.click();
    const contTab = await m.page.waitForFunction(() => document.querySelector('[data-testid=inl-theory-view]')?.dataset.topic === 'runs', null, { timeout: 60000 }).then(() => true, () => false);
    const q = await m.page.evaluate(state);
    ok(cont && contTab && q.hash === '#inl-theory-runs', 'the recent logs\' session kept while the tab shows (at Runs): Continue opens the tab there again', JSON.stringify({ cont, contTab, hash: q.hash }));
    await m.context.close();
  } else console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the Continue check on the Theory tab is skipped`);

  // The ADC fixture: an ADC log's "i"s go to the ADC topic.
  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  const v0 = await ad.page.waitForFunction(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  if (v0) await pickChoice(ad.page, 'inl-chart-source', v0);
  await ad.page.waitForSelector('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-info]', { timeout: 30000 }).catch(() => {});
  const aRes = await eachLink(ad.page, '[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-info]', ['escape']);
  ok(aRes.n > 0 && aRes.bad.length === 0 && aRes.topics.every((x) => x === 'adc') && aRes.parts.length >= 5, 'an ADC log’s "i"s open the tab at their own paragraphs in the ADC topic', aRes.bad.slice(0, 3).join('; ') || `${aRes.n} "i"s: ${aRes.parts.join(', ')}`);
  await ad.context.close();

  // A reload on the hash.
  for (const [hash, topic] of [['#inl-theory-bits', 'bits'], ['#theory', '']]) {
    const hs = await openPage(browser, base, { viewport: { width: 1280, height: 800 } }, hash);
    await openTheory(hs.page).catch(() => {});
    await hs.page.reload({ waitUntil: 'load' });
    await openTheory(hs.page).catch(() => {});
    const v = topic ? await inView(hs.page, `inl-theory-${topic}`) : { ok: true };
    await hs.page.waitForTimeout(150);
    const q = await hs.page.evaluate(state);
    ok(q.view && q.topic === topic && q.selected === 'true' && v.ok && (topic ? q.focusTopic === topic : q.focusTitle) && q.hash === hash, `${hash} on load and on a reload opens the tab ${topic ? 'at bit weights with its heading' : 'at its top with its title'} focused`, JSON.stringify({ view: q.view, topic: q.topic, inView: v.ok, focus: q.focusTopic || q.focusTitle, hash: q.hash }));
    await hs.context.close();
  }
  // K20 (BL421): a figure's own paragraph by its hash, on load and on a reload; then every paragraph of every topic in
  // English and Norwegian: its title and words there (no word key shown), its formula drawn without a KaTeX error.
  {
    const hash = '#inl-theory-adc-beta';
    const hs = await openPage(browser, base, { viewport: { width: 1280, height: 800 } }, hash);
    await openTheory(hs.page).catch(() => {});
    await hs.page.reload({ waitUntil: 'load' });
    await openTheory(hs.page).catch(() => {});
    const v = await inView(hs.page, 'inl-theory-adc-beta');
    await hs.page.waitForFunction(() => document.activeElement?.tagName === 'H5', null, { timeout: 3000 }).catch(() => {});
    const q = await hs.page.evaluate(state);
    ok(q.view && q.topic === 'adc' && v.ok && q.focusPart === 'adc-beta' && q.hash === hash, `${hash} on load and on a reload opens the tab at the ADC topic's "DNL known to" paragraph with its title focused`, JSON.stringify({ view: q.view, topic: q.topic, inView: v, focusPart: q.focusPart, hash: q.hash }));
    const words = {};
    for (const lang of ['en', 'nb']) {
      await setLang(hs.page, lang);
      await hs.page.waitForTimeout(300);
      words[lang] = await hs.page.evaluate(() => [...document.querySelectorAll('#inl-theory [data-testid=inl-theory-parts]')].map((sec) => ({
        topic: sec.closest('details')?.dataset.topic,
        head: sec.querySelector('h4')?.textContent ?? '',
        parts: [...sec.querySelectorAll('section[data-part]')].map((p) => ({ id: p.id, t: p.querySelector('h5')?.textContent ?? '', p: p.querySelector('p')?.textContent ?? '', eq: !!p.querySelector('[data-testid=inl-theory-part-eq] .katex'), err: p.querySelectorAll('.katex-error, merror').length })),
      })));
    }
    await setLang(hs.page, 'en');
    const flat = (l) => words[l].flatMap((g) => g.parts);
    const en = flat('en');
    const nb = flat('nb');
    const raw = [...en, ...nb].filter((p) => !p.t || p.p.length < 40 || /inl\.th\./.test(p.t + p.p) || p.err);
    const same = en.filter((p, i) => nb[i]?.p === p.p);
    ok(en.length === 33 && nb.length === 33 && raw.length === 0 && same.length === 0 && en.filter((p) => p.eq).length >= 20 && words.en.every((g) => g.head && g.head !== words.nb[0].head), 'every Results figure has its own paragraph (33, in six topics) with a title, its words in English and in Norwegian and, for most, a formula drawn without a KaTeX error', JSON.stringify({ en: en.length, nb: nb.length, raw: raw.slice(0, 2), same: same.slice(0, 2).map((p) => p.id), eqs: en.filter((p) => p.eq).length }));
    await hs.context.close();
  }

  // The title bar at 1440, 1024, 390 and 360 px in EN and NB: the tabs on one row, apart, centred from 1024 px up; the
  // text column at most 760 px; on a phone without sideways overflow.
  const fits = [];
  for (const w of [1440, 1024, 390, 360]) {
    const phone = w < 768;
    const o = await openPage(browser, base, phone ? { viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: 900 } });
    for (const lang of ['en', 'nb']) {
      if (lang === 'nb') {
        await o.page.click('[data-testid=inl-lang]');
        await o.page.waitForTimeout(400);
      }
      const bar = await o.page.evaluate(barFit);
      await openTheory(o.page);
      await o.page.waitForTimeout(150);
      const q = await o.page.evaluate(state);
      const nw = phone ? await noOverflow(o.page) : { sw: 0, bw: 0, w: 1 };
      const wide = await o.page.evaluate(() => [...document.querySelectorAll('#inl-theory p, #inl-theory li, #inl-theory h3, [data-testid=inl-theory-back]')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length);
      const good = bar.ok && (phone || Math.abs(bar.centre) <= 1) && q.colW > 0 && q.colW <= 760 && nw.sw <= nw.w && nw.bw <= nw.w && wide === 0 && (w >= 1024 ? q.toc?.sticky : !q.toc?.sticky);
      fits.push(`${w} ${lang}: ${good ? 'ok' : JSON.stringify({ ...bar, colW: q.colW, nw, wide, sticky: q.toc?.sticky })}`);
      await closeTheory(o.page);
    }
    await o.context.close();
  }
  ok(fits.every((f) => f.endsWith(': ok')), 'at 1440, 1024, 390 and 360 px in EN and NB the tabs fit the title bar on one row beside the title and the controls (centred from 1024 px up), the text column is at most 760 px (contents sticky from 1024 px, chips below) and nothing reaches past the screen', fits.filter((f) => !f.endsWith(': ok')).join('; ') || fits.join('; '));

  // --shots: the tab in Dark at 1440×900 and 390×844, downscaled to under 1000 px wide (out/theory-1440.png, -390.png).
  if (flags.shots) {
    for (const [w, hgt, dsf, phone] of [[1440, 900, 0.69, false], [390, 844, 2, true]]) {
      const o = await openPage(browser, base, { viewport: { width: w, height: hgt }, deviceScaleFactor: dsf, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await o.page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
      await o.page.goto(`${base}/inl-dnl/main#inl-theory-lines`, { waitUntil: 'load' });
      await o.page.reload({ waitUntil: 'load' });
      await openTheory(o.page);
      await o.page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'dark', null, { timeout: 10000 }).catch(() => {});
      await o.page.waitForTimeout(500);
      await o.page.screenshot({ path: `${OUT}/theory-${w}.png` }).catch(() => {});
      await o.context.close();
    }
  }
}
