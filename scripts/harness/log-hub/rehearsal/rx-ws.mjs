// The receiver stand-in's WebSocket binding after the upgrade (RFC 6455): masked client frames, fragmented messages
// put together, binary only, 65,535 bytes a message at most, Ping and Pong refused before message 1, a peer's
// half-close taken as a close. Used by rx.mjs: c gets sendRaw, closeRaw and ping; every message goes to handleUnit.

const EMPTY = Buffer.alloc(0);

export function wireWebSocket(socket, head, c, { closeConn, handleUnit, counts }) {
  const frame = (op, payload) => {
    const n = payload.length;
    const h = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
    return Buffer.concat([h, payload]);
  };
  c.sendRaw = (u) => socket.write(frame(2, u));
  c.closeRaw = (code) => {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(code >= 1000 && code < 5000 && ![1005, 1006, 1015].includes(code) ? code : 1000); // never sent on the wire (RFC 6455 §7.4.1)
    socket.end(frame(8, b));
    setTimeout(() => socket.destroy(), 1000).unref();
  };
  c.ping = () => socket.write(frame(9, EMPTY));
  socket.on('close', () => closeConn(c, 1006, 'socket closed'));
  socket.on('end', () => closeConn(c, 1006, 'the tab ended its side')); // HTTP sockets allow half-open: end is not close
  let buf = head && head.length ? Buffer.from(head) : EMPTY;
  let frag = null;
  const parse = () => {
    while (!c.closed && buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = b0 & 0x80;
      const op = b0 & 0x0f;
      if (b0 & 0x70 || !(b1 & 0x80)) return closeConn(c, 1002, 'RSV bits or an unmasked frame');
      let len = b1 & 0x7f;
      let at = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > 65535n) return closeConn(c, 1009, 'message over 65,535 bytes');
        len = Number(big);
        at = 10;
      }
      const control = op >= 8;
      if (control && (len > 125 || !fin)) return closeConn(c, 1002, 'bad control frame');
      if (!control && len + (frag ? frag.size : 0) > 65535) return closeConn(c, 1009, 'message over 65,535 bytes');
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4);
      const payload = Buffer.from(buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + len);
      c.lastIn = Date.now();
      const early = c.phase === 'hs1';
      if (op === 8) return closeConn(c, payload.length >= 2 ? payload.readUInt16BE(0) : 1005, 'close frame from the tab');
      if (op === 9) {
        if (early) return closeConn(c, 1008, 'Ping before message 1');
        socket.write(frame(10, payload));
        continue;
      }
      if (op === 10) {
        if (early) return closeConn(c, 1008, 'Pong before message 1');
        continue;
      }
      let msg = null;
      if (op === 0) {
        if (!frag) return closeConn(c, 1002, 'continuation without a start');
        if (frag.parts.length >= 64) return closeConn(c, 1009, 'more than 64 fragments');
        frag.parts.push(payload);
        frag.size += len;
        if (fin) {
          msg = { op: frag.op, data: Buffer.concat(frag.parts) };
          frag = null;
          counts.fragmented = (counts.fragmented || 0) + 1;
        }
      } else if (op === 1 || op === 2) {
        if (frag) return closeConn(c, 1002, 'new message inside a fragmented one');
        if (!fin) frag = { op, parts: [payload], size: len };
        else msg = { op, data: payload };
      } else return closeConn(c, 1002, 'opcode ' + op);
      if (msg) {
        if (msg.op === 1) return closeConn(c, 4400, 'text message');
        handleUnit(c, msg.data);
      }
    }
  };
  socket.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    parse();
  });
  parse();
}
