/**
 * What the page needs of the packet table (N10) without the decoders (they run in the data core, packets.ts): the
 * row, query and page types, the limits, the hit test of the decoder ribbon the renderer draws along the top of an
 * analog subplot (the geometry of `drawProtocolDecodersOverlay` in render/extras.ts) and a row's zoom range.
 */

import type { AxisDomain } from './layout';
import { mapPxToValue } from './layoutMap';
import type { DecodedFrame } from './decoders';
import type { ProtocolDecoderConfig, ProtocolKind } from './types';

export const PACKET_PROTOCOLS: readonly ProtocolKind[] = ['uart', 'spi', 'i2c', 'can'];
/** The most rows one query returns, and the longest search text. */
export const PACKET_LIMITS = Object.freeze({ maxRows: 1000, maxText: 200 });

export interface PacketRow {
  /** Position in the whole table (every enabled decoder, by start time). */
  n: number;
  t0: number;
  t1: number;
  protocol: ProtocolKind;
  decoderId: string;
  /** The decoder's label (the figure's). */
  decoder: string;
  /** I2C `0x50 W`, CAN `0x123` (eight digits when extended); empty for UART and SPI. */
  addr: string;
  /** Data bytes in hex, separated by spaces. */
  hex: string;
  /** The bytes as ASCII, `.` for bytes outside 0x20–0x7E. */
  ascii: string;
  /** ACK, NACK, RTR, EXT and the errors FE, CRC, STUFF, FORM, NOACK, separated by spaces. */
  flags: string;
  error: boolean;
  kind: DecodedFrame['kind'];
}

/** Where the page wants a row found: a decoder's frame at time `t` (± `tol`, a click on the ribbon), or row `row`. */
export interface PacketQuery {
  offset: number;
  limit: number;
  text: string;
  /** Protocols to show; empty shows every protocol. */
  protocols: ProtocolKind[];
  find?: { decoderId: string; t: number; tol: number } | null;
  row?: number;
}

export interface PacketPage {
  /** Rows after the filter, and in the whole table. */
  total: number;
  all: number;
  /** The first row's position after the filter (a found row's page when `find` or `row` found one). */
  offset: number;
  rows: PacketRow[];
  /** The found row's position after the filter (-1: none, or filtered out), and in the whole table (-1: none). */
  at: number;
  hit: number;
  /** Enabled decoders. */
  decoders: number;
}

/** The subplot rectangle and X domain `packetRibbonAt` reads (a `PlotLayout`'s). */
export interface RibbonLayout {
  xDomain: AxisDomain;
  subplots: readonly { index: number; x: number; y: number; width: number; height: number; kind: string }[];
}

/** The ribbon's geometry in render/extras.ts `drawProtocolDecodersOverlay`: pills 18 px high, 4 px apart, from 6 px. */
const PILL_H = 18;
const PILL_GAP = 4;
const PILL_TOP = 6;
const PILL_MIN_W = 8;

/**
 * The decoder pill row under the point (`px`, `py`, CSS pixels of the plot): the decoder, the time under the point and
 * the time of the pill's least width (a short frame's pill is drawn 8 px wide). `null` when the point is on no row.
 */
export function packetRibbonAt(
  layout: RibbonLayout,
  decoders: readonly ProtocolDecoderConfig[] | undefined,
  px: number,
  py: number
): { decoderId: string; t: number; tol: number } | null {
  if (!decoders || decoders.length === 0) return null;
  const sub = layout.subplots.find((s) => s.kind === 'analog' && px >= s.x && px <= s.x + s.width && py >= s.y && py <= s.y + s.height);
  if (!sub) return null;
  const rows = decoders.filter((d) => d.enabled && (d.subplot ?? 0) === sub.index);
  const k = Math.floor((py - sub.y - PILL_TOP) / (PILL_H + PILL_GAP));
  if (k < 0 || k >= rows.length) return null;
  const y0 = sub.y + PILL_TOP + k * (PILL_H + PILL_GAP);
  if (py > y0 + PILL_H) return null;
  const t = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
  const tol = Math.abs(mapPxToValue(px + PILL_MIN_W, layout.xDomain, sub.x, sub.width) - t);
  return { decoderId: rows[k].id, t, tol };
}

/** The X range a row click zooms to: the frame in the middle, five frame lengths wide (one if the frame has none). */
export function packetZoomRange(row: Pick<PacketRow, 't0' | 't1'>, minSpan = 0): [number, number] {
  const w = Math.max(row.t1 - row.t0, minSpan, Math.abs(row.t0) * 1e-12, 1e-15);
  const mid = (row.t0 + row.t1) / 2;
  return [mid - 2.5 * w, mid + 2.5 * w];
}
