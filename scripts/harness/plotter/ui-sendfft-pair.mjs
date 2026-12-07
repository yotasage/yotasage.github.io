// O1e (docs/plotter/milestones-2.md O1 item 9), in the areas "sendfft" and "sendfftnb": a two-channel capture made
// here (time, outp, outn: a 12.5 kHz differential tone and a 3 kHz common-mode tone, 20 000 rows every 1 µs).
// 1. Two Quick sends leave two datasets in the FFT page (the first opens it, the second reaches it open).
// 2. Advanced, "Differential pair": P and N are guessed from the names (outp, outn) and the summary says two columns on
//    one time base (none mapped); Send opens the received dataset as Diff (P − N) with the common-mode monitor, and the
//    note names both traces and the pair. Its main peak equals that of the same CSV opened in the FFT tool directly
//    (which finds the pair by name too): one bin, 0.1 dB.
// 3. "Replace the previous" replaces the last received dataset (the count stays), and is kept for the session.
import { expect, note } from './lib.mjs';
import { closeArea, openArea, openFiles, session, waitFor, whenIdle } from './ui-lib.mjs';

const N = 20_000;
const DT = 1e-6;

function pairCsv() {
  const rows = ['time,outp,outn'];
  for (let i = 0; i < N; i++) {
    const t = i * DT;
    const d = 0.5 * Math.sin(2 * Math.PI * 12_500 * t);
    const cm = 0.2 * Math.sin(2 * Math.PI * 3_000 * t) + 0.1;
    rows.push(`${t.toPrecision(12)},${(cm + d).toPrecision(12)},${(cm - d).toPrecision(12)}`);
  }
  return { name: 'sendfft-pair.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

const shell = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=fft-shell]'); return e ? { ...e.dataset } : null; });
const received = (p) => p.evaluate(() => document.querySelector('[data-testid=fft-received]')?.textContent ?? '');
const sendsAt = (p, n) => waitFor(p, async () => { const d = await shell(p); return d && Number(d.sends) >= n && d.result === d.active ? d : null; }, 20000, 100);

async function newPageFrom(context, run, ms = 15000) {
  const ev = context.waitForEvent('page', { timeout: ms }).catch(() => null);
  await run();
  const p = await ev;
  if (p) {
    p.on('pageerror', (e) => session.pageErrors.push({ area: 'sendfft-pair-fft', text: String(e.message).slice(0, 300) }));
    await p.waitForLoadState('load').catch(() => {});
  }
  return p;
}

export async function pairFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'sendfftnb' : 'sendfft';
  const W = nb
    ? { pair: 'Differensielt par', cols: /2 kurver som kolonner på tidsaksen til outp/, pairNote: /Diff \(outp − outn\)/, fftPair: /Differensielt par: outp − outn/, replace: 'Erstatt forrige sending' }
    : { pair: 'Differential pair', cols: /2 traces as columns on the time base of outp/, pairNote: /Diff \(outp − outn\)/, fftPair: /Differential pair: outp − outn/, replace: 'Replace the previous send' };
  const { context, page } = await openArea(browser, base, `${area}-pair`, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const file = pairCsv();
    const r = await openFiles(page, [file], 30000);
    if (!r.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);

    // 1. Two Quick sends: two datasets.
    const qb = page.locator('[data-testid=plotter-tb-send-quick]');
    await waitFor(page, async () => /\d/.test((await qb.getAttribute('title')) ?? ''), 4000, 100);
    const fft = await newPageFrom(context, () => qb.click());
    const s1 = fft ? await sendsAt(fft, 1) : null;
    await page.bringToFront();
    await qb.click();
    const s2 = fft ? await sendsAt(fft, 2) : null;
    expect(`${area}: two Quick sends leave two datasets in the FFT page (each added, named after the trace and range)`, [
      fft ? '' : 'no FFT page opened',
      s1 ? '' : 'first send not received',
      s2 && Number(s2.received) === 2 ? '' : `received datasets ${s2?.received}`,
      s2 && /outp · .* \(from Plotter\)/.test(s2.active) ? '' : `dataset name "${s2?.active}"`,
      context.pages().length === 2 ? '' : `${context.pages().length} pages`,
    ], `${s2?.received} datasets; "${s2?.active}"`);
    if (!fft) return;

    // 2. Advanced, a differential pair.
    const advanced = async () => {
      await page.bringToFront();
      await page.click('[data-testid=plotter-tb-send-advanced]');
      const modal = page.locator('[data-testid=plotter-send-modal]');
      await modal.waitFor({ state: 'visible', timeout: 5000 });
      return modal;
    };
    const modal = await advanced();
    await page.locator('[data-testid=plotter-send-mode-pair]').check();
    await page.locator('[data-testid=plotter-send-range-all]').check().catch(() => {});
    await page.locator('[data-testid=plotter-send-keep]').check().catch(() => {});
    const cols = await waitFor(page, async () => page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-send-columns]');
      const sum = document.querySelector('[data-testid=plotter-send-summary]');
      return e && sum?.dataset.ready === '1' ? { text: e.textContent, columns: Number(e.dataset.columns), mapped: Number(e.dataset.mapped), sent: Number(sum.dataset.sent) } : null;
    }), 8000, 100);
    const dialogText = await modal.innerText();
    await page.click('[data-testid=plotter-send-go]');
    const s3 = await sendsAt(fft, 3);
    const note3 = await received(fft);
    expect(`${area}: Advanced's Differential pair guesses P and N from the names; the summary says 2 columns on one time base`, [
      dialogText.includes(W.pair) ? '' : `no "${W.pair}" in the dialog`,
      cols && cols.columns === 2 && cols.mapped === 0 && cols.sent === N ? '' : `columns note ${JSON.stringify(cols)}`,
      cols && W.cols.test(cols.text) && W.pairNote.test(cols.text) ? '' : `note "${cols?.text}"`,
    ], cols?.text ?? '');

    // The same CSV opened in the FFT tool directly (it finds outp/outn by name and opens Diff too).
    const direct = await context.newPage();
    await direct.goto(`${base}/fft/main`);
    await direct.locator('input[type=file]').first().setInputFiles(file);
    const ref = await waitFor(direct, async () => { const d = await shell(direct); return d && Number(d.full) === N && /sendfft-pair/.test(d.result) ? d : null; }, 30000, 200);
    const df = Number(ref?.df);
    expect(`${area}: the pair opens as Diff (P − N) with the common-mode monitor; its peak equals the two-column file opened in the FFT tool (one bin, 0.1 dB)`, [
      s3 ? '' : 'pair not received',
      s3?.kind === 'diff' && s3?.cm === '1' ? '' : `kind ${s3?.kind}, CM monitor ${s3?.cm}`,
      W.fftPair.test(note3) ? '' : `FFT note "${note3}"`,
      ref ? '' : 'direct file not analysed',
      ref?.kind === 'diff' ? '' : `direct kind ${ref?.kind}`,
      s3 && ref && Math.abs(Number(s3.toneHz) - Number(ref.toneHz)) <= df ? '' : `peak ${s3?.toneHz} Hz vs ${ref?.toneHz} Hz (bin ${df} Hz)`,
      s3 && ref && Math.abs(Number(s3.toneDbv) - Number(ref.toneDbv)) <= 0.1 ? '' : `level ${s3?.toneDbv} dBV vs ${ref?.toneDbv} dBV`,
      s3 && Number(s3.received) === 3 ? '' : `received datasets ${s3?.received}`,
    ], `sent ${s3?.toneHz} Hz ${s3?.toneDbv} dBV; direct ${ref?.toneHz} Hz ${ref?.toneDbv} dBV (bin ${df} Hz); ${note3}`);
    note(`${area}: pair peak`, `sent ${Number(s3?.toneHz).toFixed(3)} Hz ${Number(s3?.toneDbv).toFixed(4)} dBV, direct ${Number(ref?.toneHz).toFixed(3)} Hz ${Number(ref?.toneDbv).toFixed(4)} dBV`);
    await direct.close().catch(() => {});

    // 3. Replace the previous.
    const m2 = await advanced();
    const replaceText = await m2.innerText();
    await page.locator('[data-testid=plotter-send-replace]').check();
    await page.click('[data-testid=plotter-send-go]');
    const s4 = await sendsAt(fft, 4);
    const kept = await page.evaluate(() => sessionStorage.getItem('ys.plotter.sendFft.replace.v1'));
    expect(`${area}: "Replace the previous" replaces the last received dataset (still 3) and is kept for the session`, [
      replaceText.includes(W.replace) ? '' : `no "${W.replace}" in the dialog`,
      s4 && Number(s4.received) === 3 ? '' : `received datasets ${s4?.received}`,
      s4?.kind === 'diff' ? '' : `kind ${s4?.kind}`,
      kept === '1' ? '' : `session value ${kept}`,
    ], `${s4?.received} datasets`);
  } finally {
    for (const p of context.pages()) if (p !== page) await p.close().catch(() => {});
    await closeArea(`${area}-pair`, context, page);
  }
}
