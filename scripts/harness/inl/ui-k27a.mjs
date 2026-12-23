// K27a (docs/inl-dnl/backlog-sweep.md; BL701, BL700, BL581, BL591, BL463), on the page:
// - tables (`k27aTables`, BL701): the Codes TSV's INL and DNL heads and the Limits row name "% FS of the measured span".
// - compare (`k27aCompare`, BL700): Up/down of the pair pooled separately.
// - settings, memory (`k27aTime`, BL581): a typed time factor and offset: the log's card, Visits, Runs and status line
//   say so, the Visits and Runs CSV's times scale by the factor, INL stays, bad values are refused, one undo entry per
//   change, the session file and the link bring it to a fresh browser.
// - settings (`k27aSettling`, BL591): the settling chart of one visit (typed, next, before) and, on the owner's A0/B0,
//   of each band of visit lengths.
// - settings (`k27aFree`, BL463): a removed log's readings freed with a split still within undo reach, undo working on.
// Saves k27a-*.png (light and dark, ≤ 1 000 px wide).
import { chartTab } from './ui-strip.mjs';
import { choiceOptions, openSection, pickChoice, showLogs } from './ui-insp.mjs';
import { grab, grabData, SESSION, text } from './ui-exports.mjs';

const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;
const FACTOR = 1.002342;

async function until(page, f, pred = (v) => !!v, ms = 20000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await f().catch(() => null);
    if (v !== null && pred(v)) return v;
    await page.waitForTimeout(80);
  }
  return null;
}
const idle = (page) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 60000, polling: 60 }).catch(() => {});

/** One group of checks: what it throws is a failure of its own, and the next group still runs. */
const guarded = (name, f) => (browser, base, flags, h) => f(browser, base, flags, h).catch((e) => h.ok(false, `K27a ${name} ran to its end`, String(e?.stack ?? e).slice(0, 600)));

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}

async function type(page, id, v) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(v);
  await f.press('Enter');
  await f.blur();
}

async function dockTab(page, id) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 });
  await page.click(`[data-testid=inl-dock-tab-${id}]`);
}

const cells = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''));
function csv(d) {
  const L = text(d).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const head = cells(L[0]);
  return { head, rows: L.slice(1).map((l) => Object.fromEntries(cells(l).map((v, i) => [head[i], v]))) };
}
const at = (v) => (Number.isFinite(+v) ? +v * 1000 : Date.parse(v));

/** BL701. */
export const k27aTables = guarded('Tables', async (browser, base, flags, h) => {
  const { ok, openPage } = h;
  console.log('\n=== K27a: % FS of the measured span in the Codes TSV and the Limits row (BL701)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'inl');
  await openSection(page, 'linearity');
  await type(page, 'limit-inl', '0.05');
  await pickChoice(page, 'inl-set-limit-inl-unit', 'pctfs');
  await pickChoice(page, 'inl-chart-unit', 'pctfs');
  const head = async () => {
    await dockTab(page, 'codes');
    await page.waitForSelector('[data-testid=inl-codes-table]', { timeout: 8000 });
    await page.evaluate(() => (window.__inlTsv = ''));
    await page.click('[data-testid=inl-codes-copy]');
    await page.waitForFunction(() => window.__inlTsv, null, { timeout: 5000 });
    return (await page.evaluate(() => window.__inlTsv)).split('\n')[0].split('\t');
  };
  const limits = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-summary] [data-k=limits] dd')].map((d) => d.getAttribute('title') ?? '').join(' '));
  const h0 = await head();
  const l0 = await limits();
  await pickChoice(page, 'inl-set-idealUse', 'none');
  await idle(page);
  const l1 = await until(page, limits, (v) => /measured span/.test(v));
  const h1 = await head();
  const span = (H) => H.filter((c) => /^(INL|DNL)\b.*% FS of the measured span/.test(c));
  ok(span(h0).length === 0 && !/measured span/.test(l0), 'K27a (BL701): with an ideal line neither says "measured span"', h0.slice(0, 8).join(' | '));
  ok(span(h1).length >= 2 && !!l1, 'K27a (BL701): with no ideal line the Codes TSV\'s INL and DNL heads and the Limits row\'s tooltip say % FS of the measured span', `${span(h1).join(' | ')}; ${l1}`);
  ok(o.rec.errors.length === 0, 'K27a tables: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
});

/** BL700. */
export const k27aCompare = guarded('Compare', async (browser, base, flags, h) => {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K27a: Up/down of the pair pooled separately (BL700)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1000 } });
  const page = o.page;
  await example(h, page);
  await openSection(page, 'pair');
  await pickChoice(page, 'inl-set-differential', 'pooled');
  await idle(page);
  const offered = await chartTab(page, 'updown').catch(() => false);
  const c = offered ? await until(page, () => page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-chart]');
    return e?.dataset.kind === 'updown' ? { ...e.dataset } : null;
  })) : null;
  ok(!!c && c.source === 'pair', 'K27a (BL700): the pair pooled separately offers Up/down and draws it', c ? JSON.stringify(c).slice(0, 260) : `offered ${offered}`);
  if (c) await page.locator('[data-testid=inl-chart]').screenshot({ path: join(OUT, 'k27a-updown-light.png') });
  ok(o.rec.errors.length === 0, 'K27a compare: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
});

const timeState = (page) => page.evaluate(() => ({
  on: document.querySelector('[data-testid=inl-time-fields]')?.dataset.on !== undefined,
  factor: document.querySelector('[data-testid=inl-set-timeFactor]')?.value ?? null,
  offset: document.querySelector('[data-testid=inl-set-timeOffset]')?.value ?? null,
  note: document.querySelector('[data-testid=inl-time-note]')?.textContent ?? '',
  cards: [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => l.querySelector('[data-testid=inl-log-time]')?.textContent ?? ''),
  undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '',
  busy: document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false',
  // The pair's, A's and B's max |INL|.
  inl: [...document.querySelectorAll('[data-testid=inl-summary] [data-k=inl]')].map((e) => +e.dataset.value),
  pair: document.querySelector('[data-testid=inl-pair]')?.textContent ?? '',
}));
const sides = (s) => JSON.stringify(s?.inl.slice(1));

/** BL581. */
export const k27aTime = guarded('Time', async (browser, base, flags, h) => {
  const { ok, openPage, OUT, join } = h;
  console.log('\n=== K27a: a typed time correction (BL581)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1200 } });
  const page = o.page;
  await example(h, page);
  const vis0 = csv(await grabData(page, 'visits-csv'));
  const runs0 = csv(await grabData(page, 'runs-csv'));
  await showLogs(page);
  await openSection(page, 'data');
  const s0 = await until(page, () => timeState(page), (s) => !s.busy && s.factor !== null);
  ok(!!s0 && !s0.on && s0.factor === '' && s0.offset === '' && s0.cards.every((c) => !c), 'K27a (BL581): off until typed: both fields empty, no note on any card', JSON.stringify(s0));

  await type(page, 'timeFactor', '0');
  await page.waitForTimeout(300);
  const bad = await timeState(page);
  ok(!bad.on && bad.undo === s0.undo, 'K27a (BL581): a factor of 0 is refused, nothing changes', JSON.stringify({ factor: bad.factor, undo: bad.undo }));

  await type(page, 'timeFactor', String(FACTOR));
  const s1 = await until(page, () => timeState(page), (s) => !s.busy && s.on && s.cards.filter(Boolean).length === 1);
  ok(!!s1 && !!s1.note && /1\.002342/.test(s1.undo) && s1.inl.length === 3 && sides(s1) === sides(s0), 'K27a (BL581): the factor is on: the note, the card\'s words and one undo entry; A\'s and B\'s own INL as before', JSON.stringify(s1));
  await page.locator('[data-testid=inl-inspector-section-data]').screenshot({ path: join(OUT, 'k27a-time-light.png') }).catch(() => {});
  await dockTab(page, 'visits');
  const vInfo = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-visits-info]')?.textContent), (v) => /1\.002342/.test(v));
  await dockTab(page, 'runs');
  const rInfo = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-runs-info]')?.textContent), (v) => /1\.002342/.test(v));
  ok(!!vInfo && !!rInfo, 'K27a (BL581): the Visits and Runs tables say the times are corrected', `${vInfo} / ${rInfo}`);

  const vis1 = csv(await grabData(page, 'visits-csv'));
  const runs1 = csv(await grabData(page, 'runs-csv'));
  const log = vis0.rows[0].Log;
  const corrected = vis1.rows.find((r) => /1\.002342/.test(r.Clock))?.Log;
  const span = (v, l) => {
    const r = v.rows.filter((q) => q.Log === l);
    const S = v.head.find((c) => /^Start.*own clock/.test(c));
    const E = v.head.find((c) => /^End.*own clock/.test(c));
    return { from: at(r[0][S]), ms: at(r[r.length - 1][E]) - at(r[0][S]), n: r.length };
  };
  const other = vis0.rows.find((r) => r.Log !== corrected)?.Log;
  const [a, b, c, d] = corrected ? [span(vis0, corrected), span(vis1, corrected), span(vis0, other), span(vis1, other)] : [];
  const ratio = a ? b.ms / a.ms : NaN;
  ok(!!corrected && a.n === b.n && Math.abs(ratio - FACTOR) < 2 / a.ms + 1e-9 && c.ms === d.ms && c.from === d.from, 'K27a (BL581): the Visits CSV\'s own-clock span is the factor times the stamped one, the other log\'s is unchanged, the Clock column names it', `${corrected}: ${a?.ms} → ${b?.ms} ms (× ${ratio.toFixed(9)}); first log ${log}`);
  const dw = (v) => v.rows.filter((q) => q.Log === corrected).map((q) => +q['Dwell (s)']).filter((x) => x > 0);
  const d0 = dw(runs0);
  const d1 = dw(runs1);
  ok(d0.length > 0 && d0.length === d1.length && d0.every((x, i) => Math.abs(d1[i] / x - FACTOR) < 1e-6), 'K27a (BL581): the Runs CSV\'s dwell in seconds is the factor times the stamped one', `${d0[0]} → ${d1[0]} s`);

  // The offset, then one Undo each.
  await openSection(page, 'data');
  await type(page, 'timeOffset', '1:00:00');
  const s2 = await until(page, () => timeState(page), (s) => !s.busy && /1:00:00/.test(s.undo) && s.cards.some((q) => q.includes('1:00:00')));
  const ses = await grab(page, SESSION);
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await until(page, () => page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null));
  ok(!!s2 && s2.on && s2.factor === String(FACTOR), 'K27a (BL581): the offset is a second entry, the factor stays', JSON.stringify(s2));
  await page.click('[data-testid=inl-undo]');
  const s3 = await until(page, () => timeState(page), (s) => !s.busy && s.offset === '' && s.factor === String(FACTOR) && s.cards.every((q) => !q.includes('1:00:00')));
  await page.click('[data-testid=inl-undo]');
  const s4 = await until(page, () => timeState(page), (s) => !s.busy && !s.on && s.factor === '' && JSON.stringify(s.inl) === JSON.stringify(s0.inl));
  await idle(page);
  ok(!!s3 && !!s4 && s4.cards.every((q) => !q) && JSON.stringify(s4.inl) === JSON.stringify(s0.inl), 'K27a (BL581): one Undo takes the offset back, one more the factor', JSON.stringify(s4));
  const vis2 = csv(await grabData(page, 'visits-csv'));
  ok(JSON.stringify(vis2.rows) === JSON.stringify(vis0.rows), 'K27a (BL581): undone, the Visits CSV is the first one to the digit');
  // The example's two clocks agree; A alone corrected still matches B, at the rate the clock fit finds (K27d, BL704). Both
  // corrected: as before.
  await showLogs(page);
  await openSection(page, 'data');
  await type(page, 'timeFactor', String(FACTOR));
  const pct = (s) => +(/(\d+)\s*%/.exec(s?.pair ?? '')?.[1] ?? NaN);
  const p1 = await until(page, () => timeState(page), (s) => !s.busy && s.on && /ppm/.test(s.pair));
  await page.locator('[data-testid=inl-log-name]').nth(1).click();
  await openSection(page, 'data');
  await until(page, () => timeState(page), (s) => !s.on);
  await type(page, 'timeFactor', String(FACTOR));
  const p2 = await until(page, () => timeState(page), (s) => !s.busy && s.cards.filter(Boolean).length === 2 && pct(s) === pct(s0));
  ok(Math.abs(pct(p1) - pct(s0)) <= 3 && Math.abs(p1.inl[0] - s0.inl[0]) < 1e-3 && pct(p2) === pct(s0) && !/ppm/.test(p2.pair), 'K27a (BL581): with only one of two agreeing clocks corrected, the pair\'s clock is fitted with the rate (K27d, BL704) and its INL stays; with both, as before', JSON.stringify({ before: s0?.pair, one: p1?.pair }));
  ok(!!p2 && Math.abs(p2.inl[0] / s0.inl[0] - 1) < 1e-3 && sides(p2) === sides(s0), 'K27a (BL581): both logs corrected by the same factor: the pair\'s INL is the uncorrected one', `${p2?.inl[0]} against ${s0?.inl[0]} LSB`);
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'K27a time: no page error', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' '));
  await o.context.close();

  // The session file, then the link, each in a fresh browser.
  const back = async (label, p) => {
    await openSection(p.page, 'data');
    const s = await until(p.page, () => timeState(p.page), (q) => !q.busy && q.on && q.factor === String(FACTOR) && q.offset !== '');
    ok(!!s && s.offset === s2?.offset && s.cards.filter(Boolean).length === 1, `K27a (BL581): ${label} brings the factor and the offset back`, JSON.stringify(s ?? (await timeState(p.page))));
    ok(p.rec.errors.length === 0, `K27a time, ${label}: no page error`, p.rec.errors.slice(0, 3).join(' '));
    await p.context.close();
  };
  const b1 = await openPage(browser, base, { viewport: { width: 1440, height: 1200 } });
  await example(h, b1.page);
  await b1.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await b1.page.waitForTimeout(600);
  await back('the session file', b1);
  if (link) {
    const b2 = await openPage(browser, base, { viewport: { width: 1440, height: 1200 } }, '#' + link.split('#')[1]);
    await example(h, b2.page);
    await back('the link', b2);
  } else ok(false, 'K27a (BL581): the settings link was copied');
});

const settling = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=inl-settling]');
  const v = document.querySelector('[data-testid=inl-settling-visit]');
  return { shown: e?.dataset.shown ?? null, visits: e?.dataset.visits ?? '', first: e?.dataset.first ?? '', drawn: +(e?.dataset.drawn ?? 0), visit: v ? +v.dataset.visit : null, none: document.querySelector('[data-testid=inl-settling-none]')?.textContent ?? '', undo: document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '' };
});

/** BL591. */
export const k27aSettling = guarded('Settling', async (browser, base, flags, h) => {
  const { ok, openPage, dropFiles, waitSummary, ownerDir, OUT, join, existsSync, readFileSync } = h;
  console.log('\n=== K27a: the settling chart of one step or one band (BL591)');
  for (const theme of ['light', 'dark']) {
    const o = await openPage(browser, base, { viewport: { width: 1440, height: 1400 } });
    const page = o.page;
    await page.evaluate((th) => localStorage.setItem('site.theme', th), theme);
    await page.reload({ waitUntil: 'load' });
    await example(h, page);
    await openTargetLog(page);
    await openSection(page, 'steps');
    const s0 = await until(page, () => settling(page), (s) => s.drawn > 0);
    await pickChoice(page, 'inl-settling-of', 'step');
    const s1 = await until(page, () => settling(page), (s) => /^step /.test(s.shown ?? '') && s.drawn > 0);
    if (theme === 'light') {
      ok(!!s0 && !!s1 && s1.visits === '1,1' && s1.first !== s0.first && s1.undo === s0.undo, 'K27a (BL591): One step draws one visit\'s own edges, no undo entry (it changes only this chart)', JSON.stringify({ all: s0, one: s1 }));
      await page.click('[data-testid=inl-settling-next]');
      const s2 = await until(page, () => settling(page), (s) => s.shown === `step ${s1.visit + 1}` && s.drawn > 0);
      await page.click('[data-testid=inl-settling-prev]');
      const s3 = await until(page, () => settling(page), (s) => s.shown === `step ${s1.visit}` && s.drawn > 0);
      ok(!!s2 && s2.first !== s1.first && !!s3 && s3.first === s1.first, 'K27a (BL591): › shows the next visit, ‹ the first one again', JSON.stringify({ next: s2, back: s3 }));
      await type(page, 'settleVisit', '1');
      const s4 = await until(page, () => settling(page), (s) => s.visit === 0 && (s.shown === 'step 0' || !!s.none));
      ok(!!s4 && !RAW.test(s4.none), 'K27a (BL591): visit 1 typed: its edges, or why there are none', JSON.stringify(s4));
      await type(page, 'settleVisit', String(s1.visit + 1));
      await until(page, () => settling(page), (s) => s.shown === `step ${s1.visit}`);
    }
    await page.locator('[data-testid=inl-insp-steps]').screenshot({ path: join(OUT, `k27a-settling-step-${theme}.png`) }).catch(() => {});
    if (theme === 'light') {
      await pickChoice(page, 'inl-settling-of', s0.shown.replace('band ', ''));
      const s5 = await until(page, () => settling(page), (s) => s.shown === s0.shown);
      ok(!!s5 && s5.first === s0.first, 'K27a (BL591): the band chosen again brings the same chart back');
    }
    ok(o.rec.errors.length === 0, `K27a settling (${theme}): no page error`, o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
  }
  const files = ['A0.CSV', 'B0.CSV'].map((n) => [n, join(ownerDir ?? '', n)]);
  if (!ownerDir || !files.every(([, p]) => existsSync(p))) return console.log(`NOTE the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the K27a bands check is skipped`);
  const w = await openPage(browser, base, { viewport: { width: 1440, height: 1400 } });
  await dropFiles(w.page, files.map(([name, p]) => ({ name, b64: readFileSync(p).toString('base64') })));
  await waitSummary(w.page, { logs: 2 });
  await openSection(w.page, 'steps');
  await until(w.page, () => settling(w.page), (s) => s.drawn > 0);
  const opts = (await choiceOptions(w.page, 'inl-settling-of')).map((q) => q.value);
  const got = [];
  for (const k of ['0', '1']) {
    await pickChoice(w.page, 'inl-settling-of', k);
    got.push(await until(w.page, () => settling(w.page), (s) => s.shown === `band ${k}` && s.drawn > 0));
  }
  ok(opts.join() === '0,1,step' && got.every(Boolean) && got[0].first !== got[1].first, 'K27a (BL591): the owner\'s A0 has two bands of visit lengths, each with its own chart', JSON.stringify({ opts, got }));
  ok(w.rec.errors.length === 0, 'K27a settling (owner): no page error', w.rec.errors.slice(0, 3).join(' '));
  await w.context.close();
});
async function openTargetLog(page) {
  await showLogs(page);
  await page.locator('[data-testid=inl-log-name]').first().click();
}

/** BL463. */
export const k27aFree = guarded('Free', async (browser, base, flags, h) => {
  const { ok, openPage, waitSummary } = h;
  console.log('\n=== K27a: removed readings freed with a split within undo reach (BL463)');
  const o = await openPage(browser, base);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  const st = () => page.evaluate(() => ({ logs: document.querySelectorAll('[data-testid=inl-log]').length, held: +(document.querySelector('[data-testid=inl-data-held]')?.dataset.n ?? 0), busy: document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'false', err: document.querySelector('[data-testid=inl-error]')?.textContent ?? '' }));
  await page.locator('[data-testid=inl-log]').nth(1).locator('[data-testid=inl-log-remove]').click();
  const a = await until(page, st, (s) => s.logs === 1 && s.held > 0 && !s.busy);
  await page.locator('[data-testid=inl-part-menu]').nth(1).click();
  await page.getByRole('menuitem', { name: 'Split the log here' }).click();
  const b = await until(page, st, (s) => s.logs === 2 && s.held > 0 && !s.busy);
  ok(!!a && !!b, 'K27a (BL463): a log removed, then the other split: the removed readings are held for Undo', JSON.stringify({ a, b }));
  await openSection(page, 'linearity');
  for (let i = 1; i <= 99; i++) await type(page, 'limit-inl', String(i / 10));
  const c = await until(page, st, (s) => !s.held && !s.busy, 20000);
  ok(!!c && c.logs === 2 && !c.err, 'K27a (BL463): 99 changes later the remove is out of reach and its readings are freed, though the split is still within it', JSON.stringify(c ?? (await st())));
  for (let i = 0; i < 100; i++) await page.click('[data-testid=inl-undo]', { timeout: 3000 }).catch(() => {});
  const d = await until(page, st, (s) => s.logs === 1 && !s.busy);
  ok(!!d && !d.err && !d.held && o.rec.errors.length === 0, 'K27a (BL463): Undo all the way back takes the split back too, one log, no error', JSON.stringify({ d: d ?? (await st()), errors: o.rec.errors.slice(0, 2) }));
  await o.context.close();
});
