// The real Pico 2's rows (test-files.md "What to check on it", S6b), in the dedicated Edge profile
// scripts/harness/serial/.edge-profile/ (git-ignored) where the owner grants the port once:
//   node pico.mjs <base URL> --grant   Edge opens visibly on the page and presses "Connect a port"; the owner picks the
//                                      Pico (USB 0x2E8A:0x0009) in Edge's chooser and presses Connect, once. The port is
//                                      left open in the page's kept state, so the next load reopens it with no chooser.
//   node pico.mjs <base URL>           the hardware rows, headless in that profile: SKIP when no granted 0x2E8A:0x0009
//                                      port is there or it does not open (another program holds it).
// Only what test-files.md allows is sent (help, an unknown word, sine 2000 and back to sine 1000); never 1200 baud;
// no chooser is left open (the grant run closes Edge after its wait). Written in S6b and run there on its skip path
// only: the first run with the board may need small fixes to the rows.

import { join } from 'node:path';
import { HERE, printSummary, record } from './lib.mjs';

const G = 'pico';
const ROUTE = '/serial-monitor/main';
const PROFILE = join(HERE, '.edge-profile');
const base = (process.argv[2] ?? '').replace(/\/$/, '');
const grant = process.argv.includes('--grant');
if (!/^http/.test(base)) {
  console.log('usage: node pico.mjs <base URL> [--grant]');
  process.exit(2);
}
const t0 = performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { chromium } = await import('playwright-core');
// Through the shared kit, on this harness's own kept profile: Edge signed out, with one --disable-features that holds
// Playwright's own list and msImplicitSignin, seen on chrome://version before the kit hands the context over (BL506).
const { launchPersistent } = await import('../kit/index.mjs');
const { context } = await launchPersistent(PROFILE, { chromium, headless: !grant, viewport: { width: 1440, height: 900 } });
const page = context.pages()[0] ?? (await context.newPage());

const picoSource = () => page.evaluate(async () => {
  const src = window.__serial?.sources().find((s) => s.kind === 'port');
  if (!src) return null;
  const m = window.__serial.client.mirrors.get(src.id);
  return m ? { id: src.id, state: m.state.kind, end: m.end } : null;
});
async function until(fn, ms, every = 250) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(every);
  }
}
/** The source's lines from `from` with their stamps. */
const lines = (id, from = 0) => page.evaluate(async ([i, f]) => {
  const m = window.__serial.client.mirrors.get(i);
  const a = Math.max(f, m.first);
  m.want(a, m.end);
  for (let k = 0; k < 100 && m.end > a && !(m.has(a) && m.has(m.end - 1)); k++) await new Promise((r) => setTimeout(r, 10));
  const out = [];
  for (let n = a; n < m.end; n++) if (m.has(n)) out.push({ n, text: m.text(n), time: m.time(n) });
  return out;
}, [id, from]);
async function send(text) {
  await page.fill('[data-testid=serial-send-field]', text);
  await page.press('[data-testid=serial-send-field]', 'Enter');
}

try {
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
  if (grant) {
    await page.click('[data-testid=serial-start-connect]');
    console.log('In the Edge window: choose the Pico 2 (USB serial, 0x2E8A:0x0009) and press Connect. Waiting 5 minutes.');
    const src = await until(async () => {
      const s = await picoSource();
      return s?.state === 'open' ? s : null;
    }, 300_000, 1000);
    record(G, 'grant: the Pico chosen and open in .edge-profile', !!src, src ? `${src.id} open, ${src.end} lines` : 'no port chosen within 5 minutes');
    await sleep(3000);
  } else {
    const has = await page.evaluate(async () => (await navigator.serial.getPorts()).some((p) => {
      const i = p.getInfo();
      return i.usbVendorId === 0x2e8a && i.usbProductId === 0x0009;
    }));
    const src = has ? await until(async () => {
      const s = await picoSource();
      return s?.state === 'open' ? s : null;
    }, 15000) : null;
    if (!src) {
      record(G, 'the Pico 2 rows', null, has ? 'SKIP: the granted Pico did not reopen within 15 s (unplugged, or another program holds it)' : 'SKIP: no granted 0x2E8A:0x0009 port in .edge-profile (run `node pico.mjs <base> --grant` once)');
    } else {
      const S = src.id;
      // Help on open, status lines a second apart with CRLF taken as one line end.
      await sleep(6500);
      let ls = await lines(S);
      record(G, 'the help text arrives on open', ls.some((l) => l.text.startsWith('Commands (type one and press Enter):')), `${ls.length} lines`);
      const st = ls.filter((l) => /^Internal, \d+ samples\/s/.test(l.text) || /, U10 /.test(l.text));
      const iv = st.slice(1).map((l, i) => l.time - st[i].time);
      const between = st.length >= 2 ? ls.filter((l) => l.n > st[0].n && l.n < st[st.length - 1].n && !st.includes(l)) : [];
      record(G, 'status lines about 1 s apart, CRLF found (no empty line between, no CR left)', st.length >= 4 && iv.every((x) => x > 990 && x < 1010) && between.length === 0 && !ls.some((l) => l.text.endsWith('\r')),
        `${st.length} status lines, intervals ${iv.map((x) => x.toFixed(1)).join(', ')} ms; ${between.length} other lines between`);
      // A command and its echo; an unknown word.
      let from = (await picoSource()).end;
      await send('help');
      ls = await until(async () => {
        const l = await lines(S, from);
        return l.some((x) => x.text.startsWith('Commands (')) ? l : null;
      }, 3000);
      record(G, 'help: the echo "> help" and the help text', !!ls && ls.some((x) => x.text === '> help'), ls ? `${ls.length} lines` : 'no answer');
      from = (await picoSource()).end;
      await send('zzz');
      ls = await until(async () => {
        const l = await lines(S, from);
        return l.some((x) => /Unknown command/i.test(x.text)) ? l : null;
      }, 3000);
      record(G, 'an unknown word: "Unknown command"', !!ls, ls ? ls.map((x) => x.text).join(' | ').slice(0, 160) : 'no answer');
      // Loggers: the waveform follows sine 2000 within a line; the temperature matches nothing (no sensor).
      const add = (spec) => page.evaluate((s) => window.__serialLoggers.api.addSpec(s, true), spec);
      const wave = await add({ name: 'pico-wave', format: 'csv', capture: { kind: 'regex', pattern: String.raw`(?<wave>sine|ramp|triangle|square|dc) (?<hz>[\d.]+) Hz` }, columns: ['time', 'wave', 'hz'] });
      const temp = await add({ name: 'pico-temp', format: 'csv', capture: { kind: 'regex', pattern: String.raw`U10 (?<temp>-?\d+(?:\.\d+)?) C` }, columns: ['time', 'temp'] });
      await sleep(1500);
      from = (await picoSource()).end;
      await send('sine 2000');
      const follows = await until(async () => {
        const l = await lines(S, from);
        const i = l.findIndex((x) => /sine 2000(\.0+)? Hz/.test(x.text));
        return i >= 0 && i <= 3 ? l[i].text : null;
      }, 4000);
      const infos = await page.evaluate(() => Object.values(window.__serialLoggers.infos()));
      const w = infos.find((x) => x.name === 'pico-wave'), tp = infos.find((x) => x.name === 'pico-temp');
      record(G, 'a waveform logger follows sine 2000 within one line', !!follows && !!w && w.records > 0, `${follows ?? 'no sine 2000 line'}; ${w ? `${w.records} records` : 'no logger'}`);
      record(G, 'a temperature logger matches nothing (no sensor)', !!tp && tp.records === 0 && tp.lines > 0, tp ? `${tp.records} records of ${tp.lines} lines` : 'no logger');
      await send('sine 1000');
      await sleep(1500);
      // Close and open again: the help text comes again.
      await page.click(`[data-testid=serial-port-row][data-id="${S}"]`).catch(() => {});
      await page.click('[data-testid=serial-port-stop]').catch(() => {});
      const closed = await until(async () => ((await picoSource())?.state === 'closed' ? true : null), 5000);
      from = (await picoSource())?.end ?? 0;
      await page.click('[data-testid=serial-port-open-again]').catch(() => {});
      const again = await until(async () => {
        const l = await lines(S, from);
        return l.some((x) => x.text.startsWith('Commands (')) ? l.length : null;
      }, 5000);
      record(G, 'close and open again: the help text again', !!closed && !!again, `closed ${!!closed}, ${again ?? 0} lines after`);
      for (const id of [wave, temp]) await page.evaluate((i) => window.__serialLoggers.api.remove(i), id).catch(() => {});
    }
  }
} catch (e) {
  record(G, 'pico.mjs ran to the end', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
} finally {
  await context.close().catch(() => {});
}
process.exit(printSummary(t0) ? 1 : 0);
