// W2 (R37, D660–D663): a simulated device's port name, like a real port's (`SCOM1`, "simulated COM 1"), so a logger's
// `{port}` and every place that names a port show it as they show a real one. Each device has its own fixed number
// (its place in the examples' list), so the lab board is SCOM1 in every visit, link, session and log. The key of a
// simulated port stays `device:<id>` (its source `dev-<id>`): the name is only shown and written, never looked up, so
// sessions, links and kept setups made before it open as they did. Framework-free and tiny (first load).

/** The fixed numbers: a new device takes the next one at the end, a number is never given to another device. */
export const SIM_PORT_NUMBERS: Readonly<Record<string, number>> = {
  'lab-board': 1,
  'weather-station': 2,
  'gps-receiver': 3,
  'booting-gadget': 4,
  'command-console': 5,
  'flaky-sensor': 6,
  'fire-hose': 7,
};

/** The port name of simulated device `device` (`SCOM1`); `SCOM?` for an id no device has. */
export const simPortName = (device: string): string => `SCOM${Object.hasOwn(SIM_PORT_NUMBERS, device) ? SIM_PORT_NUMBERS[device] : '?'}`;

/** A device's name beside its port name in a list: its short name where the full one is long, else the full one. */
export function deviceShort(t: (key: string) => string, device: string): string {
  const k = `serial.dev.${device}.short`;
  const s = t(k);
  return s === k ? t(`serial.dev.${device}`) : s;
}

/**
 * The name shown for a port key with the name a logger or tile kept (D661): a simulated port's `SCOMn` whatever was kept
 * (older setups kept "Lab board", "lab-board" or nothing), else the kept name, else the key.
 */
export const shownPort = (key: string, kept: string): string => (key.startsWith('device:') ? simPortName(key.slice(7)) : kept || key);
