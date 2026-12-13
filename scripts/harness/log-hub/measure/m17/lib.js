// M17: what every test document shares. The server puts self.M17CFG (the addresses) in front of this file.
(function () {
  if (self.M17) return;
  const M = (self.M17 = { cfg: self.M17CFG, violations: [] });
  // Every policy that blocks something reports it here, with its own text in originalPolicy.
  document.addEventListener('securitypolicyviolation', (e) => M.violations.push({ d: e.effectiveDirective, u: e.blockedURI, p: e.originalPolicy, disposition: e.disposition, t: performance.now() }));
  M.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  M.tryFetch = async (u) => { try { const r = await fetch(u, { cache: 'no-store' }); return 'allowed ' + r.status; } catch (e) { return 'blocked ' + e.name; } };
  M.tryFn = () => { try { return 'allowed ' + new Function('return 7')(); } catch (e) { return 'blocked ' + e.name; } };
  // Every server of the kit accepts a WebSocket, so an error here is the policy's doing.
  M.tryWs = (u) => new Promise((res) => {
    const t = setTimeout(() => res('no answer in 4 s'), 4000);
    let ws;
    try { ws = new WebSocket(u); } catch (e) { clearTimeout(t); return res('blocked ' + e.name + ' (constructor threw)'); }
    ws.onopen = () => { clearTimeout(t); ws.close(); res('allowed (open)'); };
    ws.onerror = () => { clearTimeout(t); res('blocked (error event)'); };
  });
  /** One question to a probe worker (worker.js); an error event or silence is an answer too. */
  M.ask = (w, q) => new Promise((res) => {
    const t = setTimeout(() => res({ error: 'no answer in 6 s' }), 6000);
    w.onmessage = (e) => { clearTimeout(t); res(e.data); };
    w.onerror = (e) => { clearTimeout(t); if (e.preventDefault) e.preventDefault(); res({ error: 'error event' }); };
    w.postMessage(q);
  });
  M.workerSource = () => fetch('/__m17/worker.js', { cache: 'no-store' }).then((r) => r.text());
  M.blobWorker = (src) => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  M.post = (path, body) => fetch(path, { method: 'POST', body: JSON.stringify(body) });
  M.addMeta = (content, parent) => { const m = document.createElement('meta'); m.httpEquiv = 'Content-Security-Policy'; m.content = content; (parent || document.head).appendChild(m); return m; };
})();
