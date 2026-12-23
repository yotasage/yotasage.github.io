// What the kit started and must end again: servers, browsers and profile folders, on every way out of the process
// (a normal end, process.exit, an uncaught error, Ctrl+C). Processes are ended by the pid the kit got when it started
// them, with their children; never by name, so another agent's browser or server is never touched.

import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Each entry: `{ sync, stop }`. `sync` must not wait (it runs in 'exit'); `stop` is the tidy, awaited way. */
const started = new Set();
let hooked = false;

function endAllNow() {
  for (const s of [...started].reverse()) {
    started.delete(s);
    try { s.sync(); } catch { /* gone already */ }
  }
}

/**
 * Registers something the kit started. `sync` ends it at once when the process leaves; `stop` (async) is what the
 * caller awaits. Returns `stop`, wrapped so that it runs once and takes the entry off the list.
 */
export function track(sync, stop) {
  if (!hooked) {
    hooked = true;
    process.on('exit', endAllNow);
    // Without a listener Node ends on these without the 'exit' event, and the children would stay.
    for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGBREAK', 149]]) {
      process.on(signal, () => { endAllNow(); process.exit(code); });
    }
  }
  let ended = null;
  const entry = {
    sync,
    stop: () => (ended ??= (async () => { started.delete(entry); await stop(); })()),
  };
  started.add(entry);
  return entry.stop;
}

/** Ends everything the kit started and has not ended yet, newest first. Never throws; returns what went wrong. */
export async function stopAll() {
  const problems = [];
  for (const s of [...started].reverse()) {
    try { await s.stop(); } catch (e) { problems.push(String(e?.message ?? e).split('\n')[0]); }
  }
  return problems;
}

/** Ends the process `pid` and its children, at once. The pid must be one the caller started. */
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else {
    try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
  }
}

/** Whether a process with this pid is there. */
export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Removes a folder the kit made; a browser lets go of its files a moment after it ends, so it tries for a while. */
export function removeDirNow(dir, tries = 1) {
  for (let i = 0; i < tries; i++) {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); return true; } catch { /* still held */ }
  }
  return false;
}
