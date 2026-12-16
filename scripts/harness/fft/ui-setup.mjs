// Area `setup` of `npm run ui` (U1c-2a): Data & Setup as one narrow column of collapsible sections (docs/fft/design.md
// §3). At 1440×900 on a first visit the left pane is at most 240 px wide and holds the seven sections in order; no field
// overflows its row, no word of a label is broken and no select's value is cut off, in English and Norwegian, also
// with the Welch and Kaiser fields shown; each section collapses from its header and the collapse survives a reload
// (ys.fft.setup.v1, a view setting: no undo entry), a damaged stored value opens every section; a window chosen in the
// Window section is one undo entry.
import { check, closeArea, idle, openArea, pick, shot, stored, waitFor } from './ui-lib.mjs';

const A = 'setup';
const VIEW = { width: 1440, height: 900 };
const KEY = 'ys.fft.setup.v1';
const SECTIONS = ['datasets', 'signal', 'record', 'estimator', 'window', 'band', 'conventions'];

/** The column's sections, the pane's width and every place where something does not fit. */
const layout = (page) => page.evaluate(() => {
  const pane = document.querySelector('[data-testid=fft-left-pane]');
  const body = pane?.firstElementChild;
  if (!pane || !body) return null;
  const pr = pane.getBoundingClientRect();
  const bad = [];
  const name = (e) => (e.textContent || e.getAttribute('aria-label') || e.id || e.tagName).trim().slice(0, 40);
  if (body.scrollWidth > body.clientWidth + 1) bad.push(`the pane scrolls sideways (${body.scrollWidth} > ${body.clientWidth})`);
  const rows = [...pane.querySelectorAll('[data-setup-row]')];
  for (const row of rows) {
    if (row.scrollWidth > row.clientWidth + 1) bad.push(`row "${name(row)}" overflows (${row.scrollWidth} > ${row.clientWidth})`);
    const label = row.firstElementChild;
    if (label && label.scrollWidth > label.clientWidth + 1) bad.push(`label "${name(label)}" overflows`);
    const lh = label ? parseFloat(getComputedStyle(label).lineHeight) : 0;
    if (label && lh && label.getBoundingClientRect().height > 2 * lh + 1) bad.push(`label "${name(label)}" takes more than two lines`);
  }
  for (const el of pane.querySelectorAll('[data-testid^=fft-setup-section] :is(button, input, h2, label, [role=combobox])')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > pr.right + 0.5 || r.left < pr.left - 0.5)) bad.push(`"${name(el)}" reaches past the pane (${Math.round(r.left)}–${Math.round(r.right)} of ${Math.round(pr.left)}–${Math.round(pr.right)})`);
  }
  for (const v of pane.querySelectorAll('[role=combobox] > span:first-child')) {
    if (v.scrollWidth > v.clientWidth + 1) bad.push(`select value "${v.textContent}" cut off`);
  }
  for (const i of pane.querySelectorAll('[data-setup-row] input[type=text]')) {
    if (i.getBoundingClientRect().width < 56) bad.push(`field ${i.id} only ${Math.round(i.getBoundingClientRect().width)} px wide`);
  }
  return {
    width: Math.round(pr.width),
    sections: [...pane.querySelectorAll('[data-testid^=fft-setup-section-]')].map((s) => s.dataset.testid.slice('fft-setup-section-'.length)),
    rows: rows.length,
    bad,
  };
});

const state = (page) => page.evaluate((key) => ({
  stored: localStorage.getItem(key),
  closed: [...document.querySelectorAll('[data-testid^=fft-setup-section-]')].filter((s) => s.hasAttribute('data-collapsed')).map((s) => s.dataset.testid.slice('fft-setup-section-'.length)),
  expanded: [...document.querySelectorAll('[data-testid^=fft-setup-toggle-]')].map((b) => b.getAttribute('aria-expanded')),
  bodies: [...document.querySelectorAll('[data-testid^=fft-setup-section-]')].filter((s) => s.children.length > 1).length,
  canUndo: !document.querySelector('[data-testid=fft-undo]')?.disabled,
}), KEY);

/** The layout in the first state and with Welch and Kaiser's fields shown, in one language. */
async function fits(page, lang) {
  await page.waitForSelector('[data-testid=fft-setup-section-conventions]');
  const m = await layout(page);
  check(A, `${lang}: the left pane is ≤ 240 px by default with the seven sections in order`, !!m && m.width <= 240 && m.sections.join() === SECTIONS.join(),
    m ? `${m.width} px; ${m.sections.join(', ')}; ${m.rows} rows` : 'no left pane');
  check(A, `${lang}: nothing overflows or is cut off at that width`, !!m && m.bad.length === 0, m ? (m.bad.slice(0, 4).join('; ') || `${m.rows} rows fit`) : 'no left pane');
  await pick(page, 'fft-est', 'welch');
  await idle(page, 30_000, (d) => d.estimator === 'welch');
  await pick(page, 'fft-window', 'kaiser');
  await idle(page, 30_000, (d) => d.window === 'kaiser');
  const w = await layout(page);
  check(A, `${lang}: with Welch's and Kaiser's fields shown, nothing overflows`, !!w && w.bad.length === 0 && w.rows > m.rows, w ? (w.bad.slice(0, 4).join('; ') || `${w.rows} rows fit`) : 'no left pane');
}

async function firstVisit(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    // The window in the Window section is one undo entry: Undo takes it back and leaves nothing to undo.
    const s0 = await state(page);
    const w0 = (await idle(page))?.window;
    await pick(page, 'fft-window', 'hann');
    await idle(page, 30_000, (d) => d.window === 'hann');
    const title = await page.locator('[data-testid=fft-undo]').getAttribute('title');
    await page.locator('[data-testid=fft-undo]').click();
    const back = await idle(page, 30_000, (d) => d.window === w0);
    const s1 = await state(page);
    check(A, 'a window chosen in the Window section is one undo entry', !s0.canUndo && /Window: .* → Hann$/.test(title ?? '') && !!back && !s1.canUndo,
      `before: undo ${s0.canUndo ? 'on' : 'off'}; tooltip "${title}"; after one Undo the window is ${back ? back.window : '?'} (was ${w0}), undo ${s1.canUndo ? 'still on' : 'off'}`);

    await shot(page, 'setup-1440-en.png');
    await fits(page, 'EN');

    // Collapse every section from its header; the bodies go, the state is stored, nothing to undo is added.
    const undoBefore = (await state(page)).canUndo;
    await page.locator('[data-testid=fft-undo]').click();
    await page.locator('[data-testid=fft-undo]').click();
    await idle(page);
    for (const id of SECTIONS) await page.locator(`[data-testid=fft-setup-toggle-${id}]`).click();
    const c = await state(page);
    check(A, 'each section collapses from its header (aria-expanded false), kept in ys.fft.setup.v1, no undo entry',
      undoBefore && c.closed.join() === SECTIONS.join() && c.bodies === 0 && c.expanded.every((e) => e === 'false') && c.stored === JSON.stringify({ collapsed: SECTIONS }) && !c.canUndo,
      `collapsed ${c.closed.join(', ')}; bodies shown ${c.bodies}; stored ${c.stored}; undo ${c.canUndo ? 'on' : 'off'}`);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    await page.waitForSelector('[data-testid=fft-setup-section-conventions]');
    const r = await waitFor(page, async () => { const x = await state(page); return x.closed.length === SECTIONS.length ? x : null; }, 3000) || (await state(page));
    check(A, 'the collapsed sections stay collapsed after a reload', r.closed.join() === SECTIONS.join() && r.bodies === 0, `collapsed ${r.closed.join(', ') || 'none'}`);
    for (const id of ['record', 'window']) await page.locator(`[data-testid=fft-setup-toggle-${id}]`).click();
    await page.reload({ waitUntil: 'load' });
    await idle(page, 30_000);
    const o = await waitFor(page, async () => { const x = await state(page); return x.closed.length === SECTIONS.length - 2 ? x : null; }, 3000) || (await state(page));
    const want = SECTIONS.filter((id) => id !== 'record' && id !== 'window');
    check(A, 'opening two sections again is kept across a reload too', o.closed.join() === want.join() && (await page.locator('#fft-n').count()) === 1,
      `collapsed ${o.closed.join(', ')}; stored ${o.stored}`);
  } finally {
    await closeArea(A, context, page);
  }
}

async function damaged(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-damaged`, { viewport: VIEW, init: [stored(KEY, '{"collapsed":"window"')] });
  try {
    await page.waitForSelector('[data-testid=fft-setup-section-conventions]');
    const s = await state(page);
    check(A, 'a damaged ys.fft.setup.v1 opens every section', s.closed.length === 0 && s.bodies === SECTIONS.length, `collapsed ${s.closed.join(', ') || 'none'}; bodies ${s.bodies}`);
  } finally {
    await closeArea(`${A}-damaged`, context, page);
  }
}

async function norwegian(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-nb`, { viewport: VIEW, init: [stored('site.lang', 'nb')] });
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb');
    const head = await page.locator('[data-testid=fft-setup-toggle-record]').innerText();
    check(A, 'NB: the sections are named in Norwegian', /^›?\s*Opptak$/i.test(head.trim()), head);
    await shot(page, 'setup-1440-nb.png');
    await fits(page, 'NB');
  } finally {
    await closeArea(`${A}-nb`, context, page);
  }
}

export async function runSetup(browser, base) {
  await firstVisit(browser, base);
  await damaged(browser, base);
  await norwegian(browser, base);
}
