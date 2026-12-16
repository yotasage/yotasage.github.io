// Instrument control, the page in a browser: a filter between the worker and the page, installed before the page's
// scripts run (`Page.addScriptToEvaluateOnNewDocument`). The simulated bench runs inside the worker, out of the
// page's reach, and has no way to miss an answer, hold a meter at its panel or tell a mode from its readback on
// the page's command; the checks make the worker's messages say so on their way in, as the worker would.
//
// `window.__patch(message)`, when a check sets it, changes every message before the page sees it.
// `window.__replay()` delivers the worker's last state message again (through the patch), as the worker does
// when something changes: what a check makes it say then shows without waiting for the next real state.
// `window.__acks` lists every `ackDiagnostics` the page posts ({ key, upTo }).

export const MESSAGE_HOOK = `(() => {
  if (window.__hooked) return;
  window.__hooked = true;
  window.__patch = null;
  window.__acks = [];
  const d = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
  let last = null;
  let target = null;
  let handler = null;
  const apply = (data) => { if (typeof window.__patch === 'function' && data !== null && typeof data === 'object') window.__patch(data); };
  Object.defineProperty(Worker.prototype, 'onmessage', {
    configurable: true,
    get() { return d.get.call(this); },
    set(fn) {
      if (typeof fn !== 'function') { d.set.call(this, fn); return; }
      const w = this;
      d.set.call(this, (e) => {
        const data = e.data;
        if (data !== null && typeof data === 'object' && data.type === 'state') { last = structuredClone(data); target = w; handler = fn; }
        apply(data);
        return fn.call(w, e);
      });
    },
  });
  window.__replay = () => {
    if (last === null) return false;
    const data = structuredClone(last);
    apply(data);
    handler.call(target, { data });
    return true;
  };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    if (m !== null && typeof m === 'object' && m.type === 'ackDiagnostics') window.__acks.push({ key: m.key, upTo: m.upTo });
    return post.call(this, m, ...rest);
  };
})()`;
