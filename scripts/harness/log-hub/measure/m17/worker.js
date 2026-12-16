// M17: the probe worker, started from its URL, from a blob: URL or from a data: URL. It answers each message
// { fetch: { name: url }, ws: { name: url }, fn: true } with what it was allowed to do.
// The server puts self.M17CFG in front of this file.
const tryFetch = async (u) => { try { const r = await fetch(u, { cache: 'no-store' }); return 'allowed ' + r.status; } catch (e) { return 'blocked ' + e.name; } };
const tryFn = () => { try { return 'allowed ' + new Function('return 7')(); } catch (e) { return 'blocked ' + e.name; } };
const tryWs = (u) => new Promise((res) => {
  const t = setTimeout(() => res('no answer in 4 s'), 4000);
  let ws;
  try { ws = new WebSocket(u); } catch (e) { clearTimeout(t); return res('blocked ' + e.name + ' (constructor threw)'); }
  ws.onopen = () => { clearTimeout(t); ws.close(); res('allowed (open)'); };
  ws.onerror = () => { clearTimeout(t); res('blocked (error event)'); };
});
self.onmessage = async (e) => {
  const q = e.data || {};
  const out = { origin: String(self.origin), scheme: String(self.location.protocol) };
  for (const [k, u] of Object.entries(q.fetch || {})) out[k] = await tryFetch(u);
  for (const [k, u] of Object.entries(q.ws || {})) out['ws ' + k] = await tryWs(u);
  if (q.fn) out.fn = tryFn();
  self.postMessage(out);
};
