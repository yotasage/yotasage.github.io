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
          const addr = curByte >>> 1;
          const rw = curByte & 1 ? 'R' : 'W';
          frames.push({
            tStart: byteStart,
            tEnd: ev.t,
            label: `0x${addr.toString(16).toUpperCase().padStart(2, '0')} ${rw} ${ack ? 'ACK' : 'NACK'}`,
            kind: ack ? 'addr' : 'error',
          });
          isFirstByte = false;
        } else {
          frames.push({
            tStart: byteStart,
            tEnd: ev.t,
            label: `0x${curByte.toString(16).toUpperCase().padStart(2, '0')} ${ack ? 'A' : 'N'}`,
            kind: ack ? 'data' : 'error',
          });
        }
        bitCount = 0;
        curByte = 0;
      }
    }
  }
  return frames;
}

export function decodeCan(
  times: Float64Array,
  values: string[],
  baudRate = 500_000
): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  if (times.length < 2 || !(baudRate > 0)) return frames;
  const bt = 1 / baudRate;
  let i = 1;
  while (i < times.length) {
    if (values[i - 1] === '1' && values[i] === '0') {
      const t0 = times[i];
      let id = 0;
      for (let b = 0; b < 11; b++) {
        id = (id << 1) | sampleBitAt(times, values, t0 + (1.5 + b) * bt);
      }
      frames.push({
        tStart: t0,
        tEnd: t0 + 12 * bt,
        label: `ID 0x${id.toString(16).toUpperCase().padStart(3, '0')}`,
        kind: 'addr',
      });
      const skipUntil = t0 + 24 * bt;
      while (i < times.length && times[i] < skipUntil) i++;
    } else {
      i++;
    }
  }
  return frames;
}
