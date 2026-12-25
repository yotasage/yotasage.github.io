// Edge over the DevTools protocol with nothing installed: Node's own WebSocket, fetch and child_process.
// Starts the installed Edge headless on a fresh profile, hands out pages, and always cleans up after itself.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

export const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polls `fn` until it returns something truthy; throws `what` after `ms`. */
export async function until(what, ms, fn, step = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout after ${ms} ms: ${what}`);
    await sleep(step);
  }
}

class Connection {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.waiting = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id !== undefined) {
        const w = this.waiting.get(m.id);
        if (w === undefined) return;
        this.waiting.delete(m.id);
        clearTimeout(w.timer);
        if (m.error) w.reject(new Error(`${w.method}: ${m.error.message}`));
        else w.resolve(m.result);
      } else for (const l of this.listeners) l(m);
    });
  }

  send(method, params = {}, sessionId, ms = 30000) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`timeout after ${ms} ms: ${method}`));
      }, ms);
      this.waiting.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
  }
}

/** One tab: evaluate, real mouse clicks, typing, and the errors it logged. */
export class Page {
  constructor(conn, targetId, sessionId, errors) {
    this.conn = conn;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.errors = errors;
  }

  send(method, params, ms) {
    return this.conn.send(method, params, this.sessionId, ms);
  }

  /** Evaluates an expression (awaits a promise) and returns its JSON value. */
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}\n    in: ${expression.slice(0, 200)}`);
    return r.result.value;
  }

  /** A real click (with user activation) in the middle of the element `expression` evaluates to. What stands in a
   * view or a small panel that is not shown now (the redesigned page: a tab's view, a chip's panel, each `hidden`
   * and named by its button's `aria-controls`) is first brought in sight by that button, as a visitor would. */
  async click(expression) {
    const opened = await this.eval(`(() => { const e = ${expression}; if (!e) return 0; let n = 0; const chain = [];
      for (let p = e.parentElement; p; p = p.parentElement) if (p.hidden && p.id) chain.unshift(p);
      for (const p of chain) { const b = document.querySelector('[aria-controls="' + CSS.escape(p.id) + '"]'); if (b && p.hidden) { b.click(); n++; } }
      return n; })()`);
    if (opened > 0) await sleep(250);
    const box = await this.eval(`(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' });
      const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, off: e.disabled === true }; })()`);
    if (box === null) throw new Error(`nothing to click: ${expression}`);
    if (box.off) throw new Error(`disabled: ${expression}`);
    const at = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
  }

  async type(text) {
    await this.send('Input.insertText', { text });
  }

  async key(key, code, vk) {
    const k = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: key === 'Enter' ? '\r' : undefined });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  }

  async size(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
}

/**
 * Starts Edge headless on a fresh profile under `workDir`. Returns `{ newPage, closePage, downloads, close }`;
 * `close()` ends the browser by pid and removes the profile, and is safe to call twice.
 */
export async function launch(workDir) {
  if (!existsSync(EDGE)) throw new Error(`Edge is not installed at ${EDGE}`);
  mkdirSync(workDir, { recursive: true });
  const profile = path.join(workDir, `profile-${process.pid}-${Date.now()}`);
  const downloadDir = path.join(workDir, `downloads-${process.pid}-${Date.now()}`);
  mkdirSync(profile);
  mkdirSync(downloadDir);
  const child = spawn(EDGE, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--disable-sync',
    '--disable-features=msImplicitSignin',
    '--no-first-run',
    '--no-default-browser-check',
    '--lang=en-US',
    '--window-size=1280,900',
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let closed = false;
  let ws = null;
  const close = async () => {
    if (closed) return;
    closed = true;
    try { if (ws !== null) ws.close(); } catch { /* already gone */ }
    if (child.pid !== undefined) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else try { child.kill('SIGKILL'); } catch { /* already gone */ }
    }
    for (const dir of [profile, downloadDir]) {
      for (let i = 0; i < 20; i++) {
        try { rmSync(dir, { recursive: true, force: true }); } catch { /* Edge still lets go of its files */ }
        if (!existsSync(dir)) break;
        await sleep(250);
      }
    }
  };
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const lines = await until('Edge writes DevToolsActivePort', 20000, () => {
      if (!existsSync(portFile)) return null;
      const l = readFileSync(portFile, 'utf8').split('\n');
      return l.length >= 2 && l[1].trim() !== '' ? l : null;
    });
    ws = new WebSocket(`ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout: DevTools socket')), 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('DevTools socket failed')); });
    });
    const conn = new Connection(ws);
    const pages = new Map();
    /** Finished downloads: suggested file name → path on disk. */
    const downloads = new Map();
    const names = new Map();
    conn.listeners.add((m) => {
      if (m.method === 'Browser.downloadWillBegin') names.set(m.params.guid, m.params.suggestedFilename);
      else if (m.method === 'Browser.downloadProgress' && m.params.state === 'completed') downloads.set(names.get(m.params.guid), path.join(downloadDir, m.params.guid));
      const page = m.sessionId ? pages.get(m.sessionId) : undefined;
      if (page === undefined) return;
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        page.errors.push(`exception: ${d.exception?.description ?? d.text}`);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        page.errors.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
      } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
        page.errors.push(`log: ${m.params.entry.text} ${m.params.entry.url ?? ''}`.slice(0, 300));
      } else if (m.method === 'Page.javascriptDialogOpening') {
        // The page asks before it is left while logging (beforeunload): answer yes, and remember it was asked.
        page.dialogs.push(m.params.type);
        void conn.send('Page.handleJavaScriptDialog', { accept: true }, m.sessionId).catch(() => {});
      }
    });
    await conn.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloadDir, eventsEnabled: true });
    const newPage = async (url, errors = []) => {
      const { targetId } = await conn.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await conn.send('Target.attachToTarget', { targetId, flatten: true });
      const page = new Page(conn, targetId, sessionId, errors);
      page.dialogs = [];
      pages.set(sessionId, page);
      // Workers of the page report their exceptions through the page's session only when attached too.
      await page.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Log.enable');
      await page.send('Page.navigate', { url });
      return page;
    };
    conn.listeners.add((m) => {
      // A worker attached to a page: collect its errors into the page's list.
      if (m.method !== 'Target.attachedToTarget' || m.params.targetInfo.type !== 'worker') return;
      const owner = pages.get(m.sessionId);
      if (owner === undefined) return;
      const worker = new Page(conn, m.params.targetInfo.targetId, m.params.sessionId, owner.errors);
      worker.dialogs = [];
      pages.set(m.params.sessionId, worker);
      // Step K4: a check may evaluate in the page's workers (newest last).
      (owner.workers ??= []).push(worker);
      void worker.send('Runtime.enable').catch(() => {});
    });
    const closePage = async (page) => {
      pages.delete(page.sessionId);
      await conn.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
    };
    return { conn, newPage, closePage, downloads, close, pid: child.pid, profile };
  } catch (e) {
    await close();
    throw e;
  }
}
