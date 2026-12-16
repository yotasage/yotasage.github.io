// T1b: the ADC test's error, on its own so adc/density.ts (and the theory's figures) need not load transitions.ts;
// transitions.ts re-exports it.

/** An ADC test the data cannot give (no inner codes, a sine in one code, no paired readings); the core makes it a `no-data` error. */
export class AdcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdcError';
  }
}
