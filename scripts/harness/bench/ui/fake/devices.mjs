// The bench's instruments behind the serial monitor's fake Web Serial (D62), for check-serial.mjs; never part of the
// site. fakeSerial.js (used unchanged) wants `globalThis.__serialDevices` with `DEVICES`, `deviceById`, `run` and
// `realClock`: here `run` and `realClock` are the serial monitor's own (lib/serial/devices/run.ts, clock.ts), and each
// device is a small program that feeds every line the host sends to the bench's simulators (lib/bench/sim/hmc8012.ts,
// hmc8042.ts, compiled unchanged) and writes their reply after the measured 2 to 3 ms, as lib/bench/transport/sim.ts
// does (a new line before the reply cancels it and the meter queues -410). A meter left streaming writes through
// the same program (`SimHmc8012.emit`).
//
// The ports are cables, not instruments: `bench-port-1` … `bench-port-4` look up which simulated instrument is on
// them (`wiring`) each time they are opened, so a check can unplug both meters and plug them back crossed (D47).
// Every line a device receives is kept in the realm that opened the port, as `globalThis.__benchFake.lines`
// ({ at, port, inst, line }); `received(slot)` of fakeSerial.js keeps only byte counts. `bench-other` is a board of
// another USB vendor (the serial monitor's), granted to the same site, that must never get a byte.
//
// The compiled policy (lib/bench/scpi/policy.ts and the two drivers' lists) is also handed to Node, so the check
// judges every received line by the site's own allow-lists.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const SOURCES = [
  'serial/devices/run.ts',
  'serial/devices/clock.ts',
  'serial/devices/contract.ts',
  'serial/devices/random.ts',
  'bench/clock.ts',
  'bench/sim/hmc8012.ts',
  'bench/sim/hmc8042.ts',
  'bench/scpi/policy.ts',
  'bench/drivers/hmc8012.ts',
  'bench/drivers/hmc8042.ts',
];

/** Compiles the sources (and what they import) as CommonJS into a temporary folder. */
export function compile(root) {
  const outDir = mkdtempSync(join(tmpdir(), 'bench-fake-'));
  const lib = join(root, 'lib');
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'],
      target: 'ES2022',
      module: 'node16',
      moduleResolution: 'node16',
      esModuleInterop: true,
      isolatedModules: true,
      skipLibCheck: true,
      strict: true,
      noEmit: false,
      outDir,
      rootDir: lib,
      typeRoots: [join(root, 'node_modules', '@types')],
      types: ['node'],
    },
    files: SOURCES.map((s) => join(lib, s)),
  };
  const cfg = join(outDir, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify(tsconfig));
  const r = spawnSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', cfg], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
  writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n');
  return { outDir, cleanup: () => rmSync(outDir, { recursive: true, force: true }) };
}

function modules(outDir) {
  const out = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.js')) out.push(p);
    }
  };
  walk(outDir);
  return out.map((p) => ({ id: relative(outDir, p).replace(/\\/g, '/').slice(0, -3), code: readFileSync(p, 'utf8') }));
}

/** The serial numbers on the four cables, in slot order: two meters, two supplies. */
export const SERIALS = ['WS0001', 'WS0002', 'WS0003', 'WS0004'];
export const SLOTS = { meter1: 0, meter2: 1, supply1: 2, supply2: 3, other: 4 };

// The program each port runs, in the browser (plain JS, inside the bundle).
const ADAPTER = String.raw`
const run = load('serial/devices/run');
const serialClock = load('serial/devices/clock');
const benchClock = load('bench/clock');
const { SimHmc8012 } = load('bench/sim/hmc8012');
const { SimHmc8042 } = load('bench/sim/hmc8042');
const options = globalThis.__benchFakeOptions || {};
const clock = benchClock.realClock();
const lines = [];
const sims = new Map();
const wiring = { 'bench-port-1': 'm1', 'bench-port-2': 'm2', 'bench-port-3': 's1', 'bench-port-4': 's2' };
const SERIALS = ${JSON.stringify(SERIALS)};
function hash(n) {
  let z = (n | 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}
// The simulated bench's staircases (lib/bench/sim/bench.ts), each meter with its own sign.
const staircase = (sign) => (t) => sign * (-2.4 + 0.32 * (Math.floor(t / 2000) & 15)) + 2e-5 * (hash(Math.round(t)) - 0.5);
function sim(name) {
  let s = sims.get(name);
  if (s !== undefined) return s;
  if (name === 'm1') s = new SimHmc8012(clock, { serial: SERIALS[0], input: staircase(1) });
  // M6b: meter 2's stick holds one file of 4 200 rows (about 100 kB), read in check mf9.
  else if (name === 'm2') s = new SimHmc8012(clock, { serial: SERIALS[1], input: staircase(-1), phaseMs: 63, files: [{ name: 'B0.CSV', where: 'EXT', rows: 4200, date: '2026-12-11', start: '09:12:41' }] });
  else if (name === 's1') {
    s = new SimHmc8042(clock, { serial: SERIALS[2] });
    s.setMaster(true);
  } else s = new SimHmc8042(clock, { serial: SERIALS[3] });
  if (name === 'm2' && options.streaming === true) s.startStream();
  sims.set(name, s);
  return s;
}
const latency = () => {
  const u = Math.random();
  return u < 0.9 ? 1.8 + 1.6 * Math.random() : 4 + 5 * Math.random();
};
function instrumentProgram(port) {
  return async (d) => {
    const name = wiring[port];
    const s = sim(name);
    const pending = [];
    s.emit = (text) => d.write(text);
    try {
      for (;;) {
        const line = await d.readLine();
        lines.push({ at: Date.now(), port, inst: name, line });
        if (pending.length > 0) {
          for (const cancel of pending.splice(0)) cancel();
          s.interrupted();
        }
        const reply = s.command(line, clock.now());
        if (reply === null) continue;
        const cancel = clock.timer(latency(), () => {
          const i = pending.indexOf(cancel);
          if (i >= 0) pending.splice(i, 1);
          d.write(reply + '\n');
        });
        pending.push(cancel);
      }
    } finally {
      for (const cancel of pending.splice(0)) cancel();
      if (s.emit !== null) s.emit = null;
    }
  };
}
async function otherProgram(d) {
  for (;;) {
    const line = await d.readLine();
    lines.push({ at: Date.now(), port: 'bench-other', inst: 'other', line });
  }
}
const usb = (pid) => ({ vendorId: 0x0aad, productId: pid });
const entry = (id, program, u) => ({ id, name: id, program, lineEnd: '\n', seed: 1, usb: u });
const DEVICES = [
  entry('bench-port-1', instrumentProgram('bench-port-1'), usb(0x00ff)),
  entry('bench-port-2', instrumentProgram('bench-port-2'), usb(0x00ff)),
  entry('bench-port-3', instrumentProgram('bench-port-3'), usb(0x0135)),
  entry('bench-port-4', instrumentProgram('bench-port-4'), usb(0x0135)),
  entry('bench-other', otherProgram, { vendorId: 0x1209, productId: 0x0001 }),
];
globalThis.__benchFake = {
  lines,
  wiring,
  sims,
  /** The lines received since index from: [{ at, port, inst, line }]. */
  since: (from) => lines.slice(from),
  /** A meter's conversions so far: { t: [...], text: [...] }. */
  conversions(name) {
    const s = sims.get(name);
    if (s === undefined || !('convText' in s)) return null;
    s.advance(clock.now());
    return { t: s.convT.slice(), text: s.convText.slice() };
  },
  wire(map) { Object.assign(wiring, map); return { ...wiring }; },
  /** M6b: the whole text of a file on a simulated meter's memory (the truth a read is compared with). */
  fileText(name, where, file) { const s = sims.get(name); return s === undefined || !('files' in s) ? null : s.files.text(where, file); },
};
globalThis.__serialDevices = { DEVICES, deviceById: (id) => DEVICES.find((x) => x.id === id), run: run.run, realClock: serialClock.realClock };
`;

/** One classic script defining `globalThis.__serialDevices` and `globalThis.__benchFake`, and the compiled policy
 * for Node: `{ script, policy: { meter: Set, supply: Set, identify: Set, streamStop: RegExp[], stick: RegExp[] } }`. */
export function build(root) {
  const compiled = compile(root);
  try {
    const parts = ['(function () {', '"use strict";', 'const defs = Object.create(null);', 'const cache = Object.create(null);'];
    for (const m of modules(compiled.outDir)) parts.push(`defs[${JSON.stringify(m.id)}] = function (exports, require, module) {\n${m.code}\n};`);
    parts.push(
      'function resolve(from, spec) {',
      '  if (!spec.startsWith(".")) throw new Error("bench fake bundle: cannot load " + spec);',
      '  const out = from.split("/").slice(0, -1);',
      '  for (const p of spec.replace(/\\.js$/, "").split("/")) { if (p === "..") out.pop(); else if (p !== ".") out.push(p); }',
      '  return out.join("/");',
      '}',
      'function load(id) {',
      '  if (cache[id]) return cache[id].exports;',
      '  const def = defs[id];',
      '  if (!def) throw new Error("bench fake bundle: no module " + id);',
      '  const module = { exports: {} };',
      '  cache[id] = module;',
      '  def(module.exports, (spec) => load(resolve(id, spec)), module);',
      '  return module.exports;',
      '}',
      ADAPTER,
      '})();',
    );
    const req = createRequire(join(compiled.outDir, 'x.js'));
    const pol = req('./bench/scpi/policy.js');
    const m = req('./bench/drivers/hmc8012.js');
    const s = req('./bench/drivers/hmc8042.js');
    const policy = {
      meter: new Set([...m.HMC8012_POLICY.allow, ...m.HMC8012_POLICY.console]),
      supply: new Set([...s.HMC8042_PROBE_POLICY.allow, ...s.HMC8042_PROBE_POLICY.console]),
      streamStop: pol.ACTIONS['stream-stop'],
      stick: [...pol.ACTIONS['stick-list'], ...pol.ACTIONS['stick-read']],
      parts: pol.parts,
      // X9 (D81): the actions allowed on real instruments; the fake Web Serial counts as real, so w10 and mf9 check
      // the lock while an action is not listed, and the action itself once it is.
      realAllowed: [...pol.REAL_ACTIONS_ALLOWED],
    };
    return { script: parts.join('\n'), policy };
  } finally {
    compiled.cleanup();
  }
}
