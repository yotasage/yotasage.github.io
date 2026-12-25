// Whether a page fits its screen's width (BL723). The old form, `document.documentElement.scrollWidth > innerWidth`,
// cannot fail in two cases: on a phone, which shows a page that is wider than its screen zoomed out, so innerWidth
// grows with the page; and on a page whose root or a box hides its overflow, where what sticks out is cut off and
// the document never gets wider. The measure here is the screen's own width against the right edge of what is on
// the page. `sideways` runs in the page; `screenFit` is what a harness asks.

/**
 * Runs in the page (`page.evaluate(sideways, { screen })`). Whether the page fits the screen's width: whether it can
 * be moved sideways (and what sticks out then), and the controls and texts that are cut off at the right edge with no
 * way to bring the rest into view (the page or a box around them clips, and nothing around them scrolls sideways;
 * text that the page shortens with an ellipsis is not counted). `reach` is the right edge of the widest of them, 0 when nothing sticks out.
 */
export function sideways({ screen } = {}) {
  // A phone shows a page that is wider than its screen zoomed out, and innerWidth grows with it: the screen's own
  // width is the measure.
  const doc = document.documentElement;
  const width = screen ?? innerWidth;
  scrollTo(600, scrollY);
  const moved = scrollX;
  scrollTo(0, scrollY);
  const name = (e) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/)[0]}` : ''}${(e.innerText ?? '').trim() ? ` "${e.innerText.trim().replace(/\s+/g, ' ').slice(0, 24)}"` : ''}`;
  // An ancestor that scrolls sideways makes the rest reachable; one that only clips does not.
  const scrolls = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true; } return false; };
  // Text that the page itself shortens with an ellipsis (a title in a narrow panel) is shown as shortened: not cut off.
  const shortened = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.textOverflow === 'ellipsis' && c.overflowX !== 'visible') return true; } return false; };
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
  const wide = [];
  const cut = [];
  let reach = 0;
  const overflows = doc.scrollWidth > width + 1 || moved > 0;
  for (const e of document.querySelectorAll('body *')) {
    const b = e.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0 || b.right <= width + 1) continue;
    if (overflows && !clipped(e)) {
      if (wide.length < 3) wide.push(`${name(e)} reaches ${Math.round(b.right)} px`);
      reach = Math.max(reach, b.right);
    }
    // Cut off: a control or a text of its own that begins on the screen and ends past it.
    if (b.left >= width - 8 || b.right <= width + 8) continue;
    const own = e.matches('button,input,select,textarea,a[href],[role=button],[role=tab]') || [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim().length > 1);
    if (!own || e.closest('[aria-hidden="true"],[inert],svg') || (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) continue;
    if (getComputedStyle(e).position === 'fixed' || scrolls(e) || shortened(e)) continue;
    const top = document.elementFromPoint(width - 2, Math.min(Math.max(b.top + b.height / 2, 0), innerHeight - 1));
    if (b.top >= 0 && b.bottom <= innerHeight && top && !(top === e || e.contains(top) || top.contains(e))) continue; // hidden behind something else there
    if (cut.length < 3) cut.push(`${name(e)} runs from ${Math.round(b.left)} to ${Math.round(b.right)} px`);
    reach = Math.max(reach, b.right);
  }
  return { width, zoomedOut: innerWidth > width + 1 ? innerWidth : 0, scrollWidth: Math.max(doc.scrollWidth, document.body.scrollWidth), moved, wide, cut, reach: Math.round(reach) };
}

/**
 * Whether the page fits its screen, asked from the harness: `{ fits, over, pageWidth, width, problems, … }`.
 * `screen` is the screen's width in CSS px (the page's own viewport unless given). `over` is how many px the page
 * reaches past the screen (0 when it fits) and `pageWidth` is `width + over`: what `scrollWidth` was asked for.
 * `problems` says in words what is wrong and names up to three elements; the measure's own fields come along.
 */
export async function screenFit(page, { screen = null } = {}) {
  const width = screen ?? page.viewportSize()?.width ?? null;
  const m = await page.evaluate(sideways, { screen: width });
  const problems = [];
  if (m.scrollWidth > m.width + 1 || m.moved > 0 || m.zoomedOut) problems.push(`the page is ${Math.max(m.scrollWidth, m.zoomedOut)} px wide on a ${m.width} px screen${m.moved > 0 ? ' and moves sideways' : ''}${m.wide.length ? `: ${m.wide.join('; ')}` : ''}`);
  if (m.cut.length) problems.push(`cut off at the right edge of a ${m.width} px screen, with no way to bring the rest into view: ${m.cut.join('; ')}`);
  const over = problems.length ? Math.max(1, m.scrollWidth - m.width, m.zoomedOut - m.width, m.moved, m.reach - m.width) : 0;
  return { ...m, fits: problems.length === 0, over, pageWidth: m.width + over, problems };
}
