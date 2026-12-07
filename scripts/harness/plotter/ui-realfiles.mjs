// npm run ui, areas "realfiles" and "realfilesnb" (N1d-6): the owner's own files, opened where they are by exact path
// (fixtures/make-rtb-excerpts.mjs's MEAS; each part SKIPs when its file is missing; nothing is copied):
// - B0.CSV, an R&S HMC8012 log of about 39 h past two midnights: one dataset of every row, the reading DCV [V] and the
//   flags Overrange and Clipped as digital traces beside it, X in clock time from the header's date and first row;
//   the info dialog names the HMC8012 and shows the header's fields (date, start and stop time, ADC rate, AC filter,
//   input impedance, logging mode and interval, Actual Count) and the flagged rows, all as a plain split of the file
//   reads them here.
// - WFMSS01_VIS.CSV, the RTB2004's two-channel CSV: one dataset of 125 000 rows with the traces C3 and C4 [V]; Send to
//   FFT, Advanced, Differential pair guesses C3 − C4, sends every sample and the FFT page opens it as Diff with the
//   common-mode monitor (as ui-sendfft-pair.mjs checks its own pair).
// "realfilesnb": the same in Norwegian (the dialog's labels, the send dialog's and the FFT page's words).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, section, skip } from './lib.mjs';
import { datasets, openInfo } from './ui-info.mjs';
import { closeArea, openArea, openFiles, readState, session, waitFor, whenIdle } from './ui-lib.mjs';

const HMC = join(MEAS, 'B0.CSV');
const VIS = join(MEAS, 'WFMSS01_VIS.CSV');

/** The HMC8012 log by a plain split: header fields, row count, flag counts, the first row's local time. */
function plainHmc() {
  const lines = readFileSync(HMC, 'latin1').split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes('Timestamp'));
  const header = {};
  for (const l of lines.slice(0, at)) {
    const k = l.indexOf(';');
    if (k > 0) header[l.slice(0, k).replaceAll('"', '').replace(/^#/, '').replace(/:$/, '').replace(/\[s\]$/, '').trim()] = l.slice(k + 1).replaceAll(';', '').trim();
  }
  const rows = lines.slice(at + 1).filter(Boolean).map((l) => l.split(';'));
  const flags = new Map();
  for (const r of rows) if (r[1].trim()) flags.set(r[1].trim(), (flags.get(r[1].trim()) ?? 0) + 1);
  const [y, mo, d] = header.Date.split('-').map(Number);
  const [hh, mm, ss, ms] = rows[0][2].split(':').map(Number);
  return { header, n: rows.length, flags, origin: new Date(y, mo - 1, d, hh, mm, ss, ms).getTime() / 1000 };
}

const W = {
  en: { info: 'Dataset info', instrument: 'Likely instrument', heading: 'Header fields of the file', pair: 'Differential pair', cols: /2 traces as columns on the time base of C3/, fftPair: /Differential pair: C3 − C4/ },
  nb: { info: 'Om datasettet', instrument: 'Trolig instrument', heading: 'Felt i filens hode', pair: 'Differensielt par', cols: /2 kurver som kolonner på tidsaksen til C3/, fftPair: /Differensielt par: C3 − C4/ },
};

async function hmcPart(browser, base, lang) {
  const area = lang === 'nb' ? 'realfilesnb' : 'realfiles';
  if (!existsSync(HMC)) return skip(`${area}: the owner's HMC8012 log`, `${HMC} is not on this machine`);
  const w = W[lang];
  const plain = plainHmc();
  const flagNames = [...plain.flags.keys()];
  const prepare = lang === 'nb' ? (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null;
  const { context, page } = await openArea(browser, base, `${area}:hmc`, { prepare });
  try {
    const r = await openFiles(page, [HMC], 60000);
    const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'B0' && d.pts === plain.n) ?? null, 20000, 200);
    await whenIdle(page);
    const st = await waitFor(page, async () => {
      const s = await readState(page);
      return s && (s.traces ?? []).filter((t) => /^(DCV|Overrange|Clipped)$/.test(t.label)).length >= 1 + flagNames.length ? s : null;
    }, 8000, 200);
    const traces = (st?.traces ?? []).map((t) => `${t.label} [${t.unit}]`);
    const info = ds ? await openInfo(page, ds.id) : null;
    const v = (k) => info?.rows?.[k]?.value ?? '';
    const field = (k) => info?.fields.find((f) => f[0] === k);
    const want = [['Date', 'Date'], ['Start Time', 'Start Time'], ['Stop Time', 'Stop Time'], ['ADC Rate', 'ADC Rate'], ['AC Filter', 'AC Filter'], ['Input Imp.', 'Input Imp.'], ['Mode', 'Mode'], ['Logging Interval', 'Logging Interval'], ['Actual Count', 'Actual Count']];
    const flagged = [...plain.flags.values()].reduce((a, b) => a + b, 0);
    const flagText = `${flagged} (${[...plain.flags].map(([t, c]) => `${t} ${c}`).join(', ')})`;
    expect(`${area}: the owner's HMC8012 log B0.CSV opens with every row, DCV [V] and the flags ${flagNames.join(' and ')} as digital traces, clock time on X; its info dialog names the HMC8012 and shows the header's fields (N1d-6)`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      ds ? '' : `no dataset B0 with ${plain.n} points: ${JSON.stringify(await datasets(page))}`,
      traces.includes('DCV [V]') ? '' : `traces ${traces.join(', ')}`,
      flagNames.every((f) => traces.includes(`${f} [bit]`)) ? '' : `flag traces: ${traces.join(', ')}`,
      st?.figure?.xTimeOrigin === plain.origin ? '' : `xTimeOrigin ${st?.figure?.xTimeOrigin}, the log's first row ${plain.origin}`,
      info?.title === w.info && info?.rows?.instrument?.label === w.instrument && info?.heading === w.heading ? '' : `dialog "${info?.title}" / "${info?.rows?.instrument?.label}" / "${info?.heading}"`,
      v('instrument') === 'Rohde & Schwarz HMC8012' ? '' : `instrument "${v('instrument')}"`,
      v('reader') === 'rsHmcLog' ? '' : `reader "${v('reader')}"`,
      v('rows').replace(/[^\d]/g, '') === String(plain.n) ? '' : `rows "${v('rows')}"`,
      ...want.map(([k, h]) => (field(k)?.[1] === plain.header[h] ? '' : `field ${k} ${JSON.stringify(field(k))}, the log "${plain.header[h]}"`)),
      field('Logging Interval')?.[2] === 's' ? '' : 'Logging Interval without s',
      field('Flagged rows')?.[1] === flagText ? '' : `Flagged rows ${JSON.stringify(field('Flagged rows'))}, want "${flagText}"`,
    ], `${ds?.pts} pts; ${traces.join(', ')}; ${v('instrument')}; ${want.map(([k]) => `${k} ${field(k)?.[1] ?? '?'}`).join(', ')}; Flagged rows ${field('Flagged rows')?.[1]}`);
    await page.keyboard.press('Escape');
  } finally {
    await closeArea(`${area}:hmc`, context, page);
  }
}

const shell = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=fft-shell]'); return e ? { ...e.dataset } : null; });

async function visPart(browser, base, lang) {
  const area = lang === 'nb' ? 'realfilesnb' : 'realfiles';
  if (!existsSync(VIS)) return skip(`${area}: the owner's two-channel RTB CSV`, `${VIS} is not on this machine`);
  const w = W[lang];
  const n = readFileSync(VIS, 'latin1').split(/\r?\n/).filter(Boolean).length - 1;
  const prepare = lang === 'nb' ? (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null;
  const { context, page } = await openArea(browser, base, `${area}:vis`, { prepare, start: 'keep' });
  try {
    const r = await openFiles(page, [VIS], 60000);
    const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'WFMSS01_VIS' && d.pts === n) ?? null, 20000, 200);
    await whenIdle(page);
    const st = await waitFor(page, async () => {
      const s = await readState(page);
      return s && (s.traces ?? []).length >= 2 ? s : null;
    }, 8000, 200);
    const traces = (st?.traces ?? []).map((t) => `${t.label} [${t.unit}]`);
    expect(`${area}: the owner's two-channel CSV WFMSS01_VIS.CSV opens as one dataset of ${n} rows with the traces C3 and C4 [V] (N1d-6)`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      ds ? '' : `no dataset WFMSS01_VIS with ${n} points: ${JSON.stringify(await datasets(page))}`,
      (await datasets(page)).length === 1 ? '' : 'more than one dataset',
      traces.join() === 'C3 [V],C4 [V]' ? '' : `traces ${traces.join(', ')}`,
    ], `${ds?.pts} pts; ${traces.join(', ')}`);

    // Send to FFT, Advanced: a differential pair of C3 and C4, every sample.
    await page.click('[data-testid=plotter-tb-send-advanced]');
    const modal = page.locator('[data-testid=plotter-send-modal]');
    await modal.waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid=plotter-send-mode-pair]').check();
    await page.locator('[data-testid=plotter-send-range-all]').check().catch(() => {});
    await page.locator('[data-testid=plotter-send-keep]').check().catch(() => {});
    const cols = await waitFor(page, async () => page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-send-columns]');
      const sum = document.querySelector('[data-testid=plotter-send-summary]');
      return e && sum?.dataset.ready === '1' ? { text: e.textContent, columns: Number(e.dataset.columns), sent: Number(sum.dataset.sent) } : null;
    }), 8000, 100);
    const dialogText = await modal.innerText();
    const ev = context.waitForEvent('page', { timeout: 20000 }).catch(() => null);
    await page.click('[data-testid=plotter-send-go]');
    const fft = await ev;
    if (fft) fft.on('pageerror', (e) => session.pageErrors.push({ area: `${area}-fft`, text: String(e.message).slice(0, 300) }));
    const got = fft ? await waitFor(fft, async () => { const d = await shell(fft); return d && Number(d.sends) >= 1 && d.result === d.active ? d : null; }, 30000, 150) : null;
    const note = fft ? await fft.evaluate(() => document.querySelector('[data-testid=fft-received]')?.textContent ?? '') : '';
    expect(`${area}: Send to FFT of C3 and C4 as a Differential pair (every sample) reaches the FFT tool as Diff (C3 − C4) with the common-mode monitor (N1d-6)`, [
      dialogText.includes(w.pair) ? '' : `no "${w.pair}" in the dialog`,
      cols && cols.columns === 2 && cols.sent === n ? '' : `summary ${JSON.stringify(cols)}`,
      cols && w.cols.test(cols.text) && /Diff \(C3 − C4\)/.test(cols.text) ? '' : `columns note "${cols?.text}"`,
      fft ? '' : 'no FFT page opened',
      got ? '' : 'the pair was not received',
      got?.kind === 'diff' && got?.cm === '1' ? '' : `kind ${got?.kind}, CM monitor ${got?.cm}`,
      Number(got?.full) === n ? '' : `${got?.full} samples in the FFT tool, want ${n}`,
      w.fftPair.test(note) ? '' : `FFT note "${note}"`,
    ], `${cols?.text}; FFT: ${got?.full} samples, ${got?.kind}, peak ${Number(got?.toneHz).toFixed(1)} Hz ${Number(got?.toneDbv).toFixed(2)} dBV; "${note}"`);
  } finally {
    for (const p of context.pages()) if (p !== page) await p.close().catch(() => {});
    await closeArea(`${area}:vis`, context, page);
  }
}

export async function runRealfiles(browser, base) {
  section("realfiles: the owner's HMC8012 log and RTB2004 two-channel CSV (N1d-6)");
  await hmcPart(browser, base, 'en');
  await visPart(browser, base, 'en');
}

export async function runRealfilesNb(browser, base) {
  section("realfiles: the owner's files in Norwegian (N1d-6)");
  await hmcPart(browser, base, 'nb');
  await visPart(browser, base, 'nb');
}
