// The regex trial's throwaway worker (S4c, D113): runs one request at a time (trial.ts) and is terminated by the page
// when a pattern passes the limit. Holds nothing else, so a new one starts in a few ms.

import { serveTrial, type TrialReply, type TrialRequest } from './trial';

interface TrialScope {
  postMessage(msg: TrialReply, transfer?: Transferable[]): void;
  onmessage: ((ev: MessageEvent) => void) | null;
}

const scope = self as unknown as TrialScope;
scope.onmessage = (e) => serveTrial(e.data as TrialRequest, (m, t) => scope.postMessage(m, t ?? []));
scope.postMessage({ type: 'ready' });
