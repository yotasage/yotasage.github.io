import test from 'node:test';
import assert from 'node:assert/strict';

import { connectWaits, countdown, disconnectBeside, linkButton, nextTick, retrying, secondsLeft } from './linkSlot';

test('linkButton: Disconnect while the link is up, Connect when closed or ended, none otherwise', () => {
  for (const s of ['starting', 'connected', 'paused'] as const) assert.equal(linkButton(s), 'disconnect', s);
  for (const s of ['lost', 'notAnswering', 'disconnected'] as const) assert.equal(linkButton(s), 'connect', s);
  for (const s of ['absent', 'frozen', 'stopping'] as const) assert.equal(linkButton(s), null, s);
});

test('retrying and disconnectBeside: only a lost or not-answering instrument', () => {
  for (const s of ['lost', 'notAnswering'] as const) {
    assert.equal(retrying(s), true);
    assert.equal(disconnectBeside(s), true);
  }
  for (const s of ['absent', 'starting', 'connected', 'paused', 'frozen', 'stopping', 'disconnected'] as const) {
    assert.equal(retrying(s), false);
    assert.equal(disconnectBeside(s), false);
  }
});

test('connectWaits: the own press, or its port being tried now', () => {
  assert.equal(connectWaits('lost', 5000, true, false), true);
  assert.equal(connectWaits('disconnected', null, true, true), true);
  // Being tried: no next try planned while ports are tried.
  assert.equal(connectWaits('lost', null, false, true), true);
  assert.equal(connectWaits('notAnswering', null, false, true), true);
  // A next try is planned: this port is not the one being tried.
  assert.equal(connectWaits('lost', 5000, false, true), false);
  // Nothing is tried (its port gone): Connect looks for it, and says if it is not there.
  assert.equal(connectWaits('lost', null, false, false), false);
  assert.equal(connectWaits('disconnected', null, false, true), false);
});

test('secondsLeft rounds up and stops at 0', () => {
  assert.equal(secondsLeft(20_000, 0), 20);
  assert.equal(secondsLeft(20_000, 1), 20);
  assert.equal(secondsLeft(20_000, 999), 20);
  assert.equal(secondsLeft(20_000, 1000), 19);
  assert.equal(secondsLeft(20_000, 19_999), 1);
  assert.equal(secondsLeft(20_000, 20_000), 0);
  assert.equal(secondsLeft(20_000, 90_000), 0);
});

test('countdown: mm:ss, hh:mm:ss from an hour', () => {
  assert.equal(countdown(0), '00:00');
  assert.equal(countdown(20), '00:20');
  assert.equal(countdown(59), '00:59');
  assert.equal(countdown(60), '01:00');
  assert.equal(countdown(300), '05:00');
  assert.equal(countdown(900), '15:00');
  assert.equal(countdown(3599), '59:59');
  assert.equal(countdown(3600), '01:00:00');
  assert.equal(countdown(3661), '01:01:01');
  assert.equal(countdown(-3), '00:00');
});

test('nextTick: until the shown second changes', () => {
  assert.equal(nextTick(20_000, 0), 1005);
  assert.equal(nextTick(20_000, 250), 755);
  assert.equal(nextTick(20_000, 19_999), 6);
  assert.equal(nextTick(20_000, 30_000), 1000);
  // The second shown changes when the tick lands.
  const now = 250;
  assert.equal(secondsLeft(20_000, now), 20);
  assert.equal(secondsLeft(20_000, now + nextTick(20_000, now)), 19);
});
