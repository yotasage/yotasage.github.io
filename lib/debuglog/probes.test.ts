import test from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORIES, DEFAULT_CATEGORIES, isCategory, type CategoryId } from './categories';
import { FakeDebugClock, FakeTarget, settle } from './fakes';
import { ComputerProbe, type PressureRecordLike } from './probes/computer';
import { EnvironmentProbe, windowsName } from './probes/environment';
import { ErrorsProbe } from './probes/errors';
import { IdleProbe, type IdleDetectorLike } from './probes/idle';
import { pageProbes, workerProbes } from './probes/index';
import { OtherTabsProbe, lockNames } from './probes/otherTabs';
import { PageProbe } from './probes/page';
import type { DebugProbe } from './host';
import { DebugLog } from './record';
import { RingSink } from './sink';
import { fixedZone } from '../serial/logger/format';

class RingSinkText {
  readonly clock = new FakeDebugClock();
  readonly ring = new RingSink();
  readonly log = new DebugLog({ tool: 'T', clock: this.clock, sink: this.ring, zone: fixedZone(60) });
  text(): string {
    return this.ring.text();
  }
  rows(): string[][] {
    return this.text().split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  }
}

/** Runs one probe in a log with its category on for `ms`, and gives the log's rows (no comments). */
async function run(probe: DebugProbe, during?: (clock: FakeDebugClock) => Promise<void> | void, ms = 0) {
  const r = new RingSinkText();
  r.log.add(probe);
  r.log.start([probe.category]);
  await settle();
  await during?.(r.clock);
  if (ms > 0) await r.clock.advance(ms);
  await settle();
  await r.log.stop();
  assert.equal(r.clock.live, 0, 'no timer after stop');
  return r.rows().filter((row) => row[1] !== 'debuglog');
}

test('categories: ids, one line each, and the defaults (all but idle and scpi)', () => {
  assert.deepEqual(DEFAULT_CATEGORIES, ['lag', 'page', 'clocks', 'storage', 'links', 'computer', 'otherTabs', 'environment', 'errors']);
  for (const c of CATEGORIES) assert.ok(c.text.length > 20 && !c.text.includes('\n'), c.id);
  assert.ok(isCategory('scpi') && !isCategory('log') && !isCategory(3));
  assert.deepEqual(CATEGORIES.filter((c) => c.permission).map((c) => c.id), ['idle']);
});

test('page: the state at start and every lifecycle event; unavailable without a document', async () => {
  const doc = Object.assign(new FakeTarget(), { visibilityState: 'visible', hasFocus: () => true, wasDiscarded: true, prerendering: false });
  const win = new FakeTarget();
  const rows = await run(new PageProbe({ doc, win }), () => {
    doc.visibilityState = 'hidden';
    doc.dispatch('visibilitychange');
    doc.dispatch('freeze');
    doc.dispatch('resume');
    win.dispatch('blur');
    win.dispatch('pagehide', { persisted: true });
    win.dispatch('pageshow', { persisted: false });
  });
  assert.deepEqual(rows.map((r) => [r[2], r[3]]), [
    ['page-start', 'visibility=visible; focus=yes; discarded=yes; prerendering=no'],
    ['visibilitychange', 'visibility=hidden; focus=yes'],
    ['freeze', 'visibility=hidden; focus=yes'],
    ['resume', 'visibility=hidden; focus=yes'],
    ['blur', 'visibility=hidden; focus=yes'],
    ['pagehide', 'visibility=hidden; focus=yes; bfcache=yes'],
    ['pageshow', 'visibility=hidden; focus=yes; bfcache=no'],
  ]);
  assert.equal(doc.listeners() + win.listeners(), 0);
  const none = await run(new PageProbe({ doc: null, win: null }));
  assert.deepEqual(none.map((r) => [r[2], r[3]]), [['unavailable', 'probe=page; what=document']]);
});

test('computer: CPU pressure changes, battery, heap each minute; each part unavailable on its own', async () => {
  let cb: ((r: readonly PressureRecordLike[]) => void) | null = null;
  let disconnected = 0;
  class Pressure {
    constructor(c: (r: readonly PressureRecordLike[]) => void) {
      cb = c;
    }
    observe(source: string): Promise<void> {
      assert.equal(source, 'cpu');
      return Promise.resolve();
    }
    disconnect(): void {
      disconnected++;
    }
  }
  const battery = Object.assign(new FakeTarget(), { charging: true, level: 0.81 });
  let used = 100;
  const rows = await run(
    new ComputerProbe({
      source: 'page', pressure: Pressure, getBattery: () => Promise.resolve(battery),
      memory: () => ({ usedJSHeapSize: used * 1048576, totalJSHeapSize: 200 * 1048576, jsHeapSizeLimit: 4096 * 1048576 }),
    }),
    async (clock) => {
      cb!([{ state: 'nominal' }, { state: 'nominal' }, { state: 'serious' }]);
      cb!([{ state: 'serious' }]);
      battery.charging = false;
      battery.level = 0.8;
      battery.dispatch('chargingchange');
      used = 150.25;
      await clock.advance(60_000);
    },
  );
  assert.deepEqual(rows.map((r) => [r[2], r[3]]), [
    ['heap', 'used_mb=100; total_mb=200; limit_mb=4096'],
    ['battery', 'charging=yes; level_pct=81'],
    ['cpu-pressure', 'state=nominal'],
    ['cpu-pressure', 'state=serious'],
    ['battery', 'charging=no; level_pct=80'],
    ['heap', 'used_mb=150.3; total_mb=200; limit_mb=4096'],
  ]);
  assert.equal(disconnected, 1);
  assert.equal(battery.listeners(), 0);
  const none = await run(new ComputerProbe({ source: 'worker', pressure: null, getBattery: null, memory: null }));
  assert.deepEqual(none.map((r) => r[3]), ['probe=computer; what=PressureObserver', 'probe=computer; what=battery', 'probe=computer; what=heap']);
  // A browser that refuses: observe rejects, getBattery rejects, memory gives nothing.
  class Refused {
    observe(): Promise<void> {
      return Promise.reject(new Error('NotAllowedError'));
    }
    disconnect(): void {}
  }
  const refused = await run(new ComputerProbe({ source: 'page', pressure: Refused, getBattery: () => Promise.reject(new TypeError('no')), memory: () => undefined }));
  assert.deepEqual(refused.map((r) => r[3]).sort(), [
    'probe=computer; what=PressureObserver; error=Error: NotAllowedError',
    'probe=computer; what=battery; error=TypeError: no',
    'probe=computer; what=heap',
  ].sort());
});

test('other tabs: lock names held and pending at start and each minute; unavailable without navigator.locks', async () => {
  let calls = 0;
  const rows = await run(
    new OtherTabsProbe({ source: 'worker', locks: { query: () => (calls++, Promise.resolve({ held: [{ name: 'serial-log' }, { name: 'bench' }, { name: 'serial-log' }], pending: [{ name: 'bench' }] })) } }),
    undefined,
    120_000,
  );
  assert.equal(calls, 3);
  assert.deepEqual(rows.map((r) => r[3]), Array(3).fill('held=serial-log*2,bench; pending=bench'));
  assert.equal(lockNames([]), '');
  const none = await run(new OtherTabsProbe({ source: 'worker', locks: undefined }));
  assert.deepEqual(none.map((r) => r[3]), ['probe=otherTabs; what=navigator.locks']);
});

test('environment: the browser, the PC and what the tool adds; Client Hints where they exist', async () => {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';
  const rows = await run(new EnvironmentProbe({
    source: 'page', timeZone: 'Europe/Oslo', screen: { width: 2560, height: 1440, availWidth: 2560, availHeight: 1392, colorDepth: 24 }, pixelRatio: 1.25,
    extra: { commit: '5af6946e' },
    navigator: {
      userAgent: ua, hardwareConcurrency: 16, deviceMemory: 8, language: 'nb-NO', languages: ['nb-NO', 'en'],
      userAgentData: {
        platform: 'Windows', mobile: false, brands: [{ brand: 'Microsoft Edge', version: '159' }],
        getHighEntropyValues: (hints) => {
          assert.deepEqual(hints, ['platformVersion', 'fullVersionList', 'architecture', 'bitness']);
          return Promise.resolve({ platform: 'Windows', platformVersion: '19.0.0', architecture: 'x86', bitness: '64', fullVersionList: [{ brand: 'Microsoft Edge', version: '159.0.3400.1' }] });
        },
      },
    },
  }));
  assert.deepEqual(rows.map((r) => [r[2], r[3]]), [
    ['environment', `user_agent="${ua}"; cores=16; memory_gb=8; language=nb-NO; languages=nb-NO,en; platform=Windows; mobile=no; brands=Microsoft Edge 159; time_zone=Europe/Oslo; screen=2560x1440; screen_avail=2560x1392; color_depth=24; pixel_ratio=1.25; commit=5af6946e`],
    ['environment-ua', 'platform=Windows; platform_version=19.0.0; os=Windows 11; architecture=x86; bitness=64; versions=Microsoft Edge 159.0.3400.1'],
  ]);
  assert.equal(windowsName('Windows', '10.0.0'), 'Windows 10');
  assert.equal(windowsName('macOS', '15.0.0'), undefined);
  const none = await run(new EnvironmentProbe({ source: 'worker', navigator: null }));
  assert.deepEqual(none.map((r) => r[3]), ['navigator=unavailable; time_zone=?', 'probe=environment; what=userAgentData.getHighEntropyValues']);
});

test('errors: message and source of uncaught errors and rejections, at most so many a minute', async () => {
  const win = new FakeTarget();
  const rows = await run(new ErrorsProbe({ source: 'worker', target: win, maxPerMinute: 3 }), async (clock) => {
    win.dispatch('error', { message: 'Uncaught TypeError: x is undefined', filename: '/_next/static/chunks/bench.js', lineno: 12, colno: 345 });
    win.dispatch('unhandledrejection', { reason: new RangeError('bad\nvalue') });
    win.dispatch('error', { message: '', error: 'plain' });
    win.dispatch('error', { message: 'four' });
    win.dispatch('error', { message: 'five' });
    await clock.advance(61_000);
    win.dispatch('error', { message: 'six' });
  });
  assert.deepEqual(rows.map((r) => [r[2], r[3]]), [
    ['error', 'message=Uncaught TypeError: x is undefined; source=/_next/static/chunks/bench.js:12:345'],
    ['rejection', 'reason=RangeError: bad value'],
    ['error', 'message=plain; source=?:?:?'],
    ['errors-suppressed', 'count=2; max_per_minute=3'],
    ['error', 'message=six; source=?:?:?'],
  ]);
  assert.equal(win.listeners(), 0);
  const none = await run(new ErrorsProbe({ source: 'worker', target: null }));
  assert.deepEqual(none.map((r) => r[3]), ['probe=errors; what=global']);
});

test('idle: the state at start and on change, aborted at stop; unavailable without a permitted detector', async () => {
  let signal: AbortSignal | undefined;
  let threshold = 0;
  const det = Object.assign(new FakeTarget(), {
    userState: 'active' as string | null, screenState: 'unlocked' as string | null,
    start(o: { threshold: number; signal?: AbortSignal }) {
      signal = o.signal;
      threshold = o.threshold;
      return Promise.resolve();
    },
  }) as IdleDetectorLike & FakeTarget;
  const rows = await run(new IdleProbe({ detector: det, thresholdMs: 1000 }), () => {
    det.userState = 'idle';
    det.screenState = 'locked';
    det.dispatch('change');
  });
  assert.equal(threshold, 60_000);
  assert.ok(signal?.aborted);
  assert.deepEqual(rows.map((r) => [r[2], r[3]]), [
    ['idle-start', 'user=active; screen=unlocked; threshold_s=60'],
    ['idle', 'user=idle; screen=locked'],
  ]);
  assert.equal(det.listeners(), 0);
  const none = await run(new IdleProbe({ detector: null }));
  assert.deepEqual(none.map((r) => r[3]), ['probe=idle; what=IdleDetector (needs permission at a click)']);
});

test('the probes made from the globals in Node: nothing touched until started, then unavailable lines and no throw', async () => {
  const page = pageProbes();
  const worker = workerProbes();
  assert.deepEqual(page.map((p) => p.category), ['lag', 'page', 'computer', 'environment', 'errors', 'idle']);
  assert.deepEqual(worker.map((p) => p.category), ['lag', 'clocks', 'otherTabs', 'errors']);
  const r = new RingSinkText();
  r.log.add(...page, ...worker);
  r.log.start(['lag', 'page', 'clocks', 'computer', 'otherTabs', 'environment', 'errors', 'idle'] as CategoryId[]);
  await r.clock.advance(5000);
  await r.log.stop();
  assert.equal(r.clock.live, 0);
  const text = r.text();
  assert.match(text, /\tpage\tunavailable\tprobe=page; what=document\n/);
  assert.match(text, /\tpage\tunavailable\tprobe=idle; what=IdleDetector/);
});
