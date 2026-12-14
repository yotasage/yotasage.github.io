// A recipe for M6 (part B): discard a hidden hub tab that holds its lock through the browser's own discards page,
// driven over CDP, then show the tab again and read document.wasDiscarded.
//   node discard.mjs edge|chrome [urgent|proactive] [notif] [nolock]     (notif: the notification permission granted first; nolock: the hub holds no lock)
// Chrome shows "Internal debugging pages are currently disabled" in a new profile: the throwaway profile gets
// internal_only_uis_enabled in its Local State before the first start. A discarded tab loses its CDP target; the
// reloaded page is a new target, found by its URL.
import { launch, sleep } from './browsers.mjs';
import { startServer } from './server.mjs';

const key = process.argv[2] || 'edge', kind = process.argv[3] || 'urgent', notif = process.argv.includes('notif'), lock = process.argv.includes('nolock') ? 0 : 1, ORIGIN = 'http://127.0.0.1:8800';
const server = await startServer(8800);
const br = await launch(key, { port: 8802, localState: { internal_only_uis_enabled: true } });
try {
  if (notif) await br.grantNotifications(ORIGIN);
  const front = await br.open(`${ORIGIN}/blank.html`, { bounds: { x: 20, y: 20, w: 520, h: 340 } });
  await br.closeStartup();
  const hub = await br.openTab(front, `${ORIGIN}/hub.html?id=hub-d&lock=${lock}&recv=both&lockName=loghub-alive-d`);
  for (let i = 0; i < 40 && !(await br.ev(hub, `window.__hub && __hub.ready && (!${lock} || __hub.snap().lock.grantedAt)`).catch(() => null)); i++) await sleep(250);
  await br.activate(front);
  const keep = await br.open(`${ORIGIN}/waiter.html?id=waiter-d&lockName=loghub-alive-d`, { bounds: { x: 20, y: 380, w: 520, h: 300 } });
  await sleep(1500);
  console.log(br.version, kind, 'before:', JSON.stringify(await br.ev(hub, '({ vis: document.visibilityState, lock: !!__hub.snap().lock.grantedAt, notif: __hub.snap().notif })')), 'waiter:', JSON.stringify(await br.ev(keep, '__w.state()')));
  await br.detach(hub);
  const d = await br.open(`${key === 'edge' ? 'edge' : 'chrome'}://discards`, { bounds: { x: 560, y: 20, w: 700, h: 400 } });
  await sleep(3000);
  // The row of the hub (its title) on the Discards tab, and in it the link "[Urgent Discard]" or "[Proactive Discard]"; all inside shadow roots.
  const click = `(() => { let n = 0; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot);
    if (el.tagName === 'TR' && /hub-d/.test(el.textContent)) for (const x of el.querySelectorAll('*')) if (x.children.length === 0 && /^\\[?${kind} discard\\]?$/i.test(x.textContent.trim())) { x.click(); n++; } } };
    walk(document); return { title: document.title, clicked: n }; })()`;
  // The hub's row as the page shows it (its state, and why it may not be discarded), before and after the click.
  const row = `(() => { let t = null; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot); if (el.tagName === 'TR' && /hub-d/.test(el.textContent) && /Discard\\]/.test(el.textContent)) t = el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 500); } }; walk(document); return t; })()`;
  console.log('row before:', await br.ev(d, row).catch((e) => e.message));
  const t0 = Date.now();
  console.log('discards page:', JSON.stringify(await br.ev(d, click)));
  let w = null;
  for (let i = 0; i < 15 && !w?.grantedAt; i++) { await sleep(1000); w = await br.ev(keep, '__w.state()'); }
  console.log('waiter after the discard:', w.grantedAt ? `granted after ${w.grantedAt - t0} ms` : 'still waiting after 15 s');
  console.log('row after:', await br.ev(d, row).catch((e) => e.message));
  await br.close(d);
  const find = async () => (await br.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page' && /id=hub-d/.test(t.url));
  let targets = await find();
  console.log('hub targets now:', targets.length, targets.some((t) => t.targetId === hub) ? '(the same target)' : '(not the old target)');
  // Edge lists no page target with the hub's URL for a discarded tab: every target is printed, the old target is activated (which loads the tab
  // again where the browser still knows it), and as the last way the tab in front of it is closed, which makes the hub's tab the active one.
  if (!targets.length) {
    console.log('all targets:', JSON.stringify((await br.send('Target.getTargets', { filter: [{}] }).catch(() => br.send('Target.getTargets'))).targetInfos.filter((t) => /page|tab|other/.test(t.type) && !/^devtools|^chrome-extension|^edge:\/\/|^chrome:\/\//.test(t.url)).map((t) => `${t.type} ${t.targetId === hub ? 'OLD-ID ' : ''}${t.title.slice(0, 20)} ${t.url.slice(0, 50)}`)));
    const how = [];
    await br.revive(`${ORIGIN}/hub.html?id=hub-d&lock=${lock}&recv=both&lockName=loghub-alive-d`, how);
    targets = await find(); console.log('the tab target:', how.join('; '), '; page targets:', targets.length);
  }
  if (!targets.length) { await br.close(front); await sleep(3000); targets = await find(); console.log('after closing the front tab:', targets.length); }
  if (targets[0]) {
    await br.activate(targets[0].targetId);
    await sleep(4000);
    console.log('shown again:', JSON.stringify(await br.ev(targets[0].targetId, '({ wasDiscarded: document.wasDiscarded, vis: document.visibilityState, first: __hub.snap().events[0], lock: __hub.snap().lock })').catch((e) => e.message)));
  }
  console.log('page loads that POSTed:', [...server.reports.values()].filter((r) => r.id === 'hub-d' && r.from === 'page').map((r) => `${r.gen} x${r.count} wasDiscarded ${r.body?.wasDiscarded}`).join(', '));
} catch (e) { console.log('FAILED', e.message); }
console.log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
await server.close();
process.exit(0);
