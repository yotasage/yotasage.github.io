// Example 2, the weather station: every 2 s `temp=21.4,hum=48.2,press=1013.2`, each value a slow random walk pulled
// back to its mean. It reads nothing (input is taken and dropped).

import type { Device, DeviceProgram, Random } from './contract';

export const WEATHER_PERIOD = 2;
const FIRST_LINE = 0.5;

export interface Weather {
  temp: number;
  hum: number;
  press: number;
}

export function startWeather(r: Random): Weather {
  return { temp: 21 + 0.5 * r.gauss(), hum: 48 + 2 * r.gauss(), press: 1013.2 + 0.5 * r.gauss() };
}

/** One step of the walk (one line's worth of change). */
export function stepWeather(w: Weather, r: Random): void {
  w.temp += 0.02 * (21 - w.temp) + 0.06 * r.gauss();
  w.hum += 0.02 * (48 - w.hum) + 0.25 * r.gauss();
  if (w.hum < 5) w.hum = 5;
  else if (w.hum > 99) w.hum = 99;
  w.press += 0.01 * (1013.2 - w.press) + 0.04 * r.gauss();
}

export const weatherLine = (w: Weather): string =>
  `temp=${w.temp.toFixed(1)},hum=${w.hum.toFixed(1)},press=${w.press.toFixed(1)}`;

/** Waits until device time `t`, dropping whatever the host sends meanwhile. */
export async function idleUntil(d: Device, t: number): Promise<void> {
  for (let now = d.time(); now < t; now = d.time()) await d.read(t - now);
}

export const weatherStation: DeviceProgram = async (d) => {
  const r = d.random;
  const w = startWeather(r);
  for (let n = 0; ; n++) {
    await idleUntil(d, FIRST_LINE + n * WEATHER_PERIOD);
    d.print(weatherLine(w));
    stepWeather(w, r);
  }
};
