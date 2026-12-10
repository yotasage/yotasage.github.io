// Area `offline` (S5d1): a browser without Web Serial (Firefox below 151, Safari, phones; here Edge with
// `navigator.serial` taken away). The start screen says why a port cannot be opened and which browsers can, where
// Connect would be; Port ▾ keeps Connect disabled with the short note; the Ports panel says it in Connect's place;
// the examples open and stream as anywhere; the same at 390 px and in Norwegian.

import { record } from './lib.mjs';
import { drawnRows, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'offline';

export async function runOffline(browser, base, bundle) {
  {
    const { context, page } = await openArea(browser, base, G, { serial: false, bundle });
    try {
      await page.waitForSelector('[data-testid=serial-no-serial]', { timeout: 15000 });
      const msg = (await page.textContent('[data-testid=serial-no-serial]')) ?? '';
      const noBtn = (await page.locator('[data-testid=serial-start-connect]').count()) === 0;
      const cards = await page.locator('[data-testid=serial-start-examples] button').count();
      record(G, 'the start screen says why and which browsers have Web Serial, in Connect\'s place; the examples are offered',
        noBtn && /Web Serial/.test(msg) && /151/.test(msg) && /Safari/.test(msg) && cards === 7, `"${msg.slice(0, 120)}…"; ${cards} examples`);
      await shot(page, 'offline-1440-start-light');

      await page.click('[data-device=gps-receiver]');
      const ok = await waitFor(page, async () => (await drawnRows(page)).some((r) => r.text.startsWith('$GP')), 8000);
      const m = await mirrorOf(page, 'dev-gps-receiver');
      record(G, 'an example opens and streams without Web Serial', !!ok && m?.state === 'open', `${m?.size ?? 0} lines, ${m?.state}`);

      await page.click('[data-testid=serial-port-menu]');
      await page.waitForSelector('[data-testid=serial-menu-connect]', { timeout: 3000 });
      const dis = await page.$eval('[data-testid=serial-menu-connect]', (b) => b.disabled || b.getAttribute('aria-disabled') === 'true');
      const note = (await page.textContent('[data-testid=serial-menu-no-serial]').catch(() => '')) ?? '';
      record(G, 'Port ▾: Connect is disabled with the note beside it; the examples are there', dis && /Web Serial/.test(note) && (await page.locator('[data-testid^=serial-menu-dev-]').count()) === 7, `disabled ${dis}; "${note}"`);
      await page.keyboard.press('Escape');

      const shown = await page.isVisible('[data-testid=serial-ports]');
      if (!shown) await page.click('[data-testid=serial-toggle-left]');
      await page.waitForSelector('[data-testid=serial-ports]', { timeout: 3000 });
      const pn = (await page.locator('[data-testid=serial-ports-connect], [data-testid=serial-ports-connect-empty]').count()) === 0;
      // the note is in the empty list; with an example open the list shows the example instead
      const listed = await page.locator('[data-testid=serial-ports] li').count();
      record(G, 'the Ports panel has no Connect without Web Serial and lists the example', pn && listed >= 1, `connect buttons ${!pn ? 'shown' : 'none'}; ${listed} listed`);
      await page.click('[data-testid=serial-port-close]').catch(() => undefined);
      const empty = await waitFor(page, () => page.isVisible('[data-testid=serial-ports-no-serial]'), 3000);
      record(G, 'the empty Ports panel says it in Connect\'s place', !!empty, empty ? (await page.textContent('[data-testid=serial-ports-no-serial]')) ?? '' : 'no note');
    } finally {
      await context.close();
    }
  }

  // 390 px and Norwegian.
  {
    const { context, page } = await openArea(browser, base, G, { serial: false, bundle, viewport: { width: 390, height: 844 } });
    try {
      await page.waitForSelector('[data-testid=serial-no-serial]', { timeout: 15000 });
      const box = await page.locator('[data-testid=serial-no-serial]').boundingBox();
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      await shot(page, 'offline-390-start-light');
      await page.click('[data-device=weather-station]');
      const ok = await waitFor(page, async () => (await drawnRows(page)).some((r) => /^temp=/.test(r.text)), 8000);
      record(G, '390 px: the note within the width, no sideways scroll, an example streams', !!box && box.x >= 0 && box.x + box.width <= 390 && sw <= 390 && !!ok,
        `note ${box ? `${Math.round(box.x)}–${Math.round(box.x + box.width)}` : '?'}; page ${sw}; streams ${!!ok}`);
      // Examples gives way in the title bar below 768 px (S6c2, D302), so the start screen comes back by its handler
      // (S6b: the row had clicked the hidden button since S6c2)
      await page.evaluate(() => document.querySelector('[data-testid=serial-examples-button]').click());
      await page.waitForSelector('[data-testid=serial-no-serial]', { timeout: 5000 });
      await page.click('[data-testid=serial-lang]');
      const nb = await waitFor(page, async () => /nettleseren har ikke Web Serial/.test((await page.textContent('[data-testid=serial-no-serial]').catch(() => '')) ?? ''), 4000);
      record(G, 'the note in Norwegian', !!nb, nb ? 'Norwegian' : 'still English');
      await page.click('[data-testid=serial-lang]');
    } finally {
      await context.close();
    }
  }
}
