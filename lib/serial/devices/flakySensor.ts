// Example 6, the flaky sensor: the weather station's lines, but every 45 to 75 s it leaves the bus for 3 to 8 s
// (`unplug`), so the port goes away and comes back. After each return it says `sensor ready` and carries on with the
// next line on the 2 s grid.

import type { DeviceProgram } from './contract';
import { idleUntil, startWeather, stepWeather, WEATHER_PERIOD, weatherLine } from './weatherStation';

const FIRST_LINE = 0.5;

export const flakySensor: DeviceProgram = async (d) => {
  const r = d.random;
  const w = startWeather(r);
  d.print('sensor ready');
  let n = 0;
  let dropAt = r.range(45, 75);
  for (;;) {
    const due = FIRST_LINE + n * WEATHER_PERIOD;
    if (dropAt <= due) {
      await idleUntil(d, dropAt);
      await d.unplug(r.range(3, 8));
      d.print('sensor ready');
      dropAt = d.time() + r.range(45, 75);
      while (FIRST_LINE + n * WEATHER_PERIOD <= d.time()) {
        stepWeather(w, r);
        n++;
      }
      continue;
    }
    await idleUntil(d, due);
    d.print(weatherLine(w));
    stepWeather(w, r);
    n++;
  }
};
