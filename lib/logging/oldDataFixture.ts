// Two sessions of logs in a browser's private storage as released code wrote them, and in `old` what that same code found
// in them and left of them: the serial monitor's by the code at 1e2d669b and Instrument control's, with files cut into
// compressed members, by the code at 8ae9f6a0. Made once by scripts/harness/serial/make-old-data.mjs, on v26.12.1
// (2026-12-30). Never regenerate it from newer code and never edit it by hand: oldData.test.ts reads it to show that
// visitors' logs from before are still found.

/** Bytes that are text as they are, others in base64. */
export type OldBytes = string | { b64: string };
/** A log found: id, name, status, the plain journal file's size and its bytes up to the last whole record. */
export type OldLog = [string, string, string, number, number];
/** The session's files by name, and a hash of the names and bytes of them all. */
export interface OldTree { left: string; hash: string }
export interface OldPruned extends OldTree { files: number; sessions: number }
export interface OldSettled extends OldTree { scan: OldLog[]; sameDay: OldPruned; twoDays: OldPruned }
export interface OldData {
  commit: string;
  root: string;
  /** The clock when the logs are settled; pruned half a day and two days later. */
  wall: number;
  files: Record<string, OldBytes>;
  old: { scan: OldLog[]; scanNewestSlotCut: OldLog[]; settle: Record<'done' | 'keep' | 'discard', OldSettled>; prune: { sameDay: OldPruned; twoDays: OldPruned } };
}

export const OLD_SERIAL: OldData = {
 "commit": "1e2d669b",
 "root": "serial",
 "wall": 1774695660000,
 "files": {
  "s-mna7xtns-m8yzrx/manifest-0.json": "{\"v\":1,\"session\":\"s-mna7xtns-m8yzrx\",\"seq\":12,\"started\":1774695601000,\"written\":1774695602400,\"entries\":[{\"id\":\"j000001\",\"name\":\"board-temp-2026-03-28-120001.csv\",\"logger\":\"board-temp\",\"loggerId\":0,\"format\":\"csv\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"open\",\"reason\":null,\"bytes\":270,\"records\":4,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695601000,\"ended\":0,\"error\":null},{\"id\":\"j000003\",\"name\":\"board-text-2026-03-28-120001.txt\",\"logger\":\"board-text\",\"loggerId\":1,\"format\":\"text\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":308,\"records\":5,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695602400,\"ended\":1774695602400,\"error\":null},{\"id\":\"j000004\",\"name\":\"board-json-2026-03-28-120001.jsonl\",\"logger\":\"board-json\",\"loggerId\":2,\"format\":\"json\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":361,\"records\":4,\"dest\":\"folder\",\"target\":\"board-json-2026-03-28-120001.jsonl\",\"copied\":297,\"parts\":1,\"done\":false,\"updated\":1774695602400,\"ended\":1774695602400,\"error\":null},{\"id\":\"j000005\",\"name\":\"board-raw-2026-03-28-120001.bin\",\"logger\":\"board-raw\",\"loggerId\":3,\"format\":\"raw\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":62,\"records\":2,\"dest\":\"folder\",\"target\":\"board-raw-2026-03-28-120001.bin\",\"copied\":62,\"parts\":1,\"done\":true,\"updated\":1774695602400,\"ended\":1774695602100,\"error\":null}]}",
  "s-mna7xtns-m8yzrx/manifest-1.json": "{\"v\":1,\"session\":\"s-mna7xtns-m8yzrx\",\"seq\":13,\"started\":1774695601000,\"written\":1774695603400,\"entries\":[{\"id\":\"j000001\",\"name\":\"board-temp-2026-03-28-120001.csv\",\"logger\":\"board-temp\",\"loggerId\":0,\"format\":\"csv\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"open\",\"reason\":null,\"bytes\":311,\"records\":5,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695601000,\"ended\":0,\"error\":null},{\"id\":\"j000003\",\"name\":\"board-text-2026-03-28-120001.txt\",\"logger\":\"board-text\",\"loggerId\":1,\"format\":\"text\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":308,\"records\":5,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695602400,\"ended\":1774695602400,\"error\":null},{\"id\":\"j000004\",\"name\":\"board-json-2026-03-28-120001.jsonl\",\"logger\":\"board-json\",\"loggerId\":2,\"format\":\"json\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":361,\"records\":4,\"dest\":\"folder\",\"target\":\"board-json-2026-03-28-120001.jsonl\",\"copied\":297,\"parts\":1,\"done\":false,\"updated\":1774695602400,\"ended\":1774695602400,\"error\":null},{\"id\":\"j000005\",\"name\":\"board-raw-2026-03-28-120001.bin\",\"logger\":\"board-raw\",\"loggerId\":3,\"format\":\"raw\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695601000},\"stamp\":1000,\"wall\":1774695601000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":62,\"records\":2,\"dest\":\"folder\",\"target\":\"board-raw-2026-03-28-120001.bin\",\"copied\":62,\"parts\":1,\"done\":true,\"updated\":1774695602400,\"ended\":1774695602100,\"error\":null}]}",
  "s-mna7xtns-m8yzrx/j000001": "# clock pair: unix_ms=1774695601000 stamp_ms=1000.000 local=2026-03-28T12:00:01.000+01:00\r\ntime,temp,unit\r\n2026-03-28T12:00:01.000+01:00,21.50,\"°C,\"\r\n2026-03-28T12:00:01.400+01:00,21.75,°C\r\n2026-03-28T12:00:01.400+01:00,-0.5,°C\r\n2026-03-28T12:00:02.100+01:00,22,°C\r\n2026-03-28T12:00:02.400+01:00,22.25,°C\r\n2026-03-28T12:00:0",
  "s-mna7xtns-m8yzrx/j000002": "",
  "s-mna7xtns-m8yzrx/j000003": "# clock pair: unix_ms=1774695601000 stamp_ms=1000.000 local=2026-03-28T12:00:01.000+01:00\n2026-03-28T12:00:01.000+01:00 boot ok\n2026-03-28T12:00:01.000+01:00 T1 21.50 °C, fan \"auto\"\n2026-03-28T12:00:01.400+01:00 T1 21.75 °C\n2026-03-28T12:00:01.400+01:00 T1 -0.5 °C\n2026-03-28T12:00:02.100+01:00 T1 22 °C\n",
  "s-mna7xtns-m8yzrx/j000004": "{\"clock\":{\"unix_ms\":1774695601000,\"stamp_ms\":1000.000,\"local\":\"2026-03-28T12:00:01.000+01:00\"}}\n{\"time\":\"2026-03-28T12:00:01.000+01:00\",\"temp\":21.50,\"unit\":\"°C,\"}\n{\"time\":\"2026-03-28T12:00:01.400+01:00\",\"temp\":21.75,\"unit\":\"°C\"}\n{\"time\":\"2026-03-28T12:00:01.400+01:00\",\"temp\":-0.5,\"unit\":\"°C\"}\n{\"time\":\"2026-03-28T12:00:02.100+01:00\",\"temp\":22,\"unit\":\"°C\"}\n",
  "s-mna7xtns-m8yzrx/j000005": "boot ok\r\nT1 21.50 °C, fan \"auto\"\r\nT1 21.75 °C\r\nT1 -0.5 °C\r\n"
 },
 "old": {
  "scan": [
   ["j000001","board-temp-2026-03-28-120001.csv","interrupted",329,311],
   ["j000003","board-text-2026-03-28-120001.txt","browser",308,308],
   ["j000004","board-json-2026-03-28-120001.jsonl","unsaved",361,361],
   ["j000005","board-raw-2026-03-28-120001.bin","saved",62,62]
  ],
  "scanNewestSlotCut": [
   ["j000001","board-temp-2026-03-28-120001.csv","interrupted",329,311],
   ["j000003","board-text-2026-03-28-120001.txt","browser",308,308],
   ["j000004","board-json-2026-03-28-120001.jsonl","unsaved",361,361],
   ["j000005","board-raw-2026-03-28-120001.bin","saved",62,62]
  ],
  "settle": {
   "done": {
    "scan": [
     ["j000001","board-temp-2026-03-28-120001.csv","saved",329,311],
     ["j000003","board-text-2026-03-28-120001.txt","saved",308,308],
     ["j000004","board-json-2026-03-28-120001.jsonl","saved",361,361],
     ["j000005","board-raw-2026-03-28-120001.bin","saved",62,62]
    ],
    "left": "j000001 j000002 j000003 j000004 j000005 manifest-0.json manifest-1.json",
    "hash": "4e7cef65c1277b63",
    "sameDay": {"files":1,"sessions":0,"left":"j000001 j000003 j000004 j000005 manifest-0.json manifest-1.json","hash":"a6b40bdbcd5f177e"},
    "twoDays": {"files":0,"sessions":1,"left":"","hash":"e3b0c44298fc1c14"}
   },
   "keep": {
    "scan": [
     ["j000001","board-temp-2026-03-28-120001.csv","browser",329,311],
     ["j000003","board-text-2026-03-28-120001.txt","browser",308,308],
     ["j000004","board-json-2026-03-28-120001.jsonl","browser",361,361],
     ["j000005","board-raw-2026-03-28-120001.bin","saved",62,62]
    ],
    "left": "j000001 j000002 j000003 j000004 j000005 manifest-0.json manifest-1.json",
    "hash": "94b03ff390b71005",
    "sameDay": {"files":1,"sessions":0,"left":"j000001 j000003 j000004 j000005 manifest-0.json manifest-1.json","hash":"0dcb4e4c5b9a5c47"},
    "twoDays": {"files":1,"sessions":0,"left":"j000001 j000003 j000004 manifest-0.json manifest-1.json","hash":"bc3012dba26d885d"}
   },
   "discard": {
    "scan": [],
    "left": "j000002 manifest-0.json manifest-1.json",
    "hash": "205fa93ee7afc7fc",
    "sameDay": {"files":0,"sessions":1,"left":"","hash":"e3b0c44298fc1c14"},
    "twoDays": {"files":0,"sessions":0,"left":"","hash":"e3b0c44298fc1c14"}
   }
  },
  "prune": {
   "sameDay": {"files":1,"sessions":0,"left":"j000001 j000003 j000004 j000005 manifest-0.json manifest-1.json","hash":"da88f0df677a6dd5"},
   "twoDays": {"files":2,"sessions":0,"left":"j000001 j000003 j000004 manifest-0.json manifest-1.json","hash":"a542716095ce7369"}
  }
 }
};

export const OLD_BENCH: OldData = {
 "commit": "8ae9f6a0",
 "root": "bench",
 "wall": 1774695660000,
 "files": {
  "s-mna7xsw0-8hxzjv/manifest-0.json": "{\"v\":1,\"session\":\"s-mna7xsw0-8hxzjv\",\"seq\":14,\"started\":1774695600000,\"written\":1774695603000,\"entries\":[{\"id\":\"j000001\",\"name\":\"HMC8012_029970601_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970601\",\"loggerId\":0,\"format\":\"csv\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"open\",\"reason\":null,\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695600000,\"ended\":0,\"error\":null,\"plain\":\"j000001.p2\",\"packed\":630,\"members\":2},{\"id\":\"j000002\",\"name\":\"HMC8012_029970602_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970602\",\"loggerId\":0,\"format\":\"csv\",\"index\":1,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695600000,\"ended\":1774695600000,\"error\":null,\"plain\":\"j000002.p2\",\"packed\":630,\"members\":2},{\"id\":\"j000003\",\"name\":\"HMC8012_029970603_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970603\",\"loggerId\":0,\"format\":\"csv\",\"index\":2,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695601500,\"ended\":1774695601500,\"error\":null,\"plain\":\"j000003.p2\",\"packed\":630,\"members\":2},{\"id\":\"j000004\",\"name\":\"HMC8012_029970604_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970604\",\"loggerId\":0,\"format\":\"csv\",\"index\":3,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":150,\"records\":5,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695603000,\"ended\":1774695603000,\"error\":null}]}",
  "s-mna7xsw0-8hxzjv/manifest-1.json": "{\"v\":1,\"session\":\"s-mna7xsw0-8hxzjv\",\"seq\":15,\"started\":1774695600000,\"written\":1774695604500,\"entries\":[{\"id\":\"j000001\",\"name\":\"HMC8012_029970601_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970601\",\"loggerId\":0,\"format\":\"csv\",\"index\":0,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"open\",\"reason\":null,\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695600000,\"ended\":0,\"error\":null,\"plain\":\"j000001.p2\",\"packed\":630,\"members\":2},{\"id\":\"j000002\",\"name\":\"HMC8012_029970602_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970602\",\"loggerId\":0,\"format\":\"csv\",\"index\":1,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695600000,\"ended\":1774695600000,\"error\":null,\"plain\":\"j000002.p2\",\"packed\":630,\"members\":2},{\"id\":\"j000003\",\"name\":\"HMC8012_029970603_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970603\",\"loggerId\":0,\"format\":\"csv\",\"index\":2,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":720,\"records\":24,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695601500,\"ended\":1774695601500,\"error\":null,\"plain\":\"\",\"packed\":720,\"members\":3},{\"id\":\"j000004\",\"name\":\"HMC8012_029970604_2026-03-28_120000_1.csv\",\"logger\":\"HMC8012:029970604\",\"loggerId\":0,\"format\":\"csv\",\"index\":3,\"pair\":{\"stamp\":1000,\"wall\":1774695600000},\"stamp\":1000,\"wall\":1774695600000,\"state\":\"closed\",\"reason\":\"stop\",\"bytes\":150,\"records\":5,\"dest\":\"browser\",\"target\":\"\",\"copied\":0,\"parts\":0,\"done\":false,\"updated\":1774695603000,\"ended\":1774695603000,\"error\":null}]}",
  "s-mna7xsw0-8hxzjv/j000005": "",
  "s-mna7xsw0-8hxzjv/j000001.1.gz": {
   "b64": "H4sIAAAAAAAACnXQsQ2AMBADwB6JHRiAIL+TPAmDsP8oSKYE19cdwSyohWMLXsAF7DzYgf1eF340pGGUUhqt0mq0SZvRLu1GU5pGT+lpdEiH0Smd/xq6SnMVusr36gERBHoXaAEAAA=="
  },
  "s-mna7xsw0-8hxzjv/j000001.2.gz": {"b64":"H4sIAAAAAAAACnXJyw2AIBAE0LuJPVgAmGEWlk8h9F+Kca667/oIeoZljqtwAasw8aYTaZ8HP2taC7Zqa7BN24J1rQfbtT3YoR3BTu38X+LdDu0DD1lBuQ4BAAA="},
  "s-mna7xsw0-8hxzjv/j000001.p2": "2026-03-28 12:00:21,2.2710,V\r\n2026-03-28 12:00:22,2.2720,V\r\n2026-03-28 12:00:23,2.2730,V\r\n2026-03-28 12:0",
  "s-mna7xsw0-8hxzjv/j000002.1.gz": {
   "b64": "H4sIAAAAAAAACnXQsQ2AMAwEwB6JHRggQW87MUkGYf9RkJ4Svr7uHJ4VUX0c5gtYQInTO1DuffOPGtWEOtWFBjWENmoT2qldaFJT6EW9hA7qEDqp81+NVymujFf5Xj0HV2SvaAEAAA=="
  },
  "s-mna7xsw0-8hxzjv/j000002.2.gz": {"b64":"H4sIAAAAAAAACnXJyw2AIBAE0LuJPVgAmGEWlk8h9F+Kca667/oIeoZljqtwAasw2U0n0j4Pfta0FmzV1mCbtgXrWg+2a3uwQzuCndr5v8S7HdoHlQwIzA4BAAA="},
  "s-mna7xsw0-8hxzjv/j000002.p2": "2026-03-28 12:00:21,3.2710,V\r\n2026-03-28 12:00:22,3.2720,V\r\n2026-03-28 12:00:23,3.2730,V\r\n",
  "s-mna7xsw0-8hxzjv/j000003.1.gz": {
   "b64": "H4sIAAAAAAAACnXQsQ2AMBADwB6JHRggQX4neQKDsP8oSKYE19cdwaxolXMLXsAFlL5zAOVeF340pGGUUhpt0ma0S7vRIR1GU5pGD+lhdEqn0VN6/mvoKs1V6Crfqwfn4t0xaAEAAA=="
  },
  "s-mna7xsw0-8hxzjv/j000003.2.gz": {"b64":"H4sIAAAAAAAACnXJyw2AIBAE0LuJPVgAmGFYlk8h9F+Kca667/oIekbNHFfhAlZhsptOpH0e/GzV1mBNa8E2bQvWtR5s1/Zgh3YEO7Xzf4l3O7QPEqKHXQ4BAAA="},
  "s-mna7xsw0-8hxzjv/j000003.3.gz": {"b64":"H4sIAAAAAAAACjMyMDLTNTDWNbJQMDSyMjCwMjLUMdEzMjc00Anj5TLCkDUCyxrhkDUGyxqDZQHitzpQWgAAAA=="},
  "s-mna7xsw0-8hxzjv/j000004.gz": {"b64":"H4sIAAAAAAAACnXJsQkAIAwEwF5wBwdQ+XxUxEHcfxThW8m1R3A1eOMuxgMcoM7OCdSbE781rQVLLYN1rQc7tEP7ADepvZyWAAAA"},
  "s-mna7xsw0-8hxzjv/j000001.3.gz": {"b64":"H4sIAAAAAAAACjMyMDLTNTDWNbJQMDSyMjCwMjLUMdIzMjc00Anj5TLCkDUCyxrhkDUGyxqDZQGOMXgEWgAAAA=="},
  "s-mna7xsw0-8hxzjv/j000001.p3": ""
 },
 "old": {
  "scan": [
   ["j000001","HMC8012_029970601_2026-03-28_120000_1.csv","interrupted",105,90],
   ["j000002","HMC8012_029970602_2026-03-28_120000_1.csv","browser",90,90]
  ],
  "scanNewestSlotCut": [
   ["j000001","HMC8012_029970601_2026-03-28_120000_1.csv","interrupted",105,90],
   ["j000002","HMC8012_029970602_2026-03-28_120000_1.csv","browser",90,90]
  ],
  "settle": {
   "done": {
    "scan": [["j000001","HMC8012_029970601_2026-03-28_120000_1.csv","saved",105,90],["j000002","HMC8012_029970602_2026-03-28_120000_1.csv","saved",90,90]],
    "left": "j000001.1.gz j000001.2.gz j000001.3.gz j000001.p2 j000001.p3 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz j000005 manifest-0.json manifest-1.json",
    "hash": "56dd492bc721d872",
    "sameDay": {
     "files": 3,
     "sessions": 0,
     "left": "j000001.1.gz j000001.2.gz j000001.p2 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json",
     "hash": "4293736661171065"
    },
    "twoDays": {"files":6,"sessions":0,"left":"j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json","hash":"ff9c8a893dc04861"}
   },
   "keep": {
    "scan": [["j000001","HMC8012_029970601_2026-03-28_120000_1.csv","browser",105,90],["j000002","HMC8012_029970602_2026-03-28_120000_1.csv","browser",90,90]],
    "left": "j000001.1.gz j000001.2.gz j000001.3.gz j000001.p2 j000001.p3 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz j000005 manifest-0.json manifest-1.json",
    "hash": "6103ad6a9dd563a9",
    "sameDay": {
     "files": 3,
     "sessions": 0,
     "left": "j000001.1.gz j000001.2.gz j000001.p2 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json",
     "hash": "b72ef110b88ca6b6"
    },
    "twoDays": {
     "files": 0,
     "sessions": 0,
     "left": "j000001.1.gz j000001.2.gz j000001.p2 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json",
     "hash": "b72ef110b88ca6b6"
    }
   },
   "discard": {
    "scan": [],
    "left": "j000001.1.gz j000001.2.gz j000001.3.gz j000001.p2 j000001.p3 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz j000005 manifest-0.json manifest-1.json",
    "hash": "47cc2ad5a0ee0d10",
    "sameDay": {"files":9,"sessions":0,"left":"j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json","hash":"91eb567ed49a2f23"},
    "twoDays": {"files":0,"sessions":0,"left":"j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json","hash":"91eb567ed49a2f23"}
   }
  },
  "prune": {
   "sameDay": {
    "files": 3,
    "sessions": 0,
    "left": "j000001.1.gz j000001.2.gz j000001.p2 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json",
    "hash": "9367cb2dde850565"
   },
   "twoDays": {
    "files": 3,
    "sessions": 0,
    "left": "j000001.1.gz j000001.2.gz j000001.p2 j000002.1.gz j000002.2.gz j000002.p2 j000003.1.gz j000003.2.gz j000003.3.gz j000004.gz manifest-0.json manifest-1.json",
    "hash": "9367cb2dde850565"
   }
  }
 }
};
