// M6 in Firefox: a hidden hub tab that holds its lock is unloaded with the button of about:unloads (the browser's own
// tab unloading, driven over WebDriver BiDi), a second page waits for the lock; then the tab is shown again.
//   node unload.mjs
import { launch, sleep } from './browsers.mjs';
import { startServer } from './server.mjs';

const ORIGIN = 'http://127.0.0.1:8800';
const server = await startServer(8800);
// about:unloads is the window Firefox starts with: WebDriver BiDi refuses to navigate to it ("not allowed in this context").
// Scripts in that page need the system access Firefox gives a remote client only with MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 (this process only).
const br = await launch('firefox', { port: 8802, startUrl: 'about:unloads', env: { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  // Without this preference the button leaves a tab alone that was used in the last 10 minutes (first try: nothing was unloaded).
  ffPrefs: process.argv.includes('wait10') ? null : { 'browser.tabs.min_inactive_duration_before_unload': 0 } });
const tree = async () => (await br.send('browsingContext.getTree', {})).contexts.map((c) => ({ context: c.context, url: c.url }));
try {
  const front = await br.open(`${ORIGIN}/blank.html`, { bounds: { x: 20, y: 20, w: 520, h: 340 } });
  const u = br.startup[0];
  const hub = await br.openTab(front, `${ORIGIN}/hub.html?id=hub-d&lock=1&recv=both&lockName=loghub-alive-d`);
  for (let i = 0; i < 40 && !(await br.ev(hub, 'window.__hub && __hub.snap().lock.grantedAt').catch(() => null)); i++) await sleep(250);
  await br.activate(front);
  const keep = await br.open(`${ORIGIN}/waiter.html?id=waiter-d&lockName=loghub-alive-d`, { bounds: { x: 20, y: 380, w: 520, h: 300 } });
  await sleep(1500);
  console.log(br.version, 'before:', JSON.stringify(await br.ev(hub, '({ vis: document.visibilityState, lock: !!__hub.snap().lock.grantedAt })')), 'waiter:', JSON.stringify(await br.ev(keep, '__w.state()')));
  const look = `({ rows: [...document.querySelectorAll('tr')].map((r) => r.textContent.replace(/\\s+/g, ' ').trim().slice(0, 160)).slice(0, 8), button: !!document.getElementById('button-unload') })`;
  console.log('about:unloads:', JSON.stringify(await br.ev(u, look).catch((e) => e.message)));
  const t0 = Date.now();
  console.log('button:', JSON.stringify(await br.ev(u, `(document.getElementById('button-unload').click(), 'clicked')`, true).catch((e) => e.message)));
  await sleep(3000);
  const w = await br.ev(keep, '__w.state()');
  console.log('waiter after the unload:', w.grantedAt ? `granted after ${w.grantedAt - t0} ms` : `still waiting (held ${w.q.held}, pending ${w.q.pending})`);
  console.log('about:unloads after:', JSON.stringify(await br.ev(u, look).catch((e) => e.message)));
  console.log('contexts now:', JSON.stringify((await tree()).map((c) => `${c.context === hub ? 'HUB ' : ''}${c.url.slice(0, 60)}`)));
  // Shown again: the old context if it is still listed, else whichever context has the hub's URL afterwards.
  await br.activate(hub).catch((e) => console.log('activate the old context:', e.message));
  await sleep(4000);
  const now = (await tree()).find((c) => /id=hub-d/.test(c.url));
  console.log('hub context after showing:', now ? (now.context === hub ? 'the same context' : 'a new context') : 'none');
  if (now) console.log('shown again:', JSON.stringify(await br.ev(now.context, '({ wasDiscarded: document.wasDiscarded, vis: document.visibilityState, first: __hub.snap().events[0], lock: __hub.snap().lock })').catch((e) => e.message)));
  console.log('page loads that POSTed:', [...server.reports.values()].filter((r) => r.id === 'hub-d' && r.from === 'page').map((r) => `${r.gen} x${r.count} wasDiscarded ${r.body?.wasDiscarded}`).join(', '));
} catch (e) { console.log('FAILED', e.message); }
console.log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
await server.close();
process.exit(0);
