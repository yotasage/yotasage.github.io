/**
 * A recording 2D context for Node tests and the worker's tests (P3b1): every method call and property assignment is
 * kept as an operation (`[name, ...args]`, assignments as `['=', prop, value]`), with enough state for the renderer
 * to run: the save/restore stack, `font` for `measureText` (0.6 em per character, so the layout is deterministic),
 * the transform's X scale for `contextScale`, gradients and patterns as numbered objects, and canvases made through
 * `canvas.ownerDocument.createElement` or `createRecordingCanvas` that record into their own lists.
 *
 * Arguments are stored as given except objects, which become stable descriptions (`describeArg`): canvases as
 * `canvas w×h` with their last operation, gradients as `LinearGradient#n` (numbered per context), image data as
 * its size and a checksum of its bytes.
 */
import type { Ctx2D } from './ctx';

export type RecordedOp = [string, ...unknown[]];

interface RecState {
  font: string;
  scale: number;
  [prop: string]: unknown;
}

const METHODS = new Set([
  'arc', 'arcTo', 'beginPath', 'bezierCurveTo', 'clearRect', 'clip', 'closePath', 'drawImage', 'ellipse', 'fill',
  'fillRect', 'fillText', 'lineTo', 'moveTo', 'putImageData', 'quadraticCurveTo', 'rect', 'roundRect', 'reset',
  'resetTransform', 'restore', 'rotate', 'save', 'scale', 'setLineDash', 'setTransform', 'stroke', 'strokeRect',
  'strokeText', 'transform', 'translate',
]);

const IDS = new WeakMap<object, string>();

/** A stable description of an argument or assigned value (objects by kind and number, arrays element-wise). */
export function describeArg(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return typeof v === 'number' && !Number.isFinite(v) ? String(v) : v;
  const id = IDS.get(v);
  if (id) return id;
  if (Array.isArray(v)) return v.map(describeArg);
  const c = v as Partial<RecordingCanvas>;
  if (Array.isArray(c.ops) && typeof c.getContext === 'function') {
    return `canvas ${c.width}x${c.height} ${JSON.stringify(c.ops[c.ops.length - 1] ?? null)}`;
  }
  if (ArrayBuffer.isView(v)) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    let h = 2166136261;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
    return `bytes ${bytes.length} ${(h >>> 0).toString(16)}`;
  }
  const o = v as { width?: unknown; height?: unknown; data?: unknown };
  if (typeof o.width === 'number' && typeof o.height === 'number' && o.data) {
    return `image ${o.width}x${o.height} ${String(describeArg(o.data))}`;
  }
  return Object.prototype.toString.call(v);
}

export interface RecordingCanvas {
  width: number;
  height: number;
  ops: RecordedOp[];
  getContext(kind: '2d'): Ctx2D;
  ownerDocument: { createElement(tag: string): RecordingCanvas };
}

const RECORDING_DOCUMENT = {
  createElement: (tag: string): RecordingCanvas => {
    if (tag !== 'canvas') throw new Error(`recording document makes canvases only, not ${tag}`);
    return createRecordingCanvas(300, 150);
  },
};

/** A canvas whose 2D context records into `canvas.ops`. */
export function createRecordingCanvas(width: number, height: number, scale = 1): RecordingCanvas {
  const ops: RecordedOp[] = [];
  const canvas: RecordingCanvas = {
    width,
    height,
    ops,
    getContext: () => ctx,
    ownerDocument: RECORDING_DOCUMENT,
  };
  const ctx = createRecordingContext(ops, canvas, scale);
  return canvas;
}

/** The 2D context; `ops` receives the operations. */
export function createRecordingContext(ops: RecordedOp[], canvas?: object, scale = 1): Ctx2D {
  const stack: RecState[] = [];
  let st: RecState = {
    font: '10px sans-serif',
    scale,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    lineDashOffset: 0,
  };
  let dash: number[] = [];
  let serial = 0;
  const own = canvas ?? createRecordingCanvasStub();

  const gradient = (kind: string, args: unknown[]): object => {
    const g = {
      addColorStop: (offset: number, color: string) => ops.push([`${name}.addColorStop`, offset, color]),
    };
    const name = `${kind}#${++serial}`;
    IDS.set(g, name);
    ops.push([`create${kind}`, ...args.map(describeArg)]);
    return g;
  };

  const special: Record<string, (...a: unknown[]) => unknown> = {
    save: () => {
      stack.push({ ...st, dash: dash.slice() });
      ops.push(['save']);
    },
    restore: () => {
      const s = stack.pop();
      if (s) {
        dash = s.dash as number[];
        st = s;
      }
      ops.push(['restore']);
    },
    measureText: (text: unknown) => {
      const m = /(\d+(?:\.\d+)?)px/.exec(st.font);
      const em = m ? Number(m[1]) : 10;
      const width = 0.6 * em * String(text).length;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: 0.75 * em,
        actualBoundingBoxDescent: 0.25 * em,
        fontBoundingBoxAscent: 0.9 * em,
        fontBoundingBoxDescent: 0.3 * em,
      };
    },
    getTransform: () => ({ a: st.scale, b: 0, c: 0, d: st.scale, e: 0, f: 0 }),
    getLineDash: () => dash.slice(),
    setLineDash: (d: unknown) => {
      dash = Array.isArray(d) ? d.slice() : [];
      ops.push(['setLineDash', describeArg(d)]);
    },
    setTransform: (...a: unknown[]) => {
      st.scale = typeof a[0] === 'number' ? a[0] : 1;
      ops.push(['setTransform', ...a.map(describeArg)]);
    },
    resetTransform: () => {
      st.scale = 1;
      ops.push(['resetTransform']);
    },
    scale: (sx: unknown, sy: unknown) => {
      st.scale *= Number(sx);
      ops.push(['scale', sx, sy]);
    },
    createLinearGradient: (...a: unknown[]) => gradient('LinearGradient', a),
    createRadialGradient: (...a: unknown[]) => gradient('RadialGradient', a),
    createConicGradient: (...a: unknown[]) => gradient('ConicGradient', a),
    createPattern: (...a: unknown[]) => gradient('Pattern', a),
    createImageData: (w: unknown, h: unknown) => {
      const width = Number(w);
      const height = Number(h);
      return { width, height, data: new Uint8ClampedArray(width * height * 4), colorSpace: 'srgb' };
    },
    isPointInPath: () => false,
    isPointInStroke: () => false,
  };

  const target = {} as Record<string, unknown>;
  return new Proxy(target, {
    get(_t, prop) {
      if (typeof prop !== 'string') return undefined;
      if (prop === 'canvas') return own;
      if (prop === 'ops') return ops;
      const sp = special[prop];
      if (sp) return sp;
      if (METHODS.has(prop)) return (...a: unknown[]) => void ops.push([prop, ...a.map(describeArg)]);
      return st[prop];
    },
    set(_t, prop, value) {
      if (typeof prop !== 'string') return false;
      st[prop] = value;
      ops.push(['=', prop, describeArg(value)]);
      return true;
    },
  }) as unknown as Ctx2D;
}

function createRecordingCanvasStub(): object {
  return { width: 0, height: 0, ownerDocument: RECORDING_DOCUMENT };
}
