// Measurement kit M11/M12: a small echo server. Plain HTTP + ws on one port, HTTPS + wss on the next, both on every
// address of this PC (0.0.0.0), with a self-signed certificate made by openssl for the names the cases use. Every TCP
// connection, TLS failure, HTTP request and WebSocket upgrade is logged with the path, so the driver can tell "the
// browser never tried" from "it tried and the TLS or upgrade failed" from "it connected". Node built-ins only.
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const NAMES = ['localhost', '192-168-51-12.nip.io', 'holo.tail1fe6e6.ts.net'];
export const IPS = ['127.0.0.1', '192.168.51.12', '192.168.51.231', '100.91.110.78'];

/** A throwaway key and self-signed certificate (one day) in a temp folder: { dir, key, cert }. */
export function makeCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-m11-cert-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  const san = [...NAMES.map((n) => `DNS:${n}`), ...IPS.map((i) => `IP:${i}`)].join(',');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
    '-subj', '/CN=lh-m11-test', '-addext', `subjectAltName=${san}`], { stdio: 'ignore', windowsHide: true });
  return { dir, key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

/** Answers a WebSocket upgrade by hand (RFC 6455) and sends one text frame "hello <path>". */
function upgrade(req, sock) {
  const k = req.headers['sec-websocket-key'];
  if (!k) { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
  const acc = crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const msg = Buffer.from(`hello ${req.url}`);
  sock.write(Buffer.concat([Buffer.from([0x81, msg.length]), msg]));
  sock.on('data', (d) => { if ((d[0] & 0x0f) === 8) { try { sock.end(Buffer.from([0x88, 0])); } catch {} } });
  sock.on('error', () => {});
}

/** Starts both servers. `log` collects { t, port, kind: 'tcp'|'tls-error'|'http'|'upgrade', remote, host, path, origin, extra }. */
export async function startServer({ port = 8811, cert }) {
  const log = [];
  const note = (port, kind, remote, req, extra) => log.push({ t: Date.now(), port, kind, remote, host: req?.headers.host ?? null, path: req?.url ?? null, origin: req?.headers.origin ?? null, extra: extra ?? null });
  const handler = (p) => (req, res) => {
    note(p, 'http', req.socket.remoteAddress, req, req.headers['access-control-request-private-network'] ? 'pna-preflight' : req.method);
    res.writeHead(req.method === 'OPTIONS' ? 204 : 200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*',
      'access-control-allow-private-network': 'true', 'access-control-allow-methods': 'GET', 'cache-control': 'no-store' });
    res.end(req.method === 'OPTIONS' ? '' : `ok ${req.url}`);
  };
  const plain = http.createServer(handler(port));
  const secure = https.createServer({ key: cert.key, cert: cert.cert }, handler(port + 1));
  for (const [srv, p] of [[plain, port], [secure, port + 1]]) {
    srv.on('upgrade', (req, sock) => { note(p, 'upgrade', sock.remoteAddress, req); upgrade(req, sock); });
    srv.on('connection', (s) => note(p, 'tcp', s.remoteAddress));
    srv.on('tlsClientError', (e, s) => note(p, 'tls-error', s?.remoteAddress ?? null, null, e.code ?? e.message));
    await new Promise((res, rej) => { srv.once('error', rej); srv.listen(p, '0.0.0.0', res); });
  }
  return { log, close: () => { plain.closeAllConnections?.(); secure.closeAllConnections?.(); plain.close(); secure.close(); } };
}
