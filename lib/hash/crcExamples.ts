import type { CrcInputMode, CrcParams } from './crc';

export interface CrcExamplePreset {
  id: string;
  tagKey: string;
  code: string;
  titleKey: string;
  descKey: string;
  presetId?: string;
  params: CrcParams;
  inputMode: CrcInputMode;
  message: string;
  expectedCrc?: string;
}

export const CRC_EXAMPLES: readonly CrcExamplePreset[] = [
  {
    id: 'crc-modbus-rtu',
    tagKey: 'crc.ex.modbus.tag',
    code: '01 03 00 00 00 0A → 0xCDC5',
    titleKey: 'crc.ex.modbus.title',
    descKey: 'crc.ex.modbus.desc',
    presetId: 'crc16-modbus',
    params: {
      width: 16,
      poly: 0x8005n,
      init: 0xffffn,
      refIn: true,
      refOut: true,
      xorOut: 0x0000n,
    },
    inputMode: 'hex',
    message: '01 03 00 00 00 0A',
    expectedCrc: 'CDC5',
  },
  {
    id: 'crc-ccitt-xmodem',
    tagKey: 'crc.ex.ccitt.tag',
    code: '"123456789" → 0x29B1',
    titleKey: 'crc.ex.ccitt.title',
    descKey: 'crc.ex.ccitt.desc',
    presetId: 'crc16-ccitt-false',
    params: {
      width: 16,
      poly: 0x1021n,
      init: 0xffffn,
      refIn: false,
      refOut: false,
      xorOut: 0x0000n,
    },
    inputMode: 'utf8',
    message: '123456789',
    expectedCrc: '29B1',
  },
  {
    id: 'crc-32c-castagnoli',
    tagKey: 'crc.ex.crc32c.tag',
    code: 'CRC-32C → 0xE3069283',
    titleKey: 'crc.ex.crc32c.title',
    descKey: 'crc.ex.crc32c.desc',
    presetId: 'crc32-iscsi',
    params: {
      width: 32,
      poly: 0x1edc6f41n,
      init: 0xffffffffn,
      refIn: true,
      refOut: true,
      xorOut: 0xffffffffn,
    },
    inputMode: 'utf8',
    message: '123456789',
    expectedCrc: 'E3069283',
  },
  {
    id: 'crc-5-usb-custom',
    tagKey: 'crc.ex.crc5usb.tag',
    code: 'CRC-5/USB (x^5 + x^2 + 1) → 0x19',
    titleKey: 'crc.ex.crc5usb.title',
    descKey: 'crc.ex.crc5usb.desc',
    params: {
      width: 5,
      poly: 0x05n,
      init: 0x1fn,
      refIn: true,
      refOut: true,
      xorOut: 0x1fn,
    },
    inputMode: 'utf8',
    message: '123456789',
    expectedCrc: '19',
  },
];
