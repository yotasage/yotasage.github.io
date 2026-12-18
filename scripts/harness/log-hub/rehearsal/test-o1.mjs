// test.mjs (o): step O1's checks, before the lab run (docs/log-hub/notes-O1.md; decisions D94, D95, D98).
//   o1 the log as the point of commit: the receiver killed before and after each commit record's fsync (pending,
//      commit) and during a compaction (temporary file written; renamed), then a BYE stop's end record: no lost or
//      resurrected session, the commit made once, 0 lost/dup/corrupt.
//   o2 a newer commit of a kind B token ends the older session; killed after its record: the older stays ended.
//   o3 kind A spent at the commit (killed after it: COMMITTED again, no second commit; a new consent gets 4403) and a
//      revocation killed after its record (the token gets 4403, its session 4401).
//   o4 the state file held open by another program (no delete sharing, as P6): WELCOME and COMMITTED not held up.
//   o5 D95: route 0 black-holed under a busy link: PING closes it and the tab resumes on route 1 at once.
//   o6 D98: a receiver that answers the same DATA with 4400 every time: the tab stops after three, the receiver alerts.
// Ports 47870-47889 on 127.0.0.1 (never 8787).

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { routeProxy } from './route-proxy.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function testO1({ log, expect, rows, rxHandle, sender, finish, waitTx }) {
  const ws = (p) => `ws://127.0.0.1:${p}/link`;
  const http = (p) => `http://127.0.0.1:${p}/link`;
  const row = (test, binding, ok, extra = {}) => rows.push({ test, binding, ...extra, verdict: ok ? 'PASS' : 'FAIL' });
  const check = (id, ok, what) => {
    expect(ok, `${id}: ${what}`);
    log(`${id}: ${what}: ${ok ? 'yes' : 'NO'}`);
    return !!ok;
  };
  // Waits for the crash at the receiver's point, starts it again with the next flags.
  const cycle = async (rx, next, label) => {
    const crashed = await rx.waitExit(30000);
    const at = rx.events.filter((e) => e.ev === 'crash').pop();
    expect(crashed, `${label}: the receiver did not crash at its point`);
    log(`${label}: crashed at ${at ? at.point : '?'}`);
    await sleep(500);
    await rx.start(next);
  };
  // One try with a token or a session, the code it ends with.
  const probe = async (url, o) => {
    const t = sender({ url, binding: url.startsWith('ws') ? 'ws' : 'post', rate: 0, once: true, ...o });
    const e = await waitTx(t, (x) => x.ev === 'ended', 15000, 0);
    const d = t.events.find((x) => x.ev === 'drop');
    return { code: d ? d.code : null, reason: d ? d.reason : e && e.reason, welcome: t.events.some((x) => x.ev === 'welcome') };
  };
  const tokenText = (rx, i = 1) => fs.readFileSync(i === 1 ? rx.tokenFile : `${rx.tokenFile}.${i}.token`, 'utf8').trim();
  // Commits made: the receiver's commit lines, plus the kills right after a commit record (before its line).
  const commits = (rx) => rx.events.filter((e) => e.ev === 'commit' || (e.ev === 'crash' && e.point === 'commit')).length;

  // ---------------------------------------------------------------- o1
  {
    log('(o1) killed before and after each commit record, during compaction, after an end record');
    const rx = rxHandle('o1', 47870, ['--compact-bytes', '300', '--fsync-ms', '100']);
    await rx.start(['--crash-at', 'pending-before:1']);
    const tx = sender({ url: ws(47870), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await cycle(rx, ['--crash-at', 'welcome:1'], '(o1) pending, before its record');
    await cycle(rx, ['--crash-at', 'commit-before:1'], '(o1) pending, after its record');
    await cycle(rx, ['--crash-at', 'commit:1'], '(o1) commit, before its record');
    // the pending session survived the crash before the commit record: the tab resumes it with S (key type 2)
    const w2 = await waitTx(tx, (e) => e.ev === 'welcome' && e.t >= rx.listeningAt, 15000, 0);
    const pendOk = check('(o1)', !!w2 && w2.keyType === 2, `after the crash before the commit record the pending session resumes with S (key type ${w2 && w2.keyType})`);
    await cycle(rx, ['--crash-at', 'compact-tmp:6'], '(o1) commit, after its record');
    const c = await waitTx(tx, (e) => e.ev === 'committed' && e.t >= rx.listeningAt, 15000, 0);
    await cycle(rx, ['--crash-at', 'compact-renamed:6'], '(o1) compaction, temporary file written');
    await cycle(rx, [], '(o1) compaction, renamed');
    await sleep(3000);
    let s = await rx.summary();
    const rejected = tx.events.filter((e) => e.ev === 'drop' && e.rejected).length;
    const ok1 =
      pendOk &
      check('(o1)', rejected === 0, `no session lost: ${rejected} rejections at the tab`) &
      check('(o1)', !!c, 'COMMITTED arrived after the restart that followed the commit record') &
      check('(o1)', commits(rx) === 1, `the commit was made once in four lives (${commits(rx)} commit lines)`) &
      check('(o1)', s.sessions.length === 1 && s.sessions[0].committed, `one committed session, nothing else (${JSON.stringify(s.sessions)})`) &
      check('(o1)', (s.counts.compactions || 0) >= 1, `compactions go on after the crashes (${s.counts.compactions})`);
    const { row: r1 } = await finish('o1', 'ws commits', tx, rx);
    row('o1', 'ws commit points', ok1 && r1.verdict === 'PASS');
    // an end record: BYE stop, killed after the E record and before the close
    await rx.stop();
    await rx.start(['--crash-at', 'end:1']);
    const t2 = sender({ url: ws(47870), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await waitTx(t2, (e) => e.ev === 'committed', 10000, 0);
    const sec = t2.sessionSecret();
    const held = { id: sec.id.slice(), S: sec.S.slice() };
    await sleep(3000);
    const r2 = await t2.stop(20000);
    const crashed = await rx.waitExit(10000);
    await rx.start([]);
    s = await rx.summary();
    const p = await probe(ws(47870), { session: held });
    const ok2 =
      check('(o1)', crashed && r2.lost === 0, `killed after the end record, nothing lost at the tab (${r2.lost})`) &
      check('(o1)', s.sessions.length === 0, `the ended session stays ended after the restart (${s.sessions.length} sessions)`) &
      check('(o1)', p.code === 4401 && !p.welcome, `its S is refused with 4401 (${p.code})`);
    row('o1', 'ws end record', ok2);
    await rx.stop();
  }

  // ---------------------------------------------------------------- o2
  {
    log('(o2) kind B: a newer commit ends the older session; killed after its record');
    const rx = rxHandle('o2', 47872);
    await rx.start(['--crash-at', 'commit:2']);
    const a = sender({ url: ws(47872), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await waitTx(a, (e) => e.ev === 'committed', 10000, 0);
    const sa = a.sessionSecret();
    const heldA = { id: sa.id.slice(), S: sa.S.slice() };
    await sleep(2000);
    const b = sender({ url: ws(47872), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await cycle(rx, [], '(o2) the newer commit, after its record');
    const cb = await waitTx(b, (e) => e.ev === 'committed', 15000, 0);
    await sleep(3000);
    a.link.end('test: superseded');
    const s = await rx.summary();
    const p = await probe(ws(47872), { session: heldA });
    const ok =
      check('(o2)', !!cb, 'the newer tab got COMMITTED after the restart') &
      check('(o2)', commits(rx) === 2, `two commits in all (${commits(rx)})`) &
      check('(o2)', s.sessions.length === 1 && s.sessions[0].committed, `one committed session (${JSON.stringify(s.sessions)})`) &
      check('(o2)', p.code === 4401, `the older session's S is refused with 4401 (${p.code}), not resurrected`);
    const { row: rb } = await finish('o2', 'ws newer', b, rx);
    row('o2', 'ws newer commit', ok && rb.verdict === 'PASS');
    await rx.stop();
  }

  // ---------------------------------------------------------------- o3
  {
    log('(o3) kind A spent at the commit; a revocation killed after its record');
    const rx = rxHandle('o3', 47874, ['--kind', 'A', '--tokens', '2']);
    await rx.start(['--crash-at', 'commit:1']);
    const a = sender({ url: ws(47874), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await cycle(rx, ['--crash-at', 'revoke:1'], '(o3) kind A commit, after its record');
    const ca = await waitTx(a, (e) => e.ev === 'committed', 15000, 0);
    const spent = await probe(ws(47874), { token: tokenText(rx, 1) });
    const b = sender({ url: ws(47874), binding: 'ws', token: tokenText(rx, 2), rate: 92000 });
    await waitTx(b, (e) => e.ev === 'committed', 10000, 0);
    const sb = b.sessionSecret();
    const heldB = { id: sb.id.slice(), S: sb.S.slice() };
    rx.proc.stdin.write('revoke 2\n');
    await cycle(rx, [], '(o3) revocation, after its record');
    await sleep(2000);
    b.link.end('test: revoked');
    const s = await rx.summary();
    const pt = await probe(ws(47874), { token: tokenText(rx, 2) });
    const ps = await probe(ws(47874), { session: heldB });
    const ok =
      check('(o3)', !!ca && commits(rx) === 2, `COMMITTED again after the restart, without a second commit of it (${commits(rx)} commits: tokens 1 and 2)`) &
      check('(o3)', spent.code === 4403, `a new consent with the spent token gets 4403 (${spent.code}: ${spent.reason})`) &
      check('(o3)', pt.code === 4403, `the revoked token gets 4403 after the restart (${pt.code})`) &
      check('(o3)', ps.code === 4401, `the revoked token's session gets 4401 (${ps.code})`) &
      check('(o3)', s.tokens.filter((t) => t.spent).length >= 1 && s.tokens.filter((t) => t.revoked).length === 1, `tokens ${JSON.stringify(s.tokens)}`) &
      check('(o3)', s.sessions.length === 1, `one session left (${s.sessions.length})`);
    const { row: ra } = await finish('o3', 'ws kind A', a, rx);
    row('o3', 'ws spent, revoked', ok && ra.verdict === 'PASS');
    await rx.stop();
  }

  // ---------------------------------------------------------------- o4
  if (process.platform === 'win32') {
    log('(o4) the state file held open without delete sharing for 6 s');
    const rx = rxHandle('o4', 47876);
    await rx.start();
    await sleep(500);
    const state = path.join(rx.dir, 'data', 'state.json');
    const ps = `$f=[System.IO.File]::Open('${state}','Open','Read','ReadWrite');[Console]::Out.WriteLine('held');[Console]::Out.Flush();Start-Sleep -Milliseconds 6000;$f.Close()`;
    const holder = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise((r) => {
      const t = setTimeout(r, 15000);
      holder.stdout.on('data', (d) => String(d).includes('held') && (clearTimeout(t), r()));
    });
    const t0 = Date.now();
    const tx = sender({ url: ws(47876), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    const w = await waitTx(tx, (e) => e.ev === 'committed', 10000, 0);
    const ms = w ? w.t - t0 : null;
    const during = await rx.summary();
    await new Promise((r) => (holder.exitCode !== null ? r() : holder.on('exit', r)));
    await sleep(1000);
    // any later change rewrites the snapshot: here the BYE stop's end record
    const { row: r4 } = await finish('o4', 'ws held state', tx, rx);
    await sleep(1500);
    const snap = JSON.parse(fs.readFileSync(state, 'utf8'));
    const ok =
      check('(o4)', ms !== null && ms < 1500, `COMMITTED ${ms} ms after the first dial while the state file was held`) &
      check('(o4)', during.counts.renameRetries > 0, `the snapshot's rename was refused meanwhile (${during.counts.renameRetries} retries so far, still trying)`) &
      check('(o4)', snap.v === 2 && Object.keys(snap.sessions).length === 0, `the snapshot caught up after the hold (${Object.keys(snap.sessions).length} sessions after BYE stop)`);
    row('o4', 'ws state held', ok && r4.verdict === 'PASS', { commitMs: ms });
    await rx.stop();
  } else log('(o4) skipped: Windows only');

  // ---------------------------------------------------------------- o5, o6 at once
  log('(o5) route 0 black-holed under a busy link, (o6) the same 4400 every time');
  const rx5 = rxHandle('o5', 47878);
  const hosts = ['--hosts', '127.0.0.1:47880,127.0.0.1:47881'];
  await rx5.start(['--tokens', '2', ...hosts]);
  const pa = routeProxy(47880, 47878);
  const pb = routeProxy(47881, 47878);
  await pa.listen();
  await pb.listen();
  const rx6 = rxHandle('o6', 47882);
  await rx6.start(['--tokens', '2', '--fault-data-at', '400000']);
  const links5 = ['ws', 'post'].map((b, i) => ({ b, tx: sender({ urls: b === 'ws' ? [ws(47880), ws(47881)] : [http(47880), http(47881)], binding: b, token: tokenText(rx5, i + 1), rate: 92000 }) }));
  const links6 = ['ws', 'post'].map((b, i) => ({ b, tx: sender({ url: b === 'ws' ? ws(47882) : http(47882), binding: b, token: tokenText(rx6, i + 1), rate: 92000 }) }));
  await sleep(15000);
  const cutAt = Date.now();
  pa.set('blackhole');
  await sleep(30000);
  for (const { b, tx } of links5) {
    const ev = tx.events;
    const drop = ev.find((e) => e.ev === 'drop' && e.t >= cutAt);
    const sw = ev.find((e) => e.ev === 'switch' && e.t >= cutAt);
    const res = ev.find((e) => e.ev === 'resumed' && e.t >= cutAt);
    const id = `(o5) ${b}`;
    const ok =
      check(id, !!drop && /PING/.test(drop.reason), `the silent route closed by PING after ${drop ? drop.t - cutAt : '-'} ms (${drop && drop.reason})`) &
      check(id, !!sw && sw.silent && sw.route === 1 && sw.t === drop.t, `switched to route 1 at once (${sw ? sw.t - drop.t : '-'} ms after the close)`) &
      check(id, !!res && res.t - cutAt <= (b === 'ws' ? 17000 : 19000), `resumed on route 1 ${res ? res.t - cutAt : '-'} ms after the cut (limit ${b === 'ws' ? 17 : 19} s; N4 without the switch: about 20 s)`);
    const { row: r5 } = await finish('o5', `${b} PING switch`, tx, rx5, { detectMs: drop ? drop.t - cutAt : null, resumeMs: res ? res.t - cutAt : null });
    rows.pop();
    row('o5', `${b} PING switch`, ok && r5.verdict === 'PASS', { lost: r5.lost, dup: r5.dup, corrupt: r5.corrupt, resumeMs: res ? res.t - cutAt : null });
  }
  for (const { b, tx } of links6) {
    const id = `(o6) ${b}`;
    const end = tx.events.find((e) => e.ev === 'ended');
    const n4400 = tx.events.filter((e) => e.ev === 'drop' && e.code === 4400).length;
    const connects = tx.link.stats.connects;
    await sleep(b === 'ws' ? 10000 : 0);
    const ok =
      check(id, !!end && /^loop guard/.test(end.reason), `the tab stopped: ${end ? end.reason : 'still running'}`) &
      check(id, n4400 >= 3 && n4400 <= 4, `${n4400} closes with 4400 before it stopped`) &
      check(id, tx.link.stats.connects === connects, `no dial after the stop (${connects})`);
    row('o6', `${b} loop guard`, ok, { drops: n4400 });
  }
  const alerts = rx6.events.filter((e) => e.ev === 'alert' && e.kind === 'loop');
  const okA = check('(o6)', alerts.length >= 2, `the receiver logged ${alerts.length} loop alerts (one per session): ${alerts.map((a) => a.why + ' at ' + a.where).join('; ')}`);
  row('o6', 'receiver alert', okA);
  await pa.close();
  await pb.close();
  await rx5.stop();
  await rx6.stop();
}
