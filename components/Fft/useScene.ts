// U2a-3a: the plot's scene chunk (lib/fft/plot/scene.ts: the FFT figure builder and the plotter's scene renderer),
// loaded with `await import` (notes-U2a-1.md "Weight"). FftTool starts it when the page is idle after its first paint,
// so the first spectrum normally finds it there; a result that comes first starts it at once.
import { useEffect, useState } from 'react';
import type * as SceneModule from '../../lib/fft/plot/scene';

export type Scene = typeof SceneModule;

// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const importScene = () => import('../../lib/fft/plot/scene') as Promise<Scene>;

let loaded: Scene | null = null;
let pending: Promise<Scene> | null = null;

/** The scene module, loaded once (a failed load is tried again on the next call). */
export function loadScene(): Promise<Scene> {
  if (!pending) {
    pending = importScene().then(
      (m) => (loaded = m),
      (e: unknown) => {
        pending = null;
        throw e;
      },
    );
  }
  return pending;
}

/** Starts loading the scene when the browser is idle after the first paint (at the latest after 1.5 s). */
export function preloadSceneWhenIdle(): () => void {
  if (loaded || typeof window === 'undefined') return () => {};
  let idle = 0;
  let timer = 0;
  const start = () => void loadScene().catch(() => {});
  const frame = window.requestAnimationFrame(() => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(start, { timeout: 1500 });
    else timer = window.setTimeout(start, 200);
  });
  return () => {
    window.cancelAnimationFrame(frame);
    if (idle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
    window.clearTimeout(timer);
  };
}

/** The scene module once it is here (null meanwhile; `failed` when it could not be loaded). Asking starts the load. */
export function useScene(): { scene: Scene | null; failed: boolean } {
  const [scene, setScene] = useState<Scene | null>(loaded);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (scene) return;
    let live = true;
    loadScene().then(
      (m) => live && setScene(m),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [scene]);
  return { scene, failed };
}
