// V6a's rows (feedback-2.md "The Guide and figures", R28; D630–D634; docs/serial-monitor/notes-V6a.md): area `guide`
// (the chapter Captures, tiles and logs in the contents list; F2 the lab board's steps with what each leaves, 31.25 at
// the end; F5 the six pieces of the lab board's regex; F3 and F4 the files' lines as the engine writes them; the
// builder's ? lands on the chapter's steps; every control the chapter names is on the page with that name; the
// chapter in Norwegian; shots at 1280 px in Light and Dark) and `phone` (390 px: the figures fit with no sideways
// scroll, shots in Light and Dark).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { record } from './lib.mjs';
import { mirrorOf, openArea, SHOTS, waitFor } from './ui-lib.mjs';

const VIEW = '[data-testid=serial-view-guide]';
const SEC = `${VIEW} [data-testid=serial-guide-section][data-section=captures]`;
const TILE = '[data-testid=serial-tile][data-kind=value]';
const REGEX = String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`;
const PIECES = ['T1 ', String.raw`(?<temp>-?\d+(?:\.\d+)?)`, '-?', String.raw`\d+`, String.raw`(?:\.\d+)?`, ' C'];

async function shut(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
  await context.close();
}

/** Shots of the chapter, one per screen down its length, at most 1000 px wide. */
async function chapterShots(page, name, n = 4) {
  mkdirSync(SHOTS, { recursive: true });
  const { width, height } = page.viewportSize();
  await page.evaluate(() => {
    const v = document.querySelector('[data-testid=serial-view-guide]');
    const h = document.getElementById('serial-guide-captures-h');
    v.scrollTop += h.getBoundingClientRect().top - v.getBoundingClientRect().top - 8;
  });
  for (let i = 0; i < n; i++) {
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(SHOTS, `${name}-${i + 1}.png`), clip: { x: 0, y: 0, width: Math.min(width, 1000), height } });
    await page.evaluate(() => { const v = document.querySelector('[data-testid=serial-view-guide]'); v.scrollTop += v.clientHeight - 80; });
  }
}

async function toGuide(page) {
  await page.click('[data-testid=serial-ws-guide]');
  await page.waitForSelector(`${SEC} [data-testid=serial-guide-fig-regex]`, { timeout: 15000 });
}

/** The figures' text as the harness reads it. */
const figures = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  return {
    line: q('[data-testid=serial-guide-f2-line]')?.textContent ?? '',
    mark: q('[data-testid=serial-guide-f2-line] mark')?.textContent ?? '',
    steps: all('[data-testid=serial-guide-f2-step]').map((e) => ({ what: e.children[1]?.textContent ?? '', left: e.querySelector('[data-testid=serial-guide-f2-left]')?.textContent ?? '', ok: e.hasAttribute('data-ok') })),
    value: q('[data-testid=serial-guide-f2-value]')?.textContent ?? '',
    regex: q('[data-testid=serial-guide-f5-regex]')?.textContent ?? '',
    pieces: all('[data-testid=serial-guide-f5-piece]').map((e) => ({ src: e.querySelector('code')?.textContent ?? '', text: e.querySelector('span')?.textContent ?? '' })),
    files: all('[data-testid=serial-guide-file]').map((e) => ({ format: e.dataset.format, lines: [...e.children].map((c) => c.textContent) })),
    tile: q('[data-testid=serial-guide-f3-tile]')?.textContent ?? '',
    alts: all('[data-testid^=serial-guide-fig-]').map((e) => e.getAttribute('aria-label') ?? ''),
    keys: /serialGuide\.|serialCapture\./.test(q('[data-testid=serial-view-guide]')?.textContent ?? ''),
  };
});

/** Area `guide`. */
export async function v6aGuide(browser, base, bundle) {
  const G = 'guide';
  // --- English, 1280 px, the lab board's example open -------------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', examples: true, viewport: { width: 1280, height: 860 } });
    try {
      await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
      await page.click('[data-device=lab-board]');
      await waitFor(page, async () => (await mirrorOf(page, 'dev-lab-board'))?.state === 'open', 8000);
      await page.waitForSelector(TILE, { timeout: 10000 });

      // the builder's ? (on the Monitor, Inspector › Capture) opens the Guide at the chapter's steps
      await page.click(TILE);
      await page.click('[data-testid=serial-ti-logger]');
      await page.waitForSelector('[data-testid=serial-capture-builder] [data-testid=serial-cb-help]', { timeout: 8000 });
      await page.click('[data-testid=serial-cb-help] >> nth=0');
      const landed = await waitFor(page, () => page.evaluate(() => {
        const v = document.querySelector('[data-testid=serial-view-guide]');
        const h = document.getElementById('serial-guide-captures-steps');
        if (!v || !h || document.activeElement !== h) return null;
        const top = Math.round(h.getBoundingClientRect().top - v.getBoundingClientRect().top);
        return { top, inChapter: !!h.closest('[data-section=captures]'), text: h.textContent };
      }), 8000);
      record(G, 'V6a: the capture builder\'s ? opens the Guide at the chapter Captures, tiles and logs, its part on a capture\'s steps at the top with the focus',
        !!landed && landed.inChapter && landed.top >= 0 && landed.top <= 40, landed ? `"${landed.text}" at ${landed.top} px, in the chapter ${landed.inChapter}` : 'did not land');

      // the chapter is in the contents list, third, and its link lands on it
      const toc = await page.$$eval('[data-testid=serial-guide-toc-link]', (as) => as.map((a) => `${a.dataset.target}=${a.textContent}`));
      await page.click('[data-testid=serial-guide-toc-link][data-target=captures]');
      const onH = await waitFor(page, () => page.evaluate(() => document.activeElement?.id === 'serial-guide-captures-h'), 3000);
      record(G, 'V6a: the contents list has the chapter "Captures, tiles and logs" (after Ports, before Logging), and its link lands on it',
        toc[2] === 'captures=Captures, tiles and logs' && toc[3]?.startsWith('logging=') && !!onH, `${toc.join(' | ')}; lands ${!!onH}`);

      const f = await figures(page);
      const lefts = f.steps.map((s) => s.left);
      record(G, 'V6a: F2 shows the lab board\'s line with 31.25 marked, then its steps each with what it leaves, 31.25 at the end (run by the engine)',
        f.line.includes('T1 31.25 C') && f.mark === '31.25' && f.steps.length === 3 && f.steps.every((s) => s.ok)
          && f.steps[0].what === 'Lines that contain “T1”' && f.steps[1].what === 'The text between “T1 ” and “ C”' && f.steps[2].what === 'Read it as a number'
          && lefts[1] === '31.25' && lefts[2] === '31.25' && f.value === 'Value: temp = 31.25 °C',
        `mark ${f.mark}; ${f.steps.map((s) => `${s.what} → ${s.left}`).join(' | ')}; ${f.value}`);
      record(G, 'V6a: F5 reads the lab board\'s regex T1 (?<temp>-?\\d+(?:\\.\\d+)?) C as its six pieces, each in words (Explain\'s)',
        f.regex === REGEX && f.pieces.map((p) => p.src).join('\u0001') === PIECES.join('\u0001') && f.pieces.every((p) => p.text.length > 3),
        `${f.regex}; ${f.pieces.map((p) => `${p.src}: ${p.text}`).join(' | ')}`);
      const csv = f.files.find((x) => x.format === 'csv' && x.lines[0]?.startsWith('time,temp'));
      const text = f.files.find((x) => x.format === 'text');
      const late = f.files.find((x) => x.lines[0] === 'time,temp,hum');
      record(G, 'V6a: F3 shows one value in a tile (31.30 °C), a CSV file and a text file with a template; F4 the file at most every 2 s with the latest values (lines written by the engine)',
        f.tile.replace(/\s+/g, ' ').trim() === '31.30 °C' && csv?.lines[1]?.endsWith(',31.25') && text?.lines[0]?.endsWith('  T1 = 31.25 °C')
          && late?.lines.join('|') === 'time,temp,hum|0.000,21.4,|2.000,21.5,48.2|4.000,21.7,48.1' && f.alts.length === 6 && f.alts.every((a) => a.length > 40) && !f.keys,
        `tile ${f.tile}; csv ${csv?.lines.join(' / ')}; text ${text?.lines[0]}; every ${late?.lines.join(' / ')}; ${f.alts.length} figures with labels; keys left ${f.keys}`);

      // every control the chapter names is on the page under that name (the Monitor with the example; a tile and its
      // capture opened, which shows the Capture tab)
      const named = await page.$$eval(`${SEC} [data-control]`, (b) => b.map((x) => [x.dataset.control, x.textContent]));
      await chapterShots(page, 'v6a-guide-1280-light');
      await page.click('[data-testid=serial-theme-dark]').catch(() => undefined);
      await chapterShots(page, 'v6a-guide-1280-dark');
      await page.click('[data-testid=serial-theme-light]').catch(() => undefined);
      const look = () => page.evaluate((list) => list.map(([id, name]) => {
        const e = document.querySelector(`[data-testid=${id}]`);
        if (!e) return [id, `${id}: missing`];
        const label = `${e.textContent} ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`.toLowerCase();
        // a tile is named by what it is ("tile"), not by its label
        return [id, id === 'serial-tile' || label.includes(name.toLowerCase()) ? null : `${id}: "${name}" not in "${label.trim().slice(0, 60)}"`];
      }), named);
      const ok = new Set();
      const bad = new Map();
      const note = (rows) => rows.forEach(([id, why]) => (why ? bad.set(id, why) : ok.add(id)));
      await page.click('[data-testid=serial-ws-monitor]');
      await waitFor(page, () => page.isVisible(TILE), 6000);
      await page.click(TILE).catch(() => undefined);
      await page.waitForSelector('[data-testid=serial-tile-inspector]', { timeout: 5000 }).catch(() => undefined);
      note(await look());
      await page.click('[data-testid=serial-ti-logger]').catch(() => undefined);
      await page.waitForSelector('[data-testid=serial-capture-builder]', { timeout: 5000 }).catch(() => undefined);
      note(await look());
      const found = [...bad].filter(([id]) => !ok.has(id)).map(([, why]) => why);
      const want = ['serial-captures', 'serial-capture-new', 'serial-rt-capture', 'serial-ws-captures', 'serial-values-tile', 'serial-rt-tile', 'serial-ti-logger', 'serial-capture-delete'];
      const ids = new Set(named.map(([id]) => id));
      record(G, 'V6a: every control the chapter names is on the page under its name: the Captures section, its +, the Capture tab, the Captures view, + Tile, Inspector › Tile, Edit the capture, ×',
        want.every((x) => ids.has(x)) && found.length === 0, `${ids.size} named; ${found.join(' | ') || 'all found by name'}${want.filter((x) => !ids.has(x)).map((x) => `; not named ${x}`).join('')}`);
    } finally {
      await shut(context);
    }
  }

  // --- Norwegian --------------------------------------------------------------------------------------------------
  {
    const { context, page } = await openArea(browser, base, G, { bundle, lang: 'nb', viewport: { width: 1280, height: 860 } });
    try {
      await toGuide(page);
      const ok = await waitFor(page, () => page.evaluate(() => document.getElementById('serial-guide-captures-h')?.textContent === 'Fangster, fliser og logger'), 6000);
      const f = await figures(page);
      record(G, 'V6a: the Guide in Norwegian shows the chapter (Fangster, fliser og logger) with its figures in Norwegian, no word left as its key',
        !!ok && f.steps[1]?.what === 'Teksten mellom «T1 » og « C»' && f.value === 'Verdi: temp = 31.25 °C' && f.pieces.length === 6 && !f.keys,
        `heading ${!!ok}; ${f.steps.map((s) => `${s.what} → ${s.left}`).join(' | ')}; ${f.value}; ${f.pieces.map((p) => p.text).join(' | ')}; keys left ${f.keys}`);
      await chapterShots(page, 'v6a-guide-1280-nb', 2);
    } finally {
      await shut(context);
    }
  }
}

/** Area `phone`: 390 px. */
export async function v6aPhone(browser, base, bundle) {
  const G = 'phone';
  const { context, page } = await openArea(browser, base, G, { bundle, lang: 'en', viewport: { width: 390, height: 844 } });
  try {
    await toGuide(page);
    const fit = await page.evaluate(() => {
      const v = document.querySelector('[data-testid=serial-view-guide]');
      const figs = [...document.querySelectorAll('[data-section=captures] figure, [data-section=captures] figure *')];
      const over = figs.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => e.dataset.testid ?? e.className).slice(0, 4);
      const n = document.querySelectorAll('[data-section=captures] figure').length;
      return { sw: v.scrollWidth, cw: v.clientWidth, doc: document.documentElement.scrollWidth, over, n };
    });
    record(G, 'V6a: 390 px: the chapter\'s five figures fit the width with no sideways scroll',
      fit.n === 5 && fit.over.length === 0 && fit.sw <= fit.cw + 1 && fit.doc <= 391, `${fit.n} figures; view ${fit.sw}/${fit.cw} px, page ${fit.doc} px; ${fit.over.length ? `past the edge: ${fit.over.join(' ')}` : 'none past the edge'}`);
    await chapterShots(page, 'v6a-guide-390-light', 9);
    await page.click('[data-testid=serial-theme-dark]').catch(() => undefined);
    await chapterShots(page, 'v6a-guide-390-dark', 9);
    await page.click('[data-testid=serial-theme-light]').catch(() => undefined);
  } finally {
    await shut(context);
  }
}
