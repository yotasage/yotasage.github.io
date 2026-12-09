// Example 3, the GPS receiver: NMEA 0183 at 1 Hz (`$GPGGA`, `$GPRMC`, three `$GPGSV`, `$GPVTG`), CRLF, every
// sentence with a valid checksum. No fix for the first 20 s, then a walk at 2.5 knots, course 37.5°, from
// 60°00'N 10°00'E (a made-up spot). UTC starts at 2026-06-21 12:00:00. It reads nothing.

import type { DeviceProgram } from './contract';
import { idleUntil } from './weatherStation';

export const GPS_FIX_AFTER = 20; // s
const FIRST = 0.1; // s: each burst comes this long after the whole second
const START_UTC = Date.UTC(2026, 5, 21, 12, 0, 0);
const KNOTS = 2.5;
const COURSE = 37.5;
// Minutes of latitude and longitude per second at 2.5 kn on 37.5° (cos 37.5° = 0.79335…, sin = 0.60876…; at 60°N a
// minute of longitude is half a nautical mile). Literals, so no trigonometry runs.
const DLAT = (KNOTS / 3600) * 0.7933533402912352;
const DLON = ((KNOTS / 3600) * 0.6087614290087207) / 0.5;

/** The NMEA checksum: XOR of every character between `$` and `*`, two upper-case hex digits. */
export function nmeaChecksum(body: string): string {
  let x = 0;
  for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i);
  return (x < 16 ? '0' : '') + x.toString(16).toUpperCase();
}

export const nmea = (body: string): string => `$${body}*${nmeaChecksum(body)}`;

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

function angle(minutesTotal: number, degWidth: number): string {
  const deg = Math.floor(minutesTotal / 60);
  const min = minutesTotal - deg * 60;
  return pad(deg, degWidth) + (min < 10 ? '0' : '') + min.toFixed(4);
}

// PRN, elevation, azimuth of the twelve satellites in view; the first eight are used in the fix.
const SATS: readonly (readonly [number, number, number])[] = [
  [2, 67, 112], [5, 41, 287], [7, 23, 54], [9, 58, 201], [13, 35, 330], [15, 12, 168],
  [18, 71, 18], [20, 29, 245], [24, 8, 92], [26, 17, 312], [29, 5, 140], [30, 3, 22],
];

export const gpsReceiver: DeviceProgram = async (d) => {
  const r = d.random;
  let lat = 60 * 60;
  let lon = 10 * 60;
  const snr = SATS.map(() => 30 + r.int(0, 15));
  for (let n = 0; ; n++) {
    await idleUntil(d, FIRST + n);
    const date = new Date(START_UTC + n * 1000);
    const utc = `${pad(date.getUTCHours(), 2)}${pad(date.getUTCMinutes(), 2)}${pad(date.getUTCSeconds(), 2)}.00`;
    const ddmmyy = `${pad(date.getUTCDate(), 2)}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCFullYear() % 100, 2)}`;
    const fix = n >= GPS_FIX_AFTER;
    for (let i = 0; i < snr.length; i++) {
      const s = snr[i] + r.int(-1, 1);
      snr[i] = s < 25 ? 25 : s > 48 ? 48 : s;
    }
    if (fix) {
      lat += DLAT + 0.000002 * r.gauss();
      lon += DLON + 0.000004 * r.gauss();
      const la = angle(lat, 2);
      const lo = angle(lon, 3);
      const speed = KNOTS + 0.05 * r.gauss();
      const course = COURSE + 0.4 * r.gauss();
      const alt = 123.4 + 0.3 * r.gauss();
      d.print(nmea(`GPGGA,${utc},${la},N,${lo},E,1,08,0.9,${alt.toFixed(1)},M,18.5,M,,`));
      d.print(nmea(`GPRMC,${utc},A,${la},N,${lo},E,${speed.toFixed(2)},${course.toFixed(1)},${ddmmyy},,,A`));
    } else {
      d.print(nmea(`GPGGA,${utc},,,,,0,00,99.99,,,,,,`));
      d.print(nmea(`GPRMC,${utc},V,,,,,,,${ddmmyy},,,N`));
    }
    for (let m = 0; m < 3; m++) {
      let body = `GPGSV,3,${m + 1},12`;
      for (let k = m * 4; k < m * 4 + 4; k++) {
        const [prn, el, az] = SATS[k];
        const heard = fix ? k < 10 : k < 3 && n >= 5;
        body += `,${pad(prn, 2)},${pad(el, 2)},${pad(az, 3)},${heard ? pad(snr[k], 2) : ''}`;
      }
      d.print(nmea(body));
    }
    if (fix) {
      const kmh = KNOTS * 1.852;
      d.print(nmea(`GPVTG,${COURSE.toFixed(1)},T,,M,${KNOTS.toFixed(2)},N,${kmh.toFixed(2)},K,A`));
    } else d.print(nmea('GPVTG,,T,,M,,N,,K,N'));
  }
};
