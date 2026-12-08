// Area `theory` of npm run ui (step L14a of docs/inl-dnl/milestones.md; V1d of milestones-2.md, D33): the theory as a
// panel over the Results rail. Nothing of it is in the page on load (no `<details>` under the tool any more); the
// title bar's Theory button opens a non-modal dialog with the focus inside: every citation number has its reference in
// the list at that place, every reference is cited, every equation is MathML with no KaTeX error, a contents link
// scrolls the panel (not the page) to its topic; × gives the focus back. On the example at 1440×900 every "i" and
// every TermLink of the rail's shown group and its hints opens the panel at its topic, in view, with the focus inside,
// and Escape closes it and gives the focus back to the link; the chart stays in view beside the panel; Full width
// covers the row; the ADC fixture's "i"s open the ADC topic; `#inl-theory-<topic>` on load opens the panel there.
// 390×844: the phone bar's Theory sheet covers the screen and reads without sideways overflow. No request leaves the
// site. Called by ui.mjs with its helpers; `openTheory` is used by the areas a11y and inventory.

const TOPICS = ['lines', 'pooling', 'runs', 'bits', 'allan', 'adc', 'fullscale'];
const EQUATIONS = 18;
const PANEL = '[data-testid=inl-theory-panel]';

/** Opens the Theory panel from the title bar (or the phone bar) and waits for its lazily loaded content. */
export async function openTheory(page, { phone = false, ms = 15000 } = {}) {
  if (!(await page.locator(PANEL).count())) await page.click(phone ? '[data-testid=inl-sheet-theory]' : '[data-testid=inl-theory-open]');
  await page.waitForSelector(`${PANEL} #inl-theory [data-testid=inl-theory-refs] li`, { timeout: ms });
}

/** The theory's state: the panel, the topics open, the citations against the list, the equations, the focus. */
const state = () => {
  const panel = document.querySelector('[data-testid=inl-theory-panel]');
  const th = document.getElementById('inl-theory');
  if (!panel || !th) return { panel: !!panel, content: !!th };
  const items = [...th.querySelectorAll('[data-testid=inl-theory-refs] li')];
  const cites = [...th.querySelectorAll('a[href^="#ref-"]')].map((a) => {
    const id = a.getAttribute('href').slice(1);
    const li = document.getElementById(id);
    const n = Number(/\[(\d+)\]/.exec(a.textContent)?.[1] ?? NaN);
    return { id, n, inList: !!li && th.contains(li), at: items.indexOf(li) + 1 };
  });
  const eqs = [...th.querySelectorAll('[data-testid=inl-theory-eq]')];
  return {
    panel: true,
    content: true,
    role: panel.getAttribute('role'),
    modal: panel.getAttribute('aria-modal'),
    named: !!document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent,
    topic: panel.dataset.topic,
    focusIn: panel.contains(document.activeElement),
    topics: Object.fromEntries([...th.querySelectorAll('details[data-topic]')].map((d) => [d.dataset.topic, d.open])),
    refs: items.length,
    cites,
    cited: [...new Set(cites.map((c) => c.id))].length,
    eqs: eqs.length,
    math: eqs.filter((e) => e.querySelector('math')).length,
    errors: th.querySelectorAll('.katex-error, merror').length,
    pageY: window.scrollY,
  };
};

/** Whether the topic's top is in the upper half of the panel's body (after a scroll that may take a frame or two). */
async function inView(page, id) {
  for (let i = 0; i < 40; i++) {
    const r = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const body = document.querySelector('[data-testid=inl-theory-body]');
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

/** Clicks each link (by its index among `sel`) and checks the panel opens at its topic with the focus inside, then
 *  Escape closes it and the focus is back on the link. Returns the failures. */
async function eachLink(page, sel) {
  const n = await page.locator(sel).count();
  const bad = [];
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const link = page.locator(sel).nth(i);
    if (!(await link.isVisible())) continue;
    const topic = await link.getAttribute('data-topic');
    await link.click();
    const opened = await page.waitForFunction((tp) => document.querySelector('[data-testid=inl-theory-panel]')?.dataset.topic === tp && document.getElementById(`inl-theory-${tp}`), topic, { timeout: 15000 }).then(() => true, () => false);
    const v = opened ? await inView(page, `inl-theory-${topic}`) : { ok: false };
    const s = await page.evaluate(state);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    const back = await page.evaluate((i) => {
      const links = document.querySelectorAll(i.sel);
      return { closed: !document.querySelector('[data-testid=inl-theory-panel]'), focus: document.activeElement === links[i.i], hash: window.location.hash };
    }, { sel, i });
    seen.add(topic);
    if (!(opened && v.ok && s.focusIn && back.closed && back.focus && back.hash === '')) bad.push(`${i}:${topic} ${JSON.stringify({ opened, view: v.ok, focusIn: s.focusIn, ...back })}`);
  }
  return { n, bad, topics: [...seen] };
}

export async function areaTheory(browser, base, flags, h) {
  const { ok, openPage, waitSummary, noOverflow, OUT } = h;
  console.log('\n=== area theory');
  const { context, page, rec } = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const before = await page.evaluate(() => ({ content: !!document.getElementById('inl-theory'), details: document.querySelectorAll('details#inl-theory').length, panel: !!document.querySelector('[data-testid=inl-theory-panel]') }));
  ok(!before.content && !before.details && !before.panel, 'nothing of the theory is in the page on load: no section under the tool, the panel closed', JSON.stringify(before));
  await page.focus('[data-testid=inl-theory-open]');
  await page.keyboard.press('Enter');
  await openTheory(page);
  let s = await page.evaluate(state);
  ok(s.role === 'dialog' && s.modal === 'false' && s.named && s.focusIn, 'the title bar’s Theory button opens a named non-modal dialog with the focus inside', JSON.stringify({ role: s.role, modal: s.modal, named: s.named, focusIn: s.focusIn }));
  ok(TOPICS.every((t) => s.topics[t]), 'the panel holds the seven topics, open', JSON.stringify(s.topics));
  ok(s.cites.length > 0 && s.cites.every((c) => c.inList && c.at === c.n), 'every citation number has its reference at that place in the list', `${s.cites.length} citations, ${s.refs} references`);
  ok(s.refs === s.cited, 'every listed reference is cited', `${s.cited} cited, ${s.refs} listed`);
  ok(s.eqs === EQUATIONS && s.math === EQUATIONS && s.errors === 0, 'every equation is MathML with no KaTeX error', `${s.math} of ${s.eqs} (want ${EQUATIONS}), ${s.errors} errors`);
  await page.click(`${PANEL} nav a[href="#inl-theory-adc"]`);
  let v = await inView(page, 'inl-theory-adc');
  s = await page.evaluate(state);
  const hash = await page.evaluate(() => window.location.hash);
  ok(v.ok && s.focusIn && s.pageY === 0 && hash === '#inl-theory-adc', 'a contents link scrolls the panel (not the page) to its topic and names it in the URL', JSON.stringify({ ...v, focusIn: s.focusIn, pageY: s.pageY, hash }));
  // A citation moves the panel to its reference, not the page.
  await page.locator(`${PANEL} a[href^="#ref-"]`).first().click();
  await page.waitForTimeout(150);
  const ref = await page.evaluate(() => {
    const a = document.activeElement;
    const body = document.querySelector('[data-testid=inl-theory-body]').getBoundingClientRect();
    const r = a?.getBoundingClientRect();
    return { li: a?.tagName === 'LI', inBody: !!r && r.top >= body.top - 2 && r.bottom <= body.bottom + 2, pageY: window.scrollY };
  });
  ok(ref.li && ref.inBody && ref.pageY === 0, 'a citation moves the panel to its reference and focuses it, the page stays', JSON.stringify(ref));
  await page.click('[data-testid=inl-theory-close]');
  await page.waitForTimeout(150);
  const closed = await page.evaluate(() => ({ panel: !!document.querySelector('[data-testid=inl-theory-panel]'), focus: document.activeElement?.dataset.testid ?? '', hash: window.location.hash }));
  ok(!closed.panel && closed.focus === 'inl-theory-open' && closed.hash === '', '× closes the panel, gives the focus back to the Theory button and clears the URL’s topic', JSON.stringify(closed));

  // The example: every "i" and TermLink of the shown group and its hints opens the panel at its topic.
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
  const infos = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]')].map((a) => ({ topic: a.dataset.topic, label: a.closest('[data-k]')?.querySelector('[data-testid=inl-theory-link]')?.dataset.topic })));
  ok(infos.length >= 5 && infos.every((l) => TOPICS.includes(l.topic) && l.topic === l.label), 'each rail row’s "i" goes to its label’s theory topic', `${infos.length} rows`);
  // The hints in the shown group, all unfolded, so their "More on …" links are on screen too.
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-hints] li').length > 0, null, { timeout: 15000 }).catch(() => {});
  const allBtn = page.locator('[data-testid=inl-results] [data-shown] [data-testid=inl-hints-all][aria-expanded=false]');
  if (await allBtn.count()) await allBtn.click();
  await page.click('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-more] > summary').catch(() => {});
  const iRes = await eachLink(page, '[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]');
  ok(iRes.n >= 5 && iRes.bad.length === 0, 'every "i" opens the panel at its topic, in view, with the focus inside; Escape closes it and gives the focus back', iRes.bad.slice(0, 3).join('; ') || `${iRes.n} "i"s: ${iRes.topics.join(', ')}`);
  const tRes = await eachLink(page, '[data-testid=inl-results] [data-shown] [data-testid=inl-theory-link]');
  ok(tRes.n >= 5 && tRes.bad.length === 0 && tRes.topics.includes('bits'), 'every TermLink (rows and hints) opens the panel at its topic, in view, with the focus inside; Escape gives the focus back', tRes.bad.slice(0, 3).join('; ') || `${tRes.n} links: ${tRes.topics.join(', ')}`);

  // The chart beside the panel at 1440×900; Full width; another topic while open.
  await page.locator('[data-testid=inl-results] [data-shown] [data-k=dnl] [data-testid=inl-rail-info]').click();
  await openTheory(page);
  const side = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-chart]')?.getBoundingClientRect();
    const p = document.querySelector('[data-testid=inl-theory-panel]').getBoundingClientRect();
    const rail = document.querySelector('[data-testid=inl-results]').getBoundingClientRect();
    return { chartL: Math.round(c?.left ?? -1), chartW: Math.round(c?.width ?? 0), chartTop: Math.round(c?.top ?? -1), chartBottom: Math.round(c?.bottom ?? 0), panelL: Math.round(p.left), panelW: Math.round(p.width), overRail: p.left <= rail.left + 1 && p.right >= rail.right - 1, vh: window.innerHeight };
  });
  const seen = side.panelL - side.chartL;
  ok(side.chartW > 0 && side.panelW >= 480 && side.overRail && seen >= side.chartW * 0.6 && side.chartTop >= 0 && side.chartBottom <= side.vh, '1440×900: the panel (≥ 480 px) lies over the rail and the chart stays in view beside it', JSON.stringify({ ...side, seen: `${seen} px of ${side.chartW}` }));
  if (flags.shots) await page.screenshot({ path: `${OUT}/theory.png`, scale: 'css', clip: { x: 0, y: 0, width: 1440, height: 900 } }).catch(() => {});
  await page.click('[data-testid=inl-theory-full]');
  const full = await page.evaluate(() => {
    const p = document.querySelector('[data-testid=inl-theory-panel]').getBoundingClientRect();
    return { left: Math.round(p.left), width: Math.round(p.width), pressed: document.querySelector('[data-testid=inl-theory-full]').getAttribute('aria-pressed') };
  });
  await page.click('[data-testid=inl-theory-full]');
  const narrowed = await page.evaluate(() => Math.round(document.querySelector('[data-testid=inl-theory-panel]').getBoundingClientRect().width));
  ok(full.left <= 1 && full.width >= 1430 && full.pressed === 'true' && narrowed < 800, 'Full width covers the row and turns back', JSON.stringify({ ...full, narrowed }));
  await page.keyboard.press('Escape');
  ok(rec.outside.length === 0 && rec.errors.length === 0, 'no request outside the site, no page error', JSON.stringify({ outside: rec.outside.slice(0, 3), errors: rec.errors.slice(0, 3) }));
  await context.close();

  // The ADC fixture: an ADC log's "i"s go to the ADC topic.
  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  const v0 = await ad.page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]')?.value ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  if (v0) await ad.page.selectOption('[data-testid=inl-chart-source]', v0);
  await ad.page.waitForSelector('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-info]', { timeout: 30000 }).catch(() => {});
  const aRes = await eachLink(ad.page, '[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-info]');
  ok(aRes.n > 0 && aRes.bad.length === 0 && aRes.topics.every((x) => x === 'adc'), 'an ADC log’s "i"s open the panel at the ADC topic', aRes.bad.slice(0, 3).join('; ') || `${aRes.n} "i"s`);
  await ad.context.close();

  // The hash on load.
  const hs = await openPage(browser, base, { viewport: { width: 1280, height: 800 } }, '#inl-theory-bits');
  await openTheory(hs.page).catch(() => {});
  v = await inView(hs.page, 'inl-theory-bits');
  s = await hs.page.evaluate(state);
  ok(s.panel && s.topic === 'bits' && v.ok && s.focusIn, '#inl-theory-bits on load opens the panel at bit weights with the focus inside', JSON.stringify({ panel: s.panel, topic: s.topic, view: v, focusIn: s.focusIn }));
  await hs.context.close();

  // Phone width: the Theory sheet covers the screen and reads without sideways overflow.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await openTheory(ph.page, { phone: true });
  const cover = await ph.page.evaluate(() => {
    const r = document.querySelector('[data-testid=inl-theory-panel]').getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight };
  });
  await ph.page.click(`${PANEL} nav a[href="#inl-theory-pooling"]`);
  v = await inView(ph.page, 'inl-theory-pooling');
  const w = await noOverflow(ph.page);
  const wide = await ph.page.evaluate(() => [...document.querySelectorAll('#inl-theory p, #inl-theory li, #inl-theory h3')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length);
  ok(cover.x === 0 && cover.y === 0 && cover.w === cover.vw && cover.h >= cover.vh - 1 && v.ok && w.sw <= w.w && w.bw <= w.w && wide === 0, 'phone 390×844: the Theory sheet covers the screen and opens a topic without sideways overflow', JSON.stringify({ cover, ...w, wide, top: v.top }));
  if (flags.shots) await ph.page.screenshot({ path: `${OUT}/theory-phone.png` });
  await ph.page.click('[data-testid=inl-theory-close]');
  const gone = await ph.page.evaluate(() => !document.querySelector('[data-testid=inl-theory-panel]'));
  ok(gone, 'phone: × closes the Theory sheet');
  await ph.context.close();
}
