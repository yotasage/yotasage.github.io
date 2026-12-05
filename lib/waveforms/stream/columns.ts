/**
 * Growable columns for the streaming readers (P4a): X as float64 and the channels written directly at the precision
 * the setting gives for the rows read so far, so a 32-bit file never has a 64-bit copy. Under `auto` the channels stay
 * 64-bit up to `AUTO_F32_ROWS` rows and turn 32-bit at the growth that passes it (the same rule as
 * `resolvePrecision`, so the result equals reading the whole file and converting). The caps of `limits.ts` are checked
 * before every allocation: rows, and the bytes the arrays keep (`checkValues`).
 */

import { AUTO_F32_ROWS, checkCount, checkValues, storedValueBytes, waveformLimits, type StoragePrecision } from '../limits';
import type { ColumnsView } from './source';

export type ColumnArray = Float64Array | Float32Array;

export class ColumnSink implements ColumnsView {
  x: Float64Array;
  channels: ColumnArray[];
  rows = 0;
  /** Whether the channels are 32-bit now. */
  f32: boolean;
  private readonly setting: StoragePrecision;

  /**
   * `channels` analog columns besides X; `capacity` rows to start with (an estimate; exact for binary formats);
   * `capColumns` the columns the byte cap counts (X included), as the whole-file reader counts them. With `exact`
   * the capacity is the row count (binary formats: checked, precision chosen for it, never grown).
   */
  /** Rows still to allocate when the sink was made with `lazy` (see `allocateSliced`). */
  private pending = -1;
  private readonly nChannels: number;

  constructor(nChannels: number, setting: StoragePrecision, capacity: number, private readonly capColumns = nChannels + 1, exact = false, lazy = false) {
    this.nChannels = nChannels;
    this.setting = setting;
    const lim = waveformLimits();
    let cap = Math.max(0, Math.floor(capacity));
    if (exact) {
      checkCount('rows', cap, lim.maxRows);
      checkValues(cap, capColumns);
      this.f32 = storedValueBytes(setting, cap) === 4;
    } else {
      // An estimate past a cap is not trusted with an allocation: start small and let `reserve` find out.
      if (cap > lim.maxRows || cap > this.maxRowsForBytes(cap)) cap = Math.min(cap, 1 << 16);
      this.f32 = setting === 'f32';
      if (setting === 'auto') cap = Math.min(cap, AUTO_F32_ROWS);
    }
    if (lazy) {
      // Binary formats know their full size up front; allocating every column at once can take longer than one slice,
      // so `allocateSliced` makes them one at a time.
      this.pending = cap;
      this.x = new Float64Array(0);
      this.channels = [];
      return;
    }
    this.x = new Float64Array(cap);
    this.channels = Array.from({ length: nChannels }, () => (this.f32 ? new Float32Array(cap) : new Float64Array(cap)));
  }

  /** Allocates the columns of a `lazy` sink one by one, pausing between them when the slice is due. */
  async allocateSliced(ticker: { tick(): Promise<void> }): Promise<void> {
    if (this.pending < 0) return;
    const cap = this.pending;
    this.pending = -1;
    this.x = new Float64Array(cap);
    await ticker.tick();
    const channels: ColumnArray[] = [];
    for (let i = 0; i < this.nChannels; i++) {
      channels.push(this.f32 ? new Float32Array(cap) : new Float64Array(cap));
      await ticker.tick();
    }
    this.channels = channels;
  }

  get capacity(): number {
    return this.x.length;
  }

  /** The most rows whose arrays fit the byte cap at the precision those rows would have. */
  private maxRowsForBytes(rows: number): number {
    const lim = waveformLimits();
    const per = 8 + Math.max(0, this.capColumns - 1) * storedValueBytes(this.setting, rows);
    return Math.floor(lim.maxArrayBytes / per);
  }

  /** Makes room for `rows` rows (checking the caps for that many), growing by half again at least. */
  reserve(rows: number): void {
    if (rows <= this.x.length) return;
    const lim = waveformLimits();
    checkCount('rows', rows, lim.maxRows);
    checkValues(rows, this.capColumns);
    let cap = Math.max(rows, Math.ceil(this.x.length * 1.5), 4096);
    let f32 = this.f32;
    if (!f32 && this.setting === 'auto') {
      if (rows <= AUTO_F32_ROWS) cap = Math.min(cap, AUTO_F32_ROWS);
      else f32 = true;
    }
    cap = Math.max(rows, Math.min(cap, lim.maxRows, this.maxRowsForBytes(cap)));
    this.grow(cap, f32);
  }

  private grow(cap: number, f32: boolean): void {
    const n = this.rows;
    const x = new Float64Array(cap);
    x.set(this.x.subarray(0, n));
    this.x = x;
    this.channels = this.channels.map((c) => {
      const a = f32 ? new Float32Array(cap) : new Float64Array(cap);
      a.set(c.subarray(0, n));
      return a;
    });
    this.f32 = f32;
  }

  /**
   * `finish` in slices: arrays cut to `rows` are copied in pieces of 2^20 values, pausing between pieces when the
   * slice is due.
   */
  async finishSliced(ticker: { tick(): Promise<void> }): Promise<{ x: Float64Array; channels: ColumnArray[] }> {
    const n = this.rows;
    if (this.x.length === n) return { x: this.x, channels: this.channels };
    const cut = async <T extends ColumnArray>(a: T, make: (n: number) => T): Promise<T> => {
      const out = make(n);
      for (let i = 0; i < n; i += 1 << 20) {
        out.set(a.subarray(i, Math.min(n, i + (1 << 20))), i);
        await ticker.tick();
      }
      return out;
    };
    const x = await cut(this.x, (k) => new Float64Array(k));
    const channels: ColumnArray[] = [];
    for (const c of this.channels) channels.push(await cut(c, (k) => (c instanceof Float32Array ? new Float32Array(k) : new Float64Array(k))));
    return { x, channels };
  }

  /** The arrays cut to `rows` (copies only when the capacity was larger). */
  finish(): { x: Float64Array; channels: ColumnArray[] } {
    const n = this.rows;
    if (this.x.length === n) return { x: this.x, channels: this.channels };
    return { x: this.x.slice(0, n), channels: this.channels.map((c) => c.slice(0, n)) };
  }
}
