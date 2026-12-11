// The serial monitor's waits (S5a1, "Every wait is shown"): one registry for the page, read by the status line
// (components/Serial/SerialWait.tsx). Kinds: 'engine' (the worker starting), 'open' (a port or example opening, `name`),
// 'lines' (rows far from the view on their way). Short waits (< 150 ms, SHOW_AFTER_MS) show nothing.
// It lives here, not in lib/serial, whose harness compiles that folder on its own.
import { WaitRegistry } from '../../lib/waits/registry';

export const waits = new WaitRegistry();
