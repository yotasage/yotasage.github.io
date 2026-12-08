// Area `theory` of npm run ui (step L14a of docs/inl-dnl/milestones.md): the theory below the shell. Folded on load;
// opened, every citation number has its reference in the list at that place, every reference is cited, every equation
// is MathML with no KaTeX error; a contents link scrolls to its topic; on the example, the summary tiles' terms link to
// their topics (the DNL tile to "lines", an assumed offset tile to "fullscale"), a followed link opens the section and
// the topic even when both were folded again, and the hints' links name topics that exist; 390×844 opens the theory
// and a topic without sideways overflow. No request leaves the site. Called by ui.mjs with its helpers.

const TOPICS = ['lines', 'pooling', 'runs', 'bits', 'allan', 'adc', 'fullscale'];
const EQUATIONS = 18;

/** The theory's state: open, the topics open, the citations against the list, the equations. */
const state = () => {
  const th = document.getElementById('inl-theory');
  if (!th) return null;
  const items = [...th.querySelectorAll('[data-testid=inl-theory-refs] li')];
  const cites = [...th.querySelectorAll('a[href^="#ref-"]')].map((a) => {
    const id = a.getAttribute('href').slice(1);
    const li = document.getElementById(id);
    const n = Number(/\[(\d+)\]/.exec(a.textContent)?.[1] ?? NaN);
    return { id, n, inList: !!li && th.contains(li), at: items.indexOf(li) + 1 };
  });
  const eqs = [...th.querySelectorAll('[data-testid=inl-theory-eq]')];
  return {
    open: th.open,
    topics: Object.fromEntries([...th.querySelectorAll('[data-topic]')].filter((d) => d.tagName === 'DETAILS').map((d) => [d.dataset.topic, d.open])),
    refs: items.length,
    cites,
    cited: [...new Set(cites.map((c) => c.id))].length,
    eqs: eqs.length,
    math: eqs.filter((e) => e.querySelector('math')).length,
    errors: th.querySelectorAll('.katex-error, merror').length,
    paragraphs: th.querySelectorAll('[data-key]').length,
  };
};

/** Whether the element's top is in the viewport (after a scroll that may take a frame or two). */
async function inView(page, id) {
  for (let i = 0; i < 30; i++) {
    const r = await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, h: window.innerHeight };
    }, id);
    if (r && r.top >= -2 && r.top < r.h * 0.5) return { ok: true, ...r };
    await page.waitForTimeout(50);
  }
  return { ok: false };
}

export async function areaTheory(browser, base, flags, h) {
  const { ok, openPage, waitSummary, noOverflow, OUT } = h;
  console.log('\n=== area theory');
  const { context, page, rec } = await openPage(browser, base, { viewport: { width: 1000, height: 900 } });
  let s = await page.evaluate(state);
  ok(s && !s.open, 'theory is below the shell and folded on load', JSON.stringify(s && { open: s.open }));
  await page.click('[data-testid=inl-theory] > summary');
  s = await page.evaluate(state);
  ok(s.open && TOPICS.every((t) => s.topics[t]), 'the summary opens the section with its seven topics', JSON.stringify(s.topics));
  ok(s.cites.length > 0 && s.cites.every((c) => c.inList && c.at === c.n), 'every citation number has its reference at that place in the list', `${s.cites.length} citations, ${s.refs} references`);
  ok(s.refs === s.cited, 'every listed reference is cited', `${s.cited} cited, ${s.refs} listed`);
  ok(s.eqs === EQUATIONS && s.math === EQUATIONS && s.errors === 0, 'every equation is MathML with no KaTeX error', `${s.math} of ${s.eqs} (want ${EQUATIONS}), ${s.errors} errors`);
  await page.click('[data-testid=inl-theory] nav a[href="#inl-theory-adc"]');
  let v = await inView(page, 'inl-theory-adc');
  ok(v.ok, 'a contents link scrolls to its topic', JSON.stringify(v));
  if (flags.shots) {
    await page.evaluate(() => document.getElementById('inl-theory-lines')?.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/theory.png` });
  }

  // The example: the tiles' terms link to their topics; a followed link opens what was folded.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => (window.__inlT0 = performance.now()));
  await page.click('[data-testid=inl-start-example]');
  const ms = await waitSummary(page, { logs: 2 });
  ok(ms !== null, 'example opens to the summary', ms !== null ? `${Math.round(ms)} ms` : 'timed out');
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=inl-summary] [data-testid=inl-theory-link]')].map((a) => ({ k: a.closest('[data-k]')?.dataset.k, topic: a.dataset.topic, assumed: a.closest('[data-k]')?.dataset.assumed === 'true', href: a.getAttribute('href') })),
  );
  ok(links.length > 0 && links.every((l) => TOPICS.includes(l.topic) && l.href === `#inl-theory-${l.topic}`), 'the summary tiles link their terms to topics that exist', `${links.length} links`);
  ok(links.some((l) => l.k === 'dnl' && l.topic === 'lines') && links.some((l) => l.k === 'runs' && l.topic === 'runs'), 'Max |DNL| links to INL and DNL, Runs to runs and drift');
  const off = links.find((l) => l.k === 'offset');
  ok(!off || off.topic === (off.assumed ? 'fullscale' : 'lines'), 'the offset tile links to the full scale when its line is assumed', JSON.stringify(off ?? 'no offset tile'));
  // Fold the section and the topic, then follow the DNL tile's link.
  await page.evaluate(() => {
    document.getElementById('inl-theory-lines').open = false;
    document.getElementById('inl-theory').open = false;
  });
  await page.waitForTimeout(100);
  // V1a (D28): below 1024 px the Results rail lies over the stage and starts closed; its toolbar button opens it.
  if (!(await page.locator('[data-testid=inl-results]').isVisible())) await page.click('[data-testid=inl-toggle-right]');
  await page.click('[data-testid=inl-results] [data-shown] [data-k=dnl] [data-testid=inl-theory-link]');
  v = await inView(page, 'inl-theory-lines');
  s = await page.evaluate(state);
  const hash = await page.evaluate(() => window.location.hash);
  ok(s.open && s.topics.lines && v.ok && hash === '#inl-theory-lines', 'a tile’s link opens the folded section and topic and jumps to it', JSON.stringify({ open: s.open, lines: s.topics.lines, top: v.top, hash }));
  // V1c: the rail's "i" links go to the same topics as the labels.
  const infos = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-info]')].map((a) => ({ k: a.closest('[data-k]')?.dataset.k, topic: a.dataset.topic, label: a.closest('[data-k]')?.querySelector('[data-testid=inl-theory-link]')?.dataset.topic, href: a.getAttribute('href') })));
  ok(infos.length >= 5 && infos.every((l) => TOPICS.includes(l.topic) && l.topic === l.label && l.href === `#inl-theory-${l.topic}`), 'each rail row’s "i" links to its label’s theory topic', `${infos.length} rows`);
  // The hints are in the Results rail under the shown source (V1c; the dock's Notes before), "All (n)" unfolds them.
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-hints] li').length > 0, null, { timeout: 15000 }).catch(() => {});
  const allBtn = page.locator('[data-testid=inl-results] [data-shown] [data-testid=inl-hints-all][aria-expanded=false]');
  if (await allBtn.count()) await allBtn.click();
  const hints = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-hints] [data-testid=inl-theory-link]')].map((a) => ({ key: a.closest('[data-key]')?.dataset.key, topic: a.dataset.topic })));
  ok(hints.length > 0 && hints.every((x) => TOPICS.includes(x.topic)), 'the hints link to topics that exist', `${hints.length} hints: ${[...new Set(hints.map((x) => x.topic))].join(', ')}`);
  const bits = hints.find((x) => x.topic === 'bits');
  if (bits) {
    await page.evaluate(() => (document.getElementById('inl-theory-bits').open = false));
    await page.locator(`[data-testid=inl-results] [data-shown] [data-testid=inl-hints] li[data-key=${bits.key}] [data-testid=inl-theory-link]`).first().click();
    v = await inView(page, 'inl-theory-bits');
    s = await page.evaluate(state);
    ok(v.ok && s.topics.bits, 'a hint’s link opens its topic (bit weights) and jumps to it', JSON.stringify({ key: bits.key, top: v.top }));
  }
  ok(rec.outside.length === 0 && rec.errors.length === 0, 'no request outside the site, no page error', JSON.stringify({ outside: rec.outside.slice(0, 3), errors: rec.errors.slice(0, 3) }));
  await context.close();

  // Phone width: the theory opens and reads without sideways overflow.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-theory] > summary');
  await ph.page.click('[data-testid=inl-theory] nav a[href="#inl-theory-pooling"]');
  v = await inView(ph.page, 'inl-theory-pooling');
  const w = await noOverflow(ph.page);
  const wide = await ph.page.evaluate(() => [...document.querySelectorAll('#inl-theory p, #inl-theory li, #inl-theory h3')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length);
  ok(v.ok && w.sw <= w.w && w.bw <= w.w && wide === 0, 'phone 390×844: the theory opens to a topic without sideways overflow', JSON.stringify({ ...w, wide, top: v.top }));
  if (flags.shots) await ph.page.screenshot({ path: `${OUT}/theory-phone.png` });
  await ph.context.close();
}
