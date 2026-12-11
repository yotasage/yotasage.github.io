import test from 'node:test';
import assert from 'node:assert/strict';

import { GADGET_PROMPT } from './bootingGadget';
import { CONSOLE_HELP } from './commandConsole';
import { FIRE_HOSE_LINE } from './fireHose';
import { nmeaChecksum } from './gpsReceiver';
import { DEVICES, deviceById, type DeviceEntry } from './index';
import { simulate, type SimStep } from './simulate';

const entry = (id: string): DeviceEntry => deviceById(id)!;
const sim = (e: DeviceEntry, seconds: number, steps: SimStep[] = [], seed = e.seed) =>
  simulate(e.program, { seconds, seed, lineEnd: e.lineEnd, steps });
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

/** Lines of `text` split at `end`, the last (unended) part dropped. */
const linesOf = (text: string, end: string) => text.split(end).slice(0, -1);

const WEATHER = /^temp=(-?\d+\.\d),hum=(\d+\.\d),press=(\d+\.\d)$/;

function checkWeather(lines: string[]): void {
  let prev: number[] | null = null;
  for (const line of lines) {
    const m = WEATHER.exec(line);
    assert.ok(m, `weather line: ${line}`);
    const v = [Number(m[1]), Number(m[2]), Number(m[3])];
    assert.ok(v[0] > 17 && v[0] < 25 && v[1] > 30 && v[1] < 66 && v[2] > 1008 && v[2] < 1018, line);
    if (prev) assert.ok(Math.abs(v[0] - prev[0]) < 0.5 && Math.abs(v[1] - prev[1]) < 2 && Math.abs(v[2] - prev[2]) < 0.4, line);
    prev = v;
  }
}

test('weather-station: a line every 2 s from 0.5 s, values in range and changing slowly', async () => {
  const r = await sim(entry('weather-station'), 60);
  const lines = linesOf(r.text, '\n');
  assert.equal(lines.length, 30);
  r.chunks.forEach((c, i) => assert.ok(Math.abs(c.at - (0.5 + 2 * i)) < 1e-9));
  checkWeather(lines);
});

test('gps-receiver: six sentences a second, every checksum valid, the fix after 20 s, UTC counting', async () => {
  // The classic NMEA example sentence and its checksum, as a known answer for the function.
  assert.equal(nmeaChecksum('GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,'), '47');
  const r = await sim(entry('gps-receiver'), 30);
  const lines = linesOf(r.text, '\r\n');
  assert.equal(lines.length, 180);
  const order = ['GPGGA', 'GPRMC', 'GPGSV', 'GPGSV', 'GPGSV', 'GPVTG'];
  let lastLat = 0;
  lines.forEach((line, i) => {
    const m = /^\$([^*$]*)\*([0-9A-F]{2})$/.exec(line);
    assert.ok(m, `sentence form: ${line}`);
    let x = 0;
    for (const ch of m[1]) x ^= ch.charCodeAt(0);
    assert.equal(m[2], x.toString(16).toUpperCase().padStart(2, '0'), `checksum of ${line}`);
    const f = m[1].split(',');
    const n = Math.floor(i / 6);
    assert.equal(f[0], order[i % 6]);
    if (f[0] === 'GPGGA') {
      assert.equal(f[1], `1200${String(n).padStart(2, '0')}.00`);
      assert.equal(f[6], n >= 20 ? '1' : '0');
      if (n >= 20) {
        assert.match(f[2], /^60\d\d\.\d{4}$/);
        assert.match(f[4], /^010\d\d\.\d{4}$/);
        const lat = Number(f[2]);
        assert.ok(lat > lastLat, 'moving north');
        lastLat = lat;
      }
    }
    if (f[0] === 'GPRMC') {
      assert.equal(f[2], n >= 20 ? 'A' : 'V');
      assert.equal(f[9], '210626');
    }
    if (f[0] === 'GPGSV') {
      assert.equal(f.length, 4 + 16);
      assert.equal(f[3], '12');
    }
  });
});

test('booting-gadget: coloured boot log, a \\r progress bar to 100 %, a prompt without a line end; version, reboot, errors', async () => {
  const r = await sim(entry('booting-gadget'), 25, [
    { at: 10, input: 'version\r\n' },
    { at: 11, input: 'help\r\n' },
    { at: 12, input: 'reboot\r\n' },
    { at: 22, input: 'nope now\r\n' },
  ]);
  const t = r.text;
  assert.ok(t.includes('\x1b[32mOK\x1b[0m') && t.includes('\x1b[33mWARN\x1b[0m') && t.includes('\x1b[31mERROR\x1b[0m'));
  assert.equal(t.split('Gadget boot loader').length - 1, 2, 'booted twice');
  assert.equal(t.split('\rLoading firmware [').length - 1, 42, '21 frames per boot');
  assert.ok(t.includes('\rLoading firmware [####################] 100 %\r\n'));
  const firstPrompt = r.chunks.findIndex((c) => decode(c.bytes) === GADGET_PROMPT);
  assert.ok(firstPrompt > 0 && r.chunks[firstPrompt].at < 10, 'prompt before the first command');
  assert.match(decode(r.chunks[firstPrompt - 1].bytes), /Ready\.\r\n$/);
  assert.ok(t.includes(`${GADGET_PROMPT}version\r\ngadget 2.1.0 (simulated), built 2026-01-15\r\n${GADGET_PROMPT}`));
  assert.ok(t.includes(`${GADGET_PROMPT}help\r\nhelp      this list\r\n`));
  assert.ok(t.includes(`${GADGET_PROMPT}reboot\r\nRebooting...\r\nGadget boot loader`));
  assert.ok(t.endsWith(`nope now\r\n\x1b[31merror:\x1b[0m unknown command 'nope now' (try help)\r\n${GADGET_PROMPT}`));
});

test('command-console: silent until spoken to, then one answer per command (no echo)', async () => {
  const e = entry('command-console');
  const quiet = await sim(e, 10);
  assert.equal(quiet.bytes.length, 0);
  const cmds = ['help', 'get rate', 'get all', 'set rate 20', 'get RATE', 'set rate 0', 'set nope 1', 'set mode', 'ping', 'echo Hello  World', 'frob', 'get', ''];
  const r = await sim(e, 30, cmds.map((c, i) => ({ at: 1 + i, input: `${c}\n` })));
  const lines = linesOf(r.text, '\n');
  const pong = lines.find((l) => l.startsWith('pong '))!;
  assert.match(pong, /^pong [1-5] ms$/);
  assert.deepEqual(lines, [
    ...CONSOLE_HELP,
    'rate=10',
    'rate=10', 'mode=auto', 'gain=1.0', 'label=console',
    'OK rate=20',
    'rate=20',
    'ERR bad value for rate: 0 (a whole number from 1 to 1000)',
    'ERR unknown name: nope',
    'ERR usage: set <name> <value>',
    pong,
    'Hello  World',
    'ERR unknown command: frob (try help)',
    'ERR usage: get <name>|all',
  ]);
  const ping = r.chunks.find((c) => decode(c.bytes).startsWith('pong'))!;
  assert.ok(ping.at > 9.001 - 1e-9 && ping.at < 9.005 + 1e-9, `pong at ${ping.at}`);
});

test('flaky-sensor: leaves the bus for 3 to 8 s every 45 to 75 s, says nothing meanwhile, then carries on', async () => {
  const r = await sim(entry('flaky-sensor'), 400);
  const ev = r.events;
  assert.ok(ev.length >= 8, `${ev.length} events`);
  let last = 0;
  for (let i = 0; i + 1 < ev.length; i += 2) {
    const [down, up] = [ev[i], ev[i + 1]];
    assert.ok(down.kind === 'unplug' && up.kind === 'replug');
    if (down.kind !== 'unplug') continue;
    assert.ok(down.seconds >= 3 && down.seconds < 8 && Math.abs(up.at - down.at - down.seconds) < 1e-9);
    const gap = down.at - last;
    assert.ok(gap >= 45 - 1e-9 && gap < 75, `gap ${gap}`);
    last = up.at;
    assert.ok(!r.chunks.some((c) => c.at > down.at && c.at < up.at), 'silent while away');
    assert.ok(r.chunks.some((c) => c.at === up.at && decode(c.bytes) === 'sensor ready\n'));
  }
  const lines = linesOf(r.text, '\n');
  assert.equal(lines.filter((l) => l === 'sensor ready').length, 1 + ev.filter((x) => x.kind === 'replug').length);
  checkWeather(lines.filter((l) => l !== 'sensor ready'));
});

test('fire-hose: 15 000 lines a second in 10 ms chunks, every sequence number once, in order', async () => {
  const r = await sim(entry('fire-hose'), 2);
  assert.equal(r.bytes.length, 30_000 * FIRE_HOSE_LINE);
  const lines = linesOf(r.text, '\n');
  assert.equal(lines.length, 30_000);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length !== FIRE_HOSE_LINE - 1 || Number(line.slice(0, 10)) !== i || line[10] !== ' ') assert.fail(`line ${i}: ${line}`);
  }
  assert.equal(r.chunks.length, 200);
  for (const c of r.chunks) assert.equal(c.bytes.length, 150 * FIRE_HOSE_LINE);
});

test('index: ids, USB IDs and settings are valid; every preset pattern compiles and the rules match the device output', async () => {
  assert.equal(DEVICES.length, 7);
  assert.equal(new Set(DEVICES.map((d) => d.id)).size, 7);
  assert.equal(new Set(DEVICES.map((d) => `${d.usb.vendorId}:${d.usb.productId}`)).size, 7);
  for (const d of DEVICES) {
    assert.ok(d.settings.baudRate > 0 && Number.isInteger(d.settings.baudRate));
    assert.ok(d.usb.vendorId > 0 && d.usb.vendorId <= 0xffff && d.usb.productId > 0 && d.usb.productId <= 0xffff);
    for (const l of d.loggers) {
      for (const p of [l.include, l.exclude, l.rule]) if (p !== undefined) new RegExp(p, 'u');
      if (l.format === 'csv') {
        const groups = [...l.rule!.matchAll(/\(\?<(\w+)>/g)].map((m) => m[1]);
        for (const c of l.columns!) assert.ok(c === 'time' || c === 'deviceTime' || groups.includes(c), `${d.id} column ${c}`);
      }
      for (const t of d.tiles) if (t.kind === 'value') assert.ok(d.loggers.some((x) => x.name === t.logger));
    }
    for (const c of d.colourRules) new RegExp(c.pattern, 'u');
    for (const v of d.viewExclude) new RegExp(v, 'u');
  }
  const rule = (id: string, logger: string) => new RegExp(entry(id).loggers.find((l) => l.name === logger)!.rule!, 'u');
  const lab = await sim(entry('lab-board'), 3);
  assert.equal(rule('lab-board', 'temperature').exec(lab.text)?.groups?.temp?.length, 5);
  const weather = await sim(entry('weather-station'), 3);
  assert.ok(rule('weather-station', 'weather').exec(weather.text)?.groups?.press);
  const gps = await sim(entry('gps-receiver'), 22);
  const gga = linesOf(gps.text, '\r\n').filter((l) => l.startsWith('$GPGGA'));
  assert.equal(rule('gps-receiver', 'position').exec(gga[gga.length - 1])?.groups?.fix, '1');
  assert.equal(rule('gps-receiver', 'position').exec(gga[0])?.groups?.fix, '0');
  const stair = await sim(entry('lab-board'), 5, [{ at: 1, input: 'stair 5\n' }]);
  const dt = new RegExp(entry('lab-board').deviceTime!, 'u').exec(stair.text);
  assert.deepEqual({ ...dt?.groups }, { h: '0', m: '00', s: '00' });
});

test('determinism: every device gives the same bytes for the same seed and other bytes for another', async () => {
  for (const d of DEVICES) {
    const steps: SimStep[] = d.id === 'command-console' ? [1, 2, 3].map((at) => ({ at, input: 'ping\n' })) : [];
    const seconds = d.id === 'fire-hose' ? 0.2 : 30;
    const a = await sim(d, seconds, steps);
    const b = await sim(d, seconds, steps);
    assert.ok(a.bytes.length > 0, d.id);
    assert.equal(Buffer.compare(Buffer.from(a.bytes), Buffer.from(b.bytes)), 0, d.id);
    if (d.id === 'fire-hose' || d.id === 'command-console') continue; // nothing random in the one, only ping times in the other
    const c = await sim(d, seconds, steps, d.seed + 100);
    assert.notEqual(Buffer.compare(Buffer.from(a.bytes), Buffer.from(c.bytes)), 0, d.id);
  }
});
