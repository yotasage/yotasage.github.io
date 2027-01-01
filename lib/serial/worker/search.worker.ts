// The worker that searches lines for a pattern that could run away (BL857; patternSearch.ts). The tool's worker makes it,
// and ends it when a line takes too long.

import { searchServer, type SearchReply, type SearchRequest } from './patternSearch';

interface SearchScope {
  postMessage(msg: SearchReply): void;
  onmessage: ((ev: MessageEvent) => void) | null;
}

const scope = self as unknown as SearchScope;
const serve = searchServer((m) => scope.postMessage(m));
scope.onmessage = (e) => serve(e.data as SearchRequest);
scope.postMessage({ type: 'ready' });
