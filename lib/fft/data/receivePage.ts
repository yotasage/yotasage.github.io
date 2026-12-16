/**
 * What the page needs to receive a send from the plotter (O1b, O1d-1, O1e), in one module the page loads with
 * `await import` only when a send is there (P2): the worker's `done`, the page's own listening when there is no worker
 * or it stopped, or a `?handoff=` id without a worker. The worker itself listens with the same modules
 * (lib/fft/worker/dspWorker.ts), so with a worker an FFT tab that never receives a send never loads this.
 */

export { ackTaken, checkHandoffPayload, listenFftHandoff, scanColumnsSteps } from '../../waveforms/fftChannel';
export { takeHandoff } from '../../waveforms/handoffStore';
export { datasetFromHandoff, handoffNote, keepReceived, pause } from './handoff';
