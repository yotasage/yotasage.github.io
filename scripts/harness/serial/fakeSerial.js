// A fake Web Serial (`navigator.serial`) whose ports are the simulated devices of lib/serial/devices, for the serial
// monitor's harness; never part of the site. It runs in a window (`Navigator.prototype.serial`) and in a dedicated
// worker (`WorkerNavigator.prototype.serial`): lib.mjs puts it in the page by an init script and in the worker by
// prefixing the worker's script (init scripts do not reach workers). It expects `globalThis.__serialDevices` (the
// compiled devices, lib.mjs bundles them) and `globalThis.__fakeSerialConfig` ({ ports: [{ device, seed?, granted?,
// plugged?, persistent?, usb?, inputSignals?, overrunBytes? }] }).
//
// What it copies from Chromium (docs/serial-monitor/research-platform.md §1): `open()` checks its options as Blink
// does (TypeError), `InvalidStateError` when open or closed, `NetworkError` when the port is busy or gone; DTR and RTS
// go on during `open()`; reads come in chunks of at most `bufferSize`; the recoverable errors (Break, Framing,
// Parity, BufferOverrun, Unknown) error the current `readable` and the next access gives a new one; `NetworkError`
// ("The device has been lost.") leaves `readable` null until closed and opened again; `close()` refuses a locked
// stream; `connect` and `disconnect` fire on the port and on `navigator.serial` (target: the port) for granted ports;
// a replugged device is a new `SerialPort` (and loses an ephemeral grant); `getInfo()` gives the USB IDs only.
//
// Page and worker share one state: the window is the hub (grants, plug state, which realm has a port open) and a
// worker asks it over a BroadcastChannel; a device runs in the realm that opened its port, under the real clock.
//
// Control, in either realm, as `globalThis.__fakeSerial`: unplug(slot, seconds?), replug(slot), inject(slot, kind),
// grant(slot), state(), choose(slot | null | undefined) for the next requestPort, notes(slot), received(slot) and
// clearReceived(slot) (the device's receive times, S4a), opened(slot) (the baud rate of each open, hub only).
(function () {
  'use strict';
  const G = globalThis;
  if (G.__fakeSerial) return;
  const D = G.__serialDevices;
  if (!D) throw new Error('fakeSerial: the devices bundle is missing');
  const cfg = G.__fakeSerialConfig || {};
  const isWindow = typeof Window !== 'undefined' && G instanceof Window;
  const isDedicatedWorker = typeof DedicatedWorkerGlobalScope !== 'undefined' && G instanceof DedicatedWorkerGlobalScope;
  if (!isWindow && !isDedicatedWorker) return;
  let isHub = false;
  try {
    isHub = isWindow && G.top === G;
  } catch {
    isHub = false;
  }
  const realm = `${isWindow ? 'page' : 'worker'}-${Math.random().toString(36).slice(2, 10)}`;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('__fakeSerial') : null;
  const clock = D.realClock();
  const MAX_BUFFER = 16 * 1024 * 1024;
  const RECOVERABLE = {
    BreakError: 'Break received',
    FramingError: 'Framing error',
    ParityError: 'Parity error',
    BufferOverrunError: 'Buffer overrun',
    UnknownError: 'An unknown error occurred.',
  };

  /** S6b: chunks given to the reader, [at (epoch ms), text, …] per slot, kept by the hub (at most 20 000 chunks). */
  const sent = new Map();
  const keepSent = (slot, at, text) => {
    const a = sent.get(slot) ?? [];
    if (a.length < 40000) a.push(at, text);
    sent.set(slot, a);
  };
  const sentDecoder = new TextDecoder();
  function sentNote(slot, at, bytes) {
    const text = sentDecoder.decode(bytes.subarray(0, 400));
    if (isHub) keepSent(slot, at, text);
    else post({ t: 'sent', slot, at, text });
  }

  const portConfigs = cfg.ports || D.DEVICES.map((d) => ({ device: d.id }));
  const slots = portConfigs.map((p, index) => {
    const device = D.deviceById(p.device);
    if (!device) throw new Error(`fakeSerial: no device ${p.device}`);
    return {
      index,
      device,
      seed: p.seed ?? device.seed,
      usb: p.usb ?? device.usb,
      persistent: p.persistent !== false,
      inputSignals: { dataCarrierDetect: false, clearToSend: false, ringIndicator: false, dataSetReady: false, ...p.inputSignals },
      overrunBytes: p.overrunBytes ?? 64 * 1024 * 1024,
      // S6b: the device's time runs at this factor of real time (soak.mjs: the fire hose at a tenth, 100 kB/s)
      clockScale: p.clockScale > 0 ? p.clockScale : 1,
      // Mirrored from the hub in a worker:
      gen: 0,
      plugged: p.plugged !== false,
      granted: !!p.granted,
      busy: null,
    };
  });

  const typeError = (message) => new TypeError(`Failed to execute 'open' on 'SerialPort': ${message}`);
  const domError = (message, name) => new DOMException(message, name);

  // --- events ----------------------------------------------------------------------------------------------------
  function connectionEvent(type, port) {
    const e = new Event(type, { bubbles: true });
    Object.defineProperty(e, 'target', { value: port, enumerable: true });
    Object.defineProperty(e, 'port', { value: port, enumerable: true });
    return e;
  }

  function withHandlers(target) {
    for (const type of ['connect', 'disconnect']) {
      let handler = null;
      Object.defineProperty(target, `on${type}`, {
        get: () => handler,
        set(fn) {
          if (handler) target.removeEventListener(type, handler);
          handler = typeof fn === 'function' ? fn : null;
          if (handler) target.addEventListener(type, handler);
        },
      });
    }
  }

  // --- ports -----------------------------------------------------------------------------------------------------
  const ports = new Map(); // `${slot}:${gen}` -> FakeSerialPort

  class FakeSerialPort extends EventTarget {
    constructor(slot, gen) {
      super();
      this._slot = slot;
      this._gen = gen;
      this._open = false;
      this._lost = false;
      this._runner = null;
      this._readable = null;
      this._rc = null;
      this._queued = 0;
      this._pending = [];
      this._writable = null;
      this._bufferSize = 255;
      this._notes = [];
      this._rx = []; // the device's receive log: time (performance.now), bytes, … (S4a's pacing check)
      withHandlers(this);
    }

    get connected() {
      const s = slots[this._slot];
      return s.plugged && s.gen === this._gen;
    }

    getInfo() {
      const u = slots[this._slot].usb;
      return { usbVendorId: u.vendorId, usbProductId: u.productId };
    }

    async open(options) {
      if (options === undefined || options === null || typeof options !== 'object') throw typeError("parameter 1 is not of type 'SerialOptions'.");
      const baud = options.baudRate;
      if (baud === undefined) throw typeError("Failed to read the 'baudRate' property from 'SerialOptions': Required member is undefined.");
      const b = Number(baud);
      if (!Number.isFinite(b) || b < 0 || b > 4294967295) throw typeError("Value is outside the 'unsigned long' value range.");
      if (Math.trunc(b) === 0) throw typeError('Requested baud rate must be greater than zero.');
      const dataBits = options.dataBits ?? 8;
      if (dataBits !== 7 && dataBits !== 8) throw typeError('Requested number of data bits must be 7 or 8.');
      const stopBits = options.stopBits ?? 1;
      if (stopBits !== 1 && stopBits !== 2) throw typeError('Requested number of stop bits must be 1 or 2.');
      const parity = options.parity ?? 'none';
      if (!['none', 'even', 'odd'].includes(parity)) throw typeError(`The provided value '${parity}' is not a valid enum value of type ParityType.`);
      const flow = options.flowControl ?? 'none';
      if (!['none', 'hardware'].includes(flow)) throw typeError(`The provided value '${flow}' is not a valid enum value of type FlowControlType.`);
      const bufferSize = options.bufferSize ?? 255;
      if (!(bufferSize >= 1 && bufferSize <= MAX_BUFFER)) throw typeError('Requested buffer size is out of range.');
      if (this._open) throw domError('The port is already open.', 'InvalidStateError');
      if (!this.connected) throw domError('Failed to open serial port.', 'NetworkError');
      const ok = await acquire(this._slot, this._gen, Math.trunc(b));
      if (!ok) throw domError('Failed to open serial port.', 'NetworkError');
      this._open = true;
      this._lost = false;
      this._bufferSize = Math.trunc(bufferSize);
      this._options = { baudRate: Math.trunc(b), dataBits, stopBits, parity, flowControl: flow, bufferSize: this._bufferSize };
      this._pending = [];
      this._queued = 0;
      const slot = slots[this._slot];
      const k = slot.clockScale;
      this._runner = D.run(slot.device.program, {
        clock: k === 1 ? clock : { now: () => clock.now() * k, timer: (delay, fn) => clock.timer(delay / k, fn) },
        seed: slot.seed + this._gen,
        lineEnd: slot.device.lineEnd,
        output: (bytes) => this._out(bytes),
        note: (text) => this._notes.push(text),
        event: (e) => {
          if (e.kind === 'unplug') control.unplug(this._slot, e.seconds);
        },
      });
      // Chromium raises DTR and RTS while opening (research-platform §1).
      this._runner.setSignals({ dtr: true, rts: true });
    }

    get readable() {
      if (!this._open || this._lost) return null;
      if (this._readable === null) this._makeReadable();
      return this._readable;
    }

    get writable() {
      if (!this._open || this._lost) return null;
      if (this._writable === null) this._makeWritable();
      return this._writable;
    }

    async setSignals(signals) {
      if (signals === null || typeof signals !== 'object') throw new TypeError("Failed to execute 'setSignals' on 'SerialPort': parameter 1 is not of type 'SerialOutputSignals'.");
      const next = {};
      if (signals.dataTerminalReady !== undefined) next.dtr = !!signals.dataTerminalReady;
      if (signals.requestToSend !== undefined) next.rts = !!signals.requestToSend;
      if (signals.break !== undefined) next.break = !!signals.break;
      if (Object.keys(next).length === 0) throw new TypeError("Failed to execute 'setSignals' on 'SerialPort': Signals dictionary is empty.");
      if (!this._open) throw domError('The port is closed.', 'InvalidStateError');
      if (this._lost) throw domError('The device has been lost.', 'NetworkError');
      this._runner.setSignals(next);
    }

    async getSignals() {
      if (!this._open) throw domError('The port is closed.', 'InvalidStateError');
      if (this._lost) throw domError('The device has been lost.', 'NetworkError');
      return { ...slots[this._slot].inputSignals };
    }

    async close() {
      if (!this._open) throw domError('The port is already closed.', 'InvalidStateError');
      if (!this._lost) {
        if (this._readable && this._readable.locked) throw new TypeError("Failed to execute 'close' on 'SerialPort': Cannot cancel a locked stream");
        if (this._writable && this._writable.locked) throw new TypeError("Failed to execute 'close' on 'SerialPort': Cannot abort a locked stream");
      }
      this._shut();
      release(this._slot);
    }

    async forget() {
      if (this._open) await this.close().catch(() => {});
      control.forget(this._slot);
    }

    // Internal ----------------------------------------------------------------------------------------------------
    _shut() {
      if (this._runner) this._runner.stop();
      this._runner = null;
      try {
        if (this._rc) this._rc.close();
      } catch {}
      try {
        if (this._wc) this._wc.error(domError('The port is closed.', 'InvalidStateError'));
      } catch {}
      this._rc = null;
      this._wc = null;
      this._readable = null;
      this._writable = null;
      this._pending = [];
      this._queued = 0;
      this._open = false;
    }

    _makeReadable() {
      const port = this;
      let controller = null;
      const stream = new ReadableStream(
        {
          start(c) {
            controller = c;
            port._rc = c;
            const pending = port._pending;
            port._pending = [];
            port._queued = 0;
            for (const chunk of pending) port._enqueue(chunk);
          },
          cancel() {
            if (port._rc === controller) {
              port._rc = null;
              port._readable = null;
            }
          },
        },
        { highWaterMark: 0, size: (chunk) => chunk.byteLength },
      );
      this._readable = stream;
    }

    _makeWritable() {
      const port = this;
      let controller = null;
      this._writable = new WritableStream(
        {
          start(c) {
            controller = c;
            port._wc = c;
          },
          write(chunk) {
            let bytes;
            if (chunk instanceof ArrayBuffer) bytes = new Uint8Array(chunk.slice(0));
            else if (ArrayBuffer.isView(chunk)) bytes = new Uint8Array(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength));
            else throw new TypeError("Failed to execute 'write' on 'UnderlyingSinkBase': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'.");
            if (port._lost || !port._runner) throw domError('The device has been lost.', 'NetworkError');
            if (port._rx.length < 200000) port._rx.push(performance.now(), bytes.length);
            port._runner.input(bytes);
          },
          close() {
            if (port._wc === controller) {
              port._wc = null;
              port._writable = null;
            }
          },
          abort() {
            if (port._wc === controller) {
              port._wc = null;
              port._writable = null;
            }
          },
        },
        { highWaterMark: 1 },
      );
    }

    // Splits the device's bytes into chunks of at most bufferSize, as the Mojo pipe does.
    _enqueue(bytes) {
      const size = this._bufferSize;
      for (let at = 0; at < bytes.length; at += size) {
        const piece = at === 0 && bytes.length <= size ? bytes : bytes.slice(at, at + size);
        this._rc.enqueue(piece);
        this._queued += piece.length;
      }
    }

    _out(bytes) {
      if (!this._open || this._lost) return;
      const slot = slots[this._slot];
      // S6b (B-TIME): with `sentLog` the time each chunk is given to the reader goes to the hub (control.sent).
      if (cfg.sentLog) sentNote(this._slot, performance.timeOrigin + performance.now(), bytes);
      if (this._rc) {
        // -desiredSize is the bytes waiting unread (the size strategy counts bytes, highWaterMark 0).
        if (this._rc.desiredSize !== null && -this._rc.desiredSize > slot.overrunBytes) {
          this._inject('BufferOverrunError');
          return;
        }
        this._enqueue(bytes);
      } else {
        this._queued += bytes.length;
        if (this._queued > slot.overrunBytes) {
          this._pending = [];
          this._queued = 0;
          return;
        }
        this._pending.push(bytes);
      }
    }

    // A receive error on this realm's open port.
    _inject(kind) {
      if (!this._open || this._lost) return;
      if (kind === 'NetworkError') {
        this._lose();
        return;
      }
      const message = RECOVERABLE[kind];
      if (!message) throw new Error(`fakeSerial: unknown error kind ${kind}`);
      const rc = this._rc;
      this._rc = null;
      this._readable = null;
      if (rc) {
        try {
          rc.error(domError(message, kind));
        } catch {}
      }
    }

    // The device is gone (unplugged, or a NetworkError): fatal until closed and opened again.
    _lose() {
      if (!this._open || this._lost) return;
      this._lost = true;
      if (this._runner) this._runner.stop();
      this._runner = null;
      const lost = domError('The device has been lost.', 'NetworkError');
      try {
        if (this._rc) this._rc.error(lost);
      } catch {}
      try {
        if (this._wc) this._wc.error(lost);
      } catch {}
      this._rc = null;
      this._wc = null;
      this._readable = null;
      this._writable = null;
      this._pending = [];
    }
  }

  function portFor(slotIndex, gen = slots[slotIndex].gen) {
    const key = `${slotIndex}:${gen}`;
    let port = ports.get(key);
    if (!port) {
      port = new FakeSerialPort(slotIndex, gen);
      ports.set(key, port);
    }
    return port;
  }

  // --- navigator.serial --------------------------------------------------------------------------------------------
  class FakeSerial extends EventTarget {
    constructor() {
      super();
      withHandlers(this);
    }

    async getPorts() {
      await sync();
      return slots.filter((s) => s.plugged && s.granted).map((s) => portFor(s.index));
    }
  }

  if (isWindow) {
    FakeSerial.prototype.requestPort = async function requestPort(options) {
      const filters = (options && options.filters) || [];
      for (const f of filters) {
        if (f.usbVendorId === undefined && f.usbProductId === undefined && f.bluetoothServiceClassId === undefined)
          throw new TypeError("Failed to execute 'requestPort' on 'Serial': A filter must provide a property to filter by.");
        if (f.usbProductId !== undefined && f.usbVendorId === undefined)
          throw new TypeError("Failed to execute 'requestPort' on 'Serial': A filter containing a usbProductId must also specify a usbVendorId.");
      }
      const matches = (s) =>
        s.plugged &&
        (filters.length === 0 ||
          filters.some((f) => (f.usbVendorId === undefined || f.usbVendorId === s.usb.vendorId) && (f.usbProductId === undefined || f.usbProductId === s.usb.productId)));
      let slot;
      if (nextChoice === null) slot = undefined;
      else if (typeof nextChoice === 'number') slot = matches(slots[nextChoice]) ? slots[nextChoice] : undefined;
      else slot = slots.find(matches);
      nextChoice = undefined;
      if (!slot) throw domError('No port selected by the user.', 'NotFoundError');
      control.grant(slot.index);
      return portFor(slot.index);
    };
  }

  const serial = new FakeSerial();
  const proto = isWindow ? Navigator.prototype : WorkerNavigator.prototype;
  Object.defineProperty(proto, 'serial', { configurable: true, enumerable: true, get: () => serial });

  // --- shared state: the hub and its clients -----------------------------------------------------------------------
  let nextChoice; // requestPort's pick: a slot, null (cancel) or undefined (the first match)
  let seq = 0;
  const waiting = new Map();
  const post = (msg) => channel && channel.postMessage({ ...msg, from: realm });
  const snapshot = () => slots.map((s) => ({ gen: s.gen, plugged: s.plugged, granted: s.granted, busy: s.busy }));
  const applySnapshot = (list) =>
    list.forEach((x, i) => {
      Object.assign(slots[i], x);
    });

  function ask(msg, timeoutMs = 1000) {
    if (!channel) return Promise.resolve(null);
    const id = `${realm}:${++seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve(null);
      }, timeoutMs);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        waiting.delete(id);
        resolve(reply);
      });
      post({ ...msg, id });
    });
  }

  async function sync() {
    if (isHub) return;
    const reply = await ask({ t: 'query' });
    if (reply) applySnapshot(reply.slots);
  }

  /** BL669: the baud rate of every open the hub let through, per slot, in order (control.opened). */
  const openedAt = new Map();
  function hubAcquire(slotIndex, gen, who, baud) {
    const s = slots[slotIndex];
    if (!s.plugged || s.gen !== gen || (s.busy !== null && s.busy !== who)) return false;
    s.busy = who;
    if (!openedAt.has(slotIndex)) openedAt.set(slotIndex, []);
    openedAt.get(slotIndex).push(baud);
    return true;
  }

  async function acquire(slotIndex, gen, baud) {
    if (isHub) return hubAcquire(slotIndex, gen, realm, baud);
    const reply = await ask({ t: 'acquire', slot: slotIndex, gen, baud });
    if (reply === null) return hubAcquire(slotIndex, gen, realm, baud); // no hub: this realm alone
    applySnapshot(reply.slots);
    return reply.ok;
  }

  function release(slotIndex) {
    if (isHub) {
      if (slots[slotIndex].busy === realm) slots[slotIndex].busy = null;
    } else post({ t: 'release', slot: slotIndex });
  }

  // What every realm does when the hub reports a change.
  function onUnplug(slotIndex, gen) {
    const s = slots[slotIndex];
    s.plugged = false;
    s.busy = null;
    const port = ports.get(`${slotIndex}:${gen}`);
    if (port) port._lose();
    if (s.granted) {
      const p = port || portFor(slotIndex, gen);
      p.dispatchEvent(connectionEvent('disconnect', p));
      serial.dispatchEvent(connectionEvent('disconnect', p));
    }
  }

  function onReplug(slotIndex, gen, granted) {
    const s = slots[slotIndex];
    s.gen = gen;
    s.plugged = true;
    s.granted = granted;
    s.busy = null;
    if (granted) {
      const p = portFor(slotIndex, gen);
      p.dispatchEvent(connectionEvent('connect', p));
      serial.dispatchEvent(connectionEvent('connect', p));
    }
  }

  function onInject(slotIndex, kind) {
    const port = ports.get(`${slotIndex}:${slots[slotIndex].gen}`);
    if (port && port._open) port._inject(kind);
  }

  const replugTimers = new Map();

  // The hub's operations; a worker forwards them.
  const hub = {
    unplug(slotIndex, seconds) {
      const s = slots[slotIndex];
      if (!s.plugged) return;
      const gen = s.gen;
      post({ t: 'unplug', slot: slotIndex, gen });
      onUnplug(slotIndex, gen);
      if (seconds !== undefined && seconds !== null) {
        clearTimeout(replugTimers.get(slotIndex));
        replugTimers.set(slotIndex, setTimeout(() => hub.replug(slotIndex), seconds * 1000));
      }
    },
    replug(slotIndex) {
      const s = slots[slotIndex];
      if (s.plugged) return;
      clearTimeout(replugTimers.get(slotIndex));
      const gen = s.gen + 1;
      const granted = s.granted && s.persistent;
      post({ t: 'replug', slot: slotIndex, gen, granted });
      onReplug(slotIndex, gen, granted);
    },
    inject(slotIndex, kind) {
      post({ t: 'inject', slot: slotIndex, kind });
      onInject(slotIndex, kind);
    },
    grant(slotIndex) {
      slots[slotIndex].granted = true;
      post({ t: 'state', slots: snapshot() });
    },
    forget(slotIndex) {
      slots[slotIndex].granted = false;
      post({ t: 'state', slots: snapshot() });
    },
  };

  const control = {
    realm,
    isHub,
    unplug: (slotIndex, seconds) => (isHub ? hub.unplug(slotIndex, seconds) : post({ t: 'ctl', op: 'unplug', args: [slotIndex, seconds] })),
    replug: (slotIndex) => (isHub ? hub.replug(slotIndex) : post({ t: 'ctl', op: 'replug', args: [slotIndex] })),
    inject: (slotIndex, kind) => (isHub ? hub.inject(slotIndex, kind) : post({ t: 'ctl', op: 'inject', args: [slotIndex, kind] })),
    grant: (slotIndex) => (isHub ? hub.grant(slotIndex) : post({ t: 'ctl', op: 'grant', args: [slotIndex] })),
    forget: (slotIndex) => (isHub ? hub.forget(slotIndex) : post({ t: 'ctl', op: 'forget', args: [slotIndex] })),
    choose(slotIndex) {
      nextChoice = slotIndex;
    },
    async state() {
      await sync();
      return slots.map((s) => ({ slot: s.index, device: s.device.id, usb: { ...s.usb }, gen: s.gen, plugged: s.plugged, granted: s.granted, busy: s.busy }));
    },
    /** What this realm's open port of the slot received: [time, bytes, time, bytes, …] (performance.now). */
    received: (slotIndex) => {
      const port = ports.get(`${slotIndex}:${slots[slotIndex].gen}`);
      return port ? port._rx.slice() : [];
    },
    clearReceived: (slotIndex) => {
      const port = ports.get(`${slotIndex}:${slots[slotIndex].gen}`);
      if (port) port._rx.length = 0;
    },
    /** S6b: the chunks the slot's port gave its reader with `sentLog`: [at (epoch ms), text, …] (hub only). */
    sent: (slotIndex) => (sent.get(slotIndex) ?? []).slice(),
    /** BL669: the baud rate of each open of the slot's ports so far, in order (hub only). */
    opened: (slotIndex) => (openedAt.get(slotIndex) ?? []).slice(),
    notes: (slotIndex) => {
      const port = ports.get(`${slotIndex}:${slots[slotIndex].gen}`);
      return port ? [...port._notes] : [];
    },
    devices: D,
  };

  if (channel) {
    channel.onmessage = ({ data: m }) => {
      if (!m || m.from === realm) return;
      if (m.id && waiting.has(m.id) && m.t === 'reply') {
        waiting.get(m.id)(m);
        return;
      }
      switch (m.t) {
        case 'unplug':
          if (!isHub) onUnplug(m.slot, m.gen);
          return;
        case 'replug':
          if (!isHub) onReplug(m.slot, m.gen, m.granted);
          return;
        case 'inject':
          if (!isHub) onInject(m.slot, m.kind);
          return;
        case 'state':
          if (!isHub) applySnapshot(m.slots);
          return;
      }
      if (!isHub) return;
      switch (m.t) {
        case 'query':
          post({ t: 'reply', id: m.id, slots: snapshot() });
          return;
        case 'acquire': {
          const ok = hubAcquire(m.slot, m.gen, m.from, m.baud);
          post({ t: 'reply', id: m.id, ok, slots: snapshot() });
          return;
        }
        case 'sent':
          keepSent(m.slot, m.at, m.text);
          return;
        case 'release':
          if (slots[m.slot].busy === m.from) slots[m.slot].busy = null;
          return;
        case 'ctl':
          if (typeof hub[m.op] === 'function') hub[m.op](...m.args);
          return;
      }
    };
  }

  G.__fakeSerial = control;
})();
