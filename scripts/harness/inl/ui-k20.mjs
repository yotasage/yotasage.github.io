// Area `theoryfig` of npm run ui, step K20's part (BL477, BL482; docs/inl-dnl/notes-K20.md): printing the theory.
// On the tab at its top (few figures drawn, a topic folded), the browser's `beforeprint` opens every topic, asks for
// every figure (all twenty-one, K20b, drawn without a scroll) and switches to the light look, which `afterprint` gives back. "Print"
// and Ctrl+P first draw every figure and only then call window.print (stubbed here). Under print media the theory is
// alone on the paper (title bar, contents, Back and Print gone, the view not scrolling), saved as
// out/theory-print.pdf (A4) for a look. Then the Results figures' paragraphs (BL421) and the Print button in Light and
// Dark at 1000 px, English and Norwegian words on the button. Called by ui.mjs with its helpers.

import { readFileSync } from 'node:fs';
import { DRAWN_FIGS } from './check-theoryfig.mjs';
import { openTheory } from './ui-theory.mjs';

const VIEW = '[data-testid=inl-theory-view]';
const FIGS = () => {
  const f = [...document.querySelectorAll('#inl-theory figure[data-no]')];
  return { all: f.length, drawn: f.filter((x) => x.dataset.fig).length, open: document.querySelectorAll('#inl-theory details[data-topic][open]').length, theme: document.documentElement.dataset.dsTheme ?? '' };
};

export async function k20Print(browser, base, flags, h) {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== area theoryfig: printing the theory (K20: BL477, BL482)');
  const o = await openPage(browser, base, { viewport: { width: 1280, height: 800 } });
  const { page } = o;
  await page.evaluate(() => (document.documentElement.dataset.dsTheme = 'dark'));
  await openTheory(page);
  await page.waitForTimeout(400);
  await page.click(`${VIEW} details[data-topic=bits] > summary`);
  await page.waitForTimeout(300);
  const s0 = await page.evaluate(FIGS);
  const s1 = await page.evaluate((src) => {
    window.dispatchEvent(new Event('beforeprint'));
    // eslint-disable-next-line no-new-func
    return new Function(`return (${src})()`)();
  }, FIGS.toString());
  const all = await page.waitForFunction(() => {
    const f = [...document.querySelectorAll('#inl-theory figure[data-no]')];
    return f.length > 0 && f.every((x) => x.dataset.fig);
  }, null, { timeout: 15000 }).then(() => true, () => false);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const s2 = await page.evaluate(FIGS);
  ok(s0.drawn < s0.all && s0.open === 6 && s1.open === 7 && s1.theme === 'light' && all && s2.theme === 'dark',
    'beforeprint opens every topic, asks for every figure (all drawn without a scroll) and prints the light look; afterprint gives the dark look back (BL477, BL482)', JSON.stringify({ before: s0, onPrint: s1, allDrawn: all, after: s2 }));

  // "Print" and Ctrl+P on a fresh tab: every figure drawn before window.print is called.
  const p = await openPage(browser, base, { viewport: { width: 1280, height: 800 } });
  await openTheory(p.page);
  await p.page.evaluate((src) => {
    const figs = new Function(`return (${src})()`);
    window.__printed = [];
    window.print = () => window.__printed.push(figs());
  }, FIGS.toString());
  const f0 = await p.page.evaluate(FIGS);
  await p.page.click('[data-testid=inl-theory-print]');
  await p.page.waitForFunction(() => window.__printed.length > 0, null, { timeout: 20000 }).catch(() => {});
  await p.page.focus('#inl-theory-title').catch(() => {});
  await p.page.keyboard.press('Control+P');
  await p.page.waitForFunction(() => window.__printed.length > 1, null, { timeout: 10000 }).catch(() => {});
  const printed = await p.page.evaluate(() => window.__printed);
  ok(f0.drawn < f0.all && printed.length === 2 && printed.every((q) => q.drawn === q.all && q.all === DRAWN_FIGS.length && q.open === 7),
    '"Print" and Ctrl+P draw every figure and open every topic before the browser prints (BL482)', JSON.stringify({ first: f0, printed }));
  await p.context.close();

  // Under print media: the theory alone, on paper as a PDF.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  const pm = await page.evaluate(() => {
    const shown = (sel) => {
      const e = document.querySelector(sel);
      return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
    };
    const view = document.querySelector('[data-testid=inl-theory-view]');
    return {
      titleBar: shown('[data-testid=inl-title-bar]'), toc: shown('[data-testid=inl-theory-toc]'), back: shown('[data-testid=inl-theory-back]'), print: shown('[data-testid=inl-theory-print]'),
      analyser: shown('[data-testid=inl-analyser]'), title: shown('#inl-theory-title'), refs: shown('[data-testid=inl-theory-refs]'),
      view: view ? { position: getComputedStyle(view).position, overflow: getComputedStyle(view).overflowY } : null,
      height: document.documentElement.scrollHeight,
    };
  });
  const pdf = join(OUT, 'theory-print.pdf');
  await page.pdf({ path: pdf, format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm', left: '14mm', right: '14mm' } });
  const bytes = readFileSync(pdf);
  const pages = (bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  await page.emulateMedia({ media: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  ok(!pm.titleBar && !pm.toc && !pm.back && !pm.print && !pm.analyser && pm.title && pm.refs && pm.view?.position === 'static' && pm.view.overflow === 'visible' && pages >= 8,
    `printed, the theory is alone on the paper (no title bar, contents, Back, Print or analyser; the view does not scroll): ${pages} A4 pages in out/theory-print.pdf (BL477)`, JSON.stringify({ ...pm, pages, kB: Math.round(bytes.length / 1024) }));
  await o.context.close();

  // BL421 and the Print button in Light and Dark (≤ 1000 px), the button's words in English and Norwegian.
  const words = {};
  for (const theme of ['light', 'dark']) {
    const q = await openPage(browser, base, { viewport: { width: 1000, height: 760 } }, '#inl-theory-lines-dnl');
    await q.page.evaluate((t) => (document.documentElement.dataset.dsTheme = t), theme);
    await openTheory(q.page).catch(() => {});
    await q.page.waitForTimeout(800);
    await q.page.screenshot({ path: join(OUT, `k20-parts-${theme}.png`) });
    if (theme === 'light') {
      words.en = await q.page.locator('[data-testid=inl-theory-print]').innerText();
      await q.page.click('[data-testid=inl-lang]');
      await q.page.waitForTimeout(400);
      words.nb = await q.page.locator('[data-testid=inl-theory-print]').innerText();
      await q.page.evaluate(() => (document.querySelector('[data-testid=inl-theory-view]').scrollTop = 0));
      await q.page.waitForTimeout(300);
      await q.page.screenshot({ path: join(OUT, 'k20-print-button-nb.png') });
    }
    await q.context.close();
  }
  ok(words.en === 'Print' && words.nb === 'Skriv ut', 'the Print button in English and Norwegian; shots k20-parts-light.png, k20-parts-dark.png, k20-print-button-nb.png', JSON.stringify(words));
}
