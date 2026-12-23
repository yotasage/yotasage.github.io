// Area `connect` (S5a2): the Ports panel and the port's Inspector against the fake Web Serial with three ports: two
// identical Raspberry Pi Pico 2 boards (0x2E8A:0x0009, lab-board programs) and an FTDI adapter (GPS program) whose
// grant is lost on unplug. Open with the profile's settings and change them (the port reopens, the profile keeps
// them); the 1200-baud choice asks first and the confirmed touch goes through the client; counters, signals and the
// RX/TX lights move; unplug → waiting → replug reopens; a lost grant shows Reconnect; after a reload the ports reopen
// (D27), a missing one is named, two identical boards for one profile ask; Reopen after a reload off keeps them shut.
// Screenshots at 1440, 1024 and 390 px.

import { installFakeSerial, record } from './lib.mjs';
import { ROUTE, session, shot, showRight, waitFor } from './ui-lib.mjs';

const G = 'connect';
const PICO = { vendorId: 0x2e8a, productId: 0x0009 };
const PORTS = [
  { device: 'lab-board', usb: PICO },
  { device: 'lab-board', usb: PICO, seed: 7 },
  { device: 'gps-receiver', usb: { vendorId: 0x0403, productId: 0x6001 }, persistent: false },
];
const PICO_NAME = 'Raspberry Pi Pico 2 (RP2350)';
const FTDI_NAME = 'FTDI FT232R';

const srcs = (page) => page.evaluate(() => window.__serial.sources().filter((s) => s.kind === 'port').map((s) => ({ id: s.id, name: s.name, settings: s.settings })));
const info = (page, id) =>
  page.evaluate((i) => {
    const c = window.__serial.client;
    const m = c?.mirrors.get(i);
    const sp = c?.specs.get(i)?.spec;
    // `asked`: the client's last open of it was taken (false after a close or a refused open)
    return m ? { state: m.state.kind, st: m.state, counters: m.counters, baud: sp?.settings?.baudRate, parity: sp?.settings?.parity, touch: !!sp?.confirmTouch, asked: !!c?.specs.get(i)?.open } : null;
  }, id);
const rowState = (page, id) => page.evaluate((i) => document.querySelector(`li[data-id="${i}"]`)?.getAttribute('data-state') ?? null, id);
const rowText = (page, id) => page.evaluate((i) => document.querySelector(`li[data-id="${i}"] [data-testid=serial-port-state]`)?.textContent ?? '', id);
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('serial.ports') || '{"ports":[]}').ports.map((p) => ({ id: p.id, baud: p.settings.baudRate, parity: p.settings.parity, openCount: p.openCount, reopen: p.reopen })));
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const message = (page) => text(page, '[data-testid=serial-status-message]');

async function newPage(browser, bundle) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await installFakeSerial(context, { ports: PORTS, bundle });
  // A reload keeps what the test says the browser keeps: grants (__fakeGrant) and unplugged devices (__fakeUnplug).
  await context.addInitScript(() => {
    try {
      localStorage.setItem('site.theme', 'light');
      window.__serialPortsTrace = [];
      const f = globalThis.__fakeSerial;
      if (f && f.isHub) {
        for (const s of JSON.parse(localStorage.getItem('__fakeGrant') || '[]')) f.grant(s);
        for (const s of JSON.parse(localStorage.getItem('__fakeUnplug') || '[]')) f.unplug(s);
      }
    } catch {
      // opaque origin
    }
  });
  // BL738: UI_SLOW_INSPECTOR=1500 makes the Inspector's quarter-second read of the counters that many ms, so a row
  // that reads a count once, without waiting for it, fails every time instead of now and then.
  const slow = Number(process.env.UI_SLOW_INSPECTOR) || 0;
  if (slow) await context.addInitScript((ms) => {
    const real = window.setInterval;
    window.setInterval = (fn, every, ...rest) => real(fn, every === 250 ? ms : every, ...rest);
  }, slow);
  const page = await context.newPage();
  page.on('pageerror', (e) => session.pageErrors.push({ area: G, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => {
    if (m.type() === 'error') session.consoleErrors.push({ area: G, text: m.text().slice(0, 300) });
  });
  page.on('request', (r) => session.requests.push({ area: G, url: r.url() }));
  return { context, page };
}

async function load(page, base) {
  await page.goto(base + ROUTE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-testid=serial-shell]', { timeout: 30000 });
}

/** Opens the Ports panel when a narrow screen left it as a rail (the layout is kept across reloads). */
async function showPorts(page) {
  await page.waitForTimeout(300);
  if (await page.locator('[data-testid=serial-ports]').count()) return;
  await page.click('[data-testid=serial-toggle-left]');
  await page.waitForSelector('[data-testid=serial-ports]', { timeout: 3000 });
}

/** Chooses fake slot `slot` in the next chooser and clicks `sel`; resolves with the new port source once open. */
async function connect(page, slot, sel) {
  const before = new Set((await srcs(page)).map((s) => s.id));
  await page.evaluate((s) => window.__fakeSerial.choose(s), slot);
  await page.click(sel);
  return waitFor(page, async () => {
    const s = (await srcs(page)).find((x) => !before.has(x.id));
    if (!s) return null;
    const i = await info(page, s.id);
    return i?.state === 'open' ? { ...s, ...i } : null;
  }, 10000);
}

export async function runConnect(browser, base, bundle) {
  const { context, page } = await newPage(browser, bundle);
  try {
    await load(page, base);
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });

    // 1. Connect a port: the profile's defaults, the name from the USB IDs, the Inspector opens beside it.
    const a = await connect(page, 0, '[data-testid=serial-start-connect]');
    const insp = a && (await page.locator('[data-testid=serial-inspector]').isVisible());
    record(G, 'connect opens with the profile (115200 8N1), named, Inspector shown', !!a && a.name === PICO_NAME && a.baud === 115200 && !!insp, a ? `${a.name}, ${a.settings}, Inspector ${insp}` : 'not open');
    if (!a) return;
    const A = a.id;

    // 2. Settings: a new baud and parity reopen the port and are kept for this kind of device.
    await page.selectOption('[data-testid=serial-insp-baud]', '9600');
    const b1 = await waitFor(page, async () => {
      const i = await info(page, A);
      return i?.state === 'open' && i.baud === 9600 && (await rowText(page, A)).startsWith('9600 8N1') ? i : null;
    }, 8000);
    await page.selectOption('[data-testid=serial-insp-parity]', 'even');
    const b2 = await waitFor(page, async () => {
      const i = await info(page, A);
      return i?.state === 'open' && i.parity === 'even' && (await rowText(page, A)).startsWith('9600 8E1') ? i : null;
    }, 8000);
    const k1 = (await kept(page)).find((p) => p.id === 'usb:2e8a:0009');
    record(G, 'baud and parity reopen the port and are kept', !!b1 && !!b2 && k1?.baud === 9600 && k1?.parity === 'even', `row "${await rowText(page, A)}", kept ${JSON.stringify(k1)}`);
    await page.selectOption('[data-testid=serial-insp-parity]', 'none');
    await page.selectOption('[data-testid=serial-insp-baud]', '115200');
    // BL615: the client's settings and the mirror's state alone also look right when the last open was refused (the
    // port then still runs with the settings before), so the row asks the page's own state of the port too.
    const settled = async (baud, parity) => {
      const i = await info(page, A);
      return i?.state === 'open' && i.baud === baud && i.parity === parity && i.asked && (await rowState(page, A)) === 'open';
    };
    const restored = await waitFor(page, () => settled(115200, 'none'), 8000);
    await page.waitForTimeout(400);
    const stays = await settled(115200, 'none');
    record(G, 'two quick changes in a row both stay (115200 8N1 again)', !!restored && stays, restored && stays ? 'open at 115200 8N1' : `row ${await rowState(page, A)} "${(await message(page)).slice(0, 70)}" ${JSON.stringify(await info(page, A)).slice(0, 200)} kept ${JSON.stringify((await kept(page))[0])} trace ${(await page.evaluate(() => window.__serialPortsTrace)).join(' | ').slice(-900)}`);

    // BL615 (D723): a change made the moment a reopen's open is answered, while the page has not yet heard that the
    // port is open. The worker answers an open at once and tells the port's state with its next batch, a frame or
    // more later (longer on a busy computer); here that wait is made on purpose: from the moment an open is asked
    // (the page having heard of the close) the worker's batches are kept back, until 80 ms after the open's answer
    // or the next open. Seven changes, each as the open before it is answered; every one reopens the port and none
    // is refused.
    const chain = await page.evaluate(async (id) => {
      const c = window.__serial.client;
      const real = c.openSource;
      const steps = [['baud', '9600'], ['parity', 'none'], ['baud', '115200'], ['parity', 'even'], ['baud', '9600'], ['parity', 'none'], ['baud', '115200']];
      const set = (what, v) => {
        const el = document.querySelector(`[data-testid=serial-insp-${what}]`);
        el.value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      let done = 0;
      let opens = 0;
      let refused = '';
      // the worker's batches (the port's state among them) kept back while `holding`, then given in their order
      const receive = c.receive;
      const kept = [];
      let holding = false;
      let turn = 0;
      c.receive = function late(m) {
        if (holding && m.type === 'batch') kept.push(m);
        else receive.call(this, m);
      };
      const release = () => {
        holding = false;
        for (const m of kept.splice(0)) receive.call(c, m);
      };
      c.openSource = async function slowed(...a) {
        if (a[0] !== id) return real.apply(this, a);
        const mine = ++turn;
        release();
        const until = performance.now() + 2000;
        while (c.mirrors.get(id)?.state.kind !== 'closed' && performance.now() < until) await new Promise((r) => setTimeout(r, 5));
        holding = true;
        const later = (ms) => setTimeout(() => {
          if (turn === mine) release();
        }, ms);
        later(2500);
        try {
          const r = await real.apply(this, a);
          opens++;
          later(80);
          if (done < steps.length) set(...steps[done++]);
          return r;
        } catch (e) {
          refused = String(e?.message ?? e);
          release();
          throw e;
        }
      };
      set('parity', 'even');
      const end = performance.now() + 15000;
      while (performance.now() < end && !refused && !(done === steps.length && opens === steps.length + 1)) await new Promise((r) => setTimeout(r, 25));
      c.openSource = real;
      release();
      delete c.receive;
      return { done, opens, refused, of: steps.length };
    }, A);
    const chained = await waitFor(page, () => settled(115200, 'none'), 8000);
    record(G, 'BL615: a change made as a reopen is answered, before the page has heard that the port is open, reopens it: seven in a row, none refused',
      chain.done === chain.of && chain.opens === chain.of + 1 && chain.refused === '' && !!chained,
      `${chain.done} of ${chain.of} changes, ${chain.opens} opens, refused "${chain.refused}"; row ${await rowState(page, A)}, ${JSON.stringify(await info(page, A)).slice(0, 160)}; "${(await message(page)).slice(0, 70)}"`);

    // 3. D17: 1200 baud on a Raspberry Pi board asks first; Cancel changes nothing; the confirmed touch goes through.
    await page.selectOption('[data-testid=serial-insp-baud]', '1200');
    const asked = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=serial-touch-dialog]')?.open === true), 2000);
    const still = await info(page, A);
    const askText = await text(page, '[data-testid=serial-touch-dialog]');
    await page.click('[data-testid=serial-touch-cancel]');
    const shut = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=serial-touch-dialog]')?.open === false), 2000);
    const sel = await page.inputValue('[data-testid=serial-insp-baud]');
    record(G, '1200 baud on a 0x2E8A port asks first; Cancel keeps it open at 115200', !!asked && /BOOTSEL/.test(askText) && still?.baud === 115200 && still?.state === 'open' && !!shut && sel === '115200', `asked ${!!asked}, open at ${still?.baud}, select ${sel}`);
    await page.click('[data-testid=serial-insp-bootsel]');
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=serial-touch-dialog]')?.open === true), 2000);
    await page.click('[data-testid=serial-touch-go]');
    const touched = await waitFor(page, async () => {
      const i = await info(page, A);
      return i && i.baud === 1200 && i.touch && i.state === 'closed' ? i : null;
    }, 8000);
    const k2 = (await kept(page)).find((p) => p.id === 'usb:2e8a:0009');
    record(G, 'the confirmed touch opens at 1200 with the flag through the client, then closes', !!touched && k2?.baud === 115200 && /BOOTSEL/.test(await message(page)), touched ? `closed, profile keeps ${k2?.baud}; "${(await message(page)).slice(0, 60)}"` : JSON.stringify(await info(page, A)));
    await page.click(`li[data-id="${A}"] [data-testid=serial-port-open-again]`);
    const again = await waitFor(page, async () => {
      const i = await info(page, A);
      return i?.state === 'open' && i.baud === 115200 && !i.touch ? i : null;
    }, 8000);
    record(G, 'Open again opens at the profile\'s baud without the touch', !!again, again ? 'open at 115200' : JSON.stringify(await info(page, A)));

    // 4. D29: the RX light blinks with each line, TX with a send; counters, an injected error, signals.
    const rx = await waitFor(page, () => page.evaluate((i) => !!document.querySelector(`li[data-id="${i}"] [data-light=rx][data-on]`), A), 4000, 20);
    await page.evaluate((i) => window.__serial.client.send(i, 'help\r\n'), A);
    const tx = await waitFor(page, () => page.evaluate((i) => !!document.querySelector(`li[data-id="${i}"] [data-light=tx][data-on]`), A), 2000, 15);
    const rate = await waitFor(page, async () => {
      const r = await text(page, `li[data-id="${A}"] [data-testid=serial-port-rate]`);
      return /^0 B\/s in/.test(r) ? null : r;
    }, 4000);
    // The Inspector reads the counters four times a second, the row's lights and rate on a timer of their own: the
    // counts are waited for, not read once (BL738: read once, the sent bytes were still "0 B" in two runs of five).
    const counts = () => Promise.all([text(page, '[data-testid=serial-insp-count-rxBytes]'), text(page, '[data-testid=serial-insp-count-txBytes]')]);
    const moved = await waitFor(page, async () => {
      const [r, x] = await counts();
      return r !== '0 B' && x === '6 B' ? [r, x] : null;
    }, 4000);
    const [rxN, txN] = moved || (await counts());
    record(G, 'RX and TX lights blink; rates and byte counts move (6 B sent)', !!rx && !!tx && !!rate && !!moved, `rx ${!!rx}, tx ${!!tx}, "${rate}", received ${rxN}, sent ${txN}`);
    await page.evaluate(() => window.__fakeSerial.inject(0, 'FramingError'));
    const fr = await waitFor(page, async () => ((await text(page, '[data-testid=serial-insp-count-framing]')) === '1' ? true : null), 4000);
    const inputs = await text(page, '[data-testid=serial-insp-inputs]');
    const dis = await page.evaluate(() => document.querySelector('[data-testid=serial-insp-dtr]')?.disabled);
    const t0 = Date.now();
    await page.click('[data-testid=serial-insp-dtr]');
    const trace = [];
    const dtrOff = await waitFor(page, async () => {
      const i = await info(page, A);
      const pressed = await page.getAttribute('[data-testid=serial-insp-dtr]', 'aria-pressed');
      trace.push(`${i?.counters?.dtr ? 1 : 0}${pressed === 'true' ? 1 : 0}${i?.state?.[0]}`);
      const err = await page.locator('[data-testid=serial-status-message][data-kind=error]').count();
      return pressed === 'false' && i.state === 'open' && err === 0;
    }, 4000, 200);
    const dtrMs = Date.now() - t0;
    const why = dtrOff ? '' : `disabled ${dis}, trace ${trace.join(' ')}`;
    record(G, 'a framing error is counted; inputs "not reported"; DTR switches off', !!fr && /not reported/.test(inputs) && !!dtrOff, `framing ${fr ? 1 : 0}, inputs "${inputs.replace(/^Inputs/, '')}", DTR off ${!!dtrOff} in ${dtrMs} ms ${why}`);

    // D124: the lab board writes nothing while DTR is off, yet RTS and a break reach the Inspector at once, and DTR on
    // brings the help text back. (Before D124 the worker sent counters only with new data.)
    const endOf = () => page.evaluate((i) => window.__serial.client.mirrors.get(i).end, A);
    const pressed = (k) => page.getAttribute(`[data-testid=serial-insp-${k}]`, 'aria-pressed');
    await page.waitForTimeout(1300);
    const e0 = await endOf();
    const t1 = Date.now();
    await page.click('[data-testid=serial-insp-rts]');
    const rtsOff = await waitFor(page, async () => (await pressed('rts')) === 'false' && (await info(page, A))?.counters?.rts === false, 2000, 10);
    const rtsMs = Date.now() - t1;
    await page.evaluate((i) => {
      const seen = (window.__brkSeen = []);
      const m = window.__serial.client.mirrors.get(i);
      const t = performance.now();
      const loop = () => {
        const b = !!m.counters?.brk;
        if (seen.length === 0 ? b : seen[seen.length - 1].b !== b) seen.push({ b, ms: Math.round(performance.now() - t) });
        if (performance.now() - t < 1500) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }, A);
    await page.click('[data-testid=serial-insp-break]');
    await page.waitForTimeout(1000);
    const brk = await page.evaluate(() => window.__brkSeen);
    const e1 = await endOf();
    const brkOk = brk.length >= 2 && brk[0].b && brk[0].ms < 500 && !brk[1].b && brk[1].ms < 900;
    await page.click('[data-testid=serial-insp-rts]');
    await page.click('[data-testid=serial-insp-dtr]');
    const dtrOn = await waitFor(page, async () => (await pressed('dtr')) === 'true' && (await pressed('rts')) === 'true' && (await endOf()) > e1, 3000, 20);
    record(G, 'D124: with DTR off the board is silent, yet RTS off shows within 0.5 s and a break on and off; DTR on brings data back',
      !!rtsOff && rtsMs < 500 && brkOk && e1 === e0 && !!dtrOn,
      `RTS off shown in ${rtsMs} ms; break ${brk.map((x) => `${x.b ? 'on' : 'off'}@${x.ms}`).join(' ') || 'never seen'}; lines ${e0} → ${e1} while silent; DTR on ${dtrOn ? 'brings lines' : 'no data'}`);

    // 5. D16: unplug → waiting → replug reopens with a reconnect counted.
    await page.evaluate(() => window.__fakeSerial.unplug(0));
    const waiting = await waitFor(page, async () => ((await rowState(page, A)) === 'waiting' && /Waiting for/.test(await rowText(page, A)) ? await rowText(page, A) : null), 5000);
    await page.evaluate(() => window.__fakeSerial.replug(0));
    const back = await waitFor(page, async () => {
      const i = await info(page, A);
      return i?.state === 'open' && i.counters?.reconnects >= 1 && (await text(page, '[data-testid=serial-insp-count-reconnects]')) === '1' ? i : null;
    }, 8000);
    record(G, 'unplug → waiting → replug reopens', !!waiting && !!back, `"${waiting}" → ${back ? 'open, 1 reconnect' : JSON.stringify(await info(page, A))}`);

    // BL669 (D726): a baud rate chosen while the port waits for its device is what the port opens with when the
    // device is back: one open, at the new rate, and none at the old one. Then back to 115200 the same way.
    {
      const opens = () => page.evaluate(() => window.__fakeSerial.opened(0));
      const lostAndBack = async (baud) => {
        const n0 = (await opens()).length;
        await page.evaluate(() => window.__fakeSerial.unplug(0));
        const lost = await waitFor(page, async () => (await rowState(page, A)) === 'waiting', 5000);
        await page.selectOption('[data-testid=serial-insp-baud]', String(baud));
        const keptIt = await waitFor(page, async () => (await kept(page)).find((p) => p.id === 'usb:2e8a:0009')?.baud === baud, 4000);
        // the worker has heard of the change before the device is back (the page's own answer from it)
        const heard = await waitFor(page, async () => (await info(page, A))?.baud === baud, 4000);
        await page.evaluate(() => window.__fakeSerial.replug(0));
        const open = await waitFor(page, async () => {
          const i = await info(page, A);
          return i?.state === 'open' && (await rowState(page, A)) === 'open' && (await rowText(page, A)).startsWith(`${baud} 8N1`);
        }, 8000);
        await page.waitForTimeout(600); // the check is that nothing opens the port a second time
        return { ok: !!lost && !!keptIt && !!heard && !!open, since: (await opens()).slice(n0), lost: !!lost, keptIt: !!keptIt, heard: !!heard, open: !!open };
      };
      const down = await lostAndBack(9600);
      const lines = await waitFor(page, async () => {
        const n = (await info(page, A))?.counters?.rxBytes ?? 0;
        return n > 0;
      }, 6000);
      const up = await lostAndBack(115200);
      record(G, 'BL669: a baud rate chosen while the port waits for its device is the one it opens with (one open each time, never at the old rate)',
        down.ok && up.ok && down.since.join() === '9600' && up.since.join() === '115200' && !!lines,
        `to 9600: opens ${JSON.stringify(down.since)} (lost ${down.lost}, kept ${down.keptIt}, worker heard ${down.heard}, open ${down.open}), reads ${!!lines}; back to 115200: opens ${JSON.stringify(up.since)} (lost ${up.lost}, kept ${up.keptIt}, worker heard ${up.heard}, open ${up.open}); row "${await rowText(page, A)}"`);
    }

    // 6. A second, identical board: its own row, told apart by number.
    const b = await connect(page, 1, '[data-testid=serial-ports-connect]');
    record(G, 'a second identical board opens with a numbered name', !!b && b.name === `${PICO_NAME} · 2`, b ? b.name : 'not open');

    // 7. D52: the FTDI's grant is lost on unplug: after the wait the row shows Reconnect, which opens it again.
    const f = await connect(page, 2, '[data-testid=serial-ports-connect]');
    let grant = false;
    if (f) {
      await page.evaluate(() => window.__fakeSerial.unplug(2));
      await waitFor(page, async () => (await rowState(page, f.id)) === 'waiting', 4000);
      await page.evaluate(() => window.__fakeSerial.replug(2));
      const btn = await waitFor(page, () => page.locator(`li[data-id="${f.id}"] [data-testid=serial-port-reconnect]`).isVisible(), 8000);
      await page.evaluate(() => window.__fakeSerial.choose(2));
      if (btn) await page.click(`li[data-id="${f.id}"] [data-testid=serial-port-reconnect]`);
      grant = !!btn && !!(await waitFor(page, async () => (await info(page, f.id))?.state === 'open', 8000));
    }
    record(G, 'grant lost → Reconnect → open', !!f && f.name === FTDI_NAME && grant, f ? `${f.name}: ${JSON.stringify((await info(page, f.id))?.state)}` : 'FTDI not open');

    await page.click(`li[data-id="${A}"] [data-testid=serial-port-row]`);
    await page.waitForTimeout(1200);
    await shot(page, 'connect-1440-light');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(600);
    await shot(page, 'connect-1024-light');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await shot(page, 'connect-390-light');
    await page.click('[data-testid=serial-toggle-left]').catch(() => undefined);
    await page.waitForTimeout(500);
    await shot(page, 'connect-390-ports');
    await page.click('[data-testid=serial-toggle-left]').catch(() => undefined);
    await page.setViewportSize({ width: 1440, height: 900 });
    await showPorts(page);

    // 8. D27: a reload reopens both boards; the unplugged FTDI is named and keeps its place for the next time.
    const k3 = await kept(page);
    await page.evaluate(() => {
      localStorage.setItem('__fakeGrant', '[0,1,2]');
      localStorage.setItem('__fakeUnplug', '[2]');
    });
    await load(page, base);
    await showPorts(page);
    const re = await waitFor(page, async () => {
      const l = await srcs(page);
      const st = await Promise.all(l.map((s) => info(page, s.id)));
      return l.length === 2 && st.every((x) => x?.state === 'open') ? l : null;
    }, 10000);
    const miss = await waitFor(page, async () => ((await message(page)).includes(FTDI_NAME) ? await message(page) : null), 4000);
    const k4 = await kept(page);
    record(G, 'reopen on load: two boards open again, the missing FTDI is named and kept', !!re && !!miss && k4.find((p) => p.id === 'usb:0403:6001')?.openCount === 1, `kept before ${JSON.stringify(k3.map((p) => [p.id, p.openCount]))}; ${re ? re.map((s) => s.name).join(' + ') : 'not reopened'}; "${miss || (await message(page))}"`);

    // 9. D55: one profile entry and two identical boards: the row asks, a choice opens it.
    if (re) {
      await page.click(`li[data-id="${re[1].id}"] [data-testid=serial-port-close]`);
      await waitFor(page, async () => (await kept(page)).find((p) => p.id === 'usb:2e8a:0009')?.openCount === 1, 3000);
    }
    await load(page, base);
    await showPorts(page);
    const ask = await waitFor(page, async () => {
      const l = await srcs(page);
      if (l.length !== 1) return null;
      const i = await info(page, l[0].id);
      const n = await page.locator(`li[data-id="${l[0].id}"] [data-testid=serial-port-choice]`).count();
      return i?.state === 'ask' && i.st.choices === 2 && n === 2 ? l[0] : null;
    }, 10000);
    if (ask) await page.click(`li[data-id="${ask.id}"] [data-testid=serial-port-choice][data-index="1"]`);
    const chosen = ask && (await waitFor(page, async () => (await info(page, ask.id))?.state === 'open', 8000));
    record(G, 'two identical boards for one entry ask; Port 2 opens', !!ask && !!chosen, ask ? `asked between 2, ${chosen ? 'open' : 'not open'}` : `no ask (${JSON.stringify(await srcs(page))})`);

    // 10. Reopen after a reload off: nothing reopens.
    if (chosen) {
      await showRight(page);
      await page.click('[data-testid=serial-insp-reopen]');
      await waitFor(page, async () => (await kept(page)).find((p) => p.id === 'usb:2e8a:0009')?.reopen === false, 3000);
    }
    await load(page, base);
    await page.waitForTimeout(2500);
    const none = await srcs(page);
    record(G, 'Reopen after a reload off keeps the board shut', none.length === 0 && !!(await page.locator('[data-testid=serial-start]').count()), `${none.length} ports after the reload`);
  } finally {
    await context.close();
  }
}
