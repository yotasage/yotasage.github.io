// Area shell of `npm run ui` (L6a; what it checks is in ui.mjs' head) and the Open Graph image (`--og`), split from ui.mjs
// in K27c. Called by ui.mjs with its helpers.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { areaK8 } from './ui-k8.mjs';
import { waitOverview } from './ui-overview.mjs';
import { OUT, ROOT, dropFiles, logsInfo, noOverflow, openPage, readout, waitSummary } from './ui-site.mjs';

const B_OWNER_MS = 1500;

// ── A synthetic A1.CSV that continues the owner's A0.CSV (HMC8012 text, the last readings again) ───────────────────
function continuation(a0, rows = 3000) {
  const lines = a0.split(/\r?\n/);
  const date = /"Date:";\s*(\d{4})-(\d{2})-(\d{2})/.exec(a0);
  const head = lines.findIndex((l) => /^"DCV\[V\];Flag;Timestamp";/.test(l));
  const data = lines.slice(head + 1).filter((l) => /;\d{2}:\d{2}:\d{2}:\d{3}$/.test(l));
  const tod = (l) => {
    const m = /(\d{2}):(\d{2}):(\d{2}):(\d{3})$/.exec(l);
    return ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4];
  };
  let days = 0;
  for (let k = 1; k < data.length; k++) if (tod(data[k]) < tod(data[k - 1])) days++;
  const day0 = new Date(+date[1], +date[2] - 1, +date[3] + days);
  const lastMs = day0.getTime() + tod(data[data.length - 1]);
  const p2 = (v) => String(v).padStart(2, '0');
  const clock = (ms, withMs) => {
    const d = new Date(ms);
    return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}${withMs ? `:${String(d.getMilliseconds()).padStart(3, '0')}` : ''}`;
  };
  const first = lastMs + 1000;
  const fd = new Date(first);
  const values = data.slice(-rows).map((l) => l.split(';')[0]);
  const body = values.map((v, k) => `${v};;${clock(first + k * 1000, true)}`);
  const text =
    '"Rohde&Schwarz HMC8012 -Log-File"\n' +
    `"Date:"; ${fd.getFullYear()}-${p2(fd.getMonth() + 1)}-${p2(fd.getDate())}\n` +
    `"Start Time:"; ${clock(first, false)}\n"Stop Time:"; ${clock(first + (rows - 1) * 1000, false)}\n` +
    '\n"Measurement Settings:"\n#ADC Rate;Slow\r\n#AC Filter;------\r\n#Input Imp.;10M\r\n' +
    '\n\n"Logging Settings:"\n#Mode;Unlimited\r\n#Logging Interval[s];1.000\r\n#Specified Logging Count;------\r\n#Specified Logging Time[s];------\r\n' +
    `\n"Actual Count:";${String(rows).padEnd(14)};\n\n\n"DCV[V];Flag;Timestamp";\n` +
    body.join('\n');
  return text;
}

// ── Area: shell ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function areaShell(browser, base, flags, { ok, ownerDir }) {
  console.log('\n=== area shell');
  // 1. Start screen, no request outside the site.
  const { context, page, rec } = await openPage(browser, base);
  ok(await page.locator('[data-testid=inl-start]').isVisible(), 'start area shown with nothing open');
  ok(await page.locator('[data-testid=inl-status-note]').isVisible(), 'status note at the top');
  ok((await page.locator('[data-testid=inl-home]').getAttribute('href')) === '/', 'home link');
  // 2. The example.
  await page.evaluate(() => (window.__inlT0 = performance.now()));
  await page.click('[data-testid=inl-start-example]');
  const exMs = await waitSummary(page, { logs: 2 });
  ok(exMs !== null, 'example opens to the summary', exMs !== null ? `${Math.round(exMs)} ms` : 'timed out');
  let info = await logsInfo(page);
  ok(info.logs.length === 2 && info.logs.every((l) => l.parts.length === 2 && l.reasons[1] === 'continues'), 'example: two logs of two files each, the second continuing', JSON.stringify(info.logs.map((l) => `${l.name}: ${l.parts.join('+')}`)));
  ok(info.pair === 'suggested', 'example: the pair is suggested', String(info.pair));
  ok(/ahead/.test(info.chip ?? '') && Math.abs(info.aheadMs - 28_973_000) < 3000, 'example: clock chip near 8 h 02 min 53 s ahead', info.chip ?? '');
  await page.click('[data-testid=inl-pair-accept]');
  const accMs = await waitSummary(page, { logs: 2, pair: true });
  ok(accMs !== null, 'accepting the pair shows the differential');
  console.log(JSON.stringify(await readout(page), null, 1));
  await page.click('[data-testid=inl-undo]');
  ok(await page.waitForFunction(() => document.querySelector('[data-testid=inl-pair]')?.dataset.state === 'suggested', null, { timeout: 10000 }).then(() => true, () => false), 'undo: back to the suggestion');
  await page.click('[data-testid=inl-redo]');
  ok(await page.waitForFunction(() => document.querySelector('[data-testid=inl-pair]')?.dataset.state === 'accepted', null, { timeout: 10000 }).then(() => true, () => false), 'redo: paired again');
  await waitSummary(page, { pair: true });
  const before = (await logsInfo(page)).aheadMs;
  await page.click('[data-testid=inl-clock-later]');
  const moved = await page.waitForFunction((b) => {
    const v = Number(document.querySelector('[data-testid=inl-clock-chip]')?.dataset.aheadMs);
    return Math.abs(v - b) > 500 && document.querySelector('[data-testid=inl-clock-chip]')?.dataset.typed === 'true' ? v : null;
  }, before, { timeout: 10000 }).then((h) => h.jsonValue(), () => null);
  ok(moved !== null && Math.abs(moved - before - 1000) < 50, 'clock nudge +1 reading', `${before} → ${moved}`);
  await page.click('[data-testid=inl-undo]');
  const back = await page.waitForFunction(() => document.querySelector('[data-testid=inl-clock-chip]')?.dataset.typed === 'false' ? Number(document.querySelector('[data-testid=inl-clock-chip]').dataset.aheadMs) : null, null, { timeout: 10000 }).then((h) => h.jsonValue(), () => null);
  ok(back !== null && Math.abs(back - before) < 1, 'undo of the nudge: the fitted clock again', `${back} ${JSON.stringify(await page.evaluate(() => ({ chip: document.querySelector('[data-testid=inl-clock-chip]')?.dataset, undo: document.querySelector('[data-testid=inl-undo]')?.title })))}`);
  if (flags.shots) {
    await waitSummary(page, { pair: true });
    await page.screenshot({ path: join(OUT, 'ui-example.png') });
  }
  ok(rec.outside.length === 0, 'no request outside the site', rec.outside.slice(0, 3).join(' '));
  ok(rec.errors.length === 0, 'no page errors', rec.errors.join(' | '));
  await context.close();

  // 3. The owner's A0 and B0, then a synth A1.
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) console.log(`SKIP owner's logs: ${a0p} or ${b0p} not found`);
  else {
    const o = await openPage(browser, base, flags.shots ? { deviceScaleFactor: 0.69 } : {});
    const a0 = readFileSync(a0p);
    const b0 = readFileSync(b0p);
    // Timed from the drop on a fresh page, as a visitor's first drop: the worker is made then, inside the budget.
    await dropFiles(o.page, [
      { name: 'A0.CSV', b64: a0.toString('base64') },
      { name: 'B0.CSV', b64: b0.toString('base64') },
    ]);
    const ms = await waitSummary(o.page, { logs: 2 });
    ok(ms !== null && ms <= B_OWNER_MS, `owner's A0 + B0 dropped to logs, clock chip and summary within B-OWNER ${B_OWNER_MS} ms`, ms !== null ? `${Math.round(ms)} ms` : 'timed out');
    // K16 (BL412): `--drops N` (npm run bench --ui) times the drop on N fresh pages and prints their median.
    if (flags.drops > 1) {
      const all = [ms];
      for (let k = 1; k < flags.drops; k++) {
        const q = await openPage(browser, base);
        await dropFiles(q.page, [{ name: 'A0.CSV', b64: a0.toString('base64') }, { name: 'B0.CSV', b64: b0.toString('base64') }]);
        all.push(await waitSummary(q.page, { logs: 2 }));
        await q.context.close();
      }
      const got = all.filter((v) => v !== null).sort((x, y) => x - y);
      const med = got.length ? (got[(got.length - 1) >> 1] + got[got.length >> 1]) / 2 : NaN;
      console.log(`  owner's A0 + B0 dropped, median of ${all.length} page drops: ${Math.round(med)} ms (${all.map((v) => (v === null ? 'timed out' : Math.round(v))).join(', ')})`);
    }
    info = await logsInfo(o.page);
    ok(info.logs.map((l) => l.name).join() === 'A,B', "owner: logs A and B", info.logs.map((l) => l.name).join());
    ok(Math.abs(info.aheadMs - 28_973_002) < 1000, "owner: B's clock 8 h 02 min 53 s ahead", info.chip ?? '');
    console.log(JSON.stringify(await readout(o.page), null, 1));
    await o.page.click('[data-testid=inl-pair-accept]');
    const pms = await waitSummary(o.page, { pair: true });
    ok(pms !== null, 'owner: the pair accepted shows the differential', pms !== null ? `${Math.round(pms)} ms` : 'timed out');
    const pr = await readout(o.page);
    console.log(JSON.stringify(pr[0]));
    ok(/192\.36/.test(pr[0]?.lsb ?? ''), 'owner: differential LSB 192.366 mV (test-files.md)', pr[0]?.lsb ?? '');
    if (flags.shots) await o.page.screenshot({ path: join(OUT, 'ui-owner.png') });
    const a1 = continuation(a0.toString('latin1'));
    await dropFiles(o.page, [{ name: 'A1.CSV', b64: Buffer.from(a1, 'latin1').toString('base64') }]);
    const joined = await o.page.waitForFunction(() => {
      const a = [...document.querySelectorAll('[data-testid=inl-log]')].find((l) => l.dataset.name === 'A');
      return a && a.dataset.parts === '2' ? [...a.querySelectorAll('[data-testid=inl-reason]')].map((r) => r.dataset.kind).join() : null;
    }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => null);
    ok(joined === 'first,continues', 'a synth A1.CSV dropped later joins log A', String(joined));
    const ums = await waitSummary(o.page, { logs: 2, pair: true });
    ok(ums !== null && !(await o.page.locator('[data-testid=inl-error]').count()), 'the results update after A1');
    ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
    await o.context.close();
  }

  // 4. Phone width.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: flags.shots ? 1.6 : 1 });
  let w = await noOverflow(ph.page);
  ok(w.sw <= w.w && w.bw <= w.w, 'phone 390×844: start screen does not overflow sideways', JSON.stringify(w));
  await ph.page.evaluate(() => (window.__inlT0 = performance.now()));
  await ph.page.click('[data-testid=inl-start-example]');
  ok((await waitSummary(ph.page, { logs: 2, chip: false })) !== null, 'phone: the example opens');
  w = await noOverflow(ph.page);
  ok(w.sw <= w.w && w.bw <= w.w, 'phone: results do not overflow sideways', JSON.stringify(w));
  await ph.page.click('[data-testid=inl-sheet-left]');
  await ph.page.locator('[data-testid=inl-clock-chip]').waitFor({ timeout: 10000 }).catch(() => {});
  w = await noOverflow(ph.page);
  const sheet = await ph.page.locator('[data-testid=inl-logs]').boundingBox();
  ok(w.sw <= w.w && sheet && sheet.x >= 0 && sheet.x + sheet.width <= 390.5, 'phone: the Logs sheet fits the width', JSON.stringify({ ...w, sheet }));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K8: the status line and notes (ui-k8.mjs).
  await areaK8(browser, base, { ok, openPage, waitSummary });
}

export async function og(browser, base) {
  const { context, page } = await openPage(browser, base, { viewport: { width: 1200, height: 630 } });
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true });
  // L6b, V2b: the overview of the accepted pair (A − B with its bands), the status note closed so it has the room.
  await waitOverview(page, 1);
  await page.click('[data-testid=inl-status-note] button');
  // Off the canvas in steps, so it sees the pointer leave and draws no hover line.
  await page.mouse.move(100, 560, { steps: 8 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await page.screenshot({ path: join(ROOT, 'public', 'og', 'inl-dnl.png') });
  console.log('wrote public/og/inl-dnl.png');
  await context.close();
}
