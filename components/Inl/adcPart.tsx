/**
 * V6d, K22 (B-JS): the part `adc` (adcModule.ts): the ADC charts, and the rail's and headline's tiles with every word
 * of the ADC tests, loaded with the first log in an ADC mode (fetched when the page is idle after the first results).
 * The rail, the headline and the status line read it with `useAdcPart` and show nothing of the ADC until it is there.
 */
import type * as AdcModule from './adcModule';
import { part, PartLoading, usePart } from './lazyPart';

// @ts-expect-error TS2835: as HEAD (HeadlineSlot.tsx).
const ADC = part('adc', () => import('./adcModule') as Promise<typeof AdcModule>);

export const useAdcPart = (on: boolean): typeof AdcModule | null => usePart(ADC, on).mod;

export function AdcPart(props: Parameters<typeof AdcModule.default>[0]) {
  const a = usePart(ADC);
  return a.mod ? <a.mod.default {...props} /> : <PartLoading name="adc" failed={a.failed} />;
}
