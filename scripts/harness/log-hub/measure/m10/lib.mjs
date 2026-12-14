// Measurement kit M10, M15, M18: the server, the readers that go through PowerShell (UI Automation of a browser this kit
// started, window titles, Windows' toasts, Do Not Disturb) and a trusted click. Browser start, CDP and BiDi come from ../m1.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, sleep, winz } from '../m1/browsers.mjs';

export { launch, sleep, winz };
export const PORT = 8810;
export const CDP = { edge: 8812, chrome: 8813, firefox: 8814 };
export const ORIGIN = `http://127.0.0.1:${PORT}`;
export const NOTE_TITLE = 'Log hub measurement (test)';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pages');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

export const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] ?? d; };
export const has = (n) => process.argv.includes(`--${n}`);

/** The pages, and `/icon?m=&c=&t=`: an SVG tab icon whose every fetch is kept in `icons` with the time it arrived. */
export function startServer(port = PORT) {
  const icons = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, ORIGIN);
    if (u.pathname === '/icon') {
      const c = Number(u.searchParams.get('c')) || 0;
      icons.push({ at: Date.now(), m: u.searchParams.get('m'), c, t: Number(u.searchParams.get('t')) || 0 });
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' })
        .end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="hsl(${(c * 67) % 360} 80% 45%)"/></svg>`);
      return;
    }
    const file = path.join(DIR, path.basename(u.pathname));
    if (req.method !== 'GET' || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store' }).end(fs.readFileSync(file));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ icons, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) }));
  });
}

/** Runs a PowerShell script (its own process, ended after `ms`); gives its output lines. `onLine` sees each line as it comes. */
function ps(script, { env = {}, onLine = null, ms = 60000 } = {}) {
  const full = `$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;${script}`;
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(full, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...env } });
  const lines = [];
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); lines.push(l); onLine?.(l); }
  });
  const timer = setTimeout(() => p.kill(), ms);
  return new Promise((res) => p.on('close', () => { clearTimeout(timer); if (buf) lines.push(buf); res(lines); }));
}

const UIA = String.raw`Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A=[System.Windows.Automation.AutomationElement];$T=[System.Windows.Automation.TreeScope];$C=[System.Windows.Automation.ControlType]
$now={[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
$pids=@(PIDS)
function Tops { foreach($w in $A::RootElement.FindAll($T::Children,[System.Windows.Automation.Condition]::TrueCondition)){ try{$p=$w.Current.ProcessId;$c=$w.Current.ClassName}catch{continue}; ,@($w,$p,$c) } }
`;

/** The process ids that own the browser's windows (Chromium: the browser process; Firefox: the launcher and the browser below it). */
export const pidsOf = (br) => br.tree().filter((p) => p.type === 'browser' || p.type === 'launcher').map((p) => p.pid);

/**
 * Every element with a name in the top-level windows of `pids`, read through UI Automation:
 * [{ w, type, rid, name }], `.windows` the windows. `invoke`: a regular expression (PowerShell, no case); the first button
 * that matches and whose runtime id is not in `skip` is pressed through its InvokePattern (`.invoked`).
 */
export async function uia(pids, { invoke = null, skip = null } = {}) {
  const script = UIA.replace('PIDS', pids.join(',')) + String.raw`
$skip=@{};if($env:LH_SKIP){$env:LH_SKIP.Split(',')|%{$skip[$_]=1}};$re=$env:LH_INVOKE;$done=$false
$cond=[System.Windows.Automation.Condition]::TrueCondition
$wi=0
foreach($x in Tops){ if($pids -notcontains $x[1]){continue}; $w=$x[0]; $wi++; "W|$wi|$($x[2])|$($w.Current.Name)"
  foreach($e in $w.FindAll($T::Descendants,$cond)){ try{ $n=$e.Current.Name; if(-not $n){continue}; $rid=($e.GetRuntimeId() -join '.'); $ct=$e.Current.ControlType.ProgrammaticName.Replace('ControlType.','')
      "E|$wi|$ct|$rid|$($n -replace '[\r\n|]+',' ')"
      if($re -and -not $done -and -not $skip.ContainsKey($rid) -and $ct -eq 'Button' -and $n -match $re){ $done=$true; try{ $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); "I|$n" }catch{ "X|$n|$($_.Exception.Message)" } }
  }catch{} } }`;
  const lines = await ps(script, { env: { LH_SKIP: skip ? [...skip].join(',') : '', LH_INVOKE: invoke ?? '' } });
  const els = [];
  els.windows = []; els.invoked = []; els.failed = [];
  for (const l of lines) {
    const a = l.split('|');
    if (a[0] === 'W') els.windows.push({ w: +a[1], cls: a[2], name: a.slice(3).join('|') });
    else if (a[0] === 'E') els.push({ w: +a[1], type: a[2], rid: a[3], name: a.slice(4).join('|') });
    else if (a[0] === 'I') els.invoked.push(a[1]);
    else if (a[0] === 'X') els.failed.push(a.slice(1).join(' '));
  }
  return els;
}

/**
 * Watches, for `ms`, the main window title of `pids` (what the taskbar shows) and the names of the tab items of their windows
 * (the tab strip), every 10 ms, until `stop()` or `ms`: `.ready` resolves when it runs, `.done` gives [{ kind: 'W'|'T', at, text }] for every change.
 */
export function watch(pids, ms) {
  let ready;
  const r = new Promise((res) => { ready = res; });
  const script = UIA.replace('PIDS', pids.join(',')) + String.raw`
$tabs=@();foreach($x in Tops){ if($pids -notcontains $x[1]){continue}; foreach($e in $x[0].FindAll($T::Descendants,(New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty,$C::TabItem)))){$tabs+=$e} }
$procs=@(Get-Process -Id $pids -ErrorAction SilentlyContinue);$lw=@{};$lt=@{}
[Console]::Out.WriteLine("R|$(& $now)|$($tabs.Count)");[Console]::Out.Flush()
$end=[DateTime]::UtcNow.AddMilliseconds(MS)
while([DateTime]::UtcNow -lt $end -and -not (Test-Path $env:LH_STOP)){
  foreach($p in $procs){ try{$p.Refresh();$ti=$p.MainWindowTitle}catch{$ti=''}; if($ti -and $lw[$p.Id] -ne $ti){$lw[$p.Id]=$ti;[Console]::Out.WriteLine("W|$(& $now)|$ti")} }
  for($i=0;$i -lt $tabs.Count;$i++){ try{$n=$tabs[$i].Current.Name}catch{$n=''}; if($n -and $lt[$i] -ne $n){$lt[$i]=$n;[Console]::Out.WriteLine("T|$(& $now)|$n")} }
  Start-Sleep -Milliseconds 10 }`.replace('MS', String(ms));
  const stopFile = path.join(os.tmpdir(), `lh-m10-stop-${process.pid}-${Date.now()}`);
  const done = ps(script, { env: { LH_STOP: stopFile }, ms: ms + 30000, onLine: (l) => { if (l.startsWith('R|')) ready(l); } }).then((lines) => {
    ready('ended');
    fs.rmSync(stopFile, { force: true });
    return lines.map((l) => { const a = l.split('|'); return { kind: a[0], at: +a[1], text: a.slice(2).join('|') }; }).filter((x) => x.kind === 'W' || x.kind === 'T');
  });
  return { ready: r, done, stop: () => fs.writeFileSync(stopFile, '') };
}

/**
 * Watches for `ms` which top-level windows appear on the desktop (class, name and process only) and looks inside the shell's own windows
 * (class Windows.UI.Core.CoreWindow, or of ShellExperienceHost) for an element named `title`: Windows' toast. No other program's window is read into.
 */
export function toast(title, ms = 7000) {
  let ready;
  const r = new Promise((res) => { ready = res; });
  const script = UIA.replace('PIDS', '0') + String.raw`
$pc=New-Object System.Windows.Automation.PropertyCondition($A::NameProperty,$env:LH_TITLE)
$old=@{};foreach($x in Tops){$old[($x[0].GetRuntimeId() -join '.')]=1}
[Console]::Out.WriteLine("R|$(& $now)");[Console]::Out.Flush()
$end=[DateTime]::UtcNow.AddMilliseconds(MS)
while([DateTime]::UtcNow -lt $end){
  foreach($x in Tops){ $id=($x[0].GetRuntimeId() -join '.'); $new=-not $old.ContainsKey($id); $pn='';try{$pn=(Get-Process -Id $x[1]).ProcessName}catch{}
    $shell=($x[2] -eq 'Windows.UI.Core.CoreWindow') -or ($pn -eq 'ShellExperienceHost') -or ($pn -eq 'ShellHost')
    if($new -and -not $shell){ $old[$id]=1; "N|$(& $now)|$($x[2])|$pn|False|$($x[0].Current.Name)"; continue }
    if(-not $shell -or $old[$id] -eq 2){continue}
    $e=$null;try{$e=$x[0].FindFirst($T::Descendants,$pc)}catch{}
    if($e){ $old[$id]=2; "N|$(& $now)|$($x[2])|$pn|True|$($x[0].Current.Name)" } elseif($new){ $old[$id]=1; "N|$(& $now)|$($x[2])|$pn|False|$($x[0].Current.Name)" } }
  Start-Sleep -Milliseconds 150 }`.replace('MS', String(ms));
  const done = ps(script, { env: { LH_TITLE: title }, ms: ms + 30000, onLine: (l) => { if (l.startsWith('R|')) ready(l); } }).then((lines) => {
    ready('ended');
    return lines.filter((l) => l.startsWith('N|')).map((l) => { const a = l.split('|'); return { at: +a[1], windowClass: a[2], process: a[3], hasTitle: a[4] === 'True', windowName: a.slice(5).join('|') }; });
  });
  return { ready: r, done };
}

/**
 * Follows for `ms` what is new in the windows of `pids` (elements with a name whose runtime id is not in `skip`), read about
 * five times a second: `.ready`, then `.done` gives [{ type, name, first, last }] with the times each was first and last seen.
 */
export function trace(pids, ms, skip) {
  let ready;
  const r = new Promise((res) => { ready = res; });
  const script = UIA.replace('PIDS', pids.join(',')) + String.raw`
$skip=@{};if($env:LH_SKIP){$env:LH_SKIP.Split(',')|%{$skip[$_]=1}};$first=@{};$last=@{};$what=@{}
[Console]::Out.WriteLine("R|$(& $now)");[Console]::Out.Flush()
$end=[DateTime]::UtcNow.AddMilliseconds(MS)
while([DateTime]::UtcNow -lt $end){ $tm=& $now
  foreach($x in Tops){ if($pids -notcontains $x[1]){continue}
    foreach($e in $x[0].FindAll($T::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){ try{ $n=$e.Current.Name; if(-not $n){continue}; $rid=($e.GetRuntimeId() -join '.'); if($skip.ContainsKey($rid)){continue}
      if(-not $first.ContainsKey($rid)){$first[$rid]=$tm;$what[$rid]="$($e.Current.ControlType.ProgrammaticName.Replace('ControlType.',''))|$($n -replace '[\r\n|]+',' ')"}; $last[$rid]=& $now }catch{} } }
  Start-Sleep -Milliseconds 60 }
foreach($k in $first.Keys){"S|$($first[$k])|$($last[$k])|$($what[$k])"}`.replace('MS', String(ms));
  const done = ps(script, { env: { LH_SKIP: skip ? [...skip].join(',') : '' }, ms: ms + 30000, onLine: (l) => { if (l.startsWith('R|')) ready(l); } }).then((lines) => {
    ready('ended');
    return lines.filter((l) => l.startsWith('S|')).map((l) => { const a = l.split('|'); return { first: +a[1], last: +a[2], type: a[3], name: a.slice(4).join('|') }; }).sort((x, y) => x.first - y.first);
  });
  return { ready: r, done };
}

/** Windows' Focus Assist / Do Not Disturb profile, read (never set) from the WNF state WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED. */
export async function dnd() {
  const lines = await ps(String.raw`Add-Type @"
using System; using System.Runtime.InteropServices;
public static class LhWnf { [DllImport("ntdll.dll")] public static extern int NtQueryWnfStateData(ref ulong name, IntPtr type, IntPtr scope, out uint stamp, byte[] buf, ref uint size); }
"@
$n=[uint64]0x0D83063EA3BF1C75;$b=New-Object byte[] 8;$s=[uint32]8;$st=[uint32]0
$r=[LhWnf]::NtQueryWnfStateData([ref]$n,[IntPtr]::Zero,[IntPtr]::Zero,[ref]$st,$b,[ref]$s)
"D|$r|$s|$([BitConverter]::ToUInt32($b,0))|$([Environment]::OSVersion.Version)"`);
  const a = (lines.find((l) => l.startsWith('D|')) ?? '').split('|');
  if (a.length < 5 || a[1] !== '0') return { read: false, raw: lines.join(' ') };
  return { read: true, value: +a[3], meaning: ['off', 'priority only (Do Not Disturb on)', 'alarms only'][+a[3]] ?? 'unknown', windows: a[4] };
}

/** A trusted click at viewport (x, y): CDP Input.dispatchMouseEvent, in Firefox BiDi input.performActions. */
export async function click(br, t, x, y) {
  if (br.key === 'firefox') {
    await br.send('input.performActions', { context: t, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x, y, duration: 0 }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 40 }, { type: 'pointerUp', button: 0 }] }] });
    await br.send('input.releaseActions', { context: t }).catch(() => {});
    return;
  }
  const s = await br.session(t);
  await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, s);
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, s);
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }, s);
}

/** Asks a Chromium browser for a page's title every 10 ms until `stop()`: [{ at, title }] for every change (what CDP's Target domain reports). */
export function titlePoll(br, t) {
  const seen = [];
  let on = true, last = null;
  const loop = (async () => {
    while (on) {
      const info = (await br.send('Target.getTargets').catch(() => ({ targetInfos: [] }))).targetInfos.find((x) => x.targetId === t);
      if (info && info.title !== last) { last = info.title; seen.push({ at: Date.now(), title: last }); }
      await sleep(10);
    }
  })();
  return { seen, stop: async () => { on = false; await loop; } };
}

/** Takes the browser's startup page, loads `url` in it and waits for the page's `__m`. */
export async function page(br, url) {
  const t = br.startup.shift();
  await br.navigate(t, url);
  for (let i = 0; i < 50; i++) { if (await br.ev(t, 'typeof window.__m').catch(() => null) === 'object') return t; await sleep(200); }
  throw new Error(`${url} did not load`);
}

/** Closes the browser by its own command and waits for its process; the profile folder stays (quit() removes it later). */
export async function closeOnly(br) {
  try { await br.closeCmd(); } catch {}
  for (let i = 0; i < 200 && !br.exited; i++) await sleep(200);
  return br.exited;
}

export const stat = (a) => { if (!a.length) return 'none'; const s = [...a].sort((x, y) => x - y); return `${a.length} seen, median ${s[s.length >> 1]} ms, max ${s[s.length - 1]} ms`; };

/**
 * Switches every normal Edge profile of this kit is started with. Without them a new Edge profile on a PC whose Windows user has a
 * Microsoft account signs in to that account by itself and starts syncing with it (seen 2026-12-14: "we've also signed you in to
 * Microsoft Edge", "We are now syncing your browsing data"), so a setting made in a throwaway profile could reach the real one.
 */
export const guard = (key) => (key === 'edge' ? ['--disable-sync', '--disable-features=msImplicitSignin,msEdgeWelcomePage,msUndersideButton'] : []);

/** After the browser closed: is the profile signed in to an account, and is sync set up? Read from the folder; the account's name is never returned. */
export function account(profile) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(profile, f), 'utf8')); } catch { return null; } };
  const info = read('Local State')?.profile?.info_cache?.Default ?? {}, prefs = read(path.join('Default', 'Preferences')) ?? {};
  return { signedIn: Boolean(info.user_name || info.gaia_id || (prefs.account_info ?? []).length), profileName: info.name ?? null, syncKeys: Object.keys(prefs.sync ?? {}).length, syncSetUp: Boolean(prefs.sync?.has_setup_completed || prefs.sync?.initial_sync_feature_setup_complete) };
}

/**
 * Starts Edge or Chrome once more on an existing profile folder (the m1 start always makes a new one), opens `url`, evaluates `expr`
 * in it and closes the browser again. The folder is left for the caller.
 */
export async function reopen(key, profile, flags, port, url, expr) {
  const { EXE } = await import('../m1/browsers.mjs');
  const proc = spawn(EXE[key], [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen', '--window-size=720,500', '--window-position=40,40', ...flags, url], { stdio: 'ignore' });
  let exited = false;
  proc.on('exit', () => { exited = true; });
  const call = async (wsUrl, method, params) => {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP socket failed')); });
    const out = await new Promise((res, rej) => { const timer = setTimeout(() => rej(new Error(`${method}: no answer`)), 240000); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) { clearTimeout(timer); res(m); } }; ws.send(JSON.stringify({ id: 1, method, params })); });
    ws.close();
    return out;
  };
  try {
    let pg = null;
    for (let i = 0; i < 100 && !pg; i++) { try { pg = (await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json()).find((x) => x.type === 'page' && x.url === url); } catch {} if (!pg) await sleep(300); }
    if (!pg) throw new Error('the page did not open');
    await sleep(1500);
    const r = await call(pg.webSocketDebuggerUrl, 'Runtime.evaluate', { expression: `(async()=>JSON.stringify(await (${expr})))()`, awaitPromise: true, returnByValue: true });
    return JSON.parse(r.result?.result?.value ?? 'null');
  } finally {
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).json(); await call(v.webSocketDebuggerUrl, 'Browser.close', {}); } catch {}
    for (let i = 0; i < 50 && !exited; i++) await sleep(200);
    if (!exited) { try { proc.kill(); } catch {} await sleep(800); }
  }
}
