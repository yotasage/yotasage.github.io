/**
 * C7f (BL547's page part): what the link's place on a card and a front holds (BL550's slot), and the next automatic
 * try of a lost or not-answering instrument as a countdown. Framework-free; `linkSlot.test.ts`.
 */
import type { InstrumentStatus } from '../worker/protocol';

/** The button in the link's slot: Disconnect while the link is up, Connect when it is closed or has ended, none when
 * there is nothing to connect (remembered from an earlier visit, stuck, being closed). */
export type LinkButton = 'disconnect' | 'connect' | null;

/** The worker looks for it again by itself (BL547: the port is tried on, never given up while it is there). */
export function retrying(status: InstrumentStatus): boolean {
  return status === 'lost' || status === 'notAnswering';
}

export function linkButton(status: InstrumentStatus): LinkButton {
  switch (status) {
    case 'starting':
    case 'connected':
    case 'paused':
      return 'disconnect';
    case 'lost':
    case 'notAnswering':
    case 'disconnected':
      return 'connect';
    default:
      return null;
  }
}

/** A lost or not-answering instrument keeps Disconnect beside its Connect (left of the slot, so the slot does not
 * move): it ends the log and stops the automatic tries. */
export function disconnectBeside(status: InstrumentStatus): boolean {
  return retrying(status);
}

/**
 * Whether its Connect waits now (disabled, the wait said): the visitor's own press is not answered yet, or its port is
 * being tried by the worker (lost or not answering with no next try planned while the worker is trying ports; a press
 * then would find its port busy). `scanning`: a `connecting` wait is in the snapshot.
 */
export function connectWaits(status: InstrumentStatus, nextTry: number | null, pending: boolean, scanning: boolean): boolean {
  return pending || (retrying(status) && nextTry === null && scanning);
}

/** Whole seconds left until `at` (Unix ms), rounded up so 00:00 is shown only when it is due; never below 0. */
export function secondsLeft(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

const two = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** The countdown: mm:ss, hh:mm:ss from an hour up. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${two(h)}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

/** Ms from `now` until the countdown to `at` shows the next number (a little after, so the new second has come). */
export function nextTick(at: number, now: number): number {
  const left = at - now;
  if (left <= 0) return 1000;
  const r = left % 1000;
  return (r === 0 ? 1000 : r) + 5;
}
