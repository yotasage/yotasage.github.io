/**
 * W4b-2 (D64, B-JS): the Inspector's parts (lazyPart.tsx), declared here in the first load so the idle prefetch knows
 * both before either is loaded. `inspector` is InlInspector.tsx with its Data section and the Trace section's frame,
 * loaded when the right panel's Inspector tab first shows, at once on an opening (InlTool.tsx' opener) and with the
 * other parts when the page is idle after the first files; `setup` is the stage sections (InspectorParts.ts), loaded
 * when one of them is first open and shown. `InspectorPart` stands in the Inspector tab's panel: nothing while the tab is
 * hidden and the part not there, else the Inspector, or the frame with the part's wait (lazyPart.tsx) while it loads.
 */
import type { ComponentProps } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { InspectorFrame } from '../Plotter/inspector/Frame';
import type * as InlInspectorModule from './InlInspector';
import type * as InspectorPartsModule from './InspectorParts';
import { part, PartLoading, usePart } from './lazyPart';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
export const INSPECTOR = part('inspector', () => import('./InlInspector') as Promise<typeof InlInspectorModule>);
// @ts-expect-error TS2835, as INSPECTOR.
export const SETUP = part('setup', () => import('./InspectorParts') as Promise<typeof InspectorPartsModule>);

export function InspectorPart({ shown, ...props }: ComponentProps<typeof InlInspectorModule.default> & { shown: boolean }) {
  const { t } = useI18n();
  const p = usePart(INSPECTOR, shown);
  const M = p.mod;
  if (M) return <M.default {...props} />;
  if (!shown) return null;
  return (
    <InspectorFrame collapsed={false} onToggle={props.onHide} label={t('inl.insp.title')} hideLabel={t('inl.shell.hideRight')} head={{ kind: t('inl.insp.title'), name: '', colour: null }} openIcon={null} hideIcon={<span aria-hidden="true">×</span>}>
      <PartLoading name="inspector" failed={p.failed} />
    </InspectorFrame>
  );
}
