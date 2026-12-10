// Sessions, links and the kept loggers as HEAD f1a4ff0e wrote them (single `capture`), and how it read them back (U2a,
// D36x): the reader of the list form must read them the same. Generated once; never regenerate from newer code.

export const OLD_FORMS = {
 "kept": "{\"v\":1,\"list\":[{\"id\":\"l1\",\"port\":\"device:lab-board\",\"portName\":\"lab-board\",\"spec\":{\"name\":\"lab-board-temperature\",\"format\":\"csv\",\"capture\":{\"kind\":\"regex\",\"pattern\":\"T1 (?<temp>-?\\\\d+(?:\\\\.\\\\d+)?) C\",\"columns\":[{\"name\":\"temp\",\"unit\":\"°C\"}]},\"columns\":[\"time\",\"temp\"]},\"on\":false,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l2\",\"port\":\"device:weather-station\",\"portName\":\"weather-station\",\"spec\":{\"name\":\"weather-station-weather\",\"format\":\"csv\",\"capture\":{\"kind\":\"regex\",\"pattern\":\"temp=(?<temp>-?\\\\d+(?:\\\\.\\\\d+)?),hum=(?<hum>-?\\\\d+(?:\\\\.\\\\d+)?),press=(?<press>-?\\\\d+(?:\\\\.\\\\d+)?)\",\"columns\":[{\"name\":\"temp\",\"unit\":\"°C\"},{\"name\":\"hum\",\"unit\":\"%\"},{\"name\":\"press\",\"unit\":\"hPa\"}]},\"columns\":[\"time\",\"temp\",\"hum\",\"press\"]},\"on\":true,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l3\",\"port\":\"device:gps-receiver\",\"portName\":\"gps-receiver\",\"spec\":{\"name\":\"gps-receiver-position\",\"format\":\"csv\",\"rule\":{\"steps\":[{\"kind\":\"include\",\"text\":\"^\\\\$GPGGA\",\"regex\":true}]},\"capture\":{\"kind\":\"regex\",\"pattern\":\"^\\\\$GPGGA,[^,]*,(?<lat>[^,]*),(?<ns>[NS]?),(?<lon>[^,]*),(?<ew>[EW]?),(?<fix>\\\\d),(?<sats>\\\\d+)\"},\"columns\":[\"time\",\"lat\",\"ns\",\"lon\",\"ew\",\"fix\",\"sats\"]},\"on\":false,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l4\",\"port\":\"device:gps-receiver\",\"portName\":\"gps-receiver\",\"spec\":{\"name\":\"gps-receiver-all\",\"format\":\"text\"},\"on\":true,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l5\",\"port\":\"device:booting-gadget\",\"portName\":\"booting-gadget\",\"spec\":{\"name\":\"booting-gadget-errors\",\"format\":\"text\",\"rule\":{\"steps\":[{\"kind\":\"include\",\"text\":\"ERROR|WARN\",\"regex\":true}]}},\"on\":false,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l6\",\"port\":\"device:flaky-sensor\",\"portName\":\"flaky-sensor\",\"spec\":{\"name\":\"flaky-sensor-weather\",\"format\":\"csv\",\"capture\":{\"kind\":\"regex\",\"pattern\":\"temp=(?<temp>-?\\\\d+(?:\\\\.\\\\d+)?),hum=(?<hum>-?\\\\d+(?:\\\\.\\\\d+)?),press=(?<press>-?\\\\d+(?:\\\\.\\\\d+)?)\",\"columns\":[{\"name\":\"temp\",\"unit\":\"°C\"},{\"name\":\"hum\",\"unit\":\"%\"},{\"name\":\"press\",\"unit\":\"hPa\"}]},\"columns\":[\"time\",\"temp\",\"hum\",\"press\"]},\"on\":true,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l7\",\"port\":\"device:fire-hose\",\"portName\":\"fire-hose\",\"spec\":{\"name\":\"fire-hose-raw\",\"format\":\"text\"},\"on\":false,\"colour\":\"#0072b2\",\"dest\":\"browser\"},{\"id\":\"l8\",\"port\":\"usb:2e8a-0009\",\"portName\":\"Bench Pico\",\"spec\":{\"name\":\"vals\",\"format\":\"csv\",\"capture\":{\"kind\":\"values\",\"names\":[\"temp\",\"hum\"]},\"columns\":[\"time\",\"temp\",\"hum\"]},\"on\":true,\"colour\":\"#d55e00\",\"dest\":\"folder\"},{\"id\":\"l9\",\"port\":\"usb:2e8a-0009\",\"portName\":\"Bench Pico\",\"spec\":{\"name\":\"cols\",\"format\":\"json\",\"capture\":{\"kind\":\"regex\",\"pattern\":\"A(?<a>d+) B(?<b>w+) t=(?<devtime>d+)\",\"caseSensitive\":false,\"deviceTime\":\"ms\",\"columns\":[{\"name\":\"a\",\"unit\":\"V\"},{\"name\":\"bee\",\"group\":\"b\",\"type\":\"text\"},{\"name\":\"n\",\"group\":1}]},\"throttle\":{\"onChange\":[\"a\"]}},\"on\":true,\"colour\":\"#d55e00\",\"dest\":\"folder\"},{\"id\":\"l10\",\"port\":\"usb:2e8a-0009\",\"portName\":\"Bench Pico\",\"spec\":{\"name\":\"plain\",\"format\":\"text\"},\"on\":true,\"colour\":\"#d55e00\",\"dest\":\"folder\"}]}",
 "session": "{\n \"format\": \"serial-monitor-session\",\n \"v\": 1,\n \"saved\": \"2025-12-06T05:46:40.000Z\",\n \"sources\": [\n  {\n   \"kind\": \"device\",\n   \"device\": \"lab-board\"\n  }\n ],\n \"profiles\": [],\n \"loggers\": [\n  {\n   \"spec\": {\n    \"name\": \"lab-board-temperature\",\n    \"format\": \"csv\",\n    \"capture\": {\n     \"kind\": \"regex\",\n     \"pattern\": \"T1 (?<temp>-?\\\\d+(?:\\\\.\\\\d+)?) C\",\n     \"columns\": [\n      {\n       \"name\": \"temp\",\n       \"unit\": \"°C\"\n      }\n     ]\n    },\n    \"columns\": [\n     \"time\",\n     \"temp\"\n    ]\n   },\n   \"on\": false,\n   \"port\": \"device:lab-board\",\n   \"portName\": \"lab-board\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"weather-station-weather\",\n    \"format\": \"csv\",\n    \"capture\": {\n     \"kind\": \"regex\",\n     \"pattern\": \"temp=(?<temp>-?\\\\d+(?:\\\\.\\\\d+)?),hum=(?<hum>-?\\\\d+(?:\\\\.\\\\d+)?),press=(?<press>-?\\\\d+(?:\\\\.\\\\d+)?)\",\n     \"columns\": [\n      {\n       \"name\": \"temp\",\n       \"unit\": \"°C\"\n      },\n      {\n       \"name\": \"hum\",\n       \"unit\": \"%\"\n      },\n      {\n       \"name\": \"press\",\n       \"unit\": \"hPa\"\n      }\n     ]\n    },\n    \"columns\": [\n     \"time\",\n     \"temp\",\n     \"hum\",\n     \"press\"\n    ]\n   },\n   \"on\": true,\n   \"port\": \"device:weather-station\",\n   \"portName\": \"weather-station\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"gps-receiver-position\",\n    \"format\": \"csv\",\n    \"rule\": {\n     \"steps\": [\n      {\n       \"kind\": \"include\",\n       \"text\": \"^\\\\$GPGGA\",\n       \"regex\": true\n      }\n     ]\n    },\n    \"capture\": {\n     \"kind\": \"regex\",\n     \"pattern\": \"^\\\\$GPGGA,[^,]*,(?<lat>[^,]*),(?<ns>[NS]?),(?<lon>[^,]*),(?<ew>[EW]?),(?<fix>\\\\d),(?<sats>\\\\d+)\"\n    },\n    \"columns\": [\n     \"time\",\n     \"lat\",\n     \"ns\",\n     \"lon\",\n     \"ew\",\n     \"fix\",\n     \"sats\"\n    ]\n   },\n   \"on\": false,\n   \"port\": \"device:gps-receiver\",\n   \"portName\": \"gps-receiver\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"gps-receiver-all\",\n    \"format\": \"text\"\n   },\n   \"on\": true,\n   \"port\": \"device:gps-receiver\",\n   \"portName\": \"gps-receiver\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"booting-gadget-errors\",\n    \"format\": \"text\",\n    \"rule\": {\n     \"steps\": [\n      {\n       \"kind\": \"include\",\n       \"text\": \"ERROR|WARN\",\n       \"regex\": true\n      }\n     ]\n    }\n   },\n   \"on\": false,\n   \"port\": \"device:booting-gadget\",\n   \"portName\": \"booting-gadget\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"flaky-sensor-weather\",\n    \"format\": \"csv\",\n    \"capture\": {\n     \"kind\": \"regex\",\n     \"pattern\": \"temp=(?<temp>-?\\\\d+(?:\\\\.\\\\d+)?),hum=(?<hum>-?\\\\d+(?:\\\\.\\\\d+)?),press=(?<press>-?\\\\d+(?:\\\\.\\\\d+)?)\",\n     \"columns\": [\n      {\n       \"name\": \"temp\",\n       \"unit\": \"°C\"\n      },\n      {\n       \"name\": \"hum\",\n       \"unit\": \"%\"\n      },\n      {\n       \"name\": \"press\",\n       \"unit\": \"hPa\"\n      }\n     ]\n    },\n    \"columns\": [\n     \"time\",\n     \"temp\",\n     \"hum\",\n     \"press\"\n    ]\n   },\n   \"on\": true,\n   \"port\": \"device:flaky-sensor\",\n   \"portName\": \"flaky-sensor\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"fire-hose-raw\",\n    \"format\": \"text\"\n   },\n   \"on\": false,\n   \"port\": \"device:fire-hose\",\n   \"portName\": \"fire-hose\",\n   \"colour\": \"#0072b2\",\n   \"dest\": \"browser\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"vals\",\n    \"format\": \"csv\",\n    \"capture\": {\n     \"kind\": \"values\",\n     \"names\": [\n      \"temp\",\n      \"hum\"\n     ]\n    },\n    \"columns\": [\n     \"time\",\n     \"temp\",\n     \"hum\"\n    ]\n   },\n   \"on\": true,\n   \"port\": \"usb:2e8a-0009\",\n   \"portName\": \"Bench Pico\",\n   \"colour\": \"#d55e00\",\n   \"dest\": \"folder\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"cols\",\n    \"format\": \"json\",\n    \"capture\": {\n     \"kind\": \"regex\",\n     \"pattern\": \"A(?<a>d+) B(?<b>w+) t=(?<devtime>d+)\",\n     \"caseSensitive\": false,\n     \"deviceTime\": \"ms\",\n     \"columns\": [\n      {\n       \"name\": \"a\",\n       \"unit\": \"V\"\n      },\n      {\n       \"name\": \"bee\",\n       \"group\": \"b\",\n       \"type\": \"text\"\n      },\n      {\n       \"name\": \"n\",\n       \"group\": 1\n      }\n     ]\n    },\n    \"throttle\": {\n     \"onChange\": [\n      \"a\"\n     ]\n    }\n   },\n   \"on\": true,\n   \"port\": \"usb:2e8a-0009\",\n   \"portName\": \"Bench Pico\",\n   \"colour\": \"#d55e00\",\n   \"dest\": \"folder\"\n  },\n  {\n   \"spec\": {\n    \"name\": \"plain\",\n    \"format\": \"text\"\n   },\n   \"on\": true,\n   \"port\": \"usb:2e8a-0009\",\n   \"portName\": \"Bench Pico\",\n   \"colour\": \"#d55e00\",\n   \"dest\": \"folder\"\n  }\n ],\n \"macros\": [],\n \"colours\": [],\n \"tiles\": [],\n \"filters\": [],\n \"view\": {\n  \"fontSize\": 13,\n  \"time\": \"absolute\",\n  \"decimals\": 3,\n  \"date\": false,\n  \"clearSeparator\": false,\n  \"scrollback\": 1000000,\n  \"wrap\": \"auto\"\n }\n}",
 "link": "1zVY5BCoMwFESvIrNSGgtuP6VZeIXuGhdfTYvUxBCjFCR36hl6shJXdjcwjzezYQVVAhqEkduyndj3EBhB9w2WzV9RBm2c9hwWryHwmLzhAEI3rxDo2O0FbXgNtgfB66d-Q8BxCNpbEG5VlstL0lxLqVR_yiUpdU6pkEVWJ800LsbOxwOJh8Bih7T2_dSITTySCINJj3awiU38AQ",
 "linkPico": "1zbZDNasMwEIRfJczJIbrkKtyYto-Q0kvwQbE3sVr9ob-mGL97kQ2JW3pcZnbn2xmRwfcMCvw0wghN4MhCBTBcrNcigqMLGQydcDF5Ah_xKU2_-BIVZ9kL4CdE0g4MQ9JoJ4bOqqTNokhNYH8M98TO_k78CNb8G-npSjcwOBEjeQOO56qpxaHfbTcvVVOfD1-77SY-VU3dUy6hRZpPBTqSCTLKTOAXoQIx9JRlR29yhtAF4YF8hxNgSEYWrnesoM9UPrp6m1yZynffrgiRbnFtNA_bfiq9xMHbGNX8mDWvgzBXKiUJtNNqzykhzbqW5XA7_QA",
 "readKept": [
  {
   "name": "lab-board-temperature",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "T1 (?<temp>-?\\d+(?:\\.\\d+)?) C",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     }
    ]
   },
   "columns": [
    "time",
    "temp"
   ]
  },
  {
   "name": "weather-station-weather",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "temp=(?<temp>-?\\d+(?:\\.\\d+)?),hum=(?<hum>-?\\d+(?:\\.\\d+)?),press=(?<press>-?\\d+(?:\\.\\d+)?)",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     },
     {
      "name": "hum",
      "unit": "%"
     },
     {
      "name": "press",
      "unit": "hPa"
     }
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum",
    "press"
   ]
  },
  {
   "name": "gps-receiver-position",
   "format": "csv",
   "rule": {
    "steps": [
     {
      "kind": "include",
      "text": "^\\$GPGGA",
      "regex": true
     }
    ]
   },
   "capture": {
    "kind": "regex",
    "pattern": "^\\$GPGGA,[^,]*,(?<lat>[^,]*),(?<ns>[NS]?),(?<lon>[^,]*),(?<ew>[EW]?),(?<fix>\\d),(?<sats>\\d+)"
   },
   "columns": [
    "time",
    "lat",
    "ns",
    "lon",
    "ew",
    "fix",
    "sats"
   ]
  },
  {
   "name": "gps-receiver-all",
   "format": "text"
  },
  {
   "name": "booting-gadget-errors",
   "format": "text",
   "rule": {
    "steps": [
     {
      "kind": "include",
      "text": "ERROR|WARN",
      "regex": true
     }
    ]
   }
  },
  {
   "name": "flaky-sensor-weather",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "temp=(?<temp>-?\\d+(?:\\.\\d+)?),hum=(?<hum>-?\\d+(?:\\.\\d+)?),press=(?<press>-?\\d+(?:\\.\\d+)?)",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     },
     {
      "name": "hum",
      "unit": "%"
     },
     {
      "name": "press",
      "unit": "hPa"
     }
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum",
    "press"
   ]
  },
  {
   "name": "fire-hose-raw",
   "format": "text"
  },
  {
   "name": "vals",
   "format": "csv",
   "capture": {
    "kind": "values",
    "names": [
     "temp",
     "hum"
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum"
   ]
  },
  {
   "name": "cols",
   "format": "json",
   "capture": {
    "kind": "regex",
    "pattern": "A(?<a>d+) B(?<b>w+) t=(?<devtime>d+)",
    "caseSensitive": false,
    "deviceTime": "ms",
    "columns": [
     {
      "name": "a",
      "unit": "V"
     },
     {
      "name": "bee",
      "group": "b",
      "type": "text"
     },
     {
      "name": "n",
      "group": 1
     }
    ]
   },
   "throttle": {
    "onChange": [
     "a"
    ]
   }
  },
  {
   "name": "plain",
   "format": "text"
  }
 ],
 "readSess": [
  {
   "name": "lab-board-temperature",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "T1 (?<temp>-?\\d+(?:\\.\\d+)?) C",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     }
    ]
   },
   "columns": [
    "time",
    "temp"
   ]
  },
  {
   "name": "weather-station-weather",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "temp=(?<temp>-?\\d+(?:\\.\\d+)?),hum=(?<hum>-?\\d+(?:\\.\\d+)?),press=(?<press>-?\\d+(?:\\.\\d+)?)",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     },
     {
      "name": "hum",
      "unit": "%"
     },
     {
      "name": "press",
      "unit": "hPa"
     }
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum",
    "press"
   ]
  },
  {
   "name": "gps-receiver-position",
   "format": "csv",
   "rule": {
    "steps": [
     {
      "kind": "include",
      "text": "^\\$GPGGA",
      "regex": true
     }
    ]
   },
   "capture": {
    "kind": "regex",
    "pattern": "^\\$GPGGA,[^,]*,(?<lat>[^,]*),(?<ns>[NS]?),(?<lon>[^,]*),(?<ew>[EW]?),(?<fix>\\d),(?<sats>\\d+)"
   },
   "columns": [
    "time",
    "lat",
    "ns",
    "lon",
    "ew",
    "fix",
    "sats"
   ]
  },
  {
   "name": "gps-receiver-all",
   "format": "text"
  },
  {
   "name": "booting-gadget-errors",
   "format": "text",
   "rule": {
    "steps": [
     {
      "kind": "include",
      "text": "ERROR|WARN",
      "regex": true
     }
    ]
   }
  },
  {
   "name": "flaky-sensor-weather",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "temp=(?<temp>-?\\d+(?:\\.\\d+)?),hum=(?<hum>-?\\d+(?:\\.\\d+)?),press=(?<press>-?\\d+(?:\\.\\d+)?)",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     },
     {
      "name": "hum",
      "unit": "%"
     },
     {
      "name": "press",
      "unit": "hPa"
     }
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum",
    "press"
   ]
  },
  {
   "name": "fire-hose-raw",
   "format": "text"
  },
  {
   "name": "vals",
   "format": "csv",
   "capture": {
    "kind": "values",
    "names": [
     "temp",
     "hum"
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum"
   ]
  },
  {
   "name": "cols",
   "format": "json",
   "capture": {
    "kind": "regex",
    "pattern": "A(?<a>d+) B(?<b>w+) t=(?<devtime>d+)",
    "caseSensitive": false,
    "deviceTime": "ms",
    "columns": [
     {
      "name": "a",
      "unit": "V"
     },
     {
      "name": "bee",
      "group": "b",
      "type": "text"
     },
     {
      "name": "n",
      "group": 1
     }
    ]
   },
   "throttle": {
    "onChange": [
     "a"
    ]
   }
  },
  {
   "name": "plain",
   "format": "text"
  }
 ],
 "readLink": [
  {
   "name": "lab-board-temperature",
   "format": "csv",
   "capture": {
    "kind": "regex",
    "pattern": "T1 (?<temp>-?\\d+(?:\\.\\d+)?) C",
    "columns": [
     {
      "name": "temp",
      "unit": "°C"
     }
    ]
   },
   "columns": [
    "time",
    "temp"
   ]
  }
 ],
 "readLinkPico": [
  {
   "name": "vals",
   "format": "csv",
   "capture": {
    "kind": "values",
    "names": [
     "temp",
     "hum"
    ]
   },
   "columns": [
    "time",
    "temp",
    "hum"
   ]
  },
  {
   "name": "cols",
   "format": "json",
   "capture": {
    "kind": "regex",
    "pattern": "A(?<a>d+) B(?<b>w+) t=(?<devtime>d+)",
    "caseSensitive": false,
    "deviceTime": "ms",
    "columns": [
     {
      "name": "a",
      "unit": "V"
     },
     {
      "name": "bee",
      "group": "b",
      "type": "text"
     },
     {
      "name": "n",
      "group": 1
     }
    ]
   },
   "throttle": {
    "onChange": [
     "a"
    ]
   }
  },
  {
   "name": "plain",
   "format": "text"
  }
 ]
} as const;
