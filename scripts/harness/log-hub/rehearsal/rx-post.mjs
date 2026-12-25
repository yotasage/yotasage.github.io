// The receiver stand-in's POST binding (D87's reserved appendix as built; rules in README.md "POST binding").
// Request: chan (16) | seq (u32) | units; reply: flags (bit 0 closed) | code (u16) | units; a unit is a u16 length
// and one WebSocket message's bytes. One request in flight per channel, a one-entry reply cache for retries, polls
// held until there is something to say. Bodies are capped before they are read (per sender and in all), refused
// handshakes are not kept, and the number of channels is capped. Used by rx.mjs.

const replyBytes = (res, buf) => res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }).end(buf);
const closedBytes = (code) => Buffer.from([1, code >> 8, code & 255]);

export function makePost({ allow, makeRoom, newConn, closeConn, handleUnit, counts: C, holdMs, maxPost = 1024 * 1024, maxChannels = 64, maxBodies = 16 * 1024 * 1024, maxBodiesPerSender = 4 * 1024 * 1024 }) {
  const channels = new Map(); // chan hex -> { conn, lastSeq, lastReply, waiters, outbox, closedCode, holding, holdTimer }
  let bodies = 0;
  const bodiesOf = new Map();

  function encodeReply(ch) {
    const units = ch.outbox.splice(0);
    let n = 3;
    for (const u of units) n += 2 + u.length;
    const out = Buffer.alloc(n);
    out[0] = ch.closedCode !== null ? 1 : 0;
    out.writeUInt16BE(ch.closedCode ?? 0, 1);
    let at = 3;
    for (const u of units) {
      out.writeUInt16BE(u.length, at);
      u.copy(out, at + 2);
      at += 2 + u.length;
    }
    return out;
  }
  function answer(ch) {
    if (!ch.waiters) return;
    clearTimeout(ch.holdTimer);
    const buf = encodeReply(ch);
    ch.lastReply = buf;
    for (const res of ch.waiters) replyBytes(res, buf);
    ch.waiters = null;
  }
  function pruneClosed() {
    for (const [k, ch] of channels) {
      if (channels.size < maxChannels) return;
      if (ch.closedCode !== null && !ch.waiters) channels.delete(k);
    }
  }

  function onPost(res, sender, host, body) {
    const chan = body.subarray(0, 16).toString('hex');
    const seq = body.readUInt32BE(16);
    const units = [];
    for (let at = 20; at < body.length; ) {
      if (at + 2 > body.length) return void res.writeHead(400).end();
      const n = body.readUInt16BE(at);
      if (at + 2 + n > body.length || units.length >= 64) return void res.writeHead(400).end();
      units.push(Buffer.from(body.subarray(at + 2, at + 2 + n)));
      at += 2 + n;
    }
    let ch = channels.get(chan);
    if (!ch) {
      if (seq !== 0) {
        // no such channel (the receiver restarted, or dropped it): open a new one
        if (!allow(sender, 'nochan', 20)) return void res.writeHead(429, { 'retry-after': '1' }).end();
        return replyBytes(res, closedBytes(1001));
      }
      if (!allow(sender, 'open', 20)) return void res.writeHead(429, { 'retry-after': '1' }).end();
      if (units.length !== 1) return replyBytes(res, closedBytes(4400));
      pruneClosed();
      if (channels.size >= maxChannels || !makeRoom(sender)) return replyBytes(res, closedBytes(4429));
      const c = newConn('post', sender, host);
      ch = { conn: c, lastSeq: -1, lastReply: null, waiters: null, outbox: [], closedCode: null, holding: false };
      channels.set(chan, ch);
      const self = ch;
      c.sendRaw = (u) => {
        self.outbox.push(u);
        if (self.waiters && self.holding) answer(self);
      };
      c.closeRaw = (code) => {
        self.closedCode = code;
        if (self.waiters && self.holding) answer(self);
        setTimeout(() => { if (channels.get(chan) === self) channels.delete(chan); }, 60000).unref(); // kept for retries
      };
    } else if (!allow(sender, 'auth', 400)) return void res.writeHead(429, { 'retry-after': '1' }).end();
    ch.conn.lastIn = Date.now();
    if (seq === ch.lastSeq) {
      C.cacheHits++;
      if (ch.waiters) ch.waiters.push(res);
      else replyBytes(res, ch.lastReply);
      return;
    }
    if (seq !== ch.lastSeq + 1) {
      closeConn(ch.conn, 4400, 'POST seq out of order');
      return replyBytes(res, closedBytes(4400));
    }
    ch.lastSeq = seq;
    ch.waiters = [res];
    ch.holding = false;
    if (ch.closedCode === null) for (const u of units) handleUnit(ch.conn, u);
    if (seq === 0 && ch.closedCode !== null) channels.delete(chan); // a refused handshake is not kept
    if (ch.outbox.length || ch.closedCode !== null || units.length) return answer(ch);
    ch.holding = true; // a poll: held until the receiver has something to say, holdMs at most
    ch.holdTimer = setTimeout(() => answer(ch), holdMs);
  }

  // The request after the guards: a Content-Length (an integer, 20 bytes to maxPost) or a chunked body (capped
  // while it is read: a proxy may turn HTTP/2 into chunked HTTP/1.1), a per-sender rate before the body, and the
  // bytes of bodies being read capped per sender and in all.
  function handle(req, res, sender) {
    const cl = req.headers['content-length'];
    let len = null;
    if (cl !== undefined) {
      len = Number(cl);
      if (!Number.isInteger(len) || len < 20) return void res.writeHead(400).end();
      if (len > maxPost) return void res.writeHead(413).end();
    } else if (!/chunked/i.test(String(req.headers['transfer-encoding'] || ''))) return void res.writeHead(411).end();
    if (!allow(sender, 'post', 500)) return void res.writeHead(429, { 'retry-after': '1' }).end();
    const want = len ?? maxPost;
    if (bodies + want > maxBodies || (bodiesOf.get(sender) || 0) + want > maxBodiesPerSender) return void res.writeHead(503, { 'retry-after': '1' }).end();
    bodies += want;
    bodiesOf.set(sender, (bodiesOf.get(sender) || 0) + want);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      bodies -= want;
      const left = bodiesOf.get(sender) - want;
      if (left > 0) bodiesOf.set(sender, left);
      else bodiesOf.delete(sender);
    };
    const chunks = [];
    let got = 0;
    const timer = setTimeout(() => {
      release();
      if (!res.headersSent) res.writeHead(408).end();
      req.destroy();
    }, 15000);
    const fail = () => {
      clearTimeout(timer);
      release();
    };
    req.on('data', (d) => {
      got += d.length;
      if (got > want) {
        fail();
        if (!res.headersSent) res.writeHead(413).end();
        req.destroy();
      } else chunks.push(d);
    });
    req.on('error', fail);
    req.on('aborted', fail);
    req.on('close', fail);
    req.on('end', () => {
      fail();
      if ((len !== null && got !== len) || got < 20) return void (res.headersSent || res.writeHead(400).end());
      onPost(res, sender, req.headers.host, Buffer.concat(chunks));
    });
  }

  return { handle, channels };
}
