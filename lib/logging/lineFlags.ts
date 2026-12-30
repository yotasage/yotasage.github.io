// The line flags the logging engine reads (Uint16 bits). The serial monitor's line store (lib/serial/store.ts) has the
// whole list and re-exports these three; another source of lines (source.ts) sets the same bits.

/** A "screen cleared" separator (D32); its text is empty. */
export const CLEAR = 32;
/** Sent by the page (an echo of the send bar). */
export const SENT = 64;
/** A note of the tool's own (connected, disconnected, …). */
export const NOTE = 128;
