// The receiver (rx.mjs) as a child process for the checks (test.mjs, ui.mjs): start with its JSON lines collected,
// wait for a line, summary, kill, stop; and verifyDisk, which reads a file's segments back against the feed.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countWrong } from './feed-gen.mjs';

const RX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'rx.mjs');

export function makeRx({ name, port, extra = [], base, children = new Set() }) {
  const dir = path.join(base, name);
  const rx = { name, port, dir, tokenFile: path.join(dir, 'token.txt'), events: [], proc: null, exited: true, waiters: new Set(), stderr: '' };
  const notify = () => {
    for (const w of rx.waiters) w();
  };
  rx.start = async (more = []) => {
    const p = spawn(process.execPath, [RX, '--port', String(port), '--dir', path.join(dir, 'data'), '--results', path.join(dir, 'res'), '--token-file', rx.tokenFile, '--json', '--summary-ms', '5000', ...extra, ...more], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(p);
    rx.proc = p;
    rx.exited = false;
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const e = JSON.parse(line);
          e.at = Date.now();
          rx.events.push(e);
        } catch { /* not JSON */ }
      }
      notify();
    });
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d) => (rx.stderr += d));
    p.on('exit', (code) => {
      children.delete(p);
      if (rx.proc === p) {
        rx.exited = true;
        rx.exitCode = code;
      }
      notify();
    });
    const from = rx.events.length;
    const e = await rx.waitFor((x) => x.ev === 'listening', 10000, from).catch(() => null);
    if (!e) throw new Error(`${name}: no listening line (${rx.stderr.slice(-300)})`);
    rx.listeningAt = e.at;
    return e;
  };
  rx.waitFor = (pred, ms, from = 0) =>
    new Promise((resolve, reject) => {
      let w;
      const check = () => {
        for (let i = from; i < rx.events.length; i++)
          if (pred(rx.events[i])) {
            clearTimeout(timer);
            rx.waiters.delete(w);
            resolve(rx.events[i]);
            return true;
          }
        return false;
      };
      const timer = setTimeout(() => {
        rx.waiters.delete(w);
        reject(new Error(`${name}: timed out`));
      }, ms);
      w = check;
      if (!check()) rx.waiters.add(w);
    });
  rx.waitExit = (ms) =>
    new Promise((resolve) => {
      if (rx.exited) return resolve(true);
      const timer = setTimeout(() => {
        rx.waiters.delete(w);
        resolve(false);
      }, ms);
      const w = () => {
        if (rx.exited) {
          clearTimeout(timer);
          rx.waiters.delete(w);
          resolve(true);
        }
      };
      rx.waiters.add(w);
    });
  rx.summary = async () => {
    const from = rx.events.length;
    rx.proc.stdin.write('summary\n');
    return rx.waitFor((x) => x.ev === 'summary', 5000, from);
  };
  rx.kill = async () => {
    if (rx.exited) return;
    rx.proc.kill('SIGKILL');
    await rx.waitExit(5000);
  };
  rx.stop = async () => {
    if (rx.exited) return;
    rx.proc.stdin.write('stop\n');
    if (!(await rx.waitExit(5000))) await rx.kill();
  };
  return rx;
}

// Reads a file's segments back and compares them with the feed: [firstSeg * SEG, held) must all be there and right.
export function verifyDisk(sumFile, seg, seed) {
  const base = sumFile.path.replace(/\.000000\.(\w+)$/, '');
  const ext = sumFile.path.split('.').pop();
  let wrong = 0;
  let extra = 0;
  let missing = 0;
  let checked = 0;
  const last = sumFile.held > 0 ? Math.floor((sumFile.held - 1) / seg) : -1;
  for (let k = sumFile.firstSeg; k <= last; k++) {
    const p = `${base}.${String(k).padStart(6, '0')}.${ext}`;
    if (!fs.existsSync(p)) {
      missing += Math.min(seg, sumFile.held - k * seg);
      continue;
    }
    const data = fs.readFileSync(p);
    const want = Math.min(seg, sumFile.held - k * seg);
    if (data.length > want) extra += data.length - want;
    if (data.length < want) missing += want - data.length;
    for (let at = 0; at < Math.min(data.length, want); at += 1 << 20) {
      const part = data.subarray(at, Math.min(at + (1 << 20), want));
      wrong += countWrong(seed, k * seg + at, part);
      checked += part.length;
    }
  }
  if (fs.existsSync(`${base}.${String(last + 1).padStart(6, '0')}.${ext}`)) extra += fs.statSync(`${base}.${String(last + 1).padStart(6, '0')}.${ext}`).size;
  return { wrong, extra, missing, checked };
}
