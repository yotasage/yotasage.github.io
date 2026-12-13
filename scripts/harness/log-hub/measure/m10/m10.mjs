// M10: the notification prompt, title and icon changes of a hidden page, one notification from a hidden tab.
//   node m10.mjs --browser edge|chrome|firefox [--steps perm,allow,title,notify] [--quiet off] [--grant pref] [--dismiss re --block re --allow re] [--lang en-US]
// A real window with a throwaway profile appears; it is closed and the profile removed when the run ends.
import { launch, sleep, startServer, uia, trace, watch, toast, dnd, click, titlePoll, page, winz, pidsOf, stat, guard, arg, CDP, ORIGIN, PORT, NOTE_TITLE } from './lib.mjs';

const key = arg('browser', 'edge'), ff = key === 'firefox';
const steps = arg('steps', 'perm,title,notify').split(',');
const RE = { dismiss: arg('dismiss', '^(close|dismiss|not now)$'), block: arg('block', "^(block|never allow|don.t allow|never)"), allow: arg('allow', '^allow') };
const lang = arg('lang', 'en-US');
const rec = (label, v) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

const srv = await startServer();
let br = null;
const end = async () => { const gone = br ? await br.quit() : true; await srv.close(); rec('cleanup', `browser closed, profile removed: ${gone}`); };
process.on('SIGINT', () => end().then(() => process.exit(1)));
try {
  rec('do not disturb', await dnd());
  br = await launch(key, { port: CDP[key], size: [720, 500], pos: [40, 40], notif: arg('grant') === 'pref', prefs: arg('quiet') === 'off' ? { profile: { content_settings: { enable_quiet_permission_ui: { notifications: false } } } } : null, flags: [...(lang ? [`--lang=${lang}`] : []), ...guard(key)], ffPrefs: lang ? { 'intl.locale.requested': lang } : null });
  rec('version', br.version);
  const t = await page(br, `${ORIGIN}/m10.html`), pids = pidsOf(br);
  const state = () => br.ev(t, '__m.state()');
  const base = new Set((await uia(pids)).map((e) => e.rid));
  const look = async (invoke = null) => {
    const els = await uia(pids, { invoke, skip: base });
    return { fresh: els.filter((e) => !base.has(e.rid)).map((e) => `${e.type}:${e.name}`), windows: els.windows.map((w) => w.name), invoked: els.invoked, failed: els.failed };
  };
  const ask = async (label, gesture) => {
    const tr = trace(pids, 5000, base);
    await tr.ready;
    const at = Date.now();
    if (gesture) await click(br, t, 60, 60); else await br.ev(t, '(__m.ask(), 1)');
    const seen = (await tr.done).filter((e) => !/^ask \(measurement|^Home$/.test(e.name)), s = await state();
    rec(label, { state: s, newInWindow: seen.map((e) => `${e.type}:${e.name} [${e.first - at}..${e.last - at} ms]`) });
    return s;
  };
  const answer = async (label, kind) => {
    const l = await look(RE[kind]);
    let how = l.invoked.length ? `UI Automation pressed "${l.invoked[0]}"` : l.failed.length ? `UI Automation failed: ${l.failed[0]}` : null;
    if (!l.invoked.length && kind === 'dismiss') { await click(br, t, 420, 260); how = `${how ?? 'no button matched'}; a click on the page beside the button`; }
    await sleep(1500);
    const s = await state();
    rec(label, { how, state: s, stillNew: (await look()).fresh });
    return s;
  };
  const reload = async () => { await br.navigate(t, `${ORIGIN}/m10.html`); for (let i = 0; i < 50; i++) { if (await br.ev(t, 'typeof window.__m').catch(() => null) === 'object') return; await sleep(200); } };
  let granted = (await state()).perm === 'granted' ? 'by the profile preference' : null;

  if (steps.includes('perm')) {
    rec('start', await state());
    let s = await ask('A no gesture', false);
    if (s.st === 'pending') { s = await answer('A dismissed', 'dismiss'); if (s.st === 'pending') await reload(); }
    s = await ask('B trusted click', true);
    if (s.st === 'pending') { s = await answer('B dismissed', 'dismiss'); if (s.st === 'pending') await reload(); }
    s = await ask('C trusted click again', true);
    if (s.st === 'pending') s = await answer('C blocked', 'block');
    if (s.perm !== 'denied') {
      if (ff) rec('C set', await br.send('permissions.setPermission', { descriptor: { name: 'notifications' }, state: 'denied', origin: ORIGIN }).then(() => 'denied by BiDi permissions.setPermission', (e) => `BiDi failed: ${e.message}`));
      else rec('C set', await br.send('Browser.setPermission', { permission: { name: 'notifications' }, setting: 'denied', origin: ORIGIN }).then(() => 'denied by CDP Browser.setPermission', (e) => `CDP failed: ${e.message}`));
      await reload();
    }
    s = await ask('D trusted click after the denial', true);
    if (s.st === 'pending') await reload();
    // back to "ask", then allowed through the prompt
    if (ff) rec('E reset', await br.send('permissions.setPermission', { descriptor: { name: 'notifications' }, state: 'prompt', origin: ORIGIN }).then(() => 'BiDi permissions.setPermission prompt', (e) => `BiDi failed: ${e.message}`));
    else rec('E reset', await br.send('Browser.resetPermissions').then(() => 'CDP Browser.resetPermissions', (e) => `CDP failed: ${e.message}`));
    await reload();
    s = await ask('E trusted click after the reset', true);
    if (s.st === 'pending') s = await answer('E allowed', 'allow');
    if (s.perm === 'granted') granted = 'through the prompt';
  }
  if (steps.includes('allow')) {
    let s = await ask('F trusted click', true);
    if (s.st === 'pending') s = await answer('F allowed', 'allow');
    if (s.perm === 'granted') granted = 'through the prompt';
  }
  if (!granted && (steps.includes('notify'))) {
    const how = ff ? await br.send('permissions.setPermission', { descriptor: { name: 'notifications' }, state: 'granted', origin: ORIGIN }).then(() => 'by BiDi permissions.setPermission', (e) => `BiDi failed: ${e.message}`)
      : await br.grantNotifications(ORIGIN).then(() => 'by CDP Browser.grantPermissions', (e) => `CDP failed: ${e.message}`);
    await reload();
    if ((await state()).perm === 'granted') granted = how; else rec('grant', how);
  }
  rec('permission for the notification', granted ?? 'NOT granted');

  const titleCase = async (label) => {
    const vis = await br.ev(t, 'document.visibilityState'), w = watch(pids, 60000);
    const ready = await w.ready, i0 = srv.icons.length, ev = ff ? null : titlePoll(br, t);
    const runs = [await br.ev(t, `__m.run('timer', 1000, 5)`, false, 30000)];
    await sleep(600);
    runs.push(await br.ev(t, `__m.run('worker', 1000, 5)`, false, 30000));
    await sleep(400);
    w.stop();
    await ev?.stop();
    const lines = await w.done, icons = srv.icons.slice(i0), evs = ev ? ev.seen : [];
    for (const r of runs) {
      const d = (obs) => r.sets.map((s) => { const o = obs.filter((x) => x.s === s).map((x) => x.at); return o.length ? Math.min(...o) - s : null; }).filter((x) => x !== null);
      const stamp = (x) => Number(/\d{13}/.exec(x)?.[0] ?? 0);
      const gaps = r.sets.slice(1).map((s, i) => s - r.sets[i]);
      rec(`${label} ${r.mode}`, { visibility: `${vis} -> ${r.vis}`, changes: r.sets.length, gapsMs: gaps,
        tabStrip: stat(d(lines.filter((x) => x.kind === 'T').map((x) => ({ s: stamp(x.text), at: x.at })))),
        windowTitle: stat(d(lines.filter((x) => x.kind === 'W').map((x) => ({ s: stamp(x.text), at: x.at })))),
        cdpTargetTitle: ev ? stat(d(evs.map((x) => ({ s: stamp(x.title), at: x.at })))) : 'no CDP',
        iconFetched: stat(d(icons.map((x) => ({ s: x.t, at: x.at })))) });
    }
    const last = { title: await br.ev(t, 'document.title'), icon: await br.ev(t, `document.getElementById('ico').href`) };
    if (!ff) {
      let j = null, waited = 0;
      for (const t0 = Date.now(); ; await sleep(100)) { j = (await (await fetch(`http://127.0.0.1:${CDP[key]}/json/list`)).json()).find((x) => x.id === t); waited = Date.now() - t0; if (j?.faviconUrl === last.icon || waited > 6000) break; }
      rec(`${label} browser's view at the end`, { titleMatches: j?.title === last.title, iconMatches: j?.faviconUrl === last.icon, afterMs: waited });
    }
    rec(`${label} watcher`, `${ready}; sample: ${JSON.stringify(lines.filter((x) => x.kind === 'W').at(-1) ?? null)} ${JSON.stringify(lines.filter((x) => x.kind === 'T').at(-1) ?? null)}`);
  };

  if (steps.includes('title') || steps.includes('notify')) {
    const tab2 = await br.openTab(t, 'about:blank');
    if (await br.ev(t, 'document.visibilityState') !== 'hidden') await br.activate(tab2);
    await sleep(800);
    if (steps.includes('title')) await titleCase('background tab');
    if (steps.includes('notify') && granted) {
      const seen = toast(NOTE_TITLE, 7000);
      await seen.ready;
      const n = await br.ev(t, `__m.notify(${JSON.stringify(NOTE_TITLE)})`, false, 40000);
      rec('notification from the background tab', { page: n, newWindowsOnTheDesktop: await seen.done });
    }
    await br.close(tab2);
    await sleep(600);
    if (steps.includes('title')) {
      rec('visible again', await br.ev(t, 'document.visibilityState'));
      await br.ev(t, `(document.title = 'm10 min', 1)`);
      for (let i = 0; i < 3 && !/^minimized/.test(await br.winInfo(t).catch(() => '')); i++) { await br.winState(t, 'minimized').catch(() => {}); await sleep(700); }
      if (!/^minimized/.test(await br.winInfo(t).catch(() => ''))) { await sleep(300); rec('minimised by Win32', winz(pids, [['min', 'm10 min']]).ops.join('; ')); await sleep(800); }
      rec('window', await br.winInfo(t));
      await titleCase('minimised window');
      await br.winState(t, 'normal').catch(() => {});
    }
  }
} catch (e) { rec('FAILED', e.stack ?? String(e)); } finally { await end(); }
