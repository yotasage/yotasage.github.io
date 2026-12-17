/**
 * L5: the INL & DNL analyser's registry of waits (lib/waits/registry.ts, as lib/fft/waits.ts): what the visitor waits
 * for while the core works, its share and its time left (lib/waits/timeLeft.ts). The client (worker/client.ts) keeps
 * one wait per request for the stage that runs; kinds (`WaitWhat.kind`, words in lib/ui/i18n/inl.ts
 * `inl.wait.<kind>`): `read` (`name` the file, `bytes`), `group` (joining a log's files), `select` (the chosen
 * readings), `steps`, `visits` (L7b: hand edits), `levels`, `linearity` (`name` the log), `clock` (BL514: the pairs stage's clock fit,
 * counted in the vote's reference edges), `pairs` and a pair's `linearity` (`name` P, `ref` N).
 * The share is the request's, the count (`WaitCount`) the stage's: bytes, readings as `samples`, visits as `items`.
 */
import { WaitRegistry } from '../waits/registry';

export const inlWaits = new WaitRegistry();

/** The kinds the client registers, in pipeline order. */
export const INL_WAIT_KINDS = ['read', 'group', 'select', 'steps', 'visits', 'levels', 'clock', 'pairs', 'linearity'] as const;
