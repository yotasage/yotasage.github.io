// M17: the driver inside the temporary Next.js pages (m17-*). The page loads it once per document and calls
// __m17.arrived() from each page's effect, so a client-side navigation is seen too. At each arrival it measures what
// is in force, posts that to the server and does what the server answers: click a link, or go to an address.
// The server serves this file with lib.js in front of it.
(function () {
  if (window.__m17) return;
  const M = self.M17, C = M.cfg;
  const doc = Math.random().toString(36).slice(2, 8); // one per document: the same after a client-side navigation
  let metaSeq = 0, watchdog = 0;

  async function measure() {
    const from = M.violations.length;
    const firstScript = document.querySelector('script');
    const metas = [...document.querySelectorAll('meta[http-equiv]')].filter((m) => /^content-security-policy$/i.test(m.httpEquiv)).map((m) => {
      if (!m.__m17id) m.__m17id = `${doc}.${++metaSeq}`; // a new number means a new element
      return {
        id: m.__m17id, content: m.content, nextHead: m.hasAttribute('data-next-head'),
        where: m.parentNode === document.head ? 'head' : m.parentNode.nodeName.toLowerCase(),
        beforeFirstScript: !!firstScript && !!(m.compareDocumentPosition(firstScript) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
    const f = [];
    for (let i = 1; i <= 3; i++) f.push(await M.tryFetch(`${C.f[i]}/x?m17-${location.pathname.slice(1)}`));
    // The check proposed for the hub: an inline script that the strict policy must refuse, and no network at all.
    const t0 = performance.now();
    window.__m17inline = 0;
    const s = document.createElement('script');
    s.textContent = 'window.__m17inline=1';
    document.head.appendChild(s);
    s.remove();
    const inlineRan = window.__m17inline === 1;
    const syncMs = performance.now() - t0;
    const evalRan = M.tryFn().startsWith('allowed');
    await M.sleep(250);
    const ev = M.violations.slice(from);
    const hubEvent = ev.find((v) => v.u === 'inline' && /^script-src/.test(v.d));
    return {
      page: location.pathname, doc, metas, f, inlineRan, evalRan, syncMs,
      eventMs: hubEvent ? hubEvent.t - t0 : null, inlinePolicy: hubEvent ? hubEvent.p : null,
      policies: [...new Set(ev.map((v) => v.p))], events: ev.map((v) => `${v.d} ${v.u}`), ua: navigator.userAgent,
    };
  }

  function act(ins) {
    if (ins.do === 'go') { location.href = ins.url; return; }
    const stalled = async (why) => act(await (await M.post('/__m17/arrive', { stalled: why, page: location.pathname, doc })).json());
    const el = document.getElementById(ins.id);
    if (!el) { stalled(`no element ${ins.id}`); return; }
    watchdog = setTimeout(() => stalled(`no arrival 8 s after the click on ${ins.id}`), 8000);
    el.click();
  }

  async function arrived() {
    clearTimeout(watchdog);
    await M.sleep(200); // next/head changes <head> a moment after the page's effect
    act(await (await M.post('/__m17/arrive', await measure())).json());
  }

  window.__m17 = { arrived };
  arrived();
})();
