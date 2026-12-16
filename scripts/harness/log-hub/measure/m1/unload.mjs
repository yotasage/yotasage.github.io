// M6 in Firefox: a hidden hub tab that holds its lock is unloaded, a second page waits for the lock; then the tab is shown again.
//   node unload.mjs [button|discard|force] [nolock] [wait10]
// lru: TabUnloader.unloadLeastRecentlyUsedTab(null) called directly in about:unloads (what the button and Firefox's low-memory path call).
// button: the button of about:unloads (the browser's own tab unloading, TabUnloader.unloadLeastRecentlyUsedTab), driven over WebDriver BiDi.
// discard / force: gBrowser.discardBrowser(tab[, true]) run in the browser window's own (chrome) scope over BiDi: a privileged call the
// browser's tab unloader itself makes; 'discard' lets the browser refuse a tab it thinks unsafe to discard, 'force' does not.
// Before and after, TabUnloader's own list of tabs with their weights is printed (the reasons it keeps a tab).
// nolock: the hub holds no lock (to see whether the lock is what keeps it); notif: the profile grants every site the notification permission.
import { launch, sleep } from './browsers.mjs';
import { startServer } from './server.mjs';

const ORIGIN = 'http://127.0.0.1:8800';
const server = await startServer(8800);
// about:unloads is the window Firefox starts with: WebDriver BiDi refuses to navigate to it ("not allowed in this context").
// Scripts in that page need the system access Firefox gives a remote client only with MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 (this process only).
const br = await launch('firefox', { port: 8802, notif: process.argv.includes('notif'), startUrl: 'about:unloads', env: { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  // Without this preference the button leaves a tab alone that was used in the last 10 minutes (first try: nothing was unloaded).
  ffPrefs: process.argv.includes('wait10') ? null : { 'browser.tabs.min_inactive_duration_before_unload': 0 } });
const how = ['button', 'lru', 'discard', 'force'].find((x) => process.argv.includes(x)) ?? 'button', lock = process.argv.includes('nolock') ? 0 : 1;
// TabUnloader's view, read in about:unloads (a privileged page): every tab with its weight (higher: kept longer; NEVER_DISCARD marks a tab it skips).
const weights = `(async () => { let TabUnloader = null, tried = [];
  for (const u of ['moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs', 'resource:///modules/TabUnloader.sys.mjs']) { try { ({ TabUnloader } = ChromeUtils.importESModule(u)); break; } catch (e) { tried.push(u + ': ' + e.message); } }
  if (!TabUnloader) return { tried, scripts: [...document.scripts].map((x) => x.src) };
  try { const r = await TabUnloader.getSortedTabs(null); return r.map((t) => ({ url: t.tab?.linkedBrowser?.currentURI?.spec?.slice(0, 60), weight: t.weight, sortWeight: t.sortWeight, loaded: !!t.tab?.linkedPanel })); }
  catch (e) { return 'getSortedTabs: ' + e.message + '; TabUnloader has ' + Object.keys(TabUnloader).join(','); } })()`;
// Runs code in the browser windows' own (chrome) scope until one returns something other than 'no hub tab' (needs MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1).
const inChrome = async (body) => { const ctxs = (await br.send('browsingContext.getTree', { 'moz:scope': 'chrome' })).contexts.map((c) => c.context); let r = null;
  for (const c of ctxs) { r = await br.ev(c, `(() => { for (const w of Services.wm.getEnumerator('navigator:browser')) for (const tab of w.gBrowser.tabs) if (/id=hub-d/.test(tab.linkedBrowser.currentURI.spec)) { ${body} } return 'no hub tab'; })()`).catch((e) => 'error: ' + e.message); if (r && r !== 'no hub tab') break; } return r; };
const tree = async () => (await br.send('browsingContext.getTree', {})).contexts.map((c) => ({ context: c.context, url: c.url }));
try {
  const front = await br.open(`${ORIGIN}/blank.html`, { bounds: { x: 20, y: 20, w: 520, h: 340 } });
  const u = br.startup[0];
  const hub = await br.openTab(front, `${ORIGIN}/hub.html?id=hub-d&lock=${lock}&recv=both&lockName=loghub-alive-d`);
  for (let i = 0; i < 40 && !(await br.ev(hub, 'window.__hub && __hub.ready && (!' + lock + ' || __hub.snap().lock.grantedAt)').catch(() => null)); i++) await sleep(250);
  await br.activate(front);
  const keep = await br.open(`${ORIGIN}/waiter.html?id=waiter-d&lockName=loghub-alive-d`, { bounds: { x: 20, y: 380, w: 520, h: 300 } });
  await sleep(1500);
  console.log(br.version, 'before:', JSON.stringify(await br.ev(hub, '({ vis: document.visibilityState, lock: !!__hub.snap().lock.grantedAt, notif: Notification.permission })')), 'waiter:', JSON.stringify(await br.ev(keep, '__w.state()')));
  const look = `({ rows: [...document.querySelectorAll('tr')].map((r) => r.textContent.replace(/\\s+/g, ' ').trim().slice(0, 160)).slice(0, 8), button: !!document.getElementById('button-unload') })`;
  console.log('about:unloads:', JSON.stringify(await br.ev(u, look).catch((e) => e.message)));
  console.log('TabUnloader before:', JSON.stringify(await br.ev(u, weights).catch((e) => e.message)));
  const t0 = Date.now();
  if (how === 'lru') console.log('TabUnloader.unloadLeastRecentlyUsedTab(null):', JSON.stringify(await br.ev(u, weights.replace('return r.map(', 'const done = await TabUnloader.unloadLeastRecentlyUsedTab(null); return { done: done ?? null, tabs: r.map(').replace('loaded: !!t.tab?.linkedPanel }));', 'loaded: !!t.tab?.linkedPanel })) };')).catch((e) => e.message)));
  else if (how === 'button') console.log('button:', JSON.stringify(await br.ev(u, `(document.getElementById('button-unload').click(), 'clicked')`, true).catch((e) => e.message)));
  else {
    const r = await inChrome(`const before = !!tab.linkedPanel; const r = w.gBrowser.discardBrowser(tab, ${how === 'force'}); return { before, returned: r ?? null, loadedAfter: !!tab.linkedPanel, selected: tab.selected };`);
    console.log(`gBrowser.discardBrowser(tab, ${how === 'force'}):`, JSON.stringify(r));
  }
  await sleep(3000);
  const w = await br.ev(keep, '__w.state()');
  console.log('waiter after the unload:', w.grantedAt ? `granted after ${w.grantedAt - t0} ms` : `still waiting (held ${w.q.held}, pending ${w.q.pending})`);
  console.log('TabUnloader after:', JSON.stringify(await br.ev(u, weights).catch((e) => e.message)));
  console.log('about:unloads after:', JSON.stringify(await br.ev(u, look).catch((e) => e.message)));
  console.log('contexts now:', JSON.stringify((await tree()).map((c) => `${c.context === hub ? 'HUB ' : ''}${c.url.slice(0, 60)}`)));
  // Shown again: the old context if it is still listed, else whichever context has the hub's URL afterwards.
  await br.activate(hub).catch(async (e) => console.log('activate the old context:', e.message, '; selected in the chrome scope instead:', JSON.stringify(await inChrome(`w.focus(); w.gBrowser.selectedTab = tab; return { loaded: !!tab.linkedPanel, url: tab.linkedBrowser.currentURI.spec.slice(0, 60) };`))));
  await sleep(4000);
  const now = (await tree()).find((c) => /id=hub-d/.test(c.url));
  console.log('hub context after showing:', now ? (now.context === hub ? 'the same context' : 'a new context') : 'none');
  if (now) console.log('shown again:', JSON.stringify(await br.ev(now.context, '({ wasDiscarded: document.wasDiscarded, vis: document.visibilityState, first: __hub.snap().events[0], lock: __hub.snap().lock })').catch((e) => e.message)));
  console.log('page loads that POSTed:', [...server.reports.values()].filter((r) => r.id === 'hub-d' && r.from === 'page').map((r) => `${r.gen} x${r.count} wasDiscarded ${r.body?.wasDiscarded}`).join(', '));
} catch (e) { console.log('FAILED', e.message); }
console.log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
await server.close();
process.exit(0);
