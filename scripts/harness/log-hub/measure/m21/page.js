// M21, question 4: runs in the scratch test page /__m21/test.html, which carries the planned meta policy. Starts real
// workers of the export in several ways, drives each with a real request, probes what each may do, and posts the
// report to the local server. Nothing here is site code.
(async function () {
  const cfg = await (await fetch('/__m21/config.json')).json();
  const own = location.origin;
  const R = { ua: navigator.userAgent, policy: document.querySelector('meta[http-equiv]').content, results: [] };

  const pageViolations = [];
  document.addEventListener('securitypolicyviolation', (e) => pageViolations.push(e.effectiveDirective + ' ' + String(e.blockedURI).slice(0, 60)));
  const tryFetch = (u) => fetch(u, { cache: 'no-store' }).then((r) => 'allowed ' + r.status, (e) => 'blocked ' + e.name);
  R.page = { fetchForeign: await tryFetch(cfg.foreign + '/x?from=page') };
  try { R.page.newFunction = 'allowed ' + new Function('return 7')(); } catch (e) { R.page.newFunction = 'blocked ' + e.name; }

  const PROBE = await (await fetch('/__m21/probe.js')).text();
  // The wrapper a blob: worker needs for root-relative addresses ("/qr/x.wasm", "/_next/…"): its base is the blob: URL,
  // which no relative address can be resolved against.
  const ROOTFIX = `(function(){var o=self.location.origin,fix=function(u){return typeof u==='string'&&u.charAt(0)==='/'&&u.charAt(1)!=='/'?o+u:u};
var f=self.fetch;self.fetch=function(u,i){return f.call(self,fix(u),i)};
var s=self.importScripts;self.importScripts=function(){return s.apply(self,Array.prototype.map.call(arguments,fix))};
var X=self.XMLHttpRequest&&XMLHttpRequest.prototype.open;if(X)XMLHttpRequest.prototype.open=function(){arguments[1]=fix(arguments[1]);return X.apply(this,arguments)};})();`;

  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  const QR_ROWS = '1fc37f 105e41 174e5d 17495d 175d5d 104941 1fd57f 000300 154a12 0db44a 12f515 1fa043 18c956 001aa9 1fcee4 1047b8 175ae5 174c46 175111 104447 1fd555'.split(' ');
  function qrImage() {
    const n = 21, q = 4, s = 8, w = (n + 2 * q) * s;
    const img = new ImageData(w, w);
    img.data.fill(255);
    for (let y = 0; y < n; y++) {
      const row = parseInt(QR_ROWS[y], 16);
      for (let x = 0; x < n; x++) {
        if (!((row >> (n - 1 - x)) & 1)) continue;
        for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const i = (((y + q) * s + dy) * w + (x + q) * s + dx) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; }
      }
    }
    return img;
  }

  // One real request per worker, in the worker's own protocol (read from its client file), with a checked answer.
  const DRIVERS = {
    hash: {
      post: (w) => w.postMessage({ jobId: 1, payload: { kind: 'text', text: 'abc', textEncoding: 'utf8' }, algorithms: ['SHA-256'], hmacKey: null }),
      pick: (m) => (m && m.jobId === 1 && (m.type === 'digest' || m.type === 'error') ? m : undefined),
      check: (m) => (m.type === 'digest' && hex(m.rawBytes) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' ? '' : 'wrong answer: ' + JSON.stringify(m).slice(0, 80)),
    },
    trial: {
      post: (w) => w.postMessage({ id: 7, pattern: 'a+', flags: '', lines: ['aaa', 'b', 'xa'], mode: 'first' }),
      pick: (m) => (m && m.id === 7 && (m.type === 'done' || m.type === 'error') ? m : undefined),
      check: (m) => (m.type === 'done' && Array.from(m.counts).join() === '1,0,1' ? '' : 'wrong answer: ' + JSON.stringify(m).slice(0, 80)),
    },
    fft: {
      post: (w) => w.postMessage({ t: 'read', req: 1, key: 1, id: 'm21', name: 'm21.csv', file: new File(['t,v\n0,1\n0.001,2\n0.002,3\n0.003,4\n'], 'm21.csv', { type: 'text/csv' }), companion: null, fix: {} }),
      pick: (m) => (m && m.t === 'read' && m.req === 1 && (m.phase === 'done' || m.phase === 'failed') ? m : undefined),
      check: (m) => (m.phase === 'done' && m.ds.rows === 4 && m.ds.columns.length === 2 ? '' : 'wrong answer: ' + JSON.stringify(m.phase === 'done' ? { rows: m.ds.rows, cols: m.ds.columns.length } : m.problem).slice(0, 120)),
    },
    qr: {
      post: (w) => { const img = qrImage(); w.postMessage({ id: 1, image: img, options: { formats: 'qr', thorough: false } }, [img.data.buffer]); },
      pick: (m) => (m && m.id === 1 && (m.detections || m.error) ? m : undefined),
      check: (m) => (m.detections && m.detections.length === 1 && m.detections[0].text === 'M21' ? '' : 'wrong answer: ' + (m.error || JSON.stringify(m.detections.map((d) => d.text))).slice(0, 120)),
    },
  };

  // The ways to start one worker. `t` is { entry, chunks } as the build's loader module names them.
  function variants(t) {
    const params = (prefix) => '#params=' + encodeURIComponent(JSON.stringify([t.chunks.map((c) => prefix + c).reverse(), '', prefix, null, null]));
    const rel = params('/_next/');            // exactly what the site's own loader puts in the URL
    const abs = params(own + '/_next/');      // the same with absolute addresses, for a worker whose base is a blob: URL
    const blob = (parts) => URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
    const entryAbs = own + t.entry;
    // The site's own bootstrap: what Turbopack's 927-byte entry file does, with the chunk list written in.
    const list = t.chunks.map((c) => own + '/_next/' + c);
    const runtime = list[list.length - 1], rest = list.slice(0, -1);
    const ownBoot = `(function(){var u=${JSON.stringify(rest)};Object.assign(self,{TURBOPACK_NEXT_CHUNK_URLS:u,TURBOPACK_ASSET_SUFFIX:'',TURBOPACK_CHUNK_BASE_PATH:${JSON.stringify(own + '/_next/')},NEXT_DEPLOYMENT_ID:'',NEXT_CLIENT_ASSET_SUFFIX:''});importScripts.apply(self,u.slice().reverse().concat(${JSON.stringify(runtime)}))})();`;
    return [
      { name: 'a url (as the site)', probe: false, make: () => new Worker(t.entry + rel) },
      { name: 'a2 url, own wrapper file', probe: true, make: () => new Worker('/__m21/wrap.js?entry=' + encodeURIComponent(t.entry) + rel) },
      { name: 'b blob importScripts(entry) #rel', probe: true, make: () => new Worker(blob([PROBE, `\nimportScripts(${JSON.stringify(entryAbs)});`]) + rel) },
      { name: 'b blob importScripts(entry) #abs', probe: true, make: () => new Worker(blob([PROBE, `\nimportScripts(${JSON.stringify(entryAbs)});`]) + abs) },
      { name: 'b blob module import entry', probe: true, make: () => new Worker(blob([PROBE, `\nimport ${JSON.stringify(entryAbs)};`]) + abs, { type: 'module' }) },
      { name: 'c blob entry text #rel', probe: true, make: async () => new Worker(blob([PROBE, '\n', await (await fetch(t.entry)).text()]) + rel) },
      { name: 'c blob entry text #abs', probe: true, make: async () => new Worker(blob([PROBE, '\n', await (await fetch(t.entry)).text()]) + abs) },
      { name: 'd blob own bootstrap, abs base', probe: true, make: () => new Worker(blob([PROBE, '\n', ownBoot])) },
      { name: 'e blob rootfix + own bootstrap', probe: true, make: () => new Worker(blob([PROBE, '\n', ROOTFIX, '\n', ownBoot])) },
      { name: 'f blob rootfix + importScripts(entry) #rel', probe: true, make: () => new Worker(blob([PROBE, '\n', ROOTFIX, `\nimportScripts(${JSON.stringify(entryAbs)});`]) + rel) },
    ];
  }

  function listen(w) {
    const got = [];
    const waiters = new Set();
    const state = { error: '' };
    const settle = () => { for (const f of waiters) f(); };
    w.addEventListener('message', (e) => { got.push(e.data); settle(); });
    w.addEventListener('error', (e) => { state.error = state.error || ('error: ' + (e.message || '(no message)')).slice(0, 160); e.preventDefault(); settle(); });
    w.addEventListener('messageerror', () => { state.error = state.error || 'messageerror'; settle(); });
    const wait = (pick, ms) => new Promise((resolve) => {
      const timer = setTimeout(() => { waiters.delete(look); resolve({ timeout: true }); }, ms);
      function look() {
        for (const m of got) { const v = pick(m); if (v !== undefined) { clearTimeout(timer); waiters.delete(look); return resolve({ value: v }); } }
        if (state.error) { clearTimeout(timer); waiters.delete(look); resolve({ error: state.error }); }
      }
      waiters.add(look);
      look();
    });
    return { wait, state };
  }

  const only = new URLSearchParams(location.search).get('only');
  for (const t of cfg.workers) {
    const driver = DRIVERS[t.key];
    const initial = new Set(t.chunks.map((c) => '/_next/' + c).concat(t.entry));
    for (const v of variants(t)) {
      if (only && !(t.key + ' ' + v.name).includes(only)) continue;
      const row = { worker: t.key, variant: v.name };
      await fetch('/__m21/requests');
      const before = pageViolations.length;
      let w = null;
      try {
        w = await v.make();
        const { wait, state } = listen(w);
        driver.post(w);
        const a = await wait(driver.pick, 12000);
        row.ok = a.value !== undefined && driver.check(a.value) === '';
        row.detail = a.value !== undefined ? driver.check(a.value) : a.error || 'no answer in 12 s';
        if (v.probe) {
          state.error = '';
          w.postMessage({ __m21: 'probe', foreign: cfg.foreign, own, tag: t.key });
          const p = await wait((m) => (m && m.__m21 === 'probe' ? m.out : undefined), row.ok ? 8000 : 3000);
          row.probe = p.value || { none: p.error || 'no probe answer' };
        }
      } catch (e) {
        row.ok = false;
        row.detail = 'threw: ' + String(e).slice(0, 160);
      }
      if (w) w.terminate();
      const asked = await (await fetch('/__m21/requests')).json();
      row.chunksAsked = asked.filter((p) => p.startsWith('/_next/')).length;
      row.lazyChunks = asked.filter((p) => p.startsWith('/_next/') && !initial.has(p)).length;
      row.otherAsked = asked.filter((p) => !p.startsWith('/_next/'));
      row.pageViolations = pageViolations.slice(before);
      R.results.push(row);
    }
  }
  // The 3D viewer's reader (occt-import-js, served unmodified from /3d/occt/): its start only, from a blob: URL as the
  // site does today and from a URL. Its embind glue makes functions from text.
  if (!only || 'occt'.includes(only)) {
    const src = await (await fetch('/__m21/occt.js')).text();
    for (const [variant, make] of [['blob (as lib/viewer3d/occt.ts starts it)', () => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))], ['url', () => new Worker('/__m21/occt.js')]]) {
      const before = pageViolations.length;
      const w = make();
      const { wait } = listen(w);
      w.postMessage({ base: own + '/3d/occt/' });
      const a = await wait((m) => (m && (m.ok || m.error) ? m : undefined), 60000);
      w.terminate();
      R.results.push({ worker: 'occt', variant, ok: !!(a.value && a.value.ok), detail: a.value ? a.value.error || '' : a.error || 'no answer in 60 s', pageViolations: pageViolations.slice(before) });
    }
  }
  await fetch('/__m21/report', { method: 'POST', body: JSON.stringify(R) });
  document.title = 'M21 done';
})();
