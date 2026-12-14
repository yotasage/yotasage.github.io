// M21: the first lines of a worker in the browser run (put in front of a blob: bootstrap, and of the URL wrapper
// /__m21/wrap.js). Answers the page's { __m21: 'probe' } message with what this worker may do, and keeps the site
// worker's own handler from seeing that message. Classic script: no import, no export.
(function () {
  var seen = [];
  self.addEventListener('securitypolicyviolation', function (e) { seen.push(e.effectiveDirective + ' ' + String(e.blockedURI).slice(0, 60)); });
  self.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.__m21 !== 'probe') return;
    e.stopImmediatePropagation();
    probe(d).then(function (out) { out.violations = seen.slice(); self.postMessage({ __m21: 'probe', out: out }); });
  });
  function tryFetch(u) {
    return fetch(u, { cache: 'no-store' }).then(function (r) { return 'allowed ' + r.status; }, function (e) { return 'blocked ' + e.name; });
  }
  function tryImport(u) {
    try { importScripts(u); return 'allowed'; } catch (e) { return 'blocked ' + e.name; }
  }
  async function probe(d) {
    var out = { href: String(self.location.href).replace(/#.*/, '#…').slice(0, 70), hashSeen: String(self.location.hash).length, origin: self.location.origin };
    out.fetchForeign = await tryFetch(d.foreign + '/x?from=' + d.tag);
    out.fetchOwn = await tryFetch(d.own + '/__m21/x');
    out.fetchRoot = await tryFetch('/__m21/x');
    try { out.newFunction = 'allowed ' + new Function('return 7')(); } catch (e) { out.newFunction = 'blocked ' + e.name; }
    try { out.eval = 'allowed ' + (0, eval)('7'); } catch (e) { out.eval = 'blocked ' + e.name; }
    try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = 'allowed'; } catch (e) { out.wasm = 'blocked ' + e.name; }
    out.importRoot = tryImport('/__m21/noop.js');
    out.importOwn = tryImport(d.own + '/__m21/noop.js');
    out.importForeign = tryImport(d.foreign + '/noop.js?from=' + d.tag);
    await new Promise(function (r) { setTimeout(r, 50); });
    return out;
  }
})();
