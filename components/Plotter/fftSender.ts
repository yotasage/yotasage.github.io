/**
 * Send to FFT's sender (O1b, O1d-1): the tab protocol (lib/waveforms/fftChannel.ts), the IndexedDB store and the relay
 * worker, loaded by useSendFft.ts with `await import` on the first send, so they stay out of the first load (P5c).
 */
import { FftSender } from '../../lib/waveforms/fftChannel';
import { putHandoff } from '../../lib/waveforms/handoffStore';
import { spawnRelay } from '../../lib/waveforms/relaySpawn';

export interface SendLink {
  sender: FftSender;
  close(): void;
}

/** The sender with its relay worker; `close` ends both. */
export function makeSender(): SendLink {
  const relay = spawnRelay();
  const sender = new FftSender({ open: (url, target) => window.open(url, target), store: putHandoff, carrier: relay });
  return {
    sender,
    close() {
      sender.close();
      relay?.close();
    },
  };
}
