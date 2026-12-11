// W4's rows (feedback-3.md R41; D680–D689; docs/serial-monitor/notes-W4.md): the values strip's meter view. Area
// `values` (1440 px: the strip's ▣ opens the meter with the lab board's tiles live while the terminal receives under it,
// the switch is one undo entry each way, Escape, the head's ▣ and "Back to terminal" close it, the reading keys do
// nothing under it, the 25000000 tile whole in type of 60 px or more with no card overflowing, a waiting card and a
// stale one, tiles of two ports, the contrasts and a screenshot in Light, Dark and High Contrast, and a reload that keeps
// it), `phone` (390 px: the meter fits, the 25000000 tile whole in type of 40 px or more, a tap opens Inspector › Tile
// over it, screenshots in Light and Dark) and `keys` (the key map lists Esc for the meter view).

import { record } from './lib.mjs';
import { mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

async function openLab(page) {
  if (!(await page.isVisible('[data-testid=serial-start]'))) await page.click('[data-testid=serial-term-close]');
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
}

/** The lab board's example tiles, then a tile of its sample rate (`rate`, 25000000) as W1's. */
async function labTiles(page) {
  await waitFor(page, async () => (await page.evaluate(() => window.__serial.hub.get().tiles.list.length)) > 0, 8000);
  await page.evaluate(() => {
    const hub = window.__serial.hub;
    hub.set('captures', { list: [...hub.get().captures.list, { id: 'w4rate', kind: 'regex', pattern: 'Internal, (?<rate>\\d+) samples/s' }] }, 'w4 capture');
    hub.set('tiles', { list: [...hub.get().tiles.list, { kind: 'value', id: 'w4t', port: 'device:lab-board', portName: '', value: 'rate', label: '', unit: 'S/s', decimals: null, si: false, staleMs: null }] }, 'w4 tile');
  });
  return waitFor(page, async () => (await page.evaluate(() => document.querySelector('[data-testid=serial-tile][data-id=w4t] [data-testid=serial-tile-value]')?.textContent)) === '25000000', 8000);
}

// --- colour arithmetic (WCAG 2 relative luminance), as ui-w1.mjs ---------------------------------------------------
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

/** The meter as the page shows it: head, toggle, focus, layout, each card's fit and texts, what lies under it. */
const meterInfo = (page) => page.evaluate(() => {
  const box = document.querySelector('[data-testid=serial-meter-view]');
  if (!box) return null;
  const br = box.getBoundingClientRect();
  const cards = [...box.querySelectorAll('[data-testid=serial-meter] [data-testid=serial-tile]')].map((el) => {
    const v = el.querySelector('[data-testid=serial-tile-value]');
    const r = el.getBoundingClientRect(), vr = v.getBoundingClientRect();
    const u = el.querySelector('[data-testid=serial-tile-unit]').getBoundingClientRect();
    return {
      id: el.dataset.id, text: v.textContent, unit: el.querySelector('[data-testid=serial-tile-unit]').textContent,
      age: el.querySelector('[data-testid=serial-tile-age]').textContent, port: el.querySelector('[data-testid=serial-tile-age]').getAttribute('data-port'),
      note: el.querySelector('[data-testid=serial-tile-note]').textContent, stale: el.hasAttribute('data-stale'), state: el.dataset.state,
      whole: v.scrollWidth <= v.clientWidth + 0.5 && vr.left >= r.left && u.right <= r.right + 0.5 && vr.bottom <= r.bottom + 0.5,
      fits: el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 && r.right <= br.right + 0.5 && r.bottom <= br.bottom + 0.5,
      font: parseFloat(getComputedStyle(v).fontSize),
    };
  });
  const a = document.activeElement;
  return {
    head: document.querySelector('[data-testid=serial-meter-head]')?.textContent ?? '',
    pressed: box.querySelector('[data-testid=serial-values-meter]')?.getAttribute('aria-pressed'),
    focus: a?.dataset?.testid ?? a?.tagName, focusPressed: a?.getAttribute?.('aria-pressed'),
    cols: Number(box.dataset.cols), mf: Number(box.dataset.mf), w: Math.round(br.width), h: Math.round(br.height), right: Math.round(br.right), vw: window.innerWidth,
    under: getComputedStyle(document.querySelector('[data-testid=serial-scroller]')).visibility,
    stripRow: !!document.querySelector('[data-testid=serial-values-fold]'), cards,
  };
});

const shown = (page) => page.evaluate(() => !!document.querySelector('[data-testid=serial-meter-view]'));
const undoTitle = (page) => page.getAttribute('[data-testid=serial-undo]', 'title');
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('serial.tiles') ?? '{}').meter ?? null);

/** The card's colours in the shown theme (value, label, age or note against the card), each as a contrast ratio. */
const looks = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-meter] [data-testid=serial-tile]')].map((el) => {
  const cs = (q) => {
    const e = q ? el.querySelector(q) : el;
    const s = getComputedStyle(e);
    return { c: s.color, o: Number(s.opacity) };
  };
  const st = getComputedStyle(el);
  return {
    id: el.dataset.id, stale: el.hasAttribute('data-stale'), state: el.dataset.state, bg: st.backgroundColor, border: st.borderTopStyle, borderC: st.borderTopColor,
    value: cs('[data-testid=serial-tile-value]'), label: cs(':scope > span:first-child'), age: cs('[data-testid=serial-tile-age]'), note: cs('[data-testid=serial-tile-note]'),
  };
}));

/** Area `values`: the meter view at 1440 px. */
export async function w4Values(browser, base, bundle) {
  const G = 'values';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true });
  try {
    await openLab(page);
    const got = await labTiles(page);
    const n = await page.evaluate(() => window.__serial.hub.get().tiles.list.length);
    await page.click('[data-testid=serial-values][aria-label] [data-testid=serial-values-meter]');
    await page.waitForSelector('[data-testid=serial-meter-view]', { timeout: 8000 });
    await waitFor(page, async () => (await meterInfo(page))?.mf > 0, 3000);
    const m = await meterInfo(page);
    const u1 = await undoTitle(page);
    record(G, 'W4 (R41): the strip\'s ▣ shows every tile as a meter over the stage, its head naming the port (SCOM1), ▣ pressed with the focus, the terminal hidden under it; one undo entry; kept in serial.tiles',
      !!got && !!m && m.cards.length === n && m.head === 'Meter view · SCOM1' && m.pressed === 'true' && m.focus === 'serial-values-meter' && m.focusPressed === 'true'
        && m.under === 'hidden' && !m.stripRow && /^Undo: Showed the values as meters\b/.test(u1 ?? '') && (await kept(page)) === true,
      m ? `${m.cards.length} of ${n} cards, head "${m.head}", ▣ ${m.pressed}, focus ${m.focus} (${m.focusPressed}), terminal ${m.under}; undo "${u1}"` : 'no meter');

    // live: values keep coming in and a card's value changes while the meter shows; the terminal receives underneath
    const id0 = m?.cards.find((c) => c.id !== 'w4t')?.id;
    const n0 = await page.evaluate((id) => window.__serialValues.view(id)?.n ?? 0, id0);
    const end0 = (await mirrorOf(page, 'dev-lab-board'))?.end ?? 0;
    const texts = new Set();
    const t0 = Date.now();
    let after = n0, end1 = end0;
    while (Date.now() - t0 < 12000) {
      const x = (await meterInfo(page))?.cards.find((c) => c.id === id0)?.text;
      if (x && x !== '–') texts.add(x);
      after = await page.evaluate((id) => window.__serialValues.view(id)?.n ?? 0, id0);
      end1 = (await mirrorOf(page, 'dev-lab-board'))?.end ?? 0;
      if (texts.size > 1 && after > n0 && end1 > end0) break;
      await page.waitForTimeout(400);
    }
    const before = { n: n0 };
    record(G, 'W4 (R41): the cards are live while the meter shows (a value changes, its count grows) and the terminal goes on receiving under it',
      texts.size > 1 && after > before.n && end1 > end0, `${id0}: ${[...texts].join(' → ')}; values ${before.n} → ${after}; lines ${end0} → ${end1}`);

    // layout at 1440: large type, the 25000000 tile whole, no card overflowing
    const L = await meterInfo(page);
    const rate = L?.cards.find((c) => c.id === 'w4t');
    await shot(page, 'w4-meter-1440-light');
    record(G, 'W4 (R41): at 1440 px the meter\'s type is 60 px or more, the 25000000 card shows its value and unit whole, no card overflows',
      !!rate && L.mf >= 60 && rate.whole && L.cards.every((c) => c.fits && c.whole), L ? `${L.cols} column(s), ${L.mf} px in ${L.w}×${L.h}; rate "${rate?.text} ${rate?.unit}" whole ${rate?.whole}; fits ${L.cards.map((c) => `${c.id}:${c.fits ? 'y' : 'n'}`).join(' ')}` : 'no meter');

    // the reading keys do nothing under the meter
    await page.keyboard.press('Control+f');
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(300);
    const find = await page.isVisible('[data-testid=serial-find]');
    const u2 = await undoTitle(page);
    record(G, 'W4 (D685): Ctrl+F and Ctrl+B do nothing while the meter shows (no find bar, no mark under it)', !find && u2 === u1, `find bar ${find}; undo "${u2}"`);

    // Escape closes it; the focus is on the strip's ▣ again; undo and redo flip it
    await page.keyboard.press('Escape');
    await waitFor(page, async () => !(await shown(page)), 3000);
    await page.waitForTimeout(100);
    const esc = { shown: await shown(page), focus: await page.evaluate(() => `${document.activeElement?.dataset?.testid}:${document.activeElement?.getAttribute('aria-pressed')}`), undo: await undoTitle(page), kept: await kept(page) };
    record(G, 'W4 (R41): Escape closes the meter (one undo entry, "Back to the values strip"), the strip back with the focus on its ▣',
      !esc.shown && esc.focus === 'serial-values-meter:false' && /^Undo: Back to the values strip\b/.test(esc.undo ?? '') && esc.kept === null, JSON.stringify(esc));
    await page.keyboard.press('Control+z');
    const und = await waitFor(page, () => shown(page), 3000);
    await page.keyboard.press('Control+y');
    const red = await waitFor(page, async () => !(await shown(page)), 3000);
    await page.keyboard.press('Control+z');
    await waitFor(page, () => shown(page), 3000);
    await page.keyboard.press('Control+z');
    const und2 = await waitFor(page, async () => !(await shown(page)), 3000);
    record(G, 'W4 (R41): undo flips the meter view (Ctrl+Z after Escape shows it, Ctrl+Y hides it, a second undo takes the first switch back)', !!und && !!red && !!und2, `undo ${!!und}, redo ${!!red}, undo twice ${!!und2}`);

    // the head's ▣ and "Back to terminal" close it too
    await page.click('[data-testid=serial-values-meter]');
    await page.waitForSelector('[data-testid=serial-meter-view]', { timeout: 3000 });
    await page.click('[data-testid=serial-meter-view] [data-testid=serial-values-meter]');
    const byToggle = await waitFor(page, async () => !(await shown(page)), 3000);
    await page.click('[data-testid=serial-values-meter]');
    await page.waitForSelector('[data-testid=serial-meter-view]', { timeout: 3000 });
    const backText = await page.textContent('[data-testid=serial-meter-back]');
    await page.click('[data-testid=serial-meter-back]');
    const byBack = await waitFor(page, async () => !(await shown(page)), 3000);
    record(G, 'W4 (R41): the head\'s pressed ▣ and "← Back to terminal" close the meter', !!byToggle && !!byBack && /Back to terminal/.test(backText ?? ''), `▣ ${!!byToggle}, "${backText?.trim()}" ${!!byBack}`);

    // a waiting card (a tile of a port not open), tiles of two ports, a stale card
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      hub.set('tiles', { list: [...hub.get().tiles.list.map((x) => (x.id === 'w4t' ? { ...x, staleMs: 300 } : x)), { kind: 'value', id: 'w4w', port: 'device:weather-station', portName: '', value: 'temp', label: '', unit: '°C', decimals: null, si: null, staleMs: null }] }, 'w4 more');
    });
    await page.click('[data-testid=serial-values-meter]');
    await page.waitForSelector('[data-testid=serial-meter-view]', { timeout: 3000 });
    const st = await waitFor(page, async () => {
      const i = await meterInfo(page);
      return i?.cards.find((c) => c.id === 'w4t')?.stale ? i : null;
    }, 5000);
    const wait = st?.cards.find((c) => c.id === 'w4w');
    const stale = st?.cards.find((c) => c.id === 'w4t');
    const fresh = st?.cards.find((c) => c.id === id0);
    record(G, 'W4 (R41): a card of a port not open waits ("–" and "Waits for SCOM2"), a stale card says so in its age line; with tiles of two ports the head says "2 ports" and each age line names its port',
      !!st && wait?.text === '–' && wait.note === 'Waits for SCOM2' && wait.fits && /stale/.test(stale?.age ?? '') && st.head === 'Meter view · 2 ports' && fresh?.port === 'SCOM1',
      st ? `head "${st.head}"; waiting "${wait?.text}" / "${wait?.note}"; stale "${stale?.age}"; ${id0} age port ${fresh?.port}` : 'no stale card');

    // Light, Dark and High Contrast: value, label and lines readable; stale faded in Light and Dark, dashed in HC
    const res = {};
    for (const th of ['light', 'dark', 'hc']) {
      await page.click(`[data-testid=serial-theme-${th}]`);
      await waitFor(page, async () => (await page.evaluate(() => document.documentElement.dataset.dsTheme)) === th, 3000);
      await page.waitForTimeout(250);
      const ls = await waitFor(page, async () => {
        const x = await looks(page);
        return x.find((c) => c.id === 'w4t')?.stale ? x : null;
      }, 4000) || await looks(page);
      const f = ls.find((c) => c.id === id0), s = ls.find((c) => c.id === 'w4t'), w = ls.find((c) => c.id === 'w4w');
      const bg = parse(f.bg);
      const r = (x) => ratio(over(parse(x.c), bg), bg);
      res[th] = {
        value: r(f.value), label: r(f.label), age: r(f.age), note: r(w.note), staleAge: s ? r(s.age) : 0,
        staleOpacity: s?.value.o, staleBorder: `${s?.border} ${s?.borderC}`, stale: !!s?.stale,
      };
      await shot(page, `w4-meter-1440-${th}`);
    }
    await page.click('[data-testid=serial-theme-light]');
    const f2 = (x) => x.toFixed(1);
    record(G, 'W4 (R41): in Light, Dark and High Contrast the value, the name and the small lines are at 4.5:1 or more on the card, the stale age line at 3:1 or more; a stale value is faded in Light and Dark, full in High Contrast with a dashed border',
      ['light', 'dark', 'hc'].every((th) => res[th].value >= 4.5 && res[th].label >= 4.5 && res[th].age >= 4.5 && res[th].note >= 4.5 && res[th].staleAge >= 3)
        && res.light.staleOpacity < 1 && res.dark.staleOpacity < 1 && res.hc.staleOpacity === 1 && /^dashed/.test(res.hc.staleBorder),
      ['light', 'dark', 'hc'].map((th) => `${th}: value ${f2(res[th].value)}, name ${f2(res[th].label)}, age ${f2(res[th].age)}, waits ${f2(res[th].note)}, stale age ${f2(res[th].staleAge)} (opacity ${res[th].staleOpacity}, border ${res[th].staleBorder})`).join('; '));

    // a reload keeps it: the start page first (no port open), the meter as soon as the lab board opens
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    const k = await kept(page);
    const before2 = await shown(page);
    await page.click('[data-device=lab-board]');
    const back = await waitFor(page, async () => {
      const i = await meterInfo(page);
      return i && i.cards.some((c) => c.state === 'number') ? i : null;
    }, 10000);
    record(G, 'W4 (D683): a reload keeps the meter view: kept in serial.tiles, the start page while no port is open, the meter with live cards once the lab board opens',
      k === true && !before2 && !!back && back.under === 'hidden', `kept ${k}; before a port ${before2}; after ${back ? `${back.cards.length} cards, "${back.head}"` : 'no meter'}`);
  } finally {
    await shut(context);
  }
}

/** Area `phone`: the meter at 390 px. */
export async function w4Phone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true, viewport: { width: 390, height: 844 } });
  try {
    await openLab(page);
    await labTiles(page);
    await page.click('[data-testid=serial-values-meter]');
    await page.waitForSelector('[data-testid=serial-meter-view]', { timeout: 8000 });
    await waitFor(page, async () => (await meterInfo(page))?.mf > 0, 3000);
    await page.waitForTimeout(300);
    const m = await meterInfo(page);
    const rate = m?.cards.find((c) => c.id === 'w4t');
    const headFits = await page.evaluate(() => [...document.querySelectorAll('[data-testid=serial-meter-view] button')].every((b) => b.getBoundingClientRect().right <= window.innerWidth + 0.5));
    await shot(page, 'w4-meter-390-light');
    await page.evaluate(() => (document.documentElement.dataset.dsTheme = 'dark'));
    await page.waitForTimeout(200);
    await shot(page, 'w4-meter-390-dark');
    await page.evaluate(() => (document.documentElement.dataset.dsTheme = 'light'));
    record(G, 'W4 (R41): at 390 px the meter fits the width, its head\'s buttons in view, the 25000000 card whole in type of 40 px or more, no card overflowing',
      !!rate && m.right <= m.vw && headFits && m.mf >= 40 && rate.whole && m.cards.every((c) => c.fits),
      m ? `${m.cols} column(s), ${m.mf} px in ${m.w}×${m.h} (right ${m.right} of ${m.vw}); head in view ${headFits}; rate whole ${rate?.whole}; fits ${m.cards.map((c) => (c.fits ? 'y' : 'n')).join('')}` : 'no meter');
    // a tap on a card opens Inspector › Tile over the meter, which stays
    await page.click('[data-testid=serial-meter] [data-testid=serial-tile][data-id=w4t]');
    const sheet = await waitFor(page, () => page.isVisible('[data-testid=serial-ti-name]'), 5000);
    await page.waitForTimeout(600); // the sheet's slide-in
    await shot(page, 'w4-meter-390-tile');
    record(G, 'W4 (R41): at 390 px a tap on a card opens Inspector › Tile in its sheet over the meter', !!sheet && (await shown(page)), `sheet ${!!sheet}, meter ${await shown(page)}`);
  } finally {
    await shut(context);
  }
}

/** Area `keys`: the key map names Esc for the meter view. */
export async function w4Keys(browser, base, bundle) {
  const G = 'keys';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
  try {
    await page.click('[data-testid=serial-keys-button]');
    await page.waitForSelector('[data-testid=serial-keys]', { timeout: 8000 });
    const text = await page.textContent('[data-testid=serial-keys]');
    record(G, 'W4 (D685): the key map lists Esc in the values\' meter view (back to the terminal and the values strip)', /In the values' meter view: back to the terminal/.test(text ?? ''), /meter view[^.]*/.exec(text ?? '')?.[0] ?? 'not listed');
  } finally {
    await shut(context);
  }
}
