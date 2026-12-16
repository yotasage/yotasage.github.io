// Puts the fake Web Serial in a tab and in the bench worker over the DevTools protocol (D62), as the serial
// monitor's installFakeSerial does with Playwright: in the tab by `Page.addScriptToEvaluateOnNewDocument` (before any
// script of the page), in the worker by intercepting the `_next/static` chunk that holds `__BENCH_WORKER__` at the
// browser's level (`Fetch`, response stage) and prefixing the same script to it, so the fake's
// `WorkerNavigator.prototype.serial` is in place before the worker's code reads `navigator.serial`. Every other
// response is handed on unchanged. The browser's cache is off in the tab, so a reload fetches the chunk again.

export const WORKER_MARKER = '__BENCH_WORKER__';

/** Starts the interception on the browser's connection; returns { stop, prefixed } (prefixed counts the chunks). */
export async function interceptWorker(conn, getScript) {
  const state = { prefixed: 0, passed: 0, failed: [] };
  const onPaused = async (m) => {
    if (m.method !== 'Fetch.requestPaused' || m.sessionId !== undefined) return;
    const p = m.params;
    try {
      if (p.responseStatusCode === undefined || p.responseStatusCode >= 300) {
        await conn.send('Fetch.continueRequest', { requestId: p.requestId });
        return;
      }
      const r = await conn.send('Fetch.getResponseBody', { requestId: p.requestId });
      const body = r.base64Encoded ? Buffer.from(r.body, 'base64').toString('utf8') : r.body;
      if (!body.includes(WORKER_MARKER)) {
        state.passed++;
        await conn.send('Fetch.continueRequest', { requestId: p.requestId });
        return;
      }
      state.prefixed++;
      const out = `${getScript()}\n;${body}`;
      await conn.send('Fetch.fulfillRequest', {
        requestId: p.requestId,
        responseCode: p.responseStatusCode,
        responseHeaders: (p.responseHeaders ?? []).filter((h) => !/^content-length$/i.test(h.name)),
        body: Buffer.from(out, 'utf8').toString('base64'),
      });
    } catch (e) {
      state.failed.push(String(e.message ?? e).slice(0, 200));
      await conn.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
    }
  };
  conn.listeners.add(onPaused);
  await conn.send('Fetch.enable', { patterns: [{ urlPattern: '*/_next/static/*.js', requestStage: 'Response' }] });
  return {
    state,
    stop: async () => {
      conn.listeners.delete(onPaused);
      await conn.send('Fetch.disable').catch(() => {});
    },
  };
}

/** A tab with the fake in place before its scripts: opened on about:blank, the script added, the cache off, then
 * sent to `url`. */
export async function fakeTab(browser, url, script, errors) {
  const page = await browser.newPage('about:blank', errors);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: script });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Page.navigate', { url });
  return page;
}
