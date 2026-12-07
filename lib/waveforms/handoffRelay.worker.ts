// The Send to FFT relay worker (O1d-1, handoffRelay.ts): the plotter page's payloads are cloned for the channel and
// IndexedDB here, off the page's main thread.
import { RelayCore, type RelayRequest } from './handoffRelay';

const core = new RelayCore();
const scope = self as unknown as { onmessage: ((ev: MessageEvent<RelayRequest>) => void) | null; postMessage: (m: unknown) => void };
scope.onmessage = (ev) => {
  void core.handle(ev.data).then((reply) => {
    if (reply) scope.postMessage(reply);
  });
};
