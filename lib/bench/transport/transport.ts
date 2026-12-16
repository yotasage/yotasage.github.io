// What a SCPI session needs of a link: bytes out, bytes in with the time they arrived, and one notice when the link
// ends. The Web Serial adapter of step E3 wraps lib/serial/port.ts `SerialLink`: `send` is `link.send(bytes)`,
// `data` is its `onChunk(bytes, t)` (t from `stamp()`), `closed` is its `lost` event or the end of `close()`.
// `SerialLink.send` has no timeout, so the session races every write against its own clock and closes the
// transport when a write does not finish (docs/bench/notes-B1a-R0.md §8.2).

export interface CloseInfo {
  /** True when the link went away on its own (unplugged, power cycle, read error); false when `close()` was called. */
  lost: boolean;
  message: string;
}

export interface TransportSink {
  /** A chunk as it arrived; `t` is the caller's clock in ms, taken right after the read returned. The bytes are
   * only valid during the call. */
  data(bytes: Uint8Array, t: number): void;
  /** Called once, when the link has ended for any reason. Nothing arrives after it. */
  closed(info: CloseInfo): void;
}

export interface Transport {
  readonly open: boolean;
  /** One sink at a time; `null` detaches. Chunks that arrive with no sink are dropped. */
  attach(sink: TransportSink | null): void;
  /** Resolves when the bytes were handed to the link, in the order of the calls; rejects when the link is closed
   * or lost. It may never settle on a frozen device: the caller keeps its own timeout. */
  send(bytes: Uint8Array): Promise<void>;
  /** Ends the link. Safe to call twice. The sink's `closed` is called with `lost: false` unless it already was. */
  close(message?: string): Promise<void>;
}
