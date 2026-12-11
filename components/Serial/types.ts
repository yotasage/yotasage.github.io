// The page's view of its sources (S5a1): what the tabs, the Ports panel and the status line name.
import type { DeviceId } from '../../lib/serial/devices';

export interface SourceEntry {
  id: string;
  /** The name shown (a simulated device's name in the page's language, or the port's label). */
  name: string;
  kind: 'device' | 'port' | 'file';
  device?: DeviceId;
  /** S5d3: a saved log's file name (read-only tab). */
  file?: string;
  /** USB IDs of a real port. */
  usb?: { vendorId?: number; productId?: number };
  /** Settings in one line ("115200 8N1"). */
  settings: string;
}

/** A value the visitor picked in the terminal (S5c1 sends it, S5c2's "Log this value" receives it): characters
 * `start`–`end` (UTF-16 offsets, end exclusive) of the stored line `line` of source `source`, whose whole text is `text`. */
export interface ValuePick {
  source: string;
  line: number;
  text: string;
  start: number;
  end: number;
}
