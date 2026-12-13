// Area `start` (S5a1): the start screen's cards, an example opening and streaming, "Connect a port" through the fake
// Web Serial in the worker, the browser without Web Serial (a calm note, the examples still work), and Norwegian words.
// Each part picks the language it starts in (S6a); the last part reads the start screen in Norwegian from the first
// paint on, with and without Web Serial.

import { record } from './lib.mjs';
import { drawnRows, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'start';
const NAMES = ['Lab board with a temperature sensor', 'Weather station', 'GPS receiver', 'Booting gadget', 'Command console', 'Flaky sensor', 'Fire hose'];
const NAMES_NB = ['Laboratoriekort med temperaturføler', 'Værstasjon', 'GPS-mottaker', 'Dings som starter opp', 'Kommandokonsoll', 'Ustabil føler', 'Brannslange'];
/** The start screen's own words in Norwegian (lib/ui/i18n/serialNb.ts) and the English they replace. */
const START_NB = ['Prøv et eksempel', 'Koble til en port', 'Nettleseren viser portene du kan velge mellom.', 'Ingenting du mottar eller logger, forlater denne enheten.', 'simulert'];
const START_EN = ['Try an example', 'Connect a port', 'The browser lists the ports you can choose from.', 'Nothing you receive or log leaves this device.', 'simulated'];
const cardNames = (page) => page.$$eval('[data-testid=serial-start-examples] button', (b) => b.map((x) => x.querySelector('span span')?.textContent ?? ''));

export async function runStart(browser, base, bundle) {
  // 1. The cards and the connect button.
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
    try {
      await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
      const cards = await cardNames(page);
      record(G, 'seven example cards', cards.length === 7 && NAMES.every((n, i) => cards[i] === n), cards.join(' | '));
      const connect = await page.locator('[data-testid=serial-start-connect]').isVisible();
      record(G, '"Connect a port" shown with Web Serial', connect, connect ? 'shown' : 'missing');
      await shot(page, 'start-1440-light');

      // 2. An example opens and streams.
      const t0 = Date.now();
      await page.click('[data-device=lab-board]');
      await page.waitForSelector('[data-testid=serial-start]', { state: 'detached', timeout: 5000 });
      const rows = await waitFor(page, async () => {
        const r = await drawnRows(page);
        return r.filter((x) => /T1 \d+\.\d+ C/.test(x.text)).length >= 2 ? r : null;
      }, 8000);
      const m = await mirrorOf(page, 'dev-lab-board');
      record(G, 'lab board example streams', !!rows && m?.state === 'open', rows ? `${m.size} lines in ${((Date.now() - t0) / 1000).toFixed(1)} s, status lines drawn: ${rows.filter((x) => /T1 /.test(x.text)).length}` : `no status lines (${JSON.stringify(m)})`);
      const focus = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      record(G, 'focus moves to the terminal', focus === 'serial-scroller', String(focus));

      // 3. The start screen again from the terminal's × (W6, D700; the title bar's Start until then), and back.
      await page.click('[data-testid=serial-term-close]');
      const again = await page.locator('[data-testid=serial-start]').isVisible();
      await page.keyboard.press('Escape');
      const gone = await waitFor(page, async () => !(await page.locator('[data-testid=serial-start]').count()), 2000);
      record(G, 'the terminal’s × shows the start screen, Escape goes back', again && !!gone, `${again} / ${!!gone}`);

      // 4. Connect a port: the fake's GPS receiver (slot 2) through requestPort, opened in the worker.
      await page.evaluate(() => window.__fakeSerial.choose(2));
      await page.click('[data-testid=serial-port-menu]');
      await page.click('[data-testid=serial-menu-connect]');
      const port = await waitFor(page, async () => {
        const src = await page.evaluate(() => window.__serial.sources().find((s) => s.kind === 'port') ?? null);
        if (!src) return null;
        const mm = await mirrorOf(page, src.id);
        const r = await drawnRows(page);
        return mm && mm.state === 'open' && r.some((x) => x.text.startsWith('$GP')) ? { src, mm } : null;
      }, 10000);
      const tabs = await page.locator('[data-testid=serial-tab]').count();
      record(G, 'Connect a port opens the chosen port in the worker', !!port && tabs === 2, port ? `${port.src.name}: ${port.mm.size} lines, ${tabs} tabs` : `not open (${tabs} tabs)`);
    } finally {
      await context.close();
    }
  }

  // 5. No Web Serial: one calm sentence; the examples work the same.
  {
    const { context, page } = await openArea(browser, base, G, { serial: false, bundle, lang: 'en' });
    try {
      await page.waitForSelector('[data-testid=serial-no-serial]', { timeout: 15000 });
      const noBtn = (await page.locator('[data-testid=serial-start-connect]').count()) === 0;
      record(G, 'without Web Serial: the note in place of the button', noBtn, (await page.textContent('[data-testid=serial-no-serial]')).slice(0, 80));
      await page.click('[data-device=weather-station]');
      const ok = await waitFor(page, async () => (await drawnRows(page)).some((r) => /^temp=/.test(r.text)), 8000);
      record(G, 'without Web Serial: an example streams', !!ok, ok ? 'weather lines drawn' : 'nothing drawn');
    } finally {
      await context.close();
    }
  }

  // 6. Norwegian at run time: an English page switches with the language button.
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en' });
    try {
      await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
      await page.click('[data-testid=serial-lang]');
      const nb = await waitFor(page, async () => (await page.textContent('[data-testid=serial-start]')).includes('Prøv et eksempel'), 4000);
      record(G, 'Norwegian words', !!nb, nb ? 'Prøv et eksempel' : 'still English');
    } finally {
      await context.close();
    }
  }

  // 7. A page opened in Norwegian (S6a): the start screen's words, the cards and the no-Web-Serial note in Norwegian,
  // no English left, and the language button back to English.
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'nb' });
    try {
      await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
      const text = await waitFor(page, async () => {
        const t = (await page.textContent('[data-testid=serial-start]')) ?? '';
        return t.includes('Prøv et eksempel') ? t : null;
      }, 4000);
      const cards = await cardNames(page);
      const lang = await page.evaluate(() => document.documentElement.lang);
      const missing = START_NB.filter((w) => !(text || '').includes(w));
      const english = START_EN.filter((w) => (text || '').includes(w));
      const okCards = cards.length === 7 && NAMES_NB.every((n, i) => cards[i] === n);
      record(G, 'opened in Norwegian: the start screen\'s words and the seven cards', !!text && lang === 'nb' && !missing.length && !english.length && okCards,
        `lang ${lang}; missing ${missing.length ? missing.join(' | ') : 'none'}; English ${english.length ? english.join(' | ') : 'none'}; cards ${cards.join(' | ')}`);
      await shot(page, 'start-1440-nb');
      await page.click('[data-testid=serial-lang]');
      const en = await waitFor(page, async () => (await page.textContent('[data-testid=serial-start]')).includes('Try an example'), 4000);
      record(G, 'opened in Norwegian: the language button switches to English', !!en, en ? 'Try an example' : 'still Norwegian');
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await openArea(browser, base, G, { serial: false, bundle, lang: 'nb' });
    try {
      await page.waitForSelector('[data-testid=serial-no-serial]', { timeout: 15000 });
      const note = await waitFor(page, async () => {
        const t = (await page.textContent('[data-testid=serial-no-serial]')) ?? '';
        return t.includes('Web Serial') && t.includes('nettleseren') ? t : null;
      }, 4000);
      record(G, 'opened in Norwegian without Web Serial: the note in Norwegian', !!note, (note || (await page.textContent('[data-testid=serial-no-serial]')) || '').slice(0, 90));
    } finally {
      await context.close();
    }
  }
}
