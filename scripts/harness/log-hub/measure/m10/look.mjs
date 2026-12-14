// M10, a closer look: what the browser's window names after a request in a trusted click, with the window left where it is
// and then brought to the front.   node look.mjs --browser edge|chrome [--quiet off]
import { launch, sleep, startServer, uia, trace, click, page, pidsOf, guard, arg, CDP, ORIGIN } from './lib.mjs';

const key = arg('browser', 'edge');
const rec = (label, v) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const srv = await startServer();
let br = null;
try {
  br = await launch(key, { port: CDP[key], size: [720, 500], pos: [40, 40], flags: ['--lang=en-US', ...guard(key)], prefs: arg('quiet') === 'off' ? { profile: { content_settings: { enable_quiet_permission_ui: { notifications: false } } } } : null });
  const t = await page(br, `${ORIGIN}/m10.html`), pids = pidsOf(br);
  const base = new Set((await uia(pids)).map((e) => e.rid));
  const names = async () => [...new Set((await uia(pids)).filter((e) => /notif|permission|bell|quiet|block|allow|site info|view site/i.test(e.name)).map((e) => `${e.type}:${e.name}`))];
  const once = async (label) => {
    const tr = trace(pids, 4000, base);
    await tr.ready;
    const at = Date.now();
    await click(br, t, 60, 60);
    const seen = (await tr.done).filter((e) => !/^ask \(measurement|^Home$|^m10 idle$/.test(e.name));
    rec(label, { state: await br.ev(t, '__m.state()'), focus: await br.ev(t, 'document.hasFocus()'), newInWindow: seen.map((e) => `${e.type}:${e.name} [${e.first - at}..${e.last - at} ms]`), named: await names() });
  };
  await once('window as started');
  rec('brought to the front', (await br.front(t)).join('; ') || 'ok');
  await sleep(500);
  await br.navigate(t, `${ORIGIN}/m10.html`);
  await sleep(1500);
  await once('window in front');
} catch (e) { rec('FAILED', e.stack ?? String(e)); } finally { const gone = br ? await br.quit() : true; await srv.close(); rec('cleanup', `browser closed, profile removed: ${gone}`); }
