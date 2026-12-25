// Page lifecycle (category `page`, a page only): at start whether the page is visible and focused, was discarded
// before this load or is prerendering; then a line for every visibilitychange, freeze and resume (on the document),
// and focus, blur, pagehide and pageshow (on the window), with the visibility and focus after it, and for pagehide
// and pageshow whether the page goes to or comes from the back/forward cache.

import type { DebugProbe, DebugRecorder } from '../host';
import { unavailable } from '../host';
import { listen, type Listener, type ListenerTarget } from './types';

export interface DocumentLike extends ListenerTarget {
  visibilityState?: string;
  hasFocus?(): boolean;
  wasDiscarded?: boolean;
  prerendering?: boolean;
}

export interface PageOptions {
  source?: string;
  doc: DocumentLike | null | undefined;
  win: ListenerTarget | null | undefined;
}

const DOC_EVENTS = ['visibilitychange', 'freeze', 'resume'] as const;
const WIN_EVENTS = ['focus', 'blur', 'pagehide', 'pageshow'] as const;

export class PageProbe implements DebugProbe {
  readonly category = 'page' as const;
  readonly name = 'page';
  private readonly source: string;
  private readonly doc: DocumentLike | null;
  private readonly win: ListenerTarget | null;
  private off: (() => void)[] = [];

  constructor(opts: PageOptions) {
    this.source = opts.source ?? 'page';
    this.doc = opts.doc ?? null;
    this.win = opts.win ?? null;
  }

  start(rec: DebugRecorder): void {
    const doc = this.doc;
    if (doc === null) {
      unavailable(rec, 'page', this.source, this.name, 'document');
      return;
    }
    rec.line(rec.clock.now(), this.source, 'page', 'page-start', {
      ...this.state(), discarded: doc.wasDiscarded, prerendering: doc.prerendering,
    });
    const on: Listener = (ev) => {
      const d: Record<string, string | boolean | undefined> = this.state();
      const persisted = (ev as unknown as { persisted?: unknown }).persisted;
      if (typeof persisted === 'boolean') d.bfcache = persisted;
      rec.line(rec.clock.now(), this.source, 'page', ev.type, d);
    };
    this.off.push(listen(doc, DOC_EVENTS, on));
    if (this.win !== null) this.off.push(listen(this.win, WIN_EVENTS, on));
    else unavailable(rec, 'page', this.source, this.name, 'window');
  }

  stop(): void {
    for (const f of this.off) f();
    this.off = [];
  }

  private state(): Record<string, string | boolean | undefined> {
    const doc = this.doc!;
    let focus: boolean | undefined;
    try {
      focus = typeof doc.hasFocus === 'function' ? doc.hasFocus() : undefined;
    } catch {
      focus = undefined;
    }
    return { visibility: doc.visibilityState, focus };
  }
}
