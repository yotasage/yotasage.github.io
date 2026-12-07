/**
 * Inline editing on the canvas (X3b, ux.md §1, milestones-2.md X3): the text of a text box, the label of an arrow
 * and the label of a marker are edited in a text field laid over the item, at its place and in its font and size.
 * Double click (or a double tap) on the item, Enter or F2 on the selected item (useCanvasKeyboard.ts), or placing a
 * new text box or arrow opens it. Enter commits (Shift+Enter is a new line in text boxes and arrow labels), Esc
 * cancels, clicking or tabbing away commits. Each edit is one undo entry: an existing item's edit is one plain
 * edit, and a new text box or arrow is one gesture from placing to the end of its first edit (so placing and typing
 * undo together); a new text box left empty is removed without an entry, Esc on a new item keeps it as placed.
 * The field is a text field, so the page's one key handler (usePlotKeys.ts) leaves its keys alone. This file is the
 * field (loaded on first use through lazy.tsx); the open edit and its undo entry are in useItemTextEdit.ts.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MutableRefObject } from 'react';
import { computeMarkerLabelRect } from '../../lib/plotter/interaction';
import type { PlotLayout } from '../../lib/plotter/layout';
import { mapValueToPx } from '../../lib/plotter/layoutMap';
import { MONO_FONT } from '../../lib/plotter/render/ctx';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { FigureConfig, PlotThemeTokens } from '../../lib/plotter/types';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import type { ItemEdit } from './useItemTextEdit';
import type { DragSink } from './usePlotterSession';

interface Box {
  left: number;
  top: number;
  /** Bottom-anchored (an arrow's label grows upwards from its tail). */
  bottom: boolean;
  /** Centred on `left` (an arrow's label). */
  centred: boolean;
  font: string;
  fontSize: number;
  lineH: number;
  padX: number;
  padY: number;
  minW: number;
  align: 'left' | 'center' | 'right';
  color: string;
  bg: string;
  multiline: boolean;
  text: string;
  label: 'plotter.a11y.editTextbox' | 'plotter.a11y.editArrow' | 'plotter.a11y.editMarker';
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measure(font: string, text: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 7;
  measureCtx.font = font;
  let w = 0;
  for (const line of text.split('\n')) w = Math.max(w, measureCtx.measureText(line).width);
  return w;
}

/** Where and how the item's text is drawn (overlayRenderer.ts drawMarkersAndAnnotations), or null when it is gone. */
function boxOf(edit: ItemEdit, figure: FigureConfig, layout: PlotLayout<PageTrace>, theme: PlotThemeTokens): Box | null {
  if (edit.kind === 'marker') {
    const m = figure.markers.find((x) => x.id === edit.id);
    if (!m) return null;
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub) return null;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    const font = `600 10.5px ${MONO_FONT}`;
    const boxW = Math.max(60, measure(font, m.label ?? '') + 12);
    const r = m.showLabel === false ? { bx: px + 10, by: py - 30 } : computeMarkerLabelRect(m, px, py, sub as never, boxW, 20);
    return {
      left: r.bx, top: r.by, bottom: false, centred: false, font, fontSize: 10.5, lineH: 14, padX: 6, padY: 3, minW: 60,
      align: 'left', color: theme.fg, bg: theme.legendBg, multiline: false, text: m.label ?? '', label: 'plotter.a11y.editMarker',
    };
  }
  const a = figure.annotations.find((x) => x.id === edit.id);
  if (!a) return null;
  const sub = layout.subplots.find((s) => s.index === a.subplot) ?? layout.subplots[0];
  if (!sub || sub.kind !== 'analog') return null;
  const yDom = a.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
  const weight = a.fontWeight === 'normal' ? '400' : '600';
  if (a.kind === 'textbox') {
    const fontSize = a.fontSize ?? 11.5;
    const lineH = Math.round(fontSize * 1.35);
    const pad = a.padding ?? 8;
    const px = mapValueToPx(a.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(a.y, yDom, sub.y, sub.height, true);
    const lines = Math.max(1, (a.text || 'Note').split('\n').length);
    return {
      left: px, top: py - (lines * lineH + pad * 1.5) / 2, bottom: false, centred: false,
      font: `${weight} ${fontSize}px ${theme.fontFamily}`, fontSize, lineH, padX: pad, padY: pad * 0.75, minW: 36,
      align: a.textAlign ?? 'left', color: a.color || theme.fg, bg: a.bgColor || theme.bg, multiline: true, text: a.text,
      label: 'plotter.a11y.editTextbox',
    };
  }
  const fontSize = a.fontSize ?? 11;
  const px2 = mapValueToPx(a.x2 ?? a.x, layout.xDomain, sub.x, sub.width);
  const py2 = mapValueToPx(a.y2 ?? a.y, yDom, sub.y, sub.height, true);
  return {
    left: px2, top: py2 - 4, bottom: true, centred: true, font: `${weight} ${fontSize}px ${theme.fontFamily}`, fontSize,
    lineH: Math.round(fontSize * 1.32), padX: 6, padY: 4, minW: 24, align: 'center', color: a.color || theme.fg,
    bg: a.bgColor || theme.legendBg, multiline: true, text: a.text, label: 'plotter.a11y.editArrow',
  };
}

interface Sinks {
  drag: DragSink;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
}

/** The end of an edit as one undo entry (`text`) or none (`null`, a cancel); `f` is the figure at that moment. */
function applyEdit(e: ItemEdit, text: string | null, f: FigureConfig, { drag, onUpdateFigure, onSelectItem }: Sinks): void {
  if (e.kind === 'marker') {
    const m = f.markers.find((x) => x.id === e.id);
    if (!m || text === null || (m.label ?? '') === text) return;
    onUpdateFigure({ markers: f.markers.map((x) => (x.id === e.id ? { ...x, label: text } : x)) });
    return;
  }
  const a = f.annotations.find((x) => x.id === e.id);
  if (e.isNew) {
    // The tool's gesture (usePlotCanvasPointer.ts) runs from placing until here: one entry for placing and typing.
    if (!a) { drag.cancel(); return; }
    if (text === null) { drag.commit(); return; }
    if (a.kind === 'textbox' && !text.trim()) {
      drag.cancel();
      onSelectItem(null);
      return;
    }
    if (text !== a.text) drag.update({ annotations: f.annotations.map((x) => (x.id === e.id ? { ...x, text } : x)) });
    drag.commit();
    return;
  }
  if (!a || text === null || a.text === text) return;
  onUpdateFigure({ annotations: f.annotations.map((x) => (x.id === e.id ? { ...x, text } : x)) });
}

interface EditorProps extends Sinks {
  edit: ItemEdit;
  figure: FigureConfig;
  layout: PlotLayout<PageTrace> | null;
  theme: PlotThemeTokens;
  width: number;
  height: number;
  t: (key: string) => string;
  /** The field, for the stage's pointer-down outside it (a click away commits before the click acts). */
  fieldRef: MutableRefObject<HTMLTextAreaElement | null>;
  /** Set while the field is open: commits it at once (the stage's pointer-down capture, outside the field). */
  commitRef: MutableRefObject<(() => void) | null>;
  /** After the edit is applied: the stage closes the field (and gives the plot the focus back after a key). */
  onDone: (byKey: boolean) => void;
}

/** The field over the item; mounted once per edit (keyed by the item), so its text starts from the item's. */
export default function ItemTextEditor(props: EditorProps) {
  const { edit, figure, layout, theme, width, height, t, fieldRef, commitRef } = props;
  const [box] = useState(() => (layout ? boxOf(edit, figure, layout, theme) : null));
  const [value, setValue] = useState(box?.text ?? '');
  const valueRef = useRef(value);
  valueRef.current = value;
  const openedAt = useRef(0);
  const done = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const finishRef = useRef((text: string | null, byKey: boolean) => {
    const p = propsRef.current;
    applyEdit(p.edit, text, p.figure, p);
    p.onDone(byKey);
  });

  useLayoutEffect(() => {
    openedAt.current = performance.now();
    commitRef.current = () => {
      if (done.current) return;
      done.current = true;
      finishRef.current(valueRef.current, false);
    };
    const el = fieldRef.current;
    if (el) {
      el.focus({ preventScroll: true });
      el.select();
    }
    return () => { commitRef.current = null; };
  }, [fieldRef, commitRef]);

  if (!box) return null;
  const lines = Math.max(1, value.split('\n').length);
  const w = Math.ceil(Math.max(box.minW, measure(box.font, value)) + box.padX * 2 + 6);
  const h = Math.ceil(lines * box.lineH + box.padY * 2 + 3);
  let left = box.centred ? box.left - w / 2 : box.left;
  let top = box.bottom ? box.top - h : box.top;
  left = Math.max(0, Math.min(width - w, left));
  top = Math.max(0, Math.min(height - h, top));
  const style: CSSProperties = {
    position: 'absolute', zIndex: 26, left, top, width: w, height: h, margin: 0, boxSizing: 'border-box',
    padding: `${box.padY}px ${box.padX}px`, font: box.font, lineHeight: `${box.lineH}px`, textAlign: box.align,
    color: box.color, background: box.bg, border: `1.5px solid ${theme.select}`, borderRadius: 4, resize: 'none',
    overflow: 'hidden', whiteSpace: 'pre', outline: 'none', boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
  };
  const end = (text: string | null, byKey: boolean) => {
    if (done.current) return;
    done.current = true;
    finishRef.current(text, byKey);
  };
  return (
    <textarea
      ref={fieldRef}
      data-testid="plotter-item-editor"
      data-kind={edit.kind}
      data-item={edit.id}
      aria-label={t(box.label)}
      rows={lines}
      spellCheck={false}
      style={style}
      value={value}
      onChange={(e) => setValue(box.multiline ? e.target.value : e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          end(null, true);
        } else if (e.key === 'Enter' && !(e.shiftKey && box.multiline)) {
          e.preventDefault();
          end(value, true);
        }
      }}
      onBlur={(e) => {
        // The touch that opened it (a double tap) may still move the focus to the page just after: keep the field.
        if (!done.current && e.relatedTarget === null && performance.now() - openedAt.current < 350 && fieldRef.current?.isConnected) {
          const el = fieldRef.current;
          window.requestAnimationFrame(() => { if (!done.current && el.isConnected) el.focus({ preventScroll: true }); });
          return;
        }
        end(value, false);
      }}
    />
  );
}

