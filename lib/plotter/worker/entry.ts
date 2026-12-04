/**
 * The data worker (P3b2): a `DataCore` drawing into an `OffscreenCanvas` and posting each frame as a transferred
 * `ImageBitmap`. Before it posts `ready` it loads the plot's self-hosted fonts (a worker that measures text in a
 * family it has not loaded keeps the fallback for its life, notes-P3b.md F51); messages that arrive meanwhile wait.
 */

import { loadPlotFontsInWorker, type PlotFontSet } from '../render/fonts';
import { openIdbKv } from '../storage/kv';
import { DataCore, type Surface } from './core';

interface WorkerScope {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  fonts?: PlotFontSet;
  location: { origin: string };
}

const scope = self as unknown as WorkerScope;
const tasks: Array<() => void> = [];
const channel = new MessageChannel();
channel.port2.onmessage = () => tasks.shift()?.();

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
try {
  canvas = new OffscreenCanvas(1, 1);
  ctx = canvas.getContext('2d');
} catch {
  canvas = null;
}

function surface(width: number, height: number): Surface {
  if (!canvas || !ctx) throw new Error('no 2D context in the worker');
  canvas.width = width;
  canvas.height = height;
  const c = canvas;
  return { ctx, frame: () => c.transferToImageBitmap() };
}

const core = new DataCore({
  post: (msg, transfer) => scope.postMessage(msg, transfer ?? []),
  surface,
  schedule: (fn) => {
    tasks.push(fn);
    channel.port1.postMessage(0);
  },
  offscreen: ctx !== null,
  // The worker owns the autosave database (P3b3); its chunk writes need no pause, the page's frames are elsewhere.
  storage: () => openIdbKv(),
});

let started = false;
const early: unknown[] = [];
scope.onmessage = (ev: MessageEvent) => {
  if (started) core.handle(ev.data);
  else early.push(ev.data);
};

const fontsLoaded = scope.fonts && typeof FontFace === 'function' ? loadPlotFontsInWorker(scope.fonts, FontFace, scope.location.origin) : Promise.resolve(0);
void fontsLoaded.then((fonts) => {
  core.ready(fonts);
  started = true;
  for (const m of early.splice(0)) core.handle(m);
});
