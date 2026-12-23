// What routes.mjs measures inside a page. Each function here is handed to `page.evaluate`, so it runs in the browser
// and can use nothing from this file but its own argument.

/**
 * The page's text against its background, as WCAG 2 counts contrast: for every element of `main` (and the page's
 * heading) that holds text of its own, the colour of the text over the first solid background behind it. Returns the
 * page background's luminance, how many texts were measured, and the ones under what they need (`small` for small
 * text, `large` for WCAG's large text: from 24 px, or from 18.66 px when bold). Left out: disabled controls,
 * hidden and off-screen text, text inside pictures (svg, canvas), and text over a picture background.
 */
export function measureContrast({ limit = 700, small = 4.5, large = 3 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const seen = new Map();
  // Any CSS colour (rgb, color(srgb …), oklch, color-mix) as [r, g, b, a], by letting the browser paint it.
  const rgba = (css) => {
    let v = seen.get(css);
    if (!v) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      seen.set(css, v = [d[0], d[1], d[2], d[3] / 255]);
    }
    return v;
  };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  // A gradient counts as the mean of its colours, each weighed by how solid it is (a stop that is nearly clear
  // adds nearly nothing); a picture cannot be measured.
  const gradient = (image) => {
    if (/url\(/.test(image)) return null;
    const stops = image.match(/(?:rgba?|hsla?|color|oklch|oklab|lab|lch)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-f]{3,8}\b/gi);
    if (!stops) return null;
    const cs = stops.map(rgba);
    const solid = cs.reduce((s, c) => s + c[3], 0);
    if (solid === 0) return [0, 0, 0, 0];
    const mean = (i) => cs.reduce((s, c) => s + c[i] * c[3], 0) / solid;
    return [mean(0), mean(1), mean(2), solid / cs.length];
  };
  // The layers of one element: its picture (a gradient, as its mean) over its colour, thinned by its own opacity.
  const layersOf = (e) => {
    const s = getComputedStyle(e);
    const out = [];
    if (s.backgroundImage !== 'none') {
      const g = gradient(s.backgroundImage);
      if (!g) return null;
      out.push(g);
    }
    const c = rgba(s.backgroundColor);
    if (c[3] > 0) out.push(c);
    const o = Number(s.opacity);
    return o < 1 ? out.map((l) => [l[0], l[1], l[2], l[3] * o]) : out;
  };
  // The background behind a text: everything painted under its first line, top first, down to white. The stack is
  // asked of the browser at the text's own place, so a coloured layer beside the text in the markup counts too.
  const backgroundAt = (el, node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    let box = range.getClientRects()[0] ?? el.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth) {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      box = range.getClientRects()[0] ?? el.getBoundingClientRect();
    }
    const stack = document.elementsFromPoint(Math.min(Math.max(box.left + box.width / 2, 0), innerWidth - 1), Math.min(Math.max(box.top + box.height / 2, 0), innerHeight - 1));
    let from = stack.indexOf(el);
    if (from < 0) { stack.length = 0; for (let e = el; e; e = e.parentElement) stack.push(e); from = 0; } // out of the pointer's reach: its ancestors
    else if (stack.slice(0, from).some((e) => !el.contains(e))) return null; // something lies over the text here
    const layers = [];
    for (const e of stack.slice(from)) {
      const own = layersOf(e);
      if (!own) return null;
      layers.push(...own);
      if (own.some((l) => l[3] === 1)) break;
    }
    let bg = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return bg;
  };
  const hex = (c) => `#${c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ''}`;

  const root = document.querySelector('main') ?? document.body;
  const done = new Set();
  const rows = [];
  let unmeasured = 0;
  const take = (scope) => {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && rows.length < limit; node = walker.nextNode()) {
      const text = node.nodeValue.trim();
      const el = node.parentElement;
      if (text.length < 2 || !el || done.has(el)) continue;
      done.add(el);
      if (el.closest('svg,canvas,script,style,noscript,option,[aria-hidden="true"],[disabled],[aria-disabled="true"],[inert]')) continue;
      if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 2 || box.height <= 2) continue;
      if (box.right <= 0 || box.left >= innerWidth) continue; // parked off the screen for screen readers
      const style = getComputedStyle(el);
      if (style.webkitTextFillColor && rgba(style.webkitTextFillColor)[3] === 0) { unmeasured++; continue; } // text painted with a picture
      const bg = backgroundAt(el, node);
      if (!bg) { unmeasured++; continue; }
      let fg = rgba(style.color).slice();
      for (let e = el; e; e = e.parentElement) fg[3] *= Number(getComputedStyle(e).opacity);
      fg = over(fg, bg);
      const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      // WCAG's large text: from 24 px, or from 18.66 px when bold. It may be weaker than small text.
      const size = parseFloat(style.fontSize);
      const big = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      rows.push({ ratio: +((hi + 0.05) / (lo + 0.05)).toFixed(2), need: big ? large : small, text: text.slice(0, 40), el: name(el), fg: hex(fg), bg: hex(bg), size });
    }
  };
  // Layers the pointer passes through count as well while the stack is asked for.
  const reach = document.createElement('style');
  reach.textContent = '*{pointer-events:auto!important}';
  document.head.append(reach);
  const [x0, y0] = [scrollX, scrollY];
  let page = [255, 255, 255, 1];
  try {
    for (const h of document.querySelectorAll('h1')) if (!root.contains(h)) take(h);
    take(root);
    for (const e of [document.body, document.documentElement]) for (const l of (layersOf(e) ?? []).reverse()) page = over(l, page);
  } finally {
    reach.remove();
    scrollTo(x0, y0);
  }
  rows.sort((a, b) => a.ratio - b.ratio);
  const weak = rows.filter((r) => r.ratio < r.need);
  return {
    page: +lum(page).toFixed(3),
    measured: rows.length,
    unmeasured,
    lowest: rows[0]?.ratio ?? null,
    weak: weak.length,
    weakest: weak.slice(0, 4),
    under3: rows.filter((r) => r.ratio < 3).length,
    under45: rows.filter((r) => r.ratio < 4.5).length,
  };
}

/**
 * Where the keyboard focus is and whether a person can see it: the element, whether it is in the page's content
 * (`main`, outside any header), whether it is on the screen and on top there, and whether it looks different with
 * the focus than without (an outline, a shadow, another border or background).
 */
export function focusState() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { lost: true };
  const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.id || el.getAttribute('type') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const what = `${el.tagName.toLowerCase()} "${label}"`;
  const main = document.querySelector('#main-content') ?? document.querySelector('main');
  const inContent = !!main && main.contains(el) && !el.closest('header');
  const box = el.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const seen = box.width >= 4 && box.height >= 4 && (typeof el.checkVisibility !== 'function' || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  const onScreen = seen && x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
  let covered = '';
  if (onScreen) {
    const top = document.elementFromPoint(x, y);
    // A label over its own field, or the element's own parts, is the element as a person sees it.
    if (top && top !== el && !el.contains(top) && !top.contains(el) && !(top.closest('label') && top.closest('label').contains(el))) {
      covered = `${top.tagName.toLowerCase()}${top.id ? `#${top.id}` : ''}${typeof top.className === 'string' && top.className ? `.${top.className.trim().split(/\s+/)[0]}` : ''}`;
    }
  }
  const look = (e) => { const s = getComputedStyle(e); return [s.outlineStyle === 'none' ? '' : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join('|'); };
  const around = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
  const withFocus = around.map(look).join('#');
  el.blur();
  const without = around.map(look).join('#');
  el.focus({ preventScroll: true });
  return { what, inContent, onScreen, covered, shown: withFocus !== without, at: [Math.round(box.left), Math.round(box.top)], size: [Math.round(box.width), Math.round(box.height)] };
}

/**
 * The Tab stops of the page as it stands that a person cannot see (BL722, BL721): every element the Tab key stops on
 * must be there to look at, at least 4 × 4 px, not fully transparent, not parked off the page, not inside a box closed
 * to nothing, and on top where it stands once it is brought into view (not under a card or a panel). A stop that
 * cannot be seen itself is right in three cases: it shows once it has the focus (a "skip to
 * content" link), it stands for its visible label and the label looks different with the focus than without (a file
 * button, a drawn checkbox), or it stands for a part of a widget named in `surrogates` ({ selector, widget, what }:
 * an editor's typing place, a chart's handles) whose widget can be seen. Run after a key was pressed, so the browser shows the focus as it does for the keyboard.
 */
export function unseenStops({ surrogates = [] } = {}) {
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.getAttribute('type') ? `[type=${e.getAttribute('type')}]` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/)[0]}` : ''}`;
  const label = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  // Why a person cannot see an element; '' when they can.
  const unseen = (e) => {
    const b = e.getBoundingClientRect();
    if (b.width < 4 || b.height < 4) return `${+b.width.toFixed(1)} × ${+b.height.toFixed(1)} px`;
    if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return 'fully transparent';
    if (b.right + scrollX <= 0 || b.bottom + scrollY <= 0) return `parked off the page at ${Math.round(b.left + scrollX)}, ${Math.round(b.top + scrollY)}`;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if ((s.overflowX !== 'visible' || s.overflowY !== 'visible') && (p.clientWidth < 4 || p.clientHeight < 4)) return `inside ${name(p)}, which is closed to ${p.clientWidth} × ${p.clientHeight} px`;
    }
    return '';
  };
  const look = (e) => { const s = getComputedStyle(e); return [s.outlineStyle === 'none' ? '' : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join('|'); };
  // What lies over an element's middle once it is brought into view ('' when it is on top there). Its own parts, a
  // box around it and its label are the element as a person sees it.
  const coveredBy = (e) => {
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const b = e.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return ''; // cannot be brought into view: not judged here
    const top = document.elementFromPoint(x, y);
    if (!top || top === e || e.contains(top) || top.contains(e) || (top.closest('label') && top.closest('label').contains(e))) return '';
    return `${name(top)}${label(top) ? ` "${label(top)}"` : ''}`;
  };
  const stops = [...document.querySelectorAll('a[href],area[href],button,input,select,textarea,summary,iframe,audio[controls],video[controls],[tabindex],[contenteditable]:not([contenteditable="false"])')]
    .filter((e) => e.tabIndex >= 0 && e.type !== 'hidden' && !e.matches(':disabled') && !e.closest('[inert]') && (typeof e.checkVisibility !== 'function' || e.checkVisibility({ checkVisibilityCSS: true })));
  const bad = [];
  const fine = [];
  const before = document.activeElement;
  const [x0, y0] = [scrollX, scrollY];
  for (const e of stops) {
    const what = `${name(e)}${label(e) ? ` "${label(e)}"` : ''}`;
    const known = surrogates.find((k) => e.matches(k.selector));
    if (known) {
      const widget = e.closest(known.widget);
      const hidden = widget ? unseen(widget) : 'not there';
      if (hidden) bad.push(`Tab stops on ${what}, which stands for ${known.what}, which a person cannot see (${hidden})`);
      else fine.push(`${known.what}`);
      continue;
    }
    const why = unseen(e);
    if (!why) {
      // There to see, but is it on top where it stands? A stop under a card or a panel is one a person cannot see
      // either (BL721: the serial monitor's terminal under its start card).
      const over = coveredBy(e);
      if (over) bad.push(`Tab stops on ${what}, which lies under ${over}`);
      continue;
    }
    e.focus({ preventScroll: true });
    if (document.activeElement !== e) continue; // takes no focus after all
    const still = unseen(e);
    let shows = !still; // shows itself once it has the focus
    if (!shows) {
      const own = e.labels?.[0] ?? e.closest('label');
      if (own && !unseen(own)) {
        const parts = [own, ...own.querySelectorAll('*')].slice(0, 24);
        const withFocus = parts.map(look).join('#');
        e.blur();
        shows = withFocus !== parts.map(look).join('#');
        if (!shows) { bad.push(`Tab stops on ${what}, which a person cannot see (${still}), and its label "${own.innerText.trim().replace(/\s+/g, ' ').slice(0, 30)}" looks the same with the focus as without`); continue; }
        fine.push(`the label "${own.innerText.trim().replace(/\s+/g, ' ').slice(0, 30)}"`);
      }
    }
    e.blur();
    if (!shows) bad.push(`Tab stops on ${what}, which a person cannot see (${still})`);
  }
  if (before && before !== document.body && document.activeElement !== before) before.focus?.({ preventScroll: true });
  scrollTo(x0, y0);
  return { stops: stops.length, bad, fine: [...new Set(fine)] };
}

/**
 * The first control of the page's content a person can press: usable, and on top where it stands once brought into
 * view (a control under a start card or a dialog is not the one a person meets first). Returns where it is; with
 * `covered`, the controls before it that something lies over.
 */
export function mainControl() {
  const main = document.querySelector('#main-content') ?? document.querySelector('main') ?? document.body;
  const usable = (e) => {
    if (e.closest('header,[aria-hidden="true"],[inert]') || e.disabled || e.getAttribute('aria-disabled') === 'true') return false;
    if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const b = e.getBoundingClientRect();
    return b.width > 4 && b.height > 4;
  };
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const covered = [];
  for (const el of [...main.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select,button,a[href],[role=button],[role=tab],[tabindex]:not([tabindex="-1"])')].filter(usable).slice(0, 12)) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(Math.min(Math.max(box.left + box.width / 2, 0), innerWidth - 1), Math.min(Math.max(box.top + box.height / 2, 0), innerHeight - 1));
    const onTop = !!top && (top === el || el.contains(top) || top.contains(el) || (!!top.closest('label') && top.closest('label').contains(el)));
    if (onTop) return { what: name(el), left: Math.round(box.left), right: Math.round(box.right), top: Math.round(box.top), bottom: Math.round(box.bottom), covered };
    covered.push(name(el));
  }
  return covered.length ? { what: null, covered } : null;
}

/**
 * Whether the page fits the screen's width: whether it can be moved sideways (and what sticks out then), and the
 * controls and texts that are cut off at the right edge with no way to bring the rest into view (the page or a box
 * around them clips, and nothing around them scrolls sideways).
 */
export function sideways({ screen }) {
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
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
  const wide = [];
  const cut = [];
  const overflows = doc.scrollWidth > width + 1 || moved > 0;
  for (const e of document.querySelectorAll('body *')) {
    const b = e.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0 || b.right <= width + 1) continue;
    if (overflows && wide.length < 3 && !clipped(e)) wide.push(`${name(e)} reaches ${Math.round(b.right)} px`);
    // Cut off: a control or a text of its own that begins on the screen and ends past it.
    if (cut.length >= 3 || b.left >= width - 8 || b.right <= width + 8) continue;
    const own = e.matches('button,input,select,textarea,a[href],[role=button],[role=tab]') || [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim().length > 1);
    if (!own || e.closest('[aria-hidden="true"],[inert],svg') || (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) continue;
    if (getComputedStyle(e).position === 'fixed' || scrolls(e)) continue;
    const top = document.elementFromPoint(width - 2, Math.min(Math.max(b.top + b.height / 2, 0), innerHeight - 1));
    if (b.top >= 0 && b.bottom <= innerHeight && top && !(top === e || e.contains(top) || top.contains(e))) continue; // hidden behind something else there
    cut.push(`${name(e)} runs from ${Math.round(b.left)} to ${Math.round(b.right)} px`);
  }
  return { width, zoomedOut: innerWidth > width + 1 ? innerWidth : 0, scrollWidth: Math.max(doc.scrollWidth, document.body.scrollWidth), moved, wide, cut };
}

/**
 * The words of the page's controls and headings (in `main`, or the whole page when it has few): what must change
 * when the language does. Numbers, units, single letters and names without a plain word are left out.
 */
export function controlWords() {
  const main = document.querySelector('#main-content') ?? document.querySelector('main') ?? document.body;
  const words = new Set();
  for (const e of main.querySelectorAll('h1,h2,h3,button,label,legend,summary,[role=tab]')) {
    if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkVisibilityCSS: true })) continue;
    const t = (e.innerText ?? '').trim().replace(/\s+/g, ' ');
    // A text counts when it holds a plain word; a package name with its version ("katex0.19.1 · MIT") is a name.
    if (t.length >= 4 && t.length <= 200 && /(?:^|[\s(«"“])\p{L}{4,}(?=$|[\s).,:;!?…»"”])/u.test(t)) words.add(t);
  }
  const h1 = [...document.querySelectorAll('h1')].find((e) => e.getBoundingClientRect().width > 0);
  return { h1: (h1?.innerText ?? '').trim(), words: [...words] };
}
