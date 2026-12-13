// A recipe for M6 (part B): discard a hidden hub tab that holds its lock through the browser's own discards page,
// driven over CDP, then show the tab again and read document.wasDiscarded.
//   node discard.mjs edge|chrome [urgent|proactive]
// Chrome shows "Internal debugging pages are currently disabled" in a new profile: the throwaway profile gets
// internal_only_uis_enabled in its Local State before the first start. A discarded tab loses its CDP target; the
// reloaded page is a new target, found by its URL.
import { launch, sleep } from './browsers.mjs';
import { startServer } from './server.mjs';

const key = process.argv[2] || 'edge', kind = process.argv[3] || 'urgent', ORIGIN = 'http://127.0.0.1:8800';
const server = await startServer(8800);
const br = await launch(key, { port: 8802, localState: { internal_only_uis_enabled: true } });
try {
  const front = await br.open(`${ORIGIN}/blank.html`, { bounds: { x: 20, y: 20, w: 520, h: 340 } });
  await br.closeStartup();
  const hub = await br.openTab(front, `${ORIGIN}/hub.html?id=hub-d&lock=1&recv=both&lockName=loghub-alive-d`);
  for (let i = 0; i < 40 && !(await br.ev(hub, 'window.__hub && __hub.snap().lock.grantedAt').catch(() => null)); i++) await sleep(250);
  await br.activate(front);
  const keep = await br.open(`${ORIGIN}/waiter.html?id=waiter-d&lockName=loghub-alive-d`, { bounds: { x: 20, y: 380, w: 520, h: 300 } });
  await sleep(1500);
  console.log('before:', JSON.stringify(await br.ev(hub, '({ vis: document.visibilityState, lock: !!__hub.snap().lock.grantedAt })')), 'waiter:', JSON.stringify(await br.ev(keep, '__w.state()')));
  await br.detach(hub);
  const d = await br.open(`${key === 'edge' ? 'edge' : 'chrome'}://discards`, { bounds: { x: 560, y: 20, w: 700, h: 400 } });
  await sleep(3000);
  // The row of the hub (its title) on the Discards tab, and in it the link "[Urgent Discard]" or "[Proactive Discard]"; all inside shadow roots.
  const click = `(() => { let n = 0; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot);
    if (el.tagName === 'TR' && /hub-d/.test(el.textContent)) for (const x of el.querySelectorAll('*')) if (x.children.length === 0 && /^\\[?${kind} discard\\]?$/i.test(x.textContent.trim())) { x.click(); n++; } } };
    walk(document); return { title: document.title, clicked: n }; })()`;
  const t0 = Date.now();
  console.log('discards page:', JSON.stringify(await br.ev(d, click)));
  await sleep(3000);
  const w = await br.ev(keep, '__w.state()');
  console.log('waiter after the discard:', w.grantedAt ? `granted after ${w.grantedAt - t0} ms` : 'still waiting');
  await br.close(d);
  const find = async () => (await br.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page' && /id=hub-d/.test(t.url));
  let targets = await find();
  console.log('hub targets now:', targets.length, targets.some((t) => t.targetId === hub) ? '(the same target)' : '(not the old target)');
  // Edge lists no target for a discarded tab: closing the tab in front of it makes it the active tab, which loads it again.
  if (!targets.length) { await br.close(front); await sleep(3000); targets = await find(); console.log('after closing the front tab:', targets.length); }
  if (targets[0]) {
    await br.activate(targets[0].targetId);
    await sleep(4000);
    console.log('shown again:', JSON.stringify(await br.ev(targets[0].targetId, '({ wasDiscarded: document.wasDiscarded, vis: document.visibilityState, first: __hub.snap().events[0], lock: __hub.snap().lock })').catch((e) => e.message)));
  }
  console.log('page loads that POSTed:', [...server.reports.values()].filter((r) => r.id === 'hub-d' && r.from === 'page').map((r) => `${r.gen} x${r.count}`).join(', '));
} catch (e) { console.log('FAILED', e.message); }
console.log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
await server.close();
process.exit(0);
