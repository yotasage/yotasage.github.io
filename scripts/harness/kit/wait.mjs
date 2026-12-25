// Waiting: every wait polls a condition and ends at a time limit with what was expected and what was there instead.
// A fixed pause is right only when the check is that nothing happens; `settle` and `never` are for that, and the
// summary counts them. Nothing here needs `page.waitForTimeout`.

import { readFileSync } from 'node:fs';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const one = (text, max = 300) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max)}…` : t; };
const secs = (ms) => (ms >= 1000 ? `${+(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const show = (v) => { try { return one(JSON.stringify(v) ?? String(v)); } catch { return one(String(v)); } };

/** The deliberate pauses of this process: `{ count, ms }`, printed with the summary. */
export const pauses = { count: 0, ms: 0 };

/**
 * Polls `fn` (sync or async) until it gives something truthy, and returns that. At the limit it throws
 * "waited 10 s for <what>; there was: …", where "there" is `saw()` when given (say what the page showed), else the
 * last value of `fn` or the error it last threw. An error from `fn` counts as "not yet" (a page that is navigating
 * throws for a moment).
 */
export async function waitFor(what, fn, { timeout = 10_000, every = 50, saw = null } = {}) {
  const until = Date.now() + timeout;
  let last, error = null;
  for (;;) {
    try { last = await fn(); error = null; } catch (e) { error = e; }
    if (!error && last) return last;
    if (Date.now() >= until) break;
    await sleep(Math.min(every, Math.max(1, until - Date.now())));
  }
  let there = error ? `the error "${one(error?.message ?? error)}"` : show(last);
  if (saw) {
    try { there = one(await withLimit('what was there', Promise.resolve(saw()), 5000), 600); } catch { /* keep the last value */ }
  }
  const e = new Error(`waited ${secs(timeout)} for ${what}; there was: ${there}`);
  e.name = 'WaitTimeout';
  throw e;
}

/** `promise`, or an error after `ms` that names `what`. For a single call that has no limit of its own. */
export function withLimit(what, promise, ms) {
  let timer;
  const limit = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error(`no answer within ${secs(ms)}: ${what}`), { name: 'WaitTimeout' })), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/**
 * The one honest pause: `why` says what must not happen in the meantime ("no error after the page is up"). For
 * anything that should happen, use `waitFor`. Longer than 5 s is refused; that is a wait for something.
 */
export async function settle(why, ms) {
  if (typeof why !== 'string' || why.trim().length < 8) throw new Error('settle(why, ms): say what must not happen during the pause');
  if (!(ms > 0 && ms <= 5000)) throw new Error(`settle: ${ms} ms is not a pause of at most 5 s; wait for something with waitFor`);
  pauses.count++;
  pauses.ms += ms;
  await sleep(ms);
}

/** Watches for `during` ms that `fn` stays falsy; throws with what it gave when it does not. */
export async function never(what, fn, { during = 500, every = 50 } = {}) {
  pauses.count++;
  pauses.ms += during;
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) throw new Error(`${what} was not to happen, but did after ${secs(Date.now() - t0)}: ${show(v)}`);
    if (Date.now() - t0 >= during) return;
    await sleep(Math.min(every, Math.max(1, during - (Date.now() - t0))));
  }
}

// --- pages ----------------------------------------------------------------------------------------------------

/** What a visitor can read: the page's text and the values of its fields. */
export const shownText = (page) => page.evaluate(() => [document.body?.innerText ?? '', ...[...document.querySelectorAll('input,textarea,output')].map((e) => e.value)].join('\n'));

const holds = (text, wanted) => (typeof wanted === 'string' ? text.includes(wanted) : wanted.test(text));

/** Waits until `wanted` (a text or a pattern) shows in the page's text or fields; `gone: true` waits until it does not. */
export async function waitForText(page, wanted, { timeout = 10_000, gone = false } = {}) {
  let text = '';
  await waitFor(`the text ${wanted} to ${gone ? 'go' : 'show'}`, async () => holds(text = await shownText(page), wanted) !== gone, {
    timeout, every: 100, saw: () => `a page that reads "${one(text, 400)}"`,
  });
  return text;
}

/**
 * Records what goes wrong in a page from now on: errors it throws, errors it logs, and (with `base`) requests to
 * anywhere but `base`. `problems()` lists them, each once; `ignore` is a pattern for those that are expected.
 */
export function watchPage(page, { base = null, ignore = null } = {}) {
  const seen = [];
  const add = (text) => { if (!(ignore && ignore.test(text)) && !seen.includes(text)) seen.push(text); };
  const origin = base ? new URL(base).origin : null;
  page.on('pageerror', (e) => add(`page error: ${one(String(e?.message ?? e).split('\n')[0], 240)}`));
  page.on('console', (m) => { if (m.type() === 'error') add(`console error: ${one(m.text().split('\n')[0], 240)}`); });
  if (origin) {
    page.on('request', (r) => {
      const u = r.url();
      if (!(u === origin || u.startsWith(`${origin}/`)) && !/^(data|blob):/.test(u)) add(`request to another origin: ${u.slice(0, 160)}`);
    });
  }
  return { problems: () => [...seen], clear: () => { seen.length = 0; } };
}

/**
 * Does `act()` (the click that saves a file) and waits for the download to arrive whole. Returns
 * `{ name, bytes, text() }`. The context must take downloads (Playwright's default).
 */
export async function waitForDownload(page, act, { timeout = 15_000 } = {}) {
  const coming = page.waitForEvent('download', { timeout });
  coming.catch(() => {});
  await act();
  let download;
  try { download = await coming; } catch { throw Object.assign(new Error(`waited ${secs(timeout)} for a download; none came`), { name: 'WaitTimeout' }); }
  const name = download.suggestedFilename();
  const failure = await withLimit(`the download ${name}`, download.failure(), timeout);
  if (failure) throw new Error(`the download ${name} failed: ${failure}`);
  const bytes = readFileSync(await download.path());
  return { name, bytes, text: () => bytes.toString('utf8') };
}
