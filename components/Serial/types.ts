// The page's view of its sources (S5a1): what the tabs, the Ports panel and the status line name.
import type { DeviceId } from '../../lib/serial/devices';

export interface SourceEntry {
  id: string;
  /** The name shown (a simulated device's name in the page's language, or the port's label). */
  name: string;
  kind: 'device' | 'port';
  device?: DeviceId;
  /** USB IDs of a real port. */
  usb?: { vendorId?: number; productId?: number };
  /** Settings in one line ("115200 8N1"). */
  settings: string;
}
