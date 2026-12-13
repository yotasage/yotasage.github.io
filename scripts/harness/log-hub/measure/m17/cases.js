// M17, the rest of M8: what each scratch case does. One case per document (data-case on <html>); its meta policy is
// in server.mjs's caseTable. The result is posted to /__m17/case-report and the browser moves on to /__m17/next.
(async function () {
  const M = self.M17, C = M.cfg;
  const name = document.documentElement.dataset.case;
  const R = {};
  const f = (i, tag) => `${C.f[i]}/x?${name}-${tag || i}`;
  const own = `${C.own}/__m17/x`;
  const three = async (tag) => { const o = {}; for (let i = 1; i <= 3; i++) o['f' + i] = await M.tryFetch(f(i, tag + i)); return o; };
  const hits = async () => (await fetch('/__m17/hits', { cache: 'no-store' })).json();

  const CASES = {
    // The earlier measurement's core (csp/run.mjs), here also over https.
    async core() {
      const q = { fetch: { foreign: f(1), own }, fn: true };
      R.page = { foreign: await M.tryFetch(f(1, 'page')), fn: M.tryFn() };
      R.urlWorker = await M.ask(new Worker('/__m17/worker.js'), q);
      R.blobWorker = await M.ask(M.blobWorker(await M.workerSource()), q);
      R.wsOwn = await M.tryWs(C.wsOwn);
      R.wsForeign = await M.tryWs(C.ws[1] + '/core');
    },
    // A blob: worker started BEFORE a second, narrower meta policy: does the narrowing reach it?
    async narrow() {
      const src = await M.workerSource();
      const first = M.blobWorker(src);
      R.firstBefore = await M.ask(first, { fetch: { f1: f(1, 'w1-before'), f2: f(2, 'w1-before') }, ws: { f1: C.ws[1] + '/w1-before' } });
      R.pageBefore = await M.tryFetch(f(1, 'page-before'));
      M.addMeta("connect-src 'self'");
      R.pageAfter = await M.tryFetch(f(1, 'page-after'));
      R.firstAfter = await M.ask(first, { fetch: { f1: f(1, 'w1-after') }, ws: { f1: C.ws[1] + '/w1-after' } });
      R.secondAfter = await M.ask(M.blobWorker(src), { fetch: { f1: f(1, 'w2-after') }, ws: { f1: C.ws[1] + '/w2-after' } });
    },
    // A data: worker: may it start, and which policy does it get?
    async data() {
      const url = 'data:text/javascript;base64,' + btoa(await M.workerSource());
      let w;
      try { w = new Worker(url); } catch (e) { R.start = 'blocked ' + e.name + ' (constructor threw)'; return; }
      const a = await M.ask(w, { fetch: { f1: f(1), f2: f(2), own }, fn: true });
      R.start = a.error ? `blocked (${a.error})` : 'allowed (started)';
      R.worker = a;
    },
    // Scripts that sit before the meta in the document.
    async early() {
      const E = window.__early || {};
      R.inlineBeforeRan = !!E.inlineRan;
      R.externalBeforeRan = !!window.__earlyExternalRan;
      R.inlineAfterRan = !!window.__lateInline;
      R.fnBefore = E.fnBefore;
      R.fetchBefore = await E.fetchBefore;
      R.fnAfter = E.fn ? E.fn() : 'no early script';
      R.fetchAfter = E.fetch ? await E.fetch('after') : 'no early script';
      R.timer = await Promise.race([E.timer, M.sleep(3000).then(() => ({ fn: 'no timer in 3 s', fetch: 'no timer in 3 s' }))]);
    },
    // form-action, base-uri and img-src in a meta policy (misc), and the same actions without them (misc-control).
    async misc() {
      const base = document.createElement('base');
      base.href = C.f[1] + '/base/';
      document.head.appendChild(base);
      R.base = document.baseURI.startsWith(C.f[1]) ? 'allowed' : 'blocked';
      base.remove();
      const frame = document.createElement('iframe');
      frame.name = 'sink';
      document.body.appendChild(frame);
      const form = document.createElement('form');
      form.action = `${C.f[1]}/form-${name}`;
      form.method = 'get';
      form.target = 'sink';
      document.body.appendChild(form);
      // Firefox throws here when form-action refuses: an exception without a name, nsresult 0x805a0061.
      try { form.submit(); } catch (e) { const n = /nsresult: "(\w+)/.exec(String(e)); R.formThrew = (e && e.name) || (n ? 'nsresult ' + n[1] : String(e).slice(0, 60)); }
      R.imgEvent = await new Promise((res) => {
        const i = new Image();
        const t = setTimeout(() => res('no event in 4 s'), 4000);
        i.onload = () => { clearTimeout(t); res('allowed (load event)'); };
        i.onerror = () => { clearTimeout(t); res('blocked (error event)'); };
        i.src = `${C.f[1]}/beacon-${name}.png`;
      });
      const div = document.createElement('div');
      div.style.cssText = `width:20px;height:20px;background:url("${C.f[1]}/bg-${name}.png")`;
      document.body.appendChild(div);
      await M.sleep(1200);
      const h = (await hits()).join('\n');
      const port = new URL(C.f[1]).port;
      R.form = h.includes(`${port} /form-${name}`) ? 'allowed' : 'blocked';
      R.img = h.includes(`${port} /beacon-${name}.png`) ? 'allowed' : 'blocked';
      R.css = h.includes(`${port} /bg-${name}.png`) ? 'allowed' : 'blocked';
    },
    // 'self' in connect-src against a WebSocket to the page's own host and port.
    async 'ws-self'() {
      R.wsOwn = await M.tryWs(C.wsOwn);
      R.wsForeign = await M.tryWs(C.ws[1] + '/ws-self');
      R.fetchOwn = await M.tryFetch(own);
    },
    // What counts as "the policy is in the document": a meta in <body>, a changed content attribute, a removed meta.
    async dom() {
      R.start = await three('start');
      const inBody = M.addMeta("connect-src 'self'", document.body);
      R.metaInBody = await three('body');
      inBody.remove();
      const inHead = M.addMeta(`connect-src 'self' ${C.f[1]} ${C.f[2]}`);
      R.metaInHead = await three('head');
      inHead.content = "connect-src 'self'";
      R.contentChanged = await three('changed');
      inHead.remove();
      R.metaRemoved = await three('removed');
    },
  };
  CASES['data-a'] = CASES['data-b'] = CASES['data-c'] = CASES.data;
  CASES['misc-control'] = CASES.misc;

  try { await CASES[name](); } catch (e) { R.error = e && e.name ? e.name + ': ' + e.message + ' @ ' + String(e.stack).split('\n')[0] : String(e); }
  await M.sleep(200);
  R.violations = [...new Set(M.violations.map((v) => `${v.d} ${v.u}`))];
  R.ua = navigator.userAgent;
  await M.post('/__m17/case-report', { case: name, ...R });
  location.href = '/__m17/next';
})();
