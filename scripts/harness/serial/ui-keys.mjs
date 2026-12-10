// Area `keys` of the serial monitor's `npm run ui` (S6d2): the key map (S6r finding 5: `?` and the title bar's Keys open
// it, Escape closes it with the focus back where it was, in English and Norwegian, its text and focus rings readable
// in Light, Dark and High Contrast; `?` in the send bar still types and in Type in terminal goes to the device), the
// colour rules and macros in the Inspector (finding 6: their one home, with undo, also in the phone's Inspector sheet),
// and the status line on a live port at 1024 px (seen as "closed · 0 lines" by S6c2).
import { record } from './lib.mjs';
import { worstContrast } from './ui-logs.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'keys';
const LAB = 'dev-lab-board';

async function openLab(page) {
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.click('[data-device=lab-board]');
  return waitFor(page, () => page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, LAB), 20000);
}

const focusId = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a?.dataset?.testid ?? a?.tagName ?? '';
});
const mapOpen = (page) => page.evaluate(() => !!document.querySelector('[data-testid=serial-keys]'));

/** The key map's rows and groups, and whether the focus is inside it. */
const mapInfo = (page) => page.evaluate(() => {
  const d = document.querySelector('[data-testid=serial-keys]');
  return d ? { groups: d.querySelectorAll('section').length, rows: d.querySelectorAll('[data-key-id]').length, inside: d.contains(document.activeElement), title: d.querySelector('h2')?.textContent ?? '', text: d.textContent } : null;
});

/**
 * Each Tab stop in the key map: a visible ring (outline or box shadow, ≥ 2 px) whose colour stands ≥ 3:1 against the
 * dialog's background (WCAG 2.4.11/1.4.11). Returns [{ id, width, ratio }].
 */
async function rings(page) {
  const out = [];
  // the map takes the focus on its close button; Tab from there, so :focus-visible is the keyboard's
  await page.keyboard.press('Tab');
  for (let i = 0; i < 3; i++) {
    const r = await page.evaluate(() => {
      const parse = (c) => {
        const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(c);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
      };
      const lum = ([r, g, b]) => [r, g, b].map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      }).reduce((s, v, k) => s + v * [0.2126, 0.7152, 0.0722][k], 0);
      const el = document.activeElement;
      const d = document.querySelector('[data-testid=serial-keys] > div, [data-testid=serial-keys]');
      if (!el || !d) return null;
      const cs = getComputedStyle(el);
      const width = cs.outlineStyle !== 'none' ? parseFloat(cs.outlineWidth) : 0;
      const ring = parse(cs.outlineColor);
      const bg = parse(getComputedStyle(document.querySelector('[data-testid=serial-keys]')).backgroundColor);
      const [a, b] = ring && bg ? [lum(ring), lum(bg)].sort((x, y) => y - x) : [0, 0];
      return { id: el.dataset.testid ?? el.getAttribute('role') ?? el.tagName, width, ratio: (a + 0.05) / (b + 0.05) };
    });
    if (r) out.push(r);
    await page.keyboard.press('Tab');
  }
  return out;
}

/** The status line's port chip and lines against the mirror, every 100 ms for `ms`. */
async function statusTrace(page, ms) {
  const out = [];
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    out.push(await page.evaluate(([i, t0]) => {
      const m = window.__serial?.client?.mirrors.get(i);
      return {
        t: Date.now() - t0,
        chip: document.querySelector('[data-testid=serial-status-port] > span:last-child')?.textContent ?? '',
        lines: document.querySelector('[data-testid=serial-status-lines]')?.textContent ?? '',
        state: m?.state.kind ?? 'none',
        size: m?.size ?? -1,
      };
    }, [LAB, t0]));
    await page.waitForTimeout(100);
  }
  return out;
}

export async function runKeys(browser, base, bundle) {
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
    try {
      await openLab(page);
      // 1. `?` in the terminal opens the key map; Escape closes it and the focus goes back to the terminal.
      await page.locator('[data-testid=serial-scroller]').focus();
      const sendBefore = await page.inputValue('[data-testid=serial-send-field]');
      await page.keyboard.press('?');
      await waitFor(page, () => mapOpen(page), 5000);
      const info = await mapInfo(page);
      const sendAfter = await page.inputValue('[data-testid=serial-send-field]');
      await shot(page, 'keys-1440-light');
      await page.keyboard.press('Escape');
      await waitFor(page, async () => !(await mapOpen(page)), 3000);
      const back = await focusId(page);
      record(G, '? in the terminal opens the key map (7 groups, every key), Escape closes it, the focus back in the terminal',
        !!info && info.groups === 7 && info.rows >= 40 && info.inside && sendAfter === sendBefore && back === 'serial-scroller',
        `${info?.groups} groups, ${info?.rows} keys, focus inside ${info?.inside}; send field "${sendAfter}"; focus after ${back}`);

      // 2. The title bar's Keys button; × and Escape give the focus back to it.
      await page.click('[data-testid=serial-keys-button]');
      await waitFor(page, () => mapOpen(page), 5000);
      const exp = await page.getAttribute('[data-testid=serial-keys-button]', 'aria-expanded');
      await page.keyboard.press('Escape');
      await waitFor(page, async () => !(await mapOpen(page)), 3000);
      const back2 = await focusId(page);
      await page.click('[data-testid=serial-keys-button]');
      await waitFor(page, () => mapOpen(page), 5000);
      await page.click('[data-testid=serial-keys-close]');
      const closedX = !(await mapOpen(page));
      record(G, "the title bar's Keys opens it (aria-expanded), Escape and × close it, the focus back on Keys",
        exp === 'true' && back2 === 'serial-keys-button' && closedX && (await focusId(page)) === 'serial-keys-button', `expanded ${exp}; after Escape ${back2}; × closed ${closedX}`);

      // 3. `?` in the send bar types; in Type in terminal it goes to the device, not to the map.
      await page.fill('[data-testid=serial-send-field]', '');
      await page.focus('[data-testid=serial-send-field]');
      await page.keyboard.type('help?');
      const typed = await page.inputValue('[data-testid=serial-send-field]');
      const noMap = !(await mapOpen(page));
      await page.fill('[data-testid=serial-send-field]', '');
      await page.click('[data-testid=serial-type]');
      await page.locator('[data-testid=serial-scroller]').focus();
      const sent0 = await page.evaluate((i) => window.__serial.client.mirrors.get(i)?.counters?.txBytes ?? null, LAB);
      await page.keyboard.press('?');
      await page.waitForTimeout(300);
      const noMap2 = !(await mapOpen(page));
      const sent1 = await page.evaluate((i) => window.__serial.client.mirrors.get(i)?.counters?.txBytes ?? null, LAB);
      await page.keyboard.press('Control+]');
      record(G, '? in the send bar types "?"; in Type in terminal it goes to the device, no key map',
        typed === 'help?' && noMap && noMap2 && (sent0 === null || sent1 > sent0), `field "${typed}"; map ${!noMap}/${!noMap2}; bytes sent ${sent0} → ${sent1}`);

      // 4. Contrast and focus rings in Light, Dark and High Contrast.
      const res = [];
      for (const th of ['light', 'dark', 'hc']) {
        await page.click(`[data-testid=serial-theme-${th}]`);
        await page.click('[data-testid=serial-keys-button]');
        await waitFor(page, () => mapOpen(page), 5000);
        await page.waitForTimeout(150);
        const c = await worstContrast(page, '[data-testid=serial-keys] h2, [data-testid=serial-keys] p, [data-testid=serial-keys] h3, [data-testid=serial-keys] dt, [data-testid=serial-keys] kbd, [data-testid=serial-keys-close]');
        const r = await rings(page);
        await shot(page, `keys-1440-${th}`);
        await page.keyboard.press('Escape');
        res.push({ th, c, r });
      }
      await page.click('[data-testid=serial-theme-light]');
      record(G, 'the key map: text ≥ 4.5:1 and a ≥ 2 px focus ring ≥ 3:1 on every Tab stop, in Light, Dark and High Contrast',
        res.every((x) => x.c.worst >= 4.5 && x.r.length >= 2 && x.r.every((g) => g.width >= 2 && g.ratio >= 3)),
        res.map((x) => `${x.th} text ${x.c.worst.toFixed(2)} ("${x.c.at}"), rings ${x.r.map((g) => `${g.id} ${g.width}px ${g.ratio.toFixed(1)}`).join(', ')}`).join('; '));

      // 5. Norwegian: the same map in Norwegian words.
      await page.click('[data-testid=serial-lang]');
      await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-keys-button]', 'title')) === 'Tastekart (?)', 5000);
      await page.locator('[data-testid=serial-scroller]').focus();
      await page.keyboard.press('?');
      // the map's Norwegian words come with its part (D320); wait for them as a visitor would
      await waitFor(page, async () => (await mapInfo(page))?.title === 'Taster', 5000);
      const nb = await mapInfo(page);
      await shot(page, 'keys-1440-nb');
      await page.keyboard.press('Escape');
      await page.click('[data-testid=serial-lang]');
      record(G, 'in Norwegian the key map says "Taster" with Norwegian words (Mellomrom, I sendefeltet)',
        nb?.title === 'Taster' && /Mellomrom/.test(nb.text) && /I sendefeltet/.test(nb.text) && nb.rows === info?.rows, `title "${nb?.title}", ${nb?.rows} keys`);

      // 6. Colours opens Inspector › Colour rules (no popover); a rule added there, undone and redone.
      await page.click('[data-testid=serial-tb-colours]');
      const rules = await waitFor(page, () => page.evaluate(() => !!document.querySelector('#serial-right-pane [data-testid=serial-rules]')), 5000);
      const pressed = await page.getAttribute('[data-testid=serial-tb-colours]', 'aria-expanded');
      const n0 = await page.locator('[data-testid=serial-rule]').count();
      await page.click('[data-testid=serial-rule-add]');
      await page.locator('[data-testid=serial-rule-text]').last().fill('Sensor');
      await page.locator('[data-testid=serial-rule-text]').last().blur();
      const n1 = await page.locator('[data-testid=serial-rule]').count();
      await shot(page, 'keys-rules-1440');
      const pops = await page.evaluate(() => document.querySelectorAll('[data-testid=serial-rules]').length);
      // the new rule and its text: one or two undo entries (a change right after the add joins it)
      let undos = 0;
      while ((await page.locator('[data-testid=serial-rule]').count()) > n0 && undos < 3) {
        await page.click('[data-testid=serial-undo]');
        undos++;
      }
      const n2 = await page.locator('[data-testid=serial-rule]').count();
      for (let k = 0; k < undos; k++) await page.click('[data-testid=serial-redo]');
      const txt = await page.locator('[data-testid=serial-rule-text]').last().inputValue();
      await page.keyboard.press('Escape');
      const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=serial-rules]')), 3000);
      record(G, 'Colours opens Inspector › Colour rules (one home); a rule added there, undo takes it away, redo brings it back; Escape closes it',
        !!rules && pressed === 'true' && pops === 1 && n1 === n0 + 1 && undos <= 2 && n2 === n0 && txt === 'Sensor' && !!gone, `in the Inspector ${!!rules}, expanded ${pressed}, ${pops} home; rules ${n0} → ${n1} → ${n2} after ${undos} undos → "${txt}"; closed ${!!gone}`);

      // 7. The macro row's `+` and a right-click open Inspector › Macro; its edits undo.
      const m0 = await page.locator('[data-testid=serial-macro]').count();
      await page.click('[data-testid=serial-macro-add]');
      const mac = await waitFor(page, () => page.evaluate(() => !!document.querySelector('#serial-right-pane [data-testid=serial-macro-editor]')), 5000);
      const nameFocus = await focusId(page);
      await page.fill('[data-testid=serial-macro-name]', 'temp');
      await page.fill('[data-testid=serial-macro-text]', 'status');
      await page.locator('[data-testid=serial-macro-text]').blur();
      await page.click('[data-testid=serial-macro-editor-close]');
      const back3 = await focusId(page);
      const label = await page.locator('[data-testid=serial-macro]').last().textContent();
      await page.locator('[data-testid=serial-macro]').last().click({ button: 'right' });
      const mac2 = await waitFor(page, () => page.evaluate(() => document.querySelector('#serial-right-pane [data-testid=serial-macro-name]')?.value ?? false), 5000);
      await shot(page, 'keys-macro-1440');
      await page.keyboard.press('Escape');
      let u = 0;
      while ((await page.locator('[data-testid=serial-macro]').count()) > m0 && u < 6) {
        await page.click('[data-testid=serial-undo]');
        u++;
      }
      const m1 = await page.locator('[data-testid=serial-macro]').count();
      record(G, "the macro row's + and right-click open Inspector › Macro (name field focused), × gives the focus back to +; undo takes the macro away",
        !!mac && nameFocus === 'serial-macro-name' && back3 === 'serial-macro-add' && /temp/.test(label ?? '') && mac2 === 'temp' && m1 === m0,
        `opened ${!!mac}, focus ${nameFocus}, after × ${back3}; "${label?.trim()}"; right-click → "${mac2}"; ${m0} macros → ${m1} after ${u} undos`);
    } finally {
      await context.close();
    }
  }

  // 8. The phone's Inspector sheet shows the colour rules and a macro.
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
    try {
      await openLab(page);
      await page.locator('[data-testid=serial-tb-colours]').scrollIntoViewIfNeeded();
      await page.click('[data-testid=serial-tb-colours]');
      const sheet = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')) === 'right' && page.evaluate(() => {
        const r = document.querySelector('[data-testid=serial-rules]')?.getBoundingClientRect();
        return r && r.width > 0 ? { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) } : false;
      }), 5000);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      await page.waitForTimeout(600);
      await shot(page, 'keys-rules-phone');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.click('[data-testid=serial-rules-close]').catch(() => undefined);
      await page.waitForTimeout(200);
      if ((await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')) === 'right') await page.click('[data-testid=serial-sheet-close-right]').catch(() => undefined);
      await page.locator('[data-testid=serial-macro-add]').scrollIntoViewIfNeeded();
      await page.click('[data-testid=serial-macro-add]');
      const msheet = await waitFor(page, async () => (await page.getAttribute('[data-testid=serial-shell]', 'data-sheet')) === 'right' && page.evaluate(() => {
        const r = document.querySelector('[data-testid=serial-macro-editor]')?.getBoundingClientRect();
        return r && r.width > 0 ? { left: Math.round(r.left), right: Math.round(r.right) } : false;
      }), 5000);
      await page.waitForTimeout(600);
      await shot(page, 'keys-macro-phone');
      record(G, "390 px: Colours and the macro row's + open the Inspector's sheet with the colour rules and the macro, within the width",
        !!sheet && sheet.left >= 0 && sheet.right <= 390 && !!msheet && msheet.right <= 390 && sw <= 390, `rules ${JSON.stringify(sheet)}, macro ${JSON.stringify(msheet)}, page ${sw}`);
    } finally {
      await context.close();
    }
  }

  // 9. The status line on a live port at 1024 px (S6c2's screenshot: "closed · 0 lines" while the port was live): from
  // the moment the port opens, the chip says "open" within 300 ms (D324: a state change reads the mirror at once) and
  // the lines kept within a read (500 ms) and a batch.
  for (const how of ['opened at 1024', 'opened at 1440, then 1024 (S6c2 steps)']) {
    const wide = how.includes('1440');
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: wide ? { width: 1440, height: 900 } : { width: 1024, height: 768 } });
    try {
      await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
      await page.click('[data-device=lab-board]');
      if (wide) {
        await waitFor(page, async () => (await page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) > 5, LAB)), 8000);
        await page.setViewportSize({ width: 1024, height: 768 });
        await page.waitForTimeout(300);
        await page.click('[data-testid=serial-tb-find]');
        await page.fill('[data-testid=serial-find-field]', 'T1');
        await page.click('[data-testid=serial-status-port]');
      }
      const tr = await statusTrace(page, 3000);
      await shot(page, `keys-status-1024-${wide ? 'resized' : 'fresh'}`);
      const t1 = tr.find((x) => x.state === 'open')?.t ?? (wide ? 0 : Infinity);
      const bad = tr.filter((x) => x.state === 'open' && ((x.t >= t1 + 300 && x.chip !== 'open') || (x.t >= t1 + 700 && Math.abs(Number(x.lines.replace(/\D/g, '')) - x.size) > 30)));
      const firstOk = tr.find((x) => x.chip === 'open')?.t;
      record(G, `1024 px, ${how}: the status line says "open" within 300 ms of the port opening and the lines kept`,
        tr.length > 10 && bad.length === 0 && t1 !== Infinity, `${tr.length} reads, ${bad.length} wrong; port open at ${t1} ms, chip "open" at ${firstOk} ms; last "${tr.at(-1)?.chip}" · "${tr.at(-1)?.lines}" (mirror ${tr.at(-1)?.state}, ${tr.at(-1)?.size})`);
    } finally {
      await context.close();
    }
  }
}
