// U2b-2: a test-only commit counter. When the harness sets `window.__fft = { commits: {} }` (an init script), each
// counted component adds one per React commit, so `npm run ui` area hover can say a pointer move commits nothing.
// Without the hook it does nothing.
import { useEffect } from 'react';

type Hook = { commits?: Record<string, number> };

export function useCommitCount(name: string): void {
  useEffect(() => {
    const h = (window as unknown as { __fft?: Hook }).__fft;
    if (h?.commits) h.commits[name] = (h.commits[name] ?? 0) + 1;
  });
}
