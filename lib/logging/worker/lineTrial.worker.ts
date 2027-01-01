// The throwaway worker that runs a visitor's capture or patterns over lines (BL854, D143, BL856; lineTrial.ts). The page ends it
// when a line takes too long, and makes another.

import { lineServer, type LineReply, type LineRequest } from './lineTrial';

interface LineScope {
  postMessage(msg: LineReply): void;
  onmessage: ((ev: MessageEvent) => void) | null;
}

const scope = self as unknown as LineScope;
const serve = lineServer((m) => scope.postMessage(m));
scope.onmessage = (e) => serve(e.data as LineRequest);
scope.postMessage({ type: 'ready' });
