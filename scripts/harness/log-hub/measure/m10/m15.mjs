// M15: persist(), persisted(), estimate() and a 50 MB file in the origin private file system, in a fresh profile, with the
// notification permission granted, in a guest window and in a private window; is the file there after the browser closed?
//   node m15.mjs --browser edge|chrome|firefox [--mode normal,notif,guest,private] [--mb 50]
import { launch, sleep, startServer, uia, trace, click, page, pidsOf, closeOnly, reopen, guard, account, arg, CDP, ORIGIN } from './lib.mjs';

const key = arg('browser', 'edge'), ff = key === 'firefox', mb = Number(arg('mb', 50));
const modes = arg('mode', ff ? 'normal,notif,private' : 'normal,notif,guest,private').split(',');
const rec = (label, v) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const srv = await startServer();
const open = [];
process.on('SIGINT', async () => { for (const b of open) await b.quit(); process.exit(1); });

async function run(mode) {
  const flags = ['--lang=en-US', ...guard(key), ...(mode === 'guest' ? ['--guest'] : mode === 'private' ? [key === 'edge' ? '--inprivate' : '--incognito'] : [])];
  // notif: the permission is in the profile before the first start (Chromium: a content setting in Preferences; Firefox: the default for every site)
  const prefs = mode === 'notif' ? { profile: { content_settings: { exceptions: { notifications: { [`${ORIGIN},*`]: { setting: 1 } } } } } } : null;
  const opts = { port: CDP[key], size: [720, 500], pos: [40, 40], notif: mode === 'notif', ffPrefs: { 'intl.locale.requested': 'en-US', ...(mode === 'private' ? { 'browser.privatebrowsing.autostart': true } : {}) } };
  let br = null;
  try {
    br = await launch(key, { ...opts, flags, prefs });
    open.push(br);
    const t = await page(br, `${ORIGIN}/m15.html`), pids = pidsOf(br), info = (b, c) => b.ev(c, '__m.info()');
    const els = await uia(pids), base = new Set(els.map((e) => e.rid));
    rec(`${mode}: ${br.version}, window`, { titles: els.windows.map((w) => w.name), marks: [...new Set(els.filter((e) => /guest|inprivate|incognito|private/i.test(e.name)).map((e) => `${e.type}:${e.name}`))].slice(0, 4) });
    rec(`${mode}: start`, await info(br, t));
    const persist = async (label, gesture) => {
      const tr = trace(pids, 4000, base);
      await tr.ready;
      const at = Date.now();
      if (gesture) await click(br, t, 60, 60); else await br.ev(t, '(__m.persist(), 1)');
      const seen = (await tr.done).filter((e) => !/^persist \(measurement|^Home$|^m15$|^Reload$/.test(e.name));
      let s = await br.ev(t, '__m.state()');
      rec(label, { state: s, newInWindow: seen.map((e) => `${e.type}:${e.name} [${e.first - at}..${e.last - at} ms]`) });
      if (s.st === 'pending') {
        const l = await uia(pids, { invoke: arg('allow', '^allow'), skip: base });
        await sleep(1500);
        s = await br.ev(t, '__m.state()');
        rec(`${label}, answered`, { how: l.invoked[0] ? `UI Automation pressed "${l.invoked[0]}"` : 'no button matched', state: s });
      }
      return s;
    };
    let s = await persist(`${mode}: persist() without a gesture`, false);
    if (s.res !== true) s = await persist(`${mode}: persist() in a trusted click`, true);
    rec(`${mode}: after persist()`, await info(br, t));
    if (mode === 'notif') return;
    rec(`${mode}: OPFS write ${mb} MB`, await br.ev(t, `__m.write(${mb})`, false, 240000));
    rec(`${mode}: OPFS read back`, await br.ev(t, '__m.read()', false, 240000));
    rec(`${mode}: with the file`, await info(br, t));
    if (ff) return; // not started again: reopen() is for Edge and Chrome
    rec(`${mode}: browser closed`, await closeOnly(br));
    await sleep(1500);
    if (key === 'edge') rec(`${mode}: account of the profile`, account(br.profile));
    rec(`${mode}: started again on the same profile folder`, await reopen(key, br.profile, flags, CDP[key], `${ORIGIN}/m15.html`, '(async () => ({ file: await __m.read(), ...(await __m.info()) }))()'));
  } catch (e) { rec(`${mode}: FAILED`, e.stack ?? String(e)); } finally {
    rec(`${mode}: cleanup`, `browser closed, profile removed: ${br ? await br.quit() : true}`);
  }
}
for (const mode of modes) await run(mode);
await srv.close();
