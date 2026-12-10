// Area `send` of the serial monitor's `npm run ui` (S5b): the command console example driven through every send
// feature: Enter with the line end and the ▸ echo, escapes and a bad escape marked with nothing sent, Ctrl+Enter
// without a line end, the line-end choice, echo off, history (Up, Ctrl+R), the example's macros by click and F-key, a
// new macro with its own key, a repeating macro counted and stopped (D110), "Type in terminal" with its way out,
// DTR/RTS/Break, undo of a macro change; then the console as a (fake) port: "send on connect" at the device, and
// send pacing measured at the device's receive times against the D24 schedule.
import { record } from './lib.mjs';
import { drawnRows, f1, mirrorOf, openArea, shot, waitFor } from './ui-lib.mjs';

const G = 'send';
const CONSOLE_SLOT = 4;

/** The texts of the store's lines from `from` (the mirror's rows that are loaded). */
function linesFrom(page, id, from) {
  return page.evaluate(([i, f]) => {
    const m = window.__serial.client.mirrors.get(i);
    const out = [];
    for (let n = Math.max(f, m.first); n < m.end; n++) if (m.has(n)) out.push({ text: m.text(n), sent: (m.flags(n) & 64) !== 0 });
    return out;
  }, [id, from]);
}
const endOf = async (page, id) => (await mirrorOf(page, id))?.end ?? 0;

async function sendText(page, text, mods = '') {
  await page.fill('[data-testid=serial-send-field]', text);
  await page.press('[data-testid=serial-send-field]', mods ? `${mods}+Enter` : 'Enter');
}

/** Waits until a line matching `re` arrives after `from`; returns the new lines. */
async function until(page, id, from, re, ms = 3000) {
  const ok = await waitFor(page, async () => (await linesFrom(page, id, from)).some((l) => re.test(l.text)), ms);
  return { ok: !!ok, lines: await linesFrom(page, id, from) };
}

/** The serial worker's realm (where the fake port opened) for the device's receive log. */
async function workerRealm(page) {
  for (const w of page.workers()) {
    try {
      if (await w.evaluate(() => !!globalThis.__fakeSerial && typeof globalThis.__fakeSerial.received === 'function')) return w;
    } catch {
      // not ours
    }
  }
  return null;
}

/** D24's schedule (lib/serial/pacing.ts) for the bytes of `text`. */
function schedule(bytes, char, line) {
  const at = [];
  let t = 0;
  for (let i = 0; i < bytes.length; i++) {
    const end = bytes[i] === 10 || (bytes[i] === 13 && bytes[i + 1] !== 10);
    at.push(t);
    t += char + (end ? line : 0);
  }
  return at;
}

export async function runSend(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle });
  const ID = 'dev-command-console';
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=command-console]');
    await waitFor(page, async () => (await mirrorOf(page, ID))?.state === 'open', 8000);
    const macros = await page.$$eval('[data-testid=serial-macro]', (b) => b.map((x) => x.textContent));
    record(G, "the console's macros on the row", macros.length === 3 && /F2.*ping/.test(macros[0]) && /F3.*get all/.test(macros[1]), macros.join(' | '));

    // Enter with the line end: the ▸ echo and the device's answer.
    let from = await endOf(page, ID);
    await sendText(page, 'help');
    let r = await until(page, ID, from, /get <name>\|all/);
    const echoed = r.lines.find((l) => l.sent);
    record(G, 'Enter sends with the line end; local echo shows ▸', r.ok && echoed?.text === 'help', `${r.lines.length} lines, echo "${echoed?.text}"`);
    await shot(page, 'send-1440-light');

    // Escapes: \t reaches the device as a tab; a bad escape is marked, nothing sent.
    from = await endOf(page, ID);
    await sendText(page, 'echo a\\tb');
    r = await until(page, ID, from, /^a\tb$/);
    record(G, 'escapes: echo a\\tb comes back with a tab', r.ok, JSON.stringify(r.lines.map((l) => l.text)));
    from = await endOf(page, ID);
    await sendText(page, 'echo \\q');
    const err = await waitFor(page, async () => page.locator('[data-testid=serial-esc-error]').isVisible(), 2000);
    await page.waitForTimeout(400);
    const after = await linesFrom(page, ID, from);
    const kept = await page.inputValue('[data-testid=serial-send-field]');
    record(G, 'a bad escape is marked and nothing is sent', !!err && after.length === 0 && kept === 'echo \\q', `${err ? await page.textContent('[data-testid=serial-esc-error]') : 'no message'}; ${after.length} lines`);

    // Ctrl+Enter sends without the line end; an empty Enter then ends the line.
    from = await endOf(page, ID);
    await sendText(page, 'ping', 'Control');
    await page.waitForTimeout(500);
    const none = (await linesFrom(page, ID, from)).filter((l) => !l.sent && /pong/.test(l.text)).length;
    await page.press('[data-testid=serial-send-field]', 'Enter');
    r = await until(page, ID, from, /^pong \d+ ms$/);
    record(G, 'Ctrl+Enter sends without a line end', none === 0 && r.ok, `no answer before, "${r.lines.filter((l) => /pong/.test(l.text)).map((l) => l.text)[0]}" after the empty Enter`);

    // The line end: None gets no answer, LF does.
    await page.selectOption('[data-testid=serial-send-end]', 'none');
    from = await endOf(page, ID);
    await sendText(page, 'get rate');
    await page.waitForTimeout(500);
    const noAns = (await linesFrom(page, ID, from)).filter((l) => /^rate=/.test(l.text)).length;
    await page.selectOption('[data-testid=serial-send-end]', 'lf');
    await page.press('[data-testid=serial-send-field]', 'Enter');
    r = await until(page, ID, from, /^rate=10$/);
    record(G, 'line end None then LF', noAns === 0 && r.ok, `answers with None ${noAns}, with LF ${r.ok ? 1 : 0}`);
    await page.selectOption('[data-testid=serial-send-end]', 'auto');

    // Echo off: the answer without a ▸ line.
    await page.click('[data-testid=serial-send-echo]');
    from = await endOf(page, ID);
    await sendText(page, 'get mode');
    r = await until(page, ID, from, /^mode=auto$/);
    record(G, 'echo off: no ▸ line', r.ok && !r.lines.some((l) => l.sent), `${r.lines.length} lines, ${r.lines.filter((l) => l.sent).length} sent`);
    await page.click('[data-testid=serial-send-echo]');

    // History: Up walks back; Ctrl+R finds an older text.
    await page.fill('[data-testid=serial-send-field]', '');
    await page.press('[data-testid=serial-send-field]', 'ArrowUp');
    const up1 = await page.inputValue('[data-testid=serial-send-field]');
    await page.press('[data-testid=serial-send-field]', 'ArrowUp');
    const up2 = await page.inputValue('[data-testid=serial-send-field]');
    await page.fill('[data-testid=serial-send-field]', '');
    await page.press('[data-testid=serial-send-field]', 'Control+r');
    await page.type('[data-testid=serial-send-field]', 'hel');
    const found = await page.textContent('[data-testid=serial-hist-search]');
    await page.press('[data-testid=serial-send-field]', 'Enter');
    const took = await page.inputValue('[data-testid=serial-send-field]');
    record(G, 'history: Up, Up and Ctrl+R', up1 === 'get mode' && up2 === 'get rate' && took === 'help', `Up "${up1}", "${up2}"; Ctrl+R hel → "${took}" (${found?.slice(0, 40)})`);
    await page.fill('[data-testid=serial-send-field]', '');

    // Macros: a click and an F-key.
    from = await endOf(page, ID);
    await page.click('[data-testid=serial-macro][data-id=m1]');
    const pongA = await until(page, ID, from, /^pong/);
    from = await endOf(page, ID);
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('F3');
    const all = await until(page, ID, from, /^label=/);
    record(G, 'macros: click ping, F3 get all', pongA.ok && all.ok, `${pongA.ok ? 'pong' : 'no pong'}; get all ${all.lines.filter((l) => /=/.test(l.text)).length} values`);

    // A new macro with its own key; undo takes it away.
    // S6d2 (D323): `+` opens the new macro in the Inspector, its one home
    await page.click('[data-testid=serial-macro-add]');
    await page.waitForSelector('#serial-right-pane [data-testid=serial-macro-editor]');
    await page.fill('[data-testid=serial-macro-name]', 'manual');
    await page.fill('[data-testid=serial-macro-text]', 'set mode manual');
    await page.selectOption('[data-testid=serial-macro-key]', '6');
    await page.keyboard.press('Escape');
    from = await endOf(page, ID);
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('F6');
    r = await until(page, ID, from, /^OK mode=manual$/);
    const n4 = (await page.$$('[data-testid=serial-macro]')).length;
    let undos = 0;
    while ((await page.$$('[data-testid=serial-macro]')).length > 3 && undos < 8) {
      await page.keyboard.press('Control+z');
      undos++;
    }
    const n3 = (await page.$$('[data-testid=serial-macro]')).length;
    record(G, 'a new macro on F6; Ctrl+Z takes it back', r.ok && n4 === 4 && n3 === 3, `F6 → ${r.ok ? 'OK mode=manual' : 'nothing'}; ${n4} macros, ${n3} after ${undos} undos`);

    // A repeating macro (D110): counts, then stops on a second click.
    const rep = page.locator('[data-testid=serial-macro][data-id=m3]');
    if ((await page.$$('[data-testid=serial-macro-count]')).length > 0) {
      from = await endOf(page, ID);
      await rep.click();
      await page.waitForTimeout(2600);
      const count = await rep.locator('[data-testid=serial-macro-count]').textContent();
      await rep.click();
      await page.waitForTimeout(1300);
      const pongs = (await linesFrom(page, ID, from)).filter((l) => /^pong/.test(l.text)).length;
      await page.waitForTimeout(1300);
      const later = (await linesFrom(page, ID, from)).filter((l) => /^pong/.test(l.text)).length;
      record(G, 'repeat every 1000 ms: counted, stopped', /⟳ [23]/.test(count) && pongs >= 3 && later === pongs, `"${count}" after 2.6 s; ${pongs} pongs, ${later} after the stop`);
    } else record(G, 'repeat control (D131: off until S4c is committed)', true, 'no repeat control');

    // Type in terminal: keys go to the device; Escape goes too; Ctrl+] leaves.
    await page.click('[data-testid=serial-type]');
    from = await endOf(page, ID);
    await page.keyboard.type('echo typed');
    await page.keyboard.press('Enter');
    r = await until(page, ID, from, /^typed$/);
    await page.keyboard.press('Escape');
    const stillOn = await page.getAttribute('[data-testid=serial-type]', 'aria-pressed');
    await page.keyboard.press('Control+BracketRight');
    const off = await page.getAttribute('[data-testid=serial-type]', 'aria-pressed');
    await page.keyboard.press('x');
    const focusedField = await page.evaluate(() => document.activeElement?.dataset?.testid);
    record(G, 'Type in terminal: keys sent, Escape kept, Ctrl+] leaves', r.ok && stillOn === 'true' && off === 'false' && focusedField === 'serial-send-field',
      `echo typed → ${r.ok ? 'typed' : 'nothing'}; after Escape ${stillOn}, after Ctrl+] ${off}; a key then goes to ${focusedField}`);
    await page.fill('[data-testid=serial-send-field]', '');

    // D123: DTR, RTS and Break are in the port Inspector only (checked in ui-connect.mjs, with D124).
    const sigs = await page.locator('[data-testid=serial-send] [data-testid^=serial-sig-]').count();
    record(G, 'the send bar has no signal buttons (D123)', sigs === 0, `${sigs} signal buttons`);
    // The send row stays tidy without them: every control inside the bar, none overlapping, at 1440 and 390 px.
    const tidy = () => page.evaluate(() => {
      const bar = document.querySelector('[data-testid=serial-send]').getBoundingClientRect();
      const row = document.querySelector('[data-testid=serial-send-field]').closest('div[class]').parentElement;
      const els = [...row.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 0);
      let bad = 0;
      for (let i = 0; i < els.length; i++) {
        const r = els[i];
        if (r.left < bar.left - 0.5 || r.right > bar.right + 0.5) bad++;
        for (let j = i + 1; j < els.length; j++) {
          const q = els[j];
          if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0.5 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5) bad++;
        }
      }
      let lines = 0, bottom = -Infinity;
      for (const r of [...els].sort((x, y) => x.top - y.top)) {
        if (r.top >= bottom - 0.5) lines++;
        bottom = Math.max(r.top >= bottom - 0.5 ? r.bottom : bottom, r.bottom);
      }
      return { n: els.length, bad, lines, h: Math.round(row.getBoundingClientRect().height) };
    });
    const wide = await tidy();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const narrow = await tidy();
    await shot(page, 'send-390-light');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
    record(G, 'the send row is tidy at 1440 and 390 px', wide.bad === 0 && narrow.bad === 0 && wide.lines === 1 && narrow.lines <= 3,
      `1440: ${wide.n} controls on ${wide.lines} line, ${wide.h} px; 390: ${narrow.lines} lines, ${narrow.h} px; ${wide.bad + narrow.bad} out of place`);

    // The console as a fake port: a macro "send on connect" reaches the device at the next connect.
    await page.evaluate((s) => globalThis.__fakeSerial.choose(s), CONSOLE_SLOT);
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-connect]');
    const portId = await waitFor(page, async () => page.evaluate(() => window.__serial.sources().find((s) => s.kind === 'port')?.id ?? null), 8000);
    await waitFor(page, async () => (await mirrorOf(page, portId))?.state === 'open', 8000);
    await page.click('[data-testid=serial-macro-add]');
    await page.fill('[data-testid=serial-macro-text]', 'get label');
    if (!(await page.$('[data-testid=serial-macro-connect]'))) {
      const why = await page.evaluate(() => ({ macros: document.querySelectorAll('[data-testid=serial-macro]').length, editor: !!document.querySelector('[data-testid=serial-macro-editor]'), focus: document.activeElement?.dataset?.testid ?? document.activeElement?.tagName }));
      console.log('    macro editor closed after the text:', JSON.stringify(why));
      await page.locator('[data-testid=serial-macro]').last().click({ button: 'right' });
    }
    await page.check('[data-testid=serial-macro-connect]');
    await page.keyboard.press('Escape');
    await page.click(`[data-testid=serial-tab][data-id=${portId}] + button`);
    await page.evaluate((s) => globalThis.__fakeSerial.choose(s), CONSOLE_SLOT);
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-connect]');
    const port2 = await waitFor(page, async () => page.evaluate((old) => window.__serial.sources().find((s) => s.kind === 'port' && s.id !== old)?.id ?? null, portId), 8000);
    const onConnect = await until(page, port2, 0, /^label=console$/, 4000);
    record(G, 'send on connect: the flagged macro reaches the device', onConnect.ok, JSON.stringify(onConnect.lines.slice(0, 3).map((l) => l.text)));

    // Pacing (D24) measured at the device: 4 ms a character, 30 ms after a line end.
    const realm = await workerRealm(page);
    const CH = 4, LN = 30;
    await page.evaluate(async ([id]) => {
      const c = window.__serial.client;
      await c.closeSource(id);
      await c.openSource(id, { kind: 'port', usbVendorId: 0x1209, usbProductId: 0x5e05, settings: { baudRate: 115200 }, dtr: true, rts: true, pacing: { char: 4, line: 30 } });
    }, [port2]);
    await waitFor(page, async () => (await mirrorOf(page, port2))?.state === 'open', 8000);
    await page.waitForTimeout(400);
    if (realm) await realm.evaluate((s) => globalThis.__fakeSerial.clearReceived(s), CONSOLE_SLOT);
    from = await endOf(page, port2);
    await page.selectOption('[data-testid=serial-send-end]', 'lf');
    await sendText(page, 'get rate\\nping');
    const paced = await until(page, port2, from, /^pong/, 4000);
    const rx = realm ? await realm.evaluate((s) => globalThis.__fakeSerial.received(s), CONSOLE_SLOT) : [];
    const times = rx.filter((_, i) => i % 2 === 0);
    const expect = schedule(new TextEncoder().encode('get rate\nping\n'), CH, LN);
    let worst = Infinity;
    if (times.length === expect.length) worst = Math.max(...times.map((t, i) => Math.abs(t - times[0] - expect[i])));
    record(G, 'pacing at the device: 4 ms/char, 30 ms/line', paced.ok && worst <= 2, `${times.length} writes of ${expect.length}; worst ${f1(worst)} ms off the schedule (≤ 2); last at ${f1(times[times.length - 1] - times[0])} ms, due ${expect[expect.length - 1]}`);
    await page.selectOption('[data-testid=serial-send-end]', 'auto');
    void drawnRows;
  } finally {
    await context.close();
  }
}
