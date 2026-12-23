// S6c2's rows (the S6r review's findings 3, 4, 10, 12–16), each in the area it belongs to and called at the end of that
// area's run: `start` (Open a saved log on the start screen), `send` (a saved log's tab sends nothing and says why; "1
// line" in English and Norwegian), `connect` (the loggers chip, pressed toolbar toggles in three themes, the 1024 px
// layout) and `phone` (390 px: the title whole, the status line whole, Save ▾ in reach, Ports and Loggers as two sheets,
// no hide-panel icon in the Inspector's sheet).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';
import { screenFit } from '../kit/index.mjs';

const LAB = 'dev-lab-board';
/** Closes a context without the fake serial's route handlers failing on a chunk still loading (the idle preload). */
async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}
// The kit's measure (BL723): the screen's width against what is on the page, so a part that a box cuts off counts too
// (the shell hides its overflow, so the document's scrollWidth never grew). `sw` is the width the page needs.
const pageWidth = (page) => screenFit(page).then((f) => ({ sw: f.pageWidth, vw: f.width, why: f.fits ? '' : `: ${f.problems.join('; ')}` }));

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, LAB))?.state === 'open', 8000);
  await waitFor(page, async () => ((await mirrorOf(page, LAB))?.size ?? 0) > 5, 8000);
}

/** The id of the newest file tab whose reading has ended (`file-…`), or false. */
function fileTab(page, lines) {
  return page.evaluate((n) => {
    const m = [...(window.__serial?.client?.mirrors ?? new Map()).entries()].filter(([k, v]) => k.startsWith('file-') && v.end - v.first >= n && v.state.kind === 'closed');
    return m.length ? m[m.length - 1][0] : false;
  }, lines);
}

/**
 * Text and icon contrast of the toolbar's pressed and open buttons: the colour against the background under it (the
 * button's own and its ancestors', blended), icon-only buttons included (their icon is drawn in `currentColor`).
 */
function pressedContrast(page) {
  return page.evaluate(() => {
    const parse = (c) => {
      const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
    };
    const lum = ([r, g, b]) => {
      const f = (v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) {
          layers.push(c);
          if (c[3] >= 1) break;
        }
      }
      let out = [255, 255, 255];
      for (const c of layers.reverse()) out = out.map((v, i) => v * (1 - c[3]) + c[i] * c[3]);
      return out;
    };
    const out = [];
    for (const el of document.querySelectorAll('[data-testid=serial-toolbar] button:is([aria-pressed=true], [aria-expanded=true])')) {
      if (el.getClientRects().length === 0) continue;
      const fg = parse(getComputedStyle(el).color);
      const bg = bgOf(el);
      const fgb = fg[3] < 1 ? bg.map((v, i) => v * (1 - fg[3]) + fg[i] * fg[3]) : fg;
      const [a, b] = [lum(fgb), lum(bg)].sort((x, y) => y - x);
      out.push({ id: el.dataset.testid ?? el.getAttribute('aria-label') ?? '?', ratio: (a + 0.05) / (b + 0.05) });
    }
    return out;
  });
}

/** Two boxes overlap (by more than a pixel). */
const overlaps = (a, b) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
const box = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e || e.getClientRects().length === 0) return null;
  const r = e.getBoundingClientRect();
  return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
}, sel);
/** The element at a box's centre is the box's own (or inside it): it is in sight, not under something else. */
const onTop = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e) return false;
  const r = e.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (x < 0 || x > window.innerWidth || y < 0 || y > window.innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  return !!hit && (hit === e || e.contains(hit));
}, sel);

/** Area `start`: "Open a saved log" beside Connect and the examples (finding 12). */
export async function shellStart(browser, base, bundle) {
  const G = 'start';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const shown = await page.isVisible('[data-testid=serial-start-open-log]');
    const text = shown ? (await page.textContent('[data-testid=serial-start-open-log]')).trim() : '';
    await page.setInputFiles('[data-testid=serial-start-log-file]', { name: 'three.log', mimeType: 'text/plain', buffer: Buffer.from('first line\nsecond line\nthird line\n') });
    const id = await waitFor(page, () => fileTab(page, 3), 10000, 100);
    const gone = await waitFor(page, async () => (await page.locator('[data-testid=serial-start]').count()) === 0, 3000);
    const tab = await page.evaluate(() => window.__serial.sources().find((s) => s.kind === 'file')?.name ?? null);
    record(G, 'the start screen offers "Open a saved log…": the file opens in a read-only tab and the start screen closes',
      shown && /saved log/.test(text) && !!id && !!gone && tab === 'three.log', `"${text}"; tab ${tab} (${id}); start screen closed ${!!gone}`);
  } finally {
    await shut(context);
  }
}

/** Area `send`: a saved log's tab sends nothing and says why; "1 line" in both languages (findings 13, 14). */
export async function shellSend(browser, base, bundle) {
  const G = 'send';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    const before = await page.isEnabled('[data-testid=serial-send-field]');
    const messages = [];
    const poll = setInterval(() => {
      void page.textContent('[data-testid=serial-status-message]').then((x) => x && messages.push(x)).catch(() => undefined);
    }, 100);
    await page.setInputFiles('[data-testid=serial-log-file]', { name: 'one.log', mimeType: 'text/plain', buffer: Buffer.from('a single line\n') });
    const id = await waitFor(page, () => fileTab(page, 1), 10000, 100);
    await page.click(`[data-testid=serial-tab][data-id="${id}"]`).catch(() => undefined);
    await waitFor(page, () => messages.some((m) => m.includes('one.log')), 3000);
    clearInterval(poll);
    const lines = await waitFor(page, async () => {
      const x = (await page.textContent('[data-testid=serial-status-lines]').catch(() => '')) ?? '';
      return x.trim() === '1 line' ? x.trim() : false;
    }, 3000);
    const rate = await page.locator('[data-testid=serial-status-rate]').count();
    const opened = messages.find((m) => m.includes('one.log')) ?? '';
    record(G, 'a one-line saved log: the status line says "1 line" without a rate, and its message "1 line"',
      lines === '1 line' && rate === 0 && /: 1 line\b/.test(opened) && !/1 lines/.test(opened), `"${lines || (await page.textContent('[data-testid=serial-status-lines]'))}"; rate chips ${rate}; "${opened}"`);

    const ctl = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const one = (s) => {
        const e = q(s);
        return e ? { off: e.disabled, why: e.getAttribute('title') ?? e.closest('label')?.getAttribute('title') ?? '' } : null;
      };
      return {
        field: { ...one('[data-testid=serial-send-field]'), ph: q('[data-testid=serial-send-field]')?.placeholder ?? '' },
        send: one('[data-testid=serial-send-btn]'),
        type: one('[data-testid=serial-type]'),
        end: one('[data-testid=serial-send-end]'),
        esc: one('[data-testid=serial-send-escapes]'),
        echo: one('[data-testid=serial-send-echo]'),
        add: one('[data-testid=serial-macro-add]'),
        macros: [...document.querySelectorAll('[data-testid=serial-macro]')].map((m) => m.disabled),
      };
    });
    const why = /read-only/;
    // the macro row shows on a tab with macros of its own (a saved log has none); where it shows, `+` is off too
    const bad = ['field', 'send', 'type', 'esc', 'echo', 'add'].filter((k) => !(k === 'add' && !ctl.add) && !(ctl[k]?.off && why.test(ctl[k].why)));
    if (!ctl.end?.off) bad.push('end');
    if (!/read-only/i.test(ctl.field?.ph ?? '')) bad.push('placeholder');
    if (!ctl.macros.every(Boolean)) bad.push('macros');
    const all = bad.length === 0;
    await shot(page, 'shell-saved-log-1440-light');
    record(G, 'on a saved log\'s tab the send field, Send, line end, \\n, Echo, Type in terminal and the macros are off, the reason in their titles',
      before && all, `before ${before}; not off or without the reason: ${bad.join(', ') || 'none'}; macro row ${ctl.add ? `+ off, ${ctl.macros.length} macros off` : 'not shown'}; placeholder "${ctl.field?.ph}"`);

    // Norwegian: the same count in the singular.
    await page.click('[data-testid=serial-lang]');
    const nb = await waitFor(page, async () => {
      const x = ((await page.textContent('[data-testid=serial-status-lines]').catch(() => '')) ?? '').trim();
      return x === '1 linje' ? x : false;
    }, 5000, 100);
    record(G, 'in Norwegian the status line says "1 linje"', nb === '1 linje', String(nb || (await page.textContent('[data-testid=serial-status-lines]'))));
    await page.click('[data-testid=serial-lang]');
  } finally {
    await shut(context);
  }
}

/** Area `connect`: the loggers chip (finding 3), pressed toggles in three themes (4) and the 1024 px layout (10). */
export async function shellConnect(browser, base, bundle) {
  const G = 'connect';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);

    // 1. 1024×768: the Inspector beside the terminal, not over the find bar, the send bar or the macros; Save ▾ in sight.
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(300);
    await page.click('[data-testid=serial-tb-find]');
    await page.fill('[data-testid=serial-find-field]', 'T1');
    await page.click('[data-testid=serial-status-port]');
    const insp = await waitFor(page, () => box(page, '#serial-right-pane aside'), 5000);
    const find = await box(page, '[data-testid=serial-find]');
    const send = await box(page, '[data-testid=serial-send]');
    const macros = await box(page, '[data-testid=serial-macros]');
    const findClose = await onTop(page, '[data-testid=serial-find-close]');
    const sendBtn = await onTop(page, '[data-testid=serial-send-btn]');
    const save = await box(page, '[data-testid=serial-save-menu]');
    const saveSeen = await onTop(page, '[data-testid=serial-save-menu]');
    const w = await pageWidth(page);
    const mode = await page.getAttribute('[data-testid=serial-shell]', 'data-mode');
    await shot(page, 'shell-1024-light');
    record(G, '1024 px: the Inspector sits beside the terminal (not over find, send or macros), Save ▾ in sight, no sideways scroll',
      !!insp && !overlaps(insp, find) && !overlaps(insp, send) && !overlaps(insp, macros) && findClose && sendBtn && !!save && save.right <= 1024 && saveSeen && w.sw <= 1024,
      `mode ${mode}; Inspector ${insp?.left}–${insp?.right}; find ${find?.left}–${find?.right}; send ${send?.left}–${send?.right}; × ${findClose}, Send ${sendBtn}; Save ${save?.left}–${save?.right} seen ${saveSeen}; page ${w.sw}${w.why}`);
    await page.click('[data-testid=serial-find-close]').catch(() => undefined);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);

    // 2. Pressed and open toolbar buttons: Ports panel, Freeze, Find, Colours ▾ (open) in Light, Dark and High Contrast.
    if ((await page.getAttribute('[data-testid=serial-toggle-left]', 'aria-pressed')) !== 'true') await page.click('[data-testid=serial-toggle-left]');
    await page.click('[data-testid=serial-freeze]');
    await page.click('[data-testid=serial-tb-find]');
    const res = [];
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await page.click('[data-testid=serial-tb-colours]');
      await page.waitForTimeout(250);
      const c = await pressedContrast(page);
      res.push({ th, c });
      await shot(page, `shell-toolbar-pressed-${th}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
    }
    await page.click('[data-testid=serial-theme-light]');
    await page.click('[data-testid=serial-freeze]');
    const worst = (c) => (c.length ? Math.min(...c.map((x) => x.ratio)) : NaN);
    record(G, 'pressed and open toolbar toggles (Ports panel, Freeze, Find, Colours ▾) ≥ 4.5 in Light, Dark and High Contrast, icons included',
      res.every((r) => r.c.length >= 4 && worst(r.c) >= 4.5),
      res.map((r) => `${r.th} ${worst(r.c).toFixed(2)} over ${r.c.map((x) => x.id.replace('serial-', '')).join(',')}`).join('; '));
    await page.click('[data-testid=serial-find-close]').catch(() => undefined);

    // 3. The loggers chip: "N loggers running" at all times while any runs, in the singular for one; it opens Loggers.
    const n0 = Number((await page.getAttribute('[data-testid=serial-status-loggers]', 'data-n').catch(() => null)) ?? 0);
    const texts = [];
    for (let k = 1; k <= 2; k++) {
      await page.click('[data-testid=serial-record]');
      const want = n0 + k;
      const got = await waitFor(page, async () => {
        const n = Number((await page.getAttribute('[data-testid=serial-status-loggers]', 'data-n').catch(() => null)) ?? 0);
        return n === want ? (await page.textContent('[data-testid=serial-status-loggers]')).trim() : false;
      }, 8000, 100);
      texts.push(`${want}: ${got}`);
      await page.keyboard.press('Escape');
    }
    const okWords = texts.every((x) => {
      const [n, txt] = x.split(': ');
      return txt === (n === '1' ? '1 logger running' : `${n} loggers running`);
    });
    if ((await page.getAttribute('[data-testid=serial-toggle-left]', 'aria-pressed')) === 'true') await page.click('[data-testid=serial-toggle-left]');
    await page.click('[data-testid=serial-status-loggers]');
    const panel = await waitFor(page, async () => (await page.isVisible('#serial-left-pane [data-testid=serial-loggers]')) && onTop(page, '#serial-left-pane [data-testid=serial-loggers]'), 3000);
    record(G, 'the status line says how many loggers run ("1 logger running", "2 loggers running") and its chip opens the Loggers panel',
      okWords && !!panel, `${texts.join('; ')}; panel shown ${!!panel}`);

  } finally {
    await shut(context);
  }
}

/** Area `phone`: 390 px title, status line, Save ▾, the two left sheets and the Inspector's sheet (findings 15, 16). */
export async function shellPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);

    // 1. The Inspector's sheet has its own size and close buttons only: the hide-panel icon is left out.
    await page.click('[data-testid=serial-nav-inspector]');
    const insp = await waitFor(page, () => page.isVisible('#serial-right-pane [data-testid=serial-inspector]'), 5000);
    const hide = await page.isVisible('#serial-right-pane [data-testid=serial-insp-hide]');
    const w = await pageWidth(page);
    await shot(page, 'shell-phone-inspector-sheet');
    record(G, 'the Inspector\'s sheet shows no hide-panel icon beside its size and close buttons; no sideways scroll', !!insp && !hide && w.sw <= 390, `Inspector ${!!insp}, hide icon ${hide}, page ${w.sw}${w.why}`);
    await page.click('[data-testid=serial-sheet-close-right]');
    await waitFor(page, async () => !(await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)), 2000);

    await page.click('[data-testid=serial-record]');
    await waitFor(page, () => page.isVisible('[data-testid=serial-status-loggers]'), 8000);
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)) await page.click('[data-testid^=serial-sheet-close]');
    await page.waitForTimeout(1200);

    // 2. The title bar in two rows since U1a (D348; one row in S6c2, D302), the title whole.
    const tb = await page.evaluate(() => {
      const h = document.querySelector('[data-testid=serial-title-bar]');
      const t = h.querySelector('h1');
      const kids = [...h.querySelectorAll('h1, a[href]:not([href^="#"]), button')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none');
      const mids = kids.map((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
      return { h: Math.round(h.getBoundingClientRect().height), cut: t.scrollWidth > t.clientWidth + 1, title: t.textContent, items: kids.length, rows: Math.max(...mids) - Math.min(...mids) > 8 ? 2 : 1, right: Math.round(Math.max(...kids.map((e) => e.getBoundingClientRect().right))) };
    });
    record(G, '390 px: the title bar is two rows (U1a: the tabs, Start and the settings below) with the title whole', tb.rows === 2 && !tb.cut && tb.h <= 96 && tb.right <= 390, JSON.stringify(tb));

    // 3. The status line: every item whole within the width; the rate gives way.
    const st = await page.evaluate(() => {
      const line = document.querySelector('[data-testid=serial-status-line]');
      const lr = line.getBoundingClientRect();
      const items = [...line.querySelectorAll('[data-testid^=serial-status-], [data-testid=serial-awake]')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none');
      return {
        items: items.map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.testid.replace('serial-', ''), l: Math.round(r.left), r: Math.round(r.right), over: e.scrollWidth - e.clientWidth }; }),
        right: Math.round(lr.right),
        rate: !!document.querySelector('[data-testid=serial-status-rate]') && getComputedStyle(document.querySelector('[data-testid=serial-status-rate]')).display !== 'none',
      };
    });
    const clip = st.items.filter((i) => i.id !== 'status-port' && (i.r > st.right || i.l < 0 || i.over > 1));
    const port = st.items.find((i) => i.id === 'status-port');
    record(G, '390 px: the status line\'s lines and loggers chips are whole within the width (the rate left out, the port\'s name shortened)',
      clip.length === 0 && !st.rate && !!port && port.r <= st.right && st.items.some((i) => i.id === 'status-loggers') && st.items.some((i) => i.id === 'status-lines'),
      st.items.map((i) => `${i.id} ${i.l}–${i.r}${i.over > 1 ? ` over ${i.over}` : ''}`).join(', '));

    // 4. Save ▾ stays in sight at the toolbar's end.
    const save = await box(page, '[data-testid=serial-save-menu]');
    const saveSeen = await onTop(page, '[data-testid=serial-save-menu]');
    record(G, '390 px: Save ▾ stays in sight at the toolbar\'s end while the rest scrolls', !!save && save.right <= 390 && saveSeen, `${JSON.stringify(save)} seen ${saveSeen}`);

    // 5. Ports and Loggers open two different sheets, each button marked while its sheet is shown.
    const state = () => page.evaluate(() => ({
      title: document.querySelector('#serial-left-pane [data-sheet-title]')?.textContent ?? '',
      ports: !!document.querySelector('#serial-left-pane [data-testid=serial-ports]')?.getClientRects().length,
      loggers: !!document.querySelector('#serial-left-pane [data-testid=serial-loggers]')?.getClientRects().length,
      navPorts: document.querySelector('[data-testid=serial-nav-ports]').getAttribute('aria-expanded'),
      navLoggers: document.querySelector('[data-testid=serial-nav-loggers]').getAttribute('aria-expanded'),
    }));
    await page.click('[data-testid=serial-nav-ports]');
    await page.waitForTimeout(300);
    const a = await state();
    await page.click('[data-testid=serial-nav-loggers]');
    await page.waitForTimeout(300);
    const b = await state();
    await shot(page, 'shell-phone-loggers-sheet');
    record(G, 'the bottom bar\'s Ports and Loggers open two sheets: "Ports" with the ports alone, "Loggers and logs" with the loggers, each button marked',
      a.title === 'Ports' && a.ports && !a.loggers && a.navPorts === 'true' && a.navLoggers === 'false'
        && b.title === 'Loggers and logs' && !b.ports && b.loggers && b.navPorts === 'false' && b.navLoggers === 'true',
      `${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    await page.click('[data-testid=serial-sheet-close-left]');
    await waitFor(page, async () => !(await page.evaluate(() => document.querySelector('[data-testid=serial-shell]').dataset.sheet)), 2000);

  } finally {
    await shut(context);
  }
}
