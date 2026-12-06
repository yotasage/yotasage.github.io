/**
 * Client-side Digital Protocol Decoders (SPI, I2C, UART, CAN) and
 * Analog-to-Digital Schmitt-trigger hysteresis comparator slicer.
 */

import { DigitalTrack } from '../waveforms/types';

export interface DecodedFrame {
  tStart: number;
  tEnd: number;
  label: string;
  kind: 'addr' | 'data' | 'control' | 'error';
  /** The frame's byte (UART, SPI, I2C; the address byte with its R/W bit on an I2C address frame). */
  byte?: number;
  /** I2C: the 7-bit address of the transfer and its direction (also on its data frames); `ack` the ninth bit. */
  addr?: number;
  rw?: 'R' | 'W';
  ack?: boolean;
  /** I2C: the address byte of a transfer (kind 'addr', or 'error' when refused). */
  addrFrame?: boolean;
  /** CAN: the identifier (29 bits when `ext`), remote frame, data bytes and data length code. */
  id?: number;
  ext?: boolean;
  rtr?: boolean;
  data?: number[];
  dlc?: number;
  /** Errors and notes in the frame: FE (UART stop bit low), CRC, STUFF, FORM, NOACK (CAN). */
  flags?: string[];
}

/** Convert an analog waveform into a 1-bit digital track using hysteresis thresholding. */
export function sliceAnalogToDigital(
  x: Float64Array,
  y: Float64Array,
  threshold?: number,
  hysteresisRatio = 0.08
): DigitalTrack {
  const n = Math.min(x.length, y.length);
  if (n === 0) {
    return { times: new Float64Array(0), values: [], width: 1, radix: 'bin', scope: 'sliced' };
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const mid = threshold ?? 0.5 * (lo + hi);
  const hyst = Math.max(0, Math.abs(hi - lo) * hysteresisRatio * 0.5);
  const hiThresh = mid + hyst;
  const loThresh = mid - hyst;

  const times: number[] = [];
  const vals: string[] = [];
  let state: '0' | '1' = y[0] >= mid ? '1' : '0';
  times.push(x[0]);
  vals.push(state);

  for (let i = 1; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (state === '0' && v >= hiThresh) {
      state = '1';
      times.push(x[i]);
      vals.push('1');
    } else if (state === '1' && v <= loThresh) {
      state = '0';
      times.push(x[i]);
      vals.push('0');
    }
  }

  return {
    times: Float64Array.from(times),
    values: vals,
    width: 1,
    radix: 'bin',
    scope: 'sliced',
  };
}

export function sampleBitAt(times: Float64Array, values: string[], t: number): number {
  const n = times.length;
  if (n === 0) return 0;
  if (t < times[0]) return values[0] === '1' ? 1 : 0;
  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) lo = mid + 1;
    else hi = mid - 1;
  }
  const idx = Math.max(0, Math.min(n - 1, hi));
  return values[idx] === '1' ? 1 : 0;
}

export function decodeUart(
  times: Float64Array,
  values: string[],
  baudRate = 115200
): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  if (times.length < 2 || !(baudRate > 0)) return frames;
  const bitTime = 1 / baudRate;
  const tEndAll = times[times.length - 1] + bitTime * 10;

  let i = 1;
  while (i < times.length) {
    if (values[i - 1] === '1' && values[i] === '0') {
      const tStart = times[i];
      if (tStart + bitTime * 9.5 > tEndAll) break;
      let byteVal = 0;
      for (let b = 0; b < 8; b++) {
        const bit = sampleBitAt(times, values, tStart + (1.5 + b) * bitTime);
        byteVal |= bit << b;
      }
      const stopBit = sampleBitAt(times, values, tStart + 9.5 * bitTime);
      const tFrameEnd = tStart + 10 * bitTime;
      const hex = `0x${byteVal.toString(16).toUpperCase().padStart(2, '0')}`;
      const ascii = byteVal >= 32 && byteVal <= 126 ? ` '${String.fromCharCode(byteVal)}'` : '';
      frames.push({
        tStart,
        tEnd: tFrameEnd,
        label: stopBit === 1 ? `${hex}${ascii}` : `${hex} !FRM`,
        kind: stopBit === 1 ? 'data' : 'error',
        byte: byteVal,
        ...(stopBit === 1 ? {} : { flags: ['FE'] }),
      });
      while (i < times.length && times[i] < tFrameEnd - bitTime * 0.4) i++;
    } else {
      i++;
    }
  }
  return frames;
}

export function decodeSpi(
  clkTimes: Float64Array,
  clkVals: string[],
  dataTimes: Float64Array,
  dataVals: string[],
  csTimes?: Float64Array,
  csVals?: string[]
): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  let bitCount = 0;
  let curByte = 0;
  let frameStart = 0;

  for (let i = 1; i < clkTimes.length; i++) {
    const t = clkTimes[i];
    if (!(clkVals[i - 1] === '0' && clkVals[i] === '1')) continue;
    if (csTimes && csVals && sampleBitAt(csTimes, csVals, t) === 1) {
      bitCount = 0;
      curByte = 0;
      continue;
    }
    if (bitCount === 0) frameStart = t;
    const bit = sampleBitAt(dataTimes, dataVals, t);
    curByte = (curByte << 1) | bit;
    bitCount++;
    if (bitCount === 8) {
      frames.push({
        tStart: frameStart,
        tEnd: t,
        label: `0x${curByte.toString(16).toUpperCase().padStart(2, '0')}`,
        kind: 'data',
        byte: curByte,
      });
      bitCount = 0;
      curByte = 0;
    }
  }
  return frames;
}

export function decodeI2c(
  sclTimes: Float64Array,
  sclVals: string[],
  sdaTimes: Float64Array,
  sdaVals: string[]
): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  type Ev = { t: number; src: 'scl' | 'sda'; prev: string; next: string };
  const events: Ev[] = [];
  for (let i = 1; i < sclTimes.length; i++) {
    events.push({ t: sclTimes[i], src: 'scl', prev: sclVals[i - 1], next: sclVals[i] });
  }
  for (let i = 1; i < sdaTimes.length; i++) {
    events.push({ t: sdaTimes[i], src: 'sda', prev: sdaVals[i - 1], next: sdaVals[i] });
  }
  events.sort((a, b) => a.t - b.t);

  let active = false;
  let isFirstByte = true;
  let bitCount = 0;
  let curByte = 0;
  let byteStart = 0;
  let addr = 0;
  let rwBit: 'R' | 'W' = 'W';

  for (const ev of events) {
    if (ev.src === 'sda') {
      const sclHigh = sampleBitAt(sclTimes, sclVals, ev.t) === 1;
      if (sclHigh && ev.prev === '1' && ev.next === '0') {
        active = true;
        isFirstByte = true;
        bitCount = 0;
        curByte = 0;
        byteStart = ev.t;
      } else if (sclHigh && ev.prev === '0' && ev.next === '1') {
        active = false;
        bitCount = 0;
      }
    } else if (active && ev.prev === '0' && ev.next === '1') {
      const bit = sampleBitAt(sdaTimes, sdaVals, ev.t);
      if (bitCount === 0) byteStart = ev.t;
      if (bitCount < 8) {
        curByte = (curByte << 1) | bit;
        bitCount++;
      } else {
        const ack = bit === 0;
        if (isFirstByte) {
          addr = curByte >>> 1;
          rwBit = curByte & 1 ? 'R' : 'W';
          frames.push({
            tStart: byteStart,
            tEnd: ev.t,
            label: `0x${addr.toString(16).toUpperCase().padStart(2, '0')} ${rwBit} ${ack ? 'ACK' : 'NACK'}`,
            kind: ack ? 'addr' : 'error',
            byte: curByte,
            addrFrame: true,
            addr,
            rw: rwBit,
            ack,
          });
          isFirstByte = false;
        } else {
          frames.push({
            tStart: byteStart,
            tEnd: ev.t,
            label: `0x${curByte.toString(16).toUpperCase().padStart(2, '0')} ${ack ? 'A' : 'N'}`,
            kind: ack ? 'data' : 'error',
            byte: curByte,
            addr,
            rw: rwBit,
            ack,
          });
        }
        bitCount = 0;
        curByte = 0;
      }
    }
  }
  return frames;
}

/** CRC-15 of CAN (polynomial 0x4599) over de-stuffed bits, most significant first. */
export function canCrc15(bits: ArrayLike<number>, n = bits.length): number {
  let crc = 0;
  for (let i = 0; i < n; i++) {
    const next = (bits[i] & 1) ^ ((crc >>> 14) & 1);
    crc = (crc << 1) & 0x7fff;
    if (next) crc ^= 0x4599;
  }
  return crc;
}

/**
 * CAN 2.0A and 2.0B data and remote frames on one logic-level line (recessive 1): a hard sync on each start of frame,
 * every bit sampled at its middle from there, stuff bits removed from SOF through the CRC, the CRC-15 checked, then the
 * CRC delimiter, ACK slot and ACK delimiter read unstuffed. A frame cut off by the end of the record is left out.
 */
export function decodeCan(
  times: Float64Array,
  values: string[],
  baudRate = 500_000
): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  if (times.length < 2 || !(baudRate > 0)) return frames;
  const bt = 1 / baudRate;
  const tLast = times[times.length - 1];
  const bits: number[] = [];
  let i = 1;
  while (i < times.length) {
    if (!(values[i - 1] === '1' && values[i] === '0')) {
      i++;
      continue;
    }
    const t0 = times[i];
    let k = 0;
    let run = 0;
    let last = -1;
    let stuffErr = false;
    bits.length = 0;
    const raw = (): number => sampleBitAt(times, values, t0 + (k++ + 0.5) * bt);
    const next = (): number => {
      let b = raw();
      if (run === 5) {
        if (b === last) stuffErr = true;
        last = b;
        run = 1;
        b = raw();
      }
      if (b === last) run++;
      else {
        last = b;
        run = 1;
      }
      bits.push(b);
      return b;
    };
    const read = (n: number): number => {
      let v = 0;
      for (let j = 0; j < n; j++) v = v * 2 + next();
      return v;
    };
    next(); // SOF
    let id = read(11);
    const srrOrRtr = next();
    const ide = next();
    let rtr: number;
    if (ide === 1) {
      id = id * 262144 + read(18);
      rtr = next();
      next(); // r1
      next(); // r0
    } else {
      rtr = srrOrRtr;
      next(); // r0
    }
    const dlc = read(4);
    const n = rtr ? 0 : Math.min(dlc, 8);
    const data: number[] = [];
    for (let j = 0; j < n; j++) data.push(read(8));
    const crcBits = bits.length;
    const crc = read(15);
    const crcDelim = raw();
    const ackSlot = raw();
    const ackDelim = raw();
    const tEnd = t0 + k * bt;
    // Cut off by the end of the record (more than the frame's recessive tail is missing): left out.
    if (tEnd > tLast + 25 * bt) break;
    const flags: string[] = [];
    if (canCrc15(bits, crcBits) !== crc) flags.push('CRC');
    if (stuffErr) flags.push('STUFF');
    if (crcDelim !== 1 || ackDelim !== 1) flags.push('FORM');
    if (ackSlot !== 0) flags.push('NOACK');
    const hexId = id.toString(16).toUpperCase().padStart(ide ? 8 : 3, '0');
    const bytes = data.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    frames.push({
      tStart: t0,
      tEnd,
      label: `ID 0x${hexId}${rtr ? ' RTR' : ''} [${dlc}]${bytes ? ` ${bytes}` : ''}${flags.length ? ` !${flags.join(' !')}` : ''}`,
      kind: flags.length ? 'error' : 'addr',
      id,
      ext: ide === 1,
      rtr: rtr === 1,
      dlc,
      data,
      ...(flags.length ? { flags } : {}),
    });
    // The end of frame (7 recessive bits) follows; the next frame starts with a falling edge after it.
    const skipUntil = tEnd + 6.5 * bt;
    while (i < times.length && times[i] < skipUntil) i++;
  }
  return frames;
}
