// BL758, in the areas "sendfft" and "sendfftnb": Send to FFT of a family of runs (an ngspice .raw made here with two
// runs of v(out), 4 000 samples each at 10 kS/s: a 500 Hz tone, then a 1 200 Hz one). One run is sent, under its name:
// 1. Quick names the first run before the send; the FFT page gets 4 000 samples and finds 500 Hz (both runs as one
//    signal were 8 000 samples at twice the rate, so 1 000 Hz).
// 2. Advanced has the family's runs to choose from; run 2 sent gives 1 200 Hz, and Quick then says run 2 (a choice kept
//    for that file, changed the same way).
import { expect } from './lib.mjs';
import { closeArea, openArea, openFiles, session, waitFor, whenIdle } from './ui-lib.mjs';

const N = 4000;
const FS = 1e4;
const TONES = [500, 1200];

/** One run as ngspice's `set appendwrite` writes it (ASCII). */
function run(hz) {
  const out = ['Title: two tones', 'Date: Thu Dec 24 12:00:00  2026', 'Plotname: Transient Analysis', 'Flags: real', 'No. Variables: 2', `No. Points: ${N}`, 'Variables:', '\t0\ttime\ttime', '\t1\tv(out)\tvoltage', 'Values:'];
  for (let i = 0; i < N; i++) out.push(`${i}\t${(i / FS).toExponential(15)}`, `\t${Math.sin((2 * Math.PI * hz * i) / FS).toExponential(15)}`);
  return `${out.join('\n')}\n`;
}

const shell = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=fft-shell]'); return e ? { ...e.dataset } : null; });
const received = (p) => p.evaluate(() => document.querySelector('[data-testid=fft-received]')?.textContent ?? '');
const plain = (s) => String(s ?? '').replace(/[\s\u00a0\u2009\u202f]+/g, ' ');

export async function runsFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'sendfftnb' : 'sendfft';
  const { context, page } = await openArea(browser, base, `${area}-runs`, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: 'two-tones.raw', mimeType: 'application/octet-stream', buffer: Buffer.from(TONES.map(run).join('')) }], 30000);
    if (!r.done?.ok) throw new Error(`the family did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    const qb = page.locator('[data-testid=plotter-tb-send-quick]');
    const quickSays = (k) => waitFor(page, async () => {
      const t = plain(await qb.getAttribute('title'));
      return t.includes(`(run ${k})`) && /4 ?000/.test(t) ? t : null;
    }, 6000, 100);
    const t1 = await quickSays(1);
    const opened = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    await qb.click();
    const fft = await opened;
    fft?.on('pageerror', (e) => session.pageErrors.push({ area: 'sendfft-runs-fft', text: String(e.message).slice(0, 300) }));
    const got = (k, n) => waitFor(page, async () => {
      if (!fft) return null;
      const d = await shell(fft);
      const text = plain(await received(fft));
      return d && Number(d.sends) >= n && d.result === d.active && text.includes(`(run ${k})`) && Number(d.toneHz) > 0 ? { text, hz: Number(d.toneHz), df: Number(d.df) } : null;
    }, 20000, 150);
    const judge = (g, k) => [
      g ? '' : `the FFT page ${fft ? '' : 'did not open, so it '}does not name run ${k}`,
      g && /4 ?000/.test(g.text) ? '' : `the note says "${g?.text}"`,
      g && Math.abs(g.hz - TONES[k - 1]) <= Math.max(g.df || 0, 3) ? '' : `${g?.hz} Hz for ${TONES[k - 1]} Hz`,
    ];
    const one = await got(1, 1);
    expect(`${area}: Quick send of a family names and sends its first run, at its own rate (BL758)`, [t1 ? '' : `the button says "${plain(await qb.getAttribute('title'))}"`, ...judge(one, 1)], `${one?.text.slice(0, 120)} · ${one?.hz} Hz`);

    await page.click('[data-testid=plotter-tb-send-advanced]');
    await page.waitForSelector('[data-testid=plotter-send-run]', { timeout: 5000 });
    await page.click('[data-testid=plotter-send-run]');
    const options = await page.locator('[role=option]').allInnerTexts();
    await page.locator('[role=option]', { hasText: 'run 2' }).first().click();
    await waitFor(page, async () => (await page.locator('[data-testid=plotter-send-summary]').getAttribute('data-ready')) === '1', 6000, 100);
    const sent = await page.locator('[data-testid=plotter-send-summary]').getAttribute('data-sent');
    await page.click('[data-testid=plotter-send-go]');
    const two = await got(2, 2);
    const t2 = await quickSays(2);
    expect(`${area}: Advanced offers the family's runs, sends the one chosen, and Quick then says it (BL758)`, [
      options.map(plain).join('|') === 'run 1|run 2' ? '' : `options ${options.join('|')}`,
      sent === String(N) ? '' : `the summary says ${sent}`,
      ...judge(two, 2),
      t2 ? '' : `Quick says "${plain(await qb.getAttribute('title'))}"`,
    ], `${two?.text.slice(0, 120)} · ${two?.hz} Hz`);
  } finally {
    await closeArea(`${area}-runs`, context, page);
  }
}

/** BL766: a trace of five samples is too short for the FFT: the page says so in its own language (it was English on both). */
export async function whyFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'sendfftnb' : 'sendfft';
  const want = nb ? 'Området har 5 punkter; FFT-en trenger minst 8.' : 'The range holds 5 samples; the FFT needs at least 8.';
  const { context, page } = await openArea(browser, base, `${area}-why`, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: 'five.csv', mimeType: 'text/csv', buffer: Buffer.from('time (s),V(a) (V)\n0,1\n1,2\n2,4\n3,3\n4,1\n') }], 30000);
    if (!r.done?.ok) throw new Error(`the file did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    await page.locator('[data-testid=plotter-tb-send-quick]').click({ timeout: 8000 });
    const said = await waitFor(page, async () => {
      const t = (await page.locator('[class*=errorBanner]').allInnerTexts()).map(plain).join(' | ');
      return t.includes(want) ? t : null;
    }, 8000, 100);
    expect(`${area}: why a trace cannot be sent to the FFT tool is said in the page's language (BL766)`, [said ? '' : `the page says "${(await page.locator('[class*=errorBanner]').allInnerTexts()).join(' | ')}"`], said || '');
  } finally {
    await closeArea(`${area}-why`, context, page);
  }
}
