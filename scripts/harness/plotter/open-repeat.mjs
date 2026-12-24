// BL768: does an area open every time on a busy PC? Opens it again and again (`openArea`, a fresh context each time)
// while worker threads keep the processor busy, and prints how long each opening took and what a failed one waited for:
// what the page shows, the frames it gets, its errors and the requests that have not ended. Before the fix every second
// opening of a fresh browser failed (`pageShown` in ui-lib.mjs has the reason).
//   npx tsx open-repeat.mjs [base URL] [--n 20] [--load <threads, default 1.5 × the cores>] [--start keep] [--browser each]
// `--browser each` starts Edge anew for every opening, as the first area of a run has it. Without a base URL it builds
// the site and serves it, as `npm run ui`. Exit code 1 when an opening failed.
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import { closeArea, launchBrowser, openArea, session, startSite } from './ui-lib.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(`--${name}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const N = Number(opt('n', 20));
const LOAD = Number(opt('load', Math.round(cpus().length * 1.5)));
const START = opt('start', 'example');
const EACH = opt('browser', 'one') === 'each';
/** Longest an opening may take before it counts as stalled (more than openArea's own limits). */
const LIMIT = 120000;

const site = await startSite(args[0]);
let burners = [];
const burn = () => { burners = Array.from({ length: LOAD }, () => new Worker('for (;;) Math.sqrt(Math.random())', { eval: true })); };
const rest = () => Promise.all(burners.map((b) => b.terminate()));
let browser = null;
/** What each page still waits for: a request leaves the map when it ends. */
let open = new Map();
const failedRequests = [];
async function start() {
  const b = await launchBrowser();
  browser = b.browser;
  return `${b.name} ${b.version}`;
}
console.log(`=== ${await start()}: ${N} openings${EACH ? ', a browser each,' : ''} beside ${LOAD} busy threads on ${cpus().length} logical cores`);

/** openArea makes the context itself: its page is watched from the first request on through the browser's newContext. */
function watch() {
  const make = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const c = await make(o);
    open = new Map();
    c.on('request', (r) => open.set(r, performance.now()));
    c.on('requestfinished', (r) => open.delete(r));
    c.on('requestfailed', (r) => { open.delete(r); failedRequests.push(`${r.url()} ${r.failure()?.errorText}`); });
    return c;
  };
}
watch();

const within = (p, ms, late) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(() => r(late), ms); })]).finally(() => clearTimeout(t)); };
const LATE = Symbol('late');
let failed = 0;
const times = [];
try {
  for (let i = 1; i <= N; i++) {
    // The browser starts without the load: that alone took a minute beside it, and is not what is measured.
    if (EACH && i > 1) { await rest(); await browser.close().catch(() => {}); await start(); watch(); }
    if (EACH || i === 1) burn();
    const errors = session.pageErrors.length + session.consoleErrors.length;
    failedRequests.length = 0;
    const t0 = performance.now();
    const opening = openArea(browser, site.base, `open-${i}`, { start: START });
    opening.catch(() => {});
    try {
      const got = await within(opening, LIMIT, LATE);
      if (got === LATE) throw new Error(`not open after ${LIMIT / 1000} s`);
      times.push(performance.now() - t0);
      console.log(`PASS  opening ${i}  ${(times.at(-1) / 1000).toFixed(1)} s`);
      await closeArea(`open-${i}`, got.context, got.page);
    } catch (e) {
      failed++;
      const page = browser.contexts().at(-1)?.pages()[0];
      // Frames the page is given in a second: Playwright's own waits look once a frame.
      const frames = () => within(page.evaluate(() => new Promise((res) => {
        let n = 0;
        const f = () => { n++; requestAnimationFrame(f); };
        requestAnimationFrame(f);
        setTimeout(() => res(n), 1000);
      })).catch((x) => String(x)), 5000, 'no answer');
      if (page) console.log(`      frames in 1 s: ${await frames()}, then ${await frames()}; after bringToFront ${await page.bringToFront().then(frames, String)}`);
      const seen = page ? await within(page.evaluate(() => ({
        visible: document.visibilityState,
        focus: document.hasFocus(),
        host: window.__plotter?.kind ?? null,
        ready: document.readyState,
        start: !!document.querySelector('[data-testid=plotter-start]'),
        canvas: document.querySelector('[data-testid=plotter-canvas]')?.getBoundingClientRect().toJSON() ?? null,
        text: document.body.innerText.slice(0, 200),
        scripts: performance.getEntriesByType('resource').filter((r) => /\.js/.test(r.name)).length,
      })).catch((x) => String(x)), 5000, 'the page does not answer') : 'no page';
      console.log(`FAIL  opening ${i}  ${((performance.now() - t0) / 1000).toFixed(1)} s  ${String(e?.message ?? e).split('\n').slice(0, 3).join(' | ')}`);
      console.log(`      page: ${JSON.stringify(seen)}`);
      console.log(`      not ended: ${JSON.stringify([...open].map(([r, t]) => `${r.url()} ${((performance.now() - t) / 1000).toFixed(1)} s`))}`);
      console.log(`      failed: ${JSON.stringify(failedRequests)}  errors: ${JSON.stringify([...session.pageErrors, ...session.consoleErrors].slice(-(session.pageErrors.length + session.consoleErrors.length - errors) || Infinity).map((x) => x.text))}`);
      for (const c of browser.contexts()) await c.close().catch(() => {});
    }
  }
} finally {
  await rest();
  await browser.close().catch(() => {});
  site.stop();
}
times.sort((a, b) => a - b);
console.log(`=== ${N - failed} of ${N} opened; median ${((times[times.length >> 1] ?? NaN) / 1000).toFixed(1)} s, longest ${((times.at(-1) ?? NaN) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
