/**
 * The plain message for a file or workspace the plotter refused (security.md I1–I3): limit and workspace errors in
 * the page's language (`plotter.limit.*`, `plotter.ws.refused.*` in lib/ui/i18n/plotterShell.ts), anything else as
 * the reader wrote it.
 */

import { WorkspaceError } from '../../lib/plotter/validate';
import type { TFunc } from '../../lib/ui/i18n';
import { WaveformLimitError } from '../../lib/waveforms/limits';

export function loadErrorText(err: unknown, t: TFunc, fallback: string): string {
  if (err instanceof WorkspaceError) return t(`plotter.ws.refused.${err.code}`, err.params);
  if (err instanceof WaveformLimitError) return t(`plotter.limit.${err.code}`, err.params);
  return err instanceof Error && err.message ? err.message : fallback;
}
