/**
 * The protocol packet table (N10, BL216): the frames of every enabled decoder of the figure as one list ordered by
 * start time, filtered by text and protocol, read by the page in pages (`PacketTable.query`), and the hit test of the
 * decoder ribbon the renderer draws along the top of an analog subplot (`packetRibbonAt`, the same geometry as
 * `drawProtocolDecodersOverlay` in render/extras.ts, in packetView.ts). Framework-free; the data core owns one
 * `PacketTable`; the page imports only packetView.ts, so the decoders stay out of its first load.
 */

import { measuredTrace } from './measuredRun';
import { decodeCan, decodeI2c, decodeSpi, decodeUart, sliceAnalogToDigital, type DecodedFrame } from './decoders';
import { PACKET_LIMITS, PACKET_PROTOCOLS, type PacketPage, type PacketQuery, type PacketRow } from './packetView';
import type { ProtocolDecoderConfig, ProtocolKind, ResolvedTrace } from './types';

export { PACKET_LIMITS, PACKET_PROTOCOLS, packetRibbonAt, packetZoomRange } from './packetView';
export type { PacketPage, PacketQuery, PacketRow } from './packetView';

const HEX = Array.from({ length: 256 }, (_, b) => b.toString(16).toUpperCase().padStart(2, '0'));
const asciiOf = (bytes: number[]): string => bytes.map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join('');

/** One decoded frame as a table row (`n` set when the table is built). */
export function packetRow(f: DecodedFrame, dec: ProtocolDecoderConfig): PacketRow {
  const flags: string[] = [];
  let addr = '';
  let bytes: number[] = [];
  if (dec.protocol === 'can') {
    if (f.id !== undefined) addr = `0x${f.id.toString(16).toUpperCase().padStart(f.ext ? 8 : 3, '0')}`;
    bytes = f.data ?? [];
    if (f.ext) flags.push('EXT');
    if (f.rtr) flags.push('RTR');
  } else if (dec.protocol === 'i2c') {
    if (f.addr !== undefined) addr = `0x${HEX[f.addr & 0x7f]} ${f.rw ?? ''}`.trimEnd();
    if (!f.addrFrame && f.byte !== undefined) bytes = [f.byte];
    if (f.ack !== undefined) flags.push(f.ack ? 'ACK' : 'NACK');
  } else if (f.byte !== undefined) bytes = [f.byte];
  if (f.flags) flags.push(...f.flags);
  return {
    n: 0,
    t0: f.tStart,
    t1: Math.max(f.tStart, f.tEnd),
    protocol: dec.protocol,
    decoderId: dec.id,
    decoder: dec.label,
    addr,
    hex: bytes.map((b) => HEX[b & 0xff]).join(' '),
    ascii: asciiOf(bytes),
    flags: flags.join(' '),
    error: f.kind === 'error',
    kind: f.kind,
  };
}

interface Source {
  times: Float64Array;
  values: string[];
}

/** The decoder's channels as the renderer reads them (render/extras.ts `runDecoder`). */
export function decoderChannels(dec: ProtocolDecoderConfig): { data?: string; clk?: string; cs?: string } {
  const c = dec.channels;
  return { data: c.rx ?? c.sda ?? c.mosi ?? c.data ?? c.can, clk: c.clk ?? c.scl ?? c.sclk, cs: c.cs };
}

/**
 * Decodes and keeps the frames of each decoder, the table rows, the search text and the last filter, each rebuilt only
 * when what it is made from changed (decoder settings, the source arrays, the query).
 */
export class PacketTable {
  private sliced: { x: Float64Array; y: Float64Array; threshold: number | undefined; out: Source }[] = [];
  private decoded = new Map<string, { key: string; refs: unknown[]; frames: DecodedFrame[] }>();
  private parts: { frames: DecodedFrame[]; dec: string }[] = [];
  private rows: PacketRow[] = [];
  private hay: string[] | null = null;
  private filterKey = '';
  private filtered: Int32Array | null = null;
  private enabled = 0;

  private source(traces: ResolvedTrace[], id: string | undefined, threshold: number | undefined): Source | null {
    if (!id) return null;
    const found = traces.find((t) => t.config.id === id);
    if (!found) return null;
    const tr = measuredTrace(found);
    if (tr.digital && tr.digital.times.length > 0) return { times: tr.digital.times, values: tr.digital.values };
    if (!(tr.x.length > 1 && tr.y.length > 1)) return null;
    const x = tr.x as Float64Array;
    const y = tr.y as Float64Array;
    const hit = this.sliced.find((s) => s.x === x && s.y === y && s.threshold === threshold);
    if (hit) return hit.out;
    const d = sliceAnalogToDigital(x, y, threshold);
    const out = { times: d.times, values: d.values as string[] };
    this.sliced.unshift({ x, y, threshold, out });
    if (this.sliced.length > 8) this.sliced.length = 8;
    return out;
  }

  private framesOf(dec: ProtocolDecoderConfig, traces: ResolvedTrace[]): DecodedFrame[] {
    const ch = decoderChannels(dec);
    const data = this.source(traces, ch.data, dec.threshold);
    const clk = dec.protocol === 'spi' || dec.protocol === 'i2c' ? this.source(traces, ch.clk, dec.threshold) : null;
    const cs = dec.protocol === 'spi' ? this.source(traces, ch.cs, dec.threshold) : null;
    const key = `${dec.protocol}|${dec.baudRate ?? ''}`;
    const refs: unknown[] = [data?.times, data?.values, clk?.times, clk?.values, cs?.times, cs?.values];
    const had = this.decoded.get(dec.id);
    if (had && had.key === key && had.refs.every((r, j) => r === refs[j])) return had.frames;
    let frames: DecodedFrame[] = [];
    if (data) {
      if (dec.protocol === 'uart') frames = decodeUart(data.times, data.values, dec.baudRate ?? 115200);
      else if (dec.protocol === 'can') frames = decodeCan(data.times, data.values, dec.baudRate ?? 500_000);
      else if (clk && dec.protocol === 'i2c') frames = decodeI2c(clk.times, clk.values, data.times, data.values);
      else if (clk) frames = decodeSpi(clk.times, clk.values, data.times, data.values, cs?.times, cs?.values);
    }
    this.decoded.set(dec.id, { key, refs, frames });
    return frames;
  }

  /** Brings the table up to date with the figure's decoders over `traces`. */
  update(decoders: readonly ProtocolDecoderConfig[], traces: ResolvedTrace[]): void {
    const on = decoders.filter((d) => d.enabled);
    this.enabled = on.length;
    const parts = on.map((dec) => ({ frames: this.framesOf(dec, traces), dec: JSON.stringify([dec.id, dec.label, dec.protocol]) }));
    for (const id of [...this.decoded.keys()]) if (!on.some((d) => d.id === id)) this.decoded.delete(id);
    const same = parts.length === this.parts.length && parts.every((p, i) => p.frames === this.parts[i].frames && p.dec === this.parts[i].dec);
    if (same) return;
    this.parts = parts;
    const rows: PacketRow[] = [];
    on.forEach((dec, i) => {
      for (const f of parts[i].frames) rows.push(packetRow(f, dec));
    });
    // Stable by start time: frames of one decoder keep their order, decoders their figure order at equal times.
    if (on.length > 1) rows.sort((a, b) => a.t0 - b.t0);
    for (let i = 0; i < rows.length; i++) rows[i].n = i;
    this.rows = rows;
    this.hay = null;
    this.filterKey = '';
    this.filtered = null;
  }

  /** Every row (the unit tests and the core's own checks). */
  all(): readonly PacketRow[] {
    return this.rows;
  }

  /** Row positions after the filter, ascending; `null`: every row. */
  private filter(text: string, protocols: readonly ProtocolKind[]): Int32Array | null {
    const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    const protos = protocols.filter((p) => PACKET_PROTOCOLS.includes(p));
    const showAll = protos.length === 0 || PACKET_PROTOCOLS.every((p) => protos.includes(p));
    if (terms.length === 0 && showAll) return null;
    const key = `${terms.join(' ')}|${showAll ? '' : protos.slice().sort().join(',')}`;
    if (key === this.filterKey) return this.filtered;
    if (terms.length > 0 && !this.hay) {
      this.hay = this.rows.map((r) => `${r.protocol} ${r.decoder} ${r.addr} ${r.hex} ${r.ascii} ${r.flags}`.toLowerCase());
    }
    const out = new Int32Array(this.rows.length);
    let m = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      if (!showAll && !protos.includes(r.protocol)) continue;
      if (terms.length > 0) {
        const h = (this.hay as string[])[i];
        let ok = true;
        for (const term of terms) if (!h.includes(term)) { ok = false; break; }
        if (!ok) continue;
      }
      out[m++] = i;
    }
    this.filterKey = key;
    this.filtered = out.slice(0, m);
    return this.filtered;
  }

  /** The row of decoder `decoderId` under time `t`: its frame (widened to `tol`) holds `t`, the nearest start wins. */
  findRow(decoderId: string, t: number, tol: number): number {
    const rows = this.rows;
    // First row starting after t + tol; every candidate starts before it.
    let lo = 0;
    let hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].t0 <= t + tol) lo = mid + 1;
      else hi = mid;
    }
    let best = -1;
    let bestD = Infinity;
    for (let i = lo - 1; i >= 0; i--) {
      const r = rows[i];
      if (r.decoderId !== decoderId) continue;
      const end = Math.max(r.t1, r.t0 + tol);
      if (t >= r.t0 - tol && t <= end) {
        const d = Math.abs(t - (r.t0 + r.t1) / 2);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      } else if (end < t - tol) break; // frames of one decoder do not overlap: earlier ones end earlier
    }
    return best;
  }

  /** One page of rows after the filter; with `find` or `row`, the page that holds that row. */
  query(q: PacketQuery): PacketPage {
    const idx = this.filter(q.text, q.protocols);
    const total = idx ? idx.length : this.rows.length;
    const limit = Math.max(1, Math.min(PACKET_LIMITS.maxRows, Math.floor(q.limit)));
    let hit = -1;
    if (q.find) hit = this.findRow(q.find.decoderId, q.find.t, q.find.tol);
    else if (q.row !== undefined && q.row >= 0 && q.row < this.rows.length) hit = Math.floor(q.row);
    let at = -1;
    if (hit >= 0) {
      if (!idx) at = hit;
      else {
        let lo = 0;
        let hi = idx.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >>> 1;
          if (idx[mid] === hit) {
            at = mid;
            break;
          }
          if (idx[mid] < hit) lo = mid + 1;
          else hi = mid - 1;
        }
      }
    }
    let offset = Math.max(0, Math.min(Math.floor(q.offset), Math.max(0, total - 1)));
    if (at >= 0) offset = Math.floor(at / limit) * limit;
    const end = Math.min(total, offset + limit);
    const rows: PacketRow[] = [];
    for (let i = offset; i < end; i++) rows.push(this.rows[idx ? idx[i] : i]);
    return { total, all: this.rows.length, offset, rows, at, hit, decoders: this.enabled };
  }
}
