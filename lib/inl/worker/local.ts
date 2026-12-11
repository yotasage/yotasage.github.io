/**
 * The page's fallback (D13): the same core and the same messages as the worker, run on the page when no worker can be
 * made. Messages are passed uncopied, each as a task of its own (the core's `pause`), and the core works in slices of
 * `budgetMs` (8 ms) so the page stays responsive. Loaded by spawn.ts with `await import` only when it is used.
 */

import { defaultPause, type CoreEnv, type InlCore } from './core';
import type { InlHost } from './client';
import { serveCore, type Port } from './serve';

export interface LocalHost extends InlHost {
  readonly core: InlCore;
}

export function localHost(env: CoreEnv = {}): LocalHost {
  const task = env.pause ?? defaultPause();
  let open = true;
  let toPage: ((data: unknown) => void) | null = null;
  const port: Port = {
    onmessage: null,
    postMessage: (msg) => {
      void task().then(() => {
        if (open) toPage?.(msg);
      });
    },
  };
  const core = serveCore(port, env);
  return {
    kind: 'page',
    core,
    post: (msg) => {
      void task().then(() => {
        if (open) port.onmessage?.({ data: msg });
      });
    },
    listen: (fn) => {
      toPage = fn;
    },
    dispose: () => {
      open = false;
    },
  };
}
