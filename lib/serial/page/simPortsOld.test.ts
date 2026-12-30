// W2 (R37, D661, D662): sessions, links and kept loggers written before W2 keep their keys (`device:<id>`) and show the
// simulated ports' SCOM names, whatever name they kept; the page's device list and the SCOM numbers agree.
import test from 'node:test';
import assert from 'node:assert/strict';

import { shownPort, SIM_PORT_NUMBERS, simPortName } from '../simPorts';
import { readLoggers } from '../../logging/page/loggers';
import { decodeLink, withLink } from './link';
import { sessionOfLink } from './linkApply';
import { waitingFor } from './modelPlan';
import { OLD_FORMS } from './oldFormsFixture';
import { tileWaitsFor } from './portTiles';
import { DEVICE_IDS, readSession } from './session';

test('simulated ports: the page’s device list and the SCOM numbers agree', () => {
  assert.deepEqual(Object.keys(SIM_PORT_NUMBERS).sort(), [...DEVICE_IDS].sort());
});

test('old forms: kept loggers, a session and links with simulated ports keep their keys and show the SCOM names', async () => {
  const kept = readLoggers(OLD_FORMS.kept);
  const sim = kept.filter((e) => e.port.startsWith('device:'));
  assert.ok(sim.length >= 7, `${sim.length} loggers on simulated ports`);
  for (const e of sim) {
    assert.ok(DEVICE_IDS.includes(e.port.slice(7) as never), e.port);
    assert.equal(e.portName, e.port.slice(7), 'the old form kept the device id as its name');
    assert.equal(shownPort(e.port, e.portName), simPortName(e.port.slice(7)));
    assert.equal(waitingFor({ ...e, on: true }, () => null), simPortName(e.port.slice(7)));
    assert.equal(tileWaitsFor({ kind: 'value', id: 't', port: e.port, portName: e.portName, value: 'temp', label: 'T', unit: '', decimals: null, si: null, staleMs: null }, () => null), simPortName(e.port.slice(7)));
  }
  assert.ok(kept.some((e) => e.port === 'usb:2e8a-0009' && shownPort(e.port, e.portName) === 'Bench Pico'), 'a real port keeps its kept name');

  const r = readSession(OLD_FORMS.session);
  assert.ok(r.session, r.error ?? '');
  assert.deepEqual(r.session.sources.filter((x) => x.kind === 'device'), [{ kind: 'device', device: 'lab-board' }], 'the source is still the device');
  for (const l of r.session.loggers) if (l.port?.startsWith('device:')) assert.equal(shownPort(l.port, l.portName ?? ''), simPortName(l.port.slice(7)));

  const d = await decodeLink(withLink('', OLD_FORMS.link));
  assert.ok(d.setup, d.error ?? '');
  assert.ok(d.setup.example, 'the old link names an example');
  const s = sessionOfLink(d.setup, null, 1765000000000);
  assert.deepEqual(s.sources, [{ kind: 'device', device: d.setup.example }]);
  assert.ok(s.loggers.length > 0);
  for (const l of s.loggers) {
    assert.equal(l.port, `device:${d.setup.example}`, 'its loggers keep the device’s key');
    assert.equal(shownPort(l.port!, l.portName ?? ''), simPortName(d.setup.example));
  }
});
