// V5a (R26, feedback-2.md "Examples"; D620–D622): the builder's examples, each with its own sample line so it works
// without a board. An example is a capture of the list without its id (steps, or label=value pairs for the pairs
// example) and the values it gives on its sample line (text as a CSV writes it, number as a tile shows it, after the
// read and the modifiers). Its words are `serialCapture.ex.<id>` (the title) and `serialCapture.ex.<id>.idea` (one
// line) in lib/ui/i18n/serialCapture.ts. Use: `{ id: newCaptureId(list), ...example.capture }`, with a value name made
// unique (captureCheck.ts uniqueValueName) when the list has it. Loaded with the builder only, never on the first load;
// captureExamples.test.ts checks every example through checkListCapture, runSteps and the compiled capture.

import type { PairsListCapture, StepsListCapture } from '../../logging/page/captureList';

export type ExampleId = 'unit' | 'labelValue' | 'pairs' | 'csv' | 'nmea' | 'hex' | 'digits' | 'state' | 'clock' | 'scaled' | 'brackets';

/** A capture of the list without its id. */
export type ExampleCapture = Omit<StepsListCapture, 'id'> | Omit<PairsListCapture, 'id'>;

/** A value the sample gives: its name, its text (what a CSV writes) and its number (what a tile shows; NaN for text). */
export interface ExampleValue {
  name: string;
  text: string;
  num: number;
}

export interface CaptureExample {
  id: ExampleId;
  sample: string;
  capture: ExampleCapture;
  /** The capture's values on `sample`, in the capture's order. */
  values: readonly ExampleValue[];
}

/** The word keys of an example: its title and its one-line idea. */
export const exampleTitleKey = (id: ExampleId): string => `serialCapture.ex.${id}`;
export const exampleIdeaKey = (id: ExampleId): string => `serialCapture.ex.${id}.idea`;

export const CAPTURE_EXAMPLES: readonly CaptureExample[] = [
  {
    id: 'unit',
    sample: 'T1 31.25 C',
    capture: { kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 't1', unit: '°C' },
    values: [{ name: 't1', text: '31.25', num: 31.25 }],
  },
  {
    id: 'labelValue',
    sample: 'Vbat: 3.71 V',
    capture: { kind: 'steps', steps: [{ kind: 'wordAfter', text: 'Vbat:' }, { kind: 'read', as: 'number' }], name: 'vbat', unit: 'V' },
    values: [{ name: 'vbat', text: '3.71', num: 3.71 }],
  },
  {
    id: 'pairs',
    sample: 'temp=21.4,hum=48.2,press=1013.2',
    capture: {
      kind: 'pairs',
      values: [
        { name: 'temp', unit: '°C' },
        { name: 'hum', unit: '%' },
        { name: 'press', unit: 'hPa' },
      ],
    },
    values: [
      { name: 'temp', text: '21.4', num: 21.4 },
      { name: 'hum', text: '48.2', num: 48.2 },
      { name: 'press', text: '1013.2', num: 1013.2 },
    ],
  },
  {
    id: 'csv',
    sample: '1024,3.30,OK',
    capture: { kind: 'steps', steps: [{ kind: 'field', n: 2, sep: ',' }, { kind: 'read', as: 'number' }], name: 'supply', unit: 'V' },
    values: [{ name: 'supply', text: '3.30', num: 3.3 }],
  },
  {
    id: 'nmea',
    sample: '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47',
    capture: { kind: 'steps', steps: [{ kind: 'contains', text: '$GPGGA' }, { kind: 'field', n: 3, sep: ',' }, { kind: 'read', as: 'number' }], name: 'lat' },
    values: [{ name: 'lat', text: '4807.038', num: 4807.038 }],
  },
  {
    id: 'hex',
    sample: 'REG 0x1A3F',
    capture: { kind: 'steps', steps: [{ kind: 'after', text: 'REG ' }, { kind: 'read', as: 'hex' }], name: 'reg' },
    values: [{ name: 'reg', text: '0x1A3F', num: 0x1a3f }],
  },
  {
    id: 'digits',
    sample: 'ID 004521',
    capture: { kind: 'steps', steps: [{ kind: 'after', text: 'ID ' }, { kind: 'read', as: 'digits', digits: 6 }], name: 'id' },
    values: [{ name: 'id', text: '004521', num: 4521 }],
  },
  {
    id: 'state',
    sample: 'relay ON',
    capture: {
      kind: 'steps',
      steps: [{ kind: 'wordAfter', text: 'relay' }],
      name: 'relay',
      mods: [
        {
          kind: 'words',
          words: [
            { text: 'ON', value: 1 },
            { text: 'OFF', value: 0 },
          ],
        },
      ],
    },
    values: [{ name: 'relay', text: '1', num: 1 }],
  },
  {
    id: 'clock',
    sample: 'uptime 4:56:40',
    capture: { kind: 'steps', steps: [{ kind: 'after', text: 'uptime ' }, { kind: 'read', as: 'time' }], name: 'uptime', unit: 's' },
    values: [{ name: 'uptime', text: '4:56:40', num: 17800 }],
  },
  {
    id: 'scaled',
    sample: 'adc=2048',
    capture: { kind: 'steps', steps: [{ kind: 'number', n: 1 }], name: 'adc_v', unit: 'V', mods: [{ kind: 'scale', factor: 3.3, div: 4096 }] },
    values: [{ name: 'adc_v', text: '1.65', num: 1.65 }],
  },
  {
    id: 'brackets',
    sample: '[warn] low battery',
    capture: { kind: 'steps', steps: [{ kind: 'between', text: '[', until: ']' }], name: 'level', mods: [{ kind: 'upper' }] },
    values: [{ name: 'level', text: 'WARN', num: NaN }],
  },
];
