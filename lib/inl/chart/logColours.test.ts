/** K32 (BL726): the logs' colours by their place, apart from the differentials' and common modes', also colour-blind. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOG_COLOURS, THIRD_LOG } from '../../../components/Inl/format';
import { logColour } from '../../../components/Inl/logLook';
import { CM_COLOURS, DIFF_COLOUR } from '../../../components/Inl/overviewLanes';
import { PAIR_COLOURS } from '../../../components/Inl/resultSources';
import { EMPTY_EDIT } from '../../../components/Inl/useInlSession';
import { contrastRatio } from '../../plotter/contrast';
import { closePairs } from '../exportTab/palettes';
import type { LogInfo } from '../worker/protocol';

const log = { id: 'x', name: 'x' } as LogInfo;

test('the third log is 10 or more ΔE00 from every other log, every differential and the first common mode, in every vision', () => {
  const third = logColour(EMPTY_EDIT, log, 2);
  assert.equal(third, THIRD_LOG);
  const others = [...LOG_COLOURS.filter((_, i) => i !== 2), ...PAIR_COLOURS, DIFF_COLOUR(0), CM_COLOURS[0]];
  for (const o of others) assert.deepEqual(closePairs([third, o], 10, ['normal', 'protan', 'deutan', 'tritan']), [], `${third} and ${o}`);
  for (const bg of ['#ffffff', '#1b2230', '#000000']) assert.ok(contrastRatio(third, bg) >= 3, bg);
});

test('the other places keep their colours; a colour chosen or saved stays, also one saved as a number', () => {
  LOG_COLOURS.forEach((c, i) => i !== 2 && assert.equal(logColour(EMPTY_EDIT, log, i), c));
  assert.equal(logColour({ ...EMPTY_EDIT, colours: { x: '#009E73' } }, log, 2), '#009E73');
  assert.equal(logColour({ ...EMPTY_EDIT, colours: { x: 2 } }, log, 0), LOG_COLOURS[2]);
});
