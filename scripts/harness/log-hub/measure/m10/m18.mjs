// M18: does text typed into a field leave the machine? Edge or Chrome is started with its own network log
// (--log-net-log, capture mode Everything, QUIC off so that every request's plain bytes are in the log), marker strings and a
// misspelt English sentence are typed into three fields, and the log is searched for them and for the hosts asked meanwhile.
//   node m18.mjs --browser edge|chrome [--on editor,spelling,predict] [--lang en-US] [--settle 25] [--wait 20] [--keep]
// --on writes the profile's Preferences before the first start: editor = browser.enable_editor_proofing (Edge's Microsoft Editor),
// spelling = spellcheck.use_spelling_service (Chrome's enhanced spell check), predict = browser.enable_text_prediction_v2 (Edge).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { launch, sleep, startServer, click, page, closeOnly, guard, account, arg, has, CDP, ORIGIN } from './lib.mjs';

const key = arg('browser', 'edge'), on = (arg('on', '') || '').split(',').filter(Boolean), lang = arg('lang', null);
const MARK = { f1: 'LHM18-plain-zqxv', f2: 'LHM18-off-zqxv', f3: 'LHM18-area-zqxv' }, SENTENCE = 'I recieve teh mesage tomorow and definately anser it';
const NEEDLES = ['LHM18-plain', 'LHM18-off', 'LHM18-area', 'zqxv', 'recieve', 'definately'];
const rec = (label, v) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

/** Reads the log line by line (one event per line): requests by host inside [t1, t2], and every place a needle is found. */
async function analyse(file, t1, t2) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let types = null, offset = 0, events = 0, textHits = 0;
  const hitTypes = new Map(), sent = new Map(), hosts = new Map(), before = new Set(), reqs = new Map(), controls = { ownPagePlain: 0, tlsPlain: 0 };
  const count = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  for await (let line of rl) {
    if (!types) {
      const c = JSON.parse(line.replace(/^\{"constants":\s*/, '').replace(/,\s*$/, ''));
      types = Object.fromEntries(Object.entries(c.logEventTypes).map(([k, v]) => [v, k]));
      offset = Number(c.timeTickOffset);
      continue;
    }
    if (line[0] !== '{') continue;
    line = line.replace(/,\s*$/, '').replace(/\]\s*\}\s*$/, '');
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    events++;
    const type = types[e.type] ?? String(e.type), at = Number(e.time) + offset, inside = at >= t1 && at <= t2;
    const text = line.replace(/"bytes":"[^"]*"/, '"bytes":""'); // base64 holds a four-letter needle by chance
    if (NEEDLES.some((n) => text.includes(n))) { textHits++; count(hitTypes, `${type}${e.params?.url ? ` ${String(e.params.url).slice(0, 80)}` : ''}`); }
    if (e.params?.bytes && /BYTES_(SENT|RECEIVED)/.test(type)) {
      const id = `${e.source.id}|${type}`;
      if (!sent.has(id)) sent.set(id, { type, chunks: [], inside: 0, total: 0 });
      const s = sent.get(id), b = Buffer.from(e.params.bytes, 'base64');
      s.chunks.push(b); s.total += b.length; if (inside) s.inside += b.length;
    }
    if (type === 'URL_REQUEST_START_JOB' && e.params?.url) {
      let host;
      try { host = new URL(e.params.url).host; } catch { host = String(e.params.url).slice(0, 40); }
      if (inside && !host.startsWith('127.0.0.1') && !reqs.has(e.source.id)) { let u = host; try { u = host + new URL(e.params.url).pathname; } catch {} reqs.set(e.source.id, { at: Math.round((at - t1) / 1000), method: e.params.method ?? '?', url: u.slice(0, 110) }); }
      if (inside) { if (!hosts.has(host)) hosts.set(host, { n: 0, methods: new Set() }); const h = hosts.get(host); h.n++; h.methods.add(e.params.method ?? '?'); } else if (at < t1) before.add(host);
    }
    const rq = reqs.get(e.source?.id);
    if (rq && Array.isArray(e.params?.headers) && /SEND_REQUEST_HEADERS/.test(type)) for (const h of e.params.headers) { const x = /^(content-type|content-encoding|content-length):\s*(.*)$/i.exec(h); if (x) rq[x[1].toLowerCase()] = x[2].slice(0, 50); }
    if (rq && /SEND_REQUEST_BODY|UPLOAD_DATA_STREAM_INIT/.test(type) && (e.params?.length ?? e.params?.total_size) != null) rq.body = e.params.length ?? e.params.total_size;
  }
  // the bytes written to sockets (TLS: the plain bytes before encryption), per socket: needles as UTF-8, as UTF-16, and inside gzip members
  let bytesAll = 0, bytesInside = 0, gz = 0;
  const byteHits = [];
  for (const [id, s] of sent) {
    const buf = Buffer.concat(s.chunks);
    if (/SENT/.test(s.type)) { bytesAll += s.total; bytesInside += s.inside; }
    if (s.type === 'SOCKET_BYTES_SENT' && buf.includes('m18.html')) controls.ownPagePlain++;
    if (s.type === 'SSL_SOCKET_BYTES_SENT' && (buf.includes('HTTP/1.1') || buf.includes('PRI * HTTP/2.0'))) controls.tlsPlain++;
    const found = new Set(NEEDLES.filter((n) => buf.includes(n) || buf.includes(Buffer.from(n, 'utf16le'))));
    for (let i = buf.indexOf(Buffer.from([0x1f, 0x8b, 8])); i >= 0; i = buf.indexOf(Buffer.from([0x1f, 0x8b, 8]), i + 1)) {
      try { const out = zlib.gunzipSync(buf.subarray(i), { finishFlush: zlib.constants.Z_SYNC_FLUSH }); gz++; for (const n of NEEDLES) if (out.includes(n)) found.add(`${n} (gzip)`); } catch {}
    }
    if (found.size) byteHits.push({ socket: id, needles: [...found] });
  }
  return { events, windowSeconds: Math.round((t2 - t1) / 1000), needleInEventText: textHits, eventKinds: [...hitTypes].slice(0, 8), needleInSentBytes: byteHits,
    sentBytesSearched: { sent: bytesAll, sentInsideWindow: bytesInside, streamsWithReceived: sent.size, gzipMembersOpened: gz }, controls,
    hostsInWindow_: [...hosts].filter(([h]) => !h.startsWith('127.0.0.1')).map(([h, v]) => `${h} ${v.n}x ${[...v.methods].join('/')}${before.has(h) ? '' : ' (not asked before the typing)'}`),
    requestsInWindow: [...reqs.values()].slice(0, 40).map((r) => `+${r.at}s ${r.method} ${r.url}${r.body != null ? ` body ${r.body} B` : ''}${r['content-type'] ? ` ${r['content-type']}` : ''}${r['content-encoding'] ? ` (${r['content-encoding']})` : ''}`),
    own: hosts.get(`127.0.0.1:${new URL(ORIGIN).port}`)?.n ?? 0 };
}

const log = path.join(os.tmpdir(), `lh-m18-${key}-${Date.now()}.json`);
const prefs = on.length ? { browser: { enable_spellchecking: true, ...(on.includes('editor') ? { enable_editor_proofing: true } : {}), ...(on.includes('predict') ? { enable_text_prediction_v2: true } : {}) },
  ...(on.includes('spelling') ? { spellcheck: { use_spelling_service: true } } : {}) } : null;
const srv = await startServer();
let br = null;
try {
  br = await launch(key, { port: CDP[key], size: [760, 520], pos: [40, 40], prefs, flags: [`--log-net-log=${log}`, '--net-log-capture-mode=Everything', '--disable-quic', ...(lang ? [`--lang=${lang}`] : []), ...guard(key)] });
  const t = await page(br, `${ORIGIN}/m18.html`), s = await br.session(t);
  rec('case', { browser: br.version, on, languages: await br.ev(t, '__m.langs()') });
  await br.send('Emulation.setFocusEmulationEnabled', { enabled: true }, s).catch(() => {});
  await sleep(Number(arg('settle', 25)) * 1000);
  const t1 = Date.now();
  for (const id of ['f1', 'f2', 'f3']) {
    const [x, y] = await br.ev(t, `__m.rect('${id}')`);
    await click(br, t, x, y);
    await sleep(300);
    await br.send('Input.insertText', { text: `${MARK[id]} ` }, s);
    for (const ch of `${SENTENCE} `) {
      const k = ch === ' ' ? { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 } : { key: ch };
      await br.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, unmodifiedText: ch, ...k }, s);
      await br.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }, s);
      await sleep(35);
    }
    await sleep(4000);
  }
  rec('typed', await br.ev(t, '__m.values()'));
  await sleep(Number(arg('wait', 20)) * 1000);
  const t2 = Date.now();
  rec('browser closed', await closeOnly(br));
  await sleep(1000);
  const p = JSON.parse(fs.readFileSync(path.join(br.profile, 'Default', 'Preferences'), 'utf8'));
  rec('preferences at the end', { spellcheck: p.spellcheck ?? null, browser: Object.fromEntries(Object.entries(p.browser ?? {}).filter(([k]) => /spell|proof|predict/.test(k))), account: account(br.profile) });
  rec('log', `${Math.round(fs.statSync(log).size / 1e6)} MB`);
  rec('result', await analyse(log, t1, t2));
} catch (e) { rec('FAILED', e.stack ?? String(e)); } finally {
  const gone = br ? await br.quit() : true;
  if (!has('keep')) fs.rmSync(log, { force: true });
  await srv.close();
  rec('cleanup', `browser closed, profile removed: ${gone}; log ${has('keep') ? `kept: ${log}` : 'deleted'}`);
}
