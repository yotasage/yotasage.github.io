// W1's rows (feedback-3.md R33–R36; D650–D655; docs/serial-monitor/notes-W1.md): area `select` (R33: on the lab board a
// word selected inside a find match; in Light and Dark the selection's colour against the terminal at 3:1 or more and
// its ink over it at 4.5:1 or more, computed from the page's own colours; find, the current match and the capture
// marks apart from the selection and from each other; the selection painted over find; a screenshot per theme),
// `values` (R34: a tile of the lab board's 25000000 shows its whole value and keeps its width while it flickers;
// R35: the Monitor's Captures section is one line per capture with its name, the Captures view keeps its full rows;
// R36: Inspector › Tile's value list and the logger editor's values write `temp [°C]`) and `phone` (390 px: the
// 25000000 tile whole, the strip still scrolls sideways).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, SHOTS, waitFor } from './ui-lib.mjs';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-start-button]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
}

// --- colour arithmetic (WCAG 2 relative luminance) -------------------------------------------------------------------
const parse = (s) => {
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
};
const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const lum = (c) => {
  const [r, g, b] = c.slice(0, 3).map((x) => {
    const v = x / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const hue = (c) => {
  const [r, g, b] = c.slice(0, 3).map((x) => x / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.04) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
/** Two marks are told apart: lightness 1.5:1 apart, or hues 40° apart (one grey and one coloured counts as apart). */
const apart = (a, b) => {
  if (ratio(a, b) >= 1.5) return true;
  const h = hue(a), k = hue(b);
  if (h === null || k === null) return h !== k;
  const d = Math.abs(h - k);
  return Math.min(d, 360 - d) >= 40;
};
const hex = (c) => `#${c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

/** The terminal's colours as the page computes them (each token through a probe in the scroller). */
const colours = (page) => page.evaluate(() => {
  const sc = document.querySelector('[data-testid=serial-scroller]');
  const read = (v) => {
    const p = document.createElement('div');
    p.style.background = `var(${v})`;
    sc.appendChild(p);
    const c = getComputedStyle(p).backgroundColor;
    p.remove();
    return c;
  };
  const key = (n) => [...CSS.highlights.keys()].find((k) => k.endsWith(n));
  const hl = (n) => {
    const h = CSS.highlights.get(key(n));
    return h ? { size: h.size, priority: h.priority } : null;
  };
  return {
    bg: getComputedStyle(sc).backgroundColor,
    sel: read('--se-sel'), selInk: read('--se-sel-ink'), find: read('--se-find'), findInk: read('--se-find-ink'),
    cur: read('--se-find-cur'), curInk: read('--se-find-cur-ink'), cap: read('--pl-good-soft'), ink: read('--se-term-ink'),
    hl: { sel: hl('serial-sel'), find: hl('serial-find'), cur: hl('serial-cur') },
  };
});

/** A point on column `col` of the last drawn row in sight whose text matches `re`. */
const pointIn = (page, src, word) => page.evaluate(([s, w]) => {
  const re = new RegExp(s);
  const layer = document.querySelector('[data-testid=serial-layer]').getBoundingClientRect();
  const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => {
    if (r.hidden) return false;
    const b = r.getBoundingClientRect();
    return b.top >= layer.top - 1 && b.bottom <= layer.bottom + 1 && re.test(r.children[2]?.textContent ?? '');
  });
  const r = rows[rows.length - 1];
  if (!r) return null;
  const x = r.children[2], b = r.getBoundingClientRect();
  const tn = x.querySelector('span')?.firstChild;
  const rg = document.createRange();
  rg.setStart(tn, 0);
  rg.setEnd(tn, 1);
  const cw = rg.getBoundingClientRect().width;
  const col = x.textContent.indexOf(w) + 2;
  return { x: x.getBoundingClientRect().left + (col + 0.25) * cw, y: (b.top + b.bottom) / 2 };
}, [src, word]);

/** Area `select`: R33 on the lab board. */
export async function w1Select(browser, base, bundle) {
  const G = 'select';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await openLab(page);
    const STATUS = '^Internal, 25000000 samples/s';
    await waitFor(page, async () => !!(await pointIn(page, STATUS, 'samples')), 15000);
    // find "samples" (every status line), then a double click selects the word "samples" inside a match
    await page.click('[data-testid=serial-scroller]');
    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid=serial-find-field]');
    await page.fill('[data-testid=serial-find-field]', 'samples');
    await waitFor(page, async () => {
      const c = await colours(page);
      return (c.hl.find?.size ?? 0) + (c.hl.cur?.size ?? 0) > 1;
    }, 5000);
    const p = await pointIn(page, STATUS, 'samples');
    await page.mouse.dblclick(p.x, p.y);
    await waitFor(page, async () => ((await colours(page)).hl.sel?.size ?? 0) > 0, 3000);
    const looks = {};
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await waitFor(page, async () => (await page.evaluate(() => document.documentElement.dataset.dsTheme)) === th, 3000);
      await page.waitForTimeout(250);
      looks[th] = await colours(page);
      const box = await page.$eval('[data-testid=serial-layer]', (e) => {
        const r = e.getBoundingClientRect();
        return { x: r.left, y: r.top, width: Math.min(r.width, 1000), height: Math.min(r.height, 420) };
      });
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `w1-select-${th}.png`), clip: box });
    }
    await page.click('[data-testid=serial-theme-light]');

    const nums = {};
    for (const th of ['light', 'dark']) {
      const c = looks[th];
      const bg = parse(c.bg), sel = over(parse(c.sel), bg), selInk = over(parse(c.selInk), sel);
      const find = over(parse(c.find), bg), cur = over(parse(c.cur), bg), cap = over(parse(c.cap), bg);
      nums[th] = {
        selBg: ratio(sel, bg), selInk: ratio(selInk, sel), findBg: ratio(find, bg), findInk: ratio(over(parse(c.findInk), find), find), curInk: ratio(over(parse(c.curInk), cur), cur),
        apart: [[sel, find], [sel, cur], [find, cur], [cap, sel], [cap, find], [cap, cur]].map(([a, b]) => apart(a, b)),
        cols: [sel, selInk, find, cur, cap].map(hex),
      };
    }
    const f2 = (x) => x.toFixed(2);
    record(G, 'W1 (R33): the selection in Light and Dark is at 3:1 or more against the terminal and its text at 4.5:1 or more over it (the page\'s own colours)',
      ['light', 'dark'].every((th) => nums[th].selBg >= 3 && nums[th].selInk >= 4.5),
      ['light', 'dark'].map((th) => `${th}: ${nums[th].cols[0]} ${f2(nums[th].selBg)}:1 on the terminal, ink ${nums[th].cols[1]} ${f2(nums[th].selInk)}:1`).join('; '));
    record(G, 'W1 (R33): find, the current match and the capture marks are apart from the selection and from each other, each mark\'s text at 4.5:1 or more',
      ['light', 'dark'].every((th) => nums[th].apart.every(Boolean) && nums[th].findInk >= 4.5 && nums[th].curInk >= 4.5),
      ['light', 'dark'].map((th) => `${th}: find ${nums[th].cols[2]} (${f2(nums[th].findBg)}:1, ink ${f2(nums[th].findInk)}), current ${nums[th].cols[3]} (ink ${f2(nums[th].curInk)}), capture ${nums[th].cols[4]}; apart ${nums[th].apart.map((x) => (x ? 'y' : 'n')).join('')}`).join('; '));
    const L = looks.light.hl;
    record(G, 'W1 (R33): a selection inside a find match is painted over it (serial-sel\'s priority above find\'s and the current match\'s); High Contrast keeps its own colours',
      (L.sel?.size ?? 0) > 0 && (L.find?.size ?? 0) + (L.cur?.size ?? 0) > 0 && L.sel.priority > (L.find?.priority ?? 0) && L.sel.priority > (L.cur?.priority ?? 0)
        && /rgb\(31, 79, 191\)/.test(looks.hc.sel) && /rgb\(107, 82, 0\)/.test(looks.hc.find),
      `sel ${L.sel?.size}/p${L.sel?.priority}, find ${L.find?.size}/p${L.find?.priority}, current ${L.cur?.size}/p${L.cur?.priority}; hc sel ${looks.hc.sel}, find ${looks.hc.find}`);
  } finally {
    await shut(context);
  }
}

/** Adds a capture of the lab board's sample rate (`rate`, 25000000) and its tile. */
const addRateTile = (page) => page.evaluate(() => {
  const hub = window.__serial.hub;
  const list = hub.get().captures.list;
  hub.set('captures', { list: [...list, { id: 'w1rate', kind: 'regex', pattern: 'Internal, (?<rate>\\d+) samples/s' }] }, 'w1 capture');
  hub.set('tiles', { list: [...hub.get().tiles.list, { kind: 'value', id: 'w1t', port: 'device:lab-board', portName: 'Lab board', value: 'rate', label: '', unit: 'S/s', decimals: null, si: false, staleMs: null }] }, 'w1 tile');
});
/** The rate tile: its value's text, whether the value and the tile show whole, the value part's width. */
const rateTile = (page) => page.evaluate(() => {
  const tile = document.querySelector('[data-testid=serial-tile][data-id=w1t]');
  if (!tile) return null;
  const b = tile.querySelector('[data-testid=serial-tile-value]');
  const u = tile.querySelector('[data-testid=serial-tile-unit]');
  const tr = tile.getBoundingClientRect(), br = b.getBoundingClientRect(), ur = u.getBoundingClientRect();
  return {
    text: b.textContent, whole: b.scrollWidth <= b.clientWidth + 0.5 && br.left >= tr.left && ur.right <= tr.right - 2 && tile.scrollWidth <= tile.clientWidth + 0.5,
    w: Math.round(br.width * 10) / 10, tile: Math.round(tr.width), overflowX: getComputedStyle(tile.closest('ul')).overflowX,
  };
});

/** Area `values`: R34 at 1440 px, R35 and R36. */
export async function w1Values(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().captures.list.length)) > 0, 8000);
    await addRateTile(page);
    const t = await waitFor(page, async () => {
      const r = await rateTile(page);
      return r && r.text === '25000000' ? r : null;
    }, 8000);
    // the width stays while the value is drawn again (four paints a second)
    const ws = [];
    for (let i = 0; i < 6; i++) {
      ws.push((await rateTile(page))?.w);
      await page.waitForTimeout(300);
    }
    await shot(page, 'w1-tile-1440');
    record(G, 'W1 (R34): at 1440 px a tile of the lab board\'s 25000000 shows its whole value and unit inside the tile, its width steady',
      !!t && t.whole && new Set(ws).size === 1, t ? `"${t.text}" whole ${t.whole}, value ${t.w} px in a ${t.tile} px tile; widths ${[...new Set(ws)].join(', ')}` : 'no tile');
    // jitter: a shorter value never narrows the part (the board keeps the widest text it showed)
    const kept = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=serial-tile][data-id=w1t] [data-testid=serial-tile-value]');
      return b.style.minWidth;
    });
    record(G, 'W1 (R34): the value part keeps the width of the widest text it showed (8ch for 25000000), so a value flickering between lengths does not move the strip',
      kept === '8ch', `min-width ${kept}`);

    // R35: the Monitor's section is one line per capture, its name; the Captures view keeps its full rows
    const left = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-captures] [data-testid=serial-capture-row]')].map((r) => ({
      text: r.textContent.replace('×', '').trim(), h: Math.round(r.getBoundingClientRect().height),
      long: r.querySelectorAll('[data-testid=serial-capture-value],[data-testid=serial-capture-usedby],[data-testid=serial-capture-text]').length,
    })));
    await shot(page, 'w1-captures-compact');
    await page.click('[data-testid=serial-ws-captures]');
    await page.waitForSelector('[data-testid=serial-view-captures] [data-testid=serial-capture-row]', { timeout: 8000 });
    const full = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-view-captures] [data-testid=serial-capture-row]')].map((r) => ({
      text: !!r.querySelector('[data-testid=serial-capture-text]'), values: r.querySelectorAll('[data-testid=serial-capture-value]').length, used: !!r.querySelector('[data-testid=serial-capture-usedby]'),
    })));
    await page.click('[data-testid=serial-ws-monitor]');
    record(G, 'W1 (R35): the Monitor\'s Captures section lists each capture on one line by its name (temp, rate), no words, values or "Used by"; the Captures view keeps its full rows',
      left.length === 2 && left.map((x) => x.text).join(',') === 'temp,rate' && left.every((x) => x.long === 0 && x.h <= 34)
        && full.length === 2 && full.every((x) => x.text && x.values >= 1 && x.used),
      `left ${left.map((x) => `${x.text} (${x.h} px)`).join(', ')}; view ${JSON.stringify(full)}`);

    // R36: units in square brackets in Inspector › Tile's value list and the logger editor's values
    await page.click('[data-testid=serial-tile][data-id=t1]');
    await page.waitForSelector('[data-testid=serial-ti-pick]', { timeout: 5000 });
    const opts = await page.$$eval('[data-testid=serial-ti-pick] option', (os) => os.map((o) => o.textContent));
    await page.locator('[data-testid=serial-logger-row]').filter({ hasText: 'temperature' }).locator('[data-testid=serial-logger-edit]').click();
    await page.waitForSelector('[data-testid=serial-le-values]', { timeout: 5000 });
    const vals = await page.$$eval('[data-testid=serial-le-values] li', (ls) => ls.map((l) => l.querySelector('label')?.textContent ?? ''));
    const all = [...opts, ...vals];
    record(G, 'W1 (R36): Inspector › Tile\'s value list and the logger editor\'s values write the unit in square brackets (temp [°C]), never in parentheses',
      opts.includes('temp [°C]') && vals.some((x) => x.includes('temp [°C]')) && !all.some((x) => /\(°C\)/.test(x)), `tile: ${opts.join(' | ')}; logger: ${vals.join(' | ')}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: R34 at 390 px. */
export async function w1Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true, viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().captures.list.length)) > 0, 8000);
    await addRateTile(page);
    const t = await waitFor(page, async () => {
      const r = await rateTile(page);
      return r && r.text === '25000000' ? r : null;
    }, 8000);
    await page.$eval('[data-testid=serial-tile][data-id=w1t]', (e) => e.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    await page.waitForTimeout(200);
    await shot(page, 'w1-tile-390');
    record(G, 'W1 (R34): at 390 px the 25000000 tile shows its whole value inside the tile; the strip still scrolls sideways',
      !!t && t.whole && t.overflowX === 'auto', t ? `"${t.text}" whole ${t.whole}, ${t.tile} px tile; strip overflow-x ${t.overflowX}` : 'no tile');
  } finally {
    await shut(context);
  }
}
