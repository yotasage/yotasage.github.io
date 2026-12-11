/**
 * L14b: the site theme the page shows now (`html[data-ds-theme]`: light, dark or hc, or '' before one is set), read
 * from the attribute itself so a chart that paints its canvas from the `--pl-*` tokens repaints after the CSS has
 * changed, whatever set it (the title bar, the settings, the system's choice). Charts put it in their draw effect's deps.
 */
import { useSyncExternalStore } from 'react';

const read = () => document.documentElement.dataset.dsTheme ?? '';

function subscribe(cb: () => void): () => void {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-theme'] });
  return () => mo.disconnect();
}

export function useDsTheme(): string {
  return useSyncExternalStore(subscribe, read, () => '');
}
